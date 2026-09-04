import { DayPlan, Slot } from './interfaces';
import { summarizeTask } from './components/TaskContent';

/** ── When the day's blocks actually happen ──
    One source of truth for the day map and the reminders, so the pills you see
    and the notifications you get can never drift apart.

    These are wall-clock hours, NOT planner hours: the 06:00 rollover in day.ts
    decides which *date* a moment belongs to, it does not move real
    appointments. Anything here must be compared against `new Date()`. */

/** Left and right edge of the day map: 6am → midnight. The planner day itself
    rolls over at 6am, so midnight is comfortably inside it and a 9–11pm block
    (or one pushed later) has room to sit rather than being clipped. */
export const DAY_START = 6;
export const DAY_END = 24;

/** How long before a block starts its reminder fires */
export const LEAD_MIN = 10;

export interface Window {
    /** Decimal wall-clock hours — 8.5 is 08:30 */
    start: number;
    end: number;
}

export const WINDOWS = {
    /** The newspaper, first thing — ahead of the morning reading block */
    news: { start: 7, end: 8 },
    /** Reading block one — before the office day */
    morning: { start: 8, end: 10 },
    /** Weekend-only middle block; weekdays leave the day free */
    midday: { start: 11.5, end: 13.5 },
    /** Spaced-repetition recall, parked in the afternoon lull */
    recall: { start: 15, end: 16 },
    /** Reading block two — after dinner */
    evening: { start: 21, end: 23 },
} as const satisfies Record<string, Window>;

/** The window a plan slot occupies by default. Weekday names ("Morning",
    "Evening") match by keyword; weekend blocks ("Block 1/2/3") fall back to
    position. */
export function windowForSlot(name: string, idx: number): Window {
    const n = name.toLowerCase();
    if (n.includes('morning')) return WINDOWS.morning;
    if (n.includes('evening') || n.includes('night')) return WINDOWS.evening;
    if (n.includes('afternoon') || n.includes('noon')) return WINDOWS.midday;
    const order: Window[] = [WINDOWS.morning, WINDOWS.midday, WINDOWS.evening];
    return order[Math.min(idx, order.length - 1)];
}

/** Keys for the two daily blocks that aren't plan slots. Reserved names — the
    scheduler only ever emits Morning/Evening/Block N, so they can share the
    same override map without colliding. */
export const NEWS_KEY = 'Newspaper';
export const RECALL_KEY = 'Recall';

/** Hand-moved block start times, keyed "YYYY-MM-DD_BlockName" → decimal hour.
    A block can be dragged around a single day without touching the defaults. */
export type BlockTimes = Record<string, number>;

/** Rescheduling bounds and granularity. Only the START is bounded — a block may
    end past the map's right edge (a 2-hour block moved to 11pm runs to 1am, and
    still belongs to this planner day, which rolls over at 6 AM). The map draws
    such a block clipped at midnight; capping the end instead would have
    silently shortened it, and would stop the evening block moving past 9pm. */
export const SNAP_MIN = 30;
export const EARLIEST_START = DAY_START;
export const LATEST_START = DAY_END;

export function blockKey(dateStr: string, blockName: string): string {
    return `${dateStr}_${blockName}`;
}

/** A block's default window moved to a hand-picked start, if one was set.
    The block keeps its full length. */
export function movedWindow(
    dateStr: string, blockName: string, base: Window, times: BlockTimes = {},
): Window {
    const start = times[blockKey(dateStr, blockName)];
    if (typeof start !== 'number' || !isFinite(start)) return base;
    const clamped = Math.min(Math.max(start, EARLIEST_START), LATEST_START);
    return { start: clamped, end: clamped + (base.end - base.start) };
}

/** Where a plan slot sits on a given day, hand-picked start included */
export function slotWindow(
    dateStr: string, slotName: string, idx: number, times: BlockTimes = {},
): Window {
    return movedWindow(dateStr, slotName, windowForSlot(slotName, idx), times);
}

/** Drop entries for days gone by, so a moved block never outlives its day */
export function pruneBlockTimes(times: BlockTimes, todayStr: string): BlockTimes {
    const out: BlockTimes = {};
    for (const [k, v] of Object.entries(times)) {
        if (k.slice(0, 10) >= todayStr) out[k] = v;
    }
    return out;
}

/** Today's newspaper mark and due-recall count. Neither lives in the plan —
    the paper is a habit mark and the count comes from the SM-2 engine — so the
    widget can only learn them if the app leaves them somewhere shared. */
export const DAY_EXTRAS_KEY = 'planner-day-extras-v1';

export interface DayExtras {
    date: string;
    newsDone: boolean;
    recallCount: number;
}

export function loadDayExtras(): DayExtras | null {
    try {
        const raw = JSON.parse(localStorage.getItem(DAY_EXTRAS_KEY) || 'null');
        if (!raw || typeof raw !== 'object' || typeof raw.date !== 'string') return null;
        return { date: raw.date, newsDone: !!raw.newsDone, recallCount: Number(raw.recallCount) || 0 };
    } catch { return null; }
}

/** Blocks moved off their default window, as stored on this device */
export const BLOCK_TIMES_KEY = 'planner-block-times-v1';

/** The map plus when it was last edited. The stamp is what makes the phone and
    the iPad agree: a plain merge let whichever device wrote last push its own
    stale copy back over the other's newer one. Whole-document last-write-wins
    — you move a block on one device at a time, so per-key merging would buy
    nothing and cost a lot. */
export interface BlockTimesDoc {
    v: BlockTimes;
    /** epoch ms of the last edit; 0 for documents written before stamping */
    t: number;
}

/** Accepts both shapes: the stamped envelope, and the bare map earlier builds
    stored. A bare map is stamped 0, so any stamped edit supersedes it. */
export function asBlockTimesDoc(raw: unknown, todayStr: string): BlockTimesDoc {
    if (!raw || typeof raw !== 'object') return { v: {}, t: 0 };
    const o = raw as Record<string, unknown>;
    const stamped = typeof o.t === 'number' && o.v && typeof o.v === 'object';
    const map = (stamped ? o.v : o) as BlockTimes;
    return { v: pruneBlockTimes(map, todayStr), t: stamped ? (o.t as number) : 0 };
}

export function loadBlockTimesDoc(todayStr: string): BlockTimesDoc {
    try {
        return asBlockTimesDoc(JSON.parse(localStorage.getItem(BLOCK_TIMES_KEY) || '{}'), todayStr);
    } catch { return { v: {}, t: 0 }; }
}

export function loadBlockTimes(todayStr: string): BlockTimes {
    return loadBlockTimesDoc(todayStr).v;
}

/** Where a block stands against the clock */
export type BlockState =
    /** its window holds this minute */
    | 'now'
    /** its window has passed and it isn't done */
    | 'due'
    /** still ahead */
    | 'next';

export interface ActiveBlock {
    slot: Slot;
    idx: number;
    window: Window;
    state: BlockState;
}

/** The block the day is on. Completed ones are skipped — finishing the morning
    early hands the day over to what's next rather than dwelling on what's done.

    Order matters: in-window, then **overdue**, then upcoming. Putting upcoming
    ahead of overdue meant an unfinished 8am block stopped counting at 10am and
    the whole page jumped to tonight's subject — hiding the very thing still
    owed. Null when nothing is left, which rests the page. */
export function activeBlock(
    slots: Slot[], dateStr: string, nowH: number, times: BlockTimes = {},
): ActiveBlock | null {
    const open = slots
        .map((slot, idx) => ({ slot, idx, window: slotWindow(dateStr, slot.name, idx, times) }))
        .filter(x => !x.slot.completed)
        .sort((a, b) => a.window.start - b.window.start);
    if (!open.length) return null;

    // Windows live in planner hours (6…26), so a block moved to 11:30pm runs to
    // 25.5. The wall clock restarts at 0 though, so at 00:30 a raw 0.5 fell
    // below every window and that still-running block read as "next 11:30pm".
    // Anything before the 06:00 rollover belongs to the day that's ending.
    const h = nowH < DAY_START ? nowH + 24 : nowH;

    const inWindow = open.find(x => h >= x.window.start && h < x.window.end);
    if (inWindow) return { ...inWindow, state: 'now' };
    // Earliest debt first
    const overdue = open.find(x => x.window.end <= h);
    if (overdue) return { ...overdue, state: 'due' };
    return { ...(open.find(x => x.window.start > h) ?? open[0]), state: 'next' };
}

/** Local wall-clock Date for a decimal hour on a "YYYY-MM-DD" date */
export function atHour(dateStr: string, hour: number): Date {
    const [y, m, d] = dateStr.split('-').map(Number);
    const h = Math.floor(hour);
    return new Date(y, m - 1, d, h, Math.round((hour - h) * 60), 0, 0);
}

/** "8am", "9pm", "11:30am". Wraps past midnight, so a block ending at 24.5
    reads "12:30am" rather than a nonsense 24-hour clock. */
export function hourLabel(hour: number): string {
    const raw = Math.floor(hour);
    const min = Math.round((hour - raw) * 60);
    const h24 = ((raw % 24) + 24) % 24;
    const h12 = h24 % 12 === 0 ? 12 : h24 % 12;
    return `${h12}${min ? `:${String(min).padStart(2, '0')}` : ''}${h24 >= 12 ? 'pm' : 'am'}`;
}

export interface Reminder {
    title: string;
    body: string;
    atMs: number;
}

export interface ReminderInput {
    /** Full schedule; archived and past days are ignored */
    plan: DayPlan[];
    todayStr: string;
    nowMs: number;
    /** Hand-picked block starts */
    times?: BlockTimes;
    /** Chapters due for recall today — 0 means no recall reminder */
    recallCount: number;
    /** Today's newspaper already ticked off */
    newsDone: boolean;
    /** Blocks still owed from earlier days, for the morning brief */
    backlogCount?: number;
    horizonDays?: number;
}

/** The day's opening notification, at the 06:00 rollover: what's on, and when.
    This is the app's own replacement for the ntfy morning push — delivered by
    the app, so it wears the app's icon, needs no network and no third-party
    quota. Nothing to say on a day that's empty or already finished. */
function morningBrief(
    day: DayPlan, times: BlockTimes, backlogCount: number,
): { title: string; body: string } | null {
    const open = day.slots
        .map((s, i) => ({ s, w: slotWindow(day.date, s.name, i, times) }))
        .filter(x => !x.s.completed)
        .sort((a, b) => a.w.start - b.w.start);
    if (!open.length) return null;
    const parts = open.map(x => `${x.s.subject} ${hourLabel(x.w.start)}`);
    if (backlogCount > 0) parts.push(`${backlogCount} to catch up`);
    return {
        title: `Today · ${open.length} block${open.length === 1 ? '' : 's'}`,
        body: parts.join(' · '),
    };
}

/** Notification wording is deliberately bare: the title is what and when
    ("Art & Culture · 9pm"), the body is the reading itself. No lead-time
    arithmetic, no slot jargon — the tray already says when it arrived. */
const notifTitle = (what: string, startH: number) => `${what} · ${hourLabel(startH)}`;

/** First chapter of a task, "+n" for the rest, whitespace tidied for one line */
const notifBody = (task: string) => summarizeTask(task).replace(/\s+/g, ' ').trim();

/** One reminder LEAD_MIN before each unfinished block — at its hand-picked time
    when it has one — plus today's newspaper and recall windows. Looks
    `horizonDays` ahead so the tray stays stocked even if the app isn't opened
    for a couple of days; anything already marked done is skipped, so a finished
    block never nags. Sorted by time. */
export function upcomingReminders({
    plan, todayStr, nowMs, times = {}, recallCount, newsDone,
    backlogCount = 0, horizonDays = 3,
}: ReminderInput): Reminder[] {
    const out: Reminder[] = [];
    const horizonMs = nowMs + horizonDays * 86_400_000;
    const lead = LEAD_MIN * 60_000;
    const push = (dateStr: string, startH: number, title: string, body: string) => {
        const at = atHour(dateStr, startH).getTime() - lead;
        if (at <= nowMs || at > horizonMs) return;
        out.push({ title, body, atMs: at });
    };

    for (const day of plan) {
        // Archived days are frozen history, past days can't be reminded about,
        // and a rest day is a rest day — no brief, no paper, no recall nag
        if (day.archived || day.rest || day.date < todayStr) continue;

        // The day's opening brief, at the rollover hour. No lead time — this one
        // announces the day rather than a block, so it fires on the hour.
        const brief = morningBrief(day, times, day.date === todayStr ? backlogCount : 0);
        if (brief) {
            const at = atHour(day.date, DAY_START).getTime();
            if (at > nowMs && at <= horizonMs) out.push({ ...brief, atMs: at });
        }

        day.slots.forEach((slot, i) => {
            if (slot.completed) return;
            const w = slotWindow(day.date, slot.name, i, times);
            push(day.date, w.start, notifTitle(slot.subject, w.start), notifBody(slot.task));
        });

        // The newspaper mark and the due-chapter count are both per-day state
        // this view only knows for today, so only today gets these two.
        if (day.date !== todayStr) continue;

        if (!newsDone) {
            const w = movedWindow(day.date, NEWS_KEY, WINDOWS.news, times);
            push(day.date, w.start, notifTitle('Newspaper', w.start), '45 min');
        }
        if (recallCount > 0) {
            const w = movedWindow(day.date, RECALL_KEY, WINDOWS.recall, times);
            push(
                day.date, w.start, notifTitle('Recall', w.start),
                `${recallCount} chapter${recallCount === 1 ? '' : 's'} due`,
            );
        }
    }

    return out.sort((a, b) => a.atMs - b.atMs);
}
