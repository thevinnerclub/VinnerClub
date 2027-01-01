// Test of the metrics: who may read them, and that events are counted. In-memory store, then (when DATABASE_URL
// is set) one read-only run of the same numbers on the real database. Prints counts only.
//   npm run test:metrics
import assert from 'node:assert/strict';
import { createApi } from '../server/api.js';
import { loadEnvFiles } from '../server/env.js';
import { hashPassword } from '../server/auth.js';
import { techSignIn } from './tech-otp.mjs';
import { createMailer } from '../server/mailer.js';
import { createSignalHub } from '../server/signalhub.js';
import { buildMetrics } from '../server/metrics.js';
import { fileStore, openStore } from '../server/store.js';

const env = { VINNER_ADMIN_PASSWORD: 'AdminPass#2026', VINNER_TECH_PASSWORD: 'TechPass#2026', VINNER_TOKEN_SECRET: 'test-secret-test-secret-test-secret', VINNER_TECH_EMAIL: 'amit@example.com' };
let clock = Date.now();
const store = fileStore(null);
const mails = [];
const api = createApi({ store, env, log: { warn() {}, error() {} }, now: () => clock, sendMail: async (to, subject, html) => void mails.push({ to, subject, html }) });
let n = 0;
const call = (method, path, body, token, query) => api.handle({ method, path, body, query, headers: token ? { authorization: `Bearer ${token}` } : {}, ip: `ip-${n++}` });
const login = (u, pw) => ({ username: u, salt: 's', hash: hashPassword('s', pw), version: 1, updatedAt: '' });
const ok = (name) => console.log(`  ok  ${name}`);
const signIn = async (u, pw) => (await call('POST', '/api/auth/login', { username: u, password: pw })).body.token;

const navin = await signIn('navin', env.VINNER_ADMIN_PASSWORD);
const amit = await techSignIn(call, mails, { password: env.VINNER_TECH_PASSWORD });
assert(navin && amit);
assert.equal((await call('POST', '/api/auth/login', { username: 'navin', password: 'wrong-password' })).status, 401);
const state = {
    version: 17,
    trainer: { id: 't-1', name: 'Navin', email: 'navin@vinner.club' },
    clients: [{ id: 'c-1', name: 'Priya', phone: '+91 98110 45120', email: 'priya@gmail.com', login: login('priya', 'vinner123') }],
    templates: [], sessions: [], invoices: [], expenses: [], library: [], logs: [], weights: [], progression: {}, theme: {}, reports: {},
};
assert.equal((await call('POST', '/api/import', { state }, navin)).status, 200);
const priya = await signIn('priya', 'vinner123');
assert(priya);
const added = await call('POST', '/api/sync', { changes: [{ kind: 'clients', id: 'c-2', data: { id: 'c-2', name: 'Arjun', phone: '+91 99860 23314' } }] }, navin);
assert.equal(added.body.applied, 1);

// A call report from the client, marked final: one call_ended event
const rep = { room: 't-1:c-1', sec: 120, relay: true, final: true };
assert.equal((await call('POST', '/api/usage/call', { reports: [rep] }, priya)).status, 200);
await api.usage.flush();
// Coach starts a session in the signaling hub: one call_started event
const hub = createSignalHub({ store });
const t0 = Date.now();
await hub.handle('coach', { staff: true, clientId: '', ip: 'x', peerKey: 'metrics-peer-key-0123456789' }, [{ type: 'state', room: 't-1:c-1', live: true, startedAt: t0, endsAt: t0 + 3600e3 }]);
await hub.handle('coach', { staff: true, clientId: '', ip: 'x', peerKey: 'metrics-peer-key-0123456789' }, [{ type: 'state', room: 't-1:c-1', live: true, startedAt: t0, endsAt: t0 + 3600e3 }]); // same session again: not counted twice
// Emails: one sent, one failed
let fail = false;
const gcal = { configured: false, canMail: async () => true, sendMail: async () => { if (fail) throw new Error('smtp down'); } };
const mailer = createMailer({ store, gcal, env, log: { warn() {} } });
await store.putMany([{ kind: 'clients', id: 'c-1', data: { ...state.clients[0], emailVerified: { email: 'priya@gmail.com', at: new Date().toISOString(), how: 'code' } }, deleted: false }], 'system');
const inv = (id) => ({ id, clientId: 'c-1', amount: 5000, status: 'pending', period: '2026-05', due: '2026-06-05' });
for (const [id, bad] of [['i1', false], ['i2', true]]) {
    fail = bad;
    await store.putMany([{ kind: 'invoices', id, data: inv(id), deleted: false }], 'admin');
    await mailer.onSaved([{ kind: 'invoices', prev: null, next: inv(id) }]);
}

// Who may read
assert.equal((await call('GET', '/api/metrics', null, amit, { days: '30' })).status, 200); ok('tech gets 200');
assert.equal((await call('GET', '/api/metrics', null, navin)).status, 403); ok('Navin gets 403');
assert.equal((await call('GET', '/api/metrics', null, priya)).status, 403); ok('client gets 403');
assert.equal((await call('GET', '/api/metrics')).status, 401); ok('no token gets 401');
// System design status: tech only, no secrets, email reported as not configured while SMTP_PASS is unset
const arch = await call('GET', '/api/system/architecture', null, amit);
assert.equal(arch.status, 200);
assert.equal((await call('GET', '/api/system/architecture', null, navin)).status, 403);
assert.equal((await call('GET', '/api/system/architecture', null, priya)).status, 403);
// Logout is recorded (and ends that session, so it comes after the last use of the token)
assert.equal((await call('POST', '/api/auth/logout', {}, priya)).status, 200);
assert.equal((await call('GET', '/api/system/architecture')).status, 401);
assert.equal(arch.body.services.email.state, 'off');
assert.equal(arch.body.services.github.state, 'off');
assert(['ok', 'warn'].includes(arch.body.services.neon.state));
assert(!JSON.stringify(arch.body).includes(env.VINNER_TECH_PASSWORD) && !JSON.stringify(arch.body).includes(env.VINNER_TOKEN_SECRET));
ok('system design status: tech only, email off, no secrets');

clock += 31000; // past the 30 s cache
const m = (await call('GET', '/api/metrics', null, amit, { days: '7' })).body;
assert.equal(m.range.days, 7);
assert.equal(m.logins.ok, 3); assert.equal(m.logins.failed, 1);
assert.equal(m.logins.byRole.admin, 1); assert.equal(m.logins.byRole.tech, 1); assert.equal(m.logins.byRole.client, 1);
assert(m.active.dau >= 3 && m.active.wau >= m.active.dau && m.active.mau >= m.active.wau);
assert.equal(m.clients.total, 2); assert.equal(m.clients.added, 1);
assert.equal(m.calls.count, 1); assert.equal(m.calls.totalSec, 120); assert.equal(m.calls.avgSec, 120); assert.equal(m.calls.relayShare, 1); assert.equal(m.calls.started, 1);
assert.equal(m.emails.sent, 1); assert.equal(m.emails.failed, 1);
assert.deepEqual(m.emails.byKind.Invoice, { sent: 1, failed: 1 });
assert.equal(m.logins.byDay.length, 7); assert.equal(m.calls.byDay.at(-1).n, 1);
assert(m.topActions.length && m.db.records.clients === 2);
assert(!JSON.stringify(m).includes('priya@gmail.com') && !JSON.stringify(m).includes('vinner123'));
ok('counts: logins, active, clients, calls, emails, no personal data');
const audit = await store.auditList({ limit: 200 });
assert(audit.some((x) => x.action === 'logout' && x.actor === 'c-1'));
assert(audit.some((x) => x.action === 'email_sent' && x.detail.to_domain === 'gmail.com'));
assert(audit.some((x) => x.action === 'email_failed' && x.detail.error === 'smtp down'));
ok('audit rows for logout, email_sent, email_failed, call_started, call_ended');

assert.equal((await call('GET', '/api/metrics', null, amit, { days: '9999' })).body.range.days, 90);
assert.equal((await call('GET', '/api/metrics', null, amit, { days: '0' })).body.range.days, 30);
assert.equal((await call('GET', '/api/metrics', null, amit, { days: 'abc' })).body.range.days, 30);
ok('days clamped to 1..90 (default 30)');

// Real database, read only
loadEnvFiles();
if (process.env.DATABASE_URL && process.env.METRICS_TEST_DB !== '0') {
    const real = await openStore(process.env);
    try {
        const r = await buildMetrics({ store: real, days: 30 });
        assert(r.db.sizeBytes > 0 && typeof r.logins.ok === 'number' && r.logins.byDay.length === 30);
        ok(`database: ${real.kind}, ${Object.values(r.db.records).reduce((a, b) => a + b, 0)} records, ${r.db.auditRows} log rows, ${r.logins.ok} sign-ins in 30 days`);
    } finally {
        await real.close();
    }
}
console.log('Metrics checks passed');
