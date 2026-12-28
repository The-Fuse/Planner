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
    examPapers,
    resumePoint,
    budget,
    planDay,
    askedToday,
    refit,
    pageCount,
    clock,
    hours,
    shortTime,
    projectWeek,
    createDraft,
    finish,
    initial,
    parseIndex,
    position,
    reviews,
    schema,
    span,
    brief,
    studied,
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
test('every subject sits under one exam paper', () => {
    assert.deepEqual(examPapers.flatMap(([, list]) => list).sort(), [...subjects].sort());
});

test('resume labels use the remaining stage time and adjust safely on short days', () => {
    const d = {
        ...createDraft(initial, first, 90),
        step: 2,
        seconds: [100, 60, 80],
        recall: 'An explanation',
    };
    assert.deepEqual(resumePoint(d, 90), { step: 2, left: 24 });
    assert.deepEqual(resumePoint(d, 30), { step: 2, left: 9 });
    // A draft left on the old recall page opens in Write.
    assert.equal(resumePoint({ ...d, step: 1 }, 90).step, 2);
    assert.deepEqual(resumePoint({ ...d, step: 0 }, 90), { step: 0, left: 64 });
    assert.equal(resumePoint({ ...d, from: 0 }, 90).step, 0);
});
test('one length covers the whole day', () => {
    const day = (m, o) => planDay(m, { due: 2, revise: true, ...o });
    assert.deepEqual(day(180), { questions: 2, revise: 30, test: 0, study: 144, later: false });
    assert.deepEqual(day(60), { questions: 2, revise: 30, test: 0, study: 24, later: false });
    // Too short for both: the revision waits, unless it has begun.
    assert.deepEqual(day(30), { questions: 2, revise: 0, test: 0, study: 24, later: true });
    assert.equal(day(30, { begun: true }).revise, 30);
    assert.equal(day(0).study + day(0).questions + day(0).revise, 0);
    assert.equal(day(120, { due: 40 }).questions, 20);
    for (const m of [60, 90, 180, 600]) {
        const p = day(m, { test: true, due: 5 });
        if (p.study > 10) assert.equal(p.questions * 3 + p.revise + p.test + p.study, m);
    }
});
test('answering a question today does not move the stopping page', () => {
    const t = book(initial, 'Polity')[0];
    const card = { topic: t, attemptedOn: '2026-12-28' };
    const s = { ...initial, cards: [card] };
    assert.equal(askedToday(s, '2026-12-28'), 1);
    assert.equal(askedToday(s, '2026-12-28', t.id), 0);
    assert.equal(askedToday(s, '2026-12-29'), 0);
});
test('a new length moves only the stopping page of a chapter being read', () => {
    const d = createDraft(initial, first, 144);
    const short = refit(d, 24);
    assert.equal(short.from, d.from);
    assert.ok(short.through < d.through);
    assert.equal(pageCount(short), short.through - short.from + 1 + ' pages');
    assert.equal(refit({ ...d, step: 2 }, 24).through, d.through);
});
test('the week plans reading from what is left of each day, and today from Today', () => {
    const s = { ...initial, days: { '2026-12-28': 180 } };
    const [today] = projectWeek(s, '2026-12-28', 0);
    assert.equal(today.reading.through, createDraft(s, today.reading.topic, 150).through);
    assert.equal(projectWeek(s, '2026-12-28', 0, { plan: planDay(24) })[0].reading.through, createDraft(s, today.reading.topic, 24).through);
});
test('times read naturally at every size', () => {
    assert.deepEqual([24, 60, 144].map(clock), ['24 min', '1h', '2h 24m']);
    assert.deepEqual([30, 60, 90, 180].map(hours), ['30 min', '1 hour', '1h 30m', '3 hours']);
    assert.deepEqual([0, 45, 60, 90].map(shortTime), ['Off', '45m', '1h', '1.5h']);
    assert.ok(schema.safeParse({ ...initial, weekday: 600 }).success);
    assert.ok(!schema.safeParse({ ...initial, weekday: 601 }).success);
});
test('the calendar runs past the week, and a chapter over two days shows two parts', () => {
    const s = { ...initial, rotation: ['Indian Philosophy'] };
    const days = projectWeek(s, '2026-12-28', 0, undefined, 56);
    assert.equal(days.length, 56);
    assert.deepEqual(days.slice(0, 7), projectWeek(s, '2026-12-28', 0));
    const [a, b] = days.filter((d) => d.reading.topic.id === days[0].reading.topic.id).map((d) => span(d.reading));
    assert.equal(a.left, 0);
    assert.ok(Math.abs(b.left - a.width) < 1e-9);
    assert.equal(span({ ...days[0].reading, topic: { ...days[0].reading.topic, starter: true } }), undefined);
});
test('earlier days show only saved work, with what was revised', () => {
    const polity = book(initial, 'Polity')[0];
    let s = save(initial, createDraft(initial, first, 90));
    s = save(s, createDraft(s, polity, 30), 'good', true);
    const past = studied(s, '2026-12-28');
    assert.deepEqual(past.map((d) => [d.iso, d.entry.topic.id, d.revising]), [[day, first.id, 'Polity']]);
    assert.deepEqual(studied(s, day), []);
});
test('long chapter names lose only a bracket at the end', () => {
    assert.equal(brief({ chapter: '2. Greek System (Sophists, Socrates)' }), 'Greek System');
    assert.equal(brief({ chapter: '6. (Early Uprisings)' }), '(Early Uprisings)');
});
test('finished books take turns through the week, and a short day keeps its turn', () => {
    const s = { ...initial, weekday: 90, weekend: 90, days: { '2026-12-29': 30 }, revise: ['Economy', 'Polity'] };
    const week = projectWeek(s, '2026-12-28', 0);
    assert.deepEqual(
        week.slice(0, 4).map((d) => d.plan.revise && d.revising),
        ['Economy', 0, 'Polity', 'Economy'],
    );
    const swapped = projectWeek(s, '2026-12-28', 0, { plan: planDay(90, { revise: true }), revising: 'Polity' });
    assert.equal(swapped[0].revising, 'Polity');
});
