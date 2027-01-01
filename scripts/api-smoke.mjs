// Quick test of the API with an in-memory store: sign-in, access rules and sync.
//   npm run test:api
import assert from 'node:assert/strict';
import { createApi } from '../server/api.js';
import { hashPassword } from '../server/auth.js';
import { fileStore } from '../server/store.js';

const api = createApi({ store: fileStore(null), env: {}, log: { warn() {}, error: console.error } });
const call = (method, path, body, token, query) => api.handle({ method, path, body, query, headers: token ? { authorization: `Bearer ${token}` } : {}, ip: 'test' });
const login = (u, pw) => ({ username: u, salt: 's', hash: hashPassword('s', pw), version: 1, updatedAt: '' });
const state = {
    version: 17,
    trainer: { id: 't-1', name: 'Navin', email: 'navin@vinner.club' },
    clients: [
        { id: 'c-1', name: 'Priya', phone: '+91 98110 45120', login: login('priya', 'vinner123') },
        { id: 'c-2', name: 'Arjun', phone: '+91 99860 23314', login: login('arjun', 'vinner123') },
    ],
    templates: [], sessions: [{ id: 's1', clientId: 'c-1', status: 'scheduled' }, { id: 's2', clientId: 'c-2', status: 'scheduled' }],
    invoices: [{ id: 'i1', clientId: 'c-2', amount: 9000 }], expenses: [{ id: 'e1' }], library: [], logs: [], weights: [],
    progression: {}, theme: {}, reports: {},
};
const ok = (name) => console.log(`  ok  ${name}`);

let r = await call('POST', '/api/auth/login', { username: 'navin', password: 'Vinner@2026' });
assert.equal(r.status, 200); ok('admin signs in');
const admin = r.body.token;
r = await call('POST', '/api/import', { state }, admin);
assert.equal(r.status, 200); ok(`import (${r.body.imported} records)`);
r = await call('POST', '/api/auth/login', { username: '9811045120', password: 'vinner123' });
assert.equal(r.status, 200); ok('client signs in with mobile number');
const priya = r.body.token;
r = await call('GET', '/api/state', null, priya);
const ids = r.body.records.map((x) => x.id);
assert(!ids.includes('c-2') && !ids.includes('s2') && !ids.includes('i1') && !ids.includes('e1'));
assert(r.body.records.every((x) => x.kind !== 'clients' || x.data.login.hash === ''));
ok('client sees only their own data, never password hashes');
r = await call('POST', '/api/sync', { changes: [{ kind: 'sessions', id: 's2', data: { id: 's2', clientId: 'c-2', status: 'cancelled' } }] }, priya);
assert.equal(r.body.applied, 0); ok("client can't change someone else's session");
r = await call('POST', '/api/sync', { changes: [{ kind: 'weights', id: 'w1', data: { id: 'w1', clientId: 'c-1', kg: 64, date: '2026-12-20' } }] }, priya);
assert.equal(r.body.applied, 1); ok('client logs a weigh-in');
r = await call('GET', '/api/changes', null, admin, { since: '0' });
assert(r.body.changes.some((x) => x.id === 'w1')); ok('admin receives the change');
console.log('API smoke test passed');
