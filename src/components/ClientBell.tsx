// The client's notification bell: what changed in their training, kept on this device per client (last 60).
// Worked out from the client's own data as it syncs: sessions booked, moved or cancelled by the coach, answers to
// their requests, the session starting soon or live now, new invoices and payments due, messages from the coach,
// and coach notes on their workouts. The first time it runs it only remembers what is there (no flood of old news).
import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { annActive, announcementFor, type AppState } from '../data';
import { useNow, useStore, type View } from '../store';
import { fmtDay, fmtTime, Icon, inr } from '../ui';
import { chime } from '../video/useSpeaking';

type Kind = 'booked' | 'moved' | 'cancel' | 'reply' | 'live' | 'reminder' | 'payment' | 'message' | 'note';
export interface CNotif {
    id: string;
    at: number;
    kind: Kind;
    title: string;
    body: string;
    ref?: string;
    read?: boolean;
}
interface Snap {
    s: Record<string, { st: string; start: string; req?: string }>;
    a: Record<string, string>;
    i: Record<string, string>;
    n: Record<string, string>;
}

const KIND: Record<Kind, { icon: string; label: string; view: View; group: string }> = {
    booked: { icon: 'calendar', label: 'Booked', view: 'sessions', group: 'sessions' },
    moved: { icon: 'repeat', label: 'Moved', view: 'sessions', group: 'sessions' },
    cancel: { icon: 'x', label: 'Cancelled', view: 'sessions', group: 'sessions' },
    reply: { icon: 'chat', label: 'Reply', view: 'sessions', group: 'sessions' },
    live: { icon: 'video', label: 'Live', view: 'sessions', group: 'sessions' },
    reminder: { icon: 'clock', label: 'Reminder', view: 'sessions', group: 'sessions' },
    payment: { icon: 'wallet', label: 'Payment', view: 'finance', group: 'payments' },
    message: { icon: 'broadcast', label: 'Message', view: 'sessions', group: 'messages' },
    note: { icon: 'edit', label: 'Coach note', view: 'analytics', group: 'messages' },
};
const FILTERS: Array<[string, string]> = [
    ['all', 'All'],
    ['sessions', 'Sessions'],
    ['payments', 'Payments'],
    ['messages', 'Messages'],
];

// ---- per-client list on this device
const LKEY = (id: string) => `hybrix-cnotifs-${id}`;
const SKEY = (id: string) => `hybrix-csnap-${id}`;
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
        /* storage full: kept for this visit */
    }
};
const lists = new Map<string, CNotif[]>();
const subs = new Set<() => void>();
const getList = (id: string) => {
    if (!lists.has(id)) lists.set(id, read<CNotif[]>(LKEY(id), []));
    return lists.get(id)!;
};
const setList = (id: string, l: CNotif[]) => {
    lists.set(id, l.slice(0, 60));
    write(LKEY(id), lists.get(id));
    subs.forEach((f) => f());
};
const useList = (id: string) => {
    const [, bump] = useState(0);
    useEffect(() => {
        const f = () => bump((x) => x + 1);
        subs.add(f);
        return () => {
            subs.delete(f);
        };
    }, []);
    return getList(id);
};

const when = (iso: string) => `${fmtDay(iso)}, ${fmtTime(iso)}`;

/** What happened since the last look, plus things that are true right now (live, starting soon, overdue, new messages). */
export const scanClient = (state: AppState, clientId: string, snap: Snap | null, now = Date.now()): { events: CNotif[]; snap: Snap } => {
    const coach = state.trainer.name.split(' ')[0];
    const tpl = (id: string) => state.templates.find((t) => t.id === id)?.name ?? 'Training session';
    const me = state.clients.find((c) => c.id === clientId);
    const sessions = state.sessions.filter((s) => s.clientId === clientId);
    const asks = (state.asks ?? []).filter((a) => a.clientId === clientId);
    const invoices = state.invoices.filter((i) => i.clientId === clientId || i.memberIds?.includes(clientId));
    const logs = state.logs.filter((l) => l.clientId === clientId);
    const out: CNotif[] = [];
    const first = !snap;
    const old: Snap = snap ?? { s: {}, a: {}, i: {}, n: {} };

    for (const s of sessions) {
        const p = old.s[s.id];
        const start = Date.parse(s.start);
        // Things that are true now
        if (s.status === 'live') out.push({ id: `live:${s.id}:${s.startedAt ?? s.start}`, at: Date.parse(s.startedAt ?? s.start) || now, kind: 'live', title: `${coach} started your session`, body: `${tpl(s.templateId)} · tap to join`, ref: s.id });
        if (s.status === 'scheduled' && start > now && start - now <= 60 * 60000)
            out.push({ id: `soon:${s.id}:${s.start}`, at: start - 60 * 60000 > now - 3600e3 ? Math.max(now - 1, start - 60 * 60000) : now, kind: 'reminder', title: `Session at ${fmtTime(s.start)}`, body: `${tpl(s.templateId)} with ${coach} · in ${Math.max(1, Math.round((start - now) / 60000))} min`, ref: s.id });
        if (first) continue;
        // Changes since last time
        if (!p) {
            if (s.status === 'scheduled' && start > now && !s.askId) out.push({ id: `book:${s.id}`, at: now, kind: 'booked', title: `${coach} booked a session`, body: `${when(s.start)} · ${tpl(s.templateId)} · ${s.durationMin} min`, ref: s.id });
            continue;
        }
        if (s.status === 'scheduled' && p.start !== s.start && p.st === 'scheduled') {
            const asked = p.req === 'pending' && s.request?.status !== 'pending';
            out.push({ id: `move:${s.id}:${s.start}`, at: now, kind: 'moved', title: asked ? `${coach} moved your session as you asked` : `${coach} moved a session`, body: `Now ${when(s.start)} (was ${when(p.start)})${s.moveReason && !asked ? ` · “${s.moveReason}”` : ''}`, ref: s.id });
        } else if (p.req === 'pending' && s.request?.status === 'declined')
            out.push({ id: `keep:${s.id}:${s.request.at}`, at: now, kind: 'reply', title: `${coach} kept your session time`, body: `${when(s.start)}${s.request.reply ? ` · “${s.request.reply}”` : ''}`, ref: s.id });
        if (s.status === 'cancelled' && p.st !== 'cancelled' && s.cancelledBy === 'trainer')
            out.push({ id: `cancel:${s.id}`, at: Date.parse(s.cancelledAt ?? '') || now, kind: 'cancel', title: `${coach} cancelled a session`, body: `${when(s.start)}${s.cancelReason ? ` · “${s.cancelReason}”` : ''}`, ref: s.id });
    }
    for (const a of asks) {
        if (first || old.a[a.id] !== 'pending' || a.status === 'pending') continue;
        const booked = a.sessionId ? sessions.find((s) => s.id === a.sessionId) : undefined;
        if (a.status === 'approved')
            out.push({ id: `ask:${a.id}`, at: Date.parse(a.decidedAt ?? '') || now, kind: 'booked', title: `${coach} booked the session you asked for`, body: `${booked ? when(booked.start) : ''}${a.reply ? ` · “${a.reply}”` : ''}`, ref: a.sessionId });
        if (a.status === 'declined') out.push({ id: `ask:${a.id}`, at: Date.parse(a.decidedAt ?? '') || now, kind: 'reply', title: `${coach} couldn't fit your request`, body: a.reply ? `“${a.reply}”` : 'Ask again for another time.' });
    }
    const today = new Date(now).toISOString().slice(0, 10);
    for (const i of invoices) {
        if (!first && !old.i[i.id] && i.status !== 'paid') out.push({ id: `inv:${i.id}`, at: Date.parse(i.issued) || now, kind: 'payment', title: 'New invoice', body: `${inr(i.amount)} · ${i.description} · due ${fmtDay(i.due)}`, ref: i.id });
        if (i.status === 'overdue' || (i.status !== 'paid' && i.due < today)) out.push({ id: `over:${i.id}`, at: Date.parse(i.due) || now, kind: 'payment', title: 'Payment overdue', body: `${inr(i.amount)} · ${i.description}`, ref: i.id });
        else if (i.status !== 'paid' && i.due === today) out.push({ id: `due:${i.id}`, at: now, kind: 'payment', title: 'Payment due today', body: `${inr(i.amount)} · ${i.description}`, ref: i.id });
    }
    const seen = me?.annSeenAt ? Date.parse(me.annSeenAt) : 0;
    for (const a of state.announcements ?? []) {
        if (!announcementFor(a, clientId) || !annActive(a, now)) continue;
        const t = Date.parse(a.createdAt);
        if (t <= seen || (first && now - t > 7 * 864e5)) continue;
        out.push({ id: `ann:${a.id}`, at: t || now, kind: 'message', title: a.important ? `Important: ${a.title}` : `${coach}: ${a.title}`, body: a.body.slice(0, 140), ref: a.id });
    }
    for (const l of logs) {
        if (first || !l.coachNote || old.n[l.id] === l.coachNote) continue;
        out.push({ id: `note:${l.id}:${l.coachNote.length}`, at: now, kind: 'note', title: `${coach} left a note on your workout`, body: `${l.title}: “${l.coachNote.slice(0, 120)}”`, ref: l.id });
    }

    // Remember everything seen (kept even if something briefly drops out while syncing)
    const next: Snap = { s: { ...old.s }, a: { ...old.a }, i: { ...old.i }, n: { ...old.n } };
    for (const s of sessions) next.s[s.id] = { st: s.status, start: s.start, ...(s.request?.status ? { req: s.request.status } : {}) };
    for (const a of asks) next.a[a.id] = a.status;
    for (const i of invoices) next.i[i.id] = i.status;
    for (const l of logs) if (l.coachNote) next.n[l.id] = l.coachNote;
    const cut = now - 90 * 864e5;
    for (const [k, v] of Object.entries(next.s)) if (Date.parse(v.start) < cut) delete next.s[k];
    return { events: out, snap: next };
};

/** Is this still waiting for the client? (Otherwise it shows greyed out.) */
const stillOpen = (state: AppState, clientId: string, n: CNotif, now: number) => {
    if (n.kind === 'live') return state.sessions.some((s) => s.id === n.ref && s.status === 'live');
    if (n.kind === 'reminder') return state.sessions.some((s) => s.id === n.ref && s.status === 'scheduled' && Date.parse(s.start) > now);
    if (n.kind === 'payment') return state.invoices.some((i) => i.id === n.ref && i.status !== 'paid');
    if (n.kind === 'message') {
        const me = state.clients.find((c) => c.id === clientId);
        const a = (state.announcements ?? []).find((x) => x.id === n.ref);
        return !!a && (!me?.annSeenAt || Date.parse(me.annSeenAt) < Date.parse(a.createdAt));
    }
    return true;
};

/** Watches the client's data and adds to their list. Mount once. */
export const ClientEvents = ({ clientId }: { clientId: string }) => {
    const { state } = useStore();
    const now = useNow(60000);
    useEffect(() => {
        if (!state.clients.some((c) => c.id === clientId)) return; // data not here yet
        const snap = read<Snap | null>(SKEY(clientId), null);
        const { events, snap: next } = scanClient(state, clientId, snap, now);
        write(SKEY(clientId), next);
        const cur = getList(clientId);
        const fresh = events.filter((e) => !cur.some((x) => x.id === e.id));
        if (!fresh.length) return;
        setList(clientId, [...fresh.sort((a, b) => b.at - a.at), ...cur]);
        if (snap && fresh.some((e) => ['booked', 'moved', 'cancel', 'reply', 'message', 'note'].includes(e.kind))) chime();
    }, [state, clientId, now]);
    return null;
};

export const ClientBell = ({ clientId, compact = false }: { clientId: string; compact?: boolean }) => {
    const { state, setView } = useStore();
    const now = useNow(60000);
    const list = useList(clientId);
    const [open, setOpen] = useState(false);
    const [filter, setFilter] = useState('all');
    const unread = list.filter((n) => !n.read).length;
    const shown = list.filter((n) => filter === 'all' || KIND[n.kind]?.group === filter);
    const markAll = () => setList(clientId, list.map((n) => ({ ...n, read: true })));
    return (
        <span className="nbwrap">
            <button className={`nbbtn${compact ? ' compact' : ''}`} aria-label={unread ? `Notifications, ${unread} new` : 'Notifications'} aria-expanded={open} onClick={() => setOpen((o) => !o)}>
                <Icon name="bell" size={18} />
                {unread > 0 && <span className="nbdot">{unread > 9 ? '9+' : unread}</span>}
            </button>
            {open &&
                createPortal(
                    <div className="nbback" onMouseDown={(e) => e.target === e.currentTarget && setOpen(false)}>
                        <style>{clientBellCss}</style>
                        <div className="nbpanel" role="dialog" aria-label="Notifications">
                            <div className="nbhead">
                                <b>Notifications</b>
                                {unread > 0 && (
                                    <button className="linkbtn" onClick={markAll}>
                                        Mark all read
                                    </button>
                                )}
                                <button className="remx" aria-label="Close" onClick={() => setOpen(false)}>
                                    <Icon name="x" size={15} />
                                </button>
                            </div>
                            <div className="nbfilters" role="group" aria-label="Show">
                                {FILTERS.map(([k, l]) => (
                                    <button key={k} className={`chip${filter === k ? ' on' : ''}`} aria-pressed={filter === k} onClick={() => setFilter(k)}>
                                        {l}
                                    </button>
                                ))}
                            </div>
                            {shown.length ? (
                                <ul className="nblist">
                                    {shown.map((n) => {
                                        const k = KIND[n.kind] ?? KIND.reminder;
                                        const done = !stillOpen(state, clientId, n, now);
                                        return (
                                            <li key={n.id}>
                                                <button
                                                    className={`k-${n.kind}${n.read ? '' : ' new'}${done && (n.kind === 'live' || n.kind === 'reminder' || n.kind === 'payment') ? ' done' : ''}`}
                                                    onClick={() => {
                                                        setList(clientId, getList(clientId).map((x) => (x.id === n.id ? { ...x, read: true } : x)));
                                                        setOpen(false);
                                                        setView(k.view);
                                                    }}
                                                >
                                                    <span className="nbic">
                                                        <Icon name={k.icon} size={15} />
                                                    </span>
                                                    <span className="nbtext">
                                                        <b>{n.title}</b>
                                                        {n.body && <small>{n.body}</small>}
                                                        <em>
                                                            {k.label} · {fmtDay(new Date(n.at).toISOString())}, {fmtTime(new Date(n.at).toISOString())}
                                                        </em>
                                                    </span>
                                                </button>
                                            </li>
                                        );
                                    })}
                                </ul>
                            ) : (
                                <p className="nbempty">
                                    <Icon name="bell" size={22} />
                                    {list.length ? 'Nothing here.' : `No notifications yet. When ${state.trainer.name.split(' ')[0]} books, moves or cancels a session, answers a request, sends a message or an invoice, it shows up here.`}
                                </p>
                            )}
                            {list.length > 0 && (
                                <div className="nbfoot">
                                    <span className="muted">Kept on this device</span>
                                    <button className="linkbtn muted" onClick={() => setList(clientId, [])}>
                                        Clear all
                                    </button>
                                </div>
                            )}
                        </div>
                    </div>,
                    document.body,
                )}
        </span>
    );
};

const clientBellCss = `
.nblist button.k-booked .nbic{background:color-mix(in srgb,var(--good) 14%,transparent);color:var(--good)}
.nblist button.new.k-booked .nbic{background:var(--good);color:#fff}
.nblist button.k-moved .nbic,.nblist button.k-reply .nbic{background:rgba(var(--accent-rgb,31,111,235),.12);color:var(--accent)}
.nblist button.new.k-moved .nbic,.nblist button.new.k-reply .nbic{background:var(--accent);color:#fff}
.nblist button.k-live .nbic{background:var(--energy,#C2410C);color:#fff}
.nblist button.k-message .nbic,.nblist button.k-note .nbic{background:color-mix(in srgb,#8B5CF6 14%,transparent);color:#7C3AED}
.nblist button.new.k-message .nbic,.nblist button.new.k-note .nbic{background:#7C3AED;color:#fff}
`;
