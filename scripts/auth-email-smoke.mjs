// Test of the sign-in emails: password reset by code and by emailed link, and client Gmail confirmation by code.
// Uses an in-memory store, a fake clock and a captured mailer (nothing is sent). Also renders the samples.
//   npm run test:auth-email          (samples go to .agents/tasks/auth-email/samples)
import assert from 'node:assert/strict';
import { mkdirSync, writeFileSync } from 'node:fs';
import { createApi } from '../server/api.js';
import { hashPassword } from '../server/auth.js';
import { resetEmail, verifyEmail } from '../server/authmail.js';
import { fileStore } from '../server/store.js';

const BASE = 'https://app.vinner.test';
const env = { VINNER_ADMIN_PASSWORD: 'AdminPass#2026', VINNER_TECH_PASSWORD: 'TechPass#2026', VINNER_TOKEN_SECRET: 'test-secret-test-secret-test-secret', VINNER_PUBLIC_URL: `${BASE}/` };
const logged = [];
const log = { warn: (...a) => logged.push(a.join(' ')), error: (...a) => logged.push(a.join(' ')), info: (...a) => logged.push(a.join(' ')) };
const ok = (name) => console.log(`  ok  ${name}`);
const login = (u, pw) => ({ username: u, salt: 's', hash: hashPassword('s', pw), version: 1, updatedAt: '' });
const codeFrom = (m) => /letter-spacing:8px[^>]*>(\d{6})</.exec(m.html)[1];
const tokenFrom = (m) => /#reset=([0-9a-f]{64})/.exec(m.text)?.[1];

const make = async (extraEnv = {}) => {
    const x = { clock: Date.now(), mails: [], n: 0 };
    const store = fileStore(null);
    const api = createApi({ store, env: { ...env, ...extraEnv }, log, now: () => x.clock, sendMail: async (to, subject, html, text) => void x.mails.push({ to, subject, html, text }) });
    x.call = (method, path, body, token, headers = {}) => api.handle({ method, path, body, headers: { ...(token ? { authorization: `Bearer ${token}` } : {}), ...headers }, ip: x.fixedIp ?? `ip-${x.n++}` });
    const signIn = async (u, pw) => (await x.call('POST', '/api/auth/login', { username: u, password: pw })).body.token;
    const navin = await signIn('navin', env.VINNER_ADMIN_PASSWORD);
    const state = {
        version: 17,
        trainer: { id: 't-1', name: 'Navin', email: 'navin@vinner.club' },
        clients: [
            { id: 'c-1', name: 'Priya <script>alert(1)</script>', phone: '+91 98110 45120', email: 'priya@gmail.com', login: login('priya', 'vinner123') },
            { id: 'c-2', name: 'Meera', phone: '+91 99860 23315', email: 'meera@gmail.com', login: login('meera', 'vinner123') },
            { id: 'c-3', name: 'Arjun', phone: '+91 99860 23314', login: login('arjun', 'vinner123') },
        ],
        templates: [], sessions: [], invoices: [], expenses: [], library: [], logs: [], weights: [], progression: {}, theme: {}, reports: {},
    };
    assert.equal((await x.call('POST', '/api/import', { state }, navin)).status, 200);
    x.signIn = signIn;
    x.navin = navin;
    return x;
};
const ask = (x, u) => x.call('POST', '/api/auth/reset/request', { username: u });
const asLink = (x, token, pw = 'NewPass#2026') => x.call('POST', '/api/auth/reset/confirm', { token, newPassword: pw });

const a = await make();

// ---- request: the email carries a code and a link, in HTML and in plain text ----
let r = await ask(a, 'priya');
assert.equal(r.status, 200);
assert.equal(a.mails.length, 1);
const m1 = a.mails[0];
assert.equal(m1.to, 'priya@gmail.com');
assert(m1.text && /\d{6}/.test(m1.text), 'plain-text part');
const link1 = tokenFrom(m1);
assert(link1, 'token in text');
assert(m1.text.includes(`${BASE}/#reset=${link1}`), 'link built from VINNER_PUBLIC_URL');
assert(m1.html.includes(`${BASE}/#reset=${link1}`));
assert(!/<script>/.test(m1.html), 'no markup from the name');
ok('reset email has code, link and a plain-text part');

// the link never comes from request headers
const b0 = await make();
await b0.call('POST', '/api/auth/reset/request', { username: 'meera' }, null, { host: 'evil.example', origin: 'https://evil.example', 'x-forwarded-host': 'evil.example' });
assert(b0.mails[0].text.includes(`${BASE}/#reset=`) && !/evil/.test(b0.mails[0].html + b0.mails[0].text));
ok('link ignores Host / Origin headers');

// unknown accounts answer the same, send nothing
const before = a.mails.length;
const un = await ask(a, 'nobody-here');
assert.equal(un.status, 200);
assert.deepEqual(un.body, r.body);
assert.equal(a.mails.length, before);
ok('unknown account: same answer, no email');

// ---- reset by link ----
assert.equal((await asLink(a, 'f'.repeat(64))).status, 400);
assert.equal((await asLink(a, 'not-a-token')).status, 400);
assert.equal((await asLink(a, link1, 'short')).status, 400);
ok('wrong / malformed token and short password rejected');
assert.equal((await asLink(a, link1, 'short')).status, 400);
r = await asLink(a, link1);
assert.equal(r.status, 200);
assert.equal((await a.call('POST', '/api/auth/login', { username: 'priya', password: 'NewPass#2026' })).status, 200);
assert.equal((await a.call('POST', '/api/auth/login', { username: 'priya', password: 'vinner123' })).status, 401);
ok('link resets the password');
assert.equal((await asLink(a, link1, 'Another#2026')).status, 400);
assert.equal((await a.call('POST', '/api/auth/login', { username: 'priya', password: 'Another#2026' })).status, 401);
ok('link is single use');
assert.equal((await a.call('POST', '/api/auth/reset/confirm', { username: 'priya', code: codeFrom(m1), newPassword: 'Another#2026' })).status, 400);
ok('the emailed code dies with the link');

// parallel use of one link: only one wins
a.clock += 61e3;
await ask(a, 'priya');
const link2 = tokenFrom(a.mails.at(-1));
const both = await Promise.all([asLink(a, link2, 'Parallel#2026a'), asLink(a, link2, 'Parallel#2026b')]);
assert.deepEqual(both.map((x) => x.status).sort(), [200, 400]);
ok('simultaneous use of one link: one wins');

// expiry
a.clock += 61e3;
await ask(a, 'meera');
const link3 = tokenFrom(a.mails.at(-1));
a.clock += 10 * 60e3 + 1000;
assert.equal((await asLink(a, link3)).status, 400);
ok('link expires after 10 minutes');

// a new request replaces the older link
a.clock += 61e3;
await ask(a, 'meera');
const linkOld = tokenFrom(a.mails.at(-1));
a.clock += 61e3;
await ask(a, 'meera');
const linkNew = tokenFrom(a.mails.at(-1));
assert.notEqual(linkOld, linkNew);
assert.equal((await asLink(a, linkOld)).status, 400);
ok('newer request invalidates the older link');

// using the code kills the link
const codeNew = codeFrom(a.mails.at(-1));
r = await a.call('POST', '/api/auth/reset/confirm', { username: 'meera', code: codeNew, newPassword: 'ByCode#2026' });
assert.equal(r.status, 200);
assert.equal((await asLink(a, linkNew)).status, 400);
ok('reset by OTP code still works and ends the link');

// staff: the coach (admin) gets a link too and it works
a.clock += 61e3;
assert.equal((await ask(a, 'navin')).status, 200);
const am = a.mails.at(-1);
assert.equal(am.to, 'navin@vinner.club');
assert.equal((await asLink(a, tokenFrom(am), 'CoachNew#2026')).status, 200);
assert.equal((await a.call('POST', '/api/auth/login', { username: 'navin', password: 'CoachNew#2026' })).status, 200);
ok('coach can reset by link');

// repeated bad tokens from one address get locked out (8 failures), even for a later good token
const lim = await make();
await ask(lim, 'priya');
const good = tokenFrom(lim.mails[0]);
lim.fixedIp = '9.9.9.9';
for (let i = 0; i < 8; i++) assert.equal((await asLink(lim, 'b'.repeat(64))).status, 400);
assert.equal((await asLink(lim, good)).status, 429);
ok('bad link attempts are rate limited');
// without a public address there is no link, only the code
const c = await make({ VINNER_PUBLIC_URL: '' });
await ask(c, 'priya');
assert(!/#reset=/.test(c.mails[0].html + c.mails[0].text));
assert(/^\d{6}$/.test(codeFrom(c.mails[0])));
assert.equal((await c.call('POST', '/api/auth/reset/confirm', { username: 'priya', code: codeFrom(c.mails[0]), newPassword: 'CodeOnly#2026' })).status, 200);
ok('no VINNER_PUBLIC_URL: code only, no link');

// ---- client Gmail verification by code ----
const v = await make();
const tok = await v.signIn('priya', 'vinner123');
r = await v.call('POST', '/api/verify/code/send', {}, tok);
assert.equal(r.status, 200);
const vm = v.mails[0];
assert.equal(vm.to, 'priya@gmail.com');
assert(/Confirm your email/.test(vm.html) && vm.text.includes(codeFrom(vm)));
assert(!/<script>/.test(vm.html), 'client name is escaped');
assert.equal((await v.call('POST', '/api/verify/code/check', { code: codeFrom(vm) === '000000' ? '111111' : '000000' }, tok)).status, 400);
r = await v.call('POST', '/api/verify/code/check', { code: codeFrom(vm) }, tok);
assert.equal(r.status, 200);
ok('client email code verifies once');
v.clock += 61e3;
await v.call('POST', '/api/verify/code/send', {}, tok); // already verified: no second mail
assert.equal(v.mails.length, 1);

// ---- enforcement is an env toggle: off (default) lets a pending Gmail client in; on limits them to /api/verify ----
for (const [flag, expected] of [['', 200], ['1', 403]]) {
    const e = await make({ VINNER_REQUIRE_VERIFIED: flag });
    const hina = { id: 'c-9', name: 'Hina', phone: '+91 99000 33333', email: 'hina@gmail.com', login: login('hina', 'vinner123') };
    assert.equal((await e.call('POST', '/api/sync', { changes: [{ kind: 'clients', id: hina.id, data: hina }] }, e.navin)).status, 200); // a new client starts pending
    const t2 = await e.signIn('hina', 'vinner123');
    assert.equal((await e.call('GET', '/api/state', null, t2)).status, expected, `REQUIRE_VERIFIED=${flag || 'off'}`);
    assert.equal((await e.call('POST', '/api/verify/code/send', {}, t2)).status, 200);
}
ok('VINNER_REQUIRE_VERIFIED off: app open; on: only verification until the code is entered');

// ---- nothing secret in the logs ----
const all = logged.join('\n');
for (const mm of [...a.mails, ...v.mails]) assert(!all.includes(tokenFrom(mm) ?? '\u0000'), 'token in log');
ok('no codes or tokens in the logs');

// ---- samples for preview ----
const dir = new URL('../.agents/tasks/auth-email/samples/', import.meta.url);
mkdirSync(dir, { recursive: true });
const reset = resetEmail({ base: BASE, name: 'Priya Sharma', code: '482 913'.replace(' ', ''), link: `${BASE}/#reset=${'a1b2c3d4'.repeat(8)}` });
const verify = verifyEmail({ base: BASE, name: 'Priya Sharma', email: 'priya@gmail.com', coach: 'Navin', code: '174026' });
const resetNoLink = resetEmail({ base: BASE, name: 'Amit', code: '905531' });
for (const [name, e] of [['reset-password', reset], ['reset-password-code-only', resetNoLink], ['verify-email', verify]]) {
    assert(e.html.includes(`src="${BASE}/email/vinner-banner.png"`) && e.html.includes('alt="Vinner Club"') && !/>H<span|>X<\/span>/.test(e.html), 'Vinner banner, no hx badge');
    // the preview copy points at the local file so the banner shows when opened from disk
    writeFileSync(new URL(`${name}.html`, dir), e.html.replace(`${BASE}/email/vinner-banner.png`, new URL('../public/email/vinner-banner.png', import.meta.url).href));
    writeFileSync(new URL(`${name}.txt`, dir), `Subject: ${e.subject}\n\n${e.text}\n`);
}
assert(!/<script/i.test(resetEmail({ name: '<script>x</script>', code: '123456', link: 'javascript:alert(1)' }).html));
assert(!resetEmail({ name: 'x', code: '123456', link: 'javascript:alert(1)' }).html.includes('javascript:'));
ok('samples rendered; markup and non-http links are stripped');
console.log('Auth email checks passed');
