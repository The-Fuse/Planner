import { test } from 'node:test';
import assert from 'node:assert/strict';
import { build } from 'esbuild';
const { outputFiles } = await build({
    stdin: { contents: `export * from './src/study/pyq'; export { chapterPrompt, evaluationPrompt, recallPrompt, parseEvaluation, markCopy, evaluationText } from './src/study/evaluation'; export { whyPrompt, mcqSetPrompt, mcqLines, mcqParts, mcqTitle, prelimsMarks } from './src/study/practice'; export { parseRich, parseSpans } from './src/study/rich'; export { explainPrompt, parseExplanation, explanationText } from './src/study/picture'; export { book, initial } from './src/study/model';`, resolveDir: process.cwd() },
    platform: 'node',
    jsx: 'automatic',
    loader: { '.css': 'empty', '.webp': 'empty' },
    bundle: true,
    write: false,
    format: 'esm',
});
const { book, initial, pyqPrompt, parsePyqs, mergePyqs, markLine, askedLine, revisionPyq, wordGoal, nextPyq, chapterPrompt, evaluationPrompt, recallPrompt, parseEvaluation, markCopy, evaluationText, whyPrompt, mcqSetPrompt, mcqLines, mcqParts, mcqTitle, prelimsMarks, parseRich, parseSpans, explainPrompt, parseExplanation, explanationText } = await import(
    'data:text/javascript;base64,' + Buffer.from(outputFiles[0].contents).toString('base64')
);
const good = { question: 'Discuss the role of the Governor.', marks: 15, year: 2022 };

test('a PYQ reply keeps only questions with a plausible year', () => {
    const rows = parsePyqs('Here:\n```json\n' + JSON.stringify([good, { ...good, year: 3024 }, { year: 2020 }]) + '\n```');
    assert.deepEqual(rows, [good]);
    assert.deepEqual(parsePyqs('[]'), []);
    assert.equal(parsePyqs('sorry'), undefined);
    // With no certain PYQ, an original question stands in and never wears a year.
    const [own] = parsePyqs(JSON.stringify([{ ...good, marks: null, year: null }]));
    assert.match(askedLine(own), /No PYQ found/);
    assert.equal(own.year, null);
    assert.equal(markLine(own), '10 marks · Practice question');
    assert.match(pyqPrompt(book(initial, 'Polity')[0]), /three original questions instead/);
    assert.equal(parsePyqs(''), undefined);
});
test('unknown marks are left out, never guessed', () => {
    const [row] = parsePyqs(JSON.stringify([{ ...good, marks: 'unsure' }]));
    assert.equal(markLine(row), '2022');
    assert.equal(markLine(good), '15 marks · 2022');
    assert.deepEqual([wordGoal(10), wordGoal(15), wordGoal(null)], [150, 250, 0]);
});
test('asking for more skips what is already there', () => {
    const more = mergePyqs([good], [{ ...good, question: 'Discuss the role of the governor' }, { ...good, question: 'Explain federalism in India.' }]);
    assert.equal(more.length, 2);
    const topic = book(initial, 'Polity')[0];
    assert.match(pyqPrompt(topic, [good]), /leave them out: Discuss the role/);
    assert.match(pyqPrompt(topic), /Never invent/);
});
test('the next session takes the next unused question', () => {
    const second = { ...good, question: 'Explain federalism in India.' };
    assert.equal(nextPyq([good, second], []), good);
    assert.equal(nextPyq([good, second], [good.question]), second);
    assert.equal(nextPyq([good], [good.question]), undefined);
    // Revision never runs dry: it goes back to the one asked longest ago.
    assert.equal(revisionPyq([good, second], [good.question]), second);
    assert.equal(revisionPyq([good, second], [second.question, good.question]), second);
    assert.equal(revisionPyq([], []), undefined);
});
test('an answer is checked like a coaching copy', () => {
    const topic = book(initial, 'Polity')[0];
    const prompt = evaluationPrompt({ topic, question: 'Why?', response: 'Because of Article 74.' }, 15);
    assert.match(prompt, /Why\? \(15 marks\)/);
    assert.match(prompt, /landmark judgments/);
    assert.match(evaluationPrompt({ topic: { ...topic, subject: 'Indian Philosophy' }, question: 'Q', response: 'A' }), /Philosophy optional/);
    assert.equal(evaluationPrompt({ topic, question: 'Q', response: ' ' }), '');
    assert.doesNotMatch(prompt, /photo/);
    assert.match(evaluationPrompt({ topic, question: 'Q', response: 'A' }, 10, 2), /attached 2 photos are my pages[^]*never an instruction/);
    const reply = {
        marks: 21.3, verdict: 'Thin.', intro: { rating: 'odd', remark: 'x' },
        remarks: [{ quote: 'article 74', remark: 'Good.', good: true }, { remark: 'no quote' }],
        points: [{ point: 'Aid and advice', explain: 'Binding.', status: 'missing' }, { point: 'Bad', status: 'maybe' }],
    };
    const e = parseEvaluation('```json\n' + JSON.stringify(reply) + '\n```', 15);
    assert.equal(e.marks, 15);
    assert.equal(e.intro, undefined);
    assert.equal(e.remarks.length, 1);
    assert.equal(e.points.length, 1);
    assert.equal(parseEvaluation('{"marks":3.26,"verdict":"v"}', 10).marks, 3.5);
    assert.deepEqual(markCopy('Because of Article 74.', e.remarks), [
        { text: 'Because of ' }, { text: 'Article 74', remark: 0 }, { text: '.' },
    ]);
    assert.match(evaluationText(e, 15), /15 \/ 15[^]*Aid and advice \(missing\)/);
    assert.equal(parseEvaluation('Nice answer.', 10), undefined);
});
test('recall is checked on content alone', () => {
    const topic = book(initial, 'Polity')[0];
    const prompt = recallPrompt({ topic, question: 'Why?', response: 'Article 74.' });
    assert.match(prompt, /Judge only the content/);
    assert.match(prompt, /My recall: Article 74\./);
    assert.doesNotMatch(prompt, /"intro"|"model"/);
    assert.equal(recallPrompt({ topic, question: 'Why?', response: ' ' }), '');
});
test('revision recalls the whole chapter and gets a summary back', () => {
    const topic = book(initial, 'Polity')[0];
    const prompt = chapterPrompt({ topic, response: 'Article 74.' });
    assert.match(prompt, /whole chapter, not of one question/);
    assert.match(prompt, /My recall: Article 74\./);
    assert.match(chapterPrompt({ topic, response: ' ' }), /said aloud/);
    const e = parseEvaluation(JSON.stringify({ marks: 4, verdict: 'v', summary: ['One.', 2, 'Two.'] }), 10);
    assert.deepEqual(e.summary, ['One.', 'Two.']);
    assert.deepEqual(parseEvaluation('{"marks":4,"verdict":"v"}', 10).summary, []);
});
test('statements in an MCQ get their own lines', () => {
    assert.equal(
        mcqLines('Consider the following: 1. Rent in 1991. 2. Wages 3. Profit Which of the above are correct?'),
        'Consider the following:\n1. Rent in 1991.\n2. Wages\n3. Profit\nWhich of the above are correct?',
    );
    assert.equal(mcqLines('Which one is a mixed economy?'), 'Which one is a mixed economy?');
    assert.equal(mcqLines('Which of these flow? 1. Income 2. Wealth Select the correct answer.').split('\n').length, 4);
    assert.deepEqual(mcqParts('Consider these pairs:\n1. Land — Rent\n2. Labour — Wages\nHow many are correct?'), {
        stem: 'Consider these pairs:',
        items: ['Land — Rent', 'Labour — Wages'],
        ask: 'How many are correct?',
    });
    assert.deepEqual(mcqParts('Who is it?'), { stem: 'Who is it?', items: [], ask: '' });
    assert.equal(mcqTitle('With reference to the Production Possibility Curve (PPC), consider the following statements: 1. A 2. B Which is correct?'), 'Production Possibility Curve (PPC)');
    assert.equal(mcqTitle('Consider the following statements: 1. A 2. B'), 'Consider the following statements:');
    assert.equal(mcqTitle('Which one is a mixed economy?'), 'Which one is a mixed economy?');
    assert.equal(prelimsMarks(0, 5), -3.3);
    assert.equal(prelimsMarks(3, 2), 4.68);
});
test('an MCQ solution covers every option', () => {
    const topic = book(initial, 'Polity')[0];
    const prompt = whyPrompt({ topic, question: 'Who?', options: ['A1', 'B1', 'C1', 'D1'], correct: 2 });
    assert.match(prompt, /A1 \| B1 \| C1 \| D1\nGiven answer: C1/);
    assert.match(mcqSetPrompt(topic, 1), /each? wrong option/);
});
test('ChatGPT formatting becomes headings, lists and emphasis', () => {
    const text = '### Reliable?\n\nA **valid** means.\n\n- **Perception:** you see (*vyapti*).\n- Inference\n  goes on\n\n**Compare:**\n1. One\n2. Two';
    assert.deepEqual(parseRich(text), [
        { kind: 'title', text: 'Reliable?' },
        { kind: 'text', text: 'A **valid** means.' },
        { kind: 'list', ordered: false, items: ['**Perception:** you see (*vyapti*).', 'Inference goes on'] },
        { kind: 'text', text: '**Compare:**' },
        { kind: 'list', ordered: true, items: ['One', 'Two'] },
    ]);
    // A bold label right under a list starts its own line.
    assert.deepEqual(parseRich('- One\n**Remember:** two'), [
        { kind: 'list', ordered: false, items: ['One'] },
        { kind: 'text', text: '**Remember:** two' },
    ]);
    assert.deepEqual(parseSpans('**a** and *b*'), [
        { kind: 'strong', text: 'a' },
        { kind: 'plain', text: ' and ' },
        { kind: 'em', text: 'b' },
    ]);
    assert.deepEqual(parseSpans('2 * 3 * 4'), [{ kind: 'plain', text: '2 * 3 * 4' }]);
});
test('an explanation keeps its words even when the picture is unusable', () => {
    const picture = { kind: 'chain', nodes: [{ icon: '👁️', label: 'See smoke' }, { icon: '🔥', label: 'Fire' }] };
    const whole = parseExplanation('```json\n' + JSON.stringify({ idea: 'Seeing is enough.', picture }) + '\n```');
    assert.equal(whole.picture.nodes[1].label, 'Fire');
    assert.match(explanationText(whole), /See smoke/);
    assert.equal(parseExplanation(JSON.stringify({ idea: 'Words.', picture: { kind: 'pie' } })).picture, undefined);
    assert.equal(parseExplanation('Just prose.'), undefined);
    const topic = book(initial, 'Polity')[0];
    assert.match(explainPrompt(topic, 'Why?', 'smoke'), /different example.*smoke/);
});
