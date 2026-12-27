// The app state as database records, and back. Must match server/records.js.
import { uniqueById } from '../data';
import { DEFAULT_CLIENT_LOOK, DEFAULT_REPORTS, migrateState, STATE_VERSION, tidySessions, type AppState } from '../data';
import { DEFAULT_THEME } from '../fun/appTheme';
import { DEFAULT_RULES } from '../workouts';

export const COLLECTIONS = ['clients', 'templates', 'sessions', 'invoices', 'expenses', 'library', 'logs', 'weights', 'announcements', 'asks', 'joins'] as const;
export const SETTINGS = ['trainer', 'progression', 'theme', 'reports', 'clientLook', 'notify', 'guestLinks', 'hours', 'plans', 'promo', 'version'] as const;
type Coll = (typeof COLLECTIONS)[number];
type Setting = (typeof SETTINGS)[number];

export interface Rec {
    kind: string;
    id: string;
    data: unknown;
    deleted?: boolean;
    rev?: number;
}

export const keyOf = (kind: string, id: string) => `${kind}/${id}`;

/** JSON with sorted keys, so the same data compares equal whatever order its keys are in. */
export const stable = (v: unknown): string => {
    if (v === null || typeof v !== 'object') return JSON.stringify(v) ?? 'null';
    if (Array.isArray(v)) return `[${v.map((x) => (x === undefined ? 'null' : stable(x))).join(',')}]`;
    const o = v as Record<string, unknown>;
    return `{${Object.keys(o)
        .filter((k) => o[k] !== undefined)
        .sort()
        .map((k) => `${JSON.stringify(k)}:${stable(o[k])}`)
        .join(',')}}`;
};

export const stateToRecords = (s: AppState): Rec[] => {
    const out: Rec[] = [];
    for (const kind of COLLECTIONS) {
        const list = (s[kind] ?? []) as Array<{ id: string }>;
        for (const item of list) if (item && typeof item.id === 'string') out.push({ kind, id: item.id, data: item });
    }
    for (const id of SETTINGS) {
        const v = id === 'version' ? { value: s.version } : s[id];
        if (v !== undefined && v !== null) out.push({ kind: 'settings', id, data: v });
    }
    return out;
};

/** Stable JSON of every record, by key. */
export const snapshot = (s: AppState) => {
    const m = new Map<string, { rec: Rec; json: string }>();
    for (const r of stateToRecords(s)) m.set(keyOf(r.kind, r.id), { rec: r, json: stable(r.data) });
    return m;
};

/** Build the app state from what the server sent. Null when there is no coach profile yet. */
export const recordsToState = (recs: Rec[]): AppState | null => {
    const lists = Object.fromEntries(COLLECTIONS.map((k) => [k, [] as unknown[]])) as Record<Coll, unknown[]>;
    const settings: Partial<Record<Setting, unknown>> = {};
    for (const r of recs) {
        if (r.deleted || r.data == null) continue;
        if (r.kind === 'settings') settings[r.id as Setting] = r.data;
        else if ((COLLECTIONS as readonly string[]).includes(r.kind)) lists[r.kind as Coll].push(r.data);
    }
    if (!settings.trainer) return null;
    const raw = {
        ...lists,
        version: (settings.version as { value?: number } | undefined)?.value ?? STATE_VERSION,
        trainer: settings.trainer,
        progression: settings.progression ?? { ...DEFAULT_RULES },
        theme: settings.theme ?? { ...DEFAULT_THEME },
        reports: settings.reports ?? { ...DEFAULT_REPORTS },
        clientLook: { ...DEFAULT_CLIENT_LOOK, ...((settings.clientLook as object | undefined) ?? {}) },
        ...(settings.notify ? { notify: settings.notify } : {}),
        ...(settings.guestLinks ? { guestLinks: settings.guestLinks } : {}),
        ...(settings.hours ? { hours: settings.hours } : {}),
        ...(settings.plans ? { plans: settings.plans } : {}),
        ...(settings.promo ? { promo: settings.promo } : {}),
    };
    const s = migrateState(raw);
    return s ? tidySessions(s) : null;
};

/** Apply changes from the server to the state (replace, add or remove by id). */
export const applyRecords = (s: AppState, recs: Rec[]): AppState => {
    if (!recs.length) return s;
    let next: AppState = { ...s };
    const byKind = new Map<string, Rec[]>();
    for (const r of recs) byKind.set(r.kind, [...(byKind.get(r.kind) ?? []), r]);
    for (const [kind, list] of byKind) {
        if (kind === 'settings') {
            for (const r of list) if (r.id !== 'version' && !r.deleted && r.data != null && (SETTINGS as readonly string[]).includes(r.id)) next = { ...next, [r.id]: r.data };
            continue;
        }
        if (!(COLLECTIONS as readonly string[]).includes(kind)) continue;
        const cur = (next[kind as Coll] ?? []) as Array<{ id: string }>;
        const changes = new Map(list.map((r) => [r.id, r]));
        const out: Array<{ id: string }> = [];
        for (const item of cur) {
            const ch = changes.get(item.id);
            if (!ch) out.push(item);
            else {
                changes.delete(item.id);
                if (!ch.deleted && ch.data != null) out.push(ch.data as { id: string });
            }
        }
        for (const ch of changes.values()) if (!ch.deleted && ch.data != null) out.push(ch.data as { id: string });
        // An item that was in the list twice keeps only its newest copy
        next = { ...next, [kind]: uniqueById(out) };
    }
    return next;
};
