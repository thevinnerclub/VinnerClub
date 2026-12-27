// Guest links (coach side). Every live session or class always has a shareable link, like a meeting link.
// Navin picks per session who may use it: PIN required, Ask to join (link only), or Open (straight in).
//
// The link, PIN and admin key are worked out from a secret seed in Navin's synced settings plus the session's
// key (its class id, or its own id for a 1-on-1), so all of Navin's devices host the very same link: knocks reach
// every device, and any of them can admit. The first admit wins on the call server; only that device adds the
// guest's session record (clientId "g-...", details in session.guest), which then syncs to the others.
// Nothing is saved as a client and no workout log is kept for guests.
import { sessionPlan } from '../data';
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { sha256 } from '../auth';
import { sessionClient, uid, type AppState, type GuestAccess, type GuestRoom, type GuestSettings, type Session } from '../data';
import { buzz } from '../mobile';
import { useNow, useStore } from '../store';
import { Avatar, Badge, Icon, Modal } from '../ui';
import { request } from '../cloud/api';
import { useCalls } from './CallProvider';
import { roomFor } from './config';
import type { GuestMsg } from './SignalClient';
import { chime } from './useSpeaking';

export const MAX_GUESTS = 10;

/** A session or class that is running (or a guests-only room), with its link. */
export interface GuestUnit {
    key: string;
    name: string;
    templateId: string;
    start: string;
    startedAt: string;
    durationMin: number;
    sessions: Session[];
    room?: GuestRoom;
    access: GuestAccess;
    closed: boolean;
    code: string;
    pin: string;
    hostKey: string;
}

export interface Knock {
    code: string;
    id: string;
    name: string;
    phone: string;
    email?: string;
    note?: string;
    at: number;
    /** A signed-in client's ticket from the call server, and who it proved them to be. */
    ticket?: string;
    clientId?: string;
}

const LETTERS = 'abcdefghijkmnopqrstuvwxyz';
const randSeed = () => {
    const b = new Uint8Array(24);
    try {
        crypto.getRandomValues(b);
    } catch {
        for (let i = 0; i < b.length; i++) b[i] = Math.floor(Math.random() * 256);
    }
    return [...b].map((x) => x.toString(16).padStart(2, '0')).join('');
};

const memo = new Map<string, { code: string; pin: string; hostKey: string }>();
/** The same on every device for the same seed, session key and PIN turn. */
export const deriveLink = (seed: string, key: string, pinTurn = 0) => {
    const id = `${seed}|${key}|${pinTurn}`;
    const hit = memo.get(id);
    if (hit) return hit;
    const h = sha256(`${seed}|code|${key}`);
    const l = (i: number) => LETTERS[parseInt(h.slice(i * 2, i * 2 + 2), 16) % LETTERS.length];
    const code = `${l(0)}${l(1)}${l(2)}-${l(3)}${l(4)}${l(5)}${l(6)}-${l(7)}${l(8)}${l(9)}`;
    const pin = String(parseInt(sha256(`${seed}|pin|${key}|${pinTurn}`).slice(0, 12), 16) % 1e6).padStart(6, '0');
    const out = { code, pin, hostKey: sha256(`${seed}|host|${key}`).slice(0, 40) };
    memo.set(id, out);
    return out;
};

/** Same times the call server is told for a session (see CallProvider). */
export const roomTimes = (s: { start: string; startedAt?: string; durationMin: number }) => {
    const startedAt = new Date(s.startedAt ?? s.start).getTime();
    const begins = Math.max(new Date(s.start).getTime(), startedAt);
    return { startedAt, endsAt: begins + s.durationMin * 60000 };
};

export const unitKeyOf = (s: Session) => s.groupId ?? s.id;

/** Guest settings, made on first use. */
export const withGuestSettings = (s: AppState): AppState & { guestLinks: GuestSettings } =>
    s.guestLinks ? (s as AppState & { guestLinks: GuestSettings }) : { ...s, guestLinks: { seed: randSeed(), access: 'pin', links: {}, rooms: [] } };

/** Every running session or class (and guests-only room) with its link. */
export const guestUnits = (state: AppState, now = Date.now()): GuestUnit[] => {
    const gs = state.guestLinks;
    if (!gs) return [];
    const map = new Map<string, Omit<GuestUnit, 'access' | 'closed' | 'code' | 'pin' | 'hostKey'>>();
    for (const s of state.sessions) {
        if (s.status !== 'live') continue;
        const key = unitKeyOf(s);
        let u = map.get(key);
        if (!u) {
            const tpl = sessionPlan(state, s);
            u = { key, name: s.groupName ?? tpl?.name ?? 'Live session', templateId: s.templateId, start: s.start, startedAt: s.startedAt ?? s.start, durationMin: s.durationMin, sessions: [] };
            map.set(key, u);
        }
        u.sessions.push(s);
    }
    for (const r of gs.rooms) {
        if (r.endedAt || now > roomTimes(r).endsAt + 30 * 60000) continue;
        const u = map.get(r.key);
        if (u) u.room = r;
        else map.set(r.key, { key: r.key, name: r.name, templateId: r.templateId, start: r.start, startedAt: r.start, durationMin: r.durationMin, sessions: [], room: r });
    }
    return [...map.values()].map((u) => {
        const p = gs.links[u.key];
        // One kind of link: guests add their details and Navin lets them in (no PIN)
        return { ...u, access: 'ask' as GuestAccess, closed: !!p?.closed, ...deriveLink(gs.seed, u.key, p?.pinTurn ?? 0) };
    });
};

export const inviteLink = (u: Pick<GuestUnit, 'code'>) => `${window.location.origin}${import.meta.env.BASE_URL || '/'}#join/${u.code}`;
export const inviteText = (u: GuestUnit, coach: string) =>
    `Join my live training session "${u.name}" with ${coach} on Vinner.\n\n${inviteLink(u)}\n\nOpen the link, add your name and mobile, and ${coach.split(' ')[0]} will let you in.`;
export const localOnly = () => /^(localhost|127\.0\.0\.1|\[::1\])$/.test(window.location.hostname);

interface GuestsApi {
    enabled: boolean;
    units: GuestUnit[];
    knocks: Knock[];
    unitFor: (key: string | null | undefined) => GuestUnit | undefined;
    defaultAccess: GuestAccess;
    setAccess: (key: string, access: GuestAccess, asDefault?: boolean) => void;
    newPin: (key: string) => void;
    setClosed: (key: string, closed: boolean) => void;
    /** Start a session for guests only. Returns its key. */
    startRoom: (r: Omit<GuestRoom, 'key'>, access?: GuestAccess) => string;
    endRoom: (key: string) => void;
    admit: (k: Knock) => void;
    deny: (k: Knock, message?: string) => void;
    removeGuest: (sessionId: string) => void;
    openInvite: (key?: string | null) => void;
}

const Ctx = createContext<GuestsApi | null>(null);

export const GuestHost = ({ children }: { children: ReactNode }) => {
    const { state, update, notify, role, auth } = useStore();
    const calls = useCalls();
    const signal = calls.signal;
    // Navin on any of his devices. Amit's view never runs live sessions.
    const enabled = role.kind === 'trainer' && !!auth && auth.kind !== 'tech';
    const [knocks, setKnocks] = useState<Knock[]>([]);
    const [openFor, setOpenFor] = useState<string | null | undefined>(undefined);
    const now = useNow(20000);
    const units = useMemo(() => (enabled ? guestUnits(state, now) : []), [enabled, state, now]);
    const unitsRef = useRef(units);
    unitsRef.current = units;
    const clientsRef = useRef(state.clients);
    clientsRef.current = state.clients;
    const hosted = useRef(new Map<string, string>()); // code -> hostKey, as sent to the call server
    const pending = useRef(new Map<string, { k: Knock; key: string }>()); // admits waiting for the server's OK
    const notifyRef = useRef(notify);
    notifyRef.current = notify;

    // Make the seed once, so links exist for every live session
    const hasLive = state.sessions.some((s) => s.status === 'live');
    useEffect(() => {
        if (enabled && hasLive && !state.guestLinks) update((s) => withGuestSettings(s));
    }, [enabled, hasLive, !state.guestLinks, update]);

    const msgFor = useCallback(
        (u: GuestUnit) => ({
            type: 'guest-host',
            code: u.code,
            access: u.access,
            pin: u.access === 'pin' ? u.pin : '',
            hostKey: u.hostKey,
            trainerId: state.trainer.id,
            title: u.name,
            coach: state.trainer.name,
            endsAt: roomTimes(u).endsAt,
        }),
        [state.trainer.id, state.trainer.name],
    );

    // Open every link with the call server; close the ones whose session is over or that Navin turned off
    const sig = units.map((u) => `${u.code}:${u.access}:${u.pin}:${u.closed ? 0 : 1}:${u.name}:${u.durationMin}`).join('|');
    useEffect(() => {
        if (!enabled) return;
        const open = units.filter((u) => !u.closed);
        const keep = new Set(open.map((u) => u.code));
        for (const [code, hostKey] of [...hosted.current]) {
            if (keep.has(code)) continue;
            signal.request({ type: 'guest-unhost', code, hostKey });
            hosted.current.delete(code);
        }
        for (const u of open) {
            signal.request(msgFor(u));
            hosted.current.set(u.code, u.hostKey);
        }
        setKnocks((l) => l.filter((k) => keep.has(k.code)));
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [enabled, sig, signal, msgFor]);
    // ...and again after every reconnect, keeping the connection up while any link is open
    const anyOpen = units.some((u) => !u.closed);
    useEffect(() => {
        if (!enabled || !anyOpen) return;
        const release = signal.hold();
        const off = signal.onOpen(() => unitsRef.current.filter((u) => !u.closed).forEach((u) => signal.request(msgFor(u))));
        return () => {
            off();
            release();
        };
    }, [enabled, anyOpen, signal, msgFor]);

    // A guests-only room ends when its guests' sessions have all ended
    useEffect(() => {
        const rooms = state.guestLinks?.rooms ?? [];
        const done = rooms.filter((r) => !r.endedAt && state.sessions.some((s) => s.groupId === r.key) && !state.sessions.some((s) => s.groupId === r.key && s.status === 'live'));
        if (!done.length) return;
        const at = new Date().toISOString();
        const ids = new Set(done.map((r) => r.key));
        update((s) => (s.guestLinks ? { ...s, guestLinks: { ...s.guestLinks, rooms: s.guestLinks.rooms.map((r) => (ids.has(r.key) ? { ...r, endedAt: at } : r)) } } : s));
    }, [state.sessions, state.guestLinks?.rooms, update]);

    const liveGuests = (key: string) => state.sessions.filter((s) => s.status === 'live' && unitKeyOf(s) === key && s.guest).length;

    const admit = (k: Knock) => {
        const u = unitsRef.current.find((x) => x.code === k.code);
        if (!u) return;
        if (!k.clientId && liveGuests(u.key) + [...pending.current.values()].filter((p) => p.key === u.key).length >= MAX_GUESTS) return notify(`Up to ${MAX_GUESTS} guests at a time.`);
        const base = u.sessions[0] ?? u;
        pending.current.set(k.id, { k, key: u.key });
        // A registered client goes into their own call room (their sets are kept like any session)
        signal.request({ type: 'guest-admit', code: k.code, hostKey: u.hostKey, guestId: k.id, room: roomFor(state.trainer.id, k.clientId ?? k.id), ...(k.clientId ? { asClient: k.clientId } : {}), ...roomTimes(base) });
        setKnocks((l) => l.filter((x) => x.id !== k.id));
    };
    const admitRef = useRef(admit);
    admitRef.current = admit;

    // The server said yes: add the guest to the session (only this device does)
    const onAdmitted = (guestId: string) => {
        const p = pending.current.get(guestId);
        pending.current.delete(guestId);
        if (!p) return;
        const u = unitsRef.current.find((x) => x.key === p.key);
        if (!u) return;
        const base = u.sessions.find((s) => !s.guest) ?? u.sessions[0];
        const at = new Date().toISOString();
        const sess: Session = {
            id: uid('s'),
            trainerId: state.trainer.id,
            clientId: p.k.clientId ?? p.k.id,
            templateId: base?.templateId ?? u.templateId,
            ...(base?.exercises ? { exercises: base.exercises.map((e) => ({ ...e })), planName: base.planName } : {}),
            ...(p.k.clientId ? { viaLink: true } : {}),
            start: base?.start ?? u.start,
            startedAt: base?.startedAt ?? u.startedAt,
            durationMin: base?.durationMin ?? u.durationMin,
            status: 'live',
            currentExercise: base?.currentExercise ?? 0,
            unplanned: true,
            groupId: u.key,
            groupName: u.name,
            ...(p.k.clientId ? {} : { guest: { name: p.k.name, phone: p.k.phone, email: p.k.email, note: p.k.note, joinedAt: at } }),
        };
        // A 1-on-1 becomes a small class (its key stays the same, so the link does too)
        // Already in (they rejoined, or the answer came twice): keep the one session, no second tile
        update((s) =>
            s.sessions.some((x) => x.status === 'live' && x.clientId === sess.clientId)
                ? s
                : {
                      ...s,
                      sessions: [...s.sessions.map((x) => (x.status === 'live' && x.id === u.key && !x.groupId ? { ...x, groupId: u.key, groupName: u.name } : x)), sess],
                  },
        );
        // No camera here: Navin may be admitting from his phone while the call runs on his laptop
        notifyRef.current(p.k.clientId ? `${p.k.name} is joining with the meet link` : `${p.k.name} ${u.access === 'open' ? 'joined with the open link' : 'is joining as a guest'}`);
    };
    const onAdmittedRef = useRef(onAdmitted);
    onAdmittedRef.current = onAdmitted;

    useEffect(() => {
        if (!enabled) return;
        return signal.onAny((m: GuestMsg) => {
            if (!m.code || !unitsRef.current.some((u) => u.code === m.code)) return;
            if (m.type === 'guest-knock') {
                const g = (m.guest ?? {}) as Partial<Knock>;
                if (!g.id || !g.name) return;
                const k0: Knock = { code: m.code, id: String(g.id), name: String(g.name), phone: String(g.phone ?? ''), email: g.email ? String(g.email) : undefined, note: g.note ? String(g.note) : undefined, at: Number(g.at) || Date.now(), ticket: g.ticket ? String(g.ticket) : undefined };
                const go = (k: Knock) => {
                    const u = unitsRef.current.find((x) => x.code === m.code);
                    if (u?.access === 'open') return admitRef.current(k); // straight in (the first of Navin's devices wins)
                    setKnocks((list) => {
                        if (list.some((x) => x.id === k.id)) return list;
                        chime();
                        buzz([30, 60, 30]);
                        return [...list, k];
                    });
                };
                // A signed-in client: check who they are, so they join as themselves, not as a guest
                if (!k0.ticket) return go(k0);
                request<{ ok: boolean; clientId?: string; name?: string }>('/api/meet/check', { method: 'POST', body: { ticket: k0.ticket }, timeout: 8000 })
                    .then((r) => {
                        const c = r?.ok && r.clientId ? clientsRef.current.find((x) => x.id === r.clientId) : undefined;
                        go(c ? { ...k0, clientId: c.id, name: c.name } : k0);
                    })
                    .catch(() => go(k0));
            } else if (m.type === 'guest-admit-ok') onAdmittedRef.current(String(m.guestId));
            else if (m.type === 'guest-gone') {
                pending.current.delete(String(m.guestId));
                setKnocks((list) => list.filter((x) => x.id !== m.guestId));
            } else if (m.type === 'guest-error') notifyRef.current(String(m.message ?? 'The meet link could not be opened.'));
            else if (m.type === 'guest-pinlock') notifyRef.current('Someone typed a wrong guest PIN 5 times. Their device is locked out for 15 min.');
        });
    }, [enabled, signal]);

    const patchLink = (key: string, f: (p: GuestSettings['links'][string] | undefined, gs: GuestSettings) => Partial<GuestSettings['links'][string]>) =>
        update((s0) => {
            const s = withGuestSettings(s0);
            const gs = s.guestLinks;
            return { ...s, guestLinks: { ...gs, links: { ...gs.links, [key]: { ...gs.links[key], ...f(gs.links[key], gs), at: new Date().toISOString() } } } };
        });

    const deny = (k: Knock, message?: string) => {
        const u = unitsRef.current.find((x) => x.code === k.code);
        if (u) signal.request({ type: 'guest-deny', code: k.code, hostKey: u.hostKey, guestId: k.id, message: message ?? '' });
        setKnocks((l) => l.filter((x) => x.id !== k.id));
    };

    const removeGuest = (sessionId: string) => {
        const s = state.sessions.find((x) => x.id === sessionId);
        if (!s) return;
        const call = calls.getCall(roomFor(s.trainerId, s.clientId));
        const mins = Math.max(1, Math.round(((call?.connectedMs() ?? 0) || Date.now() - new Date(s.startedAt ?? s.start).getTime()) / 60000));
        update((st) => ({ ...st, sessions: st.sessions.map((x) => (x.id === sessionId ? { ...x, status: 'completed', endedAt: new Date().toISOString(), minutesAttended: mins, restUntil: undefined } : x)) }));
        notify(`${s.guest?.name ?? 'The guest'} left the session`);
    };

    // Clean up links of sessions that ended more than 2 days ago
    useEffect(() => {
        const gs = state.guestLinks;
        if (!enabled || !gs) return;
        const cut = Date.now() - 2 * 864e5;
        const old = Object.entries(gs.links).filter(([, p]) => Date.parse(p.at) < cut).map(([k]) => k);
        const oldRooms = gs.rooms.filter((r) => Date.parse(r.endedAt ?? r.start) < cut);
        if (!old.length && !oldRooms.length) return;
        update((s) =>
            s.guestLinks
                ? { ...s, guestLinks: { ...s.guestLinks, links: Object.fromEntries(Object.entries(s.guestLinks.links).filter(([k]) => !old.includes(k))), rooms: s.guestLinks.rooms.filter((r) => !oldRooms.includes(r)) } }
                : s,
        );
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [enabled, !!state.guestLinks]);

    const api: GuestsApi = {
        enabled,
        units,
        knocks,
        unitFor: (key) => (key ? units.find((u) => u.key === key) : undefined),
        defaultAccess: state.guestLinks?.access ?? 'pin',
        setAccess: (key, access, asDefault) =>
            update((s0) => {
                const s = withGuestSettings(s0);
                const gs = s.guestLinks;
                return { ...s, guestLinks: { ...gs, ...(asDefault ? { access } : {}), links: { ...gs.links, [key]: { ...gs.links[key], access, at: new Date().toISOString() } } } };
            }),
        newPin: (key) => patchLink(key, (p) => ({ pinTurn: (p?.pinTurn ?? 0) + 1 })),
        setClosed: (key, closed) => patchLink(key, () => ({ closed })),
        startRoom: (r, access) => {
            const key = uid('g');
            update((s0) => {
                const s = withGuestSettings(s0);
                const gs = s.guestLinks;
                return { ...s, guestLinks: { ...gs, rooms: [...gs.rooms, { ...r, key }], links: access ? { ...gs.links, [key]: { access, at: new Date().toISOString() } } : gs.links } };
            });
            return key;
        },
        endRoom: (key) =>
            update((s) => (s.guestLinks ? { ...s, guestLinks: { ...s.guestLinks, rooms: s.guestLinks.rooms.map((r) => (r.key === key ? { ...r, endedAt: new Date().toISOString() } : r)) } } : s)),
        admit,
        deny,
        removeGuest,
        openInvite: (key) => setOpenFor(key ?? null),
    };

    return (
        <Ctx.Provider value={api}>
            {children}
            {enabled && <style>{guestHostCss}</style>}
            {enabled && knocks.length > 0 && <Lobby />}
            {enabled && openFor !== undefined && <InviteModal unitKey={openFor} onClose={() => setOpenFor(undefined)} />}
        </Ctx.Provider>
    );
};

export const useGuests = () => {
    const c = useContext(Ctx);
    if (!c) throw new Error('GuestHost missing');
    return c;
};

const ago = (t: number) => {
    const s = Math.max(0, Math.round((Date.now() - t) / 1000));
    return s < 60 ? 'just now' : `${Math.round(s / 60)} min ago`;
};

/** Floating "asking to join" card, on every page and every one of Navin's devices. */
const Lobby = () => {
    const g = useGuests();
    const { setView } = useStore();
    useNow(15000);
    const list = g.knocks;
    const titleOf = (k: Knock) => g.units.find((u) => u.code === k.code)?.name ?? 'Live session';
    return createPortal(
        <div className="globby" role="alertdialog" aria-label="Guests asking to join" aria-live="assertive">
            <div className="globbyh">
                <Icon name="users" size={16} />
                <b>{list.length === 1 ? 'Someone wants to join' : `${list.length} people want to join`}</b>
                {list.length > 1 && (
                    <button className="btn sm" onClick={() => list.forEach(g.admit)}>
                        Admit all
                    </button>
                )}
            </div>
            <div className="globbyl">
                {list.slice(0, 5).map((k) => (
                    <div key={k.id} className="glk">
                        <Avatar name={k.name} size={38} />
                        <div className="glkt">
                            <b>{k.name}</b>{k.clientId && <Badge tone="good">Your client</Badge>}
                            <small>
                                {k.phone}
                                {k.email ? ` · ${k.email}` : ''}
                            </small>
                            {k.note && <small className="glknote">“{k.note}”</small>}
                            <small className="muted">
                                Guest · {titleOf(k)} · {ago(k.at)}
                            </small>
                        </div>
                        <div className="glkb">
                            <button className="btn sm ghost" onClick={() => g.deny(k)} aria-label={`Turn away ${k.name}`}>
                                Deny
                            </button>
                            <button
                                className="btn sm primary"
                                onClick={() => {
                                    g.admit(k);
                                    setView('sessions');
                                }}
                            >
                                Admit
                            </button>
                        </div>
                    </div>
                ))}
                {list.length > 5 && <small className="muted">and {list.length - 5} more</small>}
            </div>
        </div>,
        document.body,
    );
};

const copy = async (text: string, notify: (m: string) => void, what: string) => {
    try {
        await navigator.clipboard.writeText(text);
        notify(`${what} copied`);
    } catch {
        window.prompt(`Copy the ${what.toLowerCase()}:`, text);
    }
};

/** The link for a running session: share it, choose who may use it, see who is waiting and who is in. */
const InviteModal = ({ unitKey, onClose }: { unitKey: string | null; onClose: () => void }) => {
    const g = useGuests();
    const { state, notify } = useStore();
    const calls = useCalls();
    const [pick, setPick] = useState<string>(unitKey ?? g.units[0]?.key ?? '');
    const u = g.units.find((x) => x.key === (unitKey ?? pick)) ?? (unitKey ? undefined : g.units[0]);
    const coach = state.trainer.name;
    const unitLabel = (x: GuestUnit) => {
        const people = x.sessions.filter((s) => !s.guest).map((s) => sessionClient(state, s)?.name.split(' ')[0] ?? 'Client');
        return `${x.name}${people.length ? ` · ${people.join(', ')}` : ' · open session'}`;
    };

    if (!u)
        return (
            <Modal title="Meet link" onClose={onClose} footer={<button className="btn primary" onClick={onClose}>OK</button>}>
                <p className="muted" style={{ marginTop: 0 }}>Every live session gets a meet link. Start a session (Start now) and it will be here.</p>
            </Modal>
        );

    const link = inviteLink(u);
    const text = inviteText(u, coach);
    const canShare = typeof navigator.share === 'function';
    const guestsIn = u.sessions.filter((s) => s.guest);
    const waiting = g.knocks.filter((k) => k.code === u.code);

    return (
        <Modal
            title={`Meet link · ${u.name}`}
            onClose={onClose}
            footer={
                <>
                    {u.closed ? (
                        <button className="btn" onClick={() => g.setClosed(u.key, false)}>
                            <Icon name="link" size={14} /> Turn the link back on
                        </button>
                    ) : (
                        <button className="btn ghost" style={{ color: 'var(--bad)' }} onClick={() => g.setClosed(u.key, true)}>
                            <Icon name="stop" size={14} /> Turn the link off
                        </button>
                    )}
                    {u.room && !u.sessions.some((s) => s.status === 'live') && (
                        <button className="btn ghost" onClick={() => { g.endRoom(u.key); onClose(); }}>
                            End this session
                        </button>
                    )}
                    <button className="btn primary" onClick={onClose}>
                        Done
                    </button>
                </>
            }
        >
            <div className="ginv">
                {!unitKey && g.units.length > 1 && (
                    <label className="field">
                        <span>Which session</span>
                        <select className="input" value={u.key} onChange={(e) => setPick(e.target.value)}>
                            {g.units.map((x) => (
                                <option key={x.key} value={x.key}>
                                    {unitLabel(x)}
                                </option>
                            ))}
                        </select>
                    </label>
                )}
                {u.closed && <div className="ginvwarn">The link is off: nobody can use it to join. Turn it back on to share it.</div>}
                {localOnly() && !u.closed && (
                    <div className="ginvwarn">
                        <Icon name="flame" size={14} /> This address only works on this computer. For people on your Wi-Fi run <code>npm run dev:lan</code> and open the https address; for anyone else, use
                        the deployed site.
                    </div>
                )}
                {calls.signalStatus !== 'open' && <div className="ginvwarn">Can't reach the call server right now, so guests can't join yet.</div>}

                <div className="ginvrow">
                    <span className="ginvlab">Link</span>
                    <code className="ginvlink">{link}</code>
                    <button className="btn sm" onClick={() => void copy(link, notify, 'Link')}>
                        <Icon name="copy" size={14} /> Copy
                    </button>
                </div>
                <div className="ginvshare">
                    <button className="btn" onClick={() => void copy(text, notify, 'Invite')}>
                        <Icon name="clipboard" size={15} /> Copy invite
                    </button>
                    <a className="btn" href={`https://wa.me/?text=${encodeURIComponent(text)}`} target="_blank" rel="noopener noreferrer">
                        <Icon name="chat" size={15} /> WhatsApp
                    </a>
                    {canShare && (
                        <button className="btn" onClick={() => void navigator.share({ title: `Join ${u.name}`, text }).catch(() => undefined)}>
                            <Icon name="share" size={15} /> Share
                        </button>
                    )}
                </div>
                <small className="muted">Guests open the link, add their name and mobile, and wait. You let them in from any of your devices.</small>

                <div className="ginvsec">
                    <b>Waiting to join ({waiting.length})</b>
                    {waiting.length ? (
                        waiting.map((k) => (
                            <div key={k.id} className="ginvp">
                                <Avatar name={k.name} size={30} />
                                <span>
                                    <b>{k.name}</b>{k.clientId && <Badge tone="good">Your client</Badge>}
                                    <small className="muted">
                                        {k.phone}
                                        {k.email ? ` · ${k.email}` : ''}
                                        {k.note ? ` · “${k.note}”` : ''}
                                    </small>
                                </span>
                                <button className="btn sm ghost" onClick={() => g.deny(k)}>
                                    Deny
                                </button>
                                <button className="btn sm primary" onClick={() => g.admit(k)}>
                                    Admit
                                </button>
                            </div>
                        ))
                    ) : (
                        <small className="muted">Nobody yet. You’ll hear a chime when someone asks.</small>
                    )}
                </div>
                <div className="ginvsec">
                    <b>
                        Guests in the session ({guestsIn.filter((s) => s.status === 'live').length} of {MAX_GUESTS})
                    </b>
                    {guestsIn.length ? (
                        guestsIn.map((s) => (
                            <div key={s.id} className="ginvp">
                                <Avatar name={s.guest?.name ?? 'Guest'} size={30} />
                                <span>
                                    <b>{s.guest?.name}</b>
                                    <small className="muted">
                                        {calls.getCall(roomFor(s.trainerId, s.clientId))?.status === 'connected' ? 'On video' : 'Connecting'} · {s.guest?.phone}
                                    </small>
                                </span>
                                <button className="btn sm ghost" onClick={() => g.removeGuest(s.id)}>
                                    Remove
                                </button>
                            </div>
                        ))
                    ) : (
                        <small className="muted">None yet.</small>
                    )}
                </div>
            </div>
        </Modal>
    );
};

/** On Live sessions: guests-only sessions that nobody has joined yet. */
export const GuestLinkCard = () => {
    const g = useGuests();
    const waiting = g.units.filter((u) => u.room && !u.sessions.length);
    if (!g.enabled || !waiting.length) return null;
    return (
        <>
            {waiting.map((u) => (
                <div key={u.key} className="card ginvcard">
                    <Icon name="link" size={18} />
                    <span>
                        <b>{u.name} is live</b>
                        <small className="muted">
                            {g.knocks.filter((k) => k.code === u.code).length
                                ? `${g.knocks.filter((k) => k.code === u.code).length} asking to join`
                                : 'Share the link. Admit people as they ask.'}
                        </small>
                    </span>
                    <button className="btn sm" onClick={() => g.openInvite(u.key)}>
                        Show link
                    </button>
                    <button className="btn sm ghost" onClick={() => g.endRoom(u.key)}>
                        End
                    </button>
                </div>
            ))}
        </>
    );
};

export const guestHostCss = `
.globby{position:fixed;z-index:95;right:18px;bottom:18px;width:min(400px,calc(100vw - 24px));background:var(--surface);color:var(--ink);border:1px solid var(--line);border-radius:16px;box-shadow:0 24px 60px -18px rgba(0,0,0,.5);padding:12px;animation:glIn .22s cubic-bezier(.2,.8,.2,1)}
@keyframes glIn{from{transform:translateY(12px);opacity:0}to{transform:none;opacity:1}}
.globbyh{display:flex;align-items:center;gap:8px;padding:2px 4px 10px;border-bottom:1px solid var(--line2)}
.globbyh b{flex:1;font-size:14.5px}
.globbyh svg{color:var(--energy,#C2410C)}
.globbyl{display:flex;flex-direction:column;gap:2px;max-height:min(60vh,420px);overflow-y:auto;padding-top:6px}
.glk{display:flex;align-items:center;gap:10px;padding:8px 4px;border-bottom:1px solid var(--line2)}
.glk:last-child{border-bottom:0}
.glkt{display:flex;flex-direction:column;min-width:0;flex:1}
.glkt b{font-size:14px}
.glkt small{font-size:12px;overflow-wrap:anywhere}
.glknote{font-style:italic}
.glkb{display:flex;gap:6px;flex:none}
@media (max-width:860px){.globby{left:10px;right:10px;width:auto;top:calc(10px + env(safe-area-inset-top));bottom:auto}}
.ginv{display:flex;flex-direction:column;gap:12px}
.ginvwarn{font-size:13px;padding:8px 10px;border-radius:10px;background:color-mix(in srgb,#F59E0B 14%,transparent);color:var(--ink)}
.ginvwarn code{font-size:12px}
.ginvacc{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:8px}
@media (max-width:560px){.ginvacc{grid-template-columns:minmax(0,1fr)}}
.ginvopt{display:flex;flex-direction:column;gap:2px;text-align:left;padding:10px 12px;border-radius:12px;border:1.5px solid var(--line);background:var(--surface);color:var(--ink);font:inherit;cursor:pointer}
.ginvopt b{display:flex;align-items:center;gap:6px;font-size:13.5px}
.ginvopt small{font-size:12px;color:var(--muted)}
.ginvopt.on{border-color:var(--accent);background:color-mix(in srgb,var(--accent) 8%,var(--surface))}
.ginvopt:focus-visible{outline:2px solid var(--accent);outline-offset:2px}
.ginvrow{display:flex;align-items:center;gap:10px;flex-wrap:wrap}
.ginvlab{width:34px;font-size:12px;font-weight:700;color:var(--muted);text-transform:uppercase;letter-spacing:.04em}
.ginvlink{flex:1;min-width:0;font-size:13px;padding:8px 10px;border-radius:10px;background:var(--line2);overflow-wrap:anywhere}
.ginvpin{flex:1;font-size:26px;letter-spacing:.12em;font-variant-numeric:tabular-nums}
.ginvcheck{display:flex;gap:10px;align-items:flex-start;cursor:pointer;font-size:14px}
.ginvcheck input{width:18px;height:18px;margin-top:2px;accent-color:var(--accent)}
.ginvcheck small{display:block;font-size:12.5px;color:var(--muted)}
.ginvshare{display:flex;gap:8px;flex-wrap:wrap}
.ginvsec{display:flex;flex-direction:column;gap:6px;padding-top:10px;border-top:1px solid var(--line2)}
.ginvsec>b{font-size:13.5px}
.ginvp{display:flex;align-items:center;gap:10px}
.ginvp>span{display:flex;flex-direction:column;min-width:0;flex:1}
.ginvp small{font-size:12px;overflow-wrap:anywhere}
.ginvcard{display:flex;align-items:center;gap:12px;margin-bottom:12px;flex-wrap:wrap}
.ginvcard>svg{color:var(--energy,#C2410C)}
.ginvcard>span{display:flex;flex-direction:column;flex:1;min-width:180px}
.vguest{font-size:10.5px;font-weight:800;letter-spacing:.05em;text-transform:uppercase;padding:1px 6px;border-radius:99px;background:var(--energy,#C2410C);color:#fff;margin-left:4px}
.guestbox{display:flex;flex-direction:column;gap:3px;margin-top:8px;padding:8px 10px;border-radius:10px;background:var(--line2);font-size:13px}
.guestbox span{display:flex;align-items:center;gap:6px;overflow-wrap:anywhere}
.guestbox small{font-size:11.5px}
.sgacc{display:flex;flex-direction:column;gap:6px;margin-top:14px}
.sgacc>b{font-size:13.5px}
`;
