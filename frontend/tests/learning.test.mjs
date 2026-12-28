import { test } from 'node:test';
import assert from 'node:assert/strict';
import { build } from 'esbuild';
const { outputFiles } = await build({
    stdin: {
        contents: `export * from './src/study/model'; export * from './src/study/learning';
            export * from './src/study/practice';`,
        resolveDir: process.cwd(),
    },
    platform: 'node',
    bundle: true,
    write: false,
    format: 'esm',
});
const {
    schema,
    initial,
    book,
    grade,
    finish,
    withBook,
    understanding,
    weeklyItems,
    variations,
    weeklyPrompt,
    markTest,
    createDraft,
    parsePractice,
} = await import('data:text/javascript;base64,' + Buffer.from(outputFiles[0].contents).toString('base64'));
const day = '2026-12-28';
const chapter = book(initial, 'Western Philosophy')[0];
const draft = {
    ...createDraft(initial, chapter, 90),
    recall: 'unrelated private recall',
    correction: 'Distinguish the premise.',
};
function studied(s = initial, rating = 'hard', date = day) {
    return { ...s, ...finish(s, draft, date, rating, 'Explain nature.', true) };
}
test('old backups remain valid and only selected context goes to the tutor', () => {
    const { passages, assessments, ...old } = initial;
    assert.deepEqual(schema.parse(old), initial);
    const source = {
        id: 'selected',
        topic: chapter,
        text: 'Water is the first principle',
        title: 'Greek thought',
    };
    assert.equal(withBook('Question'), 'Question');
    assert.equal(withBook('', source), '');
    assert.match(withBook('Question', source), /Water is the first principle/);
    assert.throws(() => schema.parse({ ...initial, passages: [{ ...source, text: 'a'.repeat(6001) }] }));
});
test('one section counts once and repeated gaps remain visible after improvement', () => {
    const twice = studied(studied());
    const stats = understanding(twice);
    assert.equal(stats.length, 1);
    assert.equal(stats[0].struggles, 2);
    assert.equal(stats[0].independent, false);
    assert.equal(understanding(studied(twice, 'good'))[0].independent, true);
});
test('seven days include the boundary, skip expired study and use only explicit correction context', () => {
    assert.equal(weeklyItems(studied(initial, 'hard', '2026-12-21'), day).length, 0);
    const items = weeklyItems(studied(initial, 'hard', '2026-12-22'), day);
    assert.equal(items.length, 1);
    assert.match(weeklyPrompt(items), /Distinguish the premise/);
    assert.doesNotMatch(weeklyPrompt(items), /private recall/);
    assert.equal(variations(items, '[]'), undefined);
    assert.equal(variations(items, 'not JSON'), undefined);
    assert.equal(
        variations(items, '["What is the hidden premise?"]')[0].question,
        'What is the hidden premise?',
    );
});
test('test draft survives roundtrip, scoring requires a reveal and preserves rotation', () => {
    const s = studied();
    const items = weeklyItems(s, day);
    const state = schema.parse(JSON.parse(JSON.stringify({ ...s, assessments: [{ started: day, items }] })));
    const q = state.assessments[0].items[0];
    q.answer = 'An argument';
    assert.deepEqual(markTest(state, day, 'good'), {});
    q.revealed = true;
    const scored = { ...state, ...markTest(state, day, 'good') };
    assert.equal(scored.turn, s.turn);
    assert.equal(scored.journal.at(-1).weekly, true);
    assert.equal(weeklyItems(scored, day).length, 1);
    assert.deepEqual(markTest(scored, day, 'good'), {});
});
test('recent missed MCQs come first and cannot replace the chapter recall schedule', () => {
    const card = parsePractice(
        chapter,
        'mcq',
        '',
        JSON.stringify({ question: 'Which option?', options: ['A', 'B', 'C', 'D'], correct: 0, why: 'Key' }),
        'bank1',
    );
    const s = { ...studied(), cards: [grade(card, 2, day)] };
    const items = weeklyItems(s, day);
    assert.equal(items[0].bankId, 'bank1');
    assert.equal(items[0].question.includes('Key'), false);
    assert.equal(items[1].question, 'Explain nature.');
    Object.assign(items[0], { answer: 'Unsure', revealed: true });
    const result = markTest({ ...s, assessments: [{ started: day, items }] }, day, 'again');
    assert.equal(result.cards[0].misses, 2);
    assert.deepEqual(understanding({ ...s, ...result }), understanding(s));
});
