// Test of the Access tab's server side: who may open it, session validity, last active and device, guest visits,
// Navin's tab permissions, sign out everywhere and initial passwords. In-memory store, fake clock for tracking,
// mock mail transport (no real email is ever sent).
//   npm run test:tech-access
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { createApi } from '../server/api.js';
import { hashPassword } from '../server/auth.js';
import { fileStore } from '../server/store.js';
import { techSignIn } from './tech-otp.mjs';

const baseEnv = { VINNER_ADMIN_PASSWORD: 'AdminPass#2026', VINNER_TECH_PASSWORD: 'TechPass#2026', VINNER_TOKEN_SECRET: 'test-secret-test-secret-test-secret', VINNER_TECH_EMAIL: 'amit@example.com' };
const ok = (name) => console.log(`  ok  ${name}`);
const DAY = 864e5;
const login = (u, pw) => ({ username: u, salt: 's', hash: hashPassword('s', pw), version: 1, updatedAt: '' });
const bearer = (t) => ({ authorization: `Bearer ${t}` });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
// Waits until the real clock has moved on by at least 2 ms (setTimeout alone may return early), so tokens issued before and after differ in their issue time.
const tick = async () => {
    const t = Date.now();
    while (Date.now() < t + 2) await sleep(1);
};
const CHROME = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0 Safari/537.36';
const PHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1';
const state = {
    version: 17,
    trainer: { id: 't-1', name: 'Navin', email: 'navin@vinner.club' },
    clients: [
        { id: 'c-1', name: 'Priya', phone: '+91 98110 45120', email: 'priya@gmail.com', login: login('priya', 'vinner123') },
        { id: 'c-2', name: 'Arjun', phone: '+91 99860 23314', login: login('arjun', 'vinner123') },
    ],
    templates: [], sessions: [], invoices: [], expenses: [], library: [], logs: [], weights: [], progression: {}, theme: {}, reports: {},
};

const mails = [];
const store = fileStore(null);
const clock = { t: Date.parse('2026-03-01T10:00:00Z') };
const api = createApi({
    store,
    env: baseEnv,
    log: { warn() { }, error: console.error, info() { } },
    now: () => clock.t,
    sendMail: async (to, subject, html, text) => {
        mails.push({ to, subject, html, text });
    },
});
let n = 0;
const call = (method, path, body, token, ip, ua) => api.handle({ method, path, body, query: {}, headers: { ...(token ? bearer(token) : {}), ...(ua ? { 'user-agent': ua } : {}) }, ip: ip ?? `ip-${n++}` });
const get = (path, token, query = {}) => api.handle({ method: 'GET', path, query, headers: bearer(token), ip: `ip-${n++}` });
const signIn = async (u, pw, ip, ua) => {
    const r = await call('POST', '/api/auth/login', { username: u, password: pw }, null, ip, ua);
    assert.equal(r.status, 200, `${u} sign-in answered ${r.status}`);
    return r;
};

// Data and the three kinds of people
const amit = await techSignIn((m, p, b, t, ip) => call(m, p, b, t, ip, CHROME), mails, { password: baseEnv.VINNER_TECH_PASSWORD, ip: '203.0.113.7' });
assert.equal((await call('POST', '/api/import', { state }, amit)).status, 200);
const navinLogin = await signIn('navin', baseEnv.VINNER_ADMIN_PASSWORD, '198.51.100.9', PHONE);
const navin = navinLogin.body.token;
const priya = (await signIn('priya', 'vinner123', '192.0.2.44', CHROME)).body.token;
const arjun = (await signIn('arjun', 'vinner123')).body.token;
assert.deepEqual(navinLogin.body.tabsOff, []);

// ---- Who may open Access ----
const routes = [['GET', '/api/access/overview'], ['GET', '/api/access/user?id=admin'], ['GET', '/api/access/guests'], ['POST', '/api/access/policy'], ['POST', '/api/access/tabs'], ['POST', '/api/access/signout'], ['POST', '/api/access/password']];
for (const [m, p] of routes) {
    const [path, qs] = p.split('?');
    const q = qs ? Object.fromEntries(new URLSearchParams(qs)) : {};
    for (const t of [navin, priya]) assert.equal((await api.handle({ method: m, path, query: q, body: {}, headers: bearer(t), ip: 'x' })).status, 403, `${m} ${p}`);
    assert.equal((await api.handle({ method: m, path, query: q, body: {}, headers: {}, ip: 'x' })).status, 401, `${m} ${p} anonymous`);
}
ok('every /api/access route: 403 for Navin and clients, 401 for anonymous');
const ov = await get('/api/access/overview', amit);
assert.equal(ov.status, 200);
assert.equal(ov.body.policy.trainerHours, 720);
assert.equal(ov.body.users.length, 4);
assert(ov.body.tabs.defs.every((d) => !d.off));
assert.equal((await get('/api/access/guests', amit)).status, 200);
assert.equal((await get('/api/access/user', amit, { id: 'admin' })).status, 200);
ok('Amit gets 200 and default tabs are all on');

// ---- Last active and last device, hashed addresses only ----
const by = (id) => ov.body.users.find((u) => u.identity === id);
assert.equal(by('admin').lastLogin.browser, 'Safari');
assert.equal(by('admin').lastLogin.os, 'iOS');
assert.equal(by('admin').lastLogin.kind, 'mobile');
assert.equal(by('client:c-1').lastLogin.browser, 'Chrome');
assert.equal(by('tech').lastLogin.os, 'Windows');
assert(/^[0-9a-f]{16}$/.test(by('admin').lastLogin.iph));
assert.equal(by('admin').passwordSource, 'env');
clock.t += 6 * 60e3;
await call('POST', '/api/sync', { changes: [] }, navin);
const ov2 = await get('/api/access/overview', amit);
assert.equal(ov2.body.users.find((u) => u.identity === 'admin').lastActive, new Date(clock.t).toISOString());
const detail = await get('/api/access/user', amit, { id: 'admin' });
assert(detail.body.logins.length >= 1 && Array.isArray(detail.body.recent));
for (const id of ['tech', 'admin', 'client:c-1']) {
    const raw = await store.getMeta('pres_' + createHash('sha256').update('pres:' + id, 'utf8').digest('hex'));
    assert(raw, 'presence saved for ' + id);
    for (const ip of ['203.0.113.7', '198.51.100.9', '192.0.2.44']) assert(!raw.includes(ip), 'no raw address in pres_ meta');
}
ok('last active and last login device recorded as families and hashes');

// ---- Guest visits ----
const visit = (page, ip, ua = CHROME) => call('POST', '/api/visit', { page }, null, ip, ua);
assert.equal((await call('POST', '/api/visit', {}, null, '9.9.9.9', CHROME)).status, 200);
await visit('plans', '9.9.9.1');
await visit('plans', '9.9.9.1');
await visit('/join/ABC123?x=1', '9.9.9.2', PHONE);
await visit('about', '9.9.9.3');
let gs = (await get('/api/access/guests', amit, { days: 7 })).body;
assert.equal(gs.total, 3, 'dedupe of the same visitor and page, nothing for an empty body');
assert.equal(gs.pages.find((p) => p.k === 'plans').n, 1);
assert(gs.pages.some((p) => p.k === 'other'), 'a join code is never stored as a page');
assert(gs.recent.every((r) => !('iph' in r)));
ok('guest visits counted, deduped, pages reduced to a fixed set');
clock.t += 31 * 60e3;
await visit('plans', '9.9.9.1');
assert.equal((await get('/api/access/guests', amit, { days: 7 })).body.total, 4);
for (let i = 0; i < 40; i++) await visit(i % 2 ? 'plans' : 'about', '7.7.7.7');
gs = (await get('/api/access/guests', amit, { days: 7 })).body;
assert.equal(gs.total, 4 + 2, 'one address may add only a few rows (dedupe), and at most 30 an hour');
const rows = await store.visitsSince('2000-01-01T00:00:00.000Z');
assert(rows.every((r) => /^[0-9a-f]{16}$/.test(r.iph) && !JSON.stringify(r).match(/\d+\.\d+\.\d+\.\d+/)), 'only hashes are stored');
ok('visit rate limit and hashed addresses');
const limited = [];
for (let i = 0; i < 35; i++) limited.push(await call('POST', '/api/visit', { page: i % 2 ? 'plans' : 'about' }, null, '6.6.6.6', `${CHROME} v${i}`));
assert(limited.every((r) => r.status === 200), 'the endpoint never reveals a limit');
clock.t += 91 * DAY;
await visit('about', '5.5.5.5');
assert.equal((await store.visitsSince('2000-01-01T00:00:00.000Z')).length, 1, 'rows older than 90 days are purged');
ok('90-day retention purge');

// ---- Session validity ----
for (const bad of [{ trainerHours: 0 }, { trainerHours: 2161 }, { clientHours: 1.5 }, { clientHours: '5' }]) assert.equal((await call('POST', '/api/access/policy', bad, amit)).status, 400);
assert.equal((await call('POST', '/api/access/policy', { trainerHours: 48, clientHours: 1 }, amit)).status, 200);
const c1 = await signIn('priya', 'vinner123');
const exp = (t) => JSON.parse(Buffer.from(t.split('.')[0], 'base64url').toString()).exp;
assert(Math.abs(exp(c1.body.token) - Date.now() - 3600e3) < 5000, 'a client token lasts 1 hour');
const n1 = await signIn('navin', baseEnv.VINNER_ADMIN_PASSWORD);
assert(Math.abs(exp(n1.body.token) - Date.now() - 48 * 3600e3) < 5000);
assert.equal((await call('POST', '/api/access/policy', { trainerHours: 2160, clientHours: 2160 }, amit)).status, 200);
const c90 = await signIn('priya', 'vinner123');
assert(Math.abs(exp(c90.body.token) - Date.now() - 90 * DAY) < 5000);
const amit2 = await techSignIn(call, mails, { password: baseEnv.VINNER_TECH_PASSWORD });
clock.t += 61e3;
assert(Math.abs(exp(amit2) - Date.now() - DAY) < 5000, 'Amit stays at one day whatever the policy');
await call('POST', '/api/access/policy', { trainerHours: 720, clientHours: 720 }, amit);
ok('session policy bounds and effect; Amit fixed at 1 day');

// ---- Tab permissions ----
assert.equal((await call('POST', '/api/access/tabs', { off: ['settings'] }, amit)).status, 400);
assert.equal((await call('POST', '/api/access/tabs', { off: ['settings.team'] }, amit)).status, 400);
assert.equal((await call('POST', '/api/access/tabs', { off: ['nope'] }, amit)).status, 400);
ok('locked and unknown tabs refused');
const nv = (await signIn('navin', baseEnv.VINNER_ADMIN_PASSWORD)).body.token;
const invoice = { kind: 'invoices', id: 'i-1', data: { id: 'i-1', clientId: 'c-1', amount: 1000 } };
const off = await call('POST', '/api/access/tabs', { off: ['finance', 'settings.data', 'settings.connect'] }, amit);
assert.equal(off.status, 200);
assert.equal((await get('/api/export', nv)).status, 403);
assert.equal((await get('/api/export', nv)).body.code, 'tab_disabled');
assert.equal((await get('/api/emails', nv)).body.code, 'tab_disabled');
assert.equal((await get('/api/data/summary', nv)).status, 403);
assert.equal((await get('/api/export', amit)).status, 200, 'Amit is unaffected');
const me = await get('/api/auth/me', nv);
assert.equal(me.status, 200);
assert.deepEqual([...me.body.tabsOff].sort(), ['finance', 'settings.connect', 'settings.data']);
assert.deepEqual((await get('/api/auth/me', amit)).body.tabsOff, []);
assert.equal((await get('/api/system', nv)).status, 200, 'other tabs still work');
const sy = await call('POST', '/api/sync', { changes: [invoice] }, nv);
assert.equal(sy.status, 200);
assert.equal(sy.body.rejected.length, 1);
assert.equal(sy.body.rejected[0].reason, 'This area is turned off for you.');
assert.equal(sy.body.applied, 0);
const ok2 = await call('POST', '/api/sync', { changes: [{ kind: 'expenses', id: 'e-1', data: { id: 'e-1', amount: 5 } }, { kind: 'library', id: 'l-1', data: { id: 'l-1', name: 'Squat' } }] }, nv);
assert.equal(ok2.body.rejected.length, 1, 'only the disabled area is rejected');
assert.equal(ok2.body.applied, 1);
assert.equal((await call('POST', '/api/sync', { changes: [invoice] }, amit)).body.applied, 1, 'Amit may still write');
// Reads are cut the same way: no finance records in /api/state or /api/changes for Navin while finance is off
const kindsOf = (r) => new Set(r.body.records ? r.body.records.map((x) => x.kind) : r.body.changes.map((x) => x.kind));
const stOff = await get('/api/state', nv);
assert.equal(stOff.status, 200);
assert(!kindsOf(stOff).has('invoices') && !kindsOf(stOff).has('expenses'), '/api/state hides finance while it is off');
assert(kindsOf(stOff).has('clients') && kindsOf(stOff).has('library'), '/api/state still has the other tabs');
const chOff = await get('/api/changes', nv, { since: '0' });
assert.equal(chOff.status, 200);
assert(!kindsOf(chOff).has('invoices') && !kindsOf(chOff).has('expenses'), '/api/changes hides finance while it is off');
assert(kindsOf(chOff).has('clients'));
assert((await get('/api/state', amit)).body.records.some((x) => x.kind === 'invoices'), 'Amit still reads everything');
assert((await get('/api/changes', amit, { since: '0' })).body.changes.some((x) => x.kind === 'invoices'));
const relog = await signIn('navin', baseEnv.VINNER_ADMIN_PASSWORD);
assert.deepEqual([...relog.body.tabsOff].sort(), ['finance', 'settings.connect', 'settings.data']);
assert.deepEqual((await call('POST', '/api/access/tabs', { off: [] }, amit)).body.off, []);
assert.equal((await get('/api/export', nv)).status, 200);
assert((await get('/api/state', nv)).body.records.some((x) => x.kind === 'invoices'), 'finance data is back when the tab is switched on');
const audit = await store.auditList({ limit: 200 });
const tp = audit.filter((x) => x.action === 'tab_perms');
assert.equal(tp.length, 2);
assert.equal(tp[1].actor, 'tech');
assert.deepEqual(tp[1].detail.added.sort(), ['finance', 'settings.connect', 'settings.data']);
assert(tp[0].detail.removed.length === 3 && tp[0].at);
ok('tab permissions: 403 tab_disabled, sync rejection, tabsOff, Amit unaffected, audit');

// ---- Sign out everywhere ----
const pOld = (await signIn('priya', 'vinner123')).body.token;
const nOld = nv;
await tick(); // the cut-off must be later than pOld's issue time (same-millisecond tokens survive)
assert.equal((await call('POST', '/api/access/signout', { identity: 'tech' }, amit)).status, 400);
assert.equal((await call('POST', '/api/access/signout', { identity: 'client:nope' }, amit)).status, 404);
assert.equal((await call('POST', '/api/access/signout', { identity: 'client:c-1' }, amit)).status, 200);
await tick();
assert.equal((await get('/api/auth/me', pOld)).status, 401);
assert.equal((await get('/api/auth/me', nOld)).status, 200, 'other people keep their sessions');
assert.equal((await get('/api/auth/me', arjun)).status, 200);
assert.equal((await get('/api/auth/me', amit)).status, 200);
const pNew = (await signIn('priya', 'vinner123')).body.token;
assert.equal((await get('/api/auth/me', pNew)).status, 200, 'a new sign-in works');
assert(audit.length && (await store.auditList({ limit: 50 })).some((x) => x.action === 'signout_everywhere' && x.detail.target === 'client:c-1'));
ok('sign out everywhere ends only that person\u2019s older sessions');

// ---- Initial passwords ----
mails.length = 0;
assert.equal((await call('POST', '/api/access/password', { target: 'admin', newPassword: 'weak' }, amit)).status, 400);
assert.equal((await call('POST', '/api/access/password', { target: 'tech', currentPassword: 'wrong', newPassword: 'Tech#Pass-2026!' }, amit)).status, 400);
assert.equal((await call('POST', '/api/access/password', { target: 'tech', currentPassword: baseEnv.VINNER_TECH_PASSWORD, newPassword: 'short1A' }, amit)).status, 400);
assert.equal((await call('POST', '/api/access/password', { target: 'nobody' }, amit)).status, 400);
const given = 'Coach#Start-2026';
const setA = await call('POST', '/api/access/password', { target: 'admin', newPassword: given }, amit);
assert.equal(setA.status, 200);
assert(!('password' in setA.body), 'a password Amit typed is not echoed back');
assert.equal((await get('/api/auth/me', nv)).status, 401, 'Navin\u2019s old sessions end');
const nf = await signIn('navin', given);
assert.equal(nf.body.force, true);
assert.equal((await get('/api/state', nf.body.token)).body.code, 'password_change_required');
assert.equal((await get('/api/state', nf.body.token)).status, 403);
const chg = await call('POST', '/api/auth/password', { oldPassword: given, newPassword: 'Coach#Own-2026x' }, nf.body.token);
assert.equal(chg.status, 200);
assert.equal((await get('/api/state', chg.body.token)).status, 200);
ok('Navin\u2019s initial password forces a change, then works');
const gen = await call('POST', '/api/access/password', { target: 'admin' }, amit);
assert.equal(gen.status, 200);
assert(/^[a-z]+-[a-z]+-\d{4}$/.test(gen.body.password));
assert.equal((await signIn('navin', gen.body.password)).body.force, true);
const tp2 = await call('POST', '/api/access/password', { target: 'tech', currentPassword: baseEnv.VINNER_TECH_PASSWORD, newPassword: 'Tech#Pass-2026!' }, amit);
assert.equal(tp2.status, 200);
assert.equal((await get('/api/auth/me', tp2.body.token)).status, 200, 'Amit stays signed in');
assert.equal((await call('POST', '/api/auth/login', { username: 'amit', password: baseEnv.VINNER_TECH_PASSWORD }, null, 'z')).status, 401);
assert.equal((await call('POST', '/api/auth/login', { username: 'amit', password: 'Tech#Pass-2026!' }, null, 'z')).status, 200);
const all = JSON.stringify(await store.auditList({ limit: 1000 })) + JSON.stringify(mails);
for (const secret of [given, gen.body.password, 'Tech#Pass-2026!', baseEnv.VINNER_TECH_PASSWORD]) assert(!all.includes(secret), 'no password in the audit log or in mails');
assert((await store.auditList({ limit: 1000 })).some((x) => x.action === 'password_set_by_tech' && x.detail.target === 'admin' && Object.keys(x.detail).length === 1));
ok('Amit\u2019s own password needs the current one; weak passwords refused; no password in audit or mails');

console.log('tech-access-smoke: all passed');
