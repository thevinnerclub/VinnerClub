// Checks call signaling over HTTP (the Vercel-friendly path): npm run test:signal-http
//   SIGNAL_TEST_DB=1 npm run test:signal-http   also runs two separate API instances on the real database
//                                               (DATABASE_URL from .env.local); it removes its own rows afterwards.
import assert from 'node:assert/strict';
import { createApi } from '../server/api.js';
import { adminFrom, adminVer, hashPassword, signToken } from '../server/auth.js';
import { loadEnvFiles } from '../server/env.js';
import { createSignalHub } from '../server/signalhub.js';
import { fileStore, pgStore } from '../server/store.js';

let failed = 0;
const check = (cond, label) => {
    console.log(`${cond ? 'PASS' : 'FAIL'}  ${label}`);
    if (!cond) failed++;
};
const TEST_ENV = { HYBRIX_ADMIN_PASSWORD: 'zz-test-admin-pass', HYBRIX_TECH_PASSWORD: 'zz-test-tech-pass', HYBRIX_TOKEN_SECRET: 'zz-test-token-secret' };
const quiet = { warn() { }, error: console.error };

/** One browser: sends messages and long-polls its inbox through an API instance's handler. */
const peer = (api, id, { token = '', ip = id } = {}) => {
    const headers = token ? { authorization: `Bearer ${token}` } : {};
    const key = `key-of-${id}-0123456789`;
    const p = {
        id,
        key,
        inbox: [],
        after: 0,
        resync: false,
        async send(...msgs) {
            return api.handle({ method: 'POST', path: '/api/signal/send', body: { peerId: id, key, msgs }, headers, ip });
        },
        async pump(wait = 0) {
            const r = await api.handle({ method: 'GET', path: '/api/signal/poll', query: { peer: id, key, after: String(p.after), wait: String(wait) }, headers, ip });
            assert.equal(r.status, 200);
            p.after = r.body.last;
            p.resync = r.body.resync;
            p.inbox.push(...r.body.msgs.map((x) => x.msg));
            return r.body;
        },
        has: (fn) => p.inbox.some(fn),
        count: (fn) => p.inbox.filter(fn).length,
    };
    return p;
};
const settle = async (...peers) => {
    for (const p of peers) await p.pump();
};

// ---- 1. Every scenario of the WebSocket smoke test, over HTTP

{
    const api = createApi({ store: fileStore(null), env: TEST_ENV, log: quiet });
    const call = (method, path, body, token) => api.handle({ method, path, body, headers: token ? { authorization: `Bearer ${token}` } : {}, ip: 'setup' });
    const login = (u) => ({ username: u, salt: 's', hash: hashPassword('s', 'zz-pass-1234'), version: 1, updatedAt: '' });
    const ids = ['c1', 'c2', 'c3', 'c4', 'c5'];
    const state = {
        version: 17,
        trainer: { id: 't-1', name: 'Navin', email: 'navin@vinner.club' },
        clients: ids.map((id, i) => ({ id, name: `Client ${id}`, phone: `+91 98110 4512${i}`, login: login(`user-${id}`) })),
        templates: [], sessions: [], invoices: [], expenses: [], library: [], logs: [], weights: [], progression: {}, theme: {}, reports: {},
    };
    let r = await call('POST', '/api/auth/login', { username: 'navin', password: TEST_ENV.HYBRIX_ADMIN_PASSWORD });
    assert.equal(r.status, 200);
    const staffToken = r.body.token;
    r = await call('POST', '/api/import', { state }, staffToken);
    assert.equal(r.status, 200);
    const tokenOf = async (id) => (await call('POST', '/api/auth/login', { username: `user-${id}`, password: 'zz-pass-1234' })).body.token;

    const coach = peer(api, 'coach', { token: staffToken });
    const clients = [];
    for (const id of ['c1', 'c2', 'c3']) clients.push(peer(api, id, { token: await tokenOf(id) }));
    const room = (id) => `t-1:${id}`;
    const joinAsClient = (p, id = p.id) => p.send({ type: 'join', room: room(id), peerId: p.id, role: 'client', name: p.id });
    const refused = (p, reason) => p.count((m) => m.type === 'refused' && (!reason || m.reason === reason));

    // Before the coach starts: watching shows no session, joining is refused
    await clients[0].send({ type: 'watch', room: room('c1') });
    await joinAsClient(clients[0]);
    await settle(clients[0]);
    check(clients[0].has((m) => m.type === 'room-state' && m.state === null), 'client sees no session before the coach starts');
    check(refused(clients[0], 'not-started') === 1, 'client cannot join before the coach starts the session');

    // Coach starts three sessions, one per client room
    const now = Date.now();
    await coach.send(...clients.map((c) => ({ type: 'state', room: room(c.id), live: true, startedAt: now, endsAt: now + 3600e3 })));
    await settle(clients[0]);
    check(clients[0].has((m) => m.type === 'room-state' && m.state?.live === true), 'watching client is told the session started');

    await coach.send(...clients.map((c) => ({ type: 'join', room: room(c.id), peerId: 'coach', role: 'trainer', name: 'Navin' })));
    for (const c of clients) await joinAsClient(c);
    await settle(coach, ...clients);
    check(clients.every((c) => c.has((m) => m.type === 'joined' && m.peers.length === 1 && m.peers[0].peerId === 'coach')), 'each client finds only the coach in its room');
    check(coach.count((m) => m.type === 'peer-joined') === 3, 'coach is told all three clients joined');

    await coach.send({ type: 'signal', room: room('c1'), to: 'c1', data: { description: { type: 'offer', sdp: 'x' } } });
    await clients[1].send({ type: 'signal', room: room('c2'), to: 'coach', data: { candidate: { candidate: 'y' } } });
    await settle(coach, ...clients);
    check(clients[0].has((m) => m.type === 'signal' && m.from === 'coach'), 'offer relayed coach to client 1');
    check(coach.has((m) => m.type === 'signal' && m.from === 'c2'), 'candidate relayed client 2 to coach');

    await clients[2].send({ type: 'signal', room: room('c1'), to: 'c1', data: { description: { type: 'offer', sdp: 'z' } } });
    await settle(...clients);
    check(!clients[0].has((m) => m.type === 'signal' && m.from === 'c3'), 'client 3 cannot signal into client 1 room without joining');

    // Coach ends client 2's session: client 2 is removed and cannot come back
    await coach.send({ type: 'state', room: room('c2'), live: false });
    await settle(coach, ...clients);
    check(refused(clients[1], 'ended') === 1, 'client 2 is removed when the coach ends the session');
    check(coach.has((m) => m.type === 'peer-left' && m.peerId === 'c2'), 'coach is told client 2 left');
    await joinAsClient(clients[1]);
    await settle(clients[1]);
    check(refused(clients[1], 'ended') === 2, 'client 2 cannot rejoin an ended session');

    // End time passed: a client who was never in the session cannot join
    const late = peer(api, 'c4', { token: await tokenOf('c4') });
    await coach.send({ type: 'state', room: room('c4'), live: true, startedAt: now - 7200e3, endsAt: now - 1000 });
    await joinAsClient(late);
    await settle(late);
    check(refused(late, 'over') === 1, 'client cannot join after the session end time');

    // ---- auth rules (new in the HTTP version)
    const anon = peer(api, 'anon');
    await anon.send({ type: 'state', room: room('c5'), live: true, startedAt: now, endsAt: now + 3600e3 });
    await anon.send({ type: 'watch', room: room('c5') });
    await settle(anon);
    check(anon.has((m) => m.type === 'room-state' && m.state === null), 'a state published without a staff token is ignored');

    const c1b = peer(api, 'c1-other-tab', { token: await tokenOf('c1') });
    await c1b.send({ type: 'join', room: room('c3'), peerId: c1b.id, role: 'client', name: 'x' });
    await c1b.send({ type: 'join', room: room('c1'), peerId: c1b.id, role: 'trainer', name: 'x' });
    await settle(c1b);
    check(c1b.count((m) => m.type === 'error') === 2 && !c1b.has((m) => m.type === 'joined'), 'a client token cannot join another client room or act as trainer');
    await anon.send({ type: 'join', room: room('c3'), peerId: anon.id, role: 'client', name: 'x' });
    await settle(anon);
    check(anon.has((m) => m.type === 'error') && !anon.has((m) => m.type === 'joined'), 'someone not signed in and not admitted cannot join a client room');

    // ---- a newer connection with the same role replaces the older one
    const coach2 = peer(api, 'coach2', { token: staffToken });
    await coach2.send({ type: 'join', room: room('c1'), peerId: 'coach2', role: 'trainer', name: 'Navin' });
    await settle(coach, coach2, clients[0]);
    check(coach.has((m) => m.type === 'replaced' && m.room === room('c1')), 'the older coach connection is told it was replaced');
    check(clients[0].has((m) => m.type === 'peer-left' && m.peerId === 'coach') && clients[0].has((m) => m.type === 'peer-joined' && m.peer.peerId === 'coach2'), 'client sees the old coach leave and the new one join');

    // ---- guest link: PIN, knock, admit, join
    const code = 'abc-defg-hij';
    const hostKey = 'host-key-0123456789';
    await coach.send({ type: 'guest-host', code, pin: '4321', access: 'pin', hostKey, trainerId: 't-1', title: 'Trial', coach: 'Navin', endsAt: now + 3600e3 });
    await settle(coach);
    check(coach.has((m) => m.type === 'guest-hosted'), 'coach opens a guest link');
    const gA = peer(api, 'guest-a', { ip: 'ip-a' });
    await gA.send({ type: 'guest-info', code });
    for (let i = 0; i < 5; i++) await gA.send({ type: 'guest-knock', code, pin: '0000', name: 'Asha', phone: '9811045120', peerId: gA.id });
    await gA.send({ type: 'guest-knock', code, pin: '4321', name: 'Asha', phone: '9811045120', peerId: gA.id });
    await settle(gA);
    check(gA.has((m) => m.type === 'guest-info' && m.ok && m.hostOnline), 'guest sees the link and that the coach is online');
    check(gA.count((m) => m.type === 'guest-pin') === 4 && gA.count((m) => m.type === 'guest-locked') === 2, 'five wrong PINs lock the address, even for the right PIN');
    check(!gA.has((m) => m.type === 'guest-waiting'), 'a locked address cannot knock');

    const gB = peer(api, 'guest-b', { ip: 'ip-b' });
    await gB.send({ type: 'guest-knock', code, pin: '4321', name: 'Ravi', phone: '9811045199', peerId: gB.id });
    await settle(coach, gB);
    const waiting = gB.inbox.find((m) => m.type === 'guest-waiting');
    const knock = coach.inbox.find((m) => m.type === 'guest-knock' && m.guest?.name === 'Ravi');
    check(!!waiting && !!knock, 'guest with the right PIN waits and the coach sees the knock');
    const gRoom = `t-1:${waiting?.guestId}`;
    const admit = { type: 'guest-admit', code, guestId: waiting?.guestId, room: gRoom, startedAt: now, endsAt: now + 3600e3 };
    await gB.send({ ...admit, hostKey }); // a guest cannot admit themselves
    await coach.send({ ...admit, hostKey: 'wrong-key-0123456789' });
    await settle(coach, gB);
    check(!gB.has((m) => m.type === 'guest-admitted'), 'only the coach with the host key can admit');
    await coach.send({ ...admit, hostKey });
    await settle(coach, gB);
    check(gB.has((m) => m.type === 'guest-admitted' && m.room === gRoom) && coach.has((m) => m.type === 'guest-admit-ok'), 'coach admits the guest');

    await gB.send({ type: 'join', room: gRoom, peerId: gB.id, role: 'client', name: 'Ravi' });
    await coach.send({ type: 'join', room: gRoom, peerId: 'coach', role: 'trainer', name: 'Navin' });
    const gC = peer(api, 'guest-c', { ip: 'ip-c' });
    await gC.send({ type: 'join', room: gRoom, peerId: gC.id, role: 'client', name: 'Intruder' });
    await settle(coach, gB, gC);
    check(gB.has((m) => m.type === 'joined' && m.room === gRoom), 'the admitted guest joins their guest room');
    check(gC.has((m) => m.type === 'error') && !gC.has((m) => m.type === 'joined'), 'another guest cannot join that room');

    // ---- API limits and bad input
    let res = await coach.send(...Array.from({ length: 51 }, () => ({ type: 'noop' })));
    check(res.status === 413, 'more than 50 messages in one request is refused');
    res = await coach.send(null, 5, 'x', { type: 7 }, { type: 'join' }, { type: 'join', room: '!!' }, { type: 'signal', room: room('c1'), to: 'nobody' });
    check(res.status === 200, 'bad messages are ignored, not an error');
    const fresh = peer(api, 'fresh-peer');
    check((await fresh.pump()).resync === true, 'a first poll asks the browser to send its joins');
    check((await fresh.pump()).resync === false, 'later polls do not');
    const gone = await api.handle({ method: 'POST', path: '/api/signal/leave', body: { peerId: 'c1', key: clients[0].key }, headers: {}, ip: 'x' });
    await settle(coach2, clients[0]);
    check(gone.status === 200 && coach2.count((m) => m.type === 'peer-left' && m.peerId === 'c1') === 1, 'leave removes the peer from its rooms at once');
    check(clients[0].resync === true, 'a peer that left is asked to join again on its next poll');

    // ---- a peer id is bound to the key that first used it
    const thief = (path, extra) => api.handle({ method: path === '/api/signal/poll' ? 'GET' : 'POST', path, query: { peer: 'coach2', key: 'some-other-key-0123456789', after: '0', wait: '0' }, body: { peerId: 'coach2', key: 'some-other-key-0123456789', ...extra }, headers: {}, ip: 'thief' });
    check((await thief('/api/signal/poll')).status === 403, 'polling another peer inbox with the wrong key is refused');
    check((await thief('/api/signal/send', { msgs: [{ type: 'leave', room: room('c1') }] })).status === 403, 'sending as another peer with the wrong key is refused');
    check((await thief('/api/signal/leave')).status === 403, 'leaving for another peer with the wrong key is refused');
    check((await api.handle({ method: 'GET', path: '/api/signal/poll', query: { peer: 'nokey', after: '0', wait: '0' }, headers: {}, ip: 'thief' })).status === 403, 'a poll without a key is refused');
    check((await coach2.pump()) !== null && coach2.has((m) => m.type === 'replaced') === false, 'the real owner still polls normally');
}

// ---- 2. A peer that stops polling is swept (injected clock)

{
    let t = 1_000_000;
    const hub = createSignalHub({ store: fileStore(null), now: () => t });
    const staff = { staff: true, clientId: '', ip: 'a', peerKey: 'staff-peer-key-0123456789' };
    const cli = { staff: false, clientId: 'cx', ip: 'b', peerKey: 'client-peer-key-0123456789' };
    const drain = async (id, auth) => (await hub.poll(id, auth, 0, 0)).msgs.map((x) => x.msg);
    await hub.handle('coach', staff, [{ type: 'state', room: 't:cx', live: true, startedAt: t, endsAt: t + 3600e3 }, { type: 'join', room: 't:cx', peerId: 'coach', role: 'trainer', name: 'N' }]);
    await hub.handle('cx1', cli, [{ type: 'join', room: 't:cx', peerId: 'cx1', role: 'client', name: 'C' }]);
    t += 13000;
    await hub.poll('cx1', cli, 0, 0);
    t += 13000; // the coach has now been silent for 26 s, the client for 13 s
    await hub.poll('cx1', cli, 0, 0);
    const mine = await drain('cx1', cli);
    check(mine.some((m) => m.type === 'peer-left' && m.peerId === 'coach'), 'a peer silent for 26 s is swept and the other side gets peer-left');
    const back = await hub.poll('coach', staff, 0, 0);
    check(back.resync === true, 'the swept peer is told to join again when it returns');
}

// ---- 3. Optional: two separate API instances on the real database, like two Vercel functions

if (process.env.SIGNAL_TEST_DB === '1') {
    loadEnvFiles();
    if (!process.env.DATABASE_URL) {
        check(false, 'SIGNAL_TEST_DB=1 needs DATABASE_URL (in .env.local)');
    } else {
        const storeA = await pgStore(process.env.DATABASE_URL);
        const storeB = await pgStore(process.env.DATABASE_URL);
        const env = { ...TEST_ENV };
        const apiA = createApi({ store: storeA, env, log: quiet });
        const apiB = createApi({ store: storeB, env, log: quiet });
        const staffToken = signToken(env.HYBRIX_TOKEN_SECRET, { k: 'admin', v: adminVer(adminFrom(env)), exp: Date.now() + 600000 });
        const T = 'zz-test-t';
        const code = 'zzt-test-zzt';
        const hostKey = 'zz-test-host-key-0123';
        const cleanup = async () => {
            await storeA.query("delete from hx_sig_inbox where peer_id like 'zz-test-%'");
            await storeA.query("delete from hx_sig_peers where peer_id like 'zz-test-%'");
            for (const t of ['hx_sig_members', 'hx_sig_state', 'hx_sig_watch', 'hx_sig_admitted']) await storeA.query(`delete from ${t} where room like 'zz-test-%'`);
            await storeA.query('delete from hx_sig_invites where code = $1', [code]);
        };
        try {
            await cleanup();
            const now = Date.now();
            const coach = peer(apiA, 'zz-test-coach', { token: staffToken });
            const guest = peer(apiB, 'zz-test-guest', { ip: 'zz-test-ip' });
            await coach.send({ type: 'guest-host', code, pin: '4321', access: 'pin', hostKey, trainerId: T, title: 'Test', coach: 'Test', endsAt: now + 600000 });
            await guest.send({ type: 'guest-knock', code, pin: '4321', name: 'Test Guest', phone: '9000000000', peerId: guest.id });
            await settle(coach, guest);
            const waiting = guest.inbox.find((m) => m.type === 'guest-waiting');
            check(!!waiting && coach.has((m) => m.type === 'guest-knock'), 'db: a knock on instance B reaches the coach on instance A');
            const room = `${T}:${waiting?.guestId}`;
            await coach.send({ type: 'guest-admit', code, guestId: waiting?.guestId, room, startedAt: now, endsAt: now + 600000, hostKey });
            await settle(coach, guest);
            check(guest.has((m) => m.type === 'guest-admitted' && m.room === room), 'db: admit on A reaches the guest on B');
            await guest.send({ type: 'join', room, peerId: guest.id, role: 'client', name: 'Guest' });
            await coach.send({ type: 'join', room, peerId: coach.id, role: 'trainer', name: 'Coach' });
            await settle(coach, guest);
            await coach.send({ type: 'signal', room, to: guest.id, data: { description: { type: 'offer', sdp: 'db-offer' } } });
            await guest.send({ type: 'signal', room, to: coach.id, data: { candidate: { candidate: 'db-cand' } } });
            await settle(coach, guest);
            check(guest.has((m) => m.type === 'signal' && m.data?.description?.sdp === 'db-offer'), 'db: offer crosses from instance A to B');
            check(coach.has((m) => m.type === 'signal' && m.data?.candidate?.candidate === 'db-cand'), 'db: candidate crosses from instance B to A');
            // a long poll is woken by a message sent from the other instance
            const pending = guest.pump(5000);
            await new Promise((r) => setTimeout(r, 300));
            await coach.send({ type: 'signal', room, to: guest.id, data: { chat: { id: 'm1', text: 'hi', at: 1 } } });
            const t0 = Date.now();
            await pending;
            check(guest.has((m) => m.data?.chat?.id === 'm1') && Date.now() - t0 < 2000, 'db: a waiting poll picks up a message within about a second');
            const s = await apiA.signal.stats();
            check(s.members >= 2 && s.invites >= 1, 'db: stats count members and guest links');
        } finally {
            await cleanup();
            const left = await storeA.query("select (select count(*) from hx_sig_inbox where peer_id like 'zz-test-%') + (select count(*) from hx_sig_members where room like 'zz-test-%') + (select count(*) from hx_sig_invites where code = $1) as n", [code]);
            check(Number(left.rows[0].n) === 0, 'db: the test removed its own hx_sig rows');
            await storeA.close();
            await storeB.close();
        }
    }
}

console.log(failed ? `\n${failed} check(s) failed` : '\nAll HTTP signaling checks passed');
setTimeout(() => process.exit(failed ? 1 : 0), 50);
