// Notifications: the coach's notification list (bell) and session reminder timing. The list is kept on this
// device (last 50). Same timing rules as server/reminders.js, which sends the phone alerts.
import { useEffect, useState } from 'react';
import { invoiceName, notifyOf, type AppState, type NotifySettings, type Session } from './data';

export type NotifKind = 'reminder' | 'request' | 'cancel' | 'payment';

export interface Notif {
    id: string;
    at: number;
    kind: NotifKind;
    title: string;
    body: string;
    /** Session start (for reminders). */
    start?: number;
    sessionIds?: string[];
    invoiceId?: string;
    read?: boolean;
    /** Already dealt with (request answered, invoice paid): shown greyed out. */
    done?: boolean;
}

const KEY = 'vinner-notifs-v1';
const DONE = 'vinner-reminded-v1';
const read = <T,>(k: string, d: T): T => {
    try {
        return (JSON.parse(window.localStorage.getItem(k) ?? 'null') as T) ?? d;
    } catch {
        return d;
    }
};
const write = (k: string, v: unknown) => {
    try {
        window.localStorage.setItem(k, JSON.stringify(v));
    } catch {
        // storage full or blocked: the list is kept for this visit only
    }
};

let list: Notif[] = read<Notif[]>(KEY, []);
const subs = new Set<(l: Notif[]) => void>();
const emit = () => {
    write(KEY, list);
    subs.forEach((f) => f(list));
};
export const addNotif = (n: Notif) => {
    if (list.some((x) => x.id === n.id)) return false;
    list = [n, ...list].slice(0, 50);
    emit();
    return true;
};
export const markAllRead = () => {
    list = list.map((n) => ({ ...n, read: true }));
    emit();
};
export const markRead = (id: string) => {
    list = list.map((n) => (n.id === id ? { ...n, read: true } : n));
    emit();
};
export const clearNotifs = () => {
    list = [];
    emit();
};
export const useNotifs = () => {
    const [l, setL] = useState(list);
    useEffect(() => {
        subs.add(setL);
        return () => {
            subs.delete(setL);
        };
    }, []);
    return l;
};

// ---- which reminders were shown on this device
const doneMap = (): Record<string, number> => read<Record<string, number>>(DONE, {});
export const isDone = (key: string) => key in doneMap();
export const markDone = (key: string) => {
    const now = Date.now();
    const m = Object.fromEntries(Object.entries(doneMap()).filter(([, at]) => now - at < 2 * 864e5));
    m[key] = now;
    write(DONE, m);
};

const WINDOW_MS = 5 * 60000;
export interface Due {
    key: string;
    at: number;
    start: number;
    lead: number;
    sessions: Session[];
}
/** Reminders due now (same rules as the server). */
export const dueReminders = (sessions: Session[], settings: NotifySettings | undefined, now: number, done: (k: string) => boolean): Due[] => {
    const n = notifyOf({ notify: settings });
    if (!n.sessionReminders) return [];
    const units = new Map<string, { k: string; start: number; sessions: Session[] }>();
    for (const s of sessions) {
        if (s.status !== 'scheduled') continue;
        const start = new Date(s.start).getTime();
        if (!Number.isFinite(start) || start <= now || start - now > 241 * 60000) continue;
        const k = s.groupId ? `g:${s.groupId}` : `s:${s.id}`;
        const u = units.get(k) ?? { k, start, sessions: [] };
        u.sessions.push(s);
        u.start = Math.min(u.start, start);
        units.set(k, u);
    }
    const out: Due[] = [];
    for (const u of units.values()) {
        const due = n.leadMinutes.filter((m) => now >= u.start - m * 60000 && now < u.start - m * 60000 + WINDOW_MS).sort((a, b) => a - b)[0];
        if (due === undefined) continue;
        const key = `${u.k}@${u.start}:${due}`;
        if (done(key)) continue;
        out.push({ key, at: u.start - due * 60000, start: u.start, lead: due, sessions: u.sessions });
    }
    return out;
};

/** The next reminder that will go off (for the settings preview). */
export const nextReminder = (sessions: Session[], settings: NotifySettings | undefined, now = Date.now()) => {
    const n = notifyOf({ notify: settings });
    if (!n.sessionReminders) return null;
    let best: { at: number; start: number; lead: number; s: Session } | null = null;
    for (const s of sessions) {
        if (s.status !== 'scheduled') continue;
        const start = new Date(s.start).getTime();
        for (const m of n.leadMinutes) {
            const at = start - m * 60000;
            if (at > now && (!best || at < best.at)) best = { at, start, lead: m, s };
        }
    }
    return best;
};

/** Mark notifications whose item is dealt with (request answered, invoice paid...) as done and read. */
export const settleNotifs = (isOpen: (n: Notif) => boolean) => {
    let changed = false;
    list = list.map((n) => {
        if (n.kind === 'reminder' || n.done || isOpen(n)) return n;
        changed = true;
        return { ...n, done: true, read: true };
    });
    if (changed) emit();
};

const day = (t: number) => new Date(t - new Date(t).getTimezoneOffset() * 60000).toISOString().slice(0, 10);
const when = (iso?: string) => (iso ? new Date(iso).toLocaleString('en-IN', { weekday: 'short', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' }) : '');
const inr = (n: number) => `₹${Math.round(n).toLocaleString('en-IN')}`;

/** Things that need Navin: client requests, client cancellations, payments due today or overdue. */
export const scanEvents = (s: AppState, now = Date.now()): Notif[] => {
    const n = notifyOf(s);
    const name = (id: string) => s.clients.find((c) => c.id === id)?.name ?? 'A client';
    const out: Notif[] = [];
    for (const x of s.sessions) {
        if (n.requests && x.request?.status === 'pending' && x.status === 'scheduled') {
            out.push({
                id: `req:${x.id}:${x.request.at}`,
                at: Date.parse(x.request.at) || now,
                kind: 'request',
                title: `${name(x.clientId)} asked to move a session`,
                body: [`${when(x.start)}`, x.request.preferred ? `wants ${when(x.request.preferred)}` : '', x.request.reason ? `“${x.request.reason}”` : ''].filter(Boolean).join(' · '),
                sessionIds: [x.id],
            });
        }
        if (n.cancellations && x.status === 'cancelled' && x.cancelledBy === 'client' && x.cancelledAt && now - Date.parse(x.cancelledAt) < 14 * 864e5) {
            out.push({
                id: `cancel:${x.id}:${x.cancelledAt}`,
                at: Date.parse(x.cancelledAt) || now,
                kind: 'cancel',
                title: `${name(x.clientId)} cancelled a session`,
                body: [when(x.start), x.cancelReason ? `“${x.cancelReason}”` : ''].filter(Boolean).join(' · '),
                sessionIds: [x.id],
            });
        }
    }
    if (n.requests)
        for (const a of s.asks ?? []) {
            if (a.status !== 'pending') continue;
            out.push({
                id: `ask:${a.id}`,
                at: Date.parse(a.at) || now,
                kind: 'request',
                title: `${name(a.clientId)} wants a session`,
                body: [a.times[0] ? `best ${when(a.times[0])}` : '', a.reason ? `“${a.reason}”` : ''].filter(Boolean).join(' · '),
            });
        }
    if (n.payments) {
        const today = day(now);
        for (const i of s.invoices) {
            if (i.status === 'paid') continue;
            const who = invoiceName(s, i);
            if (i.due === today)
                out.push({ id: `paydue:${i.id}:${i.due}`, at: now, kind: 'payment', title: `Payment due today: ${who}`, body: `${inr(i.amount)} · ${i.description}`, invoiceId: i.id });
            else if (i.due < today || i.status === 'overdue') {
                const late = Math.max(1, Math.round((Date.parse(today) - Date.parse(i.due)) / 864e5));
                out.push({ id: `payover:${i.id}`, at: now, kind: 'payment', title: `Overdue: ${who}`, body: `${inr(i.amount)} · ${late} ${late === 1 ? 'day' : 'days'} late · ${i.description}`, invoiceId: i.id });
            }
        }
    }
    return out.sort((a, b) => a.at - b.at);
};

/** Is this notification's item still waiting for Navin? */
export const stillOpen = (s: AppState, n: Notif) => {
    if (n.kind === 'request' && n.id.startsWith('ask:')) return (s.asks ?? []).some((a) => `ask:${a.id}` === n.id && a.status === 'pending');
    if (n.kind === 'request') return s.sessions.some((x) => x.id === n.sessionIds?.[0] && x.request?.status === 'pending' && n.id.endsWith(`:${x.request.at}`));
    if (n.kind === 'cancel') return s.sessions.some((x) => x.id === n.sessionIds?.[0] && x.status === 'cancelled' && x.seenByTrainer === false);
    if (n.kind === 'payment') return s.invoices.some((i) => i.id === n.invoiceId && i.status !== 'paid');
    return true;
};
