import { useEffect, useRef, useState } from 'react';
import { motion, AnimatePresence, useMotionValue, useTransform, animate } from 'framer-motion';
import axios from 'axios';
import { API } from '../api';
import { DayPlan, Slot } from '../interfaces';
import { parseItems, summarizeTask } from './TaskContent';
import { subjectColor } from '../subjectColors';
import { useSettings } from '../settings';
import { calibratedMinutes, pagesInTask, fmtMinutes } from '../insights';
import {
    dueReviews, applyRating, previewInterval,
    Rating, Confidence, ReviewState, DueReview,
} from '../revision';
import { ensurePermission, schedulePhaseEnd, cancelPhaseEnd } from '../notify';
import { plannerNow } from '../day';
import {
    PomodoroState, PomodoroAction, startPomodoroActivity, updatePomodoroActivity,
    endPomodoroActivity, onPomodoroAction,
} from '../liveActivity';
import { Capacitor, registerPlugin } from '@capacitor/core';

/** Native audio — WKWebView's WebAudio goes silent after the app is
    backgrounded and is muted by the ring/silent switch; AVAudioPlayer is not. */
const Chime = registerPlugin<{
    play(opts: { kind: 'break' | 'focus' }): Promise<void>;
    startAmbient(): Promise<void>;
    stopAmbient(): Promise<void>;
}>('Chime');


/** Task's page span: min start, max end, and pages treated as one continuous range */
function pageRangeOf(task: string) {
    let minStart = Infinity, maxEnd = 0;
    const re = /pp\.(\d+)\s*-\s*(\d+)/g;
    let m: RegExpExecArray | null;
    while ((m = re.exec(task)) !== null) {
        const a = Number(m[1]), b = Number(m[2]);
        if (a < minStart) minStart = a;
        if (b > maxEnd) maxEnd = b;
    }
    if (!isFinite(minStart)) minStart = 0;
    const total = maxEnd > 0 ? maxEnd - minStart + 1 : 0;
    return { minStart, maxEnd, total };
}

function fmtShort(d: string) {
    const [y, m, day] = d.split('-').map(Number);
    return new Date(y, m - 1, day).toLocaleString('default', { month: 'short', day: 'numeric' });
}


/** Lazily created (and iOS-unlocked from a tap) shared audio context */
let audioCtx: AudioContext | null = null;
function getAudioCtx(): AudioContext | null {
    const Ctor = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctor) return null;
    if (!audioCtx) audioCtx = new Ctor();
    if (audioCtx.state === 'suspended') audioCtx.resume().catch(() => { /* needs gesture */ });
    return audioCtx;
}

/** Soft two-note chime: descending into a break, ascending back to focus */
function playChime(kind: 'break' | 'focus') {
    if (Capacitor.isNativePlatform()) {
        Chime.play({ kind }).catch(() => { /* plugin unavailable */ });
        return;
    }
    const ctx = getAudioCtx();
    if (!ctx) return;
    const notes = kind === 'break' ? [783.99, 523.25] : [523.25, 783.99]; // G5→C5 / C5→G5
    notes.forEach((freq, i) => {
        const t0 = ctx.currentTime + i * 0.22;
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'sine';
        osc.frequency.value = freq;
        gain.gain.setValueAtTime(0, t0);
        gain.gain.linearRampToValueAtTime(0.1, t0 + 0.03);
        gain.gain.exponentialRampToValueAtTime(0.0001, t0 + 1.1);
        osc.connect(gain).connect(ctx.destination);
        osc.start(t0);
        osc.stop(t0 + 1.2);
    });
}

/** Looping brown-noise bed — lowpassed and quiet, a soft focus room tone */
let ambientNodes: { src: AudioBufferSourceNode; gain: GainNode; filter: BiquadFilterNode } | null = null;
function startAmbient() {
    if (Capacitor.isNativePlatform()) {
        Chime.startAmbient().catch(() => { /* plugin unavailable */ });
        return;
    }
    const ctx = getAudioCtx();
    if (!ctx || ambientNodes) return;
    const buffer = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    let last = 0;
    for (let i = 0; i < data.length; i++) {
        const white = Math.random() * 2 - 1;
        last = (last + 0.02 * white) / 1.02;
        data[i] = last * 3.5; // brown noise, roughly normalised
    }
    const src = ctx.createBufferSource();
    src.buffer = buffer;
    src.loop = true;
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 500;
    const gain = ctx.createGain();
    gain.gain.value = 0.04;
    src.connect(filter).connect(gain).connect(ctx.destination);
    src.start();
    ambientNodes = { src, gain, filter };
}
function stopAmbient() {
    if (Capacitor.isNativePlatform()) {
        Chime.stopAmbient().catch(() => { /* plugin unavailable */ });
        return;
    }
    if (!ambientNodes) return;
    try { ambientNodes.src.stop(); } catch { /* already stopped */ }
    ambientNodes.src.disconnect();
    ambientNodes.filter.disconnect();
    ambientNodes.gain.disconnect();
    ambientNodes = null;
}

/** Per-task studied seconds, persisted on device */
const STUDY_KEY = 'planner-study-time-v1';
function loadStudyTime(): Record<string, number> {
    try { return JSON.parse(localStorage.getItem(STUDY_KEY) || '{}'); } catch { return {}; }
}

/** Per-task last page reached, persisted on device */
const PAGES_KEY = 'planner-pages-v1';
function loadTaskPages(): Record<string, number> {
    try { return JSON.parse(localStorage.getItem(PAGES_KEY) || '{}'); } catch { return {}; }
}

/** SM-2 review states per chapter slug, persisted on device */
const REVIEWS_KEY = 'planner-reviews-v1';
function loadReviews(): Record<string, ReviewState> {
    try { return JSON.parse(localStorage.getItem(REVIEWS_KEY) || '{}'); } catch { return {}; }
}

/** Confidence overrides per chapter slug, persisted on device */
const CONFIDENCE_KEY = 'planner-confidence-v1';
function loadConfidence(): Record<string, Confidence> {
    try { return JSON.parse(localStorage.getItem(CONFIDENCE_KEY) || '{}'); } catch { return {}; }
}

/** Habit marks (newspaper, answer writing) keyed like "habit_..._slot", on device */
const HABITS_KEY = 'planner-habits-v1';
function loadHabits(): Record<string, boolean> {
    try { return JSON.parse(localStorage.getItem(HABITS_KEY) || '{}'); } catch { return {}; }
}

/** ISO-8601 week id, e.g. "2026-W30" — Monday-first, week 1 holds the year's first Thursday */
function isoWeekId(d: Date): string {
    const dt = new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()));
    const day = dt.getUTCDay() || 7; // Sun=0 → 7
    dt.setUTCDate(dt.getUTCDate() + 4 - day); // shift to the week's Thursday
    const yearStart = new Date(Date.UTC(dt.getUTCFullYear(), 0, 1));
    const week = Math.ceil(((dt.getTime() - yearStart.getTime()) / 86400000 + 1) / 7);
    return `${dt.getUTCFullYear()}-W${String(week).padStart(2, '0')}`;
}

/** Header progress ring — blocks done today */
function ProgressRing({ done, total }: { done: number; total: number }) {
    const r = 20;
    const C = 2 * Math.PI * r;
    const pct = total > 0 ? done / total : 0;
    return (
        <div className="relative w-[52px] h-[52px] flex-shrink-0" role="img" aria-label={`${done} of ${total} blocks done`}>
            <svg viewBox="0 0 52 52" className="w-full h-full -rotate-90">
                <circle cx="26" cy="26" r={r} fill="none" stroke="rgba(255,255,255,0.08)" strokeWidth="3" />
                <circle
                    cx="26" cy="26" r={r} fill="none"
                    stroke="#a9b6f0" strokeWidth="3" strokeLinecap="round"
                    strokeDasharray={C}
                    strokeDashoffset={C * (1 - pct)}
                    style={{ transition: 'stroke-dashoffset 0.7s cubic-bezier(0.4, 0, 0.2, 1)' }}
                />
            </svg>
            <span className="absolute inset-0 flex items-center justify-center text-[12px] font-semibold tabular-nums text-on-surface/85">
                {done}/{total}
            </span>
        </div>
    );
}

/** Tap-to-complete circle; doubles as a study-time progress ring */
function CheckCircle({
    completed, loading, hex, onClick, size = 22, progress = 0,
}: {
    completed: boolean; loading: boolean; hex: string;
    onClick: () => void; size?: number;
    /** 0..1 share of the planned time already studied */
    progress?: number;
}) {
    return (
        <button
            onClick={onClick}
            aria-label={completed ? 'Undo' : 'Mark complete'}
            title={completed ? 'Undo' : 'Mark complete'}
            className="relative flex-shrink-0 rounded-full bg-transparent border-0 p-0 cursor-pointer flex items-center justify-center after:absolute after:-inset-3 after:content-[''] after:rounded-full"
            style={{ width: size, height: size }}
        >
            <span
                className="absolute inset-0 rounded-full transition-all duration-300"
                style={
                    completed
                        ? { background: hex, opacity: 0.9 }
                        : { border: '1.5px solid rgba(255,255,255,0.4)' }
                }
            />
            {!completed && progress > 0 && (
                <svg className="absolute inset-0 -rotate-90 pointer-events-none" viewBox="0 0 22 22" aria-hidden>
                    <circle
                        cx="11" cy="11" r="10.25" fill="none"
                        stroke={hex} strokeWidth="1.5" strokeLinecap="round"
                        pathLength={100}
                        strokeDasharray={`${Math.max(2, Math.round(Math.min(progress, 1) * 100))} 100`}
                        opacity="0.9"
                    />
                </svg>
            )}
            {loading ? (
                <span className="relative w-3 h-3 rounded-full border-[1.5px] border-white/25 border-t-white animate-spin" />
            ) : completed ? (
                <motion.span
                    initial={{ scale: 0.4, opacity: 0 }}
                    animate={{ scale: 1, opacity: 1 }}
                    transition={{ type: 'spring', stiffness: 500, damping: 24 }}
                    className="material-symbols-outlined relative font-bold"
                    style={{ color: '#08090b', fontSize: Math.round(size * 0.58) }}
                >
                    check
                </motion.span>
            ) : null}
        </button>
    );
}

/** Page-range badge: quiet pill so numbers read as metadata, not content */
function PagePill({ pg, dim = false }: { pg: string; dim?: boolean }) {
    const t = pg.replace('pp.', '');
    const m = t.match(/^(\d+)\s*-\s*(\d+)$/);
    const label = m && m[1] === m[2] ? m[1] : t.replace(/-/g, '–');
    return (
        <span className={`flex-shrink-0 text-[10.5px] font-medium tabular-nums rounded-full px-2 py-[3px] leading-none ${
            dim ? 'text-on-surface-variant/35 bg-white/[0.04]' : 'text-on-surface-variant/75 bg-white/[0.07]'
        }`}>
            {label}
        </span>
    );
}

/** Small reading lines: title left, page range right */
function ReadingLines({ task, done }: { task: string; done: boolean }) {
    const items = parseItems(task);
    if (!items.length) return (
        <p className={`text-[15px] font-normal leading-snug mt-1 ${done ? 'line-through text-white/45' : 'text-white/90'}`}>{task}</p>
    );
    return (
        <div className="mt-1">
            {items.map((it, i) => (
                <div key={i} className="flex items-center gap-3 py-[3px]">
                    <span className={`flex-1 min-w-0 truncate text-[15px] font-normal leading-snug ${done ? 'line-through text-white/45' : 'text-white/90'}`}>
                        {it.t}
                    </span>
                    {it.pg && <PagePill pg={it.pg} dim={done} />}
                </div>
            ))}
        </div>
    );
}

/** Compact block digest: subject + readings with their page ranges.
    Circle completes; the row body (when onFocus is given) starts a session. */
/** iOS-style swipe row: drag the card left to reveal trailing action(s).
    Actions snap open past a threshold; tapping one runs it and closes. */
function SwipeRow({
    children, actions, radius = 16, shadow, border, innerGlow,
}: {
    children: React.ReactNode;
    actions: { icon: string; label: string; hex: string; onAction: () => void }[];
    radius?: number;
    /** Override the container's lift shadow (e.g. the hero's colored glow) */
    shadow?: string;
    /** Border on the rounded container (so it follows the corners cleanly) */
    border?: string;
    /** Inner rim light drawn by the overlay — hairline + bloom inside the edge */
    innerGlow?: string;
}) {
    const panelW = 76 * actions.length;
    const x = useMotionValue(0);
    // The panel rides in from beyond the right edge, 1:1 with the drag —
    // nothing ever sits behind the (possibly transparent) content, so nothing
    // bleeds through at rest and the reveal tracks the finger exactly.
    const panelX = useTransform(x, v => Math.max(panelW + v, 0));

    const close = () => animate(x, 0, { type: 'spring', stiffness: 500, damping: 44 });
    const open = () => animate(x, -panelW, { type: 'spring', stiffness: 500, damping: 44 });

    return (
        // Container owns the corner radius and clips square children, so the
        // action panel's edge meets the card flush (no rounded-corner gap).
        <div
            className="relative overflow-hidden"
            style={{
                borderRadius: radius,
                // Only the outer lift/glow here — the glass edge is an overlay
                // below, because a child's backdrop-filter paints over insets.
                boxShadow: shadow ?? '0 8px 24px -16px rgba(0,0,0,0.4)',
            }}
        >
            {/* Trailing actions, sliding in from the right */}
            <motion.div className="absolute inset-y-0 right-0 flex" style={{ width: panelW, x: panelX }}>
                {actions.map((a, i) => (
                    <button
                        key={i}
                        aria-label={a.label}
                        className="flex-1 flex flex-col items-center justify-center gap-1 border-0 cursor-pointer active:brightness-110"
                        style={{ background: `${a.hex}26`, color: a.hex }}
                        onClick={() => { a.onAction(); close(); }}
                    >
                        <span className="material-symbols-outlined text-[20px]">{a.icon}</span>
                        <span className="text-[10px] font-semibold tracking-wide">{a.label}</span>
                    </button>
                ))}
            </motion.div>
            {/* Draggable content sits on top and covers the actions when closed */}
            <motion.div
                drag="x"
                dragConstraints={{ left: -panelW, right: 0 }}
                dragElastic={0.06}
                dragMomentum={false}
                style={{ x, touchAction: 'pan-y' }}
                onDragEnd={(_, info) => {
                    if (info.offset.x < -panelW / 2 || info.velocity.x < -400) open();
                    else close();
                }}
                className="relative"
            >
                {children}
            </motion.div>
            {/* Glass edge drawn above the content so the card's backdrop-filter
                can't paint over it, and it traces the container's radius:
                hairline top edge + a soft bloom inside the border. */}
            <div
                aria-hidden
                className="absolute inset-0 pointer-events-none"
                style={{
                    borderRadius: radius,
                    border,
                    boxShadow: innerGlow ?? 'inset 0 1px 0 rgba(255,255,255,0.1), inset 0 0 24px rgba(255,255,255,0.04)',
                }}
            />
        </div>
    );
}

function CompactRow({
    slot, date, busy, toggle, meta, progress = 0, onFocus, storedPage,
}: {
    slot: Slot; date: string; busy: string | null;
    toggle: (date: string, name: string, cur: boolean) => void;
    meta?: string;
    progress?: number;
    onFocus?: () => void;
    /** Last page recorded on this task — shown passively when set */
    storedPage?: number;
}) {
    const c = subjectColor(slot.subject);
    return (
        <div className={`flex items-start gap-3.5 transition-opacity ${slot.completed ? 'opacity-45' : ''}`}>
            <CheckCircle
                completed={slot.completed}
                loading={busy === `${date}-${slot.name}`}
                hex={c.hex}
                progress={progress}
                onClick={() => toggle(date, slot.name, slot.completed)}
            />
            <div
                className={`flex-1 min-w-0 ${onFocus && !slot.completed ? 'cursor-pointer' : ''}`}
                onClick={onFocus && !slot.completed ? onFocus : undefined}
                title={onFocus && !slot.completed ? 'Start focus session' : undefined}
            >
                <div className="flex items-baseline justify-between gap-3">
                    <p className={`mono-label ${slot.completed ? 'opacity-60' : ''}`} style={{ color: c.hex }}>
                        {slot.subject}
                    </p>
                    <span className="flex items-baseline gap-2 flex-shrink-0 tabular-nums">
                        {storedPage && !slot.completed && (
                            <span className="text-[11px] font-medium" style={{ color: c.hex }}>p.{storedPage}</span>
                        )}
                        {meta && <span className="text-[12px] font-normal text-white/45">{meta}</span>}
                    </span>
                </div>
                <ReadingLines task={slot.task} done={slot.completed} />
            </div>
        </div>
    );
}

/** Checkbox-less list row: the whole row is the tap target.
    Completed rows render struck through (they stay listed for Upcoming;
    Catch up rows leave the list once completed). */
function ListRow({
    slot, date, busy, toggle, meta, armed = false,
}: {
    slot: Slot; date: string; busy: string | null;
    toggle: (date: string, name: string, cur: boolean) => void;
    meta?: string;
    /** Two-tap confirm state: first tap arms the row, second completes */
    armed?: boolean;
}) {
    const c = subjectColor(slot.subject);
    const isBusy = busy === `${date}-${slot.name}`;
    return (
        <button
            className={`w-full text-left bg-transparent border-0 p-0 cursor-pointer transition-opacity ${
                isBusy ? 'opacity-40' : slot.completed ? 'opacity-45' : ''
            }`}
            onClick={() => toggle(date, slot.name, slot.completed)}
            aria-label={slot.completed ? 'Undo' : 'Mark complete'}
            title={slot.completed ? 'Tap to undo' : 'Tap to mark complete'}
        >
            <div className="flex items-baseline justify-between gap-3">
                <p className={`mono-label ${slot.completed ? 'opacity-60' : ''}`} style={{ color: c.hex }}>
                    {slot.subject}
                </p>
                {armed ? (
                    <span className="text-[12px] font-medium text-primary flex-shrink-0">Tap again to confirm</span>
                ) : meta ? (
                    <span className="text-[12px] font-normal text-white/45 tabular-nums flex-shrink-0">{meta}</span>
                ) : null}
            </div>
            <ReadingLines task={slot.task} done={slot.completed} />
        </button>
    );
}

/** Subject filter chips: All + one per subject with count */
function SubjectChips({
    total, counts, active, onSelect,
}: {
    total: number;
    counts: Record<string, number>;
    active: string | null;
    onSelect: (subject: string | null) => void;
}) {
    return (
        <div className="flex gap-2 -mx-4 px-4 overflow-x-auto no-scrollbar pb-1">
            <button
                className={`flex-shrink-0 rounded-full px-4 py-2 text-[13px] font-normal whitespace-nowrap border-0 cursor-pointer transition-[color,background] active:scale-95 ${
                    !active ? 'bg-white text-[#0b0b0d]' : 'bg-white/[0.07] text-white/75 hover:text-white'
                }`}
                onClick={() => onSelect(null)}
            >
                All {total}
            </button>
            {Object.entries(counts).map(([subj, n]) => {
                const c = subjectColor(subj);
                const isActive = active === subj;
                return (
                    <button
                        key={subj}
                        className={`flex-shrink-0 rounded-full px-4 py-2 text-[13px] font-normal whitespace-nowrap border-0 cursor-pointer transition-[color,background] active:scale-95 flex items-center gap-[7px] ${
                            isActive ? 'bg-white text-[#0b0b0d]' : 'bg-white/[0.07] text-white/75 hover:text-white'
                        }`}
                        onClick={() => onSelect(isActive ? null : subj)}
                    >
                        <span className="w-[7px] h-[7px] rounded-full" style={{ background: c.hex }} />
                        {subj} · {n}
                    </button>
                );
            })}
        </div>
    );
}

/** Two-letter subject code for tight spaces (orbit satellites, timeline pills) */
function codeOf(subject: string): string {
    const initials = subject.split(/[\s&]+/).filter(Boolean).map(w => w[0]).join('').toUpperCase();
    return initials.length >= 2 ? initials.slice(0, 2) : subject.slice(0, 2).toUpperCase();
}

/** The "now" accent — lime, used only for the live time marker */
const NOW_HEX = '#d8e04a';

/** Schematic map of the day, 6am → 10pm: reading blocks as solid subject-colored
    pills, newspaper as a hatched pill, recall as a quiet one, and a dashed lime
    line at the current minute. Slot names anchor the windows; block minutes set
    the widths — a sketch of the day's shape, not a strict calendar. */
function DayTimeline({
    slots, dateStr, todayStr, newsDone, recallCount,
}: {
    slots: Slot[]; dateStr: string; todayStr: string;
    newsDone: boolean; recallCount: number;
}) {
    const START = 6, SPAN = 16, END = START + SPAN; // 6am → 10pm
    // Weekdays study around office hours: morning starts at 8, evening at 9pm.
    // Weekends keep the earlier, roomier windows.
    const [ty, tm, td] = dateStr.split('-').map(Number);
    const dow = new Date(ty, tm - 1, td).getDay();
    const isWeekday = dow >= 1 && dow <= 5;
    const anchorOf = (name: string, idx: number) => {
        const n = name.toLowerCase();
        if (n.includes('morning'))   return isWeekday ? 8 : 7.5;
        if (n.includes('afternoon') || n.includes('noon')) return 12.5;
        if (n.includes('evening'))   return isWeekday ? 21 : 18;
        if (n.includes('night'))     return isWeekday ? 21 : 20;
        return 8 + idx * 3.5;
    };

    interface Seg {
        key: string; label: string; start: number; hours: number;
        hex?: string; hatched?: boolean; dim: boolean;
    }
    const segs: Seg[] = slots.map((s, i) => {
        const start = anchorOf(s.name, i);
        // Clamp late blocks to the 10pm edge so a 9pm evening block doesn't
        // run off the map
        const hours = Math.min(Math.max((s.minutes || 60) / 60, 0.75), END - start);
        return {
            key: `slot-${s.name}`,
            label: codeOf(s.subject),
            start,
            hours,
            hex: subjectColor(s.subject).hex,
            dim: s.completed,
        };
    });
    segs.push({ key: 'news', label: 'News', start: 10.75, hours: 0.75, hatched: true, dim: newsDone });
    if (recallCount > 0) segs.push({ key: 'recall', label: `R·${recallCount}`, start: 17, hours: 0.75, dim: false });

    const pct = (h: number) => `${Math.min(Math.max(((h - START) / SPAN) * 100, 0), 100)}%`;

    // The live marker only makes sense on today's own map, during waking hours
    const now = plannerNow();
    const nowH = now.getHours() + now.getMinutes() / 60;
    const showNow = dateStr === todayStr && nowH >= START && nowH <= START + SPAN;

    return (
        <div className="card-quiet rounded-[24px] px-5 pt-4 pb-5">
            <div className="flex justify-between text-[11px] font-normal text-white/45 tabular-nums">
                <span className="text-white/70">6am</span>
                <span>10am</span><span>2pm</span><span>6pm</span>
                <span className="text-white/70">10pm</span>
            </div>
            <div className="relative h-[22px] lg:h-9 mt-3">
                {/* faint hour ruler */}
                <div className="absolute left-0 right-0 top-1/2 h-px bg-white/[0.06]" />
                {segs.map(seg => (
                    <div
                        key={seg.key}
                        title={seg.label}
                        className="absolute top-0 bottom-0 rounded-[7px] lg:rounded-[9px] flex items-center overflow-hidden"
                        style={{
                            left: pct(seg.start),
                            width: `max(${(seg.hours / SPAN) * 100}%, 18px)`,
                            background: seg.hatched
                                ? 'repeating-linear-gradient(115deg, rgba(255,255,255,0.14) 0 7px, rgba(255,255,255,0.04) 7px 14px)'
                                : seg.hex ?? 'rgba(255,255,255,0.08)',
                            opacity: seg.dim ? 0.35 : 1,
                        }}
                    >
                        {/* Labels only on pills wide enough to hold them */}
                        {seg.hours >= 1 && (
                            <span
                                className="hidden lg:block w-full text-center text-[11px] font-medium truncate px-1"
                                style={{ color: seg.hex ? '#111426' : 'rgba(255,255,255,0.8)' }}
                            >
                                {seg.label}
                            </span>
                        )}
                    </div>
                ))}
                {showNow && (
                    <div className="absolute -top-1.5 -bottom-1.5 w-0" style={{ left: pct(nowH) }}>
                        <div className="absolute inset-y-0 border-l-[1.5px] border-dashed" style={{ borderColor: `${NOW_HEX}cc` }} />
                        <div className="absolute -top-1 -translate-x-1/2 w-1.5 h-1.5 rounded-full" style={{ background: NOW_HEX }} />
                    </div>
                )}
            </div>
        </div>
    );
}

/** Tiny section label — mono eyebrow, optional trailing hint on the right */
function SectionLabel({ children, hint }: { children: React.ReactNode; hint?: React.ReactNode }) {
    return (
        <div className="flex items-center justify-between gap-3 mb-3 px-1">
            <p className="mono-label text-white/50">{children}</p>
            {hint && <span className="text-[13px] font-normal text-white/50">{hint}</span>}
        </div>
    );
}

/** Pomodoro focus session: 25 min focus / 5 min break cycles.
    Focus seconds are reported up via onStudyTick and persisted per task. */
const BREAK_HEX = '#7fd9f0';

/** A running session, mirrored to storage so tapping the notification (or any
    cold start) lands back on the timer instead of the day view. The countdown
    is timestamp-driven, so restoring these fields resumes it exactly. */
const LIVE_SESSION_KEY = 'liveFocusSession';

interface StoredSession {
    date: string;
    slotName: string;
    phase: 'focus' | 'break';
    phaseStartedAt: number;
    phaseBaseElapsed: number;
    paused: boolean;
    cycles: number;
    longBreak: boolean;
}

function readStoredSession(): StoredSession | null {
    try {
        const raw = localStorage.getItem(LIVE_SESSION_KEY);
        if (!raw) return null;
        const s = JSON.parse(raw) as StoredSession;
        // A session nobody came back to within 6h is abandoned, not resumable.
        if (Date.now() - s.phaseStartedAt > 6 * 3600_000) {
            localStorage.removeItem(LIVE_SESSION_KEY);
            return null;
        }
        return s;
    } catch { return null; }
}

function clearStoredSession() {
    try { localStorage.removeItem(LIVE_SESSION_KEY); } catch { /* quota */ }
}

function FocusSheet({
    slot, date, studiedSeconds, onStudyTick, onClose, onDone, onStopHere, busy, pace, resume,
}: {
    slot: Slot; date: string; studiedSeconds: number; onStudyTick: () => void;
    onClose: () => void; onDone: () => void;
    /** Record the page stopped at, then close without completing */
    onStopHere: (page: number) => void;
    busy: boolean;
    /** Learned per-subject pace, for a calibrated "planned ~" estimate */
    pace: Record<string, number>;
    /** Session picked back up after a relaunch, rather than started fresh */
    resume?: StoredSession | null;
}) {
    const [settings, setSettings] = useSettings();
    const [phase, setPhase] = useState<'focus' | 'break'>(resume?.phase ?? 'focus');
    // Timestamp-driven countdown: wall-clock survives a suspended/locked phone.
    // phaseStartedAt = when the current running span began; phaseBaseElapsed =
    // seconds already banked in this phase before that span (for pause support).
    const [phaseStartedAt, setPhaseStartedAt] = useState(() => resume?.phaseStartedAt ?? Date.now());
    const [phaseBaseElapsed, setPhaseBaseElapsed] = useState(resume?.phaseBaseElapsed ?? 0);
    // Pure re-render heartbeat — the countdown VALUE derives from timestamps,
    // not from counting these ticks.
    const [, setTick] = useState(0);
    const [paused, setPaused] = useState(resume?.paused ?? false);
    const [cycles, setCycles] = useState(resume?.cycles ?? 0);
    // Focus seconds accumulated this session — gates the "where did you stop?" step
    const [sessionSecs, setSessionSecs] = useState(0);
    // "Where did you stop?" interstitial + the page being picked
    const pageRange = pageRangeOf(slot.task);
    const hasPages = pageRange.total > 0;
    const [ending, setEnding] = useState(false);
    const [page, setPage] = useState(pageRange.maxEnd);
    // "Recall the main points" moment after a long, finished session
    const [recall, setRecall] = useState(false);
    const [recallLeft, setRecallLeft] = useState(60);
    // Every 4th focus phase earns the longer break
    const [longBreak, setLongBreak] = useState(resume?.longBreak ?? false);
    const [interruptions, setInterruptions] = useState(0);

    const chime = (kind: 'break' | 'focus') => { if (settings.chimes) playChime(kind); };

    // Parent recreates onStudyTick every render (state update per tick);
    // route through a ref so the interval isn't torn down each second
    const tickRef = useRef(onStudyTick);
    tickRef.current = onStudyTick;

    const focusSecs = settings.focusMin * 60;
    const breakSecs = (longBreak ? settings.longBreakMin : settings.breakMin) * 60;
    const phaseLen = phase === 'focus' ? focusSecs : breakSecs;

    // Heartbeat: the countdown VALUE comes from wall-clock timestamps (so a
    // suspended/locked phone doesn't freeze it), while study-seconds accrual
    // stays tick-based and foreground-only (never credit time the app slept).
    useEffect(() => {
        if (paused) return;
        const t = window.setInterval(() => {
            setTick(x => (x + 1) % 1_000_000);
            if (phase === 'focus' && document.visibilityState === 'visible') {
                tickRef.current();
                setSessionSecs(s => s + 1);
            }
            const elapsed = phaseBaseElapsed + (Date.now() - phaseStartedAt) / 1000;
            if (elapsed >= phaseLen) {
                // A flip discovered well past its moment means the app was
                // asleep when it happened — the phase-end notification already
                // chimed, so replaying it now would be a stale double.
                const late = elapsed - phaseLen > 5;
                if (phase === 'focus') {
                    setCycles(c => { const n = c + 1; setLongBreak(n % 4 === 0); return n; });
                    setPhase('break');
                    if (!late) chime('break');
                } else {
                    setPhase('focus');
                    setLongBreak(false);
                    if (!late) chime('focus');
                }
                setPhaseBaseElapsed(0);
                setPhaseStartedAt(Date.now());
            }
        }, 1000);
        return () => window.clearInterval(t);
    }, [paused, phase, phaseStartedAt, phaseBaseElapsed, phaseLen]);

    // Local notification for the moment the current phase ends — so the
    // pomodoro survives a locked screen. Native-only; no-op on web.
    useEffect(() => {
        if (paused) { cancelPhaseEnd(); return; }
        const endAt = phaseStartedAt + (phaseLen - phaseBaseElapsed) * 1000;
        // The chime rides on the notification so a locked phone still sounds
        // the phase change; in-foreground presentation is muted (see
        // capacitor.config) and the in-app chime plays instead.
        if (phase === 'focus') {
            schedulePhaseEnd(endAt, 'Break time', `${longBreak ? settings.longBreakMin : settings.breakMin}-minute break`, 'chime-break.caf');
        } else {
            schedulePhaseEnd(endAt, 'Back to focus', `${slot.subject} — ${slot.name}`, 'chime-focus.caf');
        }
    }, [phase, phaseStartedAt, phaseBaseElapsed, paused, phaseLen, longBreak]);

    // Live Activity: the same countdown on the Lock Screen and in the Dynamic
    // Island. Driven by the phase timestamps, so iOS keeps ticking it natively
    // while the app is backgrounded — no updates needed between phases.
    const activityStarted = useRef(false);
    const lastActivityPhase = useRef(phase);
    useEffect(() => {
        const endsAt = phaseStartedAt + (phaseLen - phaseBaseElapsed) * 1000;
        const state: PomodoroState = {
            phase,
            endsAt,
            // Virtual phase start, so the progress bar spans the whole phase
            // even after a pause banked part of it.
            startedAt: phaseStartedAt - phaseBaseElapsed * 1000,
            paused,
            remaining: Math.ceil(Math.max(0, paused ? phaseLen - phaseBaseElapsed : (endsAt - Date.now()) / 1000)),
            cycles,
            longBreak,
            // Only a phase flip is worth a banner; pause/resume update quietly.
            alert: lastActivityPhase.current !== phase,
        };
        lastActivityPhase.current = phase;
        // `slot.name` is the time-of-day block ("Morning"); the reading title is
        // what identifies the session at a glance.
        const title = summarizeTask(slot.task);
        if (activityStarted.current) {
            updatePomodoroActivity(state);
        } else {
            activityStarted.current = true;
            startPomodoroActivity(
                { subject: slot.subject, task: title, colorHex: subjectColor(slot.subject).hex },
                state,
            );
        }
        // Mirrored to storage so a tap on the notification (which cold-starts
        // the web layer) reopens this timer rather than the day view.
        try {
            localStorage.setItem(LIVE_SESSION_KEY, JSON.stringify({
                date, slotName: slot.name, phase, phaseStartedAt, phaseBaseElapsed,
                paused, cycles, longBreak,
            } satisfies StoredSession));
        } catch { /* quota */ }
    }, [phase, phaseStartedAt, phaseBaseElapsed, paused, phaseLen, longBreak, cycles]);

    // Ask notification permission once when a session opens; cancel any
    // pending phase-end and tear down the Live Activity when it closes
    // (unmount covers the close button too).
    useEffect(() => {
        ensurePermission();
        return () => { cancelPhaseEnd(); endPomodoroActivity(); clearStoredSession(); };
    }, []);

    // Screen wake lock — keep the display on through a session, re-acquire on return
    useEffect(() => {
        let lock: WakeLockSentinel | null = null;
        let released = false;
        const request = async () => {
            try { lock = (await navigator.wakeLock?.request('screen')) ?? null; }
            catch { /* denied or unsupported */ }
        };
        const onVis = () => { if (document.visibilityState === 'visible' && !released) request(); };
        request();
        document.addEventListener('visibilitychange', onVis);
        return () => {
            released = true;
            document.removeEventListener('visibilitychange', onVis);
            lock?.release().catch(() => { /* already gone */ });
        };
    }, []);

    // Count times focus was broken away from (backgrounded mid-focus)
    const focusState = useRef({ phase, paused });
    focusState.current = { phase, paused };
    useEffect(() => {
        const onHide = () => {
            const s = focusState.current;
            if (document.visibilityState === 'hidden' && s.phase === 'focus' && !s.paused) {
                setInterruptions(n => n + 1);
            }
        };
        document.addEventListener('visibilitychange', onHide);
        return () => document.removeEventListener('visibilitychange', onHide);
    }, []);

    // Ambient bed: only while focusing, unpaused, and enabled
    const ambientOn = settings.ambient && phase === 'focus' && !paused;
    useEffect(() => {
        if (!ambientOn) { stopAmbient(); return; }
        startAmbient();
        // A call or Siri can interrupt the native loop while we're away;
        // kick it again whenever the app comes back into view.
        const onVis = () => { if (document.visibilityState === 'visible') startAmbient(); };
        document.addEventListener('visibilitychange', onVis);
        return () => document.removeEventListener('visibilitychange', onVis);
    }, [ambientOn]);
    useEffect(() => () => stopAmbient(), []);

    const c = subjectColor(slot.subject);
    const items = parseItems(slot.task);
    const elapsedNow = paused ? phaseBaseElapsed : phaseBaseElapsed + (Date.now() - phaseStartedAt) / 1000;
    // Whole seconds — elapsedNow is fractional wall-clock time
    const remaining = Math.ceil(Math.max(0, phaseLen - elapsedNow));

    // Pause banks the running span; resume starts a fresh one from now
    const togglePause = () => {
        if (!paused) {
            setPhaseBaseElapsed(be => be + (Date.now() - phaseStartedAt) / 1000);
            setPaused(true);
        } else {
            setPhaseStartedAt(Date.now());
            setPaused(false);
        }
    };
    const mm = String(Math.floor(remaining / 60)).padStart(2, '0');
    const ss = String(remaining % 60).padStart(2, '0');
    const onBreak = phase === 'break';
    const phaseHex = onBreak ? BREAK_HEX : c.hex;
    const studiedMin = Math.floor(studiedSeconds / 60);
    // Calibrated estimate when the subject has a learned pace, else the scheduler's
    const plannedEst = calibratedMinutes(slot, pace) ?? (typeof slot.minutes === 'number' && slot.minutes > 0 ? slot.minutes : null);

    // Closing after a real stretch of focus offers the "where did you stop?" step;
    // a quick peek (<5 min) just closes, as before.
    const requestClose = () => {
        if (hasPages && sessionSecs >= 300) setEnding(true);
        else onClose();
    };

    // "Finished it" → offer the recall moment before completing. No minimum
    // session length: foreground seconds undercount real reading (a locked
    // phone accrues none), and the moment is skippable anyway.
    const finish = () => {
        if (settings.recall) setRecall(true);
        else onDone();
    };

    // Controls tapped on the Live Activity itself. Routed through a ref so the
    // subscription is set up once, but always sees current state.
    const actionRef = useRef<(a: PomodoroAction) => void>(() => { /* set below */ });
    actionRef.current = (a: PomodoroAction) => {
        if (a === 'pause' && !paused) togglePause();
        else if (a === 'resume' && paused) togglePause();
        else if (a === 'restart') {
            setPhaseBaseElapsed(0);
            setPhaseStartedAt(Date.now());
            setPaused(false);
        } else if (a === 'stop') onClose();
    };
    useEffect(() => onPomodoroAction(a => actionRef.current(a)), []);

    // Recall countdown — auto-advances to completion at zero
    useEffect(() => {
        if (!recall) return;
        if (recallLeft <= 0) { onDone(); return; }
        const t = window.setTimeout(() => setRecallLeft(n => n - 1), 1000);
        return () => window.clearTimeout(t);
    }, [recall, recallLeft]);

    // ── "Book closed" — a 60s recall moment before the task is marked done ──
    if (recall) {
        const rmm = String(Math.floor(recallLeft / 60)).padStart(2, '0');
        const rss = String(recallLeft % 60).padStart(2, '0');
        return (
            <motion.div
                initial={{ opacity: 0, y: 24 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: 24 }}
                transition={{ type: 'spring', stiffness: 300, damping: 32 }}
                className="fixed inset-0 z-[70] flex flex-col bg-[#08090b]/85 backdrop-blur-2xl px-8 pb-10 pt-[calc(env(safe-area-inset-top)+1.5rem)]"
            >
                <div className="flex justify-end">
                    <button
                        aria-label="Skip recall"
                        className="w-10 h-10 rounded-full glass-chip flex items-center justify-center border-0 cursor-pointer text-on-surface-variant/70"
                        onClick={onDone}
                    >
                        <span className="material-symbols-outlined text-[20px]">close</span>
                    </button>
                </div>

                <div className="flex-1 flex flex-col items-center justify-center text-center min-h-0">
                    <p className="mono-label" style={{ color: c.hex }}>{slot.subject}</p>
                    <h2 className="font-display text-[24px] font-semibold text-on-surface tracking-tight mt-1.5">Book closed</h2>
                    <p className="text-[14px] leading-snug text-on-surface/75 mt-2 max-w-[260px]">Recall the 3 main points out loud</p>
                    <span className="pixel text-[60px] mt-8 leading-none text-white">
                        {rmm}:{rss}
                    </span>
                </div>

                <div className="space-y-3">
                    <button
                        className="w-full rounded-full py-4 text-[16px] font-medium border-0 cursor-pointer flex items-center justify-center gap-2 active:scale-[0.985] transition-transform bg-white text-[#0b0b0d]"
                        onClick={onDone}
                    >
                        {busy ? (
                            <span className="w-4 h-4 rounded-full border-[1.5px] border-black/20 border-t-black/70 animate-spin" />
                        ) : (
                            <span className="material-symbols-outlined text-[20px]">check</span>
                        )}
                        Done
                    </button>
                    <button
                        className="w-full bg-transparent border-0 cursor-pointer py-1 text-[13px] font-medium text-on-surface-variant/50 hover:text-on-surface-variant/80"
                        onClick={onDone}
                    >
                        Skip
                    </button>
                </div>
            </motion.div>
        );
    }

    // ── "Where did you stop?" — same backdrop, swapped content ──
    if (ending) {
        return (
            <motion.div
                initial={{ opacity: 0, y: 24 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: 24 }}
                transition={{ type: 'spring', stiffness: 300, damping: 32 }}
                className="fixed inset-0 z-[70] flex flex-col bg-[#08090b]/85 backdrop-blur-2xl px-8 pb-10 pt-[calc(env(safe-area-inset-top)+1.5rem)]"
            >
                <div className="flex justify-between">
                    <button
                        aria-label="Back to timer"
                        className="w-10 h-10 rounded-full glass-chip flex items-center justify-center border-0 cursor-pointer text-on-surface-variant/70"
                        onClick={() => setEnding(false)}
                    >
                        <span className="material-symbols-outlined text-[20px]">arrow_back</span>
                    </button>
                    <button
                        aria-label="Close focus session"
                        className="w-10 h-10 rounded-full glass-chip flex items-center justify-center border-0 cursor-pointer text-on-surface-variant/70"
                        onClick={onClose}
                    >
                        <span className="material-symbols-outlined text-[20px]">close</span>
                    </button>
                </div>

                <div className="flex-1 flex flex-col items-center justify-center text-center min-h-0">
                    <p className="mono-label" style={{ color: c.hex }}>{slot.subject}</p>
                    <h2 className="font-display text-[24px] font-semibold text-on-surface tracking-tight mt-1.5">Where did you stop?</h2>

                    <div className="mt-10 flex items-center gap-7">
                        <button
                            aria-label="Previous page"
                            disabled={page <= pageRange.minStart}
                            className="w-12 h-12 rounded-full glass-chip flex items-center justify-center border-0 cursor-pointer text-on-surface-variant/70 disabled:opacity-25"
                            onClick={() => setPage(p => Math.max(pageRange.minStart, p - 1))}
                        >
                            <span className="material-symbols-outlined text-[22px]">remove</span>
                        </button>
                        <span className="pixel text-[42px] leading-none text-white w-[100px]">
                            {page}
                        </span>
                        <button
                            aria-label="Next page"
                            disabled={page >= pageRange.maxEnd}
                            className="w-12 h-12 rounded-full glass-chip flex items-center justify-center border-0 cursor-pointer text-on-surface-variant/70 disabled:opacity-25"
                            onClick={() => setPage(p => Math.min(pageRange.maxEnd, p + 1))}
                        >
                            <span className="material-symbols-outlined text-[22px]">add</span>
                        </button>
                    </div>
                    <p className="text-[12px] text-on-surface-variant/50 mt-5 tabular-nums">
                        of pp. {pageRange.minStart}–{pageRange.maxEnd}
                    </p>
                </div>

                <div className="space-y-3">
                    <button
                        className="w-full rounded-full py-4 text-[16px] font-medium border-0 cursor-pointer flex items-center justify-center gap-2 active:scale-[0.985] transition-transform bg-white text-[#0b0b0d]"
                        onClick={finish}
                    >
                        {busy ? (
                            <span className="w-4 h-4 rounded-full border-[1.5px] border-black/20 border-t-black/70 animate-spin" />
                        ) : (
                            <span className="material-symbols-outlined text-[20px]">check</span>
                        )}
                        Finished it
                    </button>
                    <button
                        className="w-full bg-transparent border-0 cursor-pointer py-1 text-[13px] font-medium text-on-surface-variant/50 hover:text-on-surface-variant/80"
                        onClick={() => onStopHere(page)}
                    >
                        Stopped here
                    </button>
                </div>
            </motion.div>
        );
    }

    return (
        <motion.div
            initial={{ opacity: 0, y: 24 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 24 }}
            transition={{ type: 'spring', stiffness: 300, damping: 32 }}
            className="fixed inset-0 z-[70] flex flex-col bg-[#08090b]/85 backdrop-blur-2xl px-8 pb-10 pt-[calc(env(safe-area-inset-top)+1.5rem)]"
        >
            <div className="flex justify-between">
                <button
                    aria-label={settings.ambient ? 'Mute ambient noise' : 'Play ambient noise'}
                    className="w-10 h-10 rounded-full glass-chip flex items-center justify-center border-0 cursor-pointer text-on-surface-variant/70"
                    onClick={() => setSettings({ ambient: !settings.ambient })}
                >
                    <span className="material-symbols-outlined text-[20px]">{settings.ambient ? 'volume_up' : 'volume_off'}</span>
                </button>
                <button
                    aria-label="Close focus session"
                    className="w-10 h-10 rounded-full glass-chip flex items-center justify-center border-0 cursor-pointer text-on-surface-variant/70"
                    onClick={requestClose}
                >
                    <span className="material-symbols-outlined text-[20px]">close</span>
                </button>
            </div>

            <div className="flex-1 flex flex-col items-center justify-center text-center min-h-0">
                <p className="mono-label" style={{ color: c.hex }}>{slot.name}</p>
                <h2 className="font-display text-[24px] font-semibold text-on-surface tracking-tight mt-1.5">{slot.subject}</h2>

                <div className="mt-5 space-y-2 max-w-[320px] w-full">
                    {items.length ? items.map((it, i) => (
                        <div key={i} className="flex items-center justify-center gap-3">
                            <span className="text-[14px] leading-snug text-on-surface/75 min-w-0">{it.t}</span>
                            {it.pg && <PagePill pg={it.pg} />}
                        </div>
                    )) : (
                        <p className="text-[14px] leading-snug text-on-surface/75">{slot.task}</p>
                    )}
                </div>

                {/* Phase chip */}
                <span
                    className="mt-9 rounded-full px-4 py-2 mono-label leading-none"
                    style={{ background: `${phaseHex}1f`, color: phaseHex }}
                >
                    {onBreak ? (longBreak ? 'Long break' : 'Break') : 'Focus'}
                </span>

                {/* Countdown — tap to pause/resume */}
                <button
                    className={`bg-transparent border-0 p-0 cursor-pointer pixel text-[60px] mt-3 leading-none transition-opacity ${paused ? 'opacity-40' : 'opacity-100'} text-white`}
                    onClick={togglePause}
                    aria-label={paused ? 'Resume timer' : 'Pause timer'}
                >
                    {mm}:{ss}
                </button>
                <p className="text-[12px] text-on-surface-variant/50 mt-2.5 tabular-nums">
                    {paused ? 'Paused — tap the timer to resume'
                        : `studied ${fmtMinutes(Math.max(studiedMin, 0))}${plannedEst ? ` · planned ~${fmtMinutes(plannedEst)}` : ''}`}
                </p>
                {interruptions > 0 && (
                    <p className="text-[11px] text-on-surface-variant/40 mt-1 tabular-nums">
                        {interruptions} interruption{interruptions === 1 ? '' : 's'}
                    </p>
                )}

                {/* Completed pomodoros */}
                {cycles > 0 && (
                    <div className="flex gap-1.5 mt-4">
                        {Array.from({ length: Math.min(cycles, 8) }).map((_, i) => (
                            <span key={i} className="w-1.5 h-1.5 rounded-full" style={{ background: c.hex, opacity: 0.85 }} />
                        ))}
                    </div>
                )}

                {onBreak && (
                    <button
                        className="mt-4 bg-transparent border-0 cursor-pointer text-[12px] font-medium text-on-surface-variant/50 hover:text-on-surface-variant/80"
                        onClick={() => { setPhase('focus'); setPhaseBaseElapsed(0); setPhaseStartedAt(Date.now()); setLongBreak(false); chime('focus'); }}
                    >
                        Skip break
                    </button>
                )}
            </div>

            <button
                className="w-full rounded-full py-4 text-[16px] font-medium border-0 cursor-pointer flex items-center justify-center gap-2 active:scale-[0.985] transition-transform bg-white text-[#0b0b0d]"
                onClick={() => hasPages ? setEnding(true) : finish()}
            >
                {busy ? (
                    <span className="w-4 h-4 rounded-full border-[1.5px] border-black/20 border-t-black/70 animate-spin" />
                ) : (
                    <span className="material-symbols-outlined text-[20px]">check</span>
                )}
                Mark complete
            </button>
        </motion.div>
    );
}

/** −/value/+ stepper: 32px round chips flanking a large tabular value */
function Stepper({
    label, value, min, max, step, onChange,
}: {
    label: string; value: number; min: number; max: number; step: number;
    onChange: (v: number) => void;
}) {
    const set = (v: number) => onChange(Math.min(max, Math.max(min, v)));
    return (
        <div className="flex items-center justify-between">
            <span className="text-[14px] text-on-surface/85">{label}</span>
            <div className="flex items-center gap-4">
                <button
                    aria-label={`Decrease ${label}`}
                    disabled={value <= min}
                    className="w-8 h-8 rounded-full glass-chip flex items-center justify-center border-0 cursor-pointer text-on-surface-variant/70 disabled:opacity-30"
                    onClick={() => set(value - step)}
                >
                    <span className="material-symbols-outlined text-[18px]">remove</span>
                </button>
                <span className="pixel text-[22px] text-white w-10 text-center">{value}</span>
                <button
                    aria-label={`Increase ${label}`}
                    disabled={value >= max}
                    className="w-8 h-8 rounded-full glass-chip flex items-center justify-center border-0 cursor-pointer text-on-surface-variant/70 disabled:opacity-30"
                    onClick={() => set(value + step)}
                >
                    <span className="material-symbols-outlined text-[18px]">add</span>
                </button>
            </div>
        </div>
    );
}

/** iOS-style glass switch row */
function ToggleRow({ label, on, onChange }: { label: string; on: boolean; onChange: (v: boolean) => void }) {
    return (
        <button
            className="w-full flex items-center justify-between bg-transparent border-0 p-0 cursor-pointer"
            role="switch"
            aria-checked={on}
            aria-label={label}
            onClick={() => onChange(!on)}
        >
            <span className="text-[14px] text-on-surface/85">{label}</span>
            <span
                className="relative w-[46px] h-[28px] rounded-full transition-colors flex-shrink-0"
                style={{ background: on ? '#a9b6f0' : 'rgba(255,255,255,0.12)' }}
            >
                <span
                    className="absolute top-[3px] w-[22px] h-[22px] rounded-full bg-white transition-all"
                    style={{ left: on ? '21px' : '3px' }}
                />
            </span>
        </button>
    );
}

/** Full-screen settings sheet: focus lengths, sounds, and the reminder topic */
function SettingsSheet({ onClose }: { onClose: () => void }) {
    const [settings, setSettings] = useSettings();
    const [topic, setTopic] = useState('');
    const savedTopic = useRef('');

    useEffect(() => {
        axios.get(`${API}/api/preferences/ntfy_topic`).then(res => {
            const v = typeof res.data?.value === 'string' ? res.data.value : '';
            savedTopic.current = v;
            setTopic(v);
        }).catch(() => { /* offline — leave blank */ });
    }, []);

    const saveTopic = () => {
        const v = topic.trim();
        if (v === savedTopic.current) return;
        savedTopic.current = v;
        axios.post(`${API}/api/preferences`, { key: 'ntfy_topic', value: v }).catch(() => { /* retry on next blur */ });
    };

    return (
        <motion.div
            initial={{ opacity: 0, y: 24 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 24 }}
            transition={{ type: 'spring', stiffness: 300, damping: 32 }}
            className="fixed inset-0 z-[70] flex flex-col bg-[#08090b]/85 backdrop-blur-2xl px-8 pb-10 pt-[calc(env(safe-area-inset-top)+1.5rem)]"
        >
            <div className="flex items-center justify-between">
                <h2 className="font-display text-[22px] font-semibold text-on-surface tracking-tight">Settings</h2>
                <button
                    aria-label="Close settings"
                    className="w-10 h-10 rounded-full glass-chip flex items-center justify-center border-0 cursor-pointer text-on-surface-variant/70"
                    onClick={onClose}
                >
                    <span className="material-symbols-outlined text-[20px]">close</span>
                </button>
            </div>

            <div className="flex-1 overflow-y-auto no-scrollbar mt-6 space-y-4">
                <div className="glass-card rounded-[24px] px-5 py-5 space-y-5">
                    <p className="mono-label text-white/50">Session lengths</p>
                    <Stepper label="Focus" value={settings.focusMin} min={15} max={60} step={5}
                        onChange={v => setSettings({ focusMin: v })} />
                    <Stepper label="Break" value={settings.breakMin} min={3} max={15} step={1}
                        onChange={v => setSettings({ breakMin: v })} />
                    <Stepper label="Long break" value={settings.longBreakMin} min={10} max={30} step={5}
                        onChange={v => setSettings({ longBreakMin: v })} />
                </div>

                <div className="glass-card rounded-[24px] px-5 py-5 space-y-4">
                    <p className="mono-label text-white/50">Sound</p>
                    <ToggleRow label="Phase chimes" on={settings.chimes} onChange={v => setSettings({ chimes: v })} />
                    <ToggleRow label="Ambient noise" on={settings.ambient} onChange={v => setSettings({ ambient: v })} />
                </div>

                <div className="glass-card rounded-[24px] px-5 py-5 space-y-4">
                    <p className="mono-label text-white/50">Memory</p>
                    <ToggleRow label="Recall after finishing" on={settings.recall} onChange={v => setSettings({ recall: v })} />
                </div>

                <div className="glass-card rounded-[24px] px-5 py-5">
                    <p className="mono-label text-white/50 mb-3">Daily reminder topic</p>
                    <input
                        type="text"
                        value={topic}
                        placeholder="ntfy.sh topic"
                        className="w-full bg-white/[0.06] rounded-xl px-4 py-3 text-white placeholder:text-on-surface-variant/35 border-0 outline-none text-[14px]"
                        onChange={e => setTopic(e.target.value)}
                        onBlur={saveTopic}
                    />
                    <p className="text-on-surface-variant/40 text-[11px] mt-2">Get a 6 AM plan notification via the ntfy app</p>
                </div>
            </div>
        </motion.div>
    );
}

/** Standalone "log pages" sheet — record how far you've read on a task
    without running a focus session. Writes the last page reached. */
function PagePicker({
    slot, initialPage, onSave, onClose,
}: {
    slot: Slot; initialPage: number;
    onSave: (page: number) => void; onClose: () => void;
}) {
    const range = pageRangeOf(slot.task);
    const [page, setPage] = useState(Math.min(range.maxEnd, Math.max(range.minStart, initialPage)));
    const c = subjectColor(slot.subject);

    return (
        <motion.div
            initial={{ opacity: 0, y: 24 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 24 }}
            transition={{ type: 'spring', stiffness: 300, damping: 32 }}
            // z-[80]: must stack above the backlog list sheet (z-[70]), which can open it
            className="fixed inset-0 z-[80] flex flex-col bg-[#08090b]/85 backdrop-blur-2xl px-8 pb-10 pt-[calc(env(safe-area-inset-top)+1.5rem)]"
        >
            <div className="flex justify-end">
                <button
                    aria-label="Close"
                    className="w-10 h-10 rounded-full glass-chip flex items-center justify-center border-0 cursor-pointer text-on-surface-variant/70"
                    onClick={onClose}
                >
                    <span className="material-symbols-outlined text-[20px]">close</span>
                </button>
            </div>

            <div className="flex-1 flex flex-col items-center justify-center text-center min-h-0">
                <p className="mono-label" style={{ color: c.hex }}>{slot.subject}</p>
                <h2 className="font-display text-[24px] font-semibold text-on-surface tracking-tight mt-1.5">Pages read?</h2>

                <div className="mt-10 flex items-center gap-7">
                    <button
                        aria-label="Fewer pages"
                        disabled={page <= range.minStart}
                        className="w-12 h-12 rounded-full glass-chip flex items-center justify-center border-0 cursor-pointer text-on-surface-variant/70 disabled:opacity-25"
                        onClick={() => setPage(p => Math.max(range.minStart, p - 1))}
                    >
                        <span className="material-symbols-outlined text-[22px]">remove</span>
                    </button>
                    <span className="pixel text-[42px] leading-none text-white w-[100px]">
                        {page}
                    </span>
                    <button
                        aria-label="More pages"
                        disabled={page >= range.maxEnd}
                        className="w-12 h-12 rounded-full glass-chip flex items-center justify-center border-0 cursor-pointer text-on-surface-variant/70 disabled:opacity-25"
                        onClick={() => setPage(p => Math.min(range.maxEnd, p + 1))}
                    >
                        <span className="material-symbols-outlined text-[22px]">add</span>
                    </button>
                </div>
                <p className="text-[12px] text-on-surface-variant/50 mt-5 tabular-nums">
                    of pp. {range.minStart}–{range.maxEnd}
                </p>
            </div>

            <div className="space-y-3">
                <button
                    className="w-full rounded-full py-4 text-[15px] font-semibold border-0 cursor-pointer flex items-center justify-center gap-2 active:scale-[0.985] transition-transform"
                    style={{ background: `${c.hex}26`, border: `1.5px solid ${c.hex}59`, color: c.hex }}
                    onClick={() => onSave(page)}
                >
                    <span className="material-symbols-outlined text-[20px]">bookmark</span>
                    Save
                </button>
                <button
                    className="w-full bg-transparent border-0 cursor-pointer py-1 text-[13px] font-medium text-on-surface-variant/50 hover:text-on-surface-variant/80"
                    onClick={onClose}
                >
                    Cancel
                </button>
            </div>
        </motion.div>
    );
}

/** Confidence → dot colour + label. Warm = weak, blue = medium, green = strong. */
const CONF_DOT: Record<Confidence, { hex: string; label: string }> = {
    weak:   { hex: '#f6a58a', label: 'Weak' },
    medium: { hex: '#a9b6f0', label: 'Medium' },
    strong: { hex: '#7ee0a8', label: 'Strong' },
};

/** Recall ratings, in escalating-ease order, with their button colours. */
const RATINGS: { key: Rating; label: string; hex: string }[] = [
    { key: 'again', label: 'Again', hex: '#f6a58a' },
    { key: 'hard',  label: 'Hard',  hex: '#f5c76b' },
    { key: 'good',  label: 'Good',  hex: '#a9b6f0' },
    { key: 'easy',  label: 'Easy',  hex: '#7ee0a8' },
];

/** Compact "next due" label for a rating preview: days, or months past ~30d */
function fmtDue(days: number): string {
    return days >= 30 ? `${Math.round(days / 30)}mo` : `${days}d`;
}

/** The 60s "book closed" recall moment, for tasks completed by button. The
    focus flow has its own copy of this pause after a long session; this one
    fires on a plain mark-complete. Done, Skip and the countdown reaching zero
    all continue to completion — the pause is a nudge, never a gate. */
function RecallMoment({ slot, onDone }: { slot: Slot; onDone: () => void }) {
    const [left, setLeft] = useState(60);
    useEffect(() => {
        if (left <= 0) { onDone(); return; }
        const t = window.setTimeout(() => setLeft(n => n - 1), 1000);
        return () => window.clearTimeout(t);
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [left]);

    const c = subjectColor(slot.subject);
    const mm = String(Math.floor(left / 60)).padStart(2, '0');
    const ss = String(left % 60).padStart(2, '0');
    return (
        <motion.div
            initial={{ opacity: 0, y: 24 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 24 }}
            transition={{ type: 'spring', stiffness: 300, damping: 32 }}
            className="fixed inset-0 z-[70] flex flex-col bg-[#08090b]/85 backdrop-blur-2xl px-8 pb-10 pt-[calc(env(safe-area-inset-top)+1.5rem)]"
        >
            <div className="flex justify-end">
                <button
                    aria-label="Skip recall"
                    className="w-10 h-10 rounded-full glass-chip flex items-center justify-center border-0 cursor-pointer text-on-surface-variant/70"
                    onClick={onDone}
                >
                    <span className="material-symbols-outlined text-[20px]">close</span>
                </button>
            </div>

            <div className="flex-1 flex flex-col items-center justify-center text-center min-h-0">
                <p className="mono-label" style={{ color: c.hex }}>{slot.subject}</p>
                <h2 className="font-display text-[24px] font-semibold text-on-surface tracking-tight mt-1.5">Book closed</h2>
                <p className="text-[14px] leading-snug text-on-surface/75 mt-2 max-w-[260px]">Recall the 3 main points out loud</p>
                <span className="pixel text-[60px] mt-8 leading-none text-white">
                    {mm}:{ss}
                </span>
            </div>

            <div className="space-y-3">
                <button
                    className="w-full rounded-full py-4 text-[16px] font-medium border-0 cursor-pointer flex items-center justify-center gap-2 active:scale-[0.985] transition-transform bg-white text-[#0b0b0d]"
                    onClick={onDone}
                >
                    <span className="material-symbols-outlined text-[20px]">check</span>
                    Done
                </button>
                <button
                    className="w-full bg-transparent border-0 cursor-pointer py-1 text-[13px] font-medium text-on-surface-variant/50 hover:text-on-surface-variant/80"
                    onClick={onDone}
                >
                    Skip
                </button>
            </div>
        </motion.div>
    );
}

/** Full-screen recall: read the chapter, recall it out loud, then self-rate.
    The rating advances the SM-2 state; the confidence chips override the level. */
function RecallSheet({
    rev, onRate, onSetConfidence, onClose,
}: {
    rev: DueReview;
    onRate: (rating: Rating) => void;
    onSetConfidence: (level: Confidence) => void;
    onClose: () => void;
}) {
    const c = subjectColor(rev.subject);
    const [conf, setConf] = useState<Confidence>(rev.confidence);

    const pickConfidence = (level: Confidence) => {
        setConf(level);
        onSetConfidence(level);
    };
    const rate = (rating: Rating) => { onRate(rating); onClose(); };

    return (
        <motion.div
            initial={{ opacity: 0, y: 24 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 24 }}
            transition={{ type: 'spring', stiffness: 300, damping: 32 }}
            className="fixed inset-0 z-[70] flex flex-col bg-[#08090b]/85 backdrop-blur-2xl px-8 pb-10 pt-[calc(env(safe-area-inset-top)+1.5rem)]"
        >
            <div className="flex justify-between">
                <span className="mono-label text-white/50 self-center">
                    Recall
                </span>
                <button
                    aria-label="Close recall"
                    className="w-10 h-10 rounded-full glass-chip flex items-center justify-center border-0 cursor-pointer text-on-surface-variant/70"
                    onClick={onClose}
                >
                    <span className="material-symbols-outlined text-[20px]">close</span>
                </button>
            </div>

            <div className="flex-1 flex flex-col items-center justify-center text-center min-h-0">
                <p className="mono-label" style={{ color: c.hex }}>{rev.subject}</p>
                <h2 className="font-display text-[23px] font-semibold text-on-surface tracking-tight mt-2 max-w-[300px] leading-snug">
                    {rev.chapter}
                </h2>
                <p className="text-[12px] text-on-surface-variant/45 mt-2 tabular-nums">{rev.pages}</p>
                <p className="text-[14px] leading-snug text-on-surface/75 mt-8 max-w-[260px]">
                    Recall the key points out loud, then rate how it went
                </p>

                {/* Confidence override — seeded from the derived level */}
                <div className="flex items-center gap-2 mt-8">
                    {(['weak', 'medium', 'strong'] as const).map(level => {
                        const active = conf === level;
                        const d = CONF_DOT[level];
                        return (
                            <button
                                key={level}
                                className="rounded-full px-3.5 py-1.5 text-[12px] font-medium border-0 cursor-pointer flex items-center gap-1.5 transition-colors"
                                style={{
                                    background: active ? `${d.hex}24` : 'rgba(255,255,255,0.04)',
                                    color: active ? d.hex : 'rgba(255,255,255,0.4)',
                                }}
                                onClick={() => pickConfidence(level)}
                            >
                                <span className="w-1.5 h-1.5 rounded-full" style={{ background: d.hex, opacity: active ? 1 : 0.5 }} />
                                {d.label}
                            </button>
                        );
                    })}
                </div>
            </div>

            <div>
                <p className="text-[11px] font-medium text-on-surface-variant/45 text-center mb-3">How well did you recall it?</p>
                <div className="grid grid-cols-4 gap-2.5">
                    {RATINGS.map(r => (
                        <button
                            key={r.key}
                            className="rounded-2xl py-3.5 flex flex-col items-center gap-1 border-0 cursor-pointer active:scale-[0.97] transition-transform"
                            style={{ background: `${r.hex}1c`, border: `1.5px solid ${r.hex}45`, color: r.hex }}
                            onClick={() => rate(r.key)}
                        >
                            <span className="text-[14px] font-semibold">{r.label}</span>
                            <span className="text-[11px] font-medium tabular-nums opacity-70">
                                {fmtDue(previewInterval(rev.state, r.key))}
                            </span>
                        </button>
                    ))}
                </div>
            </div>
        </motion.div>
    );
}

export function TodayView({
    today, todayStr, backlog, upcoming, plan, toggle, busy, streak, pace = {},
}: {
    today: DayPlan | null;
    todayStr: string;
    backlog: { slot: Slot; date: string }[];
    upcoming: DayPlan[];
    /** Full schedule — the revision engine walks every completed slot */
    plan: DayPlan[];
    toggle: (date: string, name: string, cur: boolean) => void;
    busy: string | null;
    streak: { current: number; best: number };
    /** Learned per-subject pace, for calibrated time estimates */
    pace?: Record<string, number>;
}) {
    // Backlog lists open as a full-screen sheet — expanding them in place
    // pushed the rows below the fold, so the tap led nowhere visible
    const [listSheet, setListSheet] = useState<'catchup' | 'upcoming' | null>(null);
    const [settingsOpen, setSettingsOpen] = useState(false);
    const [subjectFilter, setSubjectFilter] = useState<string | null>(null);
    const [upcomingFilter, setUpcomingFilter] = useState<string | null>(null);
    // Focus session target + studied time per task ("date_slot" → seconds).
    // localStorage is the offline cache; the backend is the source of truth,
    // merged key-wise by max so no device ever loses recorded time.
    const [focusTarget, setFocusTarget] = useState<{ slot: Slot; date: string } | null>(null);
    // A session left running when the app was closed. Read once; consumed by the
    // effect below as soon as the plan it refers to is loaded.
    const [pendingResume, setPendingResume] = useState<StoredSession | null>(() => readStoredSession());
    // Direct page-logging (no pomodoro needed)
    const [pageEditTarget, setPageEditTarget] = useState<{ slot: Slot; date: string } | null>(null);
    const [studyTime, setStudyTime] = useState<Record<string, number>>(loadStudyTime);
    const studyTimeRef = useRef(studyTime);
    studyTimeRef.current = studyTime;
    const lastSynced = useRef<Record<string, number>>({});
    // Last page reached per task ("date_slot" → page). Same offline-cache /
    // backend-source-of-truth story as studyTime, merged key-wise by max.
    const [taskPages, setTaskPages] = useState<Record<string, number>>(loadTaskPages);
    // SM-2 review states + confidence overrides: localStorage seeds instant
    // paint, backend is truth. The recall sheet opens over a due chapter.
    const [reviews, setReviews] = useState<Record<string, ReviewState>>(loadReviews);
    const [confidence, setConfidence] = useState<Record<string, Confidence>>(loadConfidence);
    const [recallTarget, setRecallTarget] = useState<DueReview | null>(null);
    // Habit marks (newspaper, answer writing): localStorage seeds, server wins on merge.
    const [habits, setHabits] = useState<Record<string, boolean>>(loadHabits);
    const [habitBusy, setHabitBusy] = useState<Set<string>>(new Set());

    useEffect(() => {
        axios.get(`${API}/api/study-time`).then(res => {
            const server: Record<string, number> = res.data && typeof res.data === 'object' ? res.data : {};
            lastSynced.current = { ...server };
            setStudyTime(prev => {
                const merged = { ...prev };
                Object.entries(server).forEach(([k, v]) => { merged[k] = Math.max(merged[k] || 0, Number(v) || 0); });
                return merged;
            });
        }).catch(() => { /* offline — local cache carries on */ });
    }, []);

    // Merge server pages by max on mount, mirror to localStorage on change
    useEffect(() => {
        axios.get(`${API}/api/task-pages`).then(res => {
            const server: Record<string, number> = res.data && typeof res.data === 'object' ? res.data : {};
            setTaskPages(prev => {
                const merged = { ...prev };
                Object.entries(server).forEach(([k, v]) => { merged[k] = Math.max(merged[k] || 0, Number(v) || 0); });
                return merged;
            });
        }).catch(() => { /* offline — local cache carries on */ });
    }, []);
    useEffect(() => {
        try { localStorage.setItem(PAGES_KEY, JSON.stringify(taskPages)); } catch { /* quota */ }
    }, [taskPages]);

    // Reviews: merge server state on mount (a review is a deliberate action
    // synced immediately, so the server's state wins on conflict), mirror to
    // localStorage on change
    useEffect(() => {
        axios.get(`${API}/api/reviews`).then(res => {
            const server: Record<string, ReviewState> = res.data && typeof res.data === 'object' ? res.data : {};
            setReviews(prev => ({ ...prev, ...server }));
        }).catch(() => { /* offline — local cache carries on */ });
    }, []);
    useEffect(() => {
        try { localStorage.setItem(REVIEWS_KEY, JSON.stringify(reviews)); } catch { /* quota */ }
    }, [reviews]);

    // Confidence: same merge-server-wins story, mirror to localStorage on change
    useEffect(() => {
        axios.get(`${API}/api/confidence`).then(res => {
            const server: Record<string, Confidence> = res.data && typeof res.data === 'object' ? res.data : {};
            setConfidence(prev => ({ ...prev, ...server }));
        }).catch(() => { /* offline — local cache carries on */ });
    }, []);
    useEffect(() => {
        try { localStorage.setItem(CONFIDENCE_KEY, JSON.stringify(confidence)); } catch { /* quota */ }
    }, [confidence]);

    // Habit marks: merge the server's "habit_" subset on mount (server wins),
    // mirror to localStorage on change
    useEffect(() => {
        axios.get(`${API}/api/marks`, { params: { prefix: 'habit_' } }).then(res => {
            const server: Record<string, boolean> = res.data && typeof res.data === 'object' ? res.data : {};
            setHabits(prev => ({ ...prev, ...server }));
        }).catch(() => { /* offline — local cache carries on */ });
    }, []);
    useEffect(() => {
        try { localStorage.setItem(HABITS_KEY, JSON.stringify(habits)); } catch { /* quota */ }
    }, [habits]);

    // Flip a habit mark: optimistic, POST /api/mark, revert on failure.
    // These keys are not in the schedule, so they never touch the ring/streak/stats.
    const toggleHabit = (date: string, name: string) => {
        const key = `${date}_${name}`;
        if (habitBusy.has(key)) return;
        const next = !habits[key];
        setHabits(prev => ({ ...prev, [key]: next }));
        setHabitBusy(prev => new Set(prev).add(key));
        axios.post(`${API}/api/mark`, null, { params: { date, slot_name: name, completed: next } })
            .catch(() => setHabits(prev => ({ ...prev, [key]: !next })))
            .finally(() => setHabitBusy(prev => { const n = new Set(prev); n.delete(key); return n; }));

        // Answer-writing slots are weekly booleans with no date of their own —
        // also stamp a daily flag so the consistency calendar can show WHEN
        // answers were written. Un-marking clears today's stamp only when no
        // other slot of the week remains on (the plain undo-a-mistap case).
        if (date.startsWith('habit_') && date.includes('-W')) {
            const dayKey = `habit_${todayStr}`;
            const stamp = (on: boolean) => {
                setHabits(prev => ({ ...prev, [`${dayKey}_aw`]: on }));
                axios.post(`${API}/api/mark`, null, { params: { date: dayKey, slot_name: 'aw', completed: on } })
                    .catch(() => { /* retry next mount */ });
            };
            if (next) stamp(true);
            else {
                const othersOn = ['aw1', 'aw2', 'aw3', 'essay']
                    .some(s => s !== name && habits[`${date}_${s}`]);
                if (!othersOn) stamp(false);
            }
        }
    };

    // Rate a recall: advance the chapter's SM-2 state and post the full state.
    const rateReview = (rev: DueReview, rating: Rating) => {
        const next = applyRating(rev.state, rating, todayStr);
        setReviews(prev => ({ ...prev, [rev.slug]: next }));
        axios.post(`${API}/api/reviews`, { key: rev.slug, state: next })
            .catch(() => { /* retry next mount */ });
    };

    // Set a chapter's confidence by hand (overrides the derived level)
    const setChapterConfidence = (slug: string, level: Confidence) => {
        setConfidence(prev => ({ ...prev, [slug]: level }));
        axios.post(`${API}/api/confidence`, null, { params: { key: slug, level } })
            .catch(() => { /* retry next mount */ });
    };

    // Record a chosen page: bump local state (monotonic) and post immediately
    /** `exact` = a deliberate edit, which may also correct the page downwards.
        Automatic writes stay monotonic so a stale sync can't rewind progress. */
    const setTaskPage = (key: string, page: number, exact = false) => {
        setTaskPages(prev => ({ ...prev, [key]: exact ? page : Math.max(prev[key] || 0, page) }));
        axios.post(`${API}/api/task-pages`, null, { params: { key, page, exact } })
            .catch(() => { /* retry next time */ });
    };

    const pushStudy = (key: string, seconds: number) => {
        lastSynced.current[key] = seconds;
        axios.post(`${API}/api/study-time`, null, { params: { key, seconds } })
            .catch(() => { lastSynced.current[key] = Math.min(lastSynced.current[key] ?? 0, seconds - 1); });
    };
    const flushStudy = () => {
        Object.entries(studyTimeRef.current).forEach(([k, sec]) => {
            if ((lastSynced.current[k] ?? 0) < sec) pushStudy(k, sec);
        });
    };

    useEffect(() => {
        try { localStorage.setItem(STUDY_KEY, JSON.stringify(studyTime)); } catch { /* quota */ }
        // Throttled backend sync: push a key once it has advanced ≥15s
        Object.entries(studyTime).forEach(([k, sec]) => {
            if (sec - (lastSynced.current[k] ?? 0) >= 15) pushStudy(k, sec);
        });
    }, [studyTime]);

    // Reopen a session that was still running when the app was last closed —
    // this is what makes a notification tap land on the timer. Waits for the
    // plan, since the slot has to be found before the sheet can mount.
    useEffect(() => {
        if (!pendingResume || focusTarget) return;
        const day = plan.find(d => d.date === pendingResume.date);
        const slot = day?.slots.find(s => s.name === pendingResume.slotName);
        if (!day || !slot) {
            // Plan hasn't arrived yet — leave it pending and try again on the
            // next render. A slot that never shows up ages out of storage.
            if (plan.length) { clearStoredSession(); setPendingResume(null); }
            return;
        }
        if (slot.completed) { clearStoredSession(); setPendingResume(null); return; }
        setFocusTarget({ slot, date: day.date });
    }, [pendingResume, focusTarget, plan]);

    // Flush pending seconds when a session closes or the app is backgrounded
    useEffect(() => { if (!focusTarget) flushStudy(); }, [focusTarget]);
    useEffect(() => {
        const onHide = () => { if (document.visibilityState === 'hidden') flushStudy(); };
        document.addEventListener('visibilitychange', onHide);
        return () => document.removeEventListener('visibilitychange', onHide);
    }, []);
    const studyKeyOf = (date: string, name: string) => `${date}_${name}`;
    // Opening a session is a tap — the moment to unlock audio on iOS
    const openFocus = (slot: Slot, date: string) => {
        getAudioCtx();
        // A deliberate start is always a fresh timer, never a restored one.
        setPendingResume(null);
        setFocusTarget({ slot, date });
    };
    /** Close the sheet and drop any restored state along with it */
    const closeFocus = () => { setPendingResume(null); setFocusTarget(null); };
    const addStudySecond = (key: string) =>
        setStudyTime(prev => ({ ...prev, [key]: (prev[key] || 0) + 1 }));
    /** 0..1 progress = the greater of time studied and pages read (0 when done) */
    const progressOf = (slot: Slot, date: string) => {
        if (slot.completed) return 0;
        const key = studyKeyOf(date, slot.name);
        const timeShare = slot.minutes ? Math.min(1, (studyTime[key] || 0) / (slot.minutes * 60)) : 0;
        const { minStart, total } = pageRangeOf(slot.task);
        const stored = taskPages[key];
        const pagesShare = stored && total > 0
            ? Math.min(1, Math.max(0, stored - minStart + 1) / total)
            : 0;
        return Math.max(timeShare, pagesShare);
    };

    // A button-mark deserves the same "book closed" recall moment the focus
    // flow gives — completion proceeds after Done/Skip/countdown-zero.
    const [settings] = useSettings();
    const [recallMoment, setRecallMoment] = useState<{ date: string; name: string; slot: Slot } | null>(null);
    const requestComplete = (date: string, name: string, cur: boolean, slot: Slot) => {
        if (!cur && settings.recall) { setRecallMoment({ date, name, slot }); return; }
        toggle(date, name, cur);
    };
    const finishRecallMoment = () => {
        if (!recallMoment) return;
        const { date, name } = recallMoment;
        setRecallMoment(null);
        toggle(date, name, false);
    };

    // Two-tap confirm for tomorrow's always-visible rows — a stray scroll tap
    // must not silently complete tomorrow's reading
    const [armedId, setArmedId] = useState<string | null>(null);
    const armTimer = useRef<number | undefined>(undefined);
    const confirmToggle = (date: string, name: string, cur: boolean) => {
        if (cur) { toggle(date, name, cur); return; }
        const id = `${date}-${name}`;
        window.clearTimeout(armTimer.current);
        if (armedId === id) {
            setArmedId(null);
            toggle(date, name, cur);
            return;
        }
        setArmedId(id);
        armTimer.current = window.setTimeout(() => setArmedId(null), 2500);
    };

    const slots = today?.slots ?? [];
    const done = slots.filter(s => s.completed).length;
    const hero = slots.find(s => !s.completed) ?? null;
    const laterToday = slots.filter(s => !s.completed && s !== hero);
    const doneToday = slots.filter(s => s.completed);
    const allDone = slots.length > 0 && done === slots.length;

    const dateStr = today?.date ?? todayStr;
    const [y, m, d] = dateStr.split('-').map(Number);
    const dateObj = new Date(y, m - 1, d);

    // Total minutes focused today, summed across every block studied
    const todayFocusMin = Math.floor(
        Object.entries(studyTime)
            .filter(([k]) => k.startsWith(`${dateStr}_`))
            .reduce((a, [, sec]) => a + sec, 0) / 60,
    );

    // Backlog subject counts (insertion order = oldest first appearance)
    const backlogCounts: Record<string, number> = {};
    backlog.forEach(b => { backlogCounts[b.slot.subject] = (backlogCounts[b.slot.subject] || 0) + 1; });
    // A filter pointing at a fully-cleared subject falls back to All
    const activeFilter = subjectFilter && backlogCounts[subjectFilter] ? subjectFilter : null;
    const filteredBacklog = activeFilter ? backlog.filter(b => b.slot.subject === activeFilter) : backlog;

    // Pages remaining today, from the "pp.a-b" ranges of incomplete blocks
    const pagesLeft = slots.filter(s => !s.completed).reduce((a, s) => a + pagesInTask(s.task), 0);

    // All scheduled blocks ahead — for working ahead when there's spare time
    const upcomingRows: { slot: Slot; date: string }[] = [];
    for (const day of upcoming) {
        for (const s of day.slots) upcomingRows.push({ slot: s, date: day.date });
    }
    const upcomingCounts: Record<string, number> = {};
    upcomingRows.forEach(r => { upcomingCounts[r.slot.subject] = (upcomingCounts[r.slot.subject] || 0) + 1; });
    const activeUpcomingFilter = upcomingFilter && upcomingCounts[upcomingFilter] ? upcomingFilter : null;
    const filteredUpcoming = activeUpcomingFilter ? upcomingRows.filter(r => r.slot.subject === activeUpcomingFilter) : upcomingRows;
    const fmtUpcoming = (dd: string) => {
        const [uy, um, ud] = dd.split('-').map(Number);
        const dt = new Date(uy, um - 1, ud);
        return `${dt.toLocaleString('default', { weekday: 'short' })} ${dt.getDate()}`;
    };

    // With no backlog, the same slot previews tomorrow's tasks instead
    const nextDay = upcoming.length ? upcoming[0] : null;
    const nextDayLabel = (() => {
        if (!nextDay) return '';
        const [ny, nm, nd] = nextDay.date.split('-').map(Number);
        const ndt = new Date(ny, nm - 1, nd);
        const diff = Math.round((ndt.getTime() - dateObj.getTime()) / 86400000);
        return diff === 1 ? 'Tomorrow' : ndt.toLocaleString('default', { weekday: 'long' });
    })();

    // Oldest backlog day, surfaced on Today so light days end with something actionable.
    // Ticking a row shows the check + strikethrough first, then slides it out and syncs.
    const firstBacklogRows = backlog.length ? backlog.filter(b => b.date === backlog[0].date) : [];
    const [clearing, setClearing] = useState<Set<string>>(new Set());
    const clearingToggle = (date: string, name: string, cur: boolean) => {
        const id = `${date}-${name}`;
        if (clearing.has(id)) return;
        setClearing(prev => new Set(prev).add(id));
        window.setTimeout(() => {
            setClearing(prev => { const n = new Set(prev); n.delete(id); return n; });
            toggle(date, name, cur);
        }, 500);
    };

    const heroColor = hero ? subjectColor(hero.subject) : null;
    const heroItems = hero ? parseItems(hero.task) : [];
    const heroPages = hero ? pagesInTask(hero.task) : 0;
    // Merged page span, shown as the card's headline numerals
    const heroRange = hero ? pageRangeOf(hero.task) : { minStart: 0, maxEnd: 0, total: 0 };
    const heroEst = hero ? (calibratedMinutes(hero, pace) ?? (typeof hero.minutes === 'number' && hero.minutes > 0 ? hero.minutes : null)) : null;
    const heroLoading = hero ? busy === `${dateStr}-${hero.name}` : false;

    // Chapters due for a spaced-repetition recall today (weak-first, capped)
    const dueRevs = dueReviews(plan, reviews, confidence, todayStr);

    // Practice habits — daily newspaper + weekly answer writing (kept out of ring/stats)
    const isoWeek = isoWeekId(plannerNow());
    const newsDate = `habit_${todayStr}`;
    const newsKey = `${newsDate}_news`;
    const newsDone = !!habits[newsKey];
    const awDate = `habit_${isoWeek}`;
    const awSlots = ['aw1', 'aw2', 'aw3', 'essay'];
    const awDone = awSlots.every(s => habits[`${awDate}_${s}`]);

    return (
        <main className="max-w-[560px] lg:max-w-[980px] mx-auto pb-16">
            {/* ── Header: date + settings ── */}
            <header className="sticky-glass-header bg-[#08090b]/40 backdrop-blur-xl md:static md:bg-transparent md:backdrop-blur-none px-6 z-40">
                <div className="flex items-start justify-between gap-4 max-w-[560px] lg:max-w-[980px] mx-auto">
                    <div className="min-w-0">
                        <p className="text-[14px] text-white/55 font-normal flex items-center gap-2">
                            {dateObj.toLocaleString('default', { weekday: 'long' })}
                            {streak.current > 0 && (
                                <span className="inline-flex items-center gap-0.5 text-amber-200/80">
                                    <span className="material-symbols-outlined text-[14px]">local_fire_department</span>
                                    <span className="text-[12px] font-medium pixel">{streak.current}</span>
                                </span>
                            )}
                        </p>
                        <h1 className="font-display text-[28px] font-medium text-white leading-tight mt-0.5">
                            {dateObj.getDate()} {dateObj.toLocaleString('default', { month: 'long' })}
                        </h1>
                    </div>
                    <button
                        aria-label="Settings"
                        className="w-10 h-10 rounded-full flex items-center justify-center flex-shrink-0 cursor-pointer text-white/75 backdrop-blur-xl"
                        style={{ background: 'rgba(255,255,255,0.1)', border: '1px solid rgba(255,255,255,0.14)' }}
                        onClick={() => setSettingsOpen(true)}
                    >
                        <span className="material-symbols-outlined text-[20px]">settings</span>
                    </button>
                </div>
            </header>

            {/* Two-column dashboard on large screens (landscape iPad / desktop);
                a single column on phone and narrow tablets, source order intact.
                Columns are equal-height with a centered gutter divider so the two
                halves read as one balanced spread. */}
            <div className="px-6 pt-2 lg:grid lg:grid-cols-2 lg:gap-x-0 lg:items-stretch">
              {/* Primary column — the day's active work */}
              <div className="lg:pr-10">
                {/* ── Day complete ── */}
                {allDone && (
                    <motion.section
                        initial={{ opacity: 0, scale: 0.97 }}
                        animate={{ opacity: 1, scale: 1 }}
                        className="card-obsidian rounded-[26px] px-6 py-9 mb-8 flex flex-col items-center text-center"
                    >
                        <motion.div
                            initial={{ scale: 0 }}
                            animate={{ scale: 1 }}
                            transition={{ type: 'spring', stiffness: 260, damping: 18, delay: 0.1 }}
                            className="w-14 h-14 rounded-full bg-white flex items-center justify-center mb-4"
                        >
                            <span className="material-symbols-outlined text-[28px] text-[#0b0b0d]">check</span>
                        </motion.div>
                        <h2 className="text-[20px] font-medium text-white font-display">Day complete</h2>
                        <p className="text-[14px] font-normal text-white/55 mt-1">
                            {streak.current > 0 ? `${streak.current}-day streak — see you tomorrow.` : 'See you tomorrow.'}
                        </p>
                    </motion.section>
                )}

                {/* ── Hero: the block to study right now ── */}
                <AnimatePresence mode="popLayout">
                    {hero && heroColor && (
                        <motion.div
                            key={hero.name}
                            layout
                            initial={{ opacity: 0, y: 12 }}
                            animate={{ opacity: 1, y: 0 }}
                            exit={{ opacity: 0, scale: 0.97 }}
                            transition={{ type: 'spring', stiffness: 300, damping: 30 }}
                            className="mb-8"
                        >
                        <SwipeRow
                            radius={26}
                            shadow={heroColor.glow}
                            innerGlow="inset 0 1px 0 rgba(255,255,255,0.32), inset 0 0 36px rgba(255,255,255,0.14)"
                            actions={[{
                                icon: 'bookmark_add', label: 'Pages', hex: heroColor.hex,
                                onAction: () => setPageEditTarget({ slot: hero, date: dateStr }),
                            }]}
                        >
                        <section
                            className="relative overflow-hidden cursor-pointer"
                            style={{ background: heroColor.grad }}
                            onClick={() => openFocus(hero, dateStr)}
                        >
                            <div className="relative p-5">
                                {/* Slot identity + the live state, then subject as the card's title */}
                                <div className="flex items-start justify-between gap-3">
                                    <p className="mono-label text-white/80 pt-1">{hero.name}</p>
                                    <span
                                        className="flex items-center gap-2 rounded-full pl-3 pr-3.5 py-1.5 flex-shrink-0"
                                        style={{ background: 'rgba(255,255,255,0.2)', border: '1px solid rgba(255,255,255,0.3)' }}
                                    >
                                        <span className="relative flex w-1.5 h-1.5">
                                            {/* Ripple keyframes start and end at opacity 0 so the loop restart is invisible */}
                                            <motion.span
                                                animate={{ scale: [1, 1, 2.4], opacity: [0, 0.6, 0] }}
                                                transition={{ repeat: Infinity, duration: 2.4, times: [0, 0.3, 1], ease: 'easeOut' }}
                                                className="absolute inset-0 rounded-full bg-white"
                                            />
                                            <span className="w-1.5 h-1.5 rounded-full bg-white" />
                                        </span>
                                        <span className="text-[13px] leading-none text-white">Now</span>
                                    </span>
                                </div>

                                <h2 className="font-display text-[24px] font-medium text-white leading-tight mt-2.5">
                                    {hero.subject}
                                </h2>

                                <div className="mt-2.5">
                                    {heroItems.length > 0 ? heroItems.map((it, idx) => (
                                        <div key={idx} className="flex items-start gap-3 py-[3px]">
                                            <span className="flex-1 min-w-0 text-[16px] font-normal leading-snug text-white/90">{it.t}</span>
                                            {heroItems.length > 1 && it.pg && (
                                                <span className="mt-[3px] flex"><PagePill pg={it.pg} /></span>
                                            )}
                                        </div>
                                    )) : (
                                        <p className="text-[16px] font-normal leading-snug text-white/90 py-[3px]">{hero.task}</p>
                                    )}
                                </div>

                                {/* Progress: hairline bar with the current page pinned to its end */}
                                {progressOf(hero, dateStr) > 0 && (
                                    <div className="mt-4">
                                        {taskPages[studyKeyOf(dateStr, hero.name)] && (
                                            <div className="flex justify-end mb-1.5">
                                                <span className="text-[11px] font-medium tabular-nums text-white/80">
                                                    p.{taskPages[studyKeyOf(dateStr, hero.name)]}
                                                </span>
                                            </div>
                                        )}
                                        <div className="h-1 rounded-full bg-black/20 overflow-hidden">
                                            <div
                                                className="h-full rounded-full bg-white/85"
                                                style={{
                                                    width: `${Math.max(2, Math.round(progressOf(hero, dateStr) * 100))}%`,
                                                    transition: 'width 0.6s cubic-bezier(0.25, 1, 0.5, 1)',
                                                }}
                                            />
                                        </div>
                                    </div>
                                )}

                                {/* Footer: the page span in pixel numerals + one satisfying tap target */}
                                <div className="flex items-end justify-between mt-5 gap-3">
                                    <div className="min-w-0">
                                        <div className="text-[13px] font-normal text-white/80 mb-1.5">
                                            {heroPages > 0 ? `${heroPages} pages` : ''}
                                            {heroPages > 0 && heroEst ? ` · ~${fmtMinutes(heroEst)}` : ''}
                                            {(studyTime[studyKeyOf(dateStr, hero.name)] || 0) >= 60
                                                ? ` · ${fmtMinutes(Math.floor((studyTime[studyKeyOf(dateStr, hero.name)] || 0) / 60))} studied`
                                                : ''}
                                        </div>
                                        {heroRange.total > 0 && (
                                            <span
                                                className="inline-flex pixel text-[16px] leading-none text-white px-3 py-2 rounded-full"
                                                style={{ background: 'rgba(255,255,255,0.18)', border: '1px solid rgba(255,255,255,0.25)' }}
                                            >
                                                {heroRange.minStart}
                                                {heroRange.maxEnd > heroRange.minStart && `–${heroRange.maxEnd}`}
                                            </span>
                                        )}
                                    </div>
                                    <motion.button
                                        aria-label="Mark complete"
                                        title="Mark complete"
                                        whileTap={{ scale: 0.92 }}
                                        className="w-[58px] h-[58px] rounded-full flex items-center justify-center cursor-pointer p-0 flex-shrink-0 bg-white border-0 text-[#0b0b0d]"
                                        style={{ boxShadow: '0 12px 30px -8px rgba(0,0,0,0.45)' }}
                                        onClick={e => { e.stopPropagation(); requestComplete(dateStr, hero.name, hero.completed, hero); }}
                                    >
                                        {heroLoading ? (
                                            <span className="w-5 h-5 rounded-full border-[1.5px] border-black/20 border-t-black/70 animate-spin" />
                                        ) : (
                                            <span className="material-symbols-outlined text-[28px]">check</span>
                                        )}
                                    </motion.button>
                                </div>
                            </div>
                        </section>
                        </SwipeRow>
                        </motion.div>
                    )}
                </AnimatePresence>

                {/* ── Recall: spaced-repetition; tap a chapter to self-test ── */}
                {dueRevs.length > 0 && (
                    <section className="mb-8">
                        <SectionLabel hint={<span className="tabular-nums">{dueRevs.length} due</span>}>Recall</SectionLabel>
                        <div className="card-obsidian rounded-[24px] px-4 py-1 overflow-hidden">
                            <AnimatePresence initial={false} mode="popLayout">
                                {dueRevs.map(rev => {
                                    const c = subjectColor(rev.subject);
                                    const dot = CONF_DOT[rev.confidence];
                                    return (
                                        <motion.div
                                            key={rev.slug}
                                            layout
                                            exit={{ opacity: 0, x: 56, scale: 0.97, transition: { duration: 0.3, ease: [0.4, 0, 1, 1] } }}
                                            className="border-b border-white/[0.05] last:border-0"
                                        >
                                            <button
                                                className="w-full flex items-center gap-3 py-3.5 text-left bg-transparent border-0 p-0 cursor-pointer"
                                                onClick={() => setRecallTarget(rev)}
                                                aria-label={`Recall ${rev.chapter}`}
                                                title="Tap to recall"
                                            >
                                                <span
                                                    className="w-2.5 h-2.5 rounded-full flex-shrink-0"
                                                    style={{ background: dot.hex, boxShadow: `0 0 0 3px ${dot.hex}1f` }}
                                                    title={`${rev.confidence} recall`}
                                                />
                                                <span className="flex-1 min-w-0">
                                                    <span className="flex items-baseline justify-between gap-3">
                                                        <span className="mono-label" style={{ color: c.hex }}>
                                                            {rev.subject}
                                                        </span>
                                                        <span className="text-[12px] font-normal text-white/45 tabular-nums flex-shrink-0">
                                                            {rev.overdueDays <= 0 ? 'due today' : `${rev.overdueDays}d overdue`}
                                                        </span>
                                                    </span>
                                                    <span className="block text-[16px] font-normal text-white leading-snug truncate mt-1">
                                                        {rev.chapter}
                                                    </span>
                                                </span>
                                                <span className="text-[15px] text-white/35 flex-shrink-0">›</span>
                                            </button>
                                        </motion.div>
                                    );
                                })}
                            </AnimatePresence>
                        </div>
                    </section>
                )}

                {slots.length === 0 && (
                    <section className="card-obsidian rounded-[24px] p-8 mb-8 text-center">
                        <p className="text-[18px] font-display font-medium text-white">Rest day</p>
                        <p className="text-[14px] font-normal text-white/55 mt-1.5">
                            {nextDay && nextDay.slots.length > 0
                                ? `${nextDayLabel}: ${nextDay.slots[0].subject}${nextDay.slots.length > 1 ? ` +${nextDay.slots.length - 1} more` : ''}`
                                : 'Nothing scheduled.'}
                        </p>
                    </section>
                )}

                {/* ── Up next: one-line digests, details on their turn ── */}
                {laterToday.length > 0 && (
                    <section className="mb-8">
                        <SectionLabel>Up next</SectionLabel>
                        <div className="space-y-2.5">
                            {laterToday.map(slot => (
                                <motion.div layout key={slot.name}>
                                    <SwipeRow
                                        radius={22}
                                        border="1px solid rgba(255,255,255,0.07)"
                                        shadow="0 22px 46px -26px rgba(0,0,0,0.85)"
                                        actions={[{
                                            icon: 'bookmark_add', label: 'Pages',
                                            hex: subjectColor(slot.subject).hex,
                                            onAction: () => setPageEditTarget({ slot, date: dateStr }),
                                        }]}
                                    >
                                        <div className="card-obsidian-flat px-4 py-4">
                                            <CompactRow
                                                slot={slot} date={dateStr} busy={busy}
                                                toggle={(d, n, cur) => requestComplete(d, n, cur, slot)} meta={slot.name}
                                                progress={progressOf(slot, dateStr)}
                                                onFocus={() => openFocus(slot, dateStr)}
                                                storedPage={taskPages[studyKeyOf(dateStr, slot.name)]}
                                            />
                                        </div>
                                    </SwipeRow>
                                </motion.div>
                            ))}
                        </div>
                    </section>
                )}

                {/* ── Done today: dimmed, out of the way ── */}
                {doneToday.length > 0 && (
                    <section className="mb-8">
                        <SectionLabel>Done</SectionLabel>
                        <div className="space-y-1 px-1">
                            {doneToday.map(slot => (
                                <motion.div layout key={slot.name} className="py-2">
                                    {/* After a replan, today is frozen history — the plan
                                        already accounted for these pages, so no un-marking */}
                                    <CompactRow slot={slot} date={dateStr} busy={busy} toggle={today?.archived ? () => {} : toggle} />
                                </motion.div>
                            ))}
                        </div>
                    </section>
                )}

                {/* ── Day map: the day's shape at a glance, with a live now-line ── */}
                {slots.length > 0 && (
                    <section className="mb-8">
                        <DayTimeline
                            slots={slots}
                            dateStr={dateStr}
                            todayStr={todayStr}
                            newsDone={newsDone}
                            recallCount={dueRevs.length}
                        />
                    </section>
                )}

              </div>{/* end primary column */}

              {/* Secondary column — recall, practice, and the backlog */}
              <div className="lg:pl-10 lg:border-l lg:border-white/[0.06]">
                {/* ── Practice: daily newspaper + weekly answer writing, tracked apart from the plan ── */}
                <section className="mb-8">
                    <SectionLabel>Practice</SectionLabel>
                    <div className="card-obsidian rounded-[24px] px-4 py-1">
                        {/* Daily — newspaper */}
                        <div className={`py-3.5 border-b border-white/[0.06] last:border-0 flex items-center gap-3.5 transition-opacity ${newsDone ? 'opacity-45' : ''}`}>
                            <CheckCircle
                                completed={newsDone}
                                loading={habitBusy.has(newsKey)}
                                hex="#a9b6f0"
                                size={24}
                                onClick={() => toggleHabit(newsDate, 'news')}
                            />
                            <div className="flex-1 min-w-0 flex items-baseline justify-between gap-3">
                                <span className={`text-[17px] font-normal text-white ${newsDone ? 'line-through' : ''}`}>Newspaper</span>
                                <span className="text-[13px] font-normal text-white/50 tabular-nums flex-shrink-0">45 min</span>
                            </div>
                        </div>
                        {/* Weekly — answer writing */}
                        <div className={`py-3.5 border-b border-white/[0.06] last:border-0 flex items-center gap-3 transition-opacity ${awDone ? 'opacity-45' : ''}`}>
                            <div className="flex-1 min-w-0">
                                <span className={`text-[17px] font-normal text-white ${awDone ? 'line-through' : ''}`}>Answer writing</span>
                            </div>
                            <div className="flex items-center gap-[7px] flex-shrink-0">
                                {(['aw1', 'aw2', 'aw3'] as const).map((slot, i) => {
                                    const key = `${awDate}_${slot}`;
                                    return (
                                        <span key={slot} title={`Answer ${i + 1}`} className="flex">
                                            <CheckCircle
                                                completed={!!habits[key]}
                                                loading={habitBusy.has(key)}
                                                hex="#ffffff"
                                                size={16}
                                                onClick={() => toggleHabit(awDate, slot)}
                                            />
                                        </span>
                                    );
                                })}
                                <span title="Essay" className="flex ml-1.5">
                                    <CheckCircle
                                        completed={!!habits[`${awDate}_essay`]}
                                        loading={habitBusy.has(`${awDate}_essay`)}
                                        hex="#ffffff"
                                        size={16}
                                        onClick={() => toggleHabit(awDate, 'essay')}
                                    />
                                </span>
                            </div>
                            <span className="text-[13px] font-normal text-white/50 tabular-nums flex-shrink-0">this week</span>
                        </div>
                    </div>
                </section>

                {/* ── Oldest backlog day: tick to clear, row celebrates then slides out.
                       With nothing to catch up on, tomorrow's tasks show here instead. ── */}
                {firstBacklogRows.length > 0 ? (
                    <section className="mb-2">
                        <SectionLabel>Catch up · {fmtShort(firstBacklogRows[0].date)}</SectionLabel>
                        <div className="space-y-2.5">
                            <AnimatePresence initial={false} mode="popLayout">
                                {firstBacklogRows.map(item => {
                                    const id = `${item.date}-${item.slot.name}`;
                                    return (
                                        <motion.div
                                            key={id}
                                            layout
                                            exit={{ opacity: 0, x: 56, scale: 0.97, transition: { duration: 0.3, ease: [0.4, 0, 1, 1] } }}
                                        >
                                            <SwipeRow
                                                radius={22}
                                                border="1px solid rgba(255,255,255,0.07)"
                                                shadow="0 22px 46px -26px rgba(0,0,0,0.85)"
                                                actions={[{
                                                    icon: 'bookmark_add', label: 'Pages',
                                                    hex: subjectColor(item.slot.subject).hex,
                                                    onAction: () => setPageEditTarget({ slot: item.slot, date: item.date }),
                                                }]}
                                            >
                                                <div className="card-obsidian-flat px-4 py-4">
                                                    <CompactRow
                                                        slot={{ ...item.slot, completed: clearing.has(id) }}
                                                        date={item.date}
                                                        busy={busy}
                                                        toggle={clearingToggle}
                                                        progress={progressOf(item.slot, item.date)}
                                                        onFocus={() => openFocus(item.slot, item.date)}
                                                        storedPage={taskPages[studyKeyOf(item.date, item.slot.name)]}
                                                    />
                                                </div>
                                            </SwipeRow>
                                        </motion.div>
                                    );
                                })}
                            </AnimatePresence>
                        </div>
                    </section>
                ) : nextDay && nextDay.slots.length > 0 ? (
                    <section className="mb-2">
                        <SectionLabel>{nextDayLabel}</SectionLabel>
                        <div className="card-obsidian rounded-[24px] px-4 py-1">
                            {nextDay.slots.map(slot => (
                                <div key={slot.name} className="py-3.5 border-b border-white/[0.06] last:border-0">
                                    <ListRow
                                        slot={slot}
                                        date={nextDay.date}
                                        busy={busy}
                                        toggle={confirmToggle}
                                        meta={slot.name}
                                        armed={armedId === `${nextDay.date}-${slot.name}`}
                                    />
                                </div>
                            ))}
                        </div>
                    </section>
                ) : null}

                {/* ── Backlog: slim aggregate card. Each count opens its full list
                       as a sheet (expanding in place hid the rows below the fold);
                       the bar shows which subjects the catch-up is made of. ── */}
                {(backlog.length > 0 || upcomingRows.length > 0) && (
                    <section className="mt-10">
                        <SectionLabel>Backlog</SectionLabel>
                        <div className="card-azure rounded-[26px] p-5">
                            <div className="flex items-start justify-between gap-4">
                                {backlog.length > 0 && (
                                    <button
                                        className="text-left bg-transparent border-0 p-0 cursor-pointer active:scale-[0.97] transition-transform"
                                        onClick={() => setListSheet('catchup')}
                                        aria-label="Open catch-up list"
                                    >
                                        <span className="pixel text-[38px] leading-none text-white block">{backlog.length}</span>
                                        <span className="text-[12px] font-normal text-white/85 mt-1.5 flex items-center gap-0.5 whitespace-nowrap">
                                            Catch up · {fmtShort(backlog[0].date)}
                                            <span className="material-symbols-outlined text-[15px]">chevron_right</span>
                                        </span>
                                    </button>
                                )}
                                {upcomingRows.length > 0 && (
                                    <button
                                        className="text-right bg-transparent border-0 p-0 cursor-pointer active:scale-[0.97] transition-transform ml-auto"
                                        onClick={() => setListSheet('upcoming')}
                                        aria-label="Open upcoming list"
                                    >
                                        <span className="pixel text-[38px] leading-none text-white block">{upcomingRows.length}</span>
                                        <span className="text-[12px] font-normal text-white/85 mt-1.5 flex items-center justify-end gap-0.5 whitespace-nowrap">
                                            Upcoming · {fmtUpcoming(upcomingRows[0].date)}
                                            <span className="material-symbols-outlined text-[15px]">chevron_right</span>
                                        </span>
                                    </button>
                                )}
                            </div>

                            {/* Catch-up composition: proportional subject segments + legend */}
                            {backlog.length > 1 && (
                                <div className="mt-5">
                                    <div className="flex gap-[3px] h-1.5">
                                        {Object.entries(backlogCounts)
                                            .sort((a, b) => b[1] - a[1])
                                            .map(([subj, n]) => (
                                                <div
                                                    key={subj}
                                                    className="rounded-full"
                                                    style={{ flexGrow: n, minWidth: 6, background: subjectColor(subj).hex }}
                                                    title={`${subj} · ${n}`}
                                                />
                                            ))}
                                    </div>
                                    <div className="flex flex-wrap gap-x-4 gap-y-1.5 mt-3">
                                        {Object.entries(backlogCounts)
                                            .sort((a, b) => b[1] - a[1])
                                            .map(([subj, n]) => (
                                                <span key={subj} className="flex items-center gap-1.5 text-[12px] font-normal text-white/90" title={subj}>
                                                    <span className="w-[7px] h-[7px] rounded-full" style={{ background: subjectColor(subj).hex }} />
                                                    {codeOf(subj)}
                                                    <span className="pixel text-[13px]">{n}</span>
                                                </span>
                                            ))}
                                    </div>
                                </div>
                            )}
                        </div>
                    </section>
                )}
              </div>{/* end secondary column */}
            </div>

            {/* ── Focus session ── */}
            <AnimatePresence>
                {focusTarget && (
                    <FocusSheet
                        slot={focusTarget.slot}
                        date={focusTarget.date}
                        resume={pendingResume}
                        studiedSeconds={studyTime[studyKeyOf(focusTarget.date, focusTarget.slot.name)] || 0}
                        onStudyTick={() => addStudySecond(studyKeyOf(focusTarget.date, focusTarget.slot.name))}
                        busy={busy === `${focusTarget.date}-${focusTarget.slot.name}`}
                        pace={pace}
                        onClose={closeFocus}
                        onDone={() => {
                            toggle(focusTarget.date, focusTarget.slot.name, focusTarget.slot.completed);
                            closeFocus();
                        }}
                        onStopHere={page => {
                            setTaskPage(studyKeyOf(focusTarget.date, focusTarget.slot.name), page);
                            closeFocus();
                        }}
                    />
                )}
            </AnimatePresence>

            {/* ── Log pages ── */}
            <AnimatePresence>
                {pageEditTarget && (
                    <PagePicker
                        slot={pageEditTarget.slot}
                        initialPage={taskPages[studyKeyOf(pageEditTarget.date, pageEditTarget.slot.name)]
                            ?? pageRangeOf(pageEditTarget.slot.task).minStart}
                        onSave={page => {
                            // Deliberate edit — authoritative, so it can lower the page too
                            setTaskPage(studyKeyOf(pageEditTarget.date, pageEditTarget.slot.name), page, true);
                            setPageEditTarget(null);
                        }}
                        onClose={() => setPageEditTarget(null)}
                    />
                )}
            </AnimatePresence>

            {/* ── Recall ── */}
            <AnimatePresence>
                {recallTarget && (
                    <RecallSheet
                        rev={recallTarget}
                        onRate={rating => rateReview(recallTarget, rating)}
                        onSetConfidence={level => setChapterConfidence(recallTarget.slug, level)}
                        onClose={() => setRecallTarget(null)}
                    />
                )}
            </AnimatePresence>

            {/* ── "Book closed" moment for a button-mark ── */}
            <AnimatePresence>
                {recallMoment && (
                    <RecallMoment slot={recallMoment.slot} onDone={finishRecallMoment} />
                )}
            </AnimatePresence>

            {/* ── Backlog lists: full-screen, filterable, scrollable ── */}
            <AnimatePresence>
                {listSheet && (() => {
                    const isCatch = listSheet === 'catchup';
                    const rows = isCatch ? filteredBacklog : filteredUpcoming;
                    const total = isCatch ? backlog.length : upcomingRows.length;
                    if (!total) return null; // list emptied from inside the sheet
                    return (
                        <motion.div
                            key={listSheet}
                            initial={{ opacity: 0, y: 24 }}
                            animate={{ opacity: 1, y: 0 }}
                            exit={{ opacity: 0, y: 24 }}
                            transition={{ type: 'spring', stiffness: 300, damping: 32 }}
                            className="fixed inset-0 z-[70] flex flex-col bg-[#08090b]/85 backdrop-blur-2xl pt-[calc(env(safe-area-inset-top)+1.5rem)]"
                        >
                            <div className="w-full max-w-[560px] mx-auto flex items-start justify-between px-6">
                                <div>
                                    <p className="mono-label text-white/50">
                                        {isCatch
                                            ? `Catch up · oldest ${fmtShort(backlog[0].date)}`
                                            : `Upcoming · from ${fmtUpcoming(upcomingRows[0].date)}`}
                                    </p>
                                    <div className="flex items-baseline gap-2 mt-2">
                                        <span className="pixel text-[34px] leading-none text-white">{total}</span>
                                        <span className="text-[14px] font-normal text-white/55">blocks</span>
                                    </div>
                                </div>
                                <button
                                    aria-label="Close list"
                                    className="w-10 h-10 rounded-full glass-chip flex items-center justify-center border-0 cursor-pointer text-white/70"
                                    onClick={() => setListSheet(null)}
                                >
                                    <span className="material-symbols-outlined text-[20px]">close</span>
                                </button>
                            </div>
                            <div className="w-full max-w-[560px] mx-auto px-6 mt-5">
                                <SubjectChips
                                    total={total}
                                    counts={isCatch ? backlogCounts : upcomingCounts}
                                    active={isCatch ? activeFilter : activeUpcomingFilter}
                                    onSelect={isCatch ? setSubjectFilter : setUpcomingFilter}
                                />
                            </div>
                            <div className="flex-1 overflow-y-auto no-scrollbar">
                                <div className="w-full max-w-[560px] mx-auto px-6 pb-[calc(env(safe-area-inset-bottom)+2.5rem)]">
                                    {/* Old flat-list formatting, plus swipe-for-Pages. The divider
                                        above each row doubles as its progress bar — the filled span
                                        in the subject's color is how far the reading has gone. */}
                                    <div className="mt-4">
                                        {rows.map(item => {
                                            const prog = progressOf(item.slot, item.date);
                                            const hex = subjectColor(item.slot.subject).hex;
                                            return (
                                                <div key={`${item.date}-${item.slot.name}`}>
                                                    <div className="h-px bg-white/[0.05] overflow-hidden">
                                                        {prog > 0 && (
                                                            <div
                                                                className="h-full"
                                                                style={{ width: `${Math.max(2, Math.round(prog * 100))}%`, background: hex, opacity: 0.9 }}
                                                            />
                                                        )}
                                                    </div>
                                                    {/* radius 0 — flat list rows reveal a sharp-edged
                                                        action, not a rounded card corner */}
                                                    <SwipeRow
                                                        radius={0}
                                                        shadow="none"
                                                        innerGlow="none"
                                                        actions={[{
                                                            icon: 'bookmark_add', label: 'Pages', hex,
                                                            onAction: () => setPageEditTarget({ slot: item.slot, date: item.date }),
                                                        }]}
                                                    >
                                                        {/* Transparent like the old list — the action panel
                                                            slides in only while a drag is in progress */}
                                                        <div className="py-3.5">
                                                            <ListRow
                                                                slot={item.slot}
                                                                date={item.date}
                                                                busy={busy}
                                                                toggle={toggle}
                                                                meta={isCatch ? fmtShort(item.date) : fmtUpcoming(item.date)}
                                                            />
                                                        </div>
                                                    </SwipeRow>
                                                </div>
                                            );
                                        })}
                                    </div>
                                </div>
                            </div>
                        </motion.div>
                    );
                })()}
            </AnimatePresence>

            {/* ── Settings ── */}
            <AnimatePresence>
                {settingsOpen && <SettingsSheet onClose={() => setSettingsOpen(false)} />}
            </AnimatePresence>
        </main>
    );
}
