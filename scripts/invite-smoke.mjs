// Test of client invites: who may create and email them, the one-use 72 hour link, the forced first password
// change, and that no token or password is stored or sent in plain text. In-memory store, fake clock for the
// invite expiry, mock mail transport (no real email is ever sent). Also writes the email samples for preview.
//   npm run test:invite
import assert from 'node:assert/strict';
import { mkdirSync, writeFileSync } from 'node:fs';
import { createApi } from '../server/api.js';
import { inviteEmail, techOtpEmail } from '../server/authmail.js';
import { fileStore } from '../server/store.js';
import { techSignIn } from './tech-otp.mjs';

const BASE = 'https://app.vinner.test';
const baseEnv = { VINNER_ADMIN_PASSWORD: 'AdminPass#2026', VINNER_TECH_PASSWORD: 'TechPass#2026', VINNER_TOKEN_SECRET: 'test-secret-test-secret-test-secret', VINNER_TECH_EMAIL: 'amit@example.com' };
const ok = (name) => console.log(`  ok  ${name}`);
const HOUR = 36e5;
const GENERIC = 'This link is not valid any more. Ask your coach for a new one.';
const bearer = (t) => ({ authorization: `Bearer ${t}` });
const state = {
    version: 17,
    trainer: { id: 't-1', name: 'Navin', email: 'navin@vinner.club' },
    clients: [
        { id: 'c-1', name: 'Priya', phone: '+91 98110 45120', email: 'priya@example.com', trainerId: 't-1' },
        { id: 'c-2', name: 'Arjun', phone: '+91 99860 23314', trainerId: 't-1' },
        { id: 'c-3', name: 'Other', email: 'other@example.com', trainerId: 't-9' },
        { id: 'c-4', name: '<b>x</b>', email: 'x@example.com' },
    ],
    templates: [], sessions: [], invoices: [], expenses: [], library: [], logs: [], weights: [], progression: {}, theme: {}, reports: {},
};

/** A fresh API: in-memory store that remembers every hx_meta value written, a fake clock and a mock mailbox. */
const rig = async (extraEnv = {}) => {
    const base = fileStore(null);
    const metaLog = [];
    const store = { ...base, setMeta: async (k, v) => (metaLog.push([k, v]), base.setMeta(k, v)) };
    const mails = [];
    const r = { store, base, metaLog, mails, clock: { t: Date.parse('2026-03-01T10:00:00Z') }, fail: false, n: 0 };
    r.api = createApi({
        store,
        env: { ...baseEnv, ...extraEnv },
        log: { warn() { }, error: console.error, info() { } },
        now: () => r.clock.t,
        sendMail: async (to, subject, html, text) => {
            if (r.fail) throw new Error('smtp down');
            mails.push({ to, subject, html, text });
        },
    });
    r.call = (method, path, body, token, ip) => r.api.handle({ method, path, body, query: {}, headers: token ? bearer(token) : {}, ip: ip ?? `ip-${r.n++}` });
    r.amit = await techSignIn(r.call, mails, { password: baseEnv.VINNER_TECH_PASSWORD });
    assert.equal((await r.call('POST', '/api/import', { state }, r.amit)).status, 200);
    r.navin = (await r.call('POST', '/api/auth/login', { username: 'navin', password: baseEnv.VINNER_ADMIN_PASSWORD })).body.token;
    assert(r.navin);
    return r;
};

const a = await rig({ VINNER_PUBLIC_URL: `${BASE}/` });
const { call } = a;
const secrets = []; // every temporary password and token, to look for in storage, audit and mail

// ---- Who may create an invite ----
assert.equal((await call('POST', '/api/invites/create', { clientId: 'c-1' })).status, 401);
assert.equal((await call('POST', '/api/invites/create', { clientId: 'c-1' }, a.amit)).status, 403);
assert.equal((await call('POST', '/api/invites/send', { clientId: 'c-1', token: 'a'.repeat(64) }, a.amit)).status, 403);
assert.equal((await call('POST', '/api/invites/create', { clientId: 'c-3' }, a.navin)).status, 404, 'another trainer\'s client');
assert.equal((await call('POST', '/api/invites/create', { clientId: 'nobody' }, a.navin)).status, 404);
ok('Navin only: Amit 403, anonymous 401, other trainer\'s or unknown client 404');

// ---- Create ----
assert.equal((await call('POST', '/api/invites/create', { clientId: 'c-1', password: 'short' }, a.navin)).status, 400);
assert.equal((await call('POST', '/api/invites/create', { clientId: 'c-1', password: 'priya-Priya-2026' }, a.navin)).status, 400, 'contains the username');
const c1 = await call('POST', '/api/invites/create', { clientId: 'c-1' }, a.navin);
assert.equal(c1.status, 200);
assert.match(c1.body.token, /^[0-9a-f]{64}$/);
assert.equal(c1.body.link, `${BASE}/#invite=${c1.body.token}`);
assert.equal(c1.body.username, 'priya');
assert(c1.body.password, 'a generated password is returned once');
assert(!c1.body.link.includes(c1.body.password));
assert.equal(c1.body.expiresAt, a.clock.t + 72 * HOUR);
secrets.push(c1.body.token, c1.body.password);
ok('create: weak password refused, token, link, username and generated password returned');

// ---- Redeem: tries, then dead ----
const redeem = (token, password, ip) => call('POST', '/api/auth/invite/redeem', { token, password }, null, ip);
const generic = (r, label) => {
    assert.equal(r.status, 400, label);
    assert.equal(r.body.error, GENERIC, label);
};
for (let i = 0; i < 5; i++) generic(await redeem(c1.body.token, 'wrong-password-1'), `wrong ${i}`);
generic(await redeem(c1.body.token, c1.body.password), 'locked after 5 tries');
generic(await redeem('f'.repeat(64), 'whatever-pass'), 'unknown token');
generic(await redeem('not-a-token', 'whatever-pass'), 'malformed token');
ok('wrong password counts tries; beyond 5 the right one fails too; unknown and malformed alike');

// ---- A new invite kills the old link; concurrent redeem ----
const c2 = await call('POST', '/api/invites/create', { clientId: 'c-1', password: 'Summer#Plan2026x' }, a.navin);
assert.equal(c2.status, 200);
assert.equal(c2.body.password, undefined, 'a typed password is not echoed');
secrets.push(c2.body.token, 'Summer#Plan2026x');
const c2b = await call('POST', '/api/invites/create', { clientId: 'c-1', password: 'Winter#Plan2026y' }, a.navin);
secrets.push(c2b.body.token, 'Winter#Plan2026y');
generic(await redeem(c2.body.token, 'Summer#Plan2026x'), 'older link after re-issue');
generic(await redeem(c2b.body.token, 'Summer#Plan2026x'), 'the old temporary password no longer works');
const both = await Promise.all([redeem(c2b.body.token, 'Winter#Plan2026y'), redeem(c2b.body.token, 'Winter#Plan2026y')]);
assert.deepEqual(both.map((r) => r.status).sort(), [200, 400], 'exactly one of two simultaneous redeems wins');
const won = both.find((r) => r.status === 200);
assert(won.body.token);
assert.equal(won.body.mustChange, true);
assert.equal(won.body.forceChange, true);
generic(await redeem(c2b.body.token, 'Winter#Plan2026y'), 'second use');
ok('new invite ends the old link; double redeem: one wins; second use fails');

// ---- Forced change ----
const t1 = won.body.token;
const st = await call('GET', '/api/state', null, t1);
assert.equal(st.status, 403);
assert.equal(st.body.code, 'password_change_required');
assert.equal((await call('POST', '/api/sync', { changes: [] }, t1)).status, 403);
assert.equal((await call('GET', '/api/auth/me', null, t1)).status, 200);
assert.equal((await call('POST', '/api/auth/password', { oldPassword: 'Winter#Plan2026y', newPassword: 'weakweak' }, t1)).status, 400);
const chg = await call('POST', '/api/auth/password', { oldPassword: 'Winter#Plan2026y', newPassword: 'Mine#Secure2026z' }, t1);
assert.equal(chg.status, 200);
secrets.push('Mine#Secure2026z');
assert.equal((await call('GET', '/api/state', null, chg.body.token)).status, 200);
assert.equal((await call('GET', '/api/auth/me', null, chg.body.token)).body.force, undefined);
ok('force gate: only /api/auth/password and /api/auth/me until the password is changed, then 200');

// ---- A normal sign-in with the temporary password is gated the same way ----
const c3 = await call('POST', '/api/invites/create', { clientId: 'c-2' }, a.navin);
secrets.push(c3.body.token, c3.body.password);
const li = await call('POST', '/api/auth/login', { username: c3.body.username, password: c3.body.password });
assert.equal(li.status, 200);
assert.equal((await call('GET', '/api/state', null, li.body.token)).body.code, 'password_change_required');
ok('login with the temporary password is gated too');

// ---- Expiry ----
const c4 = await call('POST', '/api/invites/create', { clientId: 'c-2', password: 'Spring#Plan2026q' }, a.navin);
secrets.push(c4.body.token, 'Spring#Plan2026q');
a.clock.t += 72 * HOUR + 1000;
generic(await redeem(c4.body.token, 'Spring#Plan2026q'), 'expired after 72 hours');
const c4b = await call('POST', '/api/invites/create', { clientId: 'c-2', password: 'Spring#Plan2026q' }, a.navin);
a.clock.t += 71 * HOUR;
assert.equal((await redeem(c4b.body.token, 'Spring#Plan2026q')).status, 200, 'still valid inside 72 hours');
secrets.push(c4b.body.token);
ok('link expires after 72 hours');

// ---- Rejected clients cannot use a link ----
const c5 = await call('POST', '/api/invites/create', { clientId: 'c-1', password: 'Autumn#Plan2026k' }, a.navin);
secrets.push(c5.body.token, 'Autumn#Plan2026k');
assert.equal((await call('POST', '/api/approvals/reject', { clientId: 'c-1' }, a.navin)).status, 200);
generic(await redeem(c5.body.token, 'Autumn#Plan2026k'), 'rejected client');
assert.equal((await call('POST', '/api/approvals/reopen', { clientId: 'c-1' }, a.navin)).status, 200);
ok('a rejected client gets the same generic answer');

// ---- IP limiter ----
for (let i = 0; i < 8; i++) await redeem('e'.repeat(64), 'whatever-pass', 'same-ip');
assert.equal((await redeem('e'.repeat(64), 'whatever-pass', 'same-ip')).status, 429);
ok('too many bad tries from one address: 429');

// ---- Email ----
const c6 = await call('POST', '/api/invites/create', { clientId: 'c-1', password: 'Harbour#Plan2026m' }, a.navin);
secrets.push(c6.body.token, 'Harbour#Plan2026m');
const tok = c6.body.token;
assert.equal((await call('POST', '/api/invites/send', { clientId: 'c-1', token: tok }, null)).status, 401);
assert.equal((await call('POST', '/api/invites/send', { clientId: 'c-3', token: tok }, a.navin)).status, 404);
assert.equal((await call('POST', '/api/invites/send', { clientId: 'c-1', token: 'b'.repeat(64) }, a.navin)).status, 400, 'unknown token');
assert.equal((await call('POST', '/api/invites/send', { clientId: 'c-1', token: c5.body.token }, a.navin)).status, 400, 'an older token');
const c7 = await call('POST', '/api/invites/create', { clientId: 'c-2', password: 'Meadow#Plan2026n' }, a.navin);
secrets.push(c7.body.token, 'Meadow#Plan2026n');
const noMail = await call('POST', '/api/invites/send', { clientId: 'c-2', token: c7.body.token }, a.navin);
assert.equal(noMail.status, 400);
assert.equal(noMail.body.error, 'This client has no email');
assert.equal((await call('POST', '/api/invites/send', { clientId: 'c-1', token: c7.body.token }, a.navin)).status, 400, "another client's token");
const before = a.mails.length;
const sent = await call('POST', '/api/invites/send', { clientId: 'c-1', token: tok, to: 'attacker@example.com' }, a.navin);
assert.equal(sent.status, 200);
assert.equal(a.mails.length, before + 1);
const m = a.mails[a.mails.length - 1];
assert.equal(m.to, 'priya@example.com', 'only the address on file');
assert(m.html.includes(`${BASE}/#invite=${tok}`) && m.text.includes(`${BASE}/#invite=${tok}`));
assert(/separately/.test(m.html) && /separately/.test(m.text));
for (let i = 0; i < 4; i++) assert.equal((await call('POST', '/api/invites/send', { clientId: 'c-1', token: tok }, a.navin)).status, 200);
assert.equal((await call('POST', '/api/invites/send', { clientId: 'c-1', token: tok }, a.navin)).status, 429, '5 per hour per client');
a.clock.t += 61 * 60e3;
const tok2 = (await call('POST', '/api/invites/create', { clientId: 'c-1', password: 'Harbour#Plan2026m' }, a.navin)).body.token;
secrets.push(tok2);
a.fail = true;
const down = await call('POST', '/api/invites/send', { clientId: 'c-1', token: tok2 }, a.navin);
assert.equal(down.status, 502);
assert(!/smtp down/.test(JSON.stringify(down.body)));
a.fail = false;
ok('email: own client only, address on file only, 5 per hour, no-email 400, mail failure 502');

// ---- Escaping ----
const c8 = await call('POST', '/api/invites/create', { clientId: 'c-4', password: 'Forest#Plan2026p' }, a.navin);
secrets.push(c8.body.token, 'Forest#Plan2026p');
const xs = await call('POST', '/api/invites/send', { clientId: 'c-4', token: c8.body.token }, a.navin);
assert.equal(xs.status, 200);
const xm = a.mails[a.mails.length - 1];
assert(!xm.html.includes('<b>x</b>') && xm.html.includes('&lt;b&gt;x&lt;/b&gt;'));
const evil = inviteEmail({ name: 'A', coach: '<script>alert(1)</script>', link: 'javascript:alert(1)', hours: 72, username: '"><img src=x>' });
assert(!/<script|<img|javascript:/i.test(evil.html));
assert(!inviteEmail({ name: 'A', coach: 'Navin', link: `${BASE}/#invite=abc`, hours: 72 }).html.includes('javascript:'));
ok('names and links are escaped; non-http links are dropped');

// ---- Without VINNER_PUBLIC_URL ----
const b = await rig();
const bc = await b.call('POST', '/api/invites/create', { clientId: 'c-1', password: 'Harbour#Plan2026m' }, b.navin);
assert.equal(bc.status, 200);
assert.equal(bc.body.link, '', 'no link without VINNER_PUBLIC_URL');
const bs = await b.call('POST', '/api/invites/send', { clientId: 'c-1', token: bc.body.token }, b.navin);
assert.equal(bs.status, 400);
assert.equal(bs.body.error, 'Set VINNER_PUBLIC_URL to email links');
assert.equal((await b.call('POST', '/api/auth/invite/redeem', { token: bc.body.token, password: 'Harbour#Plan2026m' })).status, 200, 'the token still works');
ok('no VINNER_PUBLIC_URL: no link, email refused, the app builds the link itself');

// ---- Nothing in plain text ----
const audit = JSON.stringify(await a.base.auditList({ limit: 1000 }));
const metas = a.metaLog.map(([k, v]) => `${k}=${v}`).join('\n');
const mailed = a.mails.map((x) => `${x.subject}\n${x.html}\n${x.text}`).join('\n');
for (const s of secrets) {
    if (!s) continue;
    assert(!audit.includes(s), 'secret in an audit row');
    assert(!metas.includes(s), 'secret in an hx_meta value');
    if (/^[A-Za-z]+#/.test(s) || s.includes('-')) assert(!mailed.includes(s), 'password in an email');
}
assert(a.metaLog.some(([k]) => k.startsWith('inv_')) && a.metaLog.some(([k]) => k.startsWith('invc_')) && a.metaLog.some(([k]) => k.startsWith('invcur_')));
assert(!a.metaLog.some(([k]) => secrets.some((s) => s && k.includes(s))), 'token in a key');
assert(/invite_created/.test(audit) && /invite_used/.test(audit) && /invite_emailed/.test(audit) && /invite_mail_failed/.test(audit));
ok('token only as a hash; no token or password in audit rows, stored values or emails');

// ---- Create limit ----
let limited = 0;
for (let i = 0; i < 40; i++) if ((await call('POST', '/api/invites/create', { clientId: 'c-2', password: 'Meadow#Plan2026n' }, a.navin)).status === 429) limited++;
assert(limited > 0, 'invite creation is limited per hour');
ok('creation limit per hour');

// ---- Samples for preview ----
const dir = new URL('../.agents/tasks/tech-access/samples/', import.meta.url);
mkdirSync(dir, { recursive: true });
const invite = inviteEmail({ base: BASE, name: 'Priya Sharma', coach: 'Navin', link: `${BASE}/#invite=${'a1b2c3d4'.repeat(8)}`, hours: 72, username: 'priya' });
const otp = techOtpEmail({ base: BASE, name: 'Amit', code: '482913', device: { browser: 'Chrome', os: 'Windows' } });
for (const [name, e] of [['invite', invite], ['tech-otp', otp]]) {
    assert(e.html.includes(`src="${BASE}/email/vinner-banner.png"`) && e.html.includes('alt="Vinner Club"') && !/>H<span|>X<\/span>/.test(e.html), 'Vinner banner, no hx badge');
    // the preview copy points at the local file so the banner shows when opened from disk
    writeFileSync(new URL(`${name}.html`, dir), e.html.replace(`${BASE}/email/vinner-banner.png`, new URL('../public/email/vinner-banner.png', import.meta.url).href));
    writeFileSync(new URL(`${name}.txt`, dir), `Subject: ${e.subject}\n\n${e.text}\n`);
}
ok('samples written: invite and tech-otp');
console.log('Invite checks passed');
