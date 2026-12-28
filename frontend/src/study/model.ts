import { z } from 'zod';
import indexes from '../indexes.json';
import { applyRating, seedState } from '../revision';
import { addDays, format, parseISO, isValid } from 'date-fns';

export const subjects = [
    'Western Philosophy',
    'Geography',
    'Indian Philosophy',
    'Polity',
    'History',
    'Economy',
    'Ethics',
    'Art & Culture',
] as const;
export const quick = ['Polity', 'History', 'Economy'] as const;
// The optional is studied, not revised: the revision slot is for General Studies books.
export const revisable = ['Polity', 'Economy', 'History', 'Geography', 'Ethics', 'Art & Culture'] as const;
// Each book has its own colour across the app.
export const tone = (s: Subject) => 'tone-' + s.toLowerCase().replace(/[^a-z]+/g, '-');
export const names = {
    ...Object.fromEntries(subjects.map((s) => [s, s])),
    History: 'Modern History',
    Economy: 'Economics',
    Polity: 'Indian Polity',
} as Record<Subject, string>;
const subject = z.enum(subjects);
export type Subject = z.infer<typeof subject>;
// Where each subject counts in the Mains exam.
export const examPapers: [string, Subject[]][] = [
    ['Optional', ['Western Philosophy', 'Indian Philosophy']],
    ['GS 1', ['History', 'Art & Culture', 'Geography']],
    ['GS 2', ['Polity']],
    ['GS 3', ['Economy']],
    ['GS 4', ['Ethics']],
];
const num = z.number().int().nonnegative().max(100000);
const date = z
    .string()
    .regex(/^\d{4}-\d\d-\d\d$/)
    .refine((d) => isValid(parseISO(d)));
const text = z.string().max(25000);
const chapter = z.object({
    chapter: z.string().trim().min(1).max(250),
    start: num,
    end: num,
    hardness: z.number().min(1).max(5),
});
const topic = chapter.extend({ subject, id: z.string().min(1), starter: z.boolean() });
export type Topic = z.infer<typeof topic>;
const rating = z.enum(['again', 'hard', 'good', 'easy']);
export type Rating = z.infer<typeof rating>;
const minutes = z.number().int().min(0).max(600);
const draft = z.object({
    topic,
    from: num,
    through: num,
    step: z.number().int().min(0).max(2),
    cue: z.string().max(500).optional(),
    aiFocus: z.string().max(180).optional(),
    recallProbe: text.optional(),
    writingProbe: text.optional(),
    note: text,
    recall: text,
    answer: text,
    correction: text,
    seconds: z.tuple([num, num, num]),
});
export type Draft = z.infer<typeof draft>;
const entry = draft.extend({
    date,
    rating,
    quick: z.boolean(),
    question: text,
    turnBefore: num.optional(),
    practice: z.boolean().optional(),
    weekly: z.boolean().optional(),
    bankId: z.string().min(1).max(100).optional(),
    fromNotes: z.boolean().optional(), // recalled on the Notes page, not in a revision
});
export type Entry = z.infer<typeof entry>;
const reviewDraft = z.object({
    key: z.string().max(380),
    topic,
    from: num,
    practice: z.boolean(),
    question: text,
    recall: text,
    correction: text,
    custom: z.string().max(1000),
    started: z.number().int().nonnegative(),
    reveal: z.boolean(),
});
export type ReviewDraft = z.infer<typeof reviewDraft>;
export const choice = z.object({
    question: z.string().trim().min(1).max(1500),
    options: z
        .array(z.string().trim().min(1).max(500))
        .length(4)
        .refine((xs) => new Set(xs.map((x) => x.toLowerCase())).size === 4),
    correct: z.number().int().min(0).max(3),
    why: z.string().trim().min(1).max(2000),
});
const practiceCard = choice
    .extend({
        id: z.string().min(1).max(100),
        topic,
        kind: z.enum(['mcq', 'paper']),
        focus: z.string().max(300),
        options: z.array(z.string().min(1).max(500)).max(4),
        why: z.string().max(2000),
        source: z.string().max(100),
        response: text,
        previous: text.optional(),
        original: z.string().max(1500).optional(),
        chosen: z.number().int().min(-1).max(3),
        misses: num,
        streak: num,
        due: date.optional(),
        attemptedOn: date.optional(),
        missedOn: date.optional(),
    })
    .refine((c) => (c.kind === 'mcq' ? c.options.length === 4 : c.options.length === 0));
export type PracticeCard = z.infer<typeof practiceCard>;
const studyNote = z.object({ topic, date, title: z.string().min(1).max(300), text });
const passage = z.object({
    id: z.string().min(1).max(100),
    topic,
    title: z.string().trim().min(1).max(160),
    text: z.string().trim().min(1).max(6000),
});
export type Passage = z.infer<typeof passage>;
const assessment = z.object({
    started: date,
    items: z
        .array(
            z.object({
                topic,
                from: num,
                question: text.min(1),
                check: text,
                answer: text,
                correction: text,
                revealed: z.boolean(),
                rating: rating.optional(),
                bankId: z.string().min(1).max(100).optional(),
            }),
        )
        .min(1)
        .max(3),
});
export type Assessment = z.infer<typeof assessment>;
export type TestItem = Assessment['items'][number];
export const schema = z.object({
    version: z.literal(1),
    name: z.string().trim().min(1).max(40),
    weekday: minutes,
    weekend: minutes,
    days: z.record(date, minutes),
    geo: z.array(chapter).max(500),
    geoTitle: z.string().max(120),
    selected: topic.nullable(),
    drafts: z.array(draft),
    journal: z.array(entry),
    reviewDrafts: z.array(reviewDraft).default([]),
    cards: z.array(practiceCard).default([]),
    notes: z.array(studyNote).default([]),
    passages: z.array(passage).default([]),
    assessments: z.array(assessment).max(12).default([]),
    rotation: z.array(subject).min(1).max(12),
    turn: num,
    revise: z.array(subject).max(8).default(['Polity', 'Economy']),
    planned: z.record(date, topic).default({}), // a chapter kept for revision on one day
});
export type State = z.infer<typeof schema>;
export type Update = (patch: Partial<State>) => void;
export const key = 'planner-study-v1';
export const initial: State = {
    version: 1,
    name: 'Rohit',
    weekday: 90,
    weekend: 90,
    days: {},
    geo: [],
    geoTitle: 'Geography',
    selected: null,
    drafts: [],
    journal: [],
    reviewDrafts: [],
    cards: [],
    notes: [],
    passages: [],
    assessments: [],
    rotation: ['Western Philosophy', 'Geography', 'Indian Philosophy', 'Geography'],
    turn: 0,
    revise: ['Polity', 'Economy'],
    planned: {},
};
export const stamp = (d: Date) => format(d, 'yyyy-MM-dd');
export const label = (t: Topic) => t.chapter.replace(/^\d+[.:]\s*/, '');
export const ordinal = (t: Topic) => t.chapter.match(/^(\d+)[.:]/)?.[1];
// A chapter's name where space is short: "Greek System (Sophists, …)" is "Greek System".
export const brief = (t: Topic) => label(t).replace(/(\S)\s*\([^)]*\)$/, '$1');
export const pages = (t: Topic) => (t.starter ? 'Practice topic' : 'pages ' + t.start + '–' + t.end);
export const budget = (s: State, d: Date) =>
    s.days[stamp(d)] ?? ([0, 6].includes(d.getDay()) ? s.weekend : s.weekday);
// The lengths a day can have: short ones, then every half hour up to ten hours.
export const dayTimes = [15, ...Array.from({ length: 20 }, (_, i) => (i + 1) * 30)];
// The same minutes at three sizes: on its own, in a line of text, and inside a small mark.
export const clock = (m: number) =>
    m < 60 ? m + ' min' : Math.floor(m / 60) + 'h' + (m % 60 ? ' ' + (m % 60) + 'm' : '');
export const hours = (m: number) => (m % 60 ? clock(m) : m === 60 ? '1 hour' : m / 60 + ' hours');
export const shortTime = (m: number) => (!m ? 'Off' : m < 60 ? m + 'm' : Math.round(m / 6) / 10 + 'h');

// One length covers the whole day. Questions that are back go first and take at most half of it,
// then the revision of a finished book, and new reading gets the rest. On a day too short for both,
// the revision waits: a little reading keeps the book moving.
export type DayPlan = { questions: number; revise: number; test: number; study: number; later: boolean };
export function planDay(
    minutes: number,
    { due = 0, revise = false, begun = false, test = false } = {},
): DayPlan {
    if (!minutes) return { questions: 0, revise: 0, test: 0, study: 0, later: false };
    const questions = Math.min(due, Math.max(1, Math.floor(minutes / 6)));
    const left = minutes - questions * 3 - (test ? 20 : 0);
    const fits = revise && (begun || left >= 45);
    return {
        questions,
        revise: fits ? 30 : 0,
        test: test ? 20 : 0,
        study: Math.max(10, left - (fits ? 30 : 0)),
        later: revise && !fits,
    };
}
// Questions already answered today still count towards it, so finishing one does not lengthen the reading.
export function askedToday(s: State, day: string, revising?: string) {
    return (
        s.cards.filter((c) => c.attemptedOn === day && c.topic.id !== revising).length +
        s.journal.filter(
            (e) => e.date === day && e.quick && !e.weekly && !e.bankId && !e.fromNotes && e.topic.id !== revising,
        ).length
    );
}
export const split = (m: number) =>
    m <= 30
        ? [Math.floor((m * 2) / 3), m - Math.floor((m * 2) / 3)]
        : [Math.floor(m / 2), Math.floor((m * 2) / 9), m - Math.floor(m / 2) - Math.floor((m * 2) / 9)];
// A session reads, then writes. The closed-book share of a longer day goes to reading.
export const halves = (m: number): [number, number] => {
    const parts = split(m);
    return parts.length === 3 ? [parts[0] + parts[1], parts[2]] : [parts[0], parts[1]];
};
export const starter = [
    'Plate Tectonics',
    'The Indian Monsoon',
    'River Systems',
    'Tropical Cyclones',
    'Soils of India',
    'Industrial Location',
];
export function book(s: State, subject: Subject): Topic[] {
    const suggested = subject === 'Geography' && !s.geo.length;
    const rows =
        subject === 'Geography'
            ? suggested
                ? starter.map((chapter) => ({ chapter, start: 0, end: 0, hardness: 3 }))
                : s.geo
            : indexes[subject];
    return rows.map((r) => ({
        ...r,
        subject,
        starter: suggested,
        id: [subject, r.start, r.chapter].join('/'),
    }));
}
export function parseIndex(input: string) {
    if (input.trim().split('\n').length > 500) throw new Error('Please enter at most 500 chapters.');
    let last = 0;
    return input
        .trim()
        .split('\n')
        .map((line, i) => {
            const [title, range = '', difficulty = '3', extra] = line.split('|').map((v) => v.trim());
            const match = range.match(/^(\d+)\s*[-–—]\s*(\d+)$/);
            const row = chapter.safeParse({
                chapter: title,
                start: Number(match?.[1]),
                end: Number(match?.[2]),
                hardness: Number(difficulty),
            });
            if (
                !row.success ||
                extra !== undefined ||
                row.data.start <= last ||
                row.data.end < row.data.start
            )
                throw new Error(
                    'Check line ' + (i + 1) + '. Use increasing page ranges and difficulty from 1 to 5.',
                );
            last = row.data.end;
            return row.data;
        });
}
export function position(s: State, t: Topic) {
    const done = s.journal.filter((e) => !e.quick && e.topic.id === t.id);
    return done.reduce((p, e) => Math.max(p, e.through + 1), t.start);
}
export function validRange(d: Draft) {
    return (
        d.from >= d.topic.start &&
        d.through <= d.topic.end &&
        d.through >= d.from &&
        Number.isInteger(d.from) &&
        Number.isInteger(d.through)
    );
}
// The pages of one sitting, and which part of the chapter they are, in percent.
export function span(d: Draft) {
    if (d.topic.starter || !validRange(d)) return;
    const part = 100 / (d.topic.end - d.topic.start + 1);
    return {
        text: d.from === d.through ? String(d.from) : d.from + '–' + d.through,
        left: (d.from - d.topic.start) * part,
        width: (d.through - d.from + 1) * part,
    };
}
// Nothing once the reading is done and only the writing is left.
export function pageCount(d: Draft) {
    const n = d.through - d.from + 1;
    return !d.step && !d.topic.starter && validRange(d) && n + (n === 1 ? ' page' : ' pages');
}
// More or less time moves today's stopping page, never the place already reached.
export function refit(d: Draft, minutes: number): Draft {
    return d.step || !validRange(d) ? d : { ...d, through: Math.max(d.from, stop(d.topic, d.from, minutes)) };
}
const stop = (t: Topic, from: number, minutes: number) =>
    Math.min(t.end, from + Math.max(1, Math.floor(split(minutes)[0] / (t.hardness * 2))) - 1);
export function createDraft(s: State, t: Topic, minutes: number): Draft {
    const p = position(s, t);
    const from = p > t.end ? t.start : p;
    // A starting estimate only. The student records the actual stopping page.
    const through = stop(t, from, minutes);
    return {
        topic: t,
        from,
        through,
        step: 0,
        note: '',
        recall: '',
        answer: '',
        correction: '',
        seconds: [0, 0, 0],
    };
}
export function suggest(s: State, turn = s.turn) {
    for (let i = 0; i < s.rotation.length; i++) {
        const subject = s.rotation[(turn + i) % s.rotation.length];
        const pending = s.drafts.find((d) => d.topic.subject === subject);
        if (pending) return pending.topic;
        const rows = book(s, subject);
        const recent = s.journal.findLast((e) => !e.quick && e.topic.subject === subject);
        const cursor = rows.findIndex((t) => t.id === recent?.topic.id);
        const ordered = cursor > 0 ? [...rows.slice(cursor), ...rows.slice(0, cursor)] : rows;
        const next = ordered.find((t) => position(s, t) <= t.end);
        if (next) return next;
    }
    return book(s, s.rotation[turn % s.rotation.length])[0];
}
export function nextTurn(s: State, subject: Subject) {
    const index = s.rotation.indexOf(subject, s.turn);
    const k = index < 0 ? s.rotation.indexOf(subject) : index;
    return k < 0 ? s.turn : (k + 1) % s.rotation.length;
}
export const cardId = (entry: Pick<Draft, 'topic' | 'from'>) => entry.topic.id + '#' + entry.from;
export function finish(
    s: State,
    d: Draft,
    day: string,
    score: Rating,
    question: string,
    isQuick = false,
    practice = false,
): Partial<State> {
    const entry = { ...d, turnBefore: s.turn, date: day, rating: score, question, quick: isQuick, practice };
    const patch = { journal: [...s.journal, entry] };
    if (isQuick) return patch;
    return {
        ...patch,
        selected: null,
        drafts: s.drafts.filter((x) => x.topic.id !== d.topic.id),
        turn: nextTurn(s, d.topic.subject),
    };
}
// Asked when a whole chapter is recalled, however many sittings it was read in.
export const chapterAsk = 'What do you remember from this chapter?';
export function reviews(s: State) {
    const map = new Map<string, { entry: Entry; state: ReturnType<typeof seedState> }>();
    for (const entry of s.journal) {
        if (entry.bankId) continue;
        const id = cardId(entry);
        const prev = map.get(id)?.state;
        const state = applyRating(prev ?? seedState(entry.date), entry.rating, entry.date);
        map.set(id, { entry, state });
        if (!entry.quick || entry.practice || entry.question !== chapterAsk) continue;
        for (const [other, x] of map)
            if (other !== id && x.entry.topic.id === entry.topic.id)
                map.set(other, { ...x, state: applyRating(x.state, entry.rating, entry.date) });
    }
    return Array.from(map.values()).sort((a, b) => a.state.due.localeCompare(b.state.due));
}
export function scheduledReviews(s: State, today: string) {
    const byDay = new Map<string, number>();
    function count(due: string) {
        const date = due < today ? today : due;
        byDay.set(date, (byDay.get(date) ?? 0) + 1);
    }
    for (const review of reviews(s)) count(review.state.due);
    for (const card of s.cards) {
        if (card.due) count(card.due);
        else if (card.chosen === -1) count(today);
    }
    return byDay;
}

export function pickQuick(s: State, sub: Subject, day: string) {
    const seen = reviews(s).filter((r) => r.entry.topic.subject === sub);
    const fresh = book(s, sub).find((t) => !seen.some((r) => r.entry.topic.id === t.id));
    return seen[0]?.state.due <= day ? seen[0].entry.topic : (fresh ?? seen[0].entry.topic);
}

// How many of a book's contour lines are inked: chapters studied, or, for a finished book
// in daily revision, chapters revised at least once.
export function charted(s: State, subject: Subject) {
    const rows = book(s, subject);
    if (!s.revise.includes(subject)) return rows.filter((t) => position(s, t) > t.end).length;
    const revised = new Set(s.journal.filter((e) => e.quick).map((e) => e.topic.id));
    return rows.filter((t) => revised.has(t.id)).length;
}

// Days in a row with any saved work. Rest days neither add to it nor break it.
export function streak(s: State, day: string) {
    const worked = new Set(s.journal.map((e) => e.date));
    let d = parseISO(day);
    if (!worked.has(day)) d = addDays(d, -1);
    let n = 0;
    for (let i = 0; i < 3650; i++, d = addDays(d, -1)) {
        const iso = stamp(d);
        if (worked.has(iso)) n++;
        else if (s.days[iso] !== 0) break;
    }
    return n;
}

// One finished book is revised each day: recall, Prelims MCQs, then a Mains answer.
// The chapter stays put for the day once any step is done, and subjects take turns by day.
const revised = (s: State) => (e: Entry) =>
    e.quick && !e.weekly && !e.fromNotes && s.revise.includes(e.topic.subject);
// Finished books take turns, one for each day with revision.
function revisionTurns(s: State, day: string) {
    const subjects = s.revise.filter((x) => book(s, x).length);
    const before = s.journal.filter((e) => e.date < day && revised(s)(e));
    return { subjects, earlier: new Set(before.map((e) => e.date)).size };
}
export function revision(s: State, day: string, prefer?: Subject) {
    const pin = s.planned[day];
    const mine = (e: Entry) => revised(s)(e) || (e.quick && !e.weekly && !e.fromNotes && e.topic.id === pin?.id);
    const begun = s.journal.findLast((e) => e.date === day && mine(e))?.topic;
    const { subjects, earlier } = revisionTurns(s, day);
    if (!subjects.length && !pin) return;
    const topic =
        prefer && subjects.includes(prefer) && prefer !== begun?.subject
            ? pickQuick(s, prefer, day)
            : (begun ?? pin ?? pickQuick(s, subjects[earlier % subjects.length], day));
    const today = s.journal.filter((e) => e.date === day && e.topic.id === topic.id && e.quick && !e.fromNotes);
    const done = [
        today.some((e) => !e.practice && !e.weekly),
        s.cards.some((c) => c.kind === 'mcq' && c.topic.id === topic.id && c.attemptedOn === day),
        today.some((e) => e.practice),
    ];
    return { topic, done, next: done.indexOf(false), subjects };
}

// Use the same bookmark and timer position on Today and when opening a chapter directly.
export function resumePoint(d: Draft, minutes: number) {
    // Saved step 1 was a separate recall page. Its text now opens in Write.
    const writing = validRange(d) && d.step > 0;
    const step = writing ? 2 : 0;
    return { step, left: Math.max(0, halves(minutes)[writing ? 1 : 0] - Math.floor(d.seconds[step] / 60)) };
}

export function findChapters(s: State, search: string, filter?: Subject) {
    const normalize = (value: string) => value.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
    const words = normalize(search).trim().split(/\s+/);
    return (filter ? [filter] : subjects)
        .flatMap((sub) => book(s, sub))
        .filter((t) => {
            const text = normalize(
                [names[t.subject], t.subject, t.chapter, t.subject === 'Geography' ? s.geoTitle : ''].join(
                    ' ',
                ),
            );
            return words.every((word) => text.includes(word));
        });
}

// Earlier days with saved work, oldest first, and the finished book revised on each.
export function studied(s: State, day: string, back = 14) {
    return projectWeek(s, day, -back / 7, undefined, back)
        .filter((d) => d.entry)
        .map((d) => ({
            ...d,
            revising: s.journal.findLast((e) => e.date === d.iso && revised(s)(e) && e.topic.id !== d.entry!.topic.id)
                ?.topic.subject,
        }));
}

// Simulate the reading cursor in memory. No forecast is written to the journal.
// Today can be passed in, because Today already knows what is done and which book was picked.
export function projectWeek(
    s: State,
    day: string,
    offset: number,
    today?: { plan: DayPlan; revising?: Subject },
    length = 7,
) {
    const first = addDays(parseISO(day), offset * 7);
    const end = addDays(first, length - 1);
    let projection = s;
    const counts = scheduledReviews(s, day);
    const { subjects: turns, earlier } = revisionTurns(s, day);
    let turn = earlier;
    const days: { iso: string; reading?: Draft; entry?: Entry; plan: DayPlan; revising?: Subject }[] = [];
    for (let d = offset < 0 ? first : parseISO(day); d <= end; d = addDays(d, 1)) {
        const iso = stamp(d);
        const own = iso === day ? today : undefined;
        const pin = iso >= day ? s.planned[iso] : undefined;
        const plan =
            own?.plan ?? planDay(budget(s, d), { due: counts.get(iso) ?? 0, revise: turns.length > 0 || !!pin });
        const revising = own?.revising ?? pin?.subject ?? turns[turn % turns.length];
        // A day too short for revision leaves the turn to the next one.
        if (iso >= day && plan.revise && (!pin || turns.includes(pin.subject))) turn++;
        const minutes = plan.study;
        const complete = s.journal.findLast((e) => e.date === iso && !e.quick);
        const entry = complete ?? (iso < day ? s.journal.findLast((e) => e.date === iso) : undefined);
        let reading: Draft | undefined = entry;
        if (iso >= day && !complete && minutes) {
            const topic = projection.selected ?? suggest(projection);
            reading =
                projection.drafts.find((x) => x.topic.id === topic.id) ??
                createDraft(projection, topic, minutes);
            if (validRange(reading)) {
                projection = { ...projection, ...finish(projection, reading, iso, 'good', '') };
            }
        }
        if (d >= first) days.push({ iso, reading, entry, plan, revising });
    }
    return days;
}
