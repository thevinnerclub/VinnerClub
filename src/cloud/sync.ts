// Keeps the app state and the database in step.
// - Every change in the app is compared with the last copy the server confirmed and only the difference is sent.
// - It asks for what changed since the last revision: every 15 s while someone is using the app, every 5 s for a
//   minute after something changed (so a back-and-forth feels live), every 60 s after 3 minutes without a tap or
//   key, and not at all while the tab is hidden. It catches up at once when the tab comes back.
//   (Calls still ring at once: that goes through the call server, not this check.)
// - A server change is applied unless this device has its own unsent change to the same item; then this
//   device's change is sent and wins (last write wins).
// - The state and the confirmed copy are cached on the device, so the app opens instantly and offline
//   changes are sent when the connection is back.
import type { AppState } from '../data';
import { ApiError, request, type CloudSession } from './api';
import { applyRecords, keyOf, recordsToState, snapshot, stable, type Rec } from './records';

export type SyncStatus = 'loading' | 'synced' | 'saving' | 'offline' | 'error';
export interface SyncInfo {
    status: SyncStatus;
    db?: 'neon' | 'postgres' | 'file';
    lastSync?: number;
    message?: string;
}

const CACHE_KEY = 'vinner-cloud-v1';
const CLIENT_KINDS = new Set(['clients', 'sessions', 'logs', 'weights']);
const CHUNK = 1000;

/** How often to check for changes. */
export const POLL = { busy: 5000, active: 15000, idle: 60000, busyFor: 60000, idleAfter: 3 * 60000, fullReload: 30 * 60000 };
/** Pure, so it can be tested: ms to wait before the next check, or null for "don't check". */
export const pollWait = (o: { hidden: boolean; now: number; lastInput: number; lastActivity: number; failures: number }) => {
    if (o.hidden) return null;
    const base = o.now - o.lastActivity < POLL.busyFor ? POLL.busy : o.now - o.lastInput > POLL.idleAfter ? POLL.idle : POLL.active;
    return o.failures ? Math.min(Math.max(base, 4000 * 2 ** o.failures), 60000) : base;
};

interface Cache {
    user: string;
    rev: number;
    base: Record<string, string>;
    state: AppState;
}

const INPUT_EVENTS = ['pointerdown', 'keydown', 'wheel', 'touchstart'] as const;

export const userKey = (s: CloudSession | null) => (s ? (s.kind === 'client' ? `client:${s.clientId}` : s.kind) : '');

export const readCache = (user: string): Cache | null => {
    try {
        const c = JSON.parse(window.localStorage.getItem(CACHE_KEY) ?? 'null') as Cache | null;
        return c && c.user === user && c.state && c.base ? c : null;
    } catch {
        return null;
    }
};
export const clearCache = () => {
    try {
        window.localStorage.removeItem(CACHE_KEY);
    } catch {
        // nothing to clear
    }
};

interface Opts {
    session: CloudSession;
    get: () => AppState;
    set: (fn: (s: AppState) => AppState) => void;
    onStatus: (i: Partial<SyncInfo>) => void;
    onAuthLost: () => void;
    /** The server wants a new password first: stop syncing without signing out. */
    onForce?: () => void;
}

export class CloudSync {
    private base = new Map<string, string>();
    private rev = 0;
    private chain: Promise<unknown> = Promise.resolve();
    private pushTimer: number | undefined;
    private pollTimer: number | undefined;
    private cacheTimer: number | undefined;
    private lastPull = 0;
    private lastTry = 0;
    private lastFull = 0;
    private stopped = false;
    private failures = 0;
    private lastInput = Date.now();
    private lastActivity = 0; // this device sent something, or something new came in
    private readonly admin: boolean;

    constructor(private o: Opts) {
        this.admin = o.session.kind === 'admin' || o.session.kind === 'tech';
    }

    /** Start from the device cache. Returns false when there is none. */
    fromCache(): boolean {
        const c = readCache(userKey(this.o.session));
        if (!c) return false;
        this.base = new Map(Object.entries(c.base));
        this.rev = c.rev;
        return true;
    }

    /** Load everything this person may see. Returns the state, or null when the database is empty. */
    async loadAll(): Promise<AppState | null> {
        const res = await request<{ rev: number; empty: boolean; records: Rec[] }>('/api/state');
        const state = recordsToState(res.records);
        this.base = new Map(res.records.filter((r) => !r.deleted).map((r) => [keyOf(r.kind, r.id), stable(r.data)]));
        this.rev = res.rev;
        this.lastFull = this.lastPull = Date.now();
        this.o.onStatus({ status: 'synced', lastSync: Date.now(), message: undefined });
        return state;
    }

    start() {
        const tick = () => {
            if (this.stopped) return;
            const wait = pollWait({
                hidden: typeof document !== 'undefined' && document.visibilityState === 'hidden',
                now: Date.now(),
                lastInput: this.lastInput,
                lastActivity: this.lastActivity,
                failures: this.failures,
            });
            if (wait !== null && Date.now() - this.lastTry >= wait - 50) this.sync();
            this.pollTimer = window.setTimeout(tick, 1000);
        };
        this.pollTimer = window.setTimeout(tick, 1500);
        window.addEventListener('focus', this.wake);
        window.addEventListener('online', this.wake);
        document.addEventListener('visibilitychange', this.wake);
        for (const ev of INPUT_EVENTS) window.addEventListener(ev, this.input, { passive: true, capture: true });
        this.sync();
    }

    stop() {
        this.stopped = true;
        window.clearTimeout(this.pollTimer);
        window.clearTimeout(this.pushTimer);
        window.clearTimeout(this.cacheTimer);
        window.removeEventListener('focus', this.wake);
        window.removeEventListener('online', this.wake);
        document.removeEventListener('visibilitychange', this.wake);
        for (const ev of INPUT_EVENTS) window.removeEventListener(ev, this.input, { capture: true });
    }

    /** A tap or key after a quiet spell: check now instead of waiting up to a minute. */
    private input = () => {
        const was = this.lastInput;
        this.lastInput = Date.now();
        if (this.lastInput - was > POLL.idleAfter && Date.now() - this.lastTry > POLL.active) this.sync();
    };

    /** Check faster for a minute (after this device sent something, or something came in). */
    busy() {
        this.lastActivity = Date.now();
    }

    private wake = () => {
        if (document.visibilityState !== 'hidden') {
            this.failures = 0;
            this.sync();
        }
    };

    /** Call after every state change; sends it shortly after the last edit. */
    changed() {
        if (this.stopped) return;
        window.clearTimeout(this.pushTimer);
        this.pushTimer = window.setTimeout(() => this.queue(() => this.push()), 700);
        this.saveCacheSoon();
    }

    /** Send pending changes now, then fetch the server's. */
    sync() {
        this.lastTry = Date.now();
        return this.queue(async () => {
            await this.push();
            await this.pull();
            if (!this.admin && Date.now() - this.lastFull > POLL.fullReload) await this.refresh();
        });
    }

    /** Wait for everything queued so far (used before signing out). */
    flush() {
        window.clearTimeout(this.pushTimer);
        return this.queue(() => this.push());
    }

    private queue(fn: () => Promise<void>) {
        const run = this.chain.then(async () => {
            if (this.stopped) return;
            try {
                await fn();
                if (this.failures) this.o.onStatus({ message: undefined });
                this.failures = 0;
            } catch (e) {
                this.failed(e);
            }
        });
        this.chain = run;
        return run;
    }

    private failed(e: unknown) {
        const err = e instanceof ApiError ? e : new ApiError(500, String(e));
        if (err.status === 401) {
            this.stop();
            this.o.onAuthLost();
            return;
        }
        if (err.code === 'password_change_required') {
            this.stop();
            this.o.onForce?.();
            return;
        }
        this.failures = Math.min(this.failures + 1, 4);
        this.o.onStatus({ status: err.status === 0 ? 'offline' : 'error', message: err.message });
        this.saveCacheSoon();
    }

    private diff() {
        const local = snapshot(this.o.get());
        const changes: Array<{ kind: string; id: string; data?: unknown; deleted?: boolean; json: string }> = [];
        for (const [k, { rec, json }] of local) {
            if (this.base.get(k) === json) continue;
            // Clients may only change their own few things; skip the rest instead of resending it forever
            if (!this.admin && !CLIENT_KINDS.has(rec.kind)) {
                this.base.set(k, json);
                continue;
            }
            changes.push({ kind: rec.kind, id: rec.id, data: rec.data, json });
        }
        for (const [k, json] of this.base) {
            if (json === '' || local.has(k)) continue;
            const i = k.indexOf('/');
            const kind = k.slice(0, i);
            if (!this.admin && !(kind === 'logs' || kind === 'weights')) {
                this.base.set(k, '');
                continue;
            }
            changes.push({ kind, id: k.slice(i + 1), deleted: true, json: '' });
        }
        return changes;
    }

    private async push() {
        const changes = this.diff();
        if (!changes.length) {
            this.o.onStatus({ status: this.failures ? 'offline' : 'synced' });
            return;
        }
        this.o.onStatus({ status: 'saving' });
        this.busy();
        for (let i = 0; i < changes.length; i += CHUNK) {
            const part = changes.slice(i, i + CHUNK);
            const res = await request<{ rev: number; rejected: Array<{ kind: string; id: string; current: unknown }> }>('/api/sync', {
                method: 'POST',
                body: { changes: part.map(({ json: _j, ...c }) => c) },
                timeout: 30000,
            });
            for (const c of part) this.base.set(keyOf(c.kind, c.id), c.json);
            const fix: Rec[] = [];
            for (const r of res.rejected ?? []) {
                if (r.current != null) {
                    this.base.set(keyOf(r.kind, r.id), stable(r.current));
                    fix.push({ kind: r.kind, id: r.id, data: r.current });
                }
            }
            if (fix.length) this.o.set((s) => applyRecords(s, fix));
        }
        this.o.onStatus({ status: 'synced', lastSync: Date.now() });
        this.saveCacheSoon();
    }

    private async pull() {
        for (let round = 0; round < 20; round++) {
            const res = await request<{ rev: number; more: boolean; changes: Rec[] }>(`/api/changes?since=${this.rev}`);
            this.lastPull = Date.now();
            this.merge(res.changes);
            this.rev = Math.max(this.rev, res.rev);
            if (!res.more) break;
        }
        this.o.onStatus({ status: 'synced', lastSync: Date.now() });
        this.saveCacheSoon();
    }

    /** Full reload in the background: picks up items that stopped being visible (e.g. a template unassigned). */
    private async refresh() {
        const res = await request<{ rev: number; records: Rec[] }>('/api/state');
        this.lastFull = this.lastPull = Date.now();
        const seen = new Set(res.records.map((r) => keyOf(r.kind, r.id)));
        const gone: Rec[] = [];
        for (const [k, json] of this.base) {
            if (json === '' || seen.has(k)) continue;
            const i = k.indexOf('/');
            gone.push({ kind: k.slice(0, i), id: k.slice(i + 1), data: null, deleted: true });
        }
        this.merge([...res.records, ...gone]);
        this.rev = Math.max(this.rev, res.rev);
    }

    private merge(changes: Rec[]) {
        if (!changes.length) return;
        const local = snapshot(this.o.get());
        const apply: Rec[] = [];
        for (const r of changes) {
            const k = keyOf(r.kind, r.id);
            const remote = r.deleted || r.data == null ? '' : stable(r.data);
            const mine = local.get(k)?.json ?? '';
            const dirty = mine !== (this.base.get(k) ?? '');
            const news = (this.base.get(k) ?? '') !== remote;
            this.base.set(k, remote);
            if (news) this.busy();
            if (mine === remote) continue;
            if (!dirty) apply.push(r);
        }
        if (apply.length) this.o.set((s) => applyRecords(s, apply));
    }

    private saveCacheSoon() {
        window.clearTimeout(this.cacheTimer);
        this.cacheTimer = window.setTimeout(() => {
            if (this.stopped) return;
            try {
                const c: Cache = { user: userKey(this.o.session), rev: this.rev, base: Object.fromEntries(this.base), state: this.o.get() };
                window.localStorage.setItem(CACHE_KEY, JSON.stringify(c));
            } catch {
                // too big for this browser's storage: the app still works, it just loads from the server each time
            }
        }, 1200);
    }
}
