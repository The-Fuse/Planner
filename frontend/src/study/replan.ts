// Changing the plan in plain words, and noticing a chapter that needs another look.
// ChatGPT only turns the words into day lengths. What changed is always worked out here, never taken from its reply.
import { z } from 'zod';
import { addDays, format, parseISO } from 'date-fns';
import { State, Topic, brief, budget, hours, projectWeek, stamp } from './model';

const minutes = z.number().int().min(0).max(600);
const shape = z.object({
    reply: z.string().trim().max(600).default(''),
    days: z.array(z.object({ date: z.string(), minutes })).max(60).default([]),
    weekday: minutes.nullish(),
    weekend: minutes.nullish(),
});
export type Change = { days: Record<string, number>; weekday?: number; weekend?: number };
const horizon = 56;

export function adjustPrompt(s: State, day: string, text: string) {
    const rows = projectWeek(s, day, 0, undefined, 28).map((d) =>
        [
            d.iso,
            format(parseISO(d.iso), 'EEEE'),
            budget(s, parseISO(d.iso)) + ' min',
            d.reading ? [d.reading, ...d.more].map((x) => brief(x.topic)).join(', then ') : 'day off',
        ].join(' | '),
    );
    return [
        'JSON task. Turn what the student says into new study lengths for their calendar.',
        'Today is ' + format(parseISO(day), 'EEEE') + ' ' + day + '. Their usual day is ' + s.weekday +
            ' minutes on weekdays and ' + s.weekend + ' minutes on weekends.',
        'The next 28 days, as date | weekday | minutes | chapter:\n' + rows.join('\n'),
        'The student says: ' + JSON.stringify(text),
        'Return only {"reply": string, "days": [{"date": "YYYY-MM-DD", "minutes": number}], "weekday": number or null, "weekend": number or null}.',
        'Rules: minutes is a whole number from 0 to 600 and 0 means a day off. List only the days that change, from today up to ' +
            stamp(addDays(parseISO(day), horizon - 1)) +
            '. Use weekday or weekend only when they change their usual days from now on; otherwise use null. ' +
            'If they are behind, add a little time to a few coming days. Chapters move by themselves, so never list them. ' +
            'If it is not clear which days they mean, or they ask for something other than study time, change nothing and use reply to ask or say so in one short sentence.',
    ].join('\n\n');
}

// Only real differences count, so a reply that repeats the plan changes nothing.
export function parseAdjust(text: string, s: State, day: string): { reply: string; change?: Change } | undefined {
    try {
        const data = shape.parse(JSON.parse(text.slice(text.indexOf('{'), text.lastIndexOf('}') + 1)));
        const last = stamp(addDays(parseISO(day), horizon - 1));
        const usual = {
            ...(data.weekday != null && data.weekday !== s.weekday ? { weekday: data.weekday } : {}),
            ...(data.weekend != null && data.weekend !== s.weekend ? { weekend: data.weekend } : {}),
        };
        const next = { ...s, ...usual };
        const days: Record<string, number> = {};
        for (const d of data.days) {
            const date = parseISO(d.date);
            if (!/^\d{4}-\d\d-\d\d$/.test(d.date) || isNaN(+date) || d.date < day || d.date > last) return;
            if (budget(next, date) !== d.minutes) days[d.date] = d.minutes;
        }
        const some = Object.keys(days).length || Object.keys(usual).length;
        return { reply: data.reply, change: some ? { ...usual, days } : undefined };
    } catch {
        return;
    }
}

export function dayName(iso: string, day: string) {
    if (iso === day) return 'today';
    if (iso === stamp(addDays(parseISO(day), 1))) return 'tomorrow';
    return format(parseISO(iso), iso <= stamp(addDays(parseISO(day), 6)) ? 'EEEE' : 'EEE d MMM');
}
const upper = (x: string) => x[0].toUpperCase() + x.slice(1);
export function describe(c: Change, day: string): string[] {
    const groups = new Map<number, string[]>();
    for (const iso of Object.keys(c.days).sort()) groups.set(c.days[iso], [...(groups.get(c.days[iso]) ?? []), iso]);
    const says = (who: string, n: number, many: boolean) =>
        who + (n ? ': ' + hours(n) : many ? ' are off' : ' is off');
    return [
        ...(c.weekday === undefined ? [] : [says('Weekdays', c.weekday, true)]),
        ...(c.weekend === undefined ? [] : [says('Weekends', c.weekend, true)]),
        ...Array.from(groups).map(([n, isos]) => {
            const names = isos.map((x) => dayName(x, day));
            const who =
                names.length > 3
                    ? names.length + ' days from ' + names[0]
                    : names.length > 1
                      ? names.slice(0, -1).join(', ') + ' and ' + names[names.length - 1]
                      : names[0];
            return says(upper(who), n, names.length > 1);
        }),
    ];
}

// A chapter kept for a day that no longer has room moves to the next day that does.
export function keepPlanned(s: State, day: string): State['planned'] {
    const kept: State['planned'] = {};
    const waiting: Topic[] = [];
    const ahead = Object.entries(s.planned).filter(([iso]) => iso >= day);
    if (!ahead.length) return kept;
    for (const { iso, plan } of projectWeek(s, day, 0, undefined, horizon)) {
        if (s.planned[iso]) waiting.push(s.planned[iso]);
        if (plan.revise > 0 && waiting.length) kept[iso] = waiting.shift()!;
    }
    return kept;
}

export type Tip = { id: string; topic: Topic; right: number; total: number; on: string };
// A chapter whose latest MCQs went badly, and the first day with room to revise it, three days on.
// Nothing here asks ChatGPT.
export function weakChapter(s: State, day: string, today?: { due?: number; test?: boolean }): Tip | undefined {
    const since = stamp(addDays(parseISO(day), -14));
    const last = new Map<string, State['cards']>();
    for (const c of s.cards) {
        if (c.kind !== 'mcq' || c.chosen < 0 || !c.attemptedOn || c.attemptedOn < since || c.attemptedOn > day) continue;
        const rows = last.get(c.topic.id);
        if (!rows || rows[0].attemptedOn! < c.attemptedOn) last.set(c.topic.id, [c]);
        else if (rows[0].attemptedOn === c.attemptedOn) rows.push(c);
    }
    const weak = Array.from(last.values())
        .map((rows) => ({
            topic: rows[0].topic,
            date: rows[0].attemptedOn!,
            total: rows.length,
            right: rows.filter((c) => c.chosen === c.correct).length,
        }))
        .filter(
            (x) =>
                x.total >= 3 &&
                x.right * 2 <= x.total &&
                !s.journal.some((e) => e.quick && e.topic.id === x.topic.id && e.date > x.date) &&
                !Object.entries(s.planned).some(
                    ([iso, t]) => iso >= day && t.id === x.topic.id && budget(s, parseISO(iso)) > 0,
                ),
        )
        .sort((a, b) => a.right / a.total - b.right / b.total || b.date.localeCompare(a.date))[0];
    if (!weak) return;
    const from = stamp(addDays(parseISO(weak.date), 3));
    const room = projectWeek(s, day, 0, today, 21).find(
        (d) => d.iso > day && d.iso >= from && d.plan.revise > 0 && !s.planned[d.iso],
    );
    return (
        room && { id: weak.topic.id + '@' + weak.date, topic: weak.topic, right: weak.right, total: weak.total, on: room.iso }
    );
}
