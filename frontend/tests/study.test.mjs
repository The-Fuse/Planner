import assert from 'node:assert/strict';
import { test } from 'node:test';
import { build } from 'esbuild';

const { outputFiles } = await build({
    entryPoints: ['src/study/model.ts'],
    platform: 'node',
    bundle: true,
    write: false,
    format: 'esm',
});
const {
    book,
    findChapters,
    shortcuts,
    resumePoint,
    budget,
    createDraft,
    finish,
    initial,
    parseIndex,
    position,
    reviews,
    schema,
    split,
    subjects,
    suggest,
    validRange,
} = await import('data:text/javascript;base64,' + Buffer.from(outputFiles[0].contents).toString('base64'));
const first = suggest(initial);
const day = '2026-12-26';
const save = (s, d, score = 'good', quick = false) => ({
    ...s,
    ...finish(s, d, day, score, 'What did I learn?', quick),
});

test('all indexed chapters have distinct keys and valid drafts', () => {
    const records = subjects.filter((x) => x !== 'Geography').flatMap((x) => book(initial, x));
    assert.equal(records.length, 201);
    assert.equal(new Set(records.map((x) => x.id)).size, records.length);
    assert.equal(first.chapter, '1. The Nature of Greek Philosophy');
    for (const topic of records) {
        const d = createDraft(initial, topic, 90);
        assert.ok(validRange(d), topic.id);
        schema.parse({ ...initial, drafts: [d] });
    }
});
test('90 minutes, shorter days and rest never create a backlog', () => {
    assert.deepEqual(split(90), [45, 20, 25]);
    for (const n of [0, 15, 30, 45, 60, 90, 120, 150, 180])
        assert.equal(
            split(n).reduce((a, b) => a + b),
            n,
        );
    const s = { ...initial, days: { [day]: 0 } };
    assert.equal(budget(s, new Date(2026, 11, 26)), 0);
    assert.equal(budget(s, new Date(2026, 11, 27)), 90);
    assert.deepEqual(suggest(s), first);
});
test('reviewing prior subjects leaves the focused study rotation and page untouched', () => {
    const d = createDraft(initial, book(initial, 'Economy')[0], 15);
    const s = save(initial, d, 'again', true);
    assert.equal(position(s, d.topic), 1);
    assert.equal(s.turn, 0);
    assert.equal(reviews(s)[0].state.due, '2026-12-27');
});
test('rotate only on focused study and resume at the actual page', () => {
    let s = initial;
    for (const subject of ['Western Philosophy', 'Geography', 'Indian Philosophy', 'Geography']) {
        const topic = suggest(s);
        assert.equal(topic.subject, subject);
        s = save(s, { ...createDraft(s, topic, 90), through: topic.starter ? 0 : 2 });
    }
    assert.equal(createDraft(s, suggest(s), 90).from, 3);
    assert.deepEqual(schema.parse(JSON.parse(JSON.stringify(s))), s);
});
test('separate sections in a chapter get independent spacing', () => {
    const d = createDraft(initial, first, 90);
    let s = save(initial, d);
    s = save(s, createDraft(s, first, 90), 'hard');
    assert.deepEqual(
        reviews(s).map((r) => r.state.due),
        ['2026-12-27', '2026-12-29'],
    );
    s = save(s, d, 'good', true);
    assert.deepEqual(
        reviews(s).map((r) => r.state.due),
        ['2026-12-27', '2027-01-02'],
    );
});
test('Geography switches from prompts to the supplied index and rejects overlaps', () => {
    assert.equal(book(initial, 'Geography')[0].starter, true);
    const geo = parseIndex('Chapter one | 2–6 | 2.5\nChapter two | 8-12');
    assert.equal(book({ ...initial, geo }, 'Geography')[0].start, 2);
    for (const bad of ['', 'A | 1-8\nB | 8-12', 'A | 9-5', 'A | 1-5 | 6'])
        assert.throws(() => parseIndex(bad));
    assert.equal(schema.safeParse({ ...initial, rotation: [] }).success, false);
});
test('resume chapter two from the prior schedule without marking chapter one', () => {
    const d = { ...createDraft(initial, book(initial, 'Western Philosophy')[1], 90), from: 87, through: 91 };
    const s = save(initial, d);
    assert.equal(createDraft(s, suggest(s, 0), 90).from, 92);
    assert.equal(position(s, first), 1);
});

test('a short workday preserves recall without squeezing in a third step', () => {
    assert.deepEqual(split(15), [10, 5]);
    assert.deepEqual(split(30), [20, 10]);
});
test('search finds chapters across subjects, respects filters and indexes new Geography rows', () => {
    assert.ok(findChapters(initial, 'economics introduction').some((t) => t.subject === 'Economy'));
    assert.equal(findChapters(initial, 'plate tectonics', 'History').length, 0);
    const s = { ...initial, geo: parseIndex('Coastal processes | 4-9'), geoTitle: 'World atlas' };
    assert.equal(findChapters(s, 'atlas coastal')[0].start, 4);
    assert.equal(findChapters(s, 'plate tectonics').length, 0);
});
test('book shortcuts include saved drafts once and preserve rotation order', () => {
    const draft = createDraft(initial, book(initial, 'Polity')[0], 90);
    const s = { ...initial, drafts: [draft, createDraft(initial, first, 90)] };
    const rows = shortcuts(s);
    assert.equal(rows[0].id, first.id);
    assert.deepEqual(
        rows.map((t) => t.subject),
        ['Western Philosophy', 'Polity', 'Geography', 'Indian Philosophy'],
    );
    assert.equal(s.turn, 0);
});
test('resume labels use the remaining stage time and adjust safely on short days', () => {
    const d = {
        ...createDraft(initial, first, 90),
        step: 2,
        seconds: [100, 60, 80],
        recall: 'An explanation',
    };
    assert.deepEqual(resumePoint(d, 90), { step: 2, left: 24 });
    assert.deepEqual(resumePoint(d, 30), { step: 1, left: 9 });
    assert.equal(resumePoint({ ...d, recall: '' }, 90).step, 1);
    assert.equal(resumePoint({ ...d, from: 0 }, 90).step, 0);
});
