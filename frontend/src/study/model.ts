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
export const names = {
    ...Object.fromEntries(subjects.map((s) => [s, s])),
    History: 'Modern History',
    Economy: 'Economics',
    Polity: 'Indian Polity',
} as Record<Subject, string>;
const subject = z.enum(subjects);
export type Subject = z.infer<typeof subject>;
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
const minutes = z.number().int().min(0).max(180);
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
};
export const stamp = (d: Date) => format(d, 'yyyy-MM-dd');
export const label = (t: Topic) => t.chapter.replace(/^\d+[.:]\s*/, '');
export const ordinal = (t: Topic) => t.chapter.match(/^(\d+)[.:]/)?.[1];
export const pages = (t: Topic) => (t.starter ? 'Practice topic' : 'pp. ' + t.start + '–' + t.end);
export const budget = (s: State, d: Date) =>
    s.days[stamp(d)] ?? ([0, 6].includes(d.getDay()) ? s.weekend : s.weekday);
export const split = (m: number) =>
    m <= 30
        ? [Math.floor((m * 2) / 3), m - Math.floor((m * 2) / 3)]
        : [Math.floor(m / 2), Math.floor((m * 2) / 9), m - Math.floor(m / 2) - Math.floor((m * 2) / 9)];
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
export function createDraft(s: State, t: Topic, minutes: number): Draft {
    const p = position(s, t);
    const from = p > t.end ? t.start : p;
    // A starting estimate only. The student records the actual stopping page.
    const through = Math.min(t.end, from + Math.max(1, Math.floor(split(minutes)[0] / (t.hardness * 2))) - 1);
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
export function reviews(s: State) {
    const map = new Map<string, { entry: Entry; state: ReturnType<typeof seedState> }>();
    for (const entry of s.journal) {
        if (entry.bankId) continue;
        const id = cardId(entry);
        const prev = map.get(id)?.state;
        const state = applyRating(prev ?? seedState(entry.date), entry.rating, entry.date);
        map.set(id, { entry, state });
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

// Use the same bookmark and timer position on Today and when opening a chapter directly.
export function resumePoint(d: Draft, minutes: number) {
    const parts = split(minutes);
    let step = validRange(d) ? Math.min(d.step, parts.length - 1) : 0;
    if (step === 2 && !d.recall.trim()) step = 1;
    return { step, left: Math.max(0, parts[step] - Math.floor(d.seconds[step] / 60)) };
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

export function shortcuts(s: State) {
    const drafts = s.drafts
        .slice()
        .reverse()
        .map((d) => d.topic);
    const suggested = Array.from(new Set(s.rotation)).map((subject) =>
        suggest({ ...s, rotation: [subject], turn: 0 }),
    );
    return Array.from(new Map([...drafts, ...suggested].map((t) => [t.id, t])).values());
}

// Simulate the reading cursor in memory. No forecast is written to the journal.
export function projectWeek(s: State, day: string, offset: number) {
    const first = addDays(parseISO(day), offset * 7);
    const end = addDays(first, 6);
    let projection = s;
    const days: { iso: string; reading?: Draft; entry?: Entry }[] = [];
    for (let d = offset < 0 ? first : parseISO(day); d <= end; d = addDays(d, 1)) {
        const iso = stamp(d);
        const minutes = budget(s, d);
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
        if (d >= first) days.push({ iso, reading, entry });
    }
    return days;
}
