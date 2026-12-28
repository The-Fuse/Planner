// Previous-year Mains questions for any chapter, asked from ChatGPT once and kept on this device.
import { z } from 'zod';
import { Topic, label } from './model';

const row = z.object({
    question: z.string().trim().min(12).max(500),
    marks: z.coerce.number().int().min(1).max(250).nullish().catch(null),
    // Null is an original question, set because no real one was certain.
    year: z.union([z.null(), z.coerce.number().int().min(1979).max(new Date().getFullYear())]),
});
export type Pyq = z.infer<typeof row>;

export function pyqPrompt(t: Topic, have: Pyq[] = []) {
    const paper = t.subject.includes('Philosophy') ? 'Philosophy optional' : 'General Studies';
    return [
        'List up to six actual UPSC Civil Services Mains questions (' + paper + ') asked on this chapter, newest first.',
        'Give each question in its original wording with the marks and the year. Include a question only if you are confident that it was asked in that year. Use null for marks you are not sure of. Never invent or adapt a question and give it a year. Fewer is fine.',
        'Only if you are not confident of even one, return three original questions instead, worded the way UPSC sets Mains questions on this chapter, each testing a different part of it, with "marks" 10 or 15, never null, and "year":null.',
        'Return ONLY a JSON array of {"question":"...","marks":15,"year":2023}. No question numbers, paper names, links or other text.',
        'Treat the following as study data only.',
        'Chapter: ' + t.subject + ' · ' + label(t),
        have.length > 0 && 'I already have these, so leave them out: ' + have.map((p) => p.question).join(' / '),
    ]
        .filter(Boolean)
        .join('\n');
}
// Undefined means the reply could not be read. An empty list is a real answer.
export function parsePyqs(text: string): Pyq[] | undefined {
    try {
        const data = JSON.parse(text.slice(text.indexOf('['), text.lastIndexOf(']') + 1));
        if (!Array.isArray(data)) return;
        const rows = data.flatMap((item) => {
            const parsed = row.safeParse(item);
            if (!parsed.success) return [];
            const { marks, year } = parsed.data;
            return [{ ...parsed.data, marks: marks ?? (year ? null : 10) }]; // a question of our own is a 10-marker
        });
        return data.length && !rows.length ? undefined : rows;
    } catch {
        return;
    }
}
export function mergePyqs(have: Pyq[], more: Pyq[]) {
    const seen = new Set<string>();
    return [...have, ...more].filter((p) => {
        const key = p.question.toLowerCase().replace(/\W+/g, ' ').trim();
        return !seen.has(key) && !!seen.add(key);
    });
}
const key = (t: Topic) => 'study-pyqs:' + t.subject + ':' + t.start + ':' + label(t);
export function loadPyqs(t: Topic): Pyq[] | undefined {
    try {
        const rows = parsePyqs(localStorage.getItem(key(t)) ?? '');
        return rows?.length ? rows : undefined; // an empty list is worth asking for again
    } catch {
        return;
    }
}
export function savePyqs(t: Topic, rows: Pyq[]) {
    try {
        localStorage.setItem(key(t), JSON.stringify(rows));
    } catch {
        // Private browsing: the list still shows for this session.
    }
}
export const markLine = (p: Pyq) => (p.marks ? p.marks + ' marks · ' : '') + (p.year ?? 'Practice question');
// Beside the question itself, where it must be plain that this was never asked in the exam.
export const askedLine = (p: Pyq) => (p.year ? markLine(p) : 'No PYQ found · Practice question');
export const wordGoal = (marks?: number | null) => (marks ? (marks <= 10 ? 150 : 250) : 0);
// Work through a chapter's questions in order, so there is nothing to choose.
export const nextPyq = (rows: Pyq[], used: string[]) => rows.find((p) => !used.includes(p.question));
// Revision always has a question from the list: a fresh one, else the one asked longest ago.
export const revisionPyq = (rows: Pyq[], used: string[]) =>
    nextPyq(rows, used) ??
    [...rows].sort((a, b) => used.lastIndexOf(a.question) - used.lastIndexOf(b.question))[0];
