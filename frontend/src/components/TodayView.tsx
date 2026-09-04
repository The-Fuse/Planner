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
import {
    ensurePermission, schedulePhaseEnd, cancelPhaseEnd,
    scheduleBlockReminders, cancelBlockReminders,
} from '../notify';
import { plannerNow, localToday } from '../day';
import { StreakFlame } from './StreakFlame';
import { pushPlanToWidget } from '../widget';
import {
    DAY_START, DAY_END, WINDOWS, LEAD_MIN, SNAP_MIN, EARLIEST_START, LATEST_START,
    NEWS_KEY, RECALL_KEY, Window, BlockTimes, BlockTimesDoc, BLOCK_TIMES_KEY, DAY_EXTRAS_KEY,
    blockKey, loadBlockTimesDoc, asBlockTimesDoc, activeBlock,
    movedWindow, windowForSlot, hourLabel, atHour,
    pruneBlockTimes, upcomingReminders,
} from '../schedule';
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

/** Blocks moved off their default window, keyed "YYYY-MM-DD_SlotName".
    Shared with App.tsx, which reads the same store to tint the page wash. */
const readBlockTimes = () => loadBlockTimesDoc(localToday());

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

/** Accents for the two daily blocks that have no subject of their own */
const NEWS_HEX = '#a9b6f0';
const RECALL_HEX = '#7fd9f0';

/** Which block the day map was tapped on — what the time strip will move */
type PickTarget =
    | { kind: 'slot'; slot: Slot; idx: number }
    | { kind: 'news' }
    | { kind: 'recall' };

/** Hour marks along the map. Phones only get every fourth hour — the full set
    runs adjacent labels into each other at 375pt. */
const TICKS = [6, 8, 10, 12, 14, 16, 18, 20, 24];
const NARROW_TICKS = new Set([6, 10, 14, 18, 24]);

/** Map of the day, 6am → midnight: the newspaper as a hatched pill, reading blocks
    as solid subject-colored pills at their real windows (news 7–8, morning
    8–10, evening 9–11 by default), the afternoon recall window as a quiet one,
    and a dashed lime line at the current minute. Windows come from schedule.ts,
    the same source the 10-minute reminders fire against, so moving a block here
    moves its reminder with it. Tapping a block that still has work left opens
    the time strip below the map; finished ones are settled and don't take a
    tap. */
function DayTimeline({
    slots, dateStr, todayStr, newsDone, recallCount, blockTimes, picked, onPick, onSetStart,
    dragging, onDragging,
}: {
    slots: Slot[]; dateStr: string; todayStr: string;
    newsDone: boolean; recallCount: number;
    blockTimes: BlockTimes;
    /** The block being moved, if any */
    picked: PickTarget | null;
    /** Tap on a still-open block; null closes the strip */
    onPick: (target: PickTarget | null) => void;
    /** Chosen start for the picked block; null restores its default */
    onSetStart: (blockName: string, start: number | null) => void;
    /** A block is in hand right now. Lifted, because the hero card has to
        hold still until the hand lets go — see `settledTimes` in TodayView. */
    dragging: boolean;
    onDragging: (v: boolean) => void;
}) {
    const START = DAY_START, END = DAY_END, SPAN = END - START;

    interface Seg {
        key: string; label: string; start: number; hours: number;
        /** Its override key — also how the open strip identifies its block */
        name: string;
        hex?: string; hatched?: boolean; dim: boolean;
        /** Marked done — pill wears a check instead of its subject code */
        done?: boolean;
        /** Sitting somewhere other than its default window */
        moved?: boolean;
        /** What tapping it reschedules; absent = nothing left to move */
        pick?: PickTarget;
    }
    const seg = (
        key: string, label: string, base: Window, name: string,
        extra: Partial<Seg>,
    ): Seg => {
        const w = movedWindow(dateStr, name, base, blockTimes);
        return {
            key, label, name, start: w.start, hours: w.end - w.start,
            dim: false, moved: w.start !== base.start, ...extra,
        };
    };

    const segs: Seg[] = slots.map((s, i) => seg(
        `slot-${s.name}`, codeOf(s.subject), windowForSlot(s.name, i), s.name,
        {
            hex: subjectColor(s.subject).hex,
            dim: s.completed,
            done: s.completed,
            // A finished block is settled — nothing left to schedule
            pick: s.completed ? undefined : { kind: 'slot', slot: s, idx: i },
        },
    ));
    segs.push(seg('news', 'News', WINDOWS.news, NEWS_KEY, {
        hatched: true, dim: newsDone, done: newsDone,
        pick: newsDone ? undefined : { kind: 'news' },
    }));
    // The recall window holds its place even on days with nothing due — the
    // shape of the day shouldn't shift around, and it's still movable
    segs.push(seg('recall', recallCount > 0 ? `R${recallCount}` : 'R', WINDOWS.recall, RECALL_KEY, {
        dim: recallCount === 0,
        pick: { kind: 'recall' },
    }));
    // Paint later blocks over earlier ones — but as z-index, NOT by sorting the
    // array. These pills are absolutely positioned, so sorting only ever changed
    // paint order; what it also did was move the dragged pill's DOM node when it
    // passed a neighbour, and relocating a node drops its pointer capture. The
    // drag died mid-gesture, `lostpointercapture` fired dragEnd, and the hero
    // card unfroze — all at the moment two blocks crossed.
    const stackRank = new Map(
        [...segs].sort((a, b) => a.start - b.start).map((s, i) => [s.key, i + 1]),
    );

    const pct = (h: number) => `${Math.min(Math.max(((h - START) / SPAN) * 100, 0), 100)}%`;

    // The marker has to move on its own — without a heartbeat it froze at
    // whatever minute the view last rendered. Intervals stall while the app is
    // backgrounded, so coming back to the foreground forces a beat too.
    const isToday = dateStr === todayStr;
    const [, setBeat] = useState(0);
    useEffect(() => {
        if (!isToday) return;
        const id = window.setInterval(() => setBeat(b => b + 1), 30_000);
        const onShow = () => { if (document.visibilityState === 'visible') setBeat(b => b + 1); };
        document.addEventListener('visibilitychange', onShow);
        return () => { window.clearInterval(id); document.removeEventListener('visibilitychange', onShow); };
    }, [isToday]);

    // Wall clock, NOT plannerNow() — the 06:00 rollover shifts the date, and
    // reading hours off it put the marker six hours behind the real time.
    const wall = new Date();
    const nowH = wall.getHours() + wall.getMinutes() / 60;
    const showNow = isToday && nowH >= START && nowH <= END;

    const pickedSpec = picked ? blockSpec(picked, dateStr, recallCount, blockTimes) : null;

    // ── Dragging the selected block ──
    // Only the selected block drags, so a stray swipe over the map can't move
    // anything. An hour is ~17px on a phone, far too fine for a fingertip to
    // land a half-hour on purpose — so the drag is the coarse gesture and the
    // chip row below stays the precise one. Snapped live to SNAP_MIN, which is
    // also what keeps the label and the chips in step with the pill.
    const trackRef = useRef<HTMLDivElement | null>(null);
    const drag = useRef<{ id: number; x0: number; from: number; moved: boolean } | null>(null);
    const step = SNAP_MIN / 60;
    // Nothing can be scheduled into the past — the next whole step is the floor.
    // The 30s heartbeat above keeps this current as the day goes on.
    const minStart = isToday
        ? Math.min(Math.max(Math.ceil(nowH / step) * step, EARLIEST_START), LATEST_START)
        : EARLIEST_START;

    const dragStart = (e: React.PointerEvent, from: number) => {
        // Capture keeps the moves coming once the finger leaves the pill — which
        // it does immediately, the pill being ~30px wide
        try { (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId); } catch { /* no capture, tap still works */ }
        drag.current = { id: e.pointerId, x0: e.clientX, from, moved: false };
    };
    const dragMove = (e: React.PointerEvent) => {
        const d = drag.current;
        const width = trackRef.current?.clientWidth ?? 0;
        if (!d || d.id !== e.pointerId || !width || !pickedSpec) return;
        const hours = (e.clientX - d.x0) * (SPAN / width);
        const next = Math.min(Math.max(Math.round((d.from + hours) / step) * step, minStart), LATEST_START);
        // A sub-step wobble isn't a drag — let it stay a tap
        if (Math.abs(e.clientX - d.x0) > 3 && !d.moved) { d.moved = true; onDragging(true); }
        if (Math.abs(next - pickedSpec.current.start) > 1e-6) onSetStart(pickedSpec.key, next);
    };
    // A drag ends with a click event too — this swallows exactly that one, so
    // letting go doesn't also put the strip away. It expires on a deadline
    // rather than waiting to be cleared by the next press: a release that
    // produces no click at all (finger lifted off the pill, keyboard
    // activation, pointer capture torn down) would otherwise leave the flag
    // standing and eat a later tap on any block.
    const swallowUntil = useRef(0);
    const dragEnd = (e: React.PointerEvent) => {
        if (drag.current?.id !== e.pointerId) return;
        swallowUntil.current = drag.current.moved ? Date.now() + 350 : 0;
        drag.current = null;
        onDragging(false);
    };

    return (
        <div className="card-quiet rounded-[24px] px-5 pt-4 pb-5">
            <div className="relative h-[14px] text-[11px] font-normal text-white/45 tabular-nums">
                {TICKS.map(h => {
                    // Align by position, not index, so the edge labels stay
                    // inside the card whichever ticks a breakpoint shows
                    const at = (h - START) / SPAN;
                    const edge = at <= 0.02 || at >= 0.98;
                    return (
                        <span
                            key={h}
                            className={`absolute top-0 ${NARROW_TICKS.has(h) ? '' : 'hidden lg:block'} ${edge ? 'text-white/70' : ''}`}
                            style={{
                                left: pct(h),
                                transform: at <= 0.02 ? 'none' : at >= 0.98 ? 'translateX(-100%)' : 'translateX(-50%)',
                            }}
                        >
                            {hourLabel(h)}
                        </span>
                    );
                })}
            </div>
            <div ref={trackRef} className="relative h-[26px] lg:h-9 mt-2.5">
                {/* faint hour ruler + a tick under every label */}
                <div className="absolute left-0 right-0 top-1/2 h-px bg-white/[0.06]" />
                {TICKS.map(h => (
                    <div
                        key={`tick-${h}`}
                        className="absolute inset-y-0 w-px bg-white/[0.05]"
                        style={{ left: pct(h) }}
                    />
                ))}
                {segs.map(s => {
                    const ink = s.hex ? '#111426' : 'rgba(255,255,255,0.8)';
                    const span = `${hourLabel(s.start)}–${hourLabel(s.start + s.hours)}`;
                    // −2px keeps a hairline gutter between blocks that touch
                    // (paper ends where morning starts); the 24px floor holds a
                    // two-character label, since an hour is only ~17px on a
                    // phone. A block near midnight has little or no width left
                    // inside the map, so the left edge is pulled back by the
                    // pill's own width — otherwise it hangs off the card.
                    const w = `max(calc(${(Math.min(s.hours, END - s.start) / SPAN) * 100}% - 2px), 24px)`;
                    const inHand = pickedSpec?.key === s.name;
                    return (
                        <button
                            key={s.key}
                            type="button"
                            disabled={!s.pick}
                            aria-label={s.pick
                                ? `Reschedule ${s.label}, now ${span}`
                                : `${s.label} ${span}${s.done ? ', done' : ''}`}
                            title={inHand
                                ? `${s.label} · ${span} · drag to move`
                                : `${s.label} · ${span}${s.done ? ' · done' : ''}${s.moved ? ' · moved' : ''}`}
                            // Tapping the open block again puts the strip away —
                            // unless the "tap" was the end of a drag
                            onClick={() => {
                                if (Date.now() < swallowUntil.current) return;
                                if (s.pick) onPick(inHand ? null : s.pick);
                            }}
                            onPointerDown={e => { if (inHand) dragStart(e, s.start); }}
                            onPointerMove={inHand ? dragMove : undefined}
                            onPointerUp={inHand ? dragEnd : undefined}
                            onPointerCancel={inHand ? dragEnd : undefined}
                            // Backstop: if the pointerup never lands (capture
                            // torn down, element replaced mid-gesture) this
                            // still fires, so the rail can't stay inert forever
                            onLostPointerCapture={inHand ? dragEnd : undefined}
                            className={`absolute top-0 bottom-0 p-0 border-0 rounded-[7px] lg:rounded-[9px] flex items-center justify-center overflow-hidden ${
                                inHand ? 'cursor-grab active:cursor-grabbing'
                                    : s.pick ? 'cursor-pointer active:scale-95 transition-[transform,opacity]' : 'cursor-default'
                            }`}
                            style={{
                                left: `min(${pct(s.start)}, calc(100% - ${w}))`,
                                width: w,
                                // The browser must not claim the horizontal
                                // gesture for scrolling while a block is in hand
                                touchAction: inHand ? 'none' : undefined,
                                background: s.hatched
                                    ? 'repeating-linear-gradient(115deg, rgba(255,255,255,0.14) 0 7px, rgba(255,255,255,0.04) 7px 14px)'
                                    : s.hex ?? 'rgba(255,255,255,0.08)',
                                // While one block is being moved the others step
                                // back, so it's obvious which one you're placing
                                opacity: s.dim ? 0.4 : pickedSpec && !inHand ? 0.45 : 1,
                                // The block being placed rides above the rest,
                                // so it stays readable when it lands on one
                                zIndex: inHand ? 20 : stackRank.get(s.key),
                                boxShadow: inHand
                                    // The block in hand
                                    ? `0 0 0 2px ${NOW_HEX}, 0 6px 18px -6px ${NOW_HEX}66`
                                    // A moved block wears a rim so it reads as
                                    // deliberately placed, not mis-drawn
                                    : s.moved ? `inset 0 0 0 1.5px ${NOW_HEX}` : undefined,
                            }}
                        >
                            {s.done ? (
                                <span className="material-symbols-outlined text-[13px] lg:text-[15px] leading-none" style={{ color: ink }}>
                                    check
                                </span>
                            ) : s.hours >= 1 && (
                                <span
                                    className="w-full text-center text-[10px] lg:text-[11px] font-medium truncate px-1"
                                    style={{ color: ink }}
                                >
                                    {s.label}
                                </span>
                            )}
                        </button>
                    );
                })}
                {showNow && (
                    /* A real 2px element with a gradient dash pattern, not a
                       dashed border on a zero-width box — WebKit dropped that
                       one on iOS, leaving the dot floating with no line. */
                    <div className="absolute -top-2 -bottom-2 z-10 pointer-events-none" style={{ left: pct(nowH) }}>
                        <div
                            className="absolute inset-y-0 w-[2px] -translate-x-1/2 rounded-full"
                            style={{ background: `repeating-linear-gradient(to bottom, ${NOW_HEX} 0 3px, rgba(0,0,0,0) 3px 6px)` }}
                        />
                        <div
                            className="absolute -top-[3px] w-[7px] h-[7px] -translate-x-1/2 rounded-full"
                            style={{ background: NOW_HEX, boxShadow: `0 0 8px ${NOW_HEX}80` }}
                        />
                    </div>
                )}
            </div>

            {/* The mover lives inside the same card, so the pills above shift
                under your thumb as you tap a new time */}
            <AnimatePresence initial={false}>
                {pickedSpec && (
                    <TimeStrip
                        spec={pickedSpec}
                        dateStr={dateStr}
                        isToday={isToday}
                        minStart={minStart}
                        dragging={dragging}
                        clash={segs.find(o =>
                            o.name !== pickedSpec.key
                            && o.start < pickedSpec.current.end - 1e-6
                            && o.start + o.hours > pickedSpec.current.start + 1e-6,
                        )?.label}
                        onSetStart={start => onSetStart(pickedSpec.key, start)}
                        onClose={() => onPick(null)}
                    />
                )}
            </AnimatePresence>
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

/** Where a picked block lives and how to describe it — the one place that maps
    a PickTarget onto its override key, default window and labels. */
function blockSpec(target: PickTarget, dateStr: string, recallCount: number, times: BlockTimes) {
    const of = (key: string, base: Window, label: string, note: string, hex: string) => ({
        key, base, label, note, hex, current: movedWindow(dateStr, key, base, times),
    });
    if (target.kind === 'news') return of(NEWS_KEY, WINDOWS.news, 'Newspaper', '45 min read', NEWS_HEX);
    if (target.kind === 'recall') return of(
        RECALL_KEY, WINDOWS.recall, 'Recall',
        recallCount ? `${recallCount} chapter${recallCount === 1 ? '' : 's'} due` : 'nothing due',
        RECALL_HEX,
    );
    return of(
        target.slot.name,
        windowForSlot(target.slot.name, target.idx),
        target.slot.name,
        target.slot.subject,
        subjectColor(target.slot.subject).hex,
    );
}

/** Move a block to another time — an inline strip under the day map, not a
    sheet. Every half hour of the day is one tap away and applies immediately,
    so the pill above moves as you tap and you judge the new time against the
    rest of the day instead of a full-screen form. The block keeps its length. */
function TimeStrip({
    spec, dateStr, isToday, minStart, dragging, clash, onSetStart, onClose,
}: {
    spec: ReturnType<typeof blockSpec>;
    dateStr: string;
    /** Only today has a "reminder already passed" notion */
    isToday: boolean;
    /** Earliest time still ahead — hours before it can't be scheduled */
    minStart: number;
    /** A block is being dragged right now — the rail goes inert */
    dragging: boolean;
    /** Label of a block this one now sits on top of, if any */
    clash?: string;
    onSetStart: (start: number | null) => void;
    onClose: () => void;
}) {
    const { hex, label, note, base, current } = spec;
    const hours = current.end - current.start;
    const moved = Math.abs(current.start - base.start) > 1e-6;
    const step = SNAP_MIN / 60;
    const slots: number[] = [];
    for (let h = EARLIEST_START; h <= LATEST_START + 1e-6; h += step) slots.push(Math.round(h * 60) / 60);

    // Open centred on the block's current time, so the nearby hours are under
    // your thumb. The rail stays put while a drag is in progress — chasing the
    // pill made the whole row slide around under the finger — and settles once,
    // after the drag, only if the picked time ended up out of view.
    const railRef = useRef<HTMLDivElement | null>(null);
    const shownKey = useRef<string | null>(null);
    useEffect(() => {
        if (dragging) return;
        const rail = railRef.current;
        const chip = rail?.querySelector('[data-picked="1"]') as HTMLElement | null;
        if (!rail || !chip) return;
        // A different block just took the strip — jump, don't glide
        const fresh = shownKey.current !== spec.key;
        shownKey.current = spec.key;
        const off = chip.offsetLeft - rail.scrollLeft;
        if (!fresh && off >= 0 && off + chip.offsetWidth <= rail.clientWidth) return;
        rail.scrollTo({
            left: chip.offsetLeft - rail.clientWidth / 2 + chip.offsetWidth / 2,
            behavior: fresh ? 'auto' : 'smooth',
        });
    }, [spec.key, current.start, dragging]);

    const fires = atHour(dateStr, current.start).getTime() - LEAD_MIN * 60_000;
    const nowH = (() => { const d = new Date(); return d.getHours() + d.getMinutes() / 60; })();

    return (
        <motion.div
            initial={{ opacity: 0, height: 0 }}
            animate={{ opacity: 1, height: 'auto' }}
            exit={{ opacity: 0, height: 0 }}
            transition={{ duration: 0.22, ease: [0.32, 0.72, 0, 1] }}
            className="overflow-hidden"
        >
            <div className="mt-4 pt-4 border-t border-white/[0.07]">
                <div className="flex items-center gap-2.5">
                    <span className="w-[7px] h-[7px] rounded-full flex-shrink-0" style={{ background: hex }} />
                    <span className="text-[13px] text-white/85 truncate">{label}</span>
                    {/* The live readout while a block is in hand — so it, not
                        the chip row, is what the eye follows during a drag */}
                    <span
                        className="text-[12px] tabular-nums flex-shrink-0 transition-[font-weight,color]"
                        style={{ color: dragging ? hex : `${hex}dd`, fontWeight: dragging ? 600 : 400 }}
                    >
                        {hourLabel(current.start)}–{hourLabel(current.end)}
                    </span>
                    <span className="material-symbols-outlined text-[15px] text-white/25 flex-shrink-0" title="Drag the block, or tap a time">
                        drag_indicator
                    </span>
                    <span className="flex-1" />
                    {moved && (
                        <button
                            className="bg-transparent border-0 p-0 cursor-pointer text-[12px] text-white/45 hover:text-white/75 flex-shrink-0"
                            onClick={() => onSetStart(null)}
                        >
                            Reset
                        </button>
                    )}
                    <button
                        aria-label="Done moving"
                        className="w-6 h-6 rounded-full bg-white/[0.07] flex items-center justify-center border-0 cursor-pointer text-white/55 flex-shrink-0"
                        onClick={onClose}
                    >
                        <span className="material-symbols-outlined text-[15px]">close</span>
                    </button>
                </div>

                {/* While a block is in hand the chips are not the control — the
                    pill and the time above it are. Left live, the filled chip
                    skated from one to the next across the row on every drag,
                    which read as the whole row twitching. So it goes inert:
                    nothing highlighted, dimmed, not tappable, and it doesn't
                    scroll. It comes back with the new time on release. */}
                <div
                    ref={railRef}
                    className={`flex gap-1.5 overflow-x-auto no-scrollbar mt-3 -mx-1 px-1 py-0.5 transition-opacity duration-150 ${
                        dragging ? 'opacity-25 pointer-events-none' : 'opacity-100'
                    }`}
                >
                    {slots.map(h => {
                        const picked = !dragging && Math.abs(h - current.start) < 1e-6;
                        const whole = Math.abs(h - Math.round(h)) < 1e-6;
                        // Hours already behind you can't be scheduled into
                        const gone = h < minStart - 1e-6;
                        return (
                            <button
                                key={h}
                                data-picked={picked ? '1' : undefined}
                                disabled={gone}
                                aria-label={`Start at ${hourLabel(h)}`}
                                aria-pressed={picked}
                                onClick={() => onSetStart(h)}
                                className={`flex-shrink-0 rounded-full border-0 tabular-nums transition-colors ${
                                    gone ? 'cursor-default' : 'cursor-pointer'
                                } ${whole ? 'px-3 text-[12px]' : 'px-2 text-[11px]'} h-8`}
                                style={{
                                    background: picked ? hex : 'rgba(255,255,255,0.06)',
                                    color: picked ? '#111426' : 'rgba(255,255,255,0.6)',
                                    opacity: gone && !picked ? 0.25 : 1,
                                    fontWeight: picked ? 600 : 400,
                                }}
                            >
                                {whole ? hourLabel(h) : `:${String(Math.round((h % 1) * 60)).padStart(2, '0')}`}
                            </button>
                        );
                    })}
                </div>

                {/* One line, always — a clash appearing mid-drag must not add a
                    row and jog the card taller under the finger */}
                <div className="flex items-baseline gap-2 mt-2.5 h-[15px] overflow-hidden">
                    <p className="text-[11px] tabular-nums truncate" style={{
                        color: isToday && fires <= Date.now() ? 'rgba(255,255,255,0.3)' : `${NOW_HEX}bb`,
                    }}>
                        {isToday && fires <= Date.now()
                            ? `${note} · reminder time already passed`
                            : `${note} · reminder ${hourLabel(current.start - LEAD_MIN / 60)}`}
                    </p>
                    {/* Two blocks on the same hours is a real choice, not an
                        error — but it hides one pill under the other, so say so */}
                    {clash && (
                        <p className="text-[11px] text-[#f6a58a] flex-shrink-0">clashes with {clash}</p>
                    )}
                </div>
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
    today, todayStr, backlog, upcoming, plan, toggle, busy, streak, pace = {}, onRestDay,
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
    /** Declare (or undo) a rest day; rejects with a reason when the server refuses */
    onRestDay: (date: string, rest: boolean) => Promise<void>;
}) {
    // Backlog lists open as a full-screen sheet — expanding them in place
    // pushed the rows below the fold, so the tap led nowhere visible
    const [listSheet, setListSheet] = useState<'catchup' | 'upcoming' | null>(null);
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
    // Blocks moved off their default window, and the sheet that moves them
    const [blockTimes, setBlockTimes] = useState<BlockTimes>(() => readBlockTimes().v);
    /** When this device's copy was last edited — the tiebreak against the server */
    const blockStamp = useRef(readBlockTimes().t);
    const [timeTarget, setTimeTarget] = useState<PickTarget | null>(null);
    // A block is being dragged in the day map right now
    const [draggingBlock, setDraggingBlock] = useState(false);
    const blockPush = useRef<number | undefined>(undefined);
    const blockTimesRef = useRef(blockTimes);
    blockTimesRef.current = blockTimes;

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

    /** Write the schedule to storage NOW, not on the next effect. The widget
        bridge reads it straight back out of localStorage, so anything that
        pushes to the widget has to persist first — otherwise the home screen
        gets the copy from one edit ago, every time. */
    const persistBlockTimes = (v: BlockTimes) => {
        const doc: BlockTimesDoc = { v, t: blockStamp.current };
        try { localStorage.setItem(BLOCK_TIMES_KEY, JSON.stringify(doc)); } catch { /* quota */ }
    };

    // ── Moved block times, shared across devices ──
    // One stamped preference blob, newest edit wins outright. The old rule kept
    // local keys over the server's, which meant a device holding an older copy
    // pushed it straight back over the newer one on its next write.
    const pullBlockTimes = () => {
        axios.get(`${API}/api/preferences/block_times`).then(res => {
            const raw = typeof res.data?.value === 'string' ? JSON.parse(res.data.value) : null;
            const server = asBlockTimesDoc(raw, todayStr);
            // Newer wins — but a tie still adopts the server when this device
            // holds nothing, which is how a fresh install (and any copy written
            // before stamping, stamped 0) picks the existing schedule up at all.
            const mineIsEmpty = !Object.keys(blockTimesRef.current).length;
            if (server.t <= blockStamp.current && !mineIsEmpty) return;
            if (!Object.keys(server.v).length && mineIsEmpty) return;
            blockStamp.current = Math.max(server.t, blockStamp.current);
            blockTimesRef.current = server.v;
            setBlockTimes(server.v);
            // Hand the adopted schedule straight to the widget. Without this it
            // waited on the next mark or fetch, and the home screen sat on this
            // device's older copy after the other device had already moved on.
            persistBlockTimes(server.v);
            pushPlanToWidget(plan);
        }).catch(() => { /* offline, absent, or an older backend — local stands */ });
    };
    // On open, and again on every resume: a change made on the other device
    // while this one sat in the background has to land without a relaunch.
    useEffect(() => {
        pullBlockTimes();
        const onShow = () => { if (document.visibilityState === 'visible') pullBlockTimes(); };
        document.addEventListener('visibilitychange', onShow);
        return () => document.removeEventListener('visibilitychange', onShow);
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [todayStr]);
    useEffect(() => { persistBlockTimes(blockTimes); }, [blockTimes]);

    // The block times as of the last time nothing was in hand. The day map
    // draws from the live map so the pill tracks the finger; everything that
    // reads "which block is the day on" reads this instead, so a drag doesn't
    // rewrite the hero card thirty times on its way across.
    const [settledTimes, setSettledTimes] = useState<BlockTimes>(blockTimes);
    useEffect(() => {
        if (!draggingBlock) setSettledTimes(blockTimes);
    }, [draggingBlock, blockTimes]);

    /** Move a block, or clear the move when `start` is null. Writes through to
        the backend; the reminder effect below picks the change up either way. */
    const setBlockStart = (date: string, slotName: string, start: number | null) => {
        // Built from the ref, not the render's copy: a drag can fire this again
        // before React has committed the last one, and reading stale state
        // would drop the earlier change.
        const next = pruneBlockTimes({ ...blockTimesRef.current }, todayStr);
        if (start === null) delete next[blockKey(date, slotName)];
        else next[blockKey(date, slotName)] = start;
        blockTimesRef.current = next;
        blockStamp.current = Date.now();
        setBlockTimes(next);
        // The widget's wash follows the block that's on, so it needs the new
        // time now, not at the next fetch
        persistBlockTimes(next);
        pushPlanToWidget(plan);
        // Dragging a block crosses a snap step every few pixels; the state and
        // localStorage keep up fine, but the sync goes out once the hand settles
        window.clearTimeout(blockPush.current);
        blockPush.current = window.setTimeout(() => {
            const doc: BlockTimesDoc = { v: next, t: blockStamp.current };
            axios.post(`${API}/api/preferences`, { key: 'block_times', value: JSON.stringify(doc) })
                .catch(() => { /* offline — localStorage holds it until next time */ });
        }, 600);
    };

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
    const doneToday = slots.filter(s => s.completed);
    const allDone = slots.length > 0 && done === slots.length;

    const dateStr = today?.date ?? todayStr;

    // ── Rest day: a festival, a day off. Today's reading moves on a day and the
    // streak is left alone. Two taps to declare it, like tomorrow's rows — it
    // re-cuts the rest of the plan, so a stray tap must not do it. Taking it
    // back is one tap: that direction only ever restores. Only offered while
    // nothing is done yet today; once a block is ticked the server would
    // refuse anyway (the pages under that mark would move).
    const canRest = slots.length > 0 && done === 0 && !today?.archived;
    const [restArmed, setRestArmed] = useState(false);
    const [restBusy, setRestBusy] = useState(false);
    const [restNote, setRestNote] = useState<string | null>(null);
    const restTimer = useRef<number | undefined>(undefined);
    const requestRest = (rest: boolean) => {
        if (restBusy) return;
        window.clearTimeout(restTimer.current);
        if (rest && !restArmed) {
            setRestArmed(true);
            restTimer.current = window.setTimeout(() => setRestArmed(false), 3000);
            return;
        }
        setRestArmed(false);
        setRestNote(null);
        setRestBusy(true);
        onRestDay(dateStr, rest)
            .catch((e: Error) => {
                setRestNote(e.message);
                restTimer.current = window.setTimeout(() => setRestNote(null), 5000);
            })
            .finally(() => setRestBusy(false));
    };

    // The hero card and the page wash are the same decision — the block the day
    // is on — so they read it from the same place. Before this, the hero was
    // simply the first unchecked row, which at 3pm with the morning unfinished
    // showed Western Philosophy over an Art & Culture wash.
    //
    // Read from `settledTimes`, not the live map: a drag crosses a snap step
    // every few pixels, and the card was re-picking its subject and rewriting
    // its time under the finger the whole way across. The card is the answer,
    // not the aiming — so it waits for the hand to let go. Taps still land
    // immediately, since nothing is dragging then.
    const nowWall = new Date();
    const inPlay = today
        ? activeBlock(slots, dateStr, nowWall.getHours() + nowWall.getMinutes() / 60, settledTimes)
        : null;
    const hero = inPlay?.slot ?? slots.find(s => !s.completed) ?? null;
    const laterToday = slots.filter(s => !s.completed && s !== hero);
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

    // The newspaper mark and the recall count, mirrored where the widget can
    // reach them: neither is in the plan, so without this the widget's day map
    // is missing two of its pills.
    useEffect(() => {
        const extras = { date: todayStr, newsDone, recallCount: dueRevs.length };
        try { localStorage.setItem(DAY_EXTRAS_KEY, JSON.stringify(extras)); } catch { /* quota */ }
        pushPlanToWidget(plan);
        // ...and to the server, so the OTHER device's widget can draw them too.
        // The app-group copy only ever reaches the widget sitting next to it;
        // tick the paper on the iPad and the phone's widget would stay stale
        // until the phone's app happened to run. Skipped until the plan has
        // loaded, or a cold start publishes a recall count of 0.
        if (!plan.length) return;
        axios.post(`${API}/api/preferences`, { key: 'day_extras', value: JSON.stringify(extras) })
            .catch(() => { /* offline, or a backend without the key yet */ });
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [todayStr, newsDone, dueRevs.length, plan.length]);

    // ── Reminders 10 minutes before each block ──
    // Keyed off settledTimes, not the live map: a drag crosses a snap step
    // every few pixels, and each one was cancelling the whole notification
    // pool and rescheduling it — dozens of times per drag.
    // Rescheduled whenever the plan, a mark, a moved time, or the recall count
    // changes, so a block finished early stops nagging and a block moved to 7pm
    // is announced at 6:50. Keyed on a signature of exactly that, since `plan`
    // is a fresh array every render and would otherwise rewrite the tray on
    // every paint.
    const reminderSig = [
        ...plan
            .filter(d => !d.archived && d.date >= todayStr)
            .slice(0, 4)
            .map(d => `${d.date}:${d.slots.map(s =>
                `${s.name}${s.completed ? '+' : '-'}@${settledTimes[blockKey(d.date, s.name)] ?? ''}`).join(',')}`),
        // The two blocks that aren't plan slots
        `${NEWS_KEY}${newsDone ? '+' : '-'}@${settledTimes[blockKey(todayStr, NEWS_KEY)] ?? ''}`,
        `${RECALL_KEY}:${dueRevs.length}@${settledTimes[blockKey(todayStr, RECALL_KEY)] ?? ''}`,
        `catchup:${backlog.length}`,
    ].join('|');
    useEffect(() => {
        if (!settings.blockReminders) { cancelBlockReminders(); return; }
        scheduleBlockReminders(upcomingReminders({
            plan, todayStr, nowMs: Date.now(), times: settledTimes,
            recallCount: dueRevs.length, newsDone, backlogCount: backlog.length,
        }));
        // plan and blockTimes are read through the signature, not depended on
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [reminderSig, todayStr, settings.blockReminders]);

    return (
        <main className="max-w-[560px] lg:max-w-[980px] mx-auto pb-16">
            {/* ── Header: the date, and the streak where the gear used to be.
                   Settings moved to Progress — Today is for doing the work, and
                   the corner is better spent on the reason to keep going. ── */}
            <header className="sticky-glass-header bg-[#08090b]/40 backdrop-blur-xl md:static md:bg-transparent md:backdrop-blur-none px-6 z-40">
                <div className="flex items-start justify-between gap-4 max-w-[560px] lg:max-w-[980px] mx-auto">
                    <div className="min-w-0">
                        <p className="text-[14px] text-white/55 font-normal">
                            {dateObj.toLocaleString('default', { weekday: 'long' })}
                        </p>
                        <h1 className="font-display text-[28px] font-medium text-white leading-tight mt-0.5">
                            {dateObj.getDate()} {dateObj.toLocaleString('default', { month: 'long' })}
                        </h1>
                    </div>
                    {streak.current > 0 && (
                        <div
                            title={`${streak.current}-day streak · best ${streak.best}`}
                            className="flex-shrink-0 h-10 px-3.5 rounded-full flex items-center gap-1.5 backdrop-blur-xl"
                            style={{
                                background: 'linear-gradient(180deg, rgba(255,176,80,0.22) 0%, rgba(255,104,44,0.12) 100%)',
                                border: '1px solid rgba(255,168,88,0.30)',
                                boxShadow: '0 0 20px -5px rgba(255,132,56,0.45)',
                            }}
                        >
                            <StreakFlame size={17} />
                            <span className="pixel text-[14px] leading-none" style={{ color: '#ffd7b0' }}>
                                {streak.current}
                            </span>
                        </div>
                    )}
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
                                    {/* Status chip. It reports, it doesn't shout: the subject
                                        headline is the thing to read on this card, so the chip
                                        stays small and the state rides on the dot — pulsing for
                                        live, amber for a block whose hour has gone by — instead
                                        of on a long "Due …" label. */}
                                    <span
                                        className="flex items-center gap-1.5 rounded-full pl-2 pr-2.5 py-1 flex-shrink-0"
                                        style={{ background: 'rgba(255,255,255,0.16)', border: '1px solid rgba(255,255,255,0.24)' }}
                                    >
                                        <span className="relative flex w-1.5 h-1.5">
                                            {/* The ripple means live — it only runs inside the
                                                block's own window, so "Now" is never a lie */}
                                            {inPlay?.state === 'now' && (
                                                /* Ripple keyframes start and end at opacity 0 so the loop restart is invisible */
                                                <motion.span
                                                    animate={{ scale: [1, 1, 2.4], opacity: [0, 0.6, 0] }}
                                                    transition={{ repeat: Infinity, duration: 2.4, times: [0, 0.3, 1], ease: 'easeOut' }}
                                                    className="absolute inset-0 rounded-full bg-white"
                                                />
                                            )}
                                            <span
                                                className="w-1.5 h-1.5 rounded-full"
                                                style={{ background: inPlay?.state === 'due' ? '#ffbe6b' : '#ffffff' }}
                                            />
                                        </span>
                                        <span className="text-[11px] leading-none text-white/95 tabular-nums">
                                            {!inPlay || inPlay.state === 'now'
                                                ? 'Now'
                                                : hourLabel(inPlay.window.start)}
                                        </span>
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

                {/* ── Day map: the day's shape at a glance, with a live now-line ── */}
                {slots.length > 0 && (
                    <section className="mb-8">
                        {/* The day's shape is where a day off belongs: a quiet
                            action beside the label, not a button in the flow */}
                        <SectionLabel hint={canRest && (
                            <button
                                className={`inline-flex items-center gap-1 bg-transparent border-0 p-0 cursor-pointer text-[13px] font-normal transition-colors disabled:opacity-60 ${
                                    restNote ? 'text-amber-200/90' : restArmed ? 'text-primary' : 'text-white/50 hover:text-white/80'
                                }`}
                                aria-label="Take a rest day"
                                disabled={restBusy}
                                onClick={() => requestRest(true)}
                            >
                                {!restNote && <span className="material-symbols-outlined text-[15px]" aria-hidden>bedtime</span>}
                                {restBusy ? 'Moving today…' : restNote ?? (restArmed ? 'Move today to tomorrow?' : 'Rest day')}
                            </button>
                        )}>Day map</SectionLabel>
                        <DayTimeline
                            slots={slots}
                            dateStr={dateStr}
                            todayStr={todayStr}
                            newsDone={newsDone}
                            recallCount={dueRevs.length}
                            blockTimes={blockTimes}
                            picked={timeTarget}
                            onPick={setTimeTarget}
                            onSetStart={(name, start) => setBlockStart(dateStr, name, start)}
                            dragging={draggingBlock}
                            onDragging={setDraggingBlock}
                        />
                    </section>
                )}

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
                            {today?.rest
                                ? `Today’s reading moves to ${nextDayLabel.toLowerCase() || 'the next day'} · streak untouched`
                                : nextDay && nextDay.slots.length > 0
                                    ? `${nextDayLabel}: ${nextDay.slots[0].subject}${nextDay.slots.length > 1 ? ` +${nextDay.slots.length - 1} more` : ''}`
                                    : 'Nothing scheduled.'}
                        </p>
                        {/* A day off you declared can be taken back — one tap,
                            since this direction only ever restores the plan */}
                        {today?.rest && (
                            <button
                                className={`mt-5 rounded-full px-4 py-2 text-[13px] font-medium border-0 cursor-pointer glass-chip transition-colors disabled:opacity-60 ${
                                    restNote ? 'text-amber-200/90' : 'text-white/85 hover:text-white'
                                }`}
                                disabled={restBusy}
                                onClick={() => requestRest(false)}
                            >
                                {restBusy ? 'Restoring…' : restNote ?? 'Study today after all'}
                            </button>
                        )}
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


              </div>{/* end primary column */}

              {/* Secondary column — practice, catch-up and the road ahead */}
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
                        {/* "Backlog" only means something when something is
                            actually behind. With catch-up cleared this card is
                            just the road ahead, so it says so. */}
                        <SectionLabel>{backlog.length > 0 ? 'Backlog' : 'Still to read'}</SectionLabel>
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
        </main>
    );
}
