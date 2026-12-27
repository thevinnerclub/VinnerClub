// Call signaling over plain HTTP, kept in the database (Vercel cannot hold WebSockets).
//
// Same message protocol and rules as server/signaling.js (read that file for the room model, the session
// gate and the guest links). Differences:
//   - A person is a "peer" (the browser's random peerId). Messages for a peer wait in hx_sig_inbox until the
//     browser's long poll (GET /api/signal/poll) picks them up. Output of the hub is send(peerId, msg).
//   - Several server copies can run at once, so every rule reads and writes the database, not memory.
//   - A peer that stops polling for 25 s is treated as gone (the WebSocket version sees the socket close).
//   - Who may do what is checked here: `auth` = { staff, clientId, ip } comes from the API.
//   - Without a database (file store, tests) the same code runs on a memory adapter.
import { createHash, randomBytes } from 'node:crypto';

const ROOM_RE = /^[\w:.-]{1,128}$/;
const ID_RE = /^[\w-]{1,64}$/;
const DAY = 24 * 60 * 60 * 1000;
const CODE_RE = /^[a-z]{3}-[a-z]{4}-[a-z]{3}$/;
const GUEST_ROOM_RE = /:g-[a-z0-9]{10}$/;
const PIN_TRIES = 5;
const LOCK_MS = 15 * 60000;
const MAX_INVITES = 500;
/** A peer unseen for this long has left. */
export const STALE_MS = 25000;
const SWEEP_EVERY = 5000;
const INBOX_KEEP_MS = 2 * 60000;
const PEER_KEEP_MS = 10 * 60000;

const sha = (x) => createHash('sha256').update(String(x)).digest('hex');
const guestId = () => {
    const a = 'abcdefghijkmnopqrstuvwxyz23456789';
    return 'g-' + [...randomBytes(10)].map((b) => a[b % a.length]).join('');
};
const keyOf = (key) => (typeof key === 'string' && key.length >= 16 && key.length <= 80 ? sha(key) : '');
const clip = (v, n) => String(v ?? '').replace(/\s+/g, ' ').trim().slice(0, n);
const clone = (x) => JSON.parse(JSON.stringify(x));
const num = (v) => (v === null || v === undefined ? undefined : Number(v));

// ---- memory adapter (file store, tests)

function memAdapter(now) {
    const members = new Map(); // room -> Map(peerId -> { role, name, seen })
    const peers = new Map(); // peerId -> { who, seen }
    const states = new Map();
    const watch = new Map(); // room -> Set(peerId)
    const admitted = new Map(); // room -> Set(peerId)
    const inbox = []; // { id, peerId, msg, at }
    const invites = new Map(); // code -> doc
    let seq = 0;
    return {
        kind: 'memory',
        async members(room) {
            return [...(members.get(room) ?? [])].map(([peerId, p]) => ({ peerId, role: p.role, name: p.name }));
        },
        async addMember(room, peerId, role, name) {
            if (!members.has(room)) members.set(room, new Map());
            members.get(room).set(peerId, { role, name, seen: now() });
        },
        async delMember(room, peerId) {
            const m = members.get(room);
            const had = !!m?.delete(peerId);
            if (m && !m.size) members.delete(room);
            return had;
        },
        async memberRooms(peerId) {
            return [...members].filter(([, m]) => m.has(peerId)).map(([room]) => room);
        },
        async getState(room) {
            const s = states.get(room);
            return s ? { ...s } : null;
        },
        async setState(room, s) {
            states.set(room, { ...s });
        },
        async watchers(room) {
            return [...(watch.get(room) ?? [])];
        },
        async addWatch(room, peerId) {
            if (!watch.has(room)) watch.set(room, new Set());
            watch.get(room).add(peerId);
        },
        async delWatch(room, peerId) {
            const w = watch.get(room);
            w?.delete(peerId);
            if (w && !w.size) watch.delete(room);
        },
        async watchRooms(peerId) {
            return [...watch].filter(([, w]) => w.has(peerId)).map(([room]) => room);
        },
        async admit(room, peerId) {
            if (!admitted.has(room)) admitted.set(room, new Set());
            admitted.get(room).add(peerId);
        },
        async isAdmitted(room, peerId) {
            return !!admitted.get(room)?.has(peerId);
        },
        async clearAdmitted(room) {
            admitted.delete(room);
        },
        async pushMany(list) {
            for (const [peerId, msg] of list) inbox.push({ id: ++seq, peerId, msg: clone(msg), at: now() });
        },
        async read(peerId, after) {
            return inbox.filter((x) => x.peerId === peerId && x.id > after).slice(0, 200).map((x) => ({ id: x.id, msg: x.msg }));
        },
        /** Marks the peer (and its rooms) as seen. Returns { ok, prev }: ok is false when the peer id is held by another key; prev is when it was last seen, or null. */
        async touch(peerId, who, keyHash) {
            const cur = peers.get(peerId);
            if (cur?.keyHash && cur.keyHash !== keyHash) return { ok: false, prev: null };
            const prev = cur?.seen ?? null;
            peers.set(peerId, { who, seen: now(), keyHash });
            for (const m of members.values()) if (m.has(peerId)) m.get(peerId).seen = now();
            return { ok: true, prev };
        },
        async owns(peerId, keyHash) {
            return peers.get(peerId)?.keyHash === keyHash;
        },
        async delPeer(peerId) {
            peers.delete(peerId);
        },
        async alive(ids) {
            const cut = now() - STALE_MS;
            return new Set(ids.filter((id) => (peers.get(id)?.seen ?? 0) >= cut));
        },
        async staleMembers() {
            const cut = now() - STALE_MS;
            const out = [];
            for (const [room, m] of members) for (const [peerId, p] of m) if (p.seen < cut) out.push({ room, peerId });
            return out;
        },
        async getInvite(code) {
            const d = invites.get(code);
            return d ? clone(d) : null;
        },
        async listInvites() {
            return [...invites.values()].map(clone);
        },
        async inviteCount() {
            return invites.size;
        },
        /** fn(doc | null) returns { doc, ... } (doc: object saves, null deletes, undefined keeps). */
        async invite(code, fn) {
            const r = (await fn(invites.has(code) ? clone(invites.get(code)) : null)) ?? {};
            if (r.doc === null) invites.delete(code);
            else if (r.doc) invites.set(code, clone(r.doc));
            return r;
        },
        async purge() {
            const t = now();
            while (inbox.length && t - inbox[0].at > INBOX_KEEP_MS) inbox.shift();
            for (const [room, s] of [...states]) {
                if ((s.live && t - s.endsAt > DAY) || (!s.live && t - s.updatedAt > DAY)) {
                    states.delete(room);
                    admitted.delete(room);
                }
            }
            for (const [id, p] of [...peers]) {
                if (t - p.seen > PEER_KEEP_MS) {
                    peers.delete(id);
                    for (const room of [...watch.keys()]) this.delWatch(room, id);
                }
            }
        },
        async stats() {
            return { members: [...members.values()].reduce((n, m) => n + m.size, 0), rooms: members.size, live: [...states.values()].filter((s) => s.live).length, invites: invites.size };
        },
        async wipe(prefix) {
            for (const room of [...members.keys()]) if (room.startsWith(prefix)) members.delete(room);
        },
    };
}

// ---- Postgres adapter

function pgAdapter(store, now) {
    const q = async (text, params) => (await store.query(text, params)).rows;
    const at = () => new Date(now());
    const stateRow = (r) => (r ? { live: r.live, startedAt: num(r.started_at), endsAt: num(r.ends_at), ...(r.ended_at === null ? {} : { endedAt: num(r.ended_at) }), updatedAt: new Date(r.updated_at).getTime() } : null);
    return {
        kind: 'postgres',
        async members(room) {
            return (await q('select peer_id, role, name from hx_sig_members where room = $1', [room])).map((r) => ({ peerId: r.peer_id, role: r.role, name: r.name }));
        },
        async addMember(room, peerId, role, name) {
            await q(
                'insert into hx_sig_members (room, peer_id, role, name, seen_at) values ($1, $2, $3, $4, $5) on conflict (room, peer_id) do update set role = excluded.role, name = excluded.name, seen_at = excluded.seen_at',
                [room, peerId, role, name, at()],
            );
        },
        async delMember(room, peerId) {
            return (await q('delete from hx_sig_members where room = $1 and peer_id = $2 returning 1', [room, peerId])).length > 0;
        },
        async memberRooms(peerId) {
            return (await q('select room from hx_sig_members where peer_id = $1', [peerId])).map((r) => r.room);
        },
        async getState(room) {
            return stateRow((await q('select live, started_at, ends_at, ended_at, updated_at from hx_sig_state where room = $1', [room]))[0]);
        },
        async setState(room, s) {
            await q(
                'insert into hx_sig_state (room, live, started_at, ends_at, ended_at, updated_at) values ($1, $2, $3, $4, $5, $6) on conflict (room) do update set live = excluded.live, started_at = excluded.started_at, ends_at = excluded.ends_at, ended_at = excluded.ended_at, updated_at = excluded.updated_at',
                [room, !!s.live, s.startedAt, s.endsAt, s.endedAt ?? null, new Date(s.updatedAt ?? now())],
            );
        },
        async watchers(room) {
            return (await q('select peer_id from hx_sig_watch where room = $1', [room])).map((r) => r.peer_id);
        },
        async addWatch(room, peerId) {
            await q('insert into hx_sig_watch (room, peer_id) values ($1, $2) on conflict do nothing', [room, peerId]);
        },
        async delWatch(room, peerId) {
            await q('delete from hx_sig_watch where room = $1 and peer_id = $2', [room, peerId]);
        },
        async watchRooms(peerId) {
            return (await q('select room from hx_sig_watch where peer_id = $1', [peerId])).map((r) => r.room);
        },
        async admit(room, peerId) {
            await q('insert into hx_sig_admitted (room, peer_id) values ($1, $2) on conflict do nothing', [room, peerId]);
        },
        async isAdmitted(room, peerId) {
            return (await q('select 1 from hx_sig_admitted where room = $1 and peer_id = $2', [room, peerId])).length > 0;
        },
        async clearAdmitted(room) {
            await q('delete from hx_sig_admitted where room = $1', [room]);
        },
        async pushMany(list) {
            if (!list.length) return;
            await q('insert into hx_sig_inbox (peer_id, msg) select p, m::jsonb from unnest($1::text[], $2::text[]) as t(p, m)', [list.map((x) => x[0]), list.map((x) => JSON.stringify(x[1]))]);
        },
        async read(peerId, after) {
            return (await q('select id, msg from hx_sig_inbox where peer_id = $1 and id > $2 order by id limit 200', [peerId, after])).map((r) => ({ id: Number(r.id), msg: r.msg }));
        },
        async touch(peerId, who, keyHash) {
            const r = await q(
                `with prev as (select seen_at from hx_sig_peers where peer_id = $1),
                      up as (insert into hx_sig_peers (peer_id, who, seen_at, key_hash) values ($1, $2, $3, $4)
                             on conflict (peer_id) do update set who = excluded.who, seen_at = excluded.seen_at, key_hash = excluded.key_hash
                             where hx_sig_peers.key_hash is null or hx_sig_peers.key_hash = excluded.key_hash returning 1),
                      mem as (update hx_sig_members set seen_at = $3 where peer_id = $1 and exists (select 1 from up) returning 1)
                 select (select seen_at from prev) as prev, exists (select 1 from up) as ok`,
                [peerId, who, at(), keyHash],
            );
            return { ok: !!r[0]?.ok, prev: r[0]?.prev ? new Date(r[0].prev).getTime() : null };
        },
        async owns(peerId, keyHash) {
            return (await q('select 1 from hx_sig_peers where peer_id = $1 and key_hash = $2', [peerId, keyHash])).length > 0;
        },
        async delPeer(peerId) {
            await q('delete from hx_sig_peers where peer_id = $1', [peerId]);
        },
        async alive(ids) {
            if (!ids.length) return new Set();
            const r = await q('select peer_id from hx_sig_peers where peer_id = any($1::text[]) and seen_at >= $2', [ids, new Date(now() - STALE_MS)]);
            return new Set(r.map((x) => x.peer_id));
        },
        async staleMembers() {
            return (await q('select room, peer_id from hx_sig_members where seen_at < $1', [new Date(now() - STALE_MS)])).map((r) => ({ room: r.room, peerId: r.peer_id }));
        },
        async getInvite(code) {
            return (await q('select doc from hx_sig_invites where code = $1', [code]))[0]?.doc ?? null;
        },
        async listInvites() {
            return (await q('select doc from hx_sig_invites')).map((r) => r.doc);
        },
        async inviteCount() {
            return (await q('select count(*)::int as n from hx_sig_invites'))[0].n;
        },
        async invite(code, fn) {
            return store.tx(async (c) => {
                let row = (await c.query('select doc from hx_sig_invites where code = $1 for update', [code])).rows[0];
                const r = (await fn(row ? row.doc : null)) ?? {};
                if (r.doc === null) await c.query('delete from hx_sig_invites where code = $1', [code]);
                else if (r.doc) await c.query('insert into hx_sig_invites (code, doc, updated_at) values ($1, $2, now()) on conflict (code) do update set doc = excluded.doc, updated_at = now()', [code, JSON.stringify(r.doc)]);
                return r;
            });
        },
        async purge() {
            const t = now();
            await q("delete from hx_sig_inbox where at < now() - interval '2 minutes'");
            const gone = await q('delete from hx_sig_state where (live and ends_at < $1) or (not live and updated_at < $2) returning room', [t - DAY, new Date(t - DAY)]);
            if (gone.length) {
                await q('delete from hx_sig_admitted where room = any($1::text[])', [gone.map((x) => x.room)]);
                await q('delete from hx_sig_watch where room = any($1::text[])', [gone.map((x) => x.room)]);
            }
            const old = await q('delete from hx_sig_peers where seen_at < $1 returning peer_id', [new Date(t - PEER_KEEP_MS)]);
            if (old.length) await q('delete from hx_sig_watch where peer_id = any($1::text[])', [old.map((x) => x.peer_id)]);
        },
        async stats() {
            const r = await q(
                `select (select count(*)::int from hx_sig_members) as members, (select count(distinct room)::int from hx_sig_members) as rooms,
                        (select count(*)::int from hx_sig_state where live) as live, (select count(*)::int from hx_sig_invites) as invites`,
            );
            return r[0];
        },
        async wipe(prefix) {
            const like = `${prefix.replace(/[%_\\]/g, '\\$&')}%`;
            const rooms = (await q('select distinct room from hx_sig_state where room like $1', [like])).map((x) => x.room);
            await q('delete from hx_sig_members where room like $1', [like]);
            await q('delete from hx_sig_state where room like $1', [like]);
            await q('delete from hx_sig_watch where room like $1', [like]);
            await q('delete from hx_sig_admitted where room like $1', [like]);
            return rooms;
        },
    };
}

/**
 * @param {{ store: any, now?: () => number }} options
 */
export function createSignalHub({ store, now = Date.now }) {
    const a = typeof store?.query === 'function' && typeof store?.tx === 'function' ? pgAdapter(store, now) : memAdapter(now);
    let lastSweep = 0;

    const send = (peerId, msg) => a.pushMany([[peerId, msg]]);
    const publicState = (s) => (s ? { live: s.live, startedAt: s.startedAt, endsAt: s.endsAt, endedAt: s.endedAt } : null);

    async function pushState(room) {
        const msg = { type: 'room-state', room, state: publicState(await a.getState(room)), now: now() };
        const ids = new Set([...(await a.watchers(room)), ...(await a.members(room)).map((m) => m.peerId)]);
        await a.pushMany([...ids].map((id) => [id, msg]));
    }

    async function removePeer(room, peerId) {
        if (!(await a.delMember(room, peerId))) return;
        const left = await a.members(room);
        await a.pushMany(left.map((m) => [m.peerId, { type: 'peer-left', room, peerId }]));
    }

    async function setState(room, msg) {
        const prev = await a.getState(room);
        const t = now();
        if (msg.live !== true) {
            if (!prev || !prev.live) return; // nothing running to end
            await a.setState(room, { live: false, startedAt: prev.startedAt, endsAt: prev.endsAt, endedAt: t, updatedAt: t });
            await a.clearAdmitted(room);
            // Session over: nobody but the trainer stays in the room
            for (const p of await a.members(room)) {
                if (p.role !== 'client') continue;
                await send(p.peerId, { type: 'refused', room, reason: 'ended' });
                await removePeer(room, p.peerId);
            }
            await pushState(room);
            return;
        }
        const startedAt = Number(msg.startedAt);
        const endsAt = Number(msg.endsAt);
        if (!Number.isFinite(startedAt) || !Number.isFinite(endsAt) || endsAt <= 0) return;
        if (prev && prev.live && prev.startedAt === startedAt && prev.endsAt === endsAt) {
            await a.setState(room, { ...prev, updatedAt: t });
            return;
        }
        const fresh = !prev || prev.startedAt !== startedAt;
        if (fresh) await a.clearAdmitted(room); // a new session
        await a.setState(room, { live: true, startedAt, endsAt, updatedAt: t });
        if (fresh) void Promise.resolve(store?.audit?.('system', 'call_started', { room })).catch(() => 0);
        await pushState(room);
    }

    async function join(peerId, auth, room, msg) {
        if (msg.peerId !== undefined && String(msg.peerId) !== peerId) return send(peerId, { type: 'error', room, message: 'Peer id cannot change' });
        const role = msg.role === 'trainer' ? 'trainer' : 'client';
        const name = String(msg.name ?? '').slice(0, 80);

        if (role === 'trainer') {
            if (!auth.staff) return send(peerId, { type: 'error', room, message: 'Please sign in again.' });
        } else {
            // A client joins their own room (signed in), or the room they were admitted to (guests, meet links)
            const own = !!auth.clientId && room.slice(room.indexOf(':') + 1) === auth.clientId;
            const guest = GUEST_ROOM_RE.test(room);
            const was = await a.isAdmitted(room, peerId);
            if (!was && (guest || !own)) return send(peerId, { type: 'error', room, message: 'You are not allowed in this room.' });
            const st = await a.getState(room);
            const ok = !!st && st.live && (guest ? was : now() < st.endsAt || was);
            if (!ok) return send(peerId, { type: 'refused', room, reason: !st ? 'not-started' : !st.live ? 'ended' : 'over' });
            await a.admit(room, peerId);
        }

        // One trainer and one client per room. A newer connection with the same role replaces the older one.
        for (const p of await a.members(room)) {
            if (p.peerId !== peerId && p.role === role) {
                await send(p.peerId, { type: 'replaced', room });
                await removePeer(room, p.peerId);
            }
        }
        await a.addMember(room, peerId, role, name);
        const others = (await a.members(room)).filter((m) => m.peerId !== peerId);
        await send(peerId, { type: 'joined', room, peers: others });
        await a.pushMany(others.map((m) => [m.peerId, { type: 'peer-joined', room, peer: { peerId, role, name } }]));
    }

    // ---- guests (see the header of server/signaling.js)
    const pubKnock = (k) => ({ id: k.id, name: k.name, phone: k.phone, email: k.email, note: k.note, at: k.at, ...(k.ticket ? { ticket: k.ticket } : {}) });
    const owns = (inv, msg) => !!inv && inv.hostKey === sha(msg.hostKey ?? '');
    const toHosts = (outs, inv, msg, except = '') => {
        for (const h of inv.hosts) if (h !== except) outs.push([h, msg]);
    };
    const dropKnock = (outs, inv, id, tell, except = '') => {
        const k = inv.knocks[id];
        if (!k) return null;
        delete inv.knocks[id];
        if (tell) toHosts(outs, inv, { type: 'guest-gone', code: inv.code, guestId: id }, except);
        return k;
    };
    const closeOuts = (outs, inv) => {
        for (const k of Object.values(inv.knocks)) outs.push([k.peerId, { type: 'guest-closed', code: inv.code }]);
        toHosts(outs, inv, { type: 'guest-unhosted', code: inv.code });
    };

    async function onGuest(peerId, auth, msg) {
        const code = String(msg.code ?? '').toLowerCase();
        if (!CODE_RE.test(code)) return send(peerId, { type: 'guest-info', code, ok: false });
        const t = now();
        const hostOnly = ['guest-host', 'guest-unhost', 'guest-admit', 'guest-deny'].includes(msg.type);
        if (hostOnly && !auth.staff) return;
        const pre = await a.getInvite(code);
        const alive = pre ? await a.alive(pre.hosts) : new Set();

        if (msg.type === 'guest-info') {
            if (!pre || t > pre.endsAt + 15 * 60000) return send(peerId, { type: 'guest-info', code, ok: false });
            return send(peerId, { type: 'guest-info', code, ok: true, title: pre.title, coach: pre.coach, endsAt: pre.endsAt, access: pre.access, hostOnline: pre.hosts.some((h) => alive.has(h)), now: t });
        }

        const r = await a.invite(code, async (inv) => {
            const outs = [];
            switch (msg.type) {
                case 'guest-host': {
                    const pin = String(msg.pin ?? '');
                    const key = String(msg.hostKey ?? '');
                    const trainerId = String(msg.trainerId ?? '');
                    const endsAt = Number(msg.endsAt);
                    const access = ['pin', 'ask', 'open'].includes(msg.access) ? msg.access : 'pin';
                    if ((access === 'pin' && !/^\d{4,8}$/.test(pin)) || key.length < 16 || key.length > 80 || !ID_RE.test(trainerId) || !Number.isFinite(endsAt)) return {};
                    if (inv && !owns(inv, msg)) return { outs: [[peerId, { type: 'guest-error', code, message: 'That guest code is already in use. Make a new link.' }]] };
                    if (!inv && (await a.inviteCount()) >= MAX_INVITES) return { outs: [[peerId, { type: 'guest-error', code, message: 'Too many guest links are open on the call server.' }]] };
                    const next = inv ?? { code, knocks: {}, fails: {}, hosts: [], createdAt: t };
                    Object.assign(next, { access, pin: access === 'pin' ? sha(`${code}:${pin}`) : '', hostKey: sha(key), trainerId, title: clip(msg.title, 80), coach: clip(msg.coach, 60), endsAt });
                    if (!next.hosts.includes(peerId)) next.hosts.push(peerId);
                    outs.push([peerId, { type: 'guest-hosted', code }]);
                    for (const k of Object.values(next.knocks)) outs.push([peerId, { type: 'guest-knock', code, guest: pubKnock(k) }]);
                    return { doc: next, outs };
                }
                case 'guest-unhost':
                    if (!owns(inv, msg)) return {};
                    closeOuts(outs, inv);
                    return { doc: null, outs };
                case 'guest-knock': {
                    if (!inv || t > inv.endsAt + 15 * 60000) return { outs: [[peerId, { type: 'guest-closed', code }]] };
                    const f = inv.fails[auth.ip] ?? { n: 0, until: 0 };
                    if (inv.access === 'pin' && f.until > t) return { outs: [[peerId, { type: 'guest-locked', code, minutes: Math.ceil((f.until - t) / 60000) }]] };
                    if (inv.access === 'pin' && sha(`${code}:${String(msg.pin ?? '')}`) !== inv.pin) {
                        f.n += 1;
                        if (f.n >= PIN_TRIES) {
                            f.n = 0;
                            f.until = t + LOCK_MS;
                            inv.fails[auth.ip] = f;
                            toHosts(outs, inv, { type: 'guest-pinlock', code, at: t });
                            outs.push([peerId, { type: 'guest-locked', code, minutes: LOCK_MS / 60000 }]);
                            return { doc: inv, outs };
                        }
                        inv.fails[auth.ip] = f;
                        return { doc: inv, outs: [[peerId, { type: 'guest-pin', code, left: PIN_TRIES - f.n }]] };
                    }
                    delete inv.fails[auth.ip];
                    const name = clip(msg.name, 60);
                    const phone = clip(msg.phone, 20);
                    const gp = String(msg.peerId ?? peerId);
                    if (name.length < 2 || phone.replace(/\D/g, '').length < 7 || gp !== peerId) return { doc: inv, outs: [[peerId, { type: 'guest-bad', code, message: 'Please add your name and mobile number.' }]] };
                    // The same browser asking again (after a reconnect) replaces its earlier request
                    for (const k of Object.values(inv.knocks)) if (k.peerId === peerId) dropKnock(outs, inv, k.id, true);
                    if (Object.keys(inv.knocks).length >= 30) return { doc: inv, outs: [...outs, [peerId, { type: 'guest-full', code }]] };
                    // ticket: a signed-in client's proof of who they are; the coach's device checks it with the API
                    const ticket = typeof msg.ticket === 'string' && /^[\w.-]{10,600}$/.test(msg.ticket) ? msg.ticket : '';
                    const k = { id: guestId(), peerId, name, phone, email: clip(msg.email, 80), note: clip(msg.note, 140), at: t, ticket };
                    inv.knocks[k.id] = k;
                    outs.push([peerId, { type: 'guest-waiting', code, guestId: k.id, access: inv.access, hostOnline: inv.hosts.some((h) => alive.has(h)) }]);
                    toHosts(outs, inv, { type: 'guest-knock', code, guest: pubKnock(k) });
                    return { doc: inv, outs };
                }
                case 'guest-cancel': {
                    const k = inv?.knocks[String(msg.guestId ?? '')];
                    if (!k || k.peerId !== peerId) return {};
                    dropKnock(outs, inv, k.id, true);
                    return { doc: inv, outs };
                }
                case 'guest-admit': {
                    if (!owns(inv, msg)) return {};
                    const k = inv.knocks[String(msg.guestId ?? '')];
                    // A registered client (the coach checked their ticket) joins their own call room, not a guest room
                    const asClient = typeof msg.asClient === 'string' && ID_RE.test(msg.asClient) && !msg.asClient.startsWith('g-') && !!k?.ticket ? msg.asClient : '';
                    const room = `${inv.trainerId}:${asClient || k?.id}`;
                    const startedAt = Number(msg.startedAt);
                    const endsAt = Number(msg.endsAt);
                    if (!k || msg.room !== room || !Number.isFinite(startedAt) || !Number.isFinite(endsAt)) return {};
                    dropKnock(outs, inv, k.id, true, peerId); // the coach's other devices take it off their list
                    outs.push([peerId, { type: 'guest-admit-ok', code, guestId: k.id, room }]);
                    outs.push([k.peerId, { type: 'guest-admitted', code, guestId: k.id, room, coach: inv.coach }]);
                    return {
                        doc: inv,
                        outs,
                        // The room must be open before the guest is told to join it
                        before: async () => {
                            const prev = await a.getState(room);
                            if (!prev || !prev.live || (!asClient && prev.startedAt !== startedAt)) await a.setState(room, { live: true, startedAt, endsAt, updatedAt: t });
                            await a.admit(room, k.peerId);
                        },
                        after: () => pushState(room),
                    };
                }
                case 'guest-deny': {
                    if (!owns(inv, msg)) return {};
                    const k = dropKnock(outs, inv, String(msg.guestId ?? ''), true, peerId);
                    if (k) outs.push([k.peerId, { type: 'guest-denied', code, message: clip(msg.message, 160) }]);
                    return { doc: inv, outs };
                }
                default:
                    return {};
            }
        });
        await r.before?.();
        await a.pushMany(r.outs ?? []);
        await r.after?.();
    }

    async function one(peerId, auth, msg) {
        if (!msg || typeof msg !== 'object' || typeof msg.type !== 'string') return;
        if (msg.type.startsWith('guest-')) return onGuest(peerId, auth, msg);
        const room = typeof msg.room === 'string' ? msg.room : '';
        if (!ROOM_RE.test(room)) return;
        switch (msg.type) {
            case 'join':
                return join(peerId, auth, room, msg);
            case 'leave':
                return removePeer(room, peerId);
            case 'state':
                if (!auth.staff) return; // only the coach decides when a session is live
                return setState(room, msg);
            case 'watch':
                await a.addWatch(room, peerId);
                return send(peerId, { type: 'room-state', room, state: publicState(await a.getState(room)), now: now() });
            case 'unwatch':
                return a.delWatch(room, peerId);
            case 'signal': {
                const here = await a.members(room); // only members of a room can signal into it
                const to = String(msg.to ?? '');
                if (to === peerId || !here.some((m) => m.peerId === peerId) || !here.some((m) => m.peerId === to)) return;
                return send(to, { type: 'signal', room, from: peerId, data: msg.data ?? {} });
            }
            default:
        }
    }

    /** Remove peers that stopped polling, forget dead guest requests, and tidy old rows. At most every 5 s. */
    async function sweep() {
        const t = now();
        if (t - lastSweep < SWEEP_EVERY) return;
        lastSweep = t;
        for (const m of await a.staleMembers()) await removePeer(m.room, m.peerId);
        const list = await a.listInvites();
        if (list.length) {
            const alive = await a.alive([...new Set(list.flatMap((i) => [...i.hosts, ...Object.values(i.knocks).map((k) => k.peerId)]))]);
            for (const inv of list) {
                const expired = t > inv.endsAt + 2 * 3600e3;
                const deadKnocks = Object.values(inv.knocks).filter((k) => !alive.has(k.peerId));
                const deadHosts = inv.hosts.filter((h) => !alive.has(h));
                if (!expired && !deadKnocks.length && !deadHosts.length) continue;
                const r = await a.invite(inv.code, async (cur) => {
                    if (!cur) return {};
                    const outs = [];
                    if (expired) {
                        closeOuts(outs, cur);
                        return { doc: null, outs };
                    }
                    for (const k of Object.values(cur.knocks)) if (!alive.has(k.peerId)) dropKnock(outs, cur, k.id, true);
                    cur.hosts = cur.hosts.filter((h) => alive.has(h));
                    return { doc: cur, outs };
                });
                await a.pushMany(r.outs ?? []);
            }
        }
        await a.purge();
    }

    return {
        /** Run the messages one browser sent. auth = { staff, clientId, ip, label, peerKey }. Returns false when the peer key does not match. Database errors throw. */
        async handle(peerId, auth, msgs) {
            if (!ID_RE.test(String(peerId))) return true;
            const keyHash = keyOf(auth.peerKey);
            if (!keyHash) return false;
            await sweep();
            if (!(await a.touch(peerId, auth.label ?? 'anon', keyHash)).ok) return false;
            for (const m of (Array.isArray(msgs) ? msgs : []).slice(0, 50)) await one(peerId, auth, m);
            return true;
        },
        /**
         * Wait for messages after `after` (an inbox id). Returns { msgs: [{ id, msg }], last, resync }, or null when the peer key does not match.
         * resync: the peer was away so long it had been removed from its rooms; the browser should join again.
         */
        async poll(peerId, auth, after = 0, waitMs = 0) {
            if (!ID_RE.test(String(peerId))) return { msgs: [], last: after, resync: false };
            const keyHash = keyOf(auth?.peerKey);
            if (!keyHash) return null;
            await sweep();
            const t0 = await a.touch(peerId, auth?.label ?? 'anon', keyHash);
            if (!t0.ok) return null;
            const prev = t0.prev;
            const resync = prev === null || now() - prev > STALE_MS;
            const until = Date.now() + Math.max(0, Math.min(20000, waitMs));
            let beat = Date.now();
            for (; ;) {
                const msgs = await a.read(peerId, after);
                if (msgs.length || resync || Date.now() >= until) return { msgs, last: msgs.length ? msgs[msgs.length - 1].id : after, resync };
                await new Promise((r) => setTimeout(r, Math.min(400, until - Date.now())));
                if (Date.now() - beat > 8000) {
                    beat = Date.now();
                    await a.touch(peerId, auth?.label ?? 'anon', keyHash);
                }
            }
        },
        /** The browser closed or navigated away: leave every room now. */
        async leave(peerId, peerKey) {
            if (!ID_RE.test(String(peerId))) return true;
            const keyHash = keyOf(peerKey);
            if (!keyHash || !(await a.owns(peerId, keyHash))) return false;
            for (const room of await a.memberRooms(peerId)) await removePeer(room, peerId);
            for (const room of await a.watchRooms(peerId)) await a.delWatch(room, peerId);
            await a.delPeer(peerId); // its next poll then asks the browser to join its rooms again
            for (const inv of await a.listInvites()) {
                if (!inv.hosts.includes(peerId) && !Object.values(inv.knocks).some((k) => k.peerId === peerId)) continue;
                const r = await a.invite(inv.code, async (cur) => {
                    if (!cur) return {};
                    const outs = [];
                    for (const k of Object.values(cur.knocks)) if (k.peerId === peerId) dropKnock(outs, cur, k.id, true);
                    cur.hosts = cur.hosts.filter((h) => h !== peerId);
                    return { doc: cur, outs };
                });
                await a.pushMany(r.outs ?? []);
            }
            return true;
        },
        stats: () => a.stats(),
        /** Test helper: delete the rows of rooms whose name starts with prefix. */
        wipe: (prefix) => a.wipe(prefix),
        adapter: a.kind,
    };
}

export const SIGNAL_LIMITS = { maxMsgs: 50, maxMsgBytes: 64 * 1024 };
