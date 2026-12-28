import { test } from 'node:test';
import assert from 'node:assert/strict';
import { build } from 'esbuild';
const { outputFiles } = await build({
    entryPoints: ['src/study/live.ts'],
    bundle: true,
    write: false,
    format: 'esm',
});
const { soFar, readLive } = await import(
    'data:text/javascript;base64,' + Buffer.from(outputFiles[0].contents).toString('base64')
);

test('half-written JSON always reads, and only finished items show', () => {
    const list = JSON.stringify([
        { question: 'A, "quoted" [x]?', options: ['1', '2'], source: 'Original' },
        { question: 'B', options: ['}', ']'], source: 'Original' },
    ]);
    const seen = new Set();
    for (let i = 1; i <= list.length; i++) {
        const rows = JSON.parse(soFar(list.slice(0, i)));
        rows.forEach((r) => assert.equal(r.source, 'Original'));
        seen.add(rows.length);
    }
    assert.deepEqual([...seen], [0, 1, 2]);
    const check = JSON.stringify({ marks: 4.5, verdict: 'ok', points: [{ point: 'p', status: 'missing' }], summary: ['a', 'b'] });
    for (let i = 1; i <= check.length; i++) {
        const e = JSON.parse(soFar(check.slice(0, i)));
        if ('marks' in e) assert.equal(e.marks, 4.5);
        (e.points ?? []).forEach((p) => assert.equal(p.status, 'missing'));
    }
    assert.deepEqual(JSON.parse(soFar('```json\n' + check + '\n```')), JSON.parse(check));
    assert.equal(soFar('Thinking'), '');
});

const body = (...chunks) =>
    new ReadableStream({
        start(c) {
            chunks.forEach((x) => c.enqueue(x));
            c.close();
        },
    });
const bytes = (text) => new TextEncoder().encode(text);

test('a live reply survives split lines and split characters', async () => {
    const all = bytes('{"model":"M"}\n{"text":"Nyāya "}\n{"text":"है"}\n{"done":true}\n');
    for (const cut of [5, 25, 40, 47]) {
        const heard = [];
        const reply = await readLive(body(all.slice(0, cut), all.slice(cut)), (t) => heard.push(t));
        assert.deepEqual(reply, { feedback: 'Nyāya है', model: 'M' });
    }
});
test('a reply that stops early or fails is an error, never a short answer', async () => {
    await assert.rejects(readLive(body(bytes('{"text":"Half"}\n')), () => {}), /stopped before finishing/);
    await assert.rejects(readLive(body(bytes('{"text":"Half"}\n{"error":"Limit reached"}\n')), () => {}), /Limit reached/);
});
