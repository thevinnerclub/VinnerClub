// Test of Amit's Activity log tab (server side) and of the tab-permission id migration.
// In-memory store, mock mail transport (no real email is ever sent).
//   npm run test:activity-log
import assert from 'node:assert/strict';
import { createApi } from '../server/api.js';
import { hashPassword } from '../server/auth.js';
import { fileStore } from '../server/store.js';
import { cleanTabPerms, migrateTabIds, TAB_DEFS, tabForRequest } from '../server/tabs.js';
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
    ],
    templates: [], sessions: [], invoices: [], expenses: [], library: [], logs: [], weights: [], progression: {}, theme: {}, reports: {},
};

// ---- Tab id migration (pure) ----
assert.deepEqual(migrateTabIds(['settings.connect', 'finance']), ['settings.emails', 'settings.calendar', 'finance']);
assert.deepEqual(cleanTabPerms(['settings.connect', 'finance', 'finance']).sort(), ['finance', 'settings.calendar', 'settings.emails']);
assert.deepEqual(cleanTabPerms(['settings.emails']), ['settings.emails'], 'new ids stay');
assert.deepEqual(cleanTabPerms(['settings', 'settings.team', 'nope', 7, null]), [], 'locked, unknown and odd ids are dropped');
assert.deepEqual(cleanTabPerms('x'), []);
assert(!TAB_DEFS.some((d) => d.id === 'settings.connect'), 'the old id is gone from the list');
assert(TAB_DEFS.some((d) => d.id === 'settings.emails') && TAB_DEFS.some((d) => d.id === 'settings.calendar'));
assert.equal(tabForRequest('GET', '/api/emails'), 'settings.emails');
assert.equal(tabForRequest('POST', '/api/emails/test'), 'settings.emails');
assert.equal(tabForRequest('GET', '/api/google/status'), 'settings.calendar');
ok('tab ids: old settings.connect becomes emails + calendar, locked/unknown dropped, requests map to the new ids');

const mails = [];
const store = fileStore(null);
// Saved before this change: the old id (written to the raw store before the API wraps it)
await store.setMeta('tab_perms', JSON.stringify({ off: ['settings.connect', 'finance'], updatedAt: '2026-01-01T00:00:00.000Z', by: 'tech' }));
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

// ---- Old saved permissions keep their meaning end to end ----
const navOld = await call('GET', '/api/auth/me', null, navin);
assert.deepEqual([...navOld.body.tabsOff].sort(), ['finance', 'settings.calendar', 'settings.emails']);
assert.equal((await call('GET', '/api/emails', null, navin)).body.code, 'tab_disabled');
assert.equal((await call('GET', '/api/google/status', null, navin)).body.code, 'tab_disabled');
const ovOld = await call('GET', '/api/access/overview', null, amit);
assert.deepEqual(ovOld.body.tabs.off.sort(), ['finance', 'settings.calendar', 'settings.emails']);
assert(ovOld.body.tabs.defs.filter((d) => d.off).map((d) => d.id).includes('settings.emails'));
const saved = await call('POST', '/api/access/tabs', { off: ['settings.connect'] }, amit);
assert.equal(saved.status, 200, 'an old id is still accepted');
assert.deepEqual(saved.body.off.sort(), ['settings.calendar', 'settings.emails']);
assert.equal((await call('POST', '/api/access/tabs', { off: ['settings.emails'] }, amit)).status, 200);
assert.notEqual((await call('GET', '/api/google/status', null, navin)).body?.code, 'tab_disabled', 'only the emails half is off now');
assert.equal((await call('POST', '/api/access/tabs', { off: [] }, amit)).status, 200);
ok('saved settings.connect is read as emails + calendar and enforced on the server');

// ---- Who may open it ----
for (const p of ['/api/access/activity', '/api/access/invites']) {
    for (const t of [navin, priya]) assert.equal((await call('GET', p, null, t)).status, 403, `${p} for a non-tech user`);
    assert.equal((await call('GET', p, null, null)).status, 401, `${p} anonymous`);
}
assert.equal((await call('GET', '/api/access/activity', null, navin, { format: 'csv' })).status, 403, 'CSV is tech only too');
assert.equal((await call('GET', '/api/access/activity', null, priya, { format: 'csv' })).status, 403);
ok('activity and invites: 403 for Navin and clients (also CSV), 401 anonymous');

// ---- Fill the log ----
await call('POST', '/api/auth/login', { username: 'priya', password: 'wrong-one' });
await call('POST', '/api/auth/login', { username: '=HYPERLINK("http://x","y")', password: 'nope' });
const inv = await call('POST', '/api/invites/create', { clientId: 'c-1' }, navin);
assert.equal(inv.status, 200, JSON.stringify(inv.body));
assert.equal((await call('POST', '/api/invites/send', { clientId: 'c-1', token: inv.body.token }, navin)).status, 200);
const made = await call('POST', '/api/access/password', { target: 'admin' }, amit);
assert.equal(made.status, 200);
assert.equal((await call('POST', '/api/access/policy', { trainerHours: 48, clientHours: 72 }, amit)).status, 200);
await call('POST', '/api/access/tabs', { off: ['finance'] }, amit);
await store.audit('tech', 'custom_test', { note: 'fine', password: 'hunter2', token: 'a'.repeat(64), auth: 'Bearer abc123def456ghi789', nested: { otp: '654321', ok: 'yes', deep: { secret: 'zzz' } }, link: 'https://x.test/#invite=deadbeefdeadbeef', text: `see https://x.test/#invite=${'b'.repeat(64)}` });
await store.audit('=SUM(1)', 'custom_test2', {});
await store.audit('client-x', 'email_failed', { kind: 'invoice', error: 'Connection refused' });

// ---- The list ----
const all = await call('GET', '/api/access/activity', null, amit, { limit: '200' });
assert.equal(all.status, 200);
const ids = all.body.items.map((x) => x.id);
assert(ids.length > 10);
assert.deepEqual(ids, [...ids].sort((a, b) => b - a), 'newest first');
assert(all.body.types.some((t) => t.id === 'login_failed') && all.body.types.some((t) => t.group && t.id === 'signin'));
assert(all.body.people.some((p) => p.id === 'client:c-1' && p.name === 'Priya'));
const texts = all.body.items.map((x) => x.text);
assert(texts.includes('Navin sent an invite to Priya'), texts.join(' | '));
assert(texts.includes('Navin created an invite for Priya'));
assert(texts.some((t) => /^Amit set a new password for Navin$/.test(t)) || texts.some((t) => /set a new password for Navin/.test(t)));
assert(texts.some((t) => /changed how long sign-ins last/.test(t)));
assert(texts.some((t) => /changed which tabs Navin can open/.test(t)));
assert(all.body.items.every((x) => x.text && x.label && x.who && typeof x.detail === 'object'));
ok('newest first, readable sentences (e.g. "Navin sent an invite to Priya"), event and person lists');

// ---- Filters ----
const q = async (query) => (await call('GET', '/api/access/activity', null, amit, { limit: '200', ...query })).body;
const byType = await q({ type: 'login_failed' });
assert(byType.items.length >= 2 && byType.items.every((x) => x.action === 'login_failed'));
const grp = await q({ type: 'signin' });
assert(grp.items.length > byType.items.length && grp.items.every((x) => ['login', 'login_failed', 'logout', 'tech_otp_sent', 'otp_failed'].includes(x.action)));
const byUser = await q({ user: 'client:c-1' });
assert(byUser.items.length >= 3, 'Priya: sign-in, failed sign-in typed as her, invites about her');
assert(byUser.items.every((x) => x.user === 'client:c-1' || x.action === 'login_failed' || /Priya/.test(x.text) || x.detail.id === 'c-1'));
assert(byUser.items.some((x) => x.action === 'login_failed'), 'a failed sign-in typed as her username is hers');
assert(!byUser.items.some((x) => x.user === 'client:c-2'));
const byTech = await q({ user: 'tech' });
assert(byTech.items.length > 0 && byTech.items.every((x) => x.user === 'tech' || x.detail?.target === 'tech'));
const byText = await q({ q: 'invite' });
assert(byText.items.length >= 2 && byText.items.every((x) => JSON.stringify(x).toLowerCase().includes('invite')));
assert.equal((await q({ q: 'no-such-thing-anywhere' })).items.length, 0);
const day = (d) => new Date(Date.now() + d * 864e5 + 5.5 * 3600e3).toISOString().slice(0, 10);
assert.equal((await q({ to: '2000-01-01' })).items.length, 0, 'nothing before 2000');
assert.equal((await q({ from: day(1) })).items.length, 0, 'nothing from tomorrow');
assert.equal((await q({ from: day(0), to: day(0) })).items.length, all.body.items.length, 'everything was recorded today (India time)');
assert.equal((await q({ from: day(-1), to: day(1), type: 'invite_created', user: 'admin' })).items.length, 1, 'filters combine');
ok('filters: event type, event group, user, text, date range, combined');

// ---- Pagination ----
const seen = [];
let before = 0;
let pages = 0;
for (; ;) {
    const r = await call('GET', '/api/access/activity', null, amit, { limit: '4', ...(before ? { before: String(before) } : {}) });
    assert.equal(r.status, 200);
    assert(r.body.items.length <= 4);
    seen.push(...r.body.items.map((x) => x.id));
    pages++;
    if (!r.body.more) break;
    assert.equal(r.body.next, r.body.items[r.body.items.length - 1].id);
    before = r.body.next;
    assert(pages < 100);
}
assert(pages > 2);
assert.deepEqual(seen, ids, 'pages add up to the full list, with no gaps or repeats');
const filtered = [];
before = 0;
for (; ;) {
    const r = await call('GET', '/api/access/activity', null, amit, { limit: '2', type: 'invite_created', ...(before ? { before: String(before) } : {}) });
    filtered.push(...r.body.items);
    if (!r.body.more) break;
    before = r.body.next;
}
assert(filtered.length >= 1 && filtered.every((x) => x.action === 'invite_created'));
assert.equal((await call('GET', '/api/access/activity', null, amit, { limit: '100000' })).status, 200);
assert((await call('GET', '/api/access/activity', null, amit, { limit: '100000' })).body.items.length <= 200, 'page size is capped');
ok('pagination: pages add up to the whole list, also with a filter; size capped');

// ---- No secrets ----
const everything = JSON.stringify((await call('GET', '/api/access/activity', null, amit, { limit: '200' })).body) + JSON.stringify((await call('GET', '/api/access/activity', null, amit, { limit: '200', format: 'csv' })).body);
const adminPw = made.body.password;
assert(adminPw && adminPw.length > 6);
for (const secret of ['hunter2', 'a'.repeat(64), 'b'.repeat(64), 'abc123def456', '654321', 'zzz', 'deadbeefdeadbeef', adminPw, inv.body.token, env.VINNER_ADMIN_PASSWORD, env.VINNER_TECH_PASSWORD, 'wrong-one']) {
    assert(!everything.includes(secret), `the log output must not contain ${secret.slice(0, 8)}…`);
}
assert(everything.includes('[hidden]'), 'hidden values are marked');
const custom = all.body.items.find((x) => x.action === 'custom_test');
assert.equal(custom.detail.note, 'fine');
assert.equal(custom.detail.password, '[hidden]');
assert.equal(custom.detail.nested.ok, 'yes');
assert.equal(custom.detail.nested.otp, '[hidden]');
ok('no passwords, tokens, codes or links in the list or the CSV');

// ---- CSV ----
const csvAll = await call('GET', '/api/access/activity', null, amit, { format: 'csv' });
assert.equal(csvAll.status, 200);
assert(/^vinner-activity-\d{4}-\d{2}-\d{2}\.csv$/.test(csvAll.body.name));
assert(csvAll.body.csv.startsWith('\ufeffTime (UTC),Time (India),Person,Role,Event,What happened,Address,Details\r\n'));
const lines = csvAll.body.csv.trim().split('\r\n');
assert(lines.length > 10);
assert(csvAll.body.rows >= all.body.items.length);
const csvInv = await call('GET', '/api/access/activity', null, amit, { format: 'csv', type: 'invite_created' });
assert.equal(csvInv.body.rows, 1, 'CSV follows the filters');
assert(csvInv.body.csv.includes('Navin created an invite for Priya'));
assert(csvInv.body.csv.includes('"{""id"":""c-1"",""name"":""Priya""}"'), 'details are quoted JSON');
assert(csvAll.body.csv.includes(",'=SUM(1),"), 'formula-looking text is defused');
assert(!/(^|,)=/m.test(csvAll.body.csv), 'no cell starts with =');
ok('CSV: header, follows the filters, quoting, spreadsheet formulas defused');

// ---- Invites list ----
const invs = await call('GET', '/api/access/invites', null, amit);
assert.equal(invs.status, 200);
const mine = invs.body.invites.find((x) => x.id === 'c-1');
assert.equal(mine.status, 'pending');
assert(mine.emailedAt && mine.expiresAt);
assert(!JSON.stringify(invs.body).includes(inv.body.token), 'no token in the invite list');
const red = await call('POST', '/api/auth/invite/redeem', { token: inv.body.token, password: inv.body.password });
assert.equal(red.status, 200, JSON.stringify(red.body));
assert.equal((await call('GET', '/api/access/invites', null, amit)).body.invites.find((x) => x.id === 'c-1').status, 'used');
ok('invites: pending then used, never with a token or password');

console.log('activity-log smoke test passed');
