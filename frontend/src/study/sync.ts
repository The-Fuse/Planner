import { State, initial, key, schema } from './model';

type Status = 'loading' | 'synced' | 'saving' | 'offline' | 'locked' | 'invalid' | 'setup';
type Snapshot = { s: State; status: Status; ready: boolean; copy?: boolean };
type Pending = { state: State; revision: number; mutation: string };
const authKey = 'planner-access';
const pendingKey = 'planner-unsent-v1';
const copyKey = 'planner-copy-v1';
const get = (k: string) => {
    try {
        return localStorage.getItem(k);
    } catch {
        return null;
    }
};
function put(k: string, value: string | null): boolean {
    try {
        if (value === null) localStorage.removeItem(k);
        else localStorage.setItem(k, value);
        return true;
    } catch {
        return false; // still save to server
    }
}
// The plan as this device last had it, so the next open starts on it while the server is asked. It is only shown:
// nothing can be changed or saved until the server's plan is in. Edits still unsent count as the latest.
export function lastCopy(): State | undefined {
    for (const k of [pendingKey, copyKey]) {
        try {
            const raw = JSON.parse(get(k) || 'null');
            const found = raw && schema.safeParse(k === pendingKey ? raw.state : raw).data;
            if (found) return found;
        } catch {
            /* an unreadable copy is the same as none */
        }
    }
}
export function keepCopy(sync: StudySync) {
    let kept: State | undefined;
    return sync.subscribe(() => {
        const { s, status, ready } = sync.snapshot();
        if (status === 'locked') {
            kept = undefined;
            put(copyKey, null); // this device may no longer see the plan
        } else if (ready && status === 'synced' && s !== kept) {
            kept = s;
            const text = JSON.stringify(s);
            put(copyKey, null);
            if (text.length < 1500000) put(copyKey, text); // leave room for edits not yet sent
        }
    });
}
export function download(s: State) {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([JSON.stringify(s)], { type: 'application/json' }));
    a.download = 'study-plan-' + new Date().toISOString().slice(0, 10) + '.json';
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}
// Two devices changed the plan. `base` is the plan both started from: what only one of them changed is kept from
// that one, item by item and field by field. Where both changed the same field, the device saving now has the later
// word, except that it never empties a text and a timer never runs back.
const idOf: { [K in keyof State]?: (x: never) => string } = {
    drafts: (x: State['drafts'][number]) => x.topic.id,
    reviewDrafts: (x: State['reviewDrafts'][number]) => x.key,
    cards: (x: State['cards'][number]) => x.id,
    passages: (x: State['passages'][number]) => x.id,
    assessments: (x: State['assessments'][number]) => x.started + x.items[0].question,
    journal: (x: State['journal'][number]) => JSON.stringify(x),
    notes: (x: State['notes'][number]) => JSON.stringify(x),
};
type Items = Map<string, unknown>;
type Fields = Record<string, unknown>;
export function combine(base: State | undefined, theirs: State, mine: State): State {
    const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
    const blend = (was: unknown, a: unknown, b: unknown): unknown => {
        if (same(b, was)) return a;
        if (same(a, was)) return b;
        if (!a || !b || typeof a !== 'object' || typeof b !== 'object' || Array.isArray(b)) return b;
        const [old, x, y] = [(was ?? {}) as Fields, a as Fields, b as Fields];
        const out: Fields = { ...x, ...y };
        for (const f of Object.keys(x)) {
            if (f === 'seconds') out[f] = (y[f] as number[]).map((n, i) => Math.max(n, (x[f] as number[])[i]));
            else if (same(y[f], old[f]) || (y[f] === '' && x[f])) out[f] = x[f];
        }
        return out;
    };
    const items = (value: unknown, id?: (x: never) => string): Items => {
        if (!id) return new Map(Object.entries((value ?? {}) as object));
        const found: Items = new Map();
        for (const x of (value ?? []) as never[]) {
            let k = id(x);
            while (found.has(k)) k += '+'; // the same thing done twice counts twice
            found.set(k, x);
        }
        return found;
    };
    const join = (was: Items, a: Items, b: Items) => {
        const kept: [string, unknown][] = [];
        for (const [k, x] of b) {
            if (a.has(k)) kept.push([k, blend(was.get(k), a.get(k), x)]);
            else if (!was.has(k) || !same(x, was.get(k))) kept.push([k, x]); // not one they removed
        }
        // What they added goes where they put it: before everything known, or after.
        const first: [string, unknown][] = [];
        const last: [string, unknown][] = [];
        let known = false;
        for (const [k, x] of a) {
            if (b.has(k)) known = true;
            else if (!was.has(k) || !same(x, was.get(k))) (known ? last : first).push([k, x]);
        }
        return known ? [...first, ...kept, ...last] : [...kept, ...first];
    };
    const out: Record<string, unknown> = { ...mine };
    for (const k of Object.keys(mine) as (keyof State)[]) {
        const [was, a, b] = [base?.[k], theirs[k], mine[k]];
        if (same(a, b) || (base && same(a, was))) continue;
        if (base && same(b, was)) {
            out[k] = a;
            continue;
        }
        const id = idOf[k];
        const record = !!b && !Array.isArray(b) && typeof b === 'object' && k !== 'selected';
        if (!id && !record) continue;
        const all = join(items(was, id), items(a, id), items(b, id));
        out[k] = id ? all.map(([, x]) => x).slice(0, k === 'assessments' ? 12 : undefined) : Object.fromEntries(all);
    }
    const checked = schema.safeParse(out);
    return checked.success ? checked.data : mine;
}
// The server the plan was last read from, and whether it can ask ChatGPT with its own API key.
export const server = { tutor: false, url: '', key: '' };

export class StudySync {
    private view: Snapshot = { s: initial, status: 'loading', ready: false };
    private listeners = new Set<() => void>();
    private revision = -1;
    private writing = false;
    private reading = false;
    private pending?: Pending;
    private base?: State; // the server's plan the edits here started from
    private timer?: ReturnType<typeof setTimeout>;
    private token = get(authKey) || '';
    private restored = false;
    private migrating = false;
    private editing = false;
    setEditing(value: boolean) {
        this.editing = value;
    }
    constructor(
        private endpoint: string,
        copy?: State,
    ) {
        if (copy) this.view = { s: copy, status: 'loading', ready: false, copy: true };
    }
    snapshot = () => this.view;
    subscribe = (listener: () => void) => {
        this.listeners.add(listener);
        return () => {
            this.listeners.delete(listener);
        };
    };
    private notify(patch: Partial<Snapshot>) {
        this.view = { ...this.view, ...patch };
        this.listeners.forEach((f) => f());
    }
    private async request(path: string, write?: Pending) {
        const res = await fetch(this.endpoint + path, {
            method: write ? 'PUT' : 'GET',
            cache: 'no-store',
            headers: {
                'X-Study-Client': 'planner',
                ...(write ? { 'Content-Type': 'application/json' } : {}),
                ...(this.token ? { Authorization: 'Bearer ' + this.token } : {}),
            },
            body: write ? JSON.stringify(write) : undefined,
            signal: AbortSignal.timeout(20000),
        });
        if (!res.ok) {
            if (res.status === 503 && (await res.text()).includes('PLANNER_ACCESS_KEY')) throw 'setup';
            if (res.status === 401) throw 'locked';
            if (res.status === 409) throw 'conflict';
            if (res.status === 422 || res.status === 413) throw 'invalid';
            throw 'offline';
        }
        const result = await res.json();
        if (!Number.isSafeInteger(result.revision) || result.revision < 0) throw 'invalid';
        return result;
    }
    private error(reason: unknown) {
        if (reason === undefined) return;
        const status: Status =
            reason === 'locked' || reason === 'invalid' || reason === 'setup'
                ? reason
                : 'offline';
        this.notify({ status });
    }
    private remember() {
        // Only unsent edits survive a reload. Never erase a different tab's pending change.
        if (!this.pending) return;
        // With the plan it started from, so it can still be combined later. Without, if there is no room for both.
        if (!put(pendingKey, JSON.stringify({ ...this.pending, base: this.base })))
            put(pendingKey, JSON.stringify(this.pending));
    }
    private forget(id: string) {
        try {
            if (JSON.parse(get(pendingKey) || 'null')?.mutation === id) put(pendingKey, null);
        } catch {
            /* keep unreadable data */
        }
    }
    update = (patch: Partial<State>, delay = 450) => {
        if (!this.view.ready) return;
        const state = { ...this.view.s, ...patch };
        this.pending = {
            revision: this.revision,
            mutation: Array.from(crypto.getRandomValues(new Uint32Array(4))).join('-'),
            state,
        };
        this.remember();
        const blocked = ['locked', 'setup', 'invalid'].includes(this.view.status);
        this.notify({ s: state, status: blocked ? this.view.status : 'saving' });
        if (blocked) return;
        clearTimeout(this.timer);
        this.timer = setTimeout(this.flush, delay);
    };
    flush = async () => {
        if (
            !this.pending ||
            this.writing ||
            ['locked', 'invalid', 'setup'].includes(this.view.status)
        )
            return;
        clearTimeout(this.timer);
        this.writing = true;
        const change = this.pending;
        try {
            const result = await this.request('', change);
            this.revision = result.revision;
            this.base = change.state;
            if (this.token) put(authKey, this.token);
            if (this.migrating) {
                put(key, null);
                this.migrating = false;
            }
            if (this.pending === change) {
                this.forget(change.mutation);
                this.pending = undefined;
                this.notify({ status: 'synced' });
            } else {
                this.pending.revision = this.revision;
                this.remember();
                clearTimeout(this.timer);
                this.timer = setTimeout(this.flush, 100);
            }
        } catch (e) {
            this.error(e === 'conflict' ? await this.rejoin() : e);
        } finally {
            this.writing = false;
        }
    };
    // Another device saved first: take its plan in and send both together. Returns what went wrong, if anything.
    private async rejoin() {
        try {
            const latest = await this.request('');
            const theirs = latest.state === null ? initial : schema.safeParse(latest.state).data;
            if (!theirs) return 'invalid';
            if (!this.pending) return;
            const state = combine(this.base, theirs, this.pending.state);
            const sent = this.pending.mutation;
            this.revision = latest.revision;
            this.base = theirs;
            this.pending = undefined;
            if (JSON.stringify(state) === JSON.stringify(theirs)) {
                this.forget(sent);
                this.notify({ s: theirs, status: 'synced' });
            } else this.update(state, 100);
        } catch (e) {
            return e;
        }
    }
    refresh = async () => {
        if (
            this.reading ||
            this.writing ||
            ['locked', 'invalid', 'setup'].includes(this.view.status)
        )
            return;
        if (this.pending) return this.flush();
        if (this.editing && this.view.ready && this.view.status === 'synced') return;
        this.reading = true;
        const rev = this.revision;
        try {
            const result = await this.request(rev >= 0 ? '?since=' + rev : '');
            Object.assign(server, { tutor: result.tutor === true, url: this.endpoint, key: this.token });
            if (
                this.pending ||
                rev !== this.revision ||
                this.writing ||
                (this.editing && this.view.ready && this.view.status === 'synced')
            )
                return;
            if (this.token) put(authKey, this.token);
            if (result.revision === rev) {
                this.notify({ status: 'synced' });
                return;
            }
            const parsed =
                result.state === null && result.revision === 0
                    ? initial
                    : schema.safeParse(result.state).data;
            if (!parsed) throw 'invalid';
            this.revision = result.revision;
            this.base = parsed;
            this.notify({ s: parsed, ready: true, copy: false, status: 'synced' });
            if (!this.restored) {
                this.restored = true;
                const unsent = get(pendingKey);
                if (unsent) {
                    const raw = JSON.parse(unsent);
                    const state = schema.parse(raw.state);
                    if (raw.revision !== result.revision) this.base = schema.safeParse(raw.base).data;
                    this.pending = { state, revision: raw.revision, mutation: raw.mutation };
                    this.notify({ s: state, status: 'saving' });
                    return this.flush();
                }
                // Transfer the previous browser-only planner only into an empty database.
                const old = get(key);
                if (old && result.revision === 0) {
                    const state = schema.parse(JSON.parse(old));
                    this.migrating = true;
                    this.update(state, 0);
                }
            }
        } catch (e) {
            if (!this.pending && rev === this.revision) this.error(e);
        } finally {
            this.reading = false;
        }
    };
    retry = (token?: string) => {
        if (token !== undefined) this.token = token.trim();
        this.notify({ status: this.pending ? 'saving' : 'loading' });
        return this.refresh();
    };
    connect = () => {
        const onShow = () => (document.hidden ? this.flush() : this.refresh());
        const periodic = setInterval(() => {
            if (!document.hidden) void this.refresh();
        }, 15000);
        document.addEventListener('visibilitychange', onShow);
        window.addEventListener('online', this.refresh);
        window.addEventListener('pagehide', this.flush);
        window.addEventListener('focus', this.refresh);
        void this.refresh();
        return () => {
            clearInterval(periodic);
            document.removeEventListener('visibilitychange', onShow);
            window.removeEventListener('online', this.refresh);
            window.removeEventListener('pagehide', this.flush);
            window.removeEventListener('focus', this.refresh);
        };
    };
}
