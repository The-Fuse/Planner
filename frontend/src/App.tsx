import { useEffect, useState, useMemo, useRef } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import axios from 'axios';
import { DayPlan, Slot, SubjectStats } from './interfaces';
import { TodayView } from './components/TodayView';
import { ProgressView, DayStat } from './components/ProgressView';

import { API } from './api';
import { personalPace, loadStudyTime } from './insights';
import { localToday } from './day';
import { activeBlock, loadBlockTimes } from './schedule';
import { subjectColor, NEUTRAL_WASH } from './subjectColors';
import { pushPlanToWidget } from './widget';

const CACHE_KEY = 'planner-cache-v1';

export default function App() {
    const [schedule, setSchedule] = useState<DayPlan[]>([]);
    const [stats, setStats]       = useState<Record<string, SubjectStats>>({});
    const [loading, setLoading]   = useState(true);

    // State (not a per-render const) so a PWA resumed after the 6 AM
    // rollover picks up the new day
    const [todayStr, setTodayStr] = useState(localToday);

    const fetchAll = () => Promise.all([
        axios.get(`${API}/api/plan`),
        axios.get(`${API}/api/stats`),
    ]).then(([p, s]) => {
        const st = s.data.stats || s.data;
        setSchedule(p.data);
        setStats(st);
        try { localStorage.setItem(CACHE_KEY, JSON.stringify({ plan: p.data, stats: st })); } catch { /* quota */ }
        pushPlanToWidget(p.data);
    });

    useEffect(() => {
        // Stale-while-revalidate: paint the cached plan immediately (Render
        // free tier cold-starts take seconds), then refresh in the background
        try {
            const cached = localStorage.getItem(CACHE_KEY);
            if (cached) {
                const { plan, stats: st } = JSON.parse(cached);
                if (Array.isArray(plan) && plan.length) {
                    setSchedule(plan);
                    setStats(st || {});
                    setLoading(false);
                }
            }
        } catch { /* corrupt cache — fall through to network */ }

        fetchAll().catch(console.error).finally(() => setLoading(false));
    }, []);

    useEffect(() => {
        // On resume: roll the date over and pick up marks made on other devices
        const onVisible = () => {
            if (document.visibilityState !== 'visible') return;
            const now = localToday();
            setTodayStr(prev => (prev === now ? prev : now));
            fetchAll().catch(() => { /* offline — keep showing current data */ });
        };
        document.addEventListener('visibilitychange', onVisible);
        return () => document.removeEventListener('visibilitychange', onVisible);
    }, []);

    const { backlog, history, today, upcoming, streak, pastDays } = useMemo(() => {
        const bl: { slot: Slot; date: string }[] = [];
        const hist: { slot: Slot; date: string; archived?: boolean }[] = [];
        const upc: DayPlan[] = [];
        const ds: DayStat[] = [];
        const pd: DayPlan[] = [];
        let tp: DayPlan | null = null;

        if (schedule.length) {
            schedule.forEach(day => {
                if (day.date < todayStr) {
                    day.slots.forEach(s => {
                        // Archived incomplete slots were folded into the live
                        // plan by a replan — they are not catch-up anymore
                        if (!s.completed && s.task !== 'Revision' && !day.archived) bl.push({ slot: s, date: day.date });
                        else if (s.completed) hist.push({ slot: s, date: day.date, archived: day.archived });
                    });
                } else if (day.date === todayStr) {
                    // On the day a replan runs, today is already frozen history:
                    // show what was done, drop what moved to tomorrow
                    tp = day.archived ? { ...day, slots: day.slots.filter(s => s.completed) } : day;
                }
                else upc.push(day);

                if (day.date <= todayStr && day.slots.length) {
                    ds.push({
                        date: day.date,
                        done: day.slots.filter(s => s.completed).length,
                        total: day.slots.length,
                        // Marks without a completedOn predate the recording of
                        // completion days — grandfather them in as on-time.
                        onTime: day.slots.every(s => !s.completed || !s.completedOn || s.completedOn <= day.date),
                    });
                    pd.push(day);
                }
            });
            hist.sort((a, b) => b.date.localeCompare(a.date));
        }

        // Streak: consecutive days fully completed ON their own day, counting
        // back from today. Catch-up (finishing a past day later) doesn't count
        // — a missed day stays missed. An unfinished today doesn't break the
        // streak — the day isn't over yet.
        ds.sort((a, b) => a.date.localeCompare(b.date));
        let current = 0;
        for (let i = ds.length - 1; i >= 0; i--) {
            const full = ds[i].done === ds[i].total && ds[i].onTime !== false;
            if (ds[i].date === todayStr) {
                if (full) current++;
                continue;
            }
            if (full) current++;
            else break;
        }
        let best = 0, run = 0;
        ds.forEach(s => {
            if (s.done === s.total && s.onTime !== false) { run++; if (run > best) best = run; }
            else if (s.date !== todayStr) run = 0;
        });

        pd.sort((a, b) => a.date.localeCompare(b.date));
        // tp is assigned inside the forEach above, which TS can't see — without
        // the cast it infers `never` and nothing can read today's slots
        return { backlog: bl, history: hist, today: tp as DayPlan | null, upcoming: upc, streak: { current, best }, pastDays: pd };
    }, [schedule, todayStr]);

    const [busy, setBusy] = useState<string | null>(null);
    // Mistake-proofing: after marking complete, offer a transient Undo
    const [undoInfo, setUndoInfo] = useState<{ date: string; name: string } | null>(null);
    const undoTimer = useRef<number | undefined>(undefined);

    const toggle = async (date: string, name: string, cur: boolean) => {
        const id = `${date}-${name}`;
        if (busy === id) return;
        setBusy(id);

        // Optimistic update — the widget gets the same view immediately, so a
        // mark shows on the home screen without waiting for the next app open
        const markedOn = cur ? null : localToday();
        const optimistic = schedule.map(d => d.date !== date ? d : {
            ...d, slots: d.slots.map(s => s.name === name ? { ...s, completed: !cur, completedOn: markedOn } : s)
        });
        setSchedule(optimistic);
        pushPlanToWidget(optimistic);

        try {
            await axios.post(`${API}/api/mark`, null, { params: { date, slot_name: name, completed: !cur, completed_on: markedOn ?? undefined } });
            const sr = await axios.get(`${API}/api/stats`);
            setStats(sr.data.stats || sr.data);

            window.clearTimeout(undoTimer.current);
            if (!cur) {
                // Just marked complete — keep an undo window open
                setUndoInfo({ date, name });
                undoTimer.current = window.setTimeout(() => setUndoInfo(null), 6000);
            } else {
                setUndoInfo(null);
            }
        } catch {
            // Revert on failure
            const reverted = optimistic.map(d => d.date !== date ? d : {
                ...d, slots: d.slots.map(s => s.name === name ? { ...s, completed: cur } : s)
            });
            setSchedule(reverted);
            pushPlanToWidget(reverted);
        } finally { setBusy(null); }
    };

    const undoLast = () => {
        if (!undoInfo) return;
        const { date, name } = undoInfo;
        window.clearTimeout(undoTimer.current);
        setUndoInfo(null);
        toggle(date, name, true);
    };

    /** Take a day off — or take it back. The server re-cuts the plan from that
        day (the same pages, one day later); nothing marked is touched and the
        streak walks past the day. Resolves once the new plan is on screen;
        rejects with the server's own reason when it refuses — work already
        marked done on or after that day — and then nothing has changed. */
    const setRestDay = async (date: string, rest: boolean) => {
        try {
            if (rest) await axios.post(`${API}/api/rest-day`, null, { params: { date } });
            else await axios.delete(`${API}/api/rest-day`, { params: { date } });
        } catch (e) {
            const detail = axios.isAxiosError(e) ? e.response?.data?.detail : null;
            throw new Error(typeof detail === 'string' ? detail : 'Couldn’t reach the planner');
        }
        await fetchAll();
    };

    const [view, setView] = useState<'today' | 'progress'>('today');

    // ── The page's light follows the block the day is on ──
    // A minute heartbeat, because "which block is on" is a function of the wall
    // clock — and it also picks up a block whose time was moved in TodayView.
    const [minute, setMinute] = useState(0);
    useEffect(() => {
        const id = window.setInterval(() => setMinute(m => m + 1), 60_000);
        const onShow = () => { if (document.visibilityState === 'visible') setMinute(m => m + 1); };
        document.addEventListener('visibilitychange', onShow);
        return () => { window.clearInterval(id); document.removeEventListener('visibilitychange', onShow); };
    }, []);

    const wash = useMemo(() => {
        if (view === 'progress') return { key: 'progress', css: null };
        // Wall clock, not plannerNow() — block windows are real appointments
        const now = new Date();
        const block = today
            ? activeBlock(today.slots, today.date, now.getHours() + now.getMinutes() / 60,
                          loadBlockTimes(todayStr))
            : null;
        // Nothing left to do (or no plan): the page rests on its neutral light
        if (!block) return { key: 'rest', css: NEUTRAL_WASH };
        return { key: block.slot.subject, css: subjectColor(block.slot.subject).wash };
        // minute is the heartbeat — it is the point of the dependency
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [view, today, todayStr, minute]);

    // Scroll to the top BEFORE the state change, not in an effect after it —
    // the nav thumb's layoutId measures the old and new pill around the same
    // frame, and a scroll jump in between makes it fly in vertically.
    const switchView = (v: 'today' | 'progress') => {
        window.scrollTo(0, 0);
        setView(v);
    };

    // Learned per-subject pace from completed, well-studied blocks (localStorage
    // is kept fresh by TodayView; recomputed whenever the plan changes)
    const pace = useMemo(() => personalPace(schedule, loadStudyTime()), [schedule]);

    const subjectsList = Object.entries(stats).map(([name, s]) => ({
        name,
        pct: s.total > 0 ? Math.round((s.completed / s.total) * 100) : 0,
        completed: s.completed,
        total: s.total,
    }));

    if (loading) return (
        <div className="flex h-screen items-center justify-center bg-[#08090b]">
            <div className="w-8 h-8 rounded-full border-2 border-primary/20 border-t-primary animate-spin"></div>
        </div>
    );

    const navItems = [
        { key: 'today',    label: 'Today' },
        { key: 'progress', label: 'Progress' },
    ] as const;

    return (
        <div className="relative min-h-screen bg-[#08090b] flex flex-col">

            {/* ── Page surfaces: a coloured wash bleeding from the top over a
                   fixed dotted grid. On Today it carries the hue of the block
                   the day is on; Progress keeps its own blue.

                   Two layers, not one: `background` doesn't animate, so a
                   single element would snap from violet to coral. AnimatePresence
                   keeps the outgoing wash mounted and fades it out under the
                   incoming one — a real cross-fade. (Hence no opacity
                   transition on .page-wash itself; framer owns it.) ── */}
            <AnimatePresence initial={false}>
                <motion.div
                    key={wash.key}
                    aria-hidden
                    className={`page-wash ${wash.css ? '' : 'wash-progress'}`}
                    style={wash.css ? { background: wash.css } : undefined}
                    initial={{ opacity: 0 }}
                    animate={{ opacity: 1 }}
                    exit={{ opacity: 0 }}
                    transition={{ duration: 0.85, ease: 'easeInOut' }}
                />
            </AnimatePresence>
            <div aria-hidden className="dot-grid" />

            {/* ── Desktop top nav (hidden on mobile) ──
                layoutRoot: the thumb's layoutId lives in a fixed container, so
                measure relative to it — otherwise the scroll-to-top on view
                switch skews the measurement and the thumb flies in vertically */}
            <motion.div layoutRoot className="hidden md:flex fixed top-0 left-0 right-0 z-50 justify-center pt-5 pointer-events-none">
                <nav className="glass-bar rounded-full flex items-center gap-1 p-1.5 pointer-events-auto">
                    {navItems.map(({ key, label }) => (
                        <button
                            key={key}
                            className={`relative px-8 h-9 flex items-center justify-center rounded-full text-[14px] leading-none transition-colors duration-300 bg-transparent border-0 cursor-pointer ${
                                view === key ? 'text-[#0b0b0d] font-medium' : 'text-white/70 hover:text-white'
                            }`}
                            onClick={() => switchView(key)}
                        >
                            {view === key && (
                                <motion.span
                                    layoutId="nav-pill-desktop"
                                    className="absolute inset-0 rounded-full bg-white"
                                    style={{ boxShadow: '0 8px 24px -8px rgba(255,255,255,0.55)' }}
                                    transition={{ type: 'spring', stiffness: 400, damping: 32 }}
                                />
                            )}
                            <span className="relative z-10 leading-none">{label}</span>
                        </button>
                    ))}
                </nav>
            </motion.div>

            {/* ── Content ── */}
            {/* On md+ the floating nav overlays this band, so the view's own
                header (date left, settings right) shares the line with it */}
            <div className="relative w-full bg-transparent min-h-screen pt-0 md:pt-5 pb-28 md:pb-10">
                <div className="max-w-7xl mx-auto w-full">
                    {view === 'today' && (
                        <TodayView
                            today={today}
                            todayStr={todayStr}
                            backlog={backlog}
                            upcoming={upcoming}
                            plan={schedule}
                            toggle={toggle}
                            busy={busy}
                            streak={streak}
                            pace={pace}
                            onRestDay={setRestDay}
                        />
                    )}
                    {view === 'progress' && (
                        <ProgressView
                            subjects={subjectsList}
                            pastDays={pastDays}
                            streak={streak}
                            history={history}
                            toggle={toggle}
                            busy={busy}
                            endDate={schedule.length ? schedule[schedule.length - 1].date : null}
                        />
                    )}
                </div>
            </div>

            {/* ── Undo toast — appears briefly after marking complete ── */}
            <AnimatePresence>
                {undoInfo && (
                    <motion.div
                        initial={{ opacity: 0, y: 16 }}
                        animate={{ opacity: 1, y: 0 }}
                        exit={{ opacity: 0, y: 16 }}
                        transition={{ type: 'spring', stiffness: 400, damping: 32 }}
                        // z-[90]: the undo snack must float over every sheet (sheets 70, page picker 80)
                        className="fixed bottom-28 md:bottom-8 left-0 right-0 z-[90] flex justify-center px-4 pointer-events-none"
                    >
                        <div className="glass-bar rounded-full pl-5 pr-1.5 py-1.5 flex items-center gap-3 pointer-events-auto">
                            <span className="text-[13px] text-on-surface/85">Marked complete</span>
                            <button
                                className="rounded-full px-4 py-2 text-[13px] font-semibold text-primary bg-white/[0.07] border-0 cursor-pointer hover:bg-white/[0.12] transition-colors"
                                onClick={undoLast}
                            >
                                Undo
                            </button>
                        </div>
                    </motion.div>
                )}
            </AnimatePresence>

            {/* ── Mobile bottom nav: glass segmented control — the sliding thumb
                   is a solid white pill, dark type on top ── */}
            {/* px-6 matches the content columns' inset, so the nav sits flush
                with the card edges above it. layoutRoot: measure the thumb's
                layoutId inside this fixed container, immune to page scroll. */}
            <motion.div layoutRoot className="md:hidden fixed bottom-7 left-0 right-0 z-50 flex justify-center px-6 pointer-events-none">
                <nav className="glass-bar rounded-full grid grid-cols-2 gap-1 w-full p-1.5 pointer-events-auto">
                    {navItems.map(({ key, label }) => (
                        <button
                            key={key}
                            className={`relative flex items-center justify-center py-3 rounded-full bg-transparent border-0 cursor-pointer text-[15px] transition-colors duration-300 ${
                                view === key ? 'text-[#0b0b0d] font-medium' : 'text-white/70'
                            }`}
                            onClick={() => switchView(key)}
                        >
                            {view === key && (
                                <motion.span
                                    layoutId="nav-pill-mobile"
                                    className="absolute inset-0 rounded-full bg-white"
                                    style={{ boxShadow: '0 8px 24px -8px rgba(255,255,255,0.55)' }}
                                    transition={{ type: 'spring', stiffness: 400, damping: 34 }}
                                />
                            )}
                            <span className="relative z-10 leading-none">{label}</span>
                        </button>
                    ))}
                </nav>
            </motion.div>
        </div>
    );
}
