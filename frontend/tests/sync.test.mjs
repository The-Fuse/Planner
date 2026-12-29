import { test, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { build } from 'esbuild';
import { webcrypto } from 'node:crypto';

const { outputFiles } = await build({
    entryPoints: ['src/study/sync.ts'],
    platform: 'node',
    bundle: true,
    write: false,
    format: 'esm',
});
const { StudySync, keepCopy, lastCopy } = await import(
    'data:text/javascript;base64,' + Buffer.from(outputFiles[0].contents).toString('base64')
);
const original = globalThis.fetch;
const cache = new Map();
let db, online;
beforeEach(() => {
    if (!globalThis.crypto) globalThis.crypto = webcrypto;
    cache.clear();
    Object.defineProperty(globalThis, 'localStorage', {
        configurable: true,
        value: {
            getItem: (k) => cache.get(k) ?? null,
            setItem: (k, v) => cache.set(k, v),
            removeItem: (k) => cache.delete(k),
        },
    });
    online = true;
    db = { revision: 0, state: null };
    globalThis.fetch = async (url, options) => {
        if (!online) throw Error('offline');
        if (options.method === 'GET') return Response.json(db);
        const { revision, state } = JSON.parse(options.body);
        if (revision !== db.revision) return new Response('', { status: 409 });
        db = { revision: revision + 1, state };
        return Response.json({ revision: db.revision });
    };
});
afterEach(() => {
    globalThis.fetch = original;
});
test('migrate a previous browser plan once and remove the sent copy', async () => {
    const client = new StudySync('/api/study');
    cache.set('planner-study-v1', JSON.stringify({ ...client.snapshot().s, weekend: 120 }));
    await client.refresh();
    await client.flush();
    assert.equal(db.state.weekend, 120);
    assert.equal(cache.size, 0);
    cache.set('planner-study-v1', JSON.stringify({ ...db.state, weekend: 0 }));
    const second = new StudySync('/api/study');
    await second.refresh();
    assert.equal(second.snapshot().s.weekend, 120);
    assert.equal(db.revision, 1);
});
test('a second client receives progress and stale changes cannot overwrite it', async () => {
    const a = new StudySync('/api/study'),
        b = new StudySync('/api/study');
    await Promise.all([a.refresh(), b.refresh()]);
    a.update({ weekday: 60 });
    await a.flush();
    await b.refresh();
    assert.equal(b.snapshot().s.weekday, 60);
    b.update({ weekend: 30 });
    await b.flush();
    a.update({ weekday: 15 });
    await a.flush();
    await a.flush();
    assert.equal(a.snapshot().status, 'synced');
    assert.equal(db.state.weekend, 30);
    assert.equal(db.state.weekday, 15);
});
test('offline writes are retried after a reload and cleared after acknowledgement', async () => {
    const a = new StudySync('/api/study');
    await a.refresh();
    online = false;
    a.update({ weekend: 15 });
    await a.flush();
    assert.equal(a.snapshot().status, 'offline');
    assert.equal(cache.size, 1);
    online = true;
    const b = new StudySync('/api/study');
    await b.refresh();
    assert.equal(db.state.weekend, 15);
    assert.equal(b.snapshot().status, 'synced');
    assert.equal(cache.size, 0);
});
test('an edit during a pending save uses the acknowledged revision', async () => {
    const a = new StudySync('/api/study');
    await a.refresh();
    a.update({ weekday: 15 });
    const write = a.flush();
    a.update({ weekend: 60 });
    await write;
    await a.flush();
    assert.equal(db.revision, 2);
    assert.equal(db.state.weekday, 15);
    assert.equal(db.state.weekend, 60);
    assert.equal(cache.size, 0);
});
test('older server responses never replace an in-progress answer', async () => {
    const a = new StudySync('/api/study');
    await a.refresh();
    const read = a.refresh();
    a.update({ weekend: 45 });
    await read;
    await a.flush();
    assert.equal(db.state.weekend, 45);
});
test('identical writes from two tabs reconcile without replacing newer work', async () => {
    const a = new StudySync('/api/study'),
        b = new StudySync('/api/study');
    await Promise.all([a.refresh(), b.refresh()]);
    a.update({ weekday: 60 });
    b.update({ weekday: 60 });
    await a.flush();
    await b.flush();
    assert.equal(b.snapshot().status, 'synced');
    assert.equal(cache.size, 0);
    a.update({ weekday: 45 });
    await a.flush();
    b.update({ weekday: 30 });
    await b.flush();
    await b.flush();
    assert.equal(db.state.weekday, 30); // the later word
});
test('notes from two devices are both kept, and a removed one stays removed', async () => {
    const topic = { id: 'Polity/1/One', subject: 'Polity', chapter: '1. One', start: 1, end: 9, hardness: 1, starter: false };
    const note = (text) => ({ topic, date: '2026-12-29', title: 'N', text });
    const a = new StudySync('/api/study');
    await a.refresh();
    a.update({ notes: [note('old'), note('gone')] });
    await a.flush();
    const b = new StudySync('/api/study');
    await b.refresh();
    a.update({ notes: [note('from a'), note('old')] });
    await a.flush();
    online = false;
    b.update({ notes: [note('from b'), note('old'), note('gone')], days: { '2026-12-30': 60 } });
    await b.flush();
    online = true;
    const later = new StudySync('/api/study'); // the page was closed before it could save
    await later.refresh();
    await later.flush();
    assert.deepEqual(db.state.notes.map((n) => n.text), ['from a', 'from b', 'old']);
    assert.deepEqual(db.state.days, { '2026-12-30': 60 });
    assert.equal(later.snapshot().status, 'synced');
    assert.equal(cache.size, 0);
});

test('the next open starts on the last plan, which cannot be changed until the server answers', async () => {
    const a = new StudySync('/api/study');
    keepCopy(a);
    await a.refresh();
    a.update({ weekday: 90 });
    await a.flush();
    db = { revision: db.revision + 1, state: { ...db.state, weekday: 45 } }; // another device since
    const b = new StudySync('/api/study', lastCopy());
    keepCopy(b);
    assert.equal(b.snapshot().s.weekday, 90);
    assert.equal(b.snapshot().ready, false);
    b.update({ weekday: 10 });
    await b.flush();
    assert.equal(db.state.weekday, 45);
    await b.refresh();
    assert.equal(b.snapshot().s.weekday, 45);
    assert.equal(b.snapshot().ready, true);
    assert.equal(lastCopy().weekday, 45);
});
test('the copy shows unsent edits, survives being offline and goes when the key is refused', async () => {
    const a = new StudySync('/api/study');
    keepCopy(a);
    await a.refresh();
    online = false;
    a.update({ weekend: 15 });
    await a.flush();
    assert.equal(lastCopy().weekend, 15);
    const b = new StudySync('/api/study', lastCopy());
    keepCopy(b);
    await b.refresh();
    assert.equal(b.snapshot().status, 'offline');
    assert.equal(b.snapshot().s.weekend, 15);
    online = true;
    await b.refresh();
    assert.equal(db.state.weekend, 15);
    globalThis.fetch = async () => new Response('', { status: 401 });
    const c = new StudySync('/api/study', lastCopy());
    keepCopy(c);
    await c.refresh();
    assert.equal(c.snapshot().status, 'locked');
    assert.equal(lastCopy(), undefined);
    cache.set('planner-copy-v1', '{broken');
    assert.equal(lastCopy(), undefined);
});
