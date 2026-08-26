import { useEffect, useRef, useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import axios from 'axios';
import { API } from '../api';
import { DayPlan, Slot } from '../interfaces';
import { summarizeTask } from './TaskContent';
import { subjectColor } from '../subjectColors';
import { pagesInTask, fmtMinutes } from '../insights';
import { overrunInsight, loadStudyTime } from '../insights';
import { plannerNow, localToday } from '../day';
import { SettingsSheet } from './SettingsSheet';
import { StreakFlame } from './StreakFlame';

export interface DayStat {
    date: string;
    done: number;
    total: number;
    /** All completions happened on (or before) the scheduled day — catch-up
        marks still fill the heatmap but earn no streak credit. */
    onTime?: boolean;
}

function parseLocal(d: string) {
    const [y, m, day] = d.split('-').map(Number);
    return new Date(y, m - 1, day);
}

const WEEKDAYS = ['M', 'T', 'W', 'T', 'F', 'S', 'S'];

/** Overall completion as concentric rings on the azure card: a dotted outer
    orbit, a thin live arc, and the percentage in pixel numerals at the centre */
function ProgressRing({ pct }: { pct: number }) {
    const R = 46;                 // live arc
    const C = 2 * Math.PI * R;
    return (
        <div className="relative w-[116px] h-[116px] flex-shrink-0">
            <svg width="116" height="116" viewBox="0 0 116 116" className="-rotate-90">
                {/* dotted orbit — decorative frame */}
                <circle
                    cx="58" cy="58" r="56" fill="none"
                    stroke="rgba(255,255,255,0.65)" strokeWidth="1.5"
                    strokeDasharray="0.1 6" strokeLinecap="round"
                />
                {/* track + live arc */}
                <circle cx="58" cy="58" r={R} fill="none" stroke="rgba(255,255,255,0.25)" strokeWidth="3" />
                <motion.circle
                    cx="58" cy="58" r={R} fill="none" stroke="#ffffff" strokeWidth="3"
                    strokeLinecap="round" strokeDasharray={C}
                    initial={{ strokeDashoffset: C }}
                    animate={{ strokeDashoffset: C * (1 - pct / 100) }}
                    transition={{ duration: 1.1, ease: [0.25, 1, 0.5, 1] }}
                />
            </svg>
            <span className="absolute inset-0 flex flex-col items-center justify-center text-white">
                <span className="pixel text-[26px] leading-none">{pct}%</span>
                <span className="text-[10px] font-normal text-white/85 mt-1">complete</span>
            </span>
        </div>
    );
}

/** First week of tracking: a quiet 7-dot strip — a month grid with one
    filled cell says nothing */
function WeekStrip({ pastDays }: { pastDays: DayPlan[] }) {
    const now = plannerNow();
    const todayStr = localToday();
    const monday = new Date(now);
    monday.setDate(now.getDate() - ((now.getDay() + 6) % 7));

    const statByDate = new Map(pastDays.map(d => [d.date, {
        done: d.slots.filter(s => s.completed).length,
        total: d.slots.length,
    }]));

    return (
        <div className="flex justify-between px-1">
            {Array.from({ length: 7 }).map((_, i) => {
                const d = new Date(monday);
                d.setDate(monday.getDate() + i);
                const ds = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
                const stat = statByDate.get(ds);
                const isToday = ds === todayStr;
                const isFuture = ds > todayStr;

                let dot = 'bg-white/[0.07]';                                  // rest / unscheduled
                if (stat && stat.total > 0) {
                    if (stat.done === stat.total) dot = 'bg-primary';
                    else if (stat.done > 0)       dot = 'bg-primary/40';
                    else if (!isFuture && !isToday) dot = 'bg-white/[0.12]';   // missed
                }
                if (isFuture) dot = 'bg-white/[0.05]';

                return (
                    <div key={ds} className="flex flex-col items-center gap-2">
                        <span className={`mono-label ${isToday ? 'text-primary' : 'text-white/45'}`}>
                            {WEEKDAYS[i]}
                        </span>
                        <span
                            className={`w-2.5 h-2.5 rounded-full ${dot}`}
                            style={isToday ? { boxShadow: '0 0 0 1.5px rgba(173,198,255,0.6)' } : undefined}
                            title={stat ? `${ds} · ${stat.done}/${stat.total}` : ds}
                        />
                    </div>
                );
            })}
        </div>
    );
}

/** Calendar-style consistency: one month per slide, chronological left→right,
    opens on the current month; filterable by subject like Catch up */
function ConsistencyCalendar({ pastDays, allSubjects, habitDays }: {
    pastDays: DayPlan[];
    allSubjects?: string[];
    /** Dates on which the newspaper was read / answers were written */
    habitDays?: { news: Set<string>; aw: Set<string> };
}) {
    const [subject, setSubject] = useState<string | null>(null);

    // Same subject list as the Subjects section — chips shouldn't disagree
    const subjects: string[] = allSubjects && allSubjects.length
        ? allSubjects
        : (() => {
            const derived: string[] = [];
            pastDays.forEach(d => d.slots.forEach(s => { if (!derived.includes(s.subject)) derived.push(s.subject); }));
            return derived;
        })();

    // Day stats, scoped to the selected subject when one is active
    const dayStats: DayStat[] = pastDays.map(d => {
        const slots = subject ? d.slots.filter(s => s.subject === subject) : d.slots;
        return { date: d.date, done: slots.filter(s => s.completed).length, total: slots.length };
    });

    // Every month since the schedule started, chronological
    const monthKeys = [...new Set(dayStats.map(s => s.date.slice(0, 7)))].sort();
    const currentIdx = Math.max(0, monthKeys.length - 1);
    const [page, setPage] = useState(currentIdx);
    const scrollRef = useRef<HTMLDivElement>(null);

    // Land on the current month
    useEffect(() => {
        const el = scrollRef.current;
        if (el) el.scrollLeft = el.clientWidth * currentIdx;
        setPage(currentIdx);
    }, [currentIdx]);

    if (!pastDays.length) return null;

    const todayStr = localToday();
    const statByDate = new Map(dayStats.map(s => [s.date, s]));

    const onScroll = (e: React.UIEvent<HTMLDivElement>) => {
        const el = e.currentTarget;
        setPage(Math.min(monthKeys.length - 1, Math.round(el.scrollLeft / el.clientWidth)));
    };

    return (
        <div className="w-full">
            {/* Subject filter — same pattern as Catch up */}
            {subjects.length > 1 && (
                <div className="flex gap-2 mb-4 overflow-x-auto no-scrollbar -mx-6 px-6">
                    <button
                        className={`flex-shrink-0 rounded-full px-4 py-2 text-[13px] font-normal whitespace-nowrap border-0 cursor-pointer transition-[color,background] active:scale-95 ${
                            !subject ? 'bg-white text-[#0b0b0d]' : 'bg-white/[0.07] text-white/75 hover:text-white'
                        }`}
                        onClick={() => setSubject(null)}
                    >
                        All
                    </button>
                    {subjects.map(subj => {
                        const c = subjectColor(subj);
                        const active = subject === subj;
                        return (
                            <button
                                key={subj}
                                className={`flex-shrink-0 rounded-full px-4 py-2 text-[13px] font-normal whitespace-nowrap border-0 cursor-pointer transition-[color,background] active:scale-95 flex items-center gap-[7px] ${
                                    active ? 'bg-white text-[#0b0b0d]' : 'bg-white/[0.07] text-white/75 hover:text-white'
                                }`}
                                onClick={() => setSubject(active ? null : subj)}
                            >
                                <span className="w-[7px] h-[7px] rounded-full" style={{ background: c.hex }} />
                                {subj}
                            </button>
                        );
                    })}
                </div>
            )}
            <div className="card-quiet rounded-[24px] px-4 py-4">
            <div ref={scrollRef} className="flex overflow-x-auto no-scrollbar snap-x snap-mandatory" onScroll={onScroll}>
                {monthKeys.map(mk => {
                const [y, m] = mk.split('-').map(Number);
                const daysInMonth = new Date(y, m, 0).getDate();
                const offset = (new Date(y, m - 1, 1).getDay() + 6) % 7; // Mon = 0
                const monthName = new Date(y, m - 1, 1).toLocaleString('default', { month: 'long' });

                const monthStats = dayStats.filter(s => s.date.startsWith(mk) && s.total > 0);
                const fullDays = monthStats.filter(s => s.done === s.total).length;

                return (
                    <section key={mk} className="flex-shrink-0 w-full snap-start">
                        <div className="flex justify-between items-baseline">
                            <h4 className="font-display text-[18px] font-medium text-white">{monthName}</h4>
                            <span className="pixel text-[15px] text-white/60">{fullDays}/{monthStats.length}</span>
                        </div>
                        <div className="grid grid-cols-7 gap-1.5 mt-4">
                            {WEEKDAYS.map((w, i) => (
                                <div key={i} className="text-center mono-label text-white/40">{w}</div>
                            ))}
                        </div>
                        <div className="grid grid-cols-7 gap-1.5 mt-2">
                            {Array.from({ length: offset }).map((_, i) => <div key={`pad-${i}`} />)}
                            {Array.from({ length: daysInMonth }).map((_, i) => {
                                const day = i + 1;
                                const dateStr = `${mk}-${String(day).padStart(2, '0')}`;
                                const stat = statByDate.get(dateStr);
                                const isToday = dateStr === todayStr;
                                const isFuture = dateStr > todayStr;

                                const full = !!stat && stat.total > 0 && stat.done === stat.total;
                                let cls = 'bg-white/[0.045] text-white/45';                   // unscheduled / rest
                                if (stat && stat.total > 0) {
                                    const ratio = stat.done / stat.total;
                                    if (ratio === 1)      cls = 'bg-primary text-[#111426] font-medium';
                                    else if (ratio > 0)   cls = 'bg-primary/30 text-white';
                                    else                  cls = 'bg-white/[0.045] text-white/55';
                                }
                                if (isFuture) cls = 'bg-white/[0.02] text-white/30';

                                const hasNews = habitDays?.news.has(dateStr) ?? false;
                                const hasAw = habitDays?.aw.has(dateStr) ?? false;

                                return (
                                    <div
                                        key={day}
                                        className={`relative aspect-square md:aspect-auto md:h-10 rounded-[11px] flex items-center justify-center text-[13px] font-normal tabular-nums ${cls}`}
                                        style={isToday ? { boxShadow: 'inset 0 0 0 1.5px rgba(169,182,240,0.85)' } : undefined}
                                        title={stat ? `${dateStr} · ${stat.done}/${stat.total}` : dateStr}
                                    >
                                        {day}
                                        {/* Practice dots: newspaper read / answers written that day */}
                                        {(hasNews || hasAw) && (
                                            <span className="absolute bottom-[3px] left-1/2 -translate-x-1/2 flex gap-[3px]" aria-hidden>
                                                {hasNews && (
                                                    <span
                                                        className="w-[3px] h-[3px] rounded-full"
                                                        style={{ background: full ? 'rgba(17,20,38,0.7)' : 'rgba(255,255,255,0.8)' }}
                                                    />
                                                )}
                                                {hasAw && (
                                                    <span className="w-[3px] h-[3px] rounded-full" style={{ background: '#7fd9f0' }} />
                                                )}
                                            </span>
                                        )}
                                    </div>
                                );
                            })}
                        </div>
                    </section>
                );
            })}
            </div>
            </div>

            {monthKeys.length > 1 && (
                <div className="flex justify-center gap-1.5 mt-4">
                    {monthKeys.map((mk, i) => (
                        <span
                            key={mk}
                            className={`h-1 rounded-full transition-all duration-300 ${i === page ? 'w-4 bg-primary/70' : 'w-1 bg-white/15'}`}
                        />
                    ))}
                </div>
            )}
        </div>
    );
}

export function ProgressView({
    subjects, pastDays, streak, history, toggle, busy, endDate,
}: {
    subjects: { name: string; pct: number; completed: number; total: number }[];
    pastDays: DayPlan[];
    streak: { current: number; best: number };
    history: { slot: Slot; date: string; archived?: boolean }[];
    toggle: (date: string, name: string, cur: boolean) => void;
    busy: string | null;
    endDate?: string | null;
}) {
    const totalAll = subjects.reduce((a, s) => a + s.total, 0);
    const doneAll = subjects.reduce((a, s) => a + s.completed, 0);
    const overallPct = totalAll ? Math.round((doneAll / totalAll) * 100) : 0;

    // Scheduled days so far, and how many of them ended fully cleared
    const activeDays = pastDays.filter(d => d.slots.length > 0).length;
    const fullDays = pastDays.filter(d => d.slots.length > 0 && d.slots.every(s => s.completed)).length;

    // Day count since the schedule began (pastDays arrives sorted ascending)
    const prepDay = pastDays.length
        ? Math.floor((plannerNow().getTime() - parseLocal(pastDays[0].date).getTime()) / 86400000) + 1
        : 0;

    // Newspaper / answer-writing days for the calendar dots: localStorage
    // seeds instant paint, the server's habit marks win on arrival
    const [habitDays, setHabitDays] = useState<{ news: Set<string>; aw: Set<string> }>({ news: new Set(), aw: new Set() });
    useEffect(() => {
        const digest = (m: Record<string, boolean>) => {
            const news = new Set<string>(), aw = new Set<string>();
            Object.entries(m).forEach(([k, v]) => {
                if (!v) return;
                const mm = k.match(/^habit_(\d{4}-\d{2}-\d{2})_(news|aw)$/);
                if (mm) (mm[2] === 'news' ? news : aw).add(mm[1]);
            });
            return { news, aw };
        };
        try { setHabitDays(digest(JSON.parse(localStorage.getItem('planner-habits-v1') || '{}'))); } catch { /* no cache */ }
        axios.get(`${API}/api/marks`, { params: { prefix: 'habit_' } })
            .then(res => setHabitDays(digest(res.data && typeof res.data === 'object' ? res.data : {})))
            .catch(() => { /* offline — cache stands */ });
    }, []);

    // Learned-pace nudge for the subject running furthest over its estimate;
    // shown as a floating chip, dismissible for the session
    const studyTime = loadStudyTime();
    const insight = overrunInsight(pastDays, studyTime);
    const [insightGone, setInsightGone] = useState(false);
    const [settingsOpen, setSettingsOpen] = useState(false);

    // Sunday round-up over the last 7 tracked days (visible through Monday's
    // small hours — the planner day flips at 6 AM)
    const isSunday = plannerNow().getDay() === 0;
    const last7 = pastDays.slice(-7);
    const weekDates = new Set(last7.map(d => d.date));
    let weekBlocks = 0, weekPages = 0;
    const weekDays = last7.map(d => {
        const done = d.slots.filter(s => s.completed).length;
        d.slots.forEach(s => { if (s.completed) { weekBlocks++; weekPages += pagesInTask(s.task); } });
        return { done, total: d.slots.length };
    });
    const weekFull = weekDays.filter(w => w.total > 0 && w.done === w.total).length;
    let weekSecs = 0;
    Object.entries(studyTime).forEach(([k, sec]) => {
        if (weekDates.has(k.slice(0, 10))) weekSecs += sec;
    });
    const showWeek = isSunday && pastDays.length >= 7;

    return (
        <main className="max-w-[560px] lg:max-w-[980px] mx-auto pb-16">
            {/* ── Header: prep day + settings. The gear lives here, not on
                   Today — Today is for doing the work. ── */}
            <header className="sticky-glass-header bg-[#08090b]/40 backdrop-blur-xl md:static md:bg-transparent md:backdrop-blur-none px-6 z-40">
                <div className="flex items-start justify-between gap-4 max-w-[560px] lg:max-w-[980px] mx-auto">
                    <div className="min-w-0">
                        {prepDay > 0 && (
                            <p className="text-[14px] font-normal text-white/55">
                                Day {prepDay} of preparation
                                {endDate ? (
                                    <span className="text-white/45"> · finishes {parseLocal(endDate).toLocaleString('default', { month: 'short', day: 'numeric' })}</span>
                                ) : null}
                            </p>
                        )}
                        <h1 className="font-display text-[28px] font-medium text-white leading-tight mt-0.5">Progress</h1>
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

            <AnimatePresence>
                {settingsOpen && <SettingsSheet onClose={() => setSettingsOpen(false)} />}
            </AnimatePresence>

            {/* Two-column dashboard on large screens; single column on phone
                and narrow tablets, source order intact. Equal-height columns with
                a centered gutter divider so the two halves read as one spread. */}
            <div className="px-6 lg:grid lg:grid-cols-2 lg:gap-x-0 lg:items-stretch">
              {/* Primary column — headline stats and consistency */}
              <div className="lg:pr-10">
                {/* ── Learned-pace nudge: floating glass chip, dismissible ── */}
                {insight && !insightGone && (
                    <div className="card-quiet rounded-2xl px-4 py-3 mt-4 flex items-start gap-3">
                        <span className="material-symbols-outlined text-[16px] mt-[1px]" style={{ color: 'rgba(216,224,74,0.8)' }}>insights</span>
                        <p className="flex-1 text-[12px] font-normal leading-snug text-white/70">{insight}</p>
                        <button
                            aria-label="Dismiss insight"
                            className="w-6 h-6 -mr-1 rounded-full bg-transparent border-0 cursor-pointer flex items-center justify-center text-white/40 hover:text-white/80"
                            onClick={() => setInsightGone(true)}
                        >
                            <span className="material-symbols-outlined text-[14px]">close</span>
                        </button>
                    </div>
                )}

                {/* ── Overview: completion ring, blocks, streaks — one card ── */}
                <div className="card-azure rounded-[26px] px-5 py-5 mt-5 mb-10 flex items-center gap-5">
                    <ProgressRing pct={overallPct} />
                    <div className="flex-1 min-w-0">
                        <p className="flex items-baseline gap-1.5 text-white">
                            <span className="pixel text-[38px] leading-none">{doneAll}</span>
                            <span className="pixel text-[20px] text-white/70">/{totalAll}</span>
                        </p>
                        <p className="text-[13px] font-normal text-white/85 mt-1">blocks completed</p>
                        <p className="flex items-baseline gap-2 mt-3.5">
                            <span className={`pixel text-[24px] leading-none flex items-center gap-0.5 ${streak.current > 0 ? 'text-amber-200' : 'text-white'}`}>
                                {streak.current > 0 && <StreakFlame size={17} />}
                                {streak.current}
                            </span>
                            <span className="text-[13px] font-normal text-white/85">day streak · best {streak.best}</span>
                        </p>
                    </div>
                </div>

                {/* ── This week (Sunday round-up): one slim pill — label, a
                       7-day spark-bar fingerprint, and the totals ── */}
                {showWeek && (
                    <div className="card-quiet rounded-[20px] px-4 py-3.5 -mt-4 mb-10">
                        <div className="flex items-center justify-between gap-3">
                            <span className="mono-label text-white/50">This week</span>
                            <span className="flex items-end gap-[3px] h-[14px]" title={`${weekFull}/7 full days`} aria-hidden>
                                {weekDays.map((w, i) => {
                                    const ratio = w.total > 0 ? w.done / w.total : 0;
                                    const full = w.total > 0 && w.done === w.total;
                                    return (
                                        <span
                                            key={i}
                                            className={`w-[3px] rounded-full ${full ? 'bg-primary' : ratio > 0 ? 'bg-primary/45' : 'bg-white/[0.1]'}`}
                                            style={{ height: `${4 + Math.round(ratio * 10)}px` }}
                                        />
                                    );
                                })}
                            </span>
                        </div>
                        {/* Pixel-numeral round-up; time appears once there is any */}
                        <div className="flex items-baseline flex-wrap gap-x-4 gap-y-1.5 mt-2.5">
                            <span className="flex items-baseline gap-1.5">
                                <span className="pixel text-[18px] leading-none text-white">{weekBlocks}</span>
                                <span className="text-[12px] font-normal text-white/50">blocks</span>
                            </span>
                            <span className="flex items-baseline gap-1.5">
                                <span className="pixel text-[18px] leading-none text-white">{weekPages}</span>
                                <span className="text-[12px] font-normal text-white/50">pages</span>
                            </span>
                            {weekSecs >= 60 && (
                                <span className="pixel text-[18px] leading-none text-white">{fmtMinutes(Math.floor(weekSecs / 60))}</span>
                            )}
                            <span className="flex items-baseline gap-1.5 ml-auto">
                                <span className="pixel text-[18px] leading-none text-white">{weekFull}/7</span>
                                <span className="text-[12px] font-normal text-white/50">days</span>
                            </span>
                        </div>
                    </div>
                )}

                {/* ── Consistency ── */}
                {pastDays.length > 0 && (
                    <section className="mb-10">
                        <div className="flex items-center justify-between gap-3 mb-4 px-1">
                            <h3 className="mono-label text-white/50">Consistency</h3>
                            <span className="text-[13px] font-normal text-white/50 tabular-nums">{fullDays}/{activeDays} days</span>
                        </div>
                        {pastDays.length < 7 ? (
                            <WeekStrip pastDays={pastDays} />
                        ) : (
                            <ConsistencyCalendar pastDays={pastDays} allSubjects={subjects.map(s => s.name)} habitDays={habitDays} />
                        )}
                    </section>
                )}

              </div>{/* end primary column */}

              {/* Secondary column — subject breakdown and recent activity */}
              <div className="lg:pl-10 lg:border-l lg:border-white/[0.06]">
                {/* ── Subjects ── */}
                {subjects.length > 0 && (
                    <section className="mb-10">
                        <div className="card-obsidian rounded-[26px] px-5 pt-5 pb-6 overflow-hidden">
                            <div className="relative flex items-baseline justify-between gap-3">
                                <h3 className="font-display text-[19px] font-medium text-white">Subjects</h3>
                                <span className="text-[13px] font-normal text-white/50 tabular-nums">{doneAll}/{totalAll} blocks</span>
                            </div>
                            <div className="relative flex flex-col gap-[18px] mt-5">
                                {subjects.map(s => {
                                    const c = subjectColor(s.name);
                                    return (
                                        <div key={s.name}>
                                            <div className="flex items-center gap-2.5">
                                                <span className="w-2 h-2 rounded-full flex-shrink-0" style={{ background: c.hex }} />
                                                <span className="flex-1 text-[17px] font-normal text-white truncate">{s.name}</span>
                                                <span className="text-[13px] font-normal text-white/50 tabular-nums">{s.completed}/{s.total}</span>
                                                <span className="pixel text-[14px] min-w-[42px] text-right text-white">{s.pct}%</span>
                                            </div>
                                            <div className="h-1.5 rounded-full bg-white/[0.07] overflow-hidden mt-2.5">
                                                <motion.div
                                                    className="h-full rounded-full"
                                                    style={{ background: c.hex }}
                                                    initial={{ width: 0 }}
                                                    animate={{ width: `${Math.max(s.pct, s.pct > 0 ? 2 : 0)}%` }}
                                                    transition={{ duration: 0.9, ease: [0.25, 1, 0.5, 1] }}
                                                />
                                            </div>
                                        </div>
                                    );
                                })}
                            </div>
                        </div>
                    </section>
                )}

                {/* ── Recent completions (tap to undo) ── */}
                {history.length > 0 && (
                    <section>
                        <h3 className="mono-label text-white/50 mb-3 px-1">Recent</h3>
                        <div className="card-quiet rounded-[24px] px-4 py-1">
                            {history.slice(0, 10).map(item => {
                                const id = `${item.date}-${item.slot.name}`;
                                const isLoading = busy === id;
                                const c = subjectColor(item.slot.subject);
                                // Archived completions are frozen history — a replan
                                // already accounted for their pages, so no undo.
                                const frozen = !!item.archived;
                                return (
                                    <button
                                        key={id}
                                        className={`w-full flex items-center gap-3 py-3 text-left bg-transparent border-0 border-b border-white/[0.05] last:border-0 group ${frozen ? 'cursor-default' : 'cursor-pointer'}`}
                                        onClick={frozen ? undefined : () => toggle(item.date, item.slot.name, item.slot.completed)}
                                        title={frozen ? undefined : 'Tap to undo'}
                                    >
                                        <span className="w-2 h-2 rounded-full flex-shrink-0" style={{ background: c.hex }} />
                                        <span className="flex-1 min-w-0">
                                            <span className="block mono-label" style={{ color: c.hex }}>{item.slot.subject}</span>
                                            <span className="block text-[16px] font-normal text-white/90 truncate mt-1">{summarizeTask(item.slot.task)}</span>
                                        </span>
                                        <span className="text-[12px] font-normal text-white/45 tabular-nums flex-shrink-0">
                                            {parseLocal(item.date).toLocaleString('default', { month: 'short', day: 'numeric' })}
                                        </span>
                                        {!frozen && (
                                            <span className="w-7 h-7 rounded-full bg-white/[0.07] flex-shrink-0 flex items-center justify-center">
                                                {isLoading ? (
                                                    <span className="w-3 h-3 rounded-full border border-white/30 border-t-white animate-spin" />
                                                ) : (
                                                    <span className="material-symbols-outlined text-[15px] text-white/55 group-hover:text-white transition-colors">rotate_left</span>
                                                )}
                                            </span>
                                        )}
                                    </button>
                                );
                            })}
                        </div>
                    </section>
                )}
              </div>{/* end secondary column */}
            </div>
        </main>
    );
}
