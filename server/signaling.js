// Vinner call signaling server.
//
// Video and audio never pass through this server: browsers send media to each other
// directly over WebRTC. This socket only relays the small setup messages (offer, answer,
// network candidates) between the two people in a call room.
//
// Room model: one room per trainer/client pair ("<trainerId>:<clientId>"), at most one
// trainer and one client in it. A trainer joins many rooms at once to run parallel sessions.
//
// Session gate: the trainer publishes each room's session state (live, start, end time).
// A client may join a room only while its session is live and before its end time.
// A client already admitted to the running session may rejoin after a dropped connection.
// When the trainer ends the session, clients still in the room are removed.
//
// Guests (people without a Vinner account) join with a link and PIN:
//   trainer  guest-host {code, access, pin, hostKey, ...}  opens a guest link (re-sent after every reconnect).
//            Every one of the coach's devices hosts the same link (same hostKey), so any of them can admit.
//            access: 'pin' (PIN, then the coach admits), 'ask' (link only, the coach admits), 'open' (admitted at once).
//   guest    guest-info {code}                      what the link is for (title, coach, access)
//   guest    guest-knock {code, pin, name, phone, email, note, peerId}   asks to join; 5 wrong PINs lock for 15 min
//   trainer  guest-admit / guest-deny {code, hostKey, guestId, ...}. The first admit wins: that device gets
//            guest-admit-ok (and adds the guest's session), the others get guest-gone.
// An admitted guest gets their own room "<trainerId>:g-xxxxxxxxxx"; only that guest's connection may join it.
import { createHash, randomBytes } from 'node:crypto';
import { WebSocketServer } from 'ws';

const ROOM_RE = /^[\w:.-]{1,128}$/;
const ID_RE = /^[\w-]{1,64}$/;
const DAY = 24 * 60 * 60 * 1000;
const CODE_RE = /^[a-z]{3}-[a-z]{4}-[a-z]{3}$/;
const GUEST_ROOM_RE = /:g-[a-z0-9]{10}$/;
const PIN_TRIES = 5;
const LOCK_MS = 15 * 60000;
const sha = (x) => createHash('sha256').update(String(x)).digest('hex');
const guestId = () => {
    const a = 'abcdefghijkmnopqrstuvwxyz23456789';
    return 'g-' + [...randomBytes(10)].map((b) => a[b % a.length]).join('');
};
const clip = (v, n) => String(v ?? '').replace(/\s+/g, ' ').trim().slice(0, n);

/**
 * Attach the signaling WebSocket to an existing Node HTTP(S) server.
 * @param {import('node:http').Server} httpServer
 * @param {{ path?: string }} [options]
 */
/** Live numbers for the admin's System page. */
const stats = { since: Date.now(), servers: 0, sockets: 0, rooms: 0, live: 0 };
export const signalingStats = () => ({ ...stats });

export function attachSignaling(httpServer, { path = '/signal' } = {}) {
    stats.servers += 1;
    const wss = new WebSocketServer({ noServer: true, maxPayload: 256 * 1024 });
    /** @type {Map<string, Map<string, { ws: any, role: 'trainer' | 'client', name: string }>>} */
    const rooms = new Map();
    /** @type {Map<string, { live: boolean, startedAt: number, endsAt: number, endedAt?: number, updatedAt: number }>} */
    const states = new Map();
    /** @type {Map<string, Set<any>>} sockets watching a room's session state */
    const watchers = new Map();
    /** @type {Map<string, Set<string>>} clients admitted to the running session */
    const admitted = new Map();
    /** Guest links: code -> { pin, hostKey (hashed), trainerId, title, coach, endsAt, host, knocks, fails } */
    const invites = new Map();

    httpServer.on('upgrade', (req, socket, head) => {
        let pathname = '';
        try {
            pathname = new URL(req.url ?? '', 'http://localhost').pathname;
        } catch {
            return;
        }
        if (pathname !== path) return; // leave other upgrades (e.g. Vite hot reload) alone
        wss.handleUpgrade(req, socket, head, (ws) => wss.emit('connection', ws, req));
    });

    const tick = setInterval(() => {
        stats.sockets = wss.clients.size;
        stats.rooms = rooms.size;
        stats.live = [...states.values()].filter((s) => s.live).length;
        stats.guestLinks = invites.size;
    }, 5000);
    tick.unref?.();

    const send = (ws, msg) => {
        if (ws.readyState === 1) ws.send(JSON.stringify(msg));
    };
    const others = (peers, exceptId) => [...peers].filter(([id]) => id !== exceptId);

    const publicState = (room) => {
        const s = states.get(room);
        return s ? { live: s.live, startedAt: s.startedAt, endsAt: s.endsAt, endedAt: s.endedAt } : null;
    };

    function pushState(room) {
        const msg = { type: 'room-state', room, state: publicState(room), now: Date.now() };
        const w = watchers.get(room) ?? new Set();
        for (const ws of w) send(ws, msg);
        for (const [, p] of rooms.get(room) ?? []) if (!w.has(p.ws)) send(p.ws, msg);
    }

    function removePeer(room, peerId) {
        const peers = rooms.get(room);
        const p = peers?.get(peerId);
        if (!peers || !p) return;
        p.ws.rooms.delete(room);
        peers.delete(peerId);
        for (const [, q] of peers) send(q.ws, { type: 'peer-left', room, peerId });
        if (!peers.size) rooms.delete(room);
    }

    function setState(room, msg) {
        const prev = states.get(room);
        const now = Date.now();
        if (msg.live !== true) {
            if (!prev || !prev.live) return; // nothing running to end
            states.set(room, { live: false, startedAt: prev.startedAt, endsAt: prev.endsAt, endedAt: now, updatedAt: now });
            admitted.delete(room);
            // Session over: nobody but the trainer stays in the room
            for (const [id, p] of [...(rooms.get(room) ?? [])]) {
                if (p.role !== 'client') continue;
                send(p.ws, { type: 'refused', room, reason: 'ended' });
                removePeer(room, id);
            }
            pushState(room);
            return;
        }
        const startedAt = Number(msg.startedAt);
        const endsAt = Number(msg.endsAt);
        if (!Number.isFinite(startedAt) || !Number.isFinite(endsAt) || endsAt <= 0) return;
        if (prev && prev.live && prev.startedAt === startedAt && prev.endsAt === endsAt) {
            prev.updatedAt = now;
            return;
        }
        if (!prev || prev.startedAt !== startedAt) admitted.delete(room); // a new session
        states.set(room, { live: true, startedAt, endsAt, updatedAt: now });
        pushState(room);
    }

    function leave(ws, room) {
        ws.rooms.delete(room);
        const peers = rooms.get(room);
        if (!peers) return;
        const me = peers.get(ws.peerId);
        if (!me || me.ws !== ws) return; // already replaced by a newer connection
        removePeer(room, ws.peerId);
    }

    function unwatch(ws, room) {
        ws.watching.delete(room);
        const w = watchers.get(room);
        if (!w) return;
        w.delete(ws);
        if (!w.size) watchers.delete(room);
    }

    function join(ws, room, msg) {
        const peerId = String(msg.peerId ?? '');
        if (!ID_RE.test(peerId)) return send(ws, { type: 'error', room, message: 'Invalid peer id' });
        if (ws.peerId && ws.peerId !== peerId) return send(ws, { type: 'error', room, message: 'Peer id cannot change' });
        ws.peerId = peerId;
        const role = msg.role === 'trainer' ? 'trainer' : 'client';
        const name = String(msg.name ?? '').slice(0, 80);

        if (role === 'client') {
            const st = states.get(room);
            // A guest room only lets in the guest the coach admitted (by their connection id)
            const guest = GUEST_ROOM_RE.test(room);
            const ok = !!st && st.live && (guest ? !!admitted.get(room)?.has(peerId) : Date.now() < st.endsAt || !!admitted.get(room)?.has(peerId));
            if (!ok) return send(ws, { type: 'refused', room, reason: !st ? 'not-started' : !st.live ? 'ended' : 'over' });
            let a = admitted.get(room);
            if (!a) {
                a = new Set();
                admitted.set(room, a);
            }
            a.add(peerId);
        }

        let peers = rooms.get(room);
        if (!peers) {
            peers = new Map();
            rooms.set(room, peers);
        }
        // One trainer and one client per room. A newer connection with the same role
        // (another tab, or the same person on their phone) replaces the older one.
        for (const [id, p] of [...peers]) {
            if (id !== peerId && p.role === role) {
                send(p.ws, { type: 'replaced', room });
                removePeer(room, id);
            }
        }
        peers = rooms.get(room) ?? new Map();
        rooms.set(room, peers);
        peers.set(peerId, { ws, role, name });
        ws.rooms.add(room);

        send(ws, {
            type: 'joined',
            room,
            peers: others(peers, peerId).map(([id, p]) => ({ peerId: id, role: p.role, name: p.name })),
        });
        for (const [, p] of others(peers, peerId)) send(p.ws, { type: 'peer-joined', room, peer: { peerId, role, name } });
    }


    // ---- guests
    const pubKnock = (k) => ({ id: k.id, name: k.name, phone: k.phone, email: k.email, note: k.note, at: k.at, ...(k.ticket ? { ticket: k.ticket } : {}) });
    const owns = (inv, msg) => !!inv && inv.hostKey === sha(msg.hostKey ?? '');
    const hostsOnline = (inv) => [...inv.hosts].some((h) => h.readyState === 1);
    const toHosts = (inv, msg, except = null) => {
        for (const h of inv.hosts) if (h !== except) send(h, msg);
    };
    const dropKnock = (inv, id, tellHosts, except = null) => {
        const k = inv.knocks.get(id);
        if (!k) return null;
        inv.knocks.delete(id);
        k.ws.knocks?.delete(`${inv.code}|${id}`);
        if (tellHosts) toHosts(inv, { type: 'guest-gone', code: inv.code, guestId: id }, except);
        return k;
    };
    const closeInvite = (inv) => {
        for (const k of inv.knocks.values()) {
            send(k.ws, { type: 'guest-closed', code: inv.code });
            k.ws.knocks?.delete(`${inv.code}|${k.id}`);
        }
        for (const h of inv.hosts) h.hosting?.delete(inv.code);
        toHosts(inv, { type: 'guest-unhosted', code: inv.code });
        invites.delete(inv.code);
    };
    function onGuest(ws, msg) {
        const code = String(msg.code ?? '').toLowerCase();
        if (!CODE_RE.test(code)) return send(ws, { type: 'guest-info', code, ok: false });
        const inv = invites.get(code);
        const now = Date.now();
        switch (msg.type) {
            case 'guest-host': {
                const pin = String(msg.pin ?? '');
                const key = String(msg.hostKey ?? '');
                const trainerId = String(msg.trainerId ?? '');
                const endsAt = Number(msg.endsAt);
                const access = ['pin', 'ask', 'open'].includes(msg.access) ? msg.access : 'pin';
                if ((access === 'pin' && !/^\d{4,8}$/.test(pin)) || key.length < 16 || key.length > 80 || !ID_RE.test(trainerId) || !Number.isFinite(endsAt)) return;
                if (inv && !owns(inv, msg)) return send(ws, { type: 'guest-error', code, message: 'That guest code is already in use. Make a new link.' });
                if (!inv && invites.size >= 500) return send(ws, { type: 'guest-error', code, message: 'Too many guest links are open on the call server.' });
                const next = inv ?? { code, knocks: new Map(), fails: new Map(), hosts: new Set(), createdAt: now };
                Object.assign(next, { access, pin: access === 'pin' ? sha(`${code}:${pin}`) : '', hostKey: sha(key), trainerId, title: clip(msg.title, 80), coach: clip(msg.coach, 60), endsAt });
                next.hosts.add(ws);
                invites.set(code, next);
                ws.hosting.add(code);
                send(ws, { type: 'guest-hosted', code });
                for (const k of next.knocks.values()) send(ws, { type: 'guest-knock', code, guest: pubKnock(k) });
                return;
            }
            case 'guest-unhost':
                if (owns(inv, msg)) closeInvite(inv);
                return;
            case 'guest-info':
                if (!inv || now > inv.endsAt + 15 * 60000) return send(ws, { type: 'guest-info', code, ok: false });
                return send(ws, { type: 'guest-info', code, ok: true, title: inv.title, coach: inv.coach, endsAt: inv.endsAt, access: inv.access, hostOnline: hostsOnline(inv), now });
            case 'guest-knock': {
                if (!inv || now > inv.endsAt + 15 * 60000) return send(ws, { type: 'guest-closed', code });
                const f = inv.fails.get(ws.ip) ?? { n: 0, until: 0 };
                if (inv.access === 'pin' && f.until > now) return send(ws, { type: 'guest-locked', code, minutes: Math.ceil((f.until - now) / 60000) });
                if (inv.access === 'pin' && sha(`${code}:${String(msg.pin ?? '')}`) !== inv.pin) {
                    f.n += 1;
                    if (f.n >= PIN_TRIES) {
                        f.n = 0;
                        f.until = now + LOCK_MS;
                        inv.fails.set(ws.ip, f);
                        toHosts(inv, { type: 'guest-pinlock', code, at: now });
                        return send(ws, { type: 'guest-locked', code, minutes: LOCK_MS / 60000 });
                    }
                    inv.fails.set(ws.ip, f);
                    return send(ws, { type: 'guest-pin', code, left: PIN_TRIES - f.n });
                }
                inv.fails.delete(ws.ip);
                const name = clip(msg.name, 60);
                const phone = clip(msg.phone, 20);
                const peerId = String(msg.peerId ?? '');
                if (name.length < 2 || phone.replace(/\D/g, '').length < 7 || !ID_RE.test(peerId)) return send(ws, { type: 'guest-bad', code, message: 'Please add your name and mobile number.' });
                // The same browser asking again (after a reconnect) replaces its earlier request
                for (const k of [...inv.knocks.values()]) if (k.peerId === peerId) dropKnock(inv, k.id, true);
                if (inv.knocks.size >= 30) return send(ws, { type: 'guest-full', code });
                // ticket: a signed-in client's proof of who they are; the coach's device checks it with the API
                const ticket = typeof msg.ticket === 'string' && /^[\w.-]{10,600}$/.test(msg.ticket) ? msg.ticket : '';
                const k = { id: guestId(), ws, peerId, name, phone, email: clip(msg.email, 80), note: clip(msg.note, 140), at: now, ticket };
                inv.knocks.set(k.id, k);
                ws.knocks.add(`${code}|${k.id}`);
                send(ws, { type: 'guest-waiting', code, guestId: k.id, access: inv.access, hostOnline: hostsOnline(inv) });
                toHosts(inv, { type: 'guest-knock', code, guest: pubKnock(k) });
                return;
            }
            case 'guest-cancel': {
                const k = inv?.knocks.get(String(msg.guestId ?? ''));
                if (k && k.ws === ws) dropKnock(inv, k.id, true);
                return;
            }
            case 'guest-admit': {
                if (!owns(inv, msg)) return;
                const k = inv.knocks.get(String(msg.guestId ?? ''));
                // A registered client (the coach checked their ticket) joins their own call room, not a guest room
                const asClient = typeof msg.asClient === 'string' && ID_RE.test(msg.asClient) && !msg.asClient.startsWith('g-') && !!k?.ticket ? msg.asClient : '';
                const room = `${inv.trainerId}:${asClient || k?.id}`;
                const startedAt = Number(msg.startedAt);
                const endsAt = Number(msg.endsAt);
                if (!k || msg.room !== room || !Number.isFinite(startedAt) || !Number.isFinite(endsAt)) return;
                const prev = states.get(room);
                if (!prev || !prev.live || (!asClient && prev.startedAt !== startedAt)) states.set(room, { live: true, startedAt, endsAt, updatedAt: now });
                let a = admitted.get(room);
                if (!a) {
                    a = new Set();
                    admitted.set(room, a);
                }
                a.add(k.peerId);
                dropKnock(inv, k.id, true, ws); // the coach's other devices take it off their list
                send(ws, { type: 'guest-admit-ok', code, guestId: k.id, room });
                send(k.ws, { type: 'guest-admitted', code, guestId: k.id, room, coach: inv.coach });
                pushState(room);
                return;
            }
            case 'guest-deny': {
                if (!owns(inv, msg)) return;
                const k = dropKnock(inv, String(msg.guestId ?? ''), true, ws);
                if (k) send(k.ws, { type: 'guest-denied', code, message: clip(msg.message, 160) });
                return;
            }
            default:
        }
    }

    wss.on('connection', (ws, req) => {
        ws.ip = String(req?.headers?.['x-forwarded-for'] ?? '').split(',')[0].trim() || req?.socket?.remoteAddress || '?';
        ws.hosting = new Set();
        ws.knocks = new Set();
        ws.rooms = new Set();
        ws.watching = new Set();
        ws.peerId = '';
        ws.isAlive = true;
        ws.on('pong', () => {
            ws.isAlive = true;
        });
        ws.on('message', (raw) => {
            let msg;
            try {
                msg = JSON.parse(raw.toString());
            } catch {
                return;
            }
            if (!msg || typeof msg !== 'object') return;
            if (typeof msg.type === 'string' && msg.type.startsWith('guest-')) return onGuest(ws, msg);
            const room = typeof msg.room === 'string' ? msg.room : '';
            if (!ROOM_RE.test(room)) return;

            if (msg.type === 'join') join(ws, room, msg);
            else if (msg.type === 'leave') leave(ws, room);
            else if (msg.type === 'state') setState(room, msg); // production: only the trainer's signed token may do this
            else if (msg.type === 'watch') {
                let w = watchers.get(room);
                if (!w) {
                    w = new Set();
                    watchers.set(room, w);
                }
                w.add(ws);
                ws.watching.add(room);
                send(ws, { type: 'room-state', room, state: publicState(room), now: Date.now() });
            } else if (msg.type === 'unwatch') unwatch(ws, room);
            else if (msg.type === 'signal') {
                if (!ws.rooms.has(room)) return; // only members of a room can signal into it
                const target = rooms.get(room)?.get(String(msg.to ?? ''));
                if (target && target.ws !== ws) send(target.ws, { type: 'signal', room, from: ws.peerId, data: msg.data ?? {} });
            }
        });
        ws.on('close', () => {
            for (const code of ws.hosting) invites.get(code)?.hosts.delete(ws); // the link stays open; the coach's app reconnects
            for (const key of [...ws.knocks]) {
                const [code, id] = key.split('|');
                const inv = invites.get(code);
                if (inv) dropKnock(inv, id, true);
            }
            for (const room of [...ws.rooms]) leave(ws, room);
            for (const room of [...ws.watching]) unwatch(ws, room);
        });
        ws.on('error', () => {});
    });

    // Drop connections that silently died (phone went to sleep, Wi-Fi lost) and forget old sessions
    const heartbeat = setInterval(() => {
        for (const ws of wss.clients) {
            if (!ws.isAlive) {
                ws.terminate();
                continue;
            }
            ws.isAlive = false;
            ws.ping();
        }
        const now = Date.now();
        for (const inv of [...invites.values()]) if (now > inv.endsAt + 2 * 3600e3) closeInvite(inv);
        for (const [room, s] of states) {
            if ((s.live && now - s.endsAt > DAY) || (!s.live && now - s.updatedAt > DAY)) {
                states.delete(room);
                admitted.delete(room);
            }
        }
    }, 15000);
    heartbeat.unref?.();
    httpServer.on('close', () => {
        clearInterval(heartbeat);
        wss.close();
    });

    return wss;
}
