// Test of Navin's Activity tab (server side): only his own actions and his own clients' events, nothing tech-only,
// no addresses or secrets, clients get 403, and the tab can be switched off. In-memory store, mock mail (no real email).
//   npm run test:trainer-activity
import assert from 'node:assert/strict';
import { createApi } from '../server/api.js';
import { hashPassword } from '../server/auth.js';
import { fileStore } from '../server/store.js';
import { tabForRequest, TAB_DEFS } from '../server/tabs.js';
import { techSignIn } from './tech-otp.mjs';
const env = { VINNER_ADMIN_PASSWORD: 'AdminPass#2026', VINNER_TECH_PASSWORD: 'TechPass#2026', VINNER_TOKEN_SECRET: 'test-secret-test-secret-test-secret', VINNER_TECH_EMAIL: 'amit@example.com', VINNER_PUBLIC_URL: 'https://example.test' };
const ok = (name) => console.log(`  ok  ${name}`);
const login = (u, pw) => ({ username: u, salt: 's', hash: hashPassword('s', pw), version: 1, updatedAt: '' });
const bearer = (t) => ({ authorization: `Bearer ${t}` });
const state = {
    version: 17,
    trainer: { id: 't-1', name: 'Navin', email: 'navin@vinner.club' },
    clients: [
        { id: 'c-1', name: 'Priya', phone: '+91 98110 45120', email: 'priya@gmail.com', login: login('priya', 'vinner123') },
        { id: 'c-2', name: 'Arjun', phone: '+91 99860 23314', login: login('arjun', 'vinner123') },
        { id: 'c-3', name: 'Outsider', email: 'out@example.com', trainerId: 't-2', login: login('outsider', 'vinner123') },
    ],
    templates: [], sessions: [], invoices: [], expenses: [], library: [], logs: [], weights: [], progression: {}, theme: {}, reports: {},
};
const IP_TRAINER = '198.51.100.7';
const IP_CLIENT = '203.0.113.55';
const IP_TECH = '192.0.2.99';
const IP_FAILED = '203.0.113.200';

assert(TAB_DEFS.some((d) => d.id === 'activity' && !d.locked), 'the tab id exists and can be switched off');
assert.equal(tabForRequest('GET', '/api/activity/mine'), 'activity');
ok('tab id "activity" is in the list, not locked, and maps to /api/activity/mine');

const mails = [];
const store = fileStore(null);
const api = createApi({ store, env, log: { warn() { }, error: console.error, info() { } }, sendMail: async (to, subject, html, text) => void mails.push({ to, subject, html, text }) });
let n = 0;
const call = (method, path, body, token, query = {}) => api.handle({ method, path, body, query, headers: token ? bearer(token) : {}, ip: `ip-${n++}` });
const signIn = async (u, pw) => {
    const r = await call('POST', '/api/auth/login', { username: u, password: pw });
    assert.equal(r.status, 200);
    return r.body.token;
};
const amit = await techSignIn(call, mails, { password: env.VINNER_TECH_PASSWORD });
assert.equal((await call('POST', '/api/import', { state }, amit)).status, 200);
const navin = await signIn('navin', env.VINNER_ADMIN_PASSWORD);
const priya = await signIn('priya', 'vinner123');

// ---- Seed: his own, his clients', other trainer's, tech and system entries ----
const A = store.audit.bind(store);
await A('admin', 'login', { ip: IP_TRAINER });
await A('admin', 'invite_created', { id: 'c-1', name: 'Priya' });
await A('admin', 'invite_emailed', { id: 'c-1' });
await A('admin', 'email_sent', { kind: 'invoice', client: 'c-1', to_domain: 'gmail.com', bytes: 1234 });
await A('admin', 'email_failed', { kind: 'schedule', client: 'c-2', error: 'smtp down', token: 'a'.repeat(64), password: 'hunter2', ip: IP_TRAINER });
await A('admin', 'client_login', { id: 'c-2', name: 'Arjun', created: true });
await A('admin', 'password_reset_manual', { by: 'admin', target: 'client:c-1' });
await A('admin', 'password_changed', { role: 'admin' });
await A('c-1', 'login', { ip: IP_CLIENT });
await A('c-1', 'password_changed', { role: 'client' });
await A('client:c-1', 'password_reset', { role: 'client' });
await A('client:c-3', 'password_reset', { role: 'client' });
await A('system', 'email_sent', { kind: 'welcome', to_domain: 'gmail.com', client: 'c-1' });
await A('priya', 'login_failed', { ip: IP_FAILED });
await A('zzz', 'login_failed', { ip: IP_FAILED });
// Not his
await A('admin', 'invite_created', { id: 'c-3', name: 'Outsider' });
await A('admin', 'email_sent', { kind: 'invoice', client: 'c-3', to_domain: 'example.com' });
await A('admin', 'password_reset_manual', { by: 'admin', target: 'client:c-3' });
await A('c-3', 'login', { ip: IP_CLIENT });
await A('system', 'email_sent', { kind: 'welcome', to_domain: 'example.com', client: 'c-3' });
await A('tech', 'login', { ip: IP_TECH });
await A('tech', 'tech_otp_sent', { ip: IP_TECH });
await A('tech', 'otp_failed', { ip: IP_TECH });
await A('tech', 'tab_perms', { off: ['finance'], added: ['finance'], removed: [] });
await A('tech', 'session_policy_changed', { trainerHours: 48, clientHours: 72, was: {} });
await A('tech', 'signout_everywhere', { target: 'admin' });
await A('tech', 'password_set_by_tech', { target: 'admin' });
await A('tech', 'email_sent', { kind: 'invoice', client: 'c-1', to_domain: 'gmail.com' });
await A('admin', 'maintenance_on', {});
await A('admin', 'export', { records: 5 });
await A('admin', 'app_build', { id: 'b1', platforms: ['android'] });
await A('system', 'security_alert', { type: 'x', title: 'Many failed sign-ins', body: IP_FAILED });
await A('system', 'api_error', { path: '/api/x', status: 500 });

const mine = (token, query = {}) => call('GET', '/api/activity/mine', null, token, { limit: '200', ...query });

// ---- Who may open it ----
assert.equal((await mine(priya)).status, 403, 'a client');
assert.equal((await mine(priya, { format: 'csv' })).status, 403, 'a client (CSV)');
assert.equal((await mine(null)).status, 401, 'anonymous');
assert.equal((await mine(amit)).status, 403, 'Amit keeps his own Activity log instead');
assert.equal((await mine(navin)).status, 200);
ok('clients 403 (also CSV), anonymous 401, Amit 403 here, Navin 200');

// ---- What Navin sees ----
const r = await mine(navin);
const items = r.body.items;
const blob = JSON.stringify(r.body);
const has = (action, pred = () => true) => items.some((x) => x.action === action && pred(x));
assert(has('invite_created', (x) => x.detail.id === 'c-1'), 'invite for his client');
assert(has('invite_emailed'));
assert(has('email_sent', (x) => x.detail.client === 'c-1' && x.detail.kind === 'invoice'), 'document email he sent');
assert(has('email_sent', (x) => x.detail.kind === 'welcome' && x.detail.client === 'c-1'), 'automatic email to his client');
assert(has('email_failed', (x) => x.detail.client === 'c-2'), 'failed email');
assert(has('client_login'), 'data edit on his client');
assert(has('password_reset_manual', (x) => /Priya/.test(x.text)), 'password reset for his client, by name');
assert(has('password_changed', (x) => x.user === 'admin') && has('password_changed', (x) => x.user === 'client:c-1'), 'password changes');
assert(has('login', (x) => x.user === 'admin') && has('login', (x) => x.user === 'client:c-1'), 'his and his client logins');
assert(has('password_reset', (x) => x.user === 'client:c-1'), 'his client forgot-password reset (client: actor)');
assert(!has('password_reset', (x) => x.user === 'client:c-3'), "other trainer's client reset hidden");
assert(items.every((x) => x.text && x.label), 'every entry is readable');
assert(items.every((x) => x.who.kind !== 'tech'), 'no tech actor');
assert(!items.some((x) => x.detail.client === 'c-3' || x.detail.id === 'c-3' || x.user === 'client:c-3' || x.user === 'c-3'), 'no other trainer client');
assert(!/Outsider|client:c-3/.test(blob), 'the other trainer client name never appears');
for (const a of ['tech_otp_sent', 'otp_failed', 'tab_perms', 'session_policy_changed', 'signout_everywhere', 'password_set_by_tech', 'maintenance_on', 'export', 'app_build', 'security_alert', 'api_error', 'login_failed']) assert(!has(a), `${a} is hidden`);
assert(!items.some((x) => x.action === 'email_sent' && x.who.kind === 'tech'), 'tech-sent email is hidden');
assert(!items.some((x) => x.user === 'tech'));
ok('Navin sees his own and his clients\' events, not tech events, other trainers\' clients or failed sign-ins');

// ---- No addresses, no secrets ----
for (const ip of [IP_TRAINER, IP_CLIENT, IP_TECH, IP_FAILED]) assert(!blob.includes(ip), `address ${ip} is never shown`);
assert(!/ip-\d+/.test(blob), 'no recorded address from the test sign-ins');
assert(items.every((x) => x.ip === null && !('ip' in x.detail)));
assert(!blob.includes('hunter2') && !blob.includes('a'.repeat(64)), 'no secrets');
assert(!/"(ua|userAgent|device|fingerprint)"/.test(blob));
ok('no IP addresses, device data or secrets in the entries');

// ---- Filters ----
const by = async (q) => (await mine(navin, q)).body;
assert((await by({ type: 'email_sent' })).items.every((x) => x.action === 'email_sent'));
assert((await by({ type: 'signin' })).items.every((x) => ['login', 'logout'].includes(x.action)), 'the sign-ins group shows no failures');
assert((await by({ user: 'client:c-1' })).items.length >= 3 && (await by({ user: 'client:c-1' })).items.every((x) => !/c-2|Arjun/.test(JSON.stringify(x.detail))));
assert.equal((await by({ user: 'client:c-3' })).items.length, 0, 'another trainer\'s client cannot be picked');
assert.equal((await by({ user: 'tech' })).items.length, 0, 'tech cannot be picked');
assert.equal((await by({ user: 'priya' })).items.length, 0, 'a typed name cannot pull failed sign-ins');
assert.equal((await by({ type: 'tab_perms' })).items.length, 0);
assert.equal((await by({ type: 'login_failed' })).items.length, 0);
assert.equal((await by({ q: IP_CLIENT })).items.length, 0, 'searching an address finds nothing');
assert.equal((await by({ q: 'tech' })).items.filter((x) => x.who.kind === 'tech').length, 0);
assert.equal((await by({ q: 'outsider' })).items.length, 0);
assert((await by({ q: 'smtp down' })).items.length === 1);
const pe = (await by({})).people;
assert.deepEqual(pe.map((p) => p.id).sort(), ['admin', 'client:c-1', 'client:c-2']);
assert(!(await by({})).types.some((t) => ['tab_perms', 'otp_failed', 'login_failed', 'export'].includes(t.id)), 'tech-only event types are not offered');
ok('filters respect scope (type, group, person, search)');

// ---- Paging ----
const seen = [];
let before = 0;
for (let i = 0; i < 40; i++) {
    const p = await by({ limit: '3', ...(before ? { before: String(before) } : {}) });
    assert(p.items.length <= 3);
    seen.push(...p.items.map((x) => x.id));
    if (!p.more) break;
    before = p.next;
}
assert.equal(new Set(seen).size, seen.length);
assert.equal(seen.length, items.length, 'paging returns the same entries');
ok('load more returns every entry once');

// ---- CSV ----
const csv = await mine(navin, { format: 'csv' });
assert.equal(csv.status, 200);
assert.equal(csv.body.rows, items.length);
for (const bad of [IP_TRAINER, IP_CLIENT, IP_TECH, IP_FAILED, 'Outsider', 'hunter2', 'tab_perms', 'Technical admin', 'smtp down'.toUpperCase()]) assert(!csv.body.csv.includes(bad), `CSV has no ${bad}`);
assert(csv.body.csv.includes('Priya'));
assert.equal((await mine(navin, { format: 'csv', type: 'email_sent' })).body.rows, items.filter((x) => x.action === 'email_sent').length, 'CSV follows the filters');
ok('CSV has the same scoped rows, no addresses and nothing tech-only');

// ---- Amit is unchanged ----
const full = await call('GET', '/api/access/activity', null, amit, { limit: '200' });
assert.equal(full.status, 200);
assert(full.body.items.some((x) => x.action === 'tab_perms') && full.body.items.some((x) => x.action === 'login_failed') && full.body.items.some((x) => x.ip === IP_TECH));
assert.equal((await call('GET', '/api/access/activity', null, navin)).status, 403);
ok('Amit\'s full Activity log is unchanged; Navin still cannot open it');

// ---- Switching the tab off ----
assert.equal((await call('POST', '/api/access/tabs', { off: ['activity'] }, amit)).status, 200);
const off = await mine(navin);
assert.equal(off.status, 403);
assert.equal(off.body.code, 'tab_disabled');
assert.equal((await mine(navin, { format: 'csv' })).status, 403);
assert.deepEqual((await call('GET', '/api/auth/me', null, navin)).body.tabsOff, ['activity']);
assert.equal((await mine(priya)).status, 403);
assert.equal((await call('POST', '/api/access/tabs', { off: [] }, amit)).status, 200);
assert.equal((await mine(navin)).status, 200, 'back on');
ok('switched off by Amit: 403 tab_disabled (list and CSV), tabsOff tells the app, on again works');

console.log('trainer activity: all checks passed');
