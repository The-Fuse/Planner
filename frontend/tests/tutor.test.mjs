import assert from 'node:assert/strict';
import { test } from 'node:test';
import { build } from 'esbuild';

const { outputFiles } = await build({
    entryPoints: ['src/study/Tutor.tsx'],
    platform: 'node',
    bundle: true,
    write: false,
    format: 'esm',
});
const { tutorPrompt } = await import(
    'data:text/javascript;base64,' + Buffer.from(outputFiles[0].contents).toString('base64')
);
const attempt = {
    topic: { subject: 'Geography', chapter: 'Plate Tectonics' },
    question: 'Why do plates move?',
    response: 'Slab pull is one force.',
    mains: false,
    note: 'Unrelated private note',
    journal: ['Private entry'],
};

test('a tutor prompt requires an attempt and includes only the current exercise', () => {
    assert.equal(tutorPrompt({ ...attempt, response: '  ' }), '');
    const text = tutorPrompt(attempt);
    assert.ok(text.includes(attempt.question) && text.includes(attempt.response));
    assert.match(text, /diagram/);
    assert.doesNotMatch(text, /private/i);
});
test('Philosophy Mains prompts ask for a critique of reasoning and question demand', () => {
    const text = tutorPrompt({
        ...attempt,
        mains: true,
        topic: { subject: 'Indian Philosophy', chapter: 'Nyaya' },
    });
    assert.match(text, /premise/);
    assert.match(text, /question demands/);
    assert.doesNotMatch(text, /diagram/);
});
