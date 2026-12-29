// What a subject holds for revision: how fresh each chapter is, its notes, and the questions still missed.
import { differenceInCalendarDays, parseISO } from 'date-fns';
import {
    PracticeCard,
    State,
    Subject,
    Topic,
    book,
    chapterAsk,
    createDraft,
    finder,
    finish,
    position,
    reviews,
} from './model';

export type Grip = 'fresh' | 'fading' | 'new';
export type Held = { topic: Topic; grip: Grip; due?: string; missed?: boolean };
// Fading means a review date has arrived. A chapter only partly read stays new until then.
export function held(s: State, subject: Subject, day: string): Held[] {
    const next = new Map<string, { due: string; missed: boolean }>();
    for (const { entry, state } of reviews(s))
        if (!next.has(entry.topic.id))
            next.set(entry.topic.id, { due: state.due, missed: state.lastRating === 'again' });
    const revised = new Set(s.journal.filter((e) => e.quick).map((e) => e.topic.id));
    return book(s, subject).map((topic) => {
        const seen = next.get(topic.id);
        const done = revised.has(topic.id) || position(s, topic) > topic.end;
        return { topic, ...seen, grip: seen && seen.due <= day ? 'fading' : done ? 'fresh' : 'new' };
    });
}

// A line the student kept, a saved question with its answer, or a longer saved text.
export type Note = { id: string; title?: string; text: string; more?: string; question?: boolean; idea?: string };
export const picked = 'Picked'; // a note cut from an explanation. Its title is not shown, nor a chapter summary's.
export type ChapterNotes = { topic: Topic; notes: Note[] };
const lineOf = (row: string) => row.trim().replace(/^[-•*]\s+/, '');
const saved = /^([^]*?)\n\nA\. [^]*?\n\nAnswer · ([^\n]*)\s*([^]*)$/;
export function chapterNotes(s: State, topic: Topic): Note[] {
    const notes: Note[] = [];
    const seen = new Set<string>();
    // A short note is carried from one review to the next, so the same line is shown once.
    for (const e of s.journal) {
        if (e.topic.id !== topic.id) continue;
        for (const row of (e.note + '\n' + e.correction).split('\n')) {
            const text = lineOf(row);
            const key = text.toLowerCase();
            if (!text || seen.has(key)) continue;
            seen.add(key);
            notes.push({ id: 'line/' + key, text });
        }
    }
    s.notes
        .filter((n) => n.topic.id === topic.id)
        .reverse()
        .forEach((n, i) => {
            const id = 'saved/' + i;
            const mcq = n.text.match(saved);
            notes.push(
                mcq
                    ? { id, title: mcq[1], text: mcq[2], more: mcq[3].trim(), question: true }
                    : {
                          id,
                          title: n.title === picked || /^In short( · |$)/.test(n.title) ? undefined : n.title,
                          text: n.text,
                          ...(n.idea && { idea: n.idea }),
                      },
            );
        });
    return notes;
}
// Deletes one note. A short line goes from every review and draft that carries it, so it cannot come back.
export function withoutNote(s: State, topic: Topic, id: string): Partial<State> {
    if (id.startsWith('saved/')) {
        const own = s.notes.filter((n) => n.topic.id === topic.id).reverse();
        const gone = own[Number(id.slice(6))];
        return { notes: s.notes.filter((n) => n !== gone) };
    }
    const key = id.slice(5);
    const cut = (text: string) =>
        text
            .split('\n')
            .filter((row) => lineOf(row).toLowerCase() !== key)
            .join('\n');
    const has = (text: string) => cut(text) !== text;
    return {
        journal: s.journal.map((e) =>
            e.topic.id === topic.id && (has(e.note) || has(e.correction))
                ? { ...e, note: cut(e.note), correction: cut(e.correction) }
                : e,
        ),
        drafts: s.drafts.map((d) =>
            d.topic.id === topic.id && (has(d.note) || has(d.correction))
                ? { ...d, note: cut(d.note), correction: cut(d.correction) }
                : d,
        ),
        reviewDrafts: s.reviewDrafts.map((d) =>
            d.topic.id === topic.id && has(d.correction) ? { ...d, correction: cut(d.correction) } : d,
        ),
    };
}
// Book order, then chapters of a list the student has since replaced.
export function subjectNotes(s: State, subject: Subject): ChapterNotes[] {
    const topics = new Map(book(s, subject).map((t) => [t.id, t]));
    for (const { topic } of [...s.journal, ...s.notes])
        if (topic.subject === subject && !topics.has(topic.id)) topics.set(topic.id, topic);
    return Array.from(topics.values(), (topic) => ({ topic, notes: chapterNotes(s, topic) })).filter(
        (c) => c.notes.length,
    );
}
// What stays on screen while the rest is recalled.
export function cue(note: Note) {
    if (note.title) return note.title;
    const words = note.text.replace(/\*\*|^\s*[-•*#]+\s+/gm, '').trim().split(/\s+/);
    const keep = Math.min(4, Math.floor(words.length / 2));
    return (words.slice(0, keep).join(' ').replace(/[,.:;]+$/, '') + '\u00a0…').trim();
}
export function recalled(s: State, topic: Topic, day: string, all: boolean): Partial<State> {
    const last = reviews(s).find((r) => r.entry.topic.id === topic.id)?.entry;
    const draft = {
        ...createDraft(s, topic, 5),
        from: last?.from ?? topic.start,
        through: last?.through ?? topic.end,
        correction: last?.correction ?? '',
    };
    const journal = finish(s, draft, day, all ? 'good' : 'again', chapterAsk, true).journal!;
    journal[journal.length - 1].fromNotes = true;
    return { journal };
}

// Missed questions leave after three right answers, each on a day the question was due.
export const learned = 3;
export function mistakes(s: State, day: string, subject: Subject, topic?: Topic): PracticeCard[] {
    return s.cards
        .filter(
            (c) =>
                c.kind === 'mcq' &&
                c.misses > 0 &&
                c.due &&
                c.topic.subject === subject &&
                (!topic || c.topic.id === topic.id),
        )
        .sort((a, b) => Number(a.due! > day) - Number(b.due! > day) || a.due!.localeCompare(b.due!));
}
export function returns(due: string, day: string) {
    const n = differenceInCalendarDays(parseISO(due), parseISO(day));
    return n < 1 ? 'today' : n === 1 ? 'tomorrow' : 'in ' + n + ' days';
}

// Notes with every word searched for, in book order.
export function findNotes(s: State, search: string, list: Subject[]) {
    const has = finder(search);
    return list
        .flatMap((x) => subjectNotes(s, x))
        .flatMap((c) => c.notes.map((n) => ({ topic: c.topic, text: (n.title ? n.title + ' ' : '') + n.text })))
        .filter((n) => has(n.text))
        .slice(0, 30);
}
