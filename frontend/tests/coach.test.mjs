import assert from 'node:assert/strict';
import { test } from 'node:test';
import { build } from 'esbuild';

const { outputFiles } = await build({
    stdin: {
        contents: `
    export * from './src/study/exam';
    export * from './src/study/model';
    export {coachPrompt, drillPrompt} from './src/study/Coach';
    `,
        resolveDir: process.cwd(),
    },
    platform: 'node',
    bundle: true,
    write: false,
    format: 'esm',
});
const {
    drillPrompt,
    exercise,
    examTopics,
    coachPrompt,
    started,
    book,
    createDraft,
    initial,
    subjects,
    schema,
    finish,
    reviews,
} = await import('data:text/javascript;base64,' + Buffer.from(outputFiles[0].contents).toString('base64'));
const chapter = book(initial, 'Western Philosophy')[1];
const draft = createDraft(initial, chapter, 90);

test('chapter mapping stays inside the indexed subject and links individual papers', () => {
    const mapped = subjects.flatMap((s) => book(initial, s)).filter((t) => examTopics(t).length);
    for (const s of subjects)
        assert.ok(
            mapped.some((t) => t.subject === s),
            s,
        );
    for (const s of ['Indian Philosophy', 'Geography'])
        assert.ok(book(initial, s).every((t) => examTopics(t).length));
    assert.ok(examTopics(book(initial, 'Western Philosophy')[0]).every((x) => x.related));
    for (const t of mapped) {
        const items = examTopics(t);
        assert.equal(new Set(items.map((x) => x.source)).size, items.length);
        for (const item of items) {
            assert.match(item.source, /^20\d\d · (GS I+V?|Philosophy I) · Q\d/);
            assert.match(item.url, /^https:\/\/.+#page=\d+$/);
            assert.ok(item.cue.endsWith('?') && item.cue.length <= 500);
        }
    }
    console.log(mapped.length + ' mapped chapters and practice topics');
});
test('imported Geography matches a known title only, independent of page number', () => {
    const geo = { ...chapter, subject: 'Geography', chapter: '2. Plate tectonics' };
    assert.match(examTopics(geo)[0].source, /2025 · GS I · Q16/);
    assert.deepEqual(examTopics({ ...geo, chapter: '2. Wind' }), []);
    assert.deepEqual(examTopics({ ...geo, chapter: 'constructor' }), []);
    assert.match(
        coachPrompt({ ...draft, topic: { ...geo, chapter: 'Wind' } }, 90, 'plan'),
        /No past paper mapped/,
    );
});
test('choosing a past topic carries original practice through recall, writing, journal and revision', () => {
    const item = examTopics(chapter)[0];
    const work = { ...draft, cue: item.cue };
    assert.equal(started(draft), false);
    assert.equal(started(work), true);
    const guide = exercise(chapter, work.from, item.cue);
    assert.equal(guide.question, item.cue);
    assert.ok(guide.apply.startsWith(item.cue));
    assert.equal(guide.selected, item);
    const state = schema.parse({
        ...initial,
        ...finish(initial, work, '2026-12-26', 'hard', guide.question),
    });
    const entry = reviews(state)[0].entry;
    assert.equal(exercise(entry.topic, entry.from, entry.question).apply, guide.apply);
    assert.equal(exercise(chapter, 31, 'My own prompt').selected, undefined);
});
test('reading plan includes time and sourced angles without silently sending past work', () => {
    const text = coachPrompt(
        {
            ...draft,
            recall: 'private recall',
            answer: 'private answer',
            correction: 'private correction',
            note: 'private notes',
        },
        30,
        'plan',
    );
    assert.match(text, /20 minutes allocated/);
    assert.match(text, /2024 · Philosophy I · Q1\(a\)/);
    assert.doesNotMatch(text, /private/);
    assert.match(coachPrompt(draft, 90, 'plan', '', 'opt-in correction'), /opt-in correction/);
    assert.equal(coachPrompt(draft, 90, 'ask', '  '), '');
});
test('a hint hides the draft, a probe gets recall only and gap analysis gets the answer only', () => {
    const d = { ...draft, step: 1, recall: 'recall marker', answer: 'answer marker' };
    assert.doesNotMatch(coachPrompt(d, 90, 'hint'), /marker/);
    const probe = coachPrompt(d, 90, 'probe');
    assert.match(probe, /recall marker/);
    assert.doesNotMatch(probe, /answer marker/);
    const gap = coachPrompt({ ...d, step: 2 }, 90, 'gap');
    assert.match(gap, /answer marker/);
    assert.doesNotMatch(gap, /recall marker/);
});

test('the repeat exercise uses a correction only if explicitly included', () => {
    const sample = {
        topic: chapter,
        question: 'Earlier question',
        recall: 'Private recall',
        correction: 'Private correction',
        practice: false,
    };
    assert.doesNotMatch(drillPrompt(sample), /Private/);
    const text = drillPrompt(sample, sample.correction);
    assert.match(text, /Private correction/);
    assert.match(text, /No solution/);
    assert.doesNotMatch(text, /Private recall/);
});
