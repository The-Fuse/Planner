import assert from 'node:assert/strict';
import { test } from 'node:test';
import { build } from 'esbuild';
const { outputFiles } = await build({
    stdin: { contents: `export * from './src/study/replan'; export { book, budget, initial, projectWeek, revision, schema } from './src/study/model';`, resolveDir: process.cwd() },
    platform: 'node',
    bundle: true,
    write: false,
    format: 'esm',
});
const { adjustPrompt, parseAdjust, describe, weakChapter, keepPlanned, book, initial, projectWeek, revision, schema } = await import(
    'data:text/javascript;base64,' + Buffer.from(outputFiles[0].contents).toString('base64')
);
const day = '2026-12-28'; // a Monday
const reply = (x) => 'Here:\n```json\n' + JSON.stringify(x) + '\n```';

test('days off move the reading and skip nothing', () => {
    const { change } = parseAdjust(reply({ days: [{ date: '2026-12-31', minutes: 0 }, { date: '2027-01-01', minutes: 0 }] }), initial, day);
    assert.deepEqual(change, { days: { '2026-12-31': 0, '2027-01-01': 0 } });
    assert.deepEqual(describe(change, day), ['Thursday and Friday are off']);
    const read = (s) => projectWeek(s, day, 0, undefined, 40).flatMap((d) => (d.reading ? [d.reading.topic.id] : []));
    const before = [...new Set(read(initial))];
    const after = [...new Set(read({ ...initial, days: change.days }))];
    assert.deepEqual(after, before.slice(0, after.length));
    assert.match(adjustPrompt(initial, day, 'I "travel" Thursday'), /Monday 2026-12-28[^]*I \\"travel\\" Thursday/);
});

test('a reply can only change study time, inside the calendar', () => {
    const minutes = initial.weekday;
    assert.equal(parseAdjust('no plan here', initial, day), undefined);
    for (const d of [{ date: '2026-12-27', minutes: 0 }, { date: '2028-01-01', minutes: 0 }, { date: '2026-02-31', minutes: 0 }, { date: day, minutes: 900 }])
        assert.equal(parseAdjust(reply({ days: [d] }), initial, day), undefined);
    assert.deepEqual(parseAdjust(reply({ reply: 'Which days?', days: [{ date: day, minutes }], name: 'x' }), initial, day), {
        reply: 'Which days?',
        change: undefined,
    });
    const usual = parseAdjust(reply({ weekday: 120, weekend: null, days: [] }), { ...initial, weekday: 60 }, day);
    assert.deepEqual(usual.change, { weekday: 120, days: {} });
});

test('only a weak round brings a tip, and adding it books that chapter', () => {
    const topic = book(initial, 'Polity')[4];
    const cards = (right, on = day) =>
        Array.from({ length: 5 }, (_, i) => ({
            id: 'c' + i, topic, kind: 'mcq', focus: '', question: 'Q', options: ['a', 'b', 'c', 'd'], correct: 0,
            why: '', source: '', response: '', chosen: i < right ? 0 : 1, misses: 0, streak: 0, attemptedOn: on,
        }));
    const s = { ...initial, weekday: 240, weekend: 240, cards: cards(2) };
    const tip = weakChapter(s, day);
    assert.deepEqual([tip.right, tip.total, tip.on, tip.topic.id], [2, 5, '2026-12-31', topic.id]);
    assert.equal(weakChapter({ ...s, cards: cards(4) }, day), undefined);
    assert.equal(weakChapter({ ...s, cards: cards(2, '2026-11-01') }, day), undefined);
    assert.equal(weakChapter(initial, day), undefined);
    const kept = schema.parse({ ...s, planned: { [tip.on]: tip.topic } });
    assert.equal(weakChapter(kept, day), undefined);
    assert.equal(revision(kept, tip.on).topic.id, topic.id);
    assert.equal(projectWeek(kept, day, 0).find((d) => d.iso === tip.on).revising, 'Polity');
    const off = { ...kept, days: { '2026-12-31': 0, '2027-01-01': 0 } };
    assert.deepEqual(Object.keys(keepPlanned(off, day)), ['2027-01-02']);
    assert.deepEqual(keepPlanned(kept, day), kept.planned);
    const { planned, ...old } = s;
    assert.deepEqual(schema.parse(old).planned, {});
});
