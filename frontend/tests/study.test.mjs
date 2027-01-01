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
    bySyllabus,
    bookDates,
    wholePlan,
    readingLeft,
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
    agenda,
    finishDates,
    revision,
    reviseMinutes,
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
    assert.equal(records.length, 213);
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
    assert.equal(findChapters(initial, 'economics', 'Economy').length, 1); // only the chapter with it in its name
    assert.equal(findChapters(initial, 'vaisesika', 'Indian Philosophy').length, 1);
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
    const day = (m, o) => {
        const { slots, ...rest } = planDay(m, { due: 2, revise: true, ...o });
        return rest;
    };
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
    // One sitting is an hour and a half at most; the rest of the day goes to the next things.
    assert.equal(today.reading.through, createDraft(s, today.reading.topic, 90).through);
    assert.equal(today.more[0].topic.subject, 'Geography');
    const [short] = projectWeek({ ...s, days: { '2026-12-28': 30 } }, '2026-12-28', 0, { due: 2 });
    assert.equal(short.reading.through, createDraft(s, short.reading.topic, 24).through);
    assert.equal(short.more.length, 0);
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
const dayOne = '2026-12-28';
const readAgain = (s, topic, iso = dayOne) => ({ ...s, reread: { ...s.reread, [topic.id]: iso } });
// All four steps of one chapter's revision.
function revise(s, topic, iso = dayOne) {
    s = readAgain(s, topic, iso);
    s = { ...s, ...finish(s, createDraft(s, topic, 5), iso, 'good', 'What?', true) };
    s = { ...s, cards: [...s.cards, { kind: 'mcq', topic, attemptedOn: iso, chosen: 0, correct: 0 }] };
    return { ...s, ...finish(s, createDraft(s, topic, 5), iso, 'good', 'Write', true, true) };
}
test('one finished book is revised to its end before the next', () => {
    const s = { ...initial, revise: ['Economy', 'Polity'], days: { '2026-12-29': 30 } };
    const days = projectWeek(s, dayOne, 0, undefined, 40);
    const chapters = days.flatMap((d) => d.revisions);
    const economy = bySyllabus(s, 'Economy'); // the most asked syllabus line first
    assert.deepEqual(chapters.slice(0, economy.length).map((t) => t.id), economy.map((t) => t.id));
    assert.equal(chapters[economy.length].id, bySyllabus(s, 'Polity')[0].id);
    assert.deepEqual(economy.map((t) => t.id).sort(), book(s, 'Economy').map((t) => t.id).sort());
    assert.equal(days[1].revisions.length, 0); // too short a day keeps its chapter for the next
    const next = revise(s, economy[0]);
    assert.equal(revision(next, '2026-12-29').topic.id, economy[1].id);
    assert.deepEqual(projectWeek(next, dayOne, 0)[0].revisions, [economy[0]]);
});
test('revision starts with the pages, and its time follows how many there are', () => {
    const [t] = book(initial, 'Economy');
    assert.deepEqual(revision({ ...initial, revise: ['Economy'] }, dayOne).done, [false, false, false, false]);
    const s = readAgain({ ...initial, revise: ['Polity', 'Economy'] }, t);
    assert.deepEqual([revision(s, dayOne).topic.id, revision(s, dayOne).next], [t.id, 1]); // it is today's chapter now
    assert.equal(revision(revise(s, t), dayOne).next, -1);
    // Read last night, recalled today. Any older and the pages come first again.
    const only = { ...s, revise: ['Economy'] };
    assert.equal(revision(only, '2026-12-29').next, 1);
    assert.equal(revision(only, '2026-12-30').next, 0);
    const five = { ...t, start: 1, end: 6 };
    assert.equal(reviseMinutes(five), 40);
    assert.equal(reviseMinutes({ ...t, start: 1, end: 48 }, 120), 60);
    assert.equal(reviseMinutes({ ...t, starter: true }), 30);
});
test('more time brings the next chapters, not a longer first one', () => {
    const s = { ...initial, week: { 6: 'Geography' }, rotation: ['Western Philosophy', 'Indian Philosophy'] };
    const at = (n) => agenda(s, dayOne, n);
    const [two, five] = [at(120), at(300)];
    assert.deepEqual(two.plan.slots.map((x) => x.kind), ['study', 'revise']);
    assert.deepEqual(five.plan.slots.map((x) => x.kind).slice(0, 4), ['study', 'revise', 'study', 'revise']);
    assert.ok(five.reads.length > 1 && five.revs.length > 1);
    assert.notEqual(five.revs[0].topic.id, five.revs[1].topic.id);
    assert.equal(five.reads[1].draft.from, five.reads[0].draft.through + 1);
    for (const n of [15, 30, 60, 90, 120, 180, 300, 420, 600]) {
        const { slots } = at(n).plan;
        const used = slots.reduce((a, x) => a + x.minutes, 0);
        assert.ok(used <= n && used > n - 30, n + ' holds ' + used);
        assert.ok(slots.every((x) => x.minutes < 120), n + ' has no stretched task');
    }
});
test('finishing part of a long day leaves the rest of it in place', () => {
    let s = { ...initial, days: { [dayOne]: 300 } };
    const before = agenda(s, dayOne, 300);
    const [r] = before.reads;
    s = { ...s, ...finish(s, r.draft, dayOne, 'good', 'Why?') };
    s = revise(s, before.revs[0].topic);
    const after = agenda(s, dayOne, 300, { due: 0 });
    assert.deepEqual(after.plan, before.plan);
    assert.equal(after.reads.filter((x) => x.entry).length, 1);
    assert.deepEqual(after.reads.map((x) => x.draft.topic.id), before.reads.map((x) => x.draft.topic.id));
    assert.deepEqual(after.revs.map((x) => x.topic.id), before.revs.map((x) => x.topic.id));
    assert.deepEqual(after.revs.map((x) => x.next), before.revs.map((_, i) => (i ? 0 : -1)));
    const all = (d) => [d.reading, ...d.more].map((x) => x.topic.id);
    assert.deepEqual(projectWeek(s, dayOne, 0).slice(1).map(all), projectWeek({ ...initial, days: s.days }, dayOne, 0).slice(1).map(all));
});
test('a set week keeps Saturdays for Geography and reads one philosophy book at a time', () => {
    const geo = parseIndex('1. Origin | 14-20 | 3\n2. Interior | 21-29 | 3');
    const s = { ...initial, geo, rotation: ['Western Philosophy', 'Indian Philosophy'], week: { 6: 'Geography' } };
    const days = projectWeek(s, '2026-12-28', 0, undefined, 200);
    const on = (n) => days.filter((d) => new Date(d.iso + 'T12:00').getDay() === n).map((d) => d.reading.topic.subject);
    assert.equal(on(6)[0], 'Geography');
    assert.ok(on(6).includes('Western Philosophy')); // once Geography is read, Saturdays are free again
    const rest = [0, 1, 2, 3, 4, 5].flatMap(on);
    assert.ok(!rest.includes('Geography'));
    const order = days.map((d) => d.reading.topic.subject).filter((x) => x !== 'Geography');
    assert.ok(order.indexOf('Indian Philosophy') > order.lastIndexOf('Western Philosophy'));

    // An unfinished Friday chapter waits behind Saturday's, and a missed or free Saturday moves nothing.
    const friday = { ...s, drafts: [createDraft(s, suggest(s, 0, '2027-01-01'), 90)] };
    assert.equal(suggest(friday, 0, '2027-01-02').subject, 'Geography');
    assert.equal(suggest(friday, 0, '2027-01-03').id, friday.drafts[0].topic.id);
    const off = projectWeek({ ...s, days: { '2027-01-02': 0 } }, '2026-12-28', 0, undefined, 14);
    assert.equal(off[5].reading, undefined);
    assert.equal(off[6].reading.topic.subject, 'Western Philosophy');
    assert.equal(off[12].reading.topic.chapter, '1. Origin');

    // Plans saved before this keep their order.
    const { week, ...old } = initial;
    assert.deepEqual(schema.parse(old), initial);
    assert.ok(!schema.safeParse({ ...initial, week: { 7: 'Geography' } }).success);
});

test('a day lists its sittings in order, with what each one takes', () => {
    const s = { ...initial, weekday: 300, weekend: 300 };
    for (const d of projectWeek(s, dayOne, 0)) {
        assert.deepEqual(d.sittings.map((x) => (x.draft ? 'study' : 'revise')), d.plan.slots.map((x) => x.kind));
        assert.deepEqual(d.sittings.map((x) => x.minutes), d.plan.slots.map((x) => x.minutes));
    }
    const read = { ...s, ...finish(s, createDraft(s, book(s, 'Western Philosophy')[0], 60), dayOne, 'good', 'Why?') };
    assert.equal(projectWeek(read, dayOne, 0)[0].sittings[0].done, true);
    const [past] = projectWeek(read, '2026-12-29', -1).filter((d) => d.iso === dayOne);
    assert.deepEqual(past.sittings.map((x) => [x.topic.id, x.done]), [[book(s, 'Western Philosophy')[0].id, true]]);
});
test('each book being studied has the day it ends', () => {
    const s = { ...initial, weekday: 120, weekend: 300, rotation: ['Western Philosophy', 'Indian Philosophy'], week: { 6: 'Geography' } };
    const ends = finishDates(s, dayOne);
    assert.ok(ends['Western Philosophy'] < ends['Indian Philosophy'] && ends.Polity < ends.Economy);
    assert.equal(ends.Ethics, undefined);
    const last = book(s, 'Western Philosophy').at(-1);
    const days = projectWeek(s, dayOne, 0, undefined, 365);
    const end = days.find((d) => d.iso === ends['Western Philosophy']);
    assert.ok(end.sittings.some((x) => x.topic.id === last.id && x.draft.through === last.end));
    // More time ends it sooner.
    assert.ok(finishDates({ ...s, weekday: 240 }, dayOne)['Western Philosophy'] < ends['Western Philosophy']);
});

test('a page or two left at the end joins the sitting before', () => {
    const t = { ...first, start: 1, end: 13, hardness: 2 };
    assert.equal(createDraft(initial, t, 90).through, 13); // 11 pages would leave two over
    assert.ok(createDraft(initial, { ...t, end: 20 }, 90).through < 18);
    assert.equal(createDraft(initial, t, 15).through < 13, true);
});
test('a long chapter is revised over two days, its pages first', () => {
    const polity = bySyllabus(initial, 'Polity');
    const at = polity.findIndex((t, i) => i && t.end - t.start > 45);
    const [before, long, after] = polity.slice(at - 1, at + 2);
    let s = { ...initial, revise: ['Polity'], planned: {} };
    for (const t of polity.slice(0, at)) s = revise(s, t, '2026-12-20');
    const [one, two, three] = projectWeek({ ...s, weekday: 120 }, dayOne, 0, { due: 0 });
    const rev = (d) => d.sittings.filter((x) => !x.draft).map((x) => [x.topic.id, x.part, x.minutes]);
    assert.deepEqual(rev(one), [[long.id, 'pages', 75]]);
    assert.deepEqual(rev(two), [[long.id, 'rest', 30]]);
    assert.equal(rev(three)[0][0], after.id);
    assert.ok(before);
    // Reading the pages finishes today's part, and the day after goes on from recall.
    const read = readAgain(s, long);
    assert.equal(agenda(read, dayOne, 120).revs[0].next, -1);
    assert.deepEqual(agenda(read, '2026-12-29', 120).revs.map((r) => [r.next, r.part, r.minutes]), [[1, 'rest', 30]]);
    assert.deepEqual(rev(projectWeek({ ...read, weekday: 120 }, dayOne, 0)[1]), [[long.id, 'rest', 30]]);
    // A day with room for all of it keeps it whole.
    assert.equal(agenda(s, dayOne, 300).revs[0].part, undefined);
});

test('every chapter in the plan has its days, in order, and a book ends on its last one', () => {
    const s = { ...initial, revise: ['Economy'], weekday: 120, weekend: 300 };
    const { ends, days } = bookDates(s, dayOne);
    for (const x of ['Western Philosophy', 'Economy']) {
        const got = (s.revise.includes(x) ? bySyllabus(s, x) : book(s, x)).map((t) => days[t.id]);
        assert.ok(got.every(([from, to]) => from <= to));
        assert.ok(got.every((d, i) => !i || got[i - 1][1] <= d[0]));
        assert.equal(got[got.length - 1][1], ends[x]);
    }
    assert.equal(days[book(s, 'Art & Culture')[0].id], undefined);
    const t = { ...first, start: 1, end: 10, hardness: 3 };
    assert.equal(readingLeft(initial, t), 120);
    assert.equal(readingLeft(initial, { ...t, starter: true }), 0);
});

test('the calendar runs to the last planned chapter', () => {
    const s = { ...initial, revise: ['Economy'], weekday: 120, weekend: 300 };
    const last = Object.values(bookDates(s, dayOne).days).map((d) => d[1]).sort().pop();
    const plan = wholePlan(s, dayOne, undefined, 7);
    assert.equal(plan[0].iso, dayOne);
    assert.equal(plan[plan.length - 1].iso, last);
    assert.ok(plan.length > 56);
    assert.equal(wholePlan(s, dayOne, undefined, plan.length + 5).length, plan.length + 5);
});

test('Polity has all 92 chapters, in order and without a gap in its pages', () => {
    const polity = book(initial, 'Polity');
    assert.equal(polity.length, 92);
    polity.forEach((t, i) => {
        assert.ok(t.chapter.startsWith(i + 1 + '. '));
        assert.equal(t.start, i ? polity[i - 1].end + 1 : 1);
    });
});
