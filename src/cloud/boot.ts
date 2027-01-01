// What the app shows before the data arrives, and the starting points for a new database.
import { buildSeed, migrateState, tidySessions, type AppState } from '../data';
import type { AppTheme } from '../fun/appTheme';
import { getCloudSession, getToken, request, type CloudSession } from './api';
import { readCache, userKey } from './sync';

const PUBLIC_KEY = 'vinner-public';

/** No client data at all: the coach's public profile for the About and sign-in pages. */
export const guestState = (): AppState => {
    const s = buildSeed();
    let pub: { trainer?: AppState['trainer']; theme?: AppTheme; plans?: AppState['plans'] } | null = null;
    try {
        pub = JSON.parse(window.localStorage.getItem(PUBLIC_KEY) ?? 'null');
    } catch {
        pub = null;
    }
    return { ...s, clients: [], sessions: [], invoices: [], expenses: [], logs: [], weights: [], templates: [], announcements: [], trainer: pub?.trainer ?? s.trainer, theme: pub?.theme ?? s.theme, plans: pub?.plans ?? undefined };
};

/** Refresh the public profile; returns it so a signed-out screen can show it. */
export const fetchPublic = async () => {
    const p = await request<{ trainer: AppState['trainer'] | null; theme: AppTheme | null; plans?: AppState['plans'] | null }>('/api/public', { auth: false, timeout: 8000 });
    if (p.trainer)
        try {
            window.localStorage.setItem(PUBLIC_KEY, JSON.stringify({ trainer: p.trainer, theme: p.theme ?? undefined, plans: p.plans ?? undefined }));
        } catch {
            // fine without it
        }
    return p;
};

/** A new database with Navin's profile, the exercise library and the templates, but no clients yet. */
export const freshState = (): AppState => {
    const s = buildSeed();
    return { ...s, clients: [], sessions: [], invoices: [], expenses: [], logs: [], weights: [], announcements: [], templates: s.templates.map((t) => ({ ...t, clientIds: [] })) };
};

/** The data saved in this browser before the backend existed, if any. */
export const browserState = (): AppState | null => {
    try {
        const raw = window.localStorage.getItem('vinner-state-v1');
        const s = raw ? migrateState(JSON.parse(raw)) : null;
        return s ? tidySessions(s) : null;
    } catch {
        return null;
    }
};

export const cloudBoot = (): { state: AppState; session: CloudSession | null; cached: boolean } => {
    const session = getToken() ? getCloudSession() : null;
    const cache = session ? readCache(userKey(session)) : null;
    const s = cache ? migrateState(cache.state) : null;
    return { state: s ? tidySessions(s) : guestState(), session, cached: !!s };
};
