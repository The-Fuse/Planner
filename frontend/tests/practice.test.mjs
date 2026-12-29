import { test } from 'node:test';
import assert from 'node:assert/strict';
import { build } from 'esbuild';
const { outputFiles } = await build({
    stdin: {
        contents: `
 export * from './src/study/model';
 export * from './src/study/practice';
 export * from './src/study/exam';
 export {combine} from './src/study/sync';
 `,
        resolveDir: process.cwd(),
    },
    platform: 'node',
    bundle: true,
    write: false,
    format: 'esm',
});
const {
    book,
    initial,
    grade,
    retryCard,
    parsePriorities,
    parsePractice,
    practicePrompt,
    studyFocus,
    scheduledReviews,
    finish,
    projectWeek,
    schema,
    examTopics,
    createDraft,
    combine,
} = await import('data:text/javascript;base64,' + Buffer.from(outputFiles[0].contents).toString('base64'));
const t = book(initial, 'Polity').find((x) => x.start === 131); // Parliamentary System
const mcq = { question: 'Which?', options: ['A', 'B', 'C', 'D'], correct: 2, why: 'Reason' };
const parse = (values) => parsePractice(t, 'mcq', 'Cabinet', JSON.stringify(values), 'sample');
test('old workspaces load, generated MCQs need four distinct choices and a valid key', () => {
    const { cards, notes, ...old } = initial;
    assert.deepEqual(schema.parse(old).cards, []);
    for (const item of [
        { correct: 4 },
        { options: ['A', 'a', 'B', 'D'] },
        { why: '' },
        { options: ['A', 'B'] },
    ])
        assert.equal(parse({ ...mcq, ...item }), undefined);
    assert.equal(parsePractice(t, 'mcq', '', 'No question', 'a'), undefined);
    assert.equal(parse(mcq).correct, 2);
});
test('mistakes return tomorrow, then after 3 and 7 days, and a second miss resets the gap', () => {
    const c = parse(mcq);
    const retry = (card, i, date) => grade({ ...card, chosen: -1 }, i, date);
    const miss = grade(c, 0, '2026-12-31');
    assert.equal(miss.due, '2027-01-01');
    assert.equal(grade(miss, 2, '2026-12-31'), miss);
    const saved = schema.parse(JSON.parse(JSON.stringify({ ...initial, cards: [miss] }))).cards[0];
    const one = retry(saved, 2, saved.due);
    assert.equal(one.due, '2027-01-04');
    assert.equal(retry(one, 3, one.due).due, '2027-01-05');
    const two = retry(one, 2, one.due);
    assert.equal(two.due, '2027-01-11');
    assert.equal(retry(two, 2, two.due).due, undefined);
    assert.equal(grade(c, 2, '2026-12-31').due, undefined);
});
test('AI can select only an indexed reference and cannot substitute a fake question or year', () => {
    const value = JSON.stringify({ index: 0, source: '2034', question: 'Fake', why: 'Relevance' });
    const card = parsePractice(t, 'paper', '', value, 'test');
    assert.equal(card.source, examTopics(t)[0].source);
    assert.doesNotMatch(card.question, /Fake/);
    assert.equal(parsePractice(t, 'paper', '', '{"index":45,"why":"Anything"}', 'test'), undefined);
    assert.match(
        practicePrompt(t, 'ask', 'Collective responsibility', 'Why?', 1),
        /Collective responsibility/,
    );
    assert.equal(practicePrompt(t, 'ask', '', ' ', 0), '');
});
test('the week projects future pages around rest days without completing a task', () => {
    const day = '2026-12-28',
        s = { ...initial, days: { [day]: 0 } };
    const forecast = projectWeek(s, day, 0);
    assert.equal(forecast.length, 7);
    assert.equal(forecast[0].reading, undefined);
    assert.equal(forecast[1].reading.topic.subject, 'Western Philosophy');
    assert.equal(forecast[5].reading.from, forecast[1].reading.through + 1);
    assert.notEqual(forecast[2].reading.topic.id, forecast[4].reading.topic.id);
    assert.equal(s.journal.length, 0);
    assert.equal(s.turn, 0);
});
test('combining two devices keeps both drafts, the longer timer and any text only one of them has', () => {
    const d = createDraft(initial, t, 90);
    const a = { ...initial, drafts: [{ ...d, seconds: [123, 0, 0] }] };
    const b = {
        ...initial,
        drafts: [{ ...d, seconds: [60, 40, 0] }, createDraft(initial, book(initial, 'History')[0], 90)],
    };
    const result = combine(initial, a, b);
    assert.equal(result.drafts.length, 2);
    assert.deepEqual(result.drafts[0].seconds, [123, 40, 0]);
    b.drafts[0].recall = 'New text';
    a.drafts[0].answer = 'Written on the phone';
    const both = combine({ ...initial, drafts: [d] }, a, b).drafts[0];
    assert.equal(both.recall, 'New text');
    assert.equal(both.answer, 'Written on the phone');
    // Without the plan both started from, a text is still never emptied.
    assert.equal(combine(undefined, a, b).drafts[0].answer, 'Written on the phone');
});
test('only validated priority lists can set a study focus', () => {
    const rows = [1, 2, 3].map((i) => ({ topic: 'Topic ' + i, reason: 'Foundation', cue: 'Why?' }));
    assert.deepEqual(parsePriorities(JSON.stringify(rows)), rows);
    assert.equal(parsePriorities('unexpected text'), undefined);
    assert.equal(parsePriorities(JSON.stringify(rows.slice(1))), undefined);
});

test('same-day practice keeps tomorrow’s review and a retry preserves the written answer', () => {
    const c = grade(parse(mcq), 0, '2026-12-27');
    const again = grade(retryCard(c), 2, '2026-12-27');
    assert.equal(again.due, '2026-12-28');
    assert.equal(again.streak, 0);
    const essay = parsePractice(t, 'paper', '', '{"index":0,"why":"Applicable"}', 'paper-1');
    const next = retryCard({ ...essay, response: 'My first attempt', original: 'A question' });
    assert.equal(next.previous, 'My first attempt');
    assert.equal(next.original, 'A question');
    assert.equal(next.response, '');
});

test('indirect questions stay available for PYQs without steering the initial reading', () => {
    const greek = book(initial, 'Western Philosophy')[0];
    const suggested = practicePrompt(greek, 'topics', '', '', 0);
    assert.match(suggested, /early Greek thinkers/);
    assert.doesNotMatch(suggested, /Plato|Aristotle/);
    assert.match(practicePrompt(greek, 'paper', 'atomism', '', 0), /Related only .*atomists/);
    const card = parsePractice(greek, 'paper', 'atomism', '{"index":0,"why":"Compare"}', 'q');
    assert.match(card.question, /atomist/);
    assert.doesNotMatch(practicePrompt(greek, 'topics', 'Thales', '', 0), /Chapter goal/);
});

test('selected focus and pinned prompts survive sync without leaking answers into other tools', () => {
    const d = {
        ...createDraft(initial, t, 90),
        cue: 'Who answers to whom?',
        aiFocus: 'Collective responsibility',
        recallProbe: 'Private recall prompt',
        writingProbe: 'Private writing prompt',
    };
    const [stored] = schema.parse({ ...initial, drafts: [d] }).drafts;
    assert.deepEqual(stored, d);
    for (const tool of ['paper', 'mcq', 'ask']) {
        const prompt = practicePrompt(t, tool, studyFocus(stored), 'Why?', 0);
        assert.match(prompt, /Topic: Collective responsibility/);
        assert.doesNotMatch(prompt, /Private/);
    }
    assert.equal(studyFocus({ ...d, aiFocus: undefined }), d.cue);
});

test('weekly review counts combine written reviews and mistakes without double-counting retries', () => {
    const day = '2026-12-27';
    const miss = grade(parse(mcq), 0, day);
    const study = finish(initial, createDraft(initial, t, 90), day, 'hard', 'Explain.');
    const state = { ...initial, ...study, cards: [miss, { ...parse(mcq), id: 'fresh' }] };
    assert.deepEqual(
        [...scheduledReviews(state, day)],
        [
            ['2026-12-28', 2],
            [day, 1],
        ],
    );
    assert.equal(scheduledReviews({ ...state, cards: [retryCard(miss)] }, '2026-12-29').get('2026-12-29'), 2);
    assert.equal(scheduledReviews({ ...initial, cards: [grade(parse(mcq), 2, day)] }, day).size, 0);
});
