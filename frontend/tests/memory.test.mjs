import { test } from 'node:test';
import assert from 'node:assert/strict';
import { build } from 'esbuild';
const { outputFiles } = await build({
    stdin: {
        contents: `export * from './src/study/model'; export * from './src/study/memory';
            export * from './src/study/learning'; export * from './src/study/practice';`,
        resolveDir: process.cwd(),
    },
    platform: 'node',
    bundle: true,
    write: false,
    format: 'esm',
});
const m = await import('data:text/javascript;base64,' + Buffer.from(outputFiles[0].contents).toString('base64'));
const { initial, book, createDraft, finish, held, reviews, chapterAsk, recalled } = m;
const day = '2026-12-28';
const [first, second] = book(initial, 'History');
const read = (s, topic, from, through, date, correction = '') => ({
    ...s,
    ...finish(s, { ...createDraft(s, topic, 60), from, through, correction }, date, 'good', 'Why?'),
});
const grip = (s, on = day) => held(s, 'History', on)[0].grip;

test('a chapter is new until read, fresh until its review date, then fading', () => {
    assert.equal(grip(initial), 'new');
    const half = read(initial, first, first.start, first.start + 1, day);
    assert.equal(grip(half), 'new');
    const done = read(initial, first, first.start, first.end, day);
    assert.equal(grip(done), 'fresh');
    assert.equal(grip(done, '2026-12-30'), 'fresh');
    assert.equal(grip(done, '2026-12-31'), 'fading');
});
test('recalling a whole chapter refreshes every sitting it was read in', () => {
    let s = read(initial, first, first.start, first.start + 1, '2026-12-20');
    s = read(s, first, first.start + 2, first.end, '2026-12-21');
    s = read(s, second, second.start, second.end, '2026-12-21');
    assert.equal(grip(s), 'fading');
    const after = { ...s, ...recalled(s, first, day, true) };
    assert.equal(grip(after), 'fresh');
    assert.equal(held(after, 'History', day)[1].grip, 'fading');
    // An ordinary question still counts for its own pages only.
    const one = { ...s, ...finish(s, { ...createDraft(s, first, 5), from: first.start }, day, 'good', 'Why?', true) };
    assert.equal(reviews(one).filter((r) => r.entry.topic.id === first.id && r.state.due <= day).length, 1);
});
test('recalling notes is saved but never moves the day’s own revision', () => {
    const s = { ...initial, revise: ['Polity', 'Economy'] };
    const other = book(s, 'Polity')[9];
    const next = m.schema.parse({ ...s, ...recalled(s, other, day, false) });
    assert.equal(next.journal[0].question, chapterAsk);
    assert.equal(next.journal[0].fromNotes, true);
    assert.equal(m.revision(next, day).topic.id, m.revision(s, day).topic.id);
    assert.deepEqual(m.revision(next, day).done, [false, false, false, false]);
    assert.equal(m.askedToday(next, day), 0);
    assert.equal(m.weeklyItems(next, day).length, 0);
});
test('notes keep their order, drop repeats and set a saved question apart', () => {
    let s = read(initial, first, first.start, first.end, '2026-12-20', '- Led by Sidhu\nKanhu too');
    s = { ...s, ...recalled(s, first, day, true) }; // carries the note forward
    const text = 'Who led it?\n\nA. One\n\nB. Two\n\nC. Three\n\nD. Four\n\nAnswer · Two\n\nBecause.\n\n2019';
    s = {
        ...s,
        notes: [
            { topic: first, date: day, title: 'In short · x', text: 'Short.' },
            { topic: first, date: day, title: 'Prelims · x', text },
        ],
    };
    const [group, ...rest] = m.subjectNotes(s, 'History');
    assert.equal(rest.length, 0);
    assert.deepEqual(group.notes.map((n) => n.text), ['Led by Sidhu', 'Kanhu too', 'Two', 'Short.']);
    assert.equal(m.cue(group.notes[2]), 'Who led it?');
    assert.equal(group.notes[3].title, undefined); // a summary reads like any other note
    assert.equal(m.cue({ id: 'x', text: '- **Scarcity** forces a choice' }), 'Scarcity forces\u00a0…');
    assert.equal(m.cue({ id: '', text: 'The Prime Minister is the real head.' }), 'The Prime Minister\u00a0…');
    assert.equal(m.cue({ id: '', text: 'Sovereignty' }), '…');
});
test('a missed question leaves after three right answers on its own days', () => {
    const card = {
        id: 'q', topic: first, kind: 'mcq', focus: '', question: 'Q', options: ['a', 'b', 'c', 'd'],
        correct: 1, why: 'w', source: '', response: '', chosen: -1, misses: 0, streak: 0,
    };
    const again = (c, i, on) => m.grade(m.retryCard(c), i, on);
    const list = (c, on) => m.mistakes({ ...initial, cards: [c] }, on, 'History').length;
    let c = m.grade(card, 0, day);
    assert.equal(list(c, day), 1);
    c = again(c, 1, day); // the same day proves nothing
    assert.equal(c.streak, 0);
    for (const on of ['2026-12-29', '2027-01-01', '2027-01-08']) {
        assert.equal(c.due, on);
        c = again(c, 1, on);
    }
    assert.equal(c.streak, m.learned);
    assert.equal(list(c, '2027-01-08'), 0);
    assert.equal(m.returns('2026-12-29', day), 'tomorrow');
    assert.equal(m.returns('2026-12-31', day), 'in 3 days');
});

test('a saved idea keeps its drawing beside its words', () => {
    const idea = '{"idea":"Seeing is enough."}';
    const s = { ...initial, notes: [{ topic: first, date: day, title: 'Why?', text: 'Seeing', idea }] };
    assert.deepEqual(m.chapterNotes(s, first), [{ id: 'saved/0', title: 'Why?', text: 'Seeing', idea }]);
});
test('deleting a note removes only that note, and a carried line never returns', () => {
    let s = read(initial, first, first.start, first.end, '2026-12-20', '- Led by Sidhu\nKanhu too');
    s = { ...s, ...recalled(s, first, day, true) };
    s = { ...s, notes: ['New', 'Old'].map((text) => ({ topic: first, date: day, title: m.picked, text })) };
    const texts = () => m.chapterNotes(s, first).map((n) => n.text);
    const cut = (text) => (s = { ...s, ...m.withoutNote(s, first, m.chapterNotes(s, first).find((n) => n.text === text).id) });
    assert.deepEqual(texts(), ['Led by Sidhu', 'Kanhu too', 'Old', 'New']);
    cut('Old');
    assert.deepEqual(texts(), ['Led by Sidhu', 'Kanhu too', 'New']);
    cut('Led by Sidhu');
    assert.deepEqual(texts(), ['Kanhu too', 'New']);
    s = { ...s, ...recalled(s, first, day, true) };
    assert.deepEqual(texts(), ['Kanhu too', 'New']);
});
test('a piece cut from an explanation is a plain note, with no title', () => {
    const s = { ...initial, notes: [{ topic: first, date: day, title: m.picked, text: 'One line\nAnother' }] };
    assert.deepEqual(m.chapterNotes(s, first), [{ id: 'saved/0', title: undefined, text: 'One line\nAnother' }]);
});
