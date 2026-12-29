// Keeps the pictures and code of the current version on the device, so opening the planner does not fetch them again.
// Only files whose name carries a hash are kept: a changed file has a new name. The page and your plan always come fresh.
const store = 'planner-assets-v1';
const hashed = /^\/assets\/(.+)-[0-9a-f]{8}(\.\w+)$/;
const good = (res) => res.ok && !(res.headers.get('content-type') || '').includes('text/html');

async function keep(url) {
    const cache = await caches.open(store);
    const held = await cache.match(url);
    if (held) return held;
    const res = await fetch(url);
    if (good(res)) await cache.put(url, res.clone());
    return res;
}
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()));
self.addEventListener('fetch', (e) => {
    const url = new URL(e.request.url);
    if (e.request.method === 'GET' && url.origin === location.origin && hashed.test(url.pathname))
        e.respondWith(keep(url.pathname));
});
// The page says which files it uses. Keep those, and drop what an older version left behind.
self.addEventListener('message', (e) => {
    const list = Array.isArray(e.data?.keep) ? e.data.keep.filter((x) => hashed.test(x)) : [];
    if (!list.length) return;
    e.waitUntil(
        (async () => {
            await Promise.all(list.map((x) => keep(x).catch(() => undefined)));
            const names = new Set(list.map((x) => x.replace(hashed, '$1$2')));
            const cache = await caches.open(store);
            for (const req of await cache.keys()) {
                const path = new URL(req.url).pathname;
                if (!list.includes(path) && names.has(path.replace(hashed, '$1$2'))) await cache.delete(req);
            }
        })(),
    );
});
