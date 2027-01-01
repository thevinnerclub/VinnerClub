// Small fetch wrapper for the Vinner API, plus the sign-in token kept on this device.
import { API_URL } from './config';

let onFail: (() => void) | null = null;
/** Called when an API request gets no answer or a server error (counted on Settings > Performance). */
export const onApiFail = (f: () => void) => {
    onFail = f;
};

const TOKEN_KEY = 'vinner-api-token';
const SESSION_KEY = 'vinner-api-session';

export class ApiError extends Error {
    constructor(
        public status: number,
        message: string,
        public code?: string,
    ) {
        super(message);
    }
}

export interface CloudSession {
    kind: 'admin' | 'client' | 'tech';
    clientId?: string;
    expiresAt: number;
}

// A kept sign-in lives in localStorage; one made without "Keep me signed in" lives in sessionStorage (gone when the browser closes).
const read = (k: string) => {
    try {
        return window.localStorage.getItem(k) ?? window.sessionStorage.getItem(k);
    } catch {
        return null;
    }
};
const write = (k: string, v: string | null, keep = true) => {
    try {
        window.localStorage.removeItem(k);
        window.sessionStorage.removeItem(k);
        if (v !== null) (keep ? window.localStorage : window.sessionStorage).setItem(k, v);
    } catch {
        // storage unavailable: the sign-in lasts for this visit only
    }
};
const isKept = () => {
    try {
        return window.localStorage.getItem(TOKEN_KEY) !== null || window.sessionStorage.getItem(TOKEN_KEY) === null;
    } catch {
        return true;
    }
};

let memToken: string | null = null;
export const getToken = () => memToken ?? read(TOKEN_KEY);
export const getCloudSession = (): CloudSession | null => {
    try {
        const s = JSON.parse(read(SESSION_KEY) ?? 'null') as CloudSession | null;
        return s && (s.kind === 'admin' || s.kind === 'client' || s.kind === 'tech') && s.expiresAt > Date.now() ? s : null;
    } catch {
        return null;
    }
};
/** `keep` defaults to however this device was signed in before, so a renewal keeps the choice. */
export const saveToken = (token: string, session: CloudSession, keep: boolean = isKept()) => {
    memToken = token;
    write(TOKEN_KEY, token, keep);
    write(SESSION_KEY, JSON.stringify(session), keep);
};
export const clearToken = () => {
    memToken = null;
    write(TOKEN_KEY, null);
    write(SESSION_KEY, null);
    try {
        document.cookie = 'vinner_in=; Path=/; Max-Age=0';
        document.cookie = 'hybrix_in=; Path=/; Max-Age=0'; // the marker from before the rename; the server clears the session cookie itself when it gets the sign-out
    } catch {
        // no cookies here
    }
};
/** The server sets a readable `vinner_in` marker with the session cookie, so a cookie sign-in is only asked about when one may exist. */
export const hasSessionHint = () => {
    try {
        return /(?:^|;\s*)(?:vinner|hybrix)_in=1/.test(document.cookie);
    } catch {
        return false;
    }
};
/** Signed in by cookie but the saved token is gone: ask the server and save a fresh token. */
export const restoreSession = async (): Promise<boolean> => {
    try {
        const r = await request<{ token: string; session: CloudSession; remember?: boolean }>('/api/auth/me', { auth: false, timeout: 10000 });
        saveToken(r.token, r.session, r.remember !== false);
        return true;
    } catch {
        return false;
    }
};
export const TOKEN_STORAGE_KEY = TOKEN_KEY;

// ---- Pending requests: every call below is counted so the app can show a loader for slow ones.
// `fg` counts what a person is waiting for; background polls (sync) only count in `all` (the thin top bar).
export interface Pending {
    all: number;
    fg: number;
}
let pending: Pending = { all: 0, fg: 0 };
const pendingSubs = new Set<() => void>();
export const getPending = () => pending;
export const subscribePending = (f: () => void) => {
    pendingSubs.add(f);
    return () => void pendingSubs.delete(f);
};
const track = (bg: boolean, d: 1 | -1) => {
    pending = { all: pending.all + d, fg: pending.fg + (bg ? 0 : d) };
    pendingSubs.forEach((f) => f());
};
const isBackground = (path: string) => path.startsWith('/api/changes') || path.startsWith('/api/sync') || path.startsWith('/api/health') || path.startsWith('/api/push') || path.startsWith('/api/auth/logout');
export async function request<T>(path: string, opts: { method?: 'GET' | 'POST'; body?: unknown; timeout?: number; auth?: boolean } = {}): Promise<T> {
    const bg = isBackground(path);
    track(bg, 1);
    try {
        return await requestInner<T>(path, opts);
    } finally {
        track(bg, -1);
    }
}
async function requestInner<T>(path: string, opts: { method?: 'GET' | 'POST'; body?: unknown; timeout?: number; auth?: boolean }): Promise<T> {
    const ctl = new AbortController();
    const t = window.setTimeout(() => ctl.abort(), opts.timeout ?? 20000);
    const headers: Record<string, string> = { 'x-vinner-csrf': '1' }; // the server only takes cookie sign-ins with this header (a foreign page cannot send it)
    if (opts.body !== undefined) headers['content-type'] = 'application/json';
    const token = opts.auth === false ? null : getToken();
    if (token) headers.authorization = `Bearer ${token}`;
    let res: Response;
    try {
        res = await fetch(`${API_URL}${path}`, { method: opts.method ?? 'GET', headers, body: opts.body === undefined ? undefined : JSON.stringify(opts.body), signal: ctl.signal, cache: 'no-store' });
    } catch {
        onFail?.();
        if (ctl.signal.aborted) {
            if (!isBackground(path)) window.dispatchEvent(new CustomEvent('vinner-api-timeout'));
            throw new ApiError(0, 'The server took too long to answer. Please try again in a moment.', 'timeout');
        }
        throw new ApiError(0, "Can't reach the server. Check your connection and try again.");
    } finally {
        window.clearTimeout(t);
    }
    let data: unknown = null;
    try {
        data = await res.json();
    } catch {
        // not JSON (e.g. the SPA fallback page when there is no API)
        throw new ApiError(res.ok ? 404 : res.status, 'The server did not answer like the Vinner API.');
    }
    if (res.status >= 500 && !(data as { maintenance?: unknown })?.maintenance) onFail?.();
    if (res.status === 503 && (data as { maintenance?: unknown })?.maintenance)
        window.dispatchEvent(new CustomEvent('vinner-maintenance', { detail: (data as { maintenance: unknown }).maintenance }));
    if (!res.ok) throw new ApiError(res.status, (data as { error?: string })?.error ?? `Request failed (${res.status})`, (data as { code?: string })?.code);
    return data as T;
}

export interface Health {
    ok: boolean;
    db: 'neon' | 'postgres' | 'file';
    records: number;
    rev: number;
}

/** Is there an API? Resolves null when not. */
export const checkHealth = async (timeout = 2500): Promise<Health | null> => {
    try {
        const h = await request<Health>('/api/health', { timeout, auth: false });
        return h?.ok ? h : null;
    } catch {
        return null;
    }
};
