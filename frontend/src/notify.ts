import { Capacitor } from '@capacitor/core';

/** Single reused id so only one phase-end notification is ever pending */
const PHASE_END_ID = 8801;

/** Fixed id pool for the day's block reminders. Every reschedule cancels the
    whole pool first, so the tray holds one current set instead of piling up
    duplicates every time the plan or a mark changes. */
const BLOCK_ID_BASE = 8820;
const BLOCK_ID_COUNT = 12;
const BLOCK_IDS = Array.from({ length: BLOCK_ID_COUNT }, (_, i) => ({ id: BLOCK_ID_BASE + i }));

/** Check permission, requesting once if undetermined. Returns whether granted.
    No-op (false) on web. */
export async function ensurePermission(): Promise<boolean> {
    if (!Capacitor.isNativePlatform()) return false;
    try {
        const { LocalNotifications } = await import('@capacitor/local-notifications');
        let perm = await LocalNotifications.checkPermissions();
        if (perm.display !== 'granted' && perm.display !== 'denied') {
            perm = await LocalNotifications.requestPermissions();
        }
        return perm.display === 'granted';
    } catch { return false; }
}

/** Cancel any pending phase-end notification, then schedule one at `atMs`.
    Waits for permission first so a first-session grant doesn't race the
    schedule. Cancel-then-reschedule keeps exactly one pending. No-op on web. */
export async function schedulePhaseEnd(atMs: number, title: string, body: string, sound?: string): Promise<void> {
    if (!Capacitor.isNativePlatform()) return;
    const granted = await ensurePermission();
    if (!granted) return;
    try {
        const { LocalNotifications } = await import('@capacitor/local-notifications');
        await LocalNotifications.cancel({ notifications: [{ id: PHASE_END_ID }] });
        // A phase end already in the past isn't news — the app is awake and
        // handling the flip. Scheduling it would make iOS fire it instantly
        // (seen with a stale resumed session announcing a long-gone break).
        if (atMs <= Date.now()) return;
        await LocalNotifications.schedule({
            notifications: [{
                id: PHASE_END_ID,
                title,
                body,
                // A bundled sound file; without one iOS delivers silently.
                ...(sound ? { sound } : {}),
                schedule: { at: new Date(atMs), allowWhileIdle: true },
            }],
        });
    } catch { /* denied or plugin unavailable */ }
}

/** Replace the pending block reminders with `items`. Cancels the whole pool
    first — an empty list is therefore how reminders get switched off. Items
    already in the past are dropped (iOS fires those instantly), and only the
    first BLOCK_ID_COUNT of the rest fit. No-op on web. */
export async function scheduleBlockReminders(
    items: { title: string; body: string; atMs: number }[],
): Promise<void> {
    if (!Capacitor.isNativePlatform()) return;
    try {
        const { LocalNotifications } = await import('@capacitor/local-notifications');
        await LocalNotifications.cancel({ notifications: BLOCK_IDS });
        const due = items.filter(i => i.atMs > Date.now()).slice(0, BLOCK_ID_COUNT);
        if (!due.length) return;
        if (!await ensurePermission()) return;
        await LocalNotifications.schedule({
            notifications: due.map((it, n) => ({
                id: BLOCK_ID_BASE + n,
                title: it.title,
                body: it.body,
                sound: 'chime-focus.caf',
                schedule: { at: new Date(it.atMs), allowWhileIdle: true },
            })),
        });
    } catch { /* denied or plugin unavailable */ }
}

/** Drop every pending block reminder. No-op on web. */
export async function cancelBlockReminders(): Promise<void> {
    if (!Capacitor.isNativePlatform()) return;
    try {
        const { LocalNotifications } = await import('@capacitor/local-notifications');
        await LocalNotifications.cancel({ notifications: BLOCK_IDS });
    } catch { /* plugin unavailable */ }
}

/** Cancel the pending phase-end notification. No-op on web.
    Also clears id 8802, the standing session notification a previous build
    posted — without this, one already sitting in the tray would never leave. */
export async function cancelPhaseEnd(): Promise<void> {
    if (!Capacitor.isNativePlatform()) return;
    try {
        const { LocalNotifications } = await import('@capacitor/local-notifications');
        await LocalNotifications.cancel({ notifications: [{ id: PHASE_END_ID }, { id: 8802 }] });
    } catch { /* plugin unavailable */ }
}
