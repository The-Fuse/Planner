import { State, initial, key, schema } from './model';

type Status = 'loading' | 'synced' | 'saving' | 'offline' | 'conflict' | 'locked' | 'invalid' | 'setup';
type Snapshot = { s: State; status: Status; ready: boolean; copy?: boolean; differences?: string[]; canMerge?: boolean };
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
function put(k: string, value: string | null) {
    try {
        if (value === null) localStorage.removeItem(k);
        else localStorage.setItem(k, value);
    } catch {
        /* still save to server */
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
// Combining timers must never replace written answers, page ranges or marks.
export function combineDrafts(server: State, local: State): State | undefined {
    const equal = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
    for (const k of Object.keys(local) as (keyof State)[]) {
        if (k !== 'selected' && k !== 'drafts' && !equal(local[k], server[k])) return;
    }
    const drafts = server.drafts.slice();
    for (const draft of local.drafts) {
        const index = drafts.findIndex((d) => d.topic.id === draft.topic.id);
        if (index === -1) {
            drafts.push(draft);
            continue;
        }
        const other = drafts[index];
        const content = ({ seconds, step, ...details }: typeof draft) => details;
        if (!equal(content(draft), content(other))) return;
        drafts[index] = {
            ...other,
            step: Math.max(other.step, draft.step),
            seconds: draft.seconds.map((n, i) => Math.max(n, other.seconds[i])) as typeof draft.seconds,
        };
    }
    return { ...server, drafts, selected: local.selected ?? server.selected };
}
// The server the plan was last read from, and whether it can ask ChatGPT with its own API key.
export const server = { tutor: false, url: '', key: '' };

export class StudySync {
    private combined?: { state: State; revision: number; pending: Pending };
    merge = () => {
        const combined = this.combined;
        if (!combined || this.pending !== combined.pending) return;
        this.revision = combined.revision;
        this.combined = undefined;
        this.notify({ status: 'saving', canMerge: false });
        this.update(combined.state, 0);
    };
    private view: Snapshot = { s: initial, status: 'loading', ready: false };
    private listeners = new Set<() => void>();
    private revision = -1;
    private writing = false;
    private reading = false;
    private pending?: Pending;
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
        const status: Status =
            reason === 'locked' || reason === 'conflict' || reason === 'invalid' || reason === 'setup'
                ? reason
                : 'offline';
        this.notify({ status });
    }
    private remember() {
        // Only unsent edits survive a reload. Never erase a different tab's pending change.
        if (this.pending) put(pendingKey, JSON.stringify(this.pending));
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
        const blocked = ['locked', 'conflict', 'setup', 'invalid'].includes(this.view.status);
        this.notify({ s: state, status: blocked ? this.view.status : 'saving' });
        if (blocked) return;
        clearTimeout(this.timer);
        this.timer = setTimeout(this.flush, delay);
    };
    flush = async () => {
        if (
            !this.pending ||
            this.writing ||
            ['conflict', 'locked', 'invalid', 'setup'].includes(this.view.status)
        )
            return;
        clearTimeout(this.timer);
        this.writing = true;
        const change = this.pending;
        try {
            const result = await this.request('', change);
            this.revision = result.revision;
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
            if (e === 'conflict') {
                try {
                    const latest = await this.request('');
                    const server = schema.parse(latest.state);
                    if (!this.pending) return;
                    const local = schema.parse(this.pending.state);
                    const differences = (Object.keys(local) as (keyof State)[]).filter(
                        (k) => JSON.stringify(server[k]) !== JSON.stringify(local[k]),
                    );
                    if (!differences.length) {
                        this.revision = latest.revision;
                        this.forget(this.pending.mutation);
                        this.pending = undefined;
                        this.notify({ status: 'synced', s: server, differences: undefined });
                        return;
                    }
                    const combined = combineDrafts(server, local);
                    this.combined = combined
                        ? { state: combined, revision: latest.revision, pending: this.pending }
                        : undefined;
                    this.notify({ status: 'conflict', differences, canMerge: !!combined });
                    return;
                } catch {
                    /* Keep pending edits until both copies can be checked. */
                }
            }
            this.error(e);
        } finally {
            this.writing = false;
        }
    };
    refresh = async () => {
        if (
            this.reading ||
            this.writing ||
            ['conflict', 'locked', 'invalid', 'setup'].includes(this.view.status)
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
            this.notify({ s: parsed, ready: true, copy: false, status: 'synced' });
            if (!this.restored) {
                this.restored = true;
                const unsent = get(pendingKey);
                if (unsent) {
                    const raw = JSON.parse(unsent);
                    const state = schema.parse(raw.state);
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
    useServer = () => {
        if (this.pending) {
            download(this.pending.state);
            this.forget(this.pending.mutation);
        }
        this.pending = undefined;
        this.revision = -1;
        this.editing = false;
        this.migrating = false;
        this.notify({ status: 'loading', ready: false, copy: false });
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
