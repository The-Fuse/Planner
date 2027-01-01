import { z } from 'zod';
import indexes from '../indexes.json';
import syllabusData from '../syllabus.json';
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
const studyNote = z.object({ topic, date, title: z.string().min(1).max(300), text, idea: text.optional() });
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
    // Weekdays that belong to one subject, Sunday being 0. The other days then finish one book before the next.
    week: z.record(z.string().regex(/^[0-6]$/), subject).default({}),
    reread: z.record(z.string().max(400), date).default({}), // when each finished chapter was last gone over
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
    week: {},
    reread: {},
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
// then a chapter to read and a finished chapter to revise. A longer day brings in the next ones
// instead of stretching the first. On a day too short for both, the revision waits.
export type Slot = { kind: 'study' | 'revise'; minutes: number };
export type DayPlan = {
    questions: number;
    revise: number;
    test: number;
    study: number;
    later: boolean;
    slots: Slot[]; // the reading and revision, in order
};
export function planDay(
    minutes: number,
    {
        due = 0,
        revise = false,
        begun = false,
        test = false,
        read = (room) => room, // how much of the room the next chapter takes
        again = () => 30, // how long the next revision takes, or 0 when there is none
    }: {
        due?: number;
        revise?: boolean;
        begun?: boolean;
        test?: boolean;
        read?: (room: number) => number;
        again?: (left: number) => number;
    } = {},
): DayPlan {
    const slots: Slot[] = [];
    const sum = (kind: Slot['kind']) => slots.reduce((n, x) => n + (x.kind === kind ? x.minutes : 0), 0);
    if (!minutes) return { questions: 0, revise: 0, test: 0, study: 0, later: false, slots };
    const questions = Math.min(due, Math.max(1, Math.floor(minutes / 6)));
    let left = minutes - questions * 3 - (test ? 20 : 0);
    const later = revise && !begun && left < 45;
    do {
        // After the first round, revision needs room for some reading beside it.
        const fits = revise && !later && (!slots.length || left >= 75);
        const revising = fits ? again(left) : 0;
        const studying = read(Math.max(10, left - revising));
        slots.push({ kind: 'study', minutes: studying });
        if (revising) slots.push({ kind: 'revise', minutes: revising });
        left -= studying + revising;
    } while (left >= 30 && slots.length < 20);
    return { questions, revise: sum('revise'), test: test ? 20 : 0, study: sum('study'), later, slots };
}
const five = (n: number) => Math.ceil(n / 5) * 5;
// One sitting: as long as the chapter needs, up to an hour and a half.
const sitting = (t: Topic, from: number) =>
    t.starter ? 90 : Math.min(90, Math.max(30, five((t.end - from + 1) * t.hardness * 4)));
export const pageTotal = (t: Topic) => (t.starter ? 0 : t.end - t.start + 1);
// Going over a finished chapter again is quicker than first reading it: about a minute and a half a page.
export const rereadMinutes = (t: Topic) => five(pageTotal(t) * 1.5);
// Then recall, five MCQs and a Mains answer. A long chapter never takes more than half of what is left.
export const reviseMinutes = (t: Topic, left = 600) =>
    Math.min(30 + rereadMinutes(t), Math.max(30, Math.floor(left / 10) * 5));
// A chapter too long for the day's revision takes two days: its pages again, then the recall and answers.
const tooLong = (t: Topic, left: number) => 30 + rereadMinutes(t) > Math.max(75, left / 2);
// About how long is left to read of a chapter, writing included. A practice topic has no pages to go by.
export const readingLeft = (s: State, t: Topic) =>
    t.starter ? 0 : five(Math.max(0, t.end - position(s, t) + 1) * t.hardness * 4);
// Questions already answered today still count towards it, so finishing one does not lengthen the reading.
export function askedToday(s: State, day: string, ...revising: string[]) {
    return (
        s.cards.filter((c) => c.attemptedOn === day && !revising.includes(c.topic.id)).length +
        s.journal.filter(
            (e) => e.date === day && e.quick && !e.weekly && !e.bankId && !e.fromNotes && !revising.includes(e.topic.id),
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
// A page or two left at the end of a chapter joins this sitting instead of taking one of its own.
function stop(t: Topic, from: number, minutes: number) {
    const last = Math.min(t.end, from + Math.max(1, Math.floor(split(minutes)[0] / (t.hardness * 2))) - 1);
    return (t.end - last) * t.hardness * 4 <= minutes / 3 ? t.end : last;
}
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
// The saved session, or a new one. One that was opened but never read takes the pages this sitting has room for.
function sized(s: State, t: Topic, minutes: number) {
    const open = s.drafts.find((d) => d.topic.id === t.id);
    if (!open) return createDraft(s, t, minutes);
    return open.seconds.some(Boolean) ? open : refit(open, minutes);
}
export function suggest(s: State, turn = s.turn, day?: string) {
    const own = day && s.week[parseISO(day).getDay()];
    const order = s.rotation.map((_, i) => s.rotation[(turn + i) % s.rotation.length]);
    for (const subject of own ? [own, ...order] : order) {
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
    if (Object.keys(s.week).length) return s.turn;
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

// One finished book is revised at a time, a chapter in each revision: read it again, recall it,
// Prelims MCQs, then a Mains answer. When its last chapter is done, the next finished book follows.
const revised = (s: State) => (e: Entry) =>
    e.quick && !e.weekly && !e.fromNotes && s.revise.includes(e.topic.subject);
// Chapters waiting to be revised for the first time go syllabus line by line, the most asked line first,
// so one line's chapters come on days that follow each other. Chapters outside the syllabus keep their place after.
export function bySyllabus(s: State, subject: Subject, chapters = book(s, subject)): Topic[] {
    const kept = (syllabusData as unknown as Partial<Record<Subject, { topics: { id: string; chapters?: number[]; match?: string }[]; asked: [number, number, string, string, string][] }>>)[subject];
    if (!kept) return chapters;
    const list = book(s, subject);
    const count = (id: string) => kept.asked.filter((r) => r[2] === id).length;
    const order = new Map<string, number>();
    [...kept.topics]
        .sort((a, b) => count(b.id) - count(a.id))
        .forEach((line) => {
            const like = line.match ? new RegExp(line.match, 'i') : undefined;
            const mine = like ? list.filter((t) => like.test(t.chapter)) : (line.chapters ?? []).flatMap((n) => list[n - 1] ?? []);
            for (const t of mine) if (!order.has(t.id)) order.set(t.id, order.size);
        });
    const at = (t: Topic) => order.get(t.id) ?? order.size + list.findIndex((x) => x.id === t.id);
    return [...chapters].sort((a, b) => at(a) - at(b));
}
// The chapters still to revise as the day began, in order. Once every book is through, the ones due longest.
export function revisionQueue(s: State, day: string): Topic[] {
    const journal = s.journal.filter((e) => e.date < day);
    const seen = new Set(journal.filter(revised(s)).map((e) => e.topic.id));
    const kept = Object.entries(s.planned).flatMap(([iso, t]) => (iso >= day ? [t.id] : []));
    const free = (t: Topic) => !kept.includes(t.id);
    const fresh = s.revise.flatMap((x) => bySyllabus(s, x, book(s, x))).filter((t) => !seen.has(t.id) && free(t));
    const back = new Map<string, Topic>(); // a map keeps the first, which is due soonest
    for (const { entry } of reviews({ ...s, journal }))
        if (seen.has(entry.topic.id) && free(entry.topic) && !back.has(entry.topic.id))
            back.set(entry.topic.id, entry.topic);
    return [...fresh, ...Array.from(back.values())];
}
// The chapters whose revision was started today. A question answered on its own does not count.
export const begunToday = (s: State, day: string) => Object.keys(s.reread).filter((id) => s.reread[id] === day);
export type Revision = { topic: Topic; done: boolean[]; next: number };
// Its pages were read again the day before and nothing more was done, so the recall is what is left.
const readLastNight = (s: State, t: Topic, day: string) => {
    const read = s.reread[t.id];
    return (
        read === stamp(addDays(parseISO(day), -1)) &&
        !s.journal.some((e) => e.topic.id === t.id && e.quick && !e.fromNotes && e.date === read)
    );
};
export function revisions(s: State, day: string, count: number): Revision[] {
    const pin = s.planned[day];
    const ids = begunToday(s, day);
    const known = [...(pin ? [pin] : []), ...s.revise.flatMap((x) => book(s, x))];
    const steps = (topic: Topic): Revision => {
        const mine = s.journal.filter((e) => e.topic.id === topic.id && e.quick && !e.fromNotes);
        const today = mine.filter((e) => e.date === day);
        const done = [
            s.reread[topic.id] === day || readLastNight(s, topic, day),
            today.some((e) => !e.practice && !e.weekly),
            s.cards.some((c) => c.kind === 'mcq' && c.topic.id === topic.id && c.attemptedOn === day),
            today.some((e) => e.practice),
        ];
        return { topic, done, next: done.indexOf(false) };
    };
    const begun = ids
        .flatMap((id) => known.find((t) => t.id === id) ?? [])
        .map(steps)
        .sort((a, b) => Number(a.next >= 0) - Number(b.next >= 0));
    const rest = [...(pin ? [pin] : []), ...revisionQueue(s, day)].filter((t) => !ids.includes(t.id));
    return [...begun, ...rest.slice(0, Math.max(0, count - begun.length)).map(steps)];
}
export const revision = (s: State, day: string): Revision | undefined => revisions(s, day, 1)[0];

type Load = { due?: number; test?: boolean; begun?: boolean };
// Fill one day from where the books stand. Takes chapters off the revision queue as it uses them.
function layDay(s: State, iso: string, minutes: number, queue: Topic[], load: Load) {
    let after = s;
    const readings: Draft[] = [];
    const revising: Topic[] = [];
    const halves: Topic[] = []; // only their pages today; the rest is for the day after
    const plan = planDay(minutes, {
        ...load,
        revise: queue.length > 0,
        read(room) {
            const topic = after.selected ?? suggest(after, after.turn, iso);
            const open = after.drafts.find((x) => x.topic.id === topic.id);
            const need = sitting(topic, open?.from ?? createDraft(after, topic, 30).from);
            const length = room - need < 30 ? room : need;
            const reading = sized(after, topic, length);
            readings.push(reading);
            if (!validRange(reading)) return room;
            after = { ...after, ...finish(after, reading, iso, 'good', '') };
            return length;
        },
        again(left) {
            const topic = queue.shift();
            if (!topic) return 0;
            const again = readLastNight(s, topic, iso);
            const pagesOnly = !again && tooLong(topic, left);
            // Later in a long day there may be no room even for the pages.
            if (pagesOnly && revising.length && rereadMinutes(topic) > left - 30) {
                queue.unshift(topic);
                return 0;
            }
            revising.push(topic);
            if (again) return 30;
            if (pagesOnly) {
                halves.push(topic);
                return Math.min(rereadMinutes(topic), Math.max(30, Math.floor((left - 30) / 5) * 5));
            }
            return reviseMinutes(topic, left);
        },
    });
    after = { ...after, reread: { ...after.reread, ...Object.fromEntries(halves.map((t) => [t.id, iso])) } };
    return { plan, readings, revising, halves, after };
}
// Which day of a two-day revision this is: its pages again, or everything after them.
export type Part = 'pages' | 'rest';
// Today: how the day was laid out this morning, with what is already done and what comes next.
export type Agenda = {
    plan: DayPlan;
    reads: { draft: Draft; entry?: Entry; minutes: number }[];
    revs: (Revision & { minutes: number; part?: Part })[];
    after: State;
};
export function agenda(s: State, day: string, minutes: number, load: Load = {}): Agenda {
    const entries = s.journal.filter((e) => e.date === day && !e.quick);
    const morning: State = {
        ...s,
        journal: s.journal.filter((e) => e.date < day),
        turn: entries[0]?.turnBefore ?? s.turn,
        selected: entries.length ? null : s.selected,
    };
    const pin = s.planned[day];
    const queue = [...(pin ? [pin] : []), ...revisionQueue(s, day)];
    const { plan, halves } = layDay(morning, day, minutes, queue, { ...load, begun: begunToday(s, day).length > 0 });
    const lengths = (kind: Slot['kind']) => plan.slots.filter((x) => x.kind === kind).map((x) => x.minutes);
    const study = lengths('study');
    const open = study.slice(entries.length);
    // A chapter picked after the day's reading is one more.
    if (!open.length && s.selected && minutes) open.push(sitting(s.selected, position(s, s.selected)));
    const reads: Agenda['reads'] = entries.map((e, i) => ({ draft: e, entry: e, minutes: study[i] ?? 0 }));
    let after = s;
    for (const length of open) {
        const topic = after.selected ?? suggest(after, after.turn, day);
        const draft = sized(after, topic, length);
        reads.push({ draft, minutes: length });
        if (!validRange(draft)) break;
        after = { ...after, ...finish(after, draft, day, 'good', '') };
    }
    const revise = lengths('revise');
    const revs = revisions(s, day, revise.length).map((r, i) => {
        // Going on after the pages turns it back into a whole revision.
        const half = halves.some((t) => t.id === r.topic.id) && !r.done.slice(1).some(Boolean);
        const part: Part | undefined = half ? 'pages' : readLastNight(s, r.topic, day) ? 'rest' : undefined;
        return { ...r, next: half && r.done[0] ? -1 : r.next, minutes: revise[i] ?? reviseMinutes(r.topic), part };
    });
    return { plan, reads, revs, after };
}

// The day's reading and revision as it was laid out, then anything done on top of it.
type Turn = { read?: Agenda['reads'][number]; rev?: Agenda['revs'][number] };
export function inOrder({ plan, reads, revs }: Pick<Agenda, 'plan' | 'reads' | 'revs'>): Turn[] {
    const read = [...reads];
    const rev = [...revs];
    const rows = plan.slots.map((x): Turn => (x.kind === 'study' ? { read: read.shift() } : { rev: rev.shift() }));
    const extra: Turn[] = [...read.map((r) => ({ read: r })), ...rev.map((r) => ({ rev: r }))];
    return [...rows, ...extra].filter((x) => x.read || x.rev);
}

// Use the same bookmark and timer position on Today and when opening a chapter directly.
export function resumePoint(d: Draft, minutes: number) {
    // Saved step 1 was a separate recall page. Its text now opens in Write.
    const writing = validRange(d) && d.step > 0;
    const step = writing ? 2 : 0;
    return { step, left: Math.max(0, halves(minutes)[writing ? 1 : 0] - Math.floor(d.seconds[step] / 60)) };
}

// True when a text has every word searched for, whatever its accents or capitals.
export function finder(search: string) {
    const normalize = (value: string) => value.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
    const words = normalize(search).trim().split(/\s+/);
    return (text: string) => words.every((word) => normalize(text).includes(word));
}
// Inside one book its own name matches nothing, or it would match every chapter.
export function findChapters(s: State, search: string, filter?: Subject) {
    const has = finder(search);
    return (filter ? [filter] : subjects)
        .flatMap((sub) => book(s, sub))
        .filter((t) =>
            has(
                filter
                    ? t.chapter
                    : [names[t.subject], t.subject, t.chapter, t.subject === 'Geography' ? s.geoTitle : ''].join(' '),
            ),
        );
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

// Two sittings with one chapter in a day are one stretch of pages.
function joined(rows: Draft[]) {
    return rows.reduce<Draft[]>((out, d) => {
        const last = out[out.length - 1];
        if (last?.topic.id !== d.topic.id) return [...out, d];
        return [...out.slice(0, -1), { ...last, through: Math.max(last.through, d.through) }];
    }, []);
}
// One sitting of a day. A finished day has no lengths, because only what was done is known.
export type Sitting = { topic: Topic; draft?: Draft; minutes?: number; done?: boolean; part?: Part };
export type PlannedDay = {
    sittings: Sitting[]; // everything in the day, in order; one with a draft is reading, the rest revision
    iso: string;
    reading?: Draft;
    more: Draft[]; // what a longer day reads after it
    entry?: Entry;
    plan: DayPlan;
    revising?: Subject;
    revisions: Topic[];
    done: boolean;
};
// Simulate the reading cursor in memory. No forecast is written to the journal.
// Today's load can be passed in, because Today already knows which questions and test it has.
export function projectWeek(s: State, day: string, offset: number, today?: Load, length = 7) {
    const first = addDays(parseISO(day), offset * 7);
    const end = addDays(first, length - 1);
    const counts = scheduledReviews(s, day);
    const days: PlannedDay[] = [];
    let projection = s;
    let queue = revisionQueue(s, day);
    for (let d = offset < 0 ? first : parseISO(day); d <= end; d = addDays(d, 1)) {
        const iso = stamp(d);
        const load = { due: counts.get(iso) ?? 0 };
        const entry = s.journal.findLast((e) => e.date === iso && (iso < day || !e.quick));
        let row: Omit<PlannedDay, 'iso' | 'entry' | 'revising'>;
        if (iso < day) {
            const read = s.journal.findLast((e) => e.date === iso && !e.quick) ?? entry;
            const that = s.journal.filter((e) => e.date === iso);
            const again = new Map(that.filter((e) => e.quick).map((e) => [e.topic.id, e.topic]));
            const sittings: Sitting[] = [
                ...that.filter((e) => !e.quick).map((e) => ({ topic: e.topic, draft: e, done: true })),
                ...Array.from(again.values()).map((topic) => ({ topic, done: true })),
            ];
            row = { reading: read, more: [], plan: planDay(0), revisions: [], done: true, sittings };
        } else if (iso === day) {
            const a = agenda(s, day, budget(s, d), today ?? load);
            const [reading, ...more] = joined(a.reads.map((r) => r.draft));
            const revisions = a.revs.map((r) => r.topic);
            const done = !!entry && a.reads.every((r) => r.entry) && a.revs.every((r) => r.next < 0);
            const sittings = inOrder(a).map(
                ({ read, rev }): Sitting =>
                    read
                        ? { topic: read.draft.topic, draft: read.draft, minutes: read.minutes, done: !!read.entry }
                        : { topic: rev!.topic, minutes: rev!.minutes, done: rev!.next < 0, part: rev!.part },
            );
            row = { reading, more, plan: a.plan, revisions, done, sittings };
            const halves = a.revs.filter((r) => r.part === 'pages').map((r) => r.topic);
            const reread = { ...a.after.reread, ...Object.fromEntries(halves.map((t) => [t.id, iso])) };
            projection = { ...a.after, reread };
            queue = [...halves, ...queue.filter((t) => !revisions.some((r) => r.id === t.id))];
        } else {
            const pin = s.planned[iso];
            if (!queue.length) queue = s.revise.flatMap((x) => book(s, x));
            const list = [...(pin ? [pin] : []), ...queue];
            const laid = layDay(projection, iso, budget(s, d), list, load);
            queue = [...laid.halves, ...list.filter((t) => t !== pin)];
            const [reading, ...more] = joined(laid.readings);
            const reads = [...laid.readings];
            const revs = [...laid.revising];
            const sittings = laid.plan.slots.flatMap(({ kind, minutes }): Sitting[] => {
                const draft = kind === 'study' ? reads.shift() : undefined;
                const topic = draft?.topic ?? (kind === 'revise' ? revs.shift() : undefined);
                if (!topic) return [];
                const part = draft
                    ? undefined
                    : laid.halves.includes(topic)
                    ? 'pages'
                    : readLastNight(projection, topic, iso)
                    ? 'rest'
                    : undefined;
                return [{ topic, draft, minutes, part }];
            });
            projection = laid.after;
            row = { reading, more, plan: laid.plan, revisions: laid.revising, done: false, sittings };
        }
        if (d >= first)
            days.push({
                iso,
                ...row,
                entry: iso < day ? row.reading as Entry | undefined : entry,
                revising: row.revisions[0]?.subject,
            });
    }
    return days;
}

// Every day from today to the last planned chapter, and never less than `least` days.
export function wholePlan(s: State, day: string, today: Load | undefined, least: number) {
    const coming = projectWeek(s, day, 0, today, horizon);
    const last = Object.values(bookDates(s, day, today, coming).days).reduce((x, [, to]) => (to > x ? to : x), day);
    return coming.slice(0, Math.max(least, coming.findIndex((d) => d.iso === last) + 1));
}

// The day each book's last chapter falls on: its first reading, or its first revision once it is finished.
// Books that are not being studied have none.
export const finishDates = (s: State, day: string, today?: Load) => bookDates(s, day, today).ends;
// And the first and last day of every chapter still to read, or to revise once its book is finished.
const horizon = 730; // days, enough to finish every book
export function bookDates(s: State, day: string, today?: Load, coming = projectWeek(s, day, 0, today, horizon)) {
    const seen = new Set(s.journal.filter((e) => e.date < day && revised(s)(e)).map((e) => e.topic.id));
    const left = new Map<Subject, Set<string>>();
    for (const x of subjects) {
        const again = s.revise.includes(x);
        const open = book(s, x).filter((t) => (again ? !seen.has(t.id) : position(s, t) <= t.end));
        if (open.length) left.set(x, new Set(open.map((t) => t.id)));
    }
    const ends: Partial<Record<Subject, string>> = {};
    const days: Record<string, [string, string]> = {};
    for (const { iso, sittings } of coming)
        for (const { topic: t, draft, part } of sittings) {
            const open = left.get(t.subject);
            if (!open?.has(t.id) || !!draft === s.revise.includes(t.subject)) continue;
            days[t.id] = [days[t.id]?.[0] ?? iso, iso];
            if (part === 'pages') continue;
            if (draft && !t.starter && draft.through < t.end) continue;
            open.delete(t.id);
            if (!open.size) ends[t.subject] = iso;
        }
    return { ends, days };
}
