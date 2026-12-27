// Quick check that call signaling relays messages and enforces the session gate: npm run test:signal
import http from 'node:http';
import { WebSocket } from 'ws';
import { attachSignaling } from '../server/signaling.js';

const server = http.createServer();
attachSignaling(server);
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const url = `ws://127.0.0.1:${server.address().port}/signal`;

const open = (id) =>
    new Promise((res, rej) => {
        const ws = new WebSocket(url);
        const inbox = [];
        ws.on('message', (d) => inbox.push(JSON.parse(d.toString())));
        ws.on('open', () => res({ ws, inbox, id }));
        ws.on('error', rej);
    });
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const send = (p, m) => p.ws.send(JSON.stringify(m));
const room = (id) => `t-1:${id}`;
const joinAsClient = (p, id = p.id) => send(p, { type: 'join', room: room(id), peerId: p.id, role: 'client', name: p.id });
const refused = (p, reason) => p.inbox.filter((m) => m.type === 'refused' && (!reason || m.reason === reason)).length;
let failed = 0;
const check = (cond, label) => {
    console.log(`${cond ? 'PASS' : 'FAIL'}  ${label}`);
    if (!cond) failed++;
};

const coach = await open('coach');
const clients = await Promise.all(['c1', 'c2', 'c3'].map(open));

// Before the coach starts: watching shows no session, joining is refused
send(clients[0], { type: 'watch', room: room('c1') });
joinAsClient(clients[0]);
await wait(60);
check(clients[0].inbox.some((m) => m.type === 'room-state' && m.state === null), 'client sees no session before the coach starts');
check(refused(clients[0], 'not-started') === 1, 'client cannot join before the coach starts the session');

// Coach starts three sessions, one per client room
const now = Date.now();
for (const c of clients) send(coach, { type: 'state', room: room(c.id), live: true, startedAt: now, endsAt: now + 60 * 60 * 1000 });
await wait(60);
check(clients[0].inbox.some((m) => m.type === 'room-state' && m.state?.live === true), 'watching client is told the session started');

for (const c of clients) send(coach, { type: 'join', room: room(c.id), peerId: 'coach', role: 'trainer', name: 'Navin' });
await wait(60);
for (const c of clients) joinAsClient(c);
await wait(60);
check(clients.every((c) => c.inbox.some((m) => m.type === 'joined' && m.peers.length === 1 && m.peers[0].peerId === 'coach')), 'each client finds only the coach in its room');
check(coach.inbox.filter((m) => m.type === 'peer-joined').length === 3, 'coach is told all three clients joined');

send(coach, { type: 'signal', room: room('c1'), to: 'c1', data: { description: { type: 'offer', sdp: 'x' } } });
send(clients[1], { type: 'signal', room: room('c2'), to: 'coach', data: { candidate: { candidate: 'y' } } });
await wait(60);
check(clients[0].inbox.some((m) => m.type === 'signal' && m.from === 'coach'), 'offer relayed coach to client 1');
check(coach.inbox.some((m) => m.type === 'signal' && m.from === 'c2'), 'candidate relayed client 2 to coach');

// Privacy: a client cannot reach another client's room without joining it
send(clients[2], { type: 'signal', room: room('c1'), to: 'c1', data: { description: { type: 'offer', sdp: 'z' } } });
await wait(60);
check(!clients[0].inbox.some((m) => m.type === 'signal' && m.from === 'c3'), 'client 3 cannot signal into client 1 room without joining');

// Coach ends client 2's session: client 2 is removed and cannot come back
send(coach, { type: 'state', room: room('c2'), live: false });
await wait(60);
check(refused(clients[1], 'ended') === 1, 'client 2 is removed when the coach ends the session');
check(coach.inbox.some((m) => m.type === 'peer-left' && m.peerId === 'c2'), 'coach is told client 2 left');
joinAsClient(clients[1]);
await wait(60);
check(refused(clients[1], 'ended') === 2, 'client 2 cannot rejoin an ended session');

// End time passed: a client who was never in the session cannot join
const late = await open('c4');
send(coach, { type: 'state', room: room('c4'), live: true, startedAt: now - 2 * 60 * 60 * 1000, endsAt: now - 1000 });
await wait(60);
joinAsClient(late);
await wait(60);
check(refused(late, 'over') === 1, 'client cannot join after the session end time');

for (const p of [coach, ...clients, late]) p.ws.close();
server.close();
console.log(failed ? `\n${failed} check(s) failed` : '\nAll signaling checks passed');
setTimeout(() => process.exit(failed ? 1 : 0), 50);
