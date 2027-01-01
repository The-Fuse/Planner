// The official UPSC syllabus, line by line, with the chapters that cover each line and how often Mains has asked it.
// The counts come from the official Mains papers of 2016 to 2026, sorted once. Each row keeps a short summary in
// our own words, never the question itself.
import data from '../syllabus.json';
import { Held, held, mistakes } from './memory';
import { State, Subject, Topic } from './model';

type Line = { id: string; name: string; line: string; chapters?: number[]; match?: string };
// Marks are 0 for a Prelims question.
type Row = [year: number, marks: number, topic: string, sub: string, about: string];
const all = data as unknown as Partial<Record<Subject, { paper: string; topics: Line[]; asked: Row[] }>>;

export const years = data.years as [number, number];
export const hasSyllabus = (subject: Subject) => !!all[subject];
export const paperOf = (subject: Subject) => all[subject]?.paper ?? '';

export type Asked = { year: number; marks: number; about: string };
export type Sub = { name: string; asked: Asked[]; last: number };
export type SyllabusTopic = {
    id: string;
    name: string;
    line: string;
    asked: number;
    mains: number;
    pre: number;
    inPrelims: boolean; // its subject is part of Prelims at all
    subs: Sub[];
    chapters: Held[];
    read: number;
    fading: number;
    mistakes: number;
};

// A chapter belongs to a syllabus line by its place in the book, or for a book the student listed, by its name.
function chaptersOf(line: Line, rows: Held[]) {
    if (line.match) {
        const like = new RegExp(line.match, 'i');
        return rows.filter((h) => like.test(h.topic.chapter));
    }
    return (line.chapters ?? []).flatMap((n) => rows[n - 1] ?? []);
}

// Every line of a subject's syllabus, the most asked first.
export function syllabusTopics(s: State, day: string, subject: Subject): SyllabusTopic[] {
    const kept = all[subject];
    if (!kept) return [];
    const rows = held(s, subject, day);
    const inPrelims = kept.asked.some((r) => !r[1]);
    // A finished book is read through, whether or not a chapter has been revised yet.
    const isRead = (h: Held) => s.revise.includes(subject) || h.grip !== 'new';
    return kept.topics
        .map((line) => {
            const mine = kept.asked.filter((r) => r[2] === line.id);
            const subs = new Map<string, Asked[]>();
            for (const [year, marks, , sub, about] of mine) subs.set(sub, [...(subs.get(sub) ?? []), { year, marks, about }]);
            const chapters = chaptersOf(line, rows);
            return {
                id: line.id,
                name: line.name,
                line: line.line,
                asked: mine.length,
                mains: mine.filter((r) => r[1] > 0).length,
                pre: mine.filter((r) => !r[1]).length,
                inPrelims,
                subs: Array.from(subs, ([name, asked]) => ({
                    name,
                    asked: asked.sort((a, b) => b.year - a.year),
                    last: Math.max(...asked.map((a) => a.year)),
                })).sort((a, b) => b.asked.length - a.asked.length || b.last - a.last),
                chapters,
                read: chapters.filter(isRead).length,
                fading: chapters.filter((h) => h.grip === 'fading').length,
                mistakes: chapters.reduce((n, h) => n + mistakes(s, day, subject, h.topic).length, 0),
            };
        })
        .sort((a, b) => b.asked - a.asked);
}

// What to revise next: asked often and held the least. Only what has been read can be revised.
export function reviseNext(topics: SyllabusTopic[]) {
    const weight = (t: SyllabusTopic) => t.asked * (1 + t.mistakes + 2 * t.fading);
    return topics.filter((t) => t.read > 0 && t.asked > 0).sort((a, b) => weight(b) - weight(a))[0];
}

// The chapter to open when a syllabus line is revised: one that is fading, then one with mistakes, then the first read.
export function chapterToRevise(s: State, day: string, t: SyllabusTopic): Topic | undefined {
    const done = s.revise.includes(t.chapters[0]?.topic.subject);
    const read = t.chapters.filter((h) => done || h.grip !== 'new');
    return (
        read.find((h) => h.grip === 'fading') ??
        read.find((h) => mistakes(s, day, h.topic.subject, h.topic).length > 0) ??
        read[0]
    )?.topic;
}
