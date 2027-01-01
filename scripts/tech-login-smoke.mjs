// Test of the technical admin's sign-in: password, then a code emailed to VINNER_TECH_EMAIL; a fixed 1-day
// session; the session validity Amit sets for the others; the password policy and the forced password change.
// In-memory store, fake clock, mock mail transport (no real email is ever sent).
//   npm run test:tech-login
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { createApi } from '../server/api.js';
import { COOKIE_NAME, hashPassword, newSession, passwordProblem, signToken, techFrom, techVer } from '../server/auth.js';
import { fileStore } from '../server/store.js';
import { codeIn, techSignIn } from './tech-otp.mjs';

const SECRET = 'test-secret-test-secret-test-secret';
const DAY = 864e5;
const baseEnv = { VINNER_ADMIN_PASSWORD: 'AdminPass#2026', VINNER_TECH_PASSWORD: 'TechPass#2026', VINNER_TOKEN_SECRET: SECRET, VINNER_TECH_EMAIL: 'amit@example.com' };
const ok = (name) => console.log(`  ok  ${name}`);
const login = (u, pw) => ({ username: u, salt: 's', hash: hashPassword('s', pw), version: 1, updatedAt: '' });
const bearer = (t) => ({ authorization: `Bearer ${t}` });
const sha = (s) => createHash('sha256').update(s, 'utf8').digest('hex');
const at = async (ms, fn) => {
    const real = Date.now;
    Date.now = () => real() + ms;
    try {
        return await fn();
    } finally {
        Date.now = real;
    }
};
const state = {
    version: 17,
    trainer: { id: 't-1', name: 'Navin', email: 'navin@vinner.club' },
    clients: [
        { id: 'c-1', name: 'Priya', phone: '+91 98110 45120', email: 'priya@gmail.com', login: login('priya', 'vinner123') },
        { id: 'c-2', name: 'Arjun', phone: '+91 99860 23314', login: { ...login('arjun', 'Temp#Pass-2026'), mustChange: true, force: true } },
    ],
    templates: [], sessions: [], invoices: [], expenses: [], library: [], logs: [], weights: [], progression: {}, theme: {}, reports: {},
};

/** A fresh API with its own store, clock and mailbox. */
const rig = (extraEnv = {}, { failMail = false } = {}) => {
    const r = { clock: Date.now(), mails: [], n: 0, store: fileStore(null), failMail };
    const env = { ...baseEnv, ...extraEnv };
    for (const k of Object.keys(env)) if (env[k] === undefined) delete env[k];
    r.api = createApi({
        store: r.store,
        env,
        log: { warn() { }, error: console.error, info() { } },
        now: () => r.clock,
        sendMail: async (to, subject, html, text) => {
            if (r.failMail) throw new Error('smtp down');
            r.mails.push({ to, subject, html, text });
        },
    });
    r.call = (method, path, body, token, ip) => r.api.handle({ method, path, body, headers: token ? bearer(token) : {}, ip: ip ?? `ip-${r.n++}` });
    r.password = (u = 'amit', pw = baseEnv.VINNER_TECH_PASSWORD, remember) => r.call('POST', '/api/auth/login', { username: u, password: pw, ...(remember === undefined ? {} : { remember }) });
    r.otp = (challenge, code, remember) => r.call('POST', '/api/auth/login/otp', { challenge, code, ...(remember === undefined ? {} : { remember }) });
    /** Password step, then read the emailed code. */
    r.ask = async () => {
        const res = await r.password();
        assert.equal(res.status, 200);
        const m = r.mails[r.mails.length - 1];
        return { res, challenge: res.body.challenge, code: codeIn(m), mail: m };
    };
    r.wrong = (code) => (code === '000000' ? '111111' : '000000');
    return r;
};
const tokenExp = (t) => JSON.parse(Buffer.from(t.split('.')[0], 'base64url').toString());

// ---- The password alone gives nothing ----
const a = rig();
let step = await a.password();
assert.equal(step.status, 200);
assert.equal(step.body.otpRequired, true);
assert(step.body.challenge && /^[0-9a-f]{48}$/.test(step.body.challenge));
assert.equal(step.body.minutes, 10);
assert(!step.body.token && !step.body.session && !step.cookies, 'no token, session or cookie');
assert.equal(step.body.hint, 'a***@example.com');
assert.equal(a.mails.length, 1);
assert.equal(a.mails[0].to, 'amit@example.com');
const code1 = codeIn(a.mails[0]);
assert(/^\d{6}$/.test(code1));
assert(a.mails[0].html.includes('letter-spacing:8px') && a.mails[0].text.includes(code1));
ok('password alone returns otpRequired, no token, code goes only to VINNER_TECH_EMAIL');
assert.equal((await a.call('GET', '/api/auth/me', null, step.body.challenge)).status, 401);
assert.equal((await a.password('amit', 'wrong-password')).status, 401);
assert.equal(a.mails.length, 1, 'a wrong password sends no code');
ok('a wrong password sends no code');

// Hashed at rest
const cur = JSON.parse(await a.store.getMeta('totp_cur'));
const rec = await a.store.getMeta(cur.key);
assert(cur.key.startsWith('totp_') && !cur.key.includes(step.body.challenge));
assert(!rec.includes(code1) && !rec.includes(step.body.challenge) && !JSON.stringify(cur).includes(step.body.challenge));
assert.equal(JSON.parse(rec).exp - a.clock, 10 * 60e3);
ok('code and challenge are stored only as hashes; expiry 10 minutes');

// ---- Wrong, then right ----
assert.equal((await a.otp(step.body.challenge, a.wrong(code1))).status, 400);
assert.equal((await a.otp('not-a-challenge', code1)).status, 400);
assert.equal((await a.otp(step.body.challenge, 'abcdef')).status, 400);
let ses = await a.otp(step.body.challenge, code1);
assert.equal(ses.status, 200);
assert(ses.body.token && ses.body.session.kind === 'tech');
ok('wrong code refused, right code gives a session');
assert.equal((await a.otp(step.body.challenge, code1)).status, 400);
ok('a used code cannot be used again');
const amit = ses.body.token;
assert.equal((await a.call('GET', '/api/auth/me', null, amit)).status, 200);

// ---- One day, fixed ----
const p0 = tokenExp(amit);
assert(p0.otp === true && p0.exp - p0.iat <= DAY);
assert(ses.body.session.expiresAt - p0.iat <= DAY);
assert(ses.cookies.some((c) => c.startsWith(`${COOKIE_NAME}=`) && /Max-Age=(\d+)/.test(c) && Number(/Max-Age=(\d+)/.exec(c)[1]) <= 86400));
ok('session and cookie last at most 1 day');
const exp0 = ses.body.session.expiresAt;
const mid = await at(12 * 3600e3, () => a.call('GET', '/api/auth/me', null, amit));
assert.equal(mid.status, 200);
assert.equal(mid.body.session.expiresAt, exp0, 'me does not extend Amit');
assert(Number(/Max-Age=(\d+)/.exec(mid.cookies.find((c) => c.startsWith(`${COOKIE_NAME}=`)))[1]) <= 12 * 3600 + 5);
const later = await at(23 * 3600e3, () => a.call('GET', '/api/roles', null, amit));
assert.equal(later.status, 200);
assert(!later.cookies, 'activity never renews Amit');
assert.equal((await at(DAY + 1000, () => a.call('GET', '/api/auth/me', null, amit))).status, 401);
assert.equal((await at(DAY + 1000, () => a.call('GET', '/api/auth/me', null, mid.body.token))).status, 401);
ok('Amit session dies after 1 day and activity does not renew it');
const forever = signToken(SECRET, { ...newSession('tech', techVer(techFrom(baseEnv), undefined), undefined, { days: 30 }), otp: true, iat: Date.now() - 2 * DAY });
assert.equal((await a.call('GET', '/api/auth/me', null, forever)).status, 401);
ok('a token signed in more than a day ago is refused even with a far expiry');
const old = signToken(SECRET, newSession('tech', techVer(techFrom(baseEnv), undefined)));
assert.equal((await a.call('GET', '/api/auth/me', null, old)).status, 401);
ok('an old password-only tech token (no code proof) is rejected');

// ---- remember ----
a.clock += 61e3;
let x = await a.ask();
const sess = await a.otp(x.challenge, x.code, false);
assert.equal(sess.status, 200);
assert(!sess.cookies.find((c) => c.startsWith(`${COOKIE_NAME}=`)).includes('Max-Age'), 'remember:false is a browser-session cookie');
assert(sess.body.session.expiresAt - Date.now() <= DAY);
ok('remember:false gives a browser-session cookie');

// ---- Expired ----
a.clock += 61e3;
x = await a.ask();
a.clock += 10 * 60e3 + 1000;
assert.equal((await a.otp(x.challenge, x.code)).status, 400);
ok('an expired code is refused');

// ---- Newer challenge kills older ----
a.clock += 61e3;
const old1 = await a.ask();
a.clock += 61e3;
const new1 = await a.ask();
assert.equal((await a.otp(old1.challenge, old1.code)).status, 400);
assert.equal((await a.otp(new1.challenge, new1.code)).status, 200);
ok('a newer code ends the older one');

// ---- Lock after 5 wrong tries ----
a.clock += 3600e3; // past the 5-per-hour window
const lk = await a.ask();
for (let i = 0; i < 5; i++) assert.equal((await a.otp(lk.challenge, a.wrong(lk.code))).status, 400);
assert.equal((await a.otp(lk.challenge, lk.code)).status, 400);
ok('5 wrong tries lock the code (the 6th, even right, fails)');

// ---- IP limiter on the code step ----
const lim = rig();
const lx = await lim.ask();
for (let i = 0; i < 8; i++) await lim.call('POST', '/api/auth/login/otp', { challenge: lx.challenge, code: lim.wrong(lx.code) }, null, 'ip-same');
assert.equal((await lim.call('POST', '/api/auth/login/otp', { challenge: lx.challenge, code: lx.code }, null, 'ip-same')).status, 429);
ok('the code step is rate limited per address');

// ---- Send limits: 1 per minute, 5 per hour ----
const s = rig();
assert.equal((await s.password()).status, 200);
assert.equal((await s.password()).status, 429);
assert.equal(s.mails.length, 1);
for (let i = 0; i < 4; i++) {
    s.clock += 61e3;
    assert.equal((await s.password()).status, 200);
}
s.clock += 61e3;
assert.equal((await s.password()).status, 429);
assert.equal(s.mails.length, 5);
s.clock += 3600e3;
assert.equal((await s.password()).status, 200);
ok('code emails: 1 per minute, 5 per hour');

// ---- Fail closed ----
const nomail = rig({ VINNER_TECH_EMAIL: undefined });
let res = await nomail.password();
assert.equal(res.status, 503);
assert(!res.body.token && !res.body.challenge && !res.cookies);
assert.equal(nomail.mails.length, 0);
assert.equal(await nomail.store.getMeta('totp_cur'), null);
ok('no VINNER_TECH_EMAIL: 503 and nothing is issued');
const bad = rig({ VINNER_TECH_EMAIL: 'not-an-email' });
assert.equal((await bad.password()).status, 503);
const broken = rig({}, { failMail: true });
res = await broken.password();
assert.equal(res.status, 503);
assert(!res.body.token && !res.body.challenge && !res.cookies);
const bcur = JSON.parse(await broken.store.getMeta('totp_cur'));
assert(JSON.parse(await broken.store.getMeta(bcur.key)).used, 'the unsent challenge is dead');
assert((await broken.store.auditList({ limit: 50 })).some((e) => e.action === 'otp_mail_failed'));
ok('mail failure: 503, nothing is issued, audit otp_mail_failed');

// ---- Audit and stored values hold no secrets ----
const audit = JSON.stringify(await a.store.auditList({ limit: 500 }));
for (const secret of [code1, x.code, lk.code, baseEnv.VINNER_TECH_PASSWORD, step.body.challenge, lk.challenge]) assert(!audit.includes(secret), 'audit holds no code, challenge or password');
assert(audit.includes('tech_otp_sent') && audit.includes('otp_failed') && audit.includes('"login"'));
assert(!JSON.stringify(a.mails.map((m) => m.html)).includes(baseEnv.VINNER_TECH_PASSWORD));
ok('audit has no code, challenge or password');

// ---- The password change keeps the original day ----
const c = rig();
const amit2 = await techSignIn(c.call, c.mails, { password: baseEnv.VINNER_TECH_PASSWORD });
const before = (await c.call('GET', '/api/auth/me', null, amit2)).body.session.expiresAt;
res = await at(3600e3, () => c.call('POST', '/api/auth/password', { oldPassword: baseEnv.VINNER_TECH_PASSWORD, newPassword: 'weakpass' }, amit2));
assert.equal(res.status, 400);
res = await at(3600e3, () => c.call('POST', '/api/auth/password', { oldPassword: baseEnv.VINNER_TECH_PASSWORD, newPassword: 'amit-Strong-2026' }, amit2));
assert.equal(res.status, 400);
assert(/username/.test(res.body.error));
res = await at(3600e3, () => c.call('POST', '/api/auth/password', { oldPassword: baseEnv.VINNER_TECH_PASSWORD, newPassword: 'squat-lunge-4821' }, amit2));
assert.equal(res.status, 200);
assert.equal(res.body.session.expiresAt, before, 'the new token keeps the original expiry');
assert.equal((await at(3600e3, () => c.call('GET', '/api/auth/me', null, res.body.token))).status, 200);
assert.equal((await at(DAY + 1000, () => c.call('GET', '/api/auth/me', null, res.body.token))).status, 401);
assert.equal((await c.call('GET', '/api/auth/me', null, amit2)).status, 401);
ok('password change for Amit needs a strong password and does not extend his day');
c.clock += 61e3;
assert(await techSignIn(c.call, c.mails, { password: 'squat-lunge-4821' }));
ok('the new password signs in through the code step');

// ---- passwordProblem ----
assert.equal(passwordProblem('squat-lunge-4821'), '');
assert.equal(passwordProblem('Coach#New2026'), '');
assert(passwordProblem('short1A!'));
assert(passwordProblem('a'.repeat(129) + 'A1'));
assert(passwordProblem('alllowercaseletters'));
assert(passwordProblem('lowercase12345678'));
assert(passwordProblem('Password#12345'));
assert(passwordProblem('Vinner#2026-ok'));
assert(passwordProblem('Priya#Strong-2026', { username: 'priya' }));
assert.equal(passwordProblem('Priya#Strong-2026', { username: 'ra' }), '');
assert(passwordProblem(undefined));
ok('passwordProblem matrix');

// ---- Session validity for Navin and the clients ----
const v = rig();
const navin = (await v.call('POST', '/api/auth/login', { username: 'navin', password: baseEnv.VINNER_ADMIN_PASSWORD })).body.token;
assert.equal((await v.call('POST', '/api/import', { state }, navin)).status, 200);
res = await v.call('POST', '/api/auth/login', { username: 'priya', password: 'vinner123' });
assert(Math.abs(res.body.session.expiresAt - Date.now() - 30 * DAY) < 5000);
assert(res.cookies.some((k) => k.startsWith(`${COOKIE_NAME}=`) && k.includes(`Max-Age=${30 * 86400}`)));
ok('default validity is 30 days (cookie Max-Age 2592000)');
/** A rig whose session policy is saved before the API first reads it (the API remembers settings for a while), with the app state imported. */
const policyRig = async (policy) => {
    const p = rig();
    await p.store.setMeta('session_policy', JSON.stringify(policy));
    await p.store.putMany([{ kind: 'settings', id: 'trainer', data: state.trainer, deleted: false }, ...state.clients.map((c) => ({ kind: 'clients', id: c.id, data: c, deleted: false }))], 'system');
    return p;
};
const v2 = await policyRig({ trainerHours: 1, clientHours: 2160 });
const nv = await v2.call('POST', '/api/auth/login', { username: 'navin', password: baseEnv.VINNER_ADMIN_PASSWORD });
assert(Math.abs(nv.body.session.expiresAt - Date.now() - 3600e3) < 5000);
assert(nv.cookies.some((k) => k.startsWith(`${COOKIE_NAME}=`) && k.includes('Max-Age=3600')));
const pv = await v2.call('POST', '/api/auth/login', { username: 'priya', password: 'vinner123' });
assert(Math.abs(pv.body.session.expiresAt - Date.now() - 90 * DAY) < 5000);
const nv2 = await v2.call('POST', '/api/auth/login', { username: 'navin', password: baseEnv.VINNER_ADMIN_PASSWORD, remember: false });
assert(nv2.body.session.expiresAt - Date.now() <= 3600e3 + 5000);
const tv = await techSignIn(v2.call, v2.mails, { password: baseEnv.VINNER_TECH_PASSWORD });
assert((await v2.call('GET', '/api/auth/me', null, tv)).body.session.expiresAt - Date.now() <= DAY);
// Short validity keeps renewing: half an hour in, activity renews a 1-hour session; after the hour it is over
const renewed = await at(31 * 60e3, () => v2.call('GET', '/api/roles', null, nv.body.token));
assert.equal(renewed.status, 200);
assert(renewed.cookies?.some((k) => k.startsWith(`${COOKIE_NAME}=`)));
assert.equal((await at(2 * 3600e3, () => v2.call('GET', '/api/auth/me', null, nv.body.token))).status, 401);
for (const bad of [{ trainerHours: 0, clientHours: 2161 }, { trainerHours: 'x', clientHours: -5 }]) {
    const b = await policyRig(bad);
    const d = await b.call('POST', '/api/auth/login', { username: 'priya', password: 'vinner123' });
    assert(Math.abs(d.body.session.expiresAt - Date.now() - 30 * DAY) < 5000, 'out-of-range values fall back to 30 days');
}
ok('session_policy sets trainer and client validity; Amit stays at 1 day; bad values fall back');

// ---- Sign out everywhere (nb_ cut-off) ----
const w = rig();
const wn = (await w.call('POST', '/api/auth/login', { username: 'navin', password: baseEnv.VINNER_ADMIN_PASSWORD })).body.token;
assert.equal((await w.call('POST', '/api/import', { state }, wn)).status, 200);
const pa = (await w.call('POST', '/api/auth/login', { username: 'priya', password: 'vinner123' })).body.token;
await at(5, async () => w.store.setMeta(`nb_${sha('client:c-1')}`, String(Date.now())));
assert.equal((await at(10, () => w.call('GET', '/api/auth/me', null, pa))).status, 401);
assert.equal((await at(10, () => w.call('GET', '/api/auth/me', null, wn))).status, 200);
const pb = await at(20, () => w.call('POST', '/api/auth/login', { username: 'priya', password: 'vinner123' }));
assert.equal((await at(30, () => w.call('GET', '/api/auth/me', null, pb.body.token))).status, 200);
ok('nb_ cut-off ends older tokens of one person only');

// ---- Forced password change ----
const f = rig();
const fn = (await f.call('POST', '/api/auth/login', { username: 'navin', password: baseEnv.VINNER_ADMIN_PASSWORD })).body.token;
assert.equal((await f.call('POST', '/api/import', { state }, fn)).status, 200);
res = await f.call('POST', '/api/auth/login', { username: 'arjun', password: 'Temp#Pass-2026' });
assert.equal(res.status, 200);
assert.equal(res.body.force, true);
const ft = res.body.token;
assert.equal((await f.call('GET', '/api/state', null, ft)).body.code, 'password_change_required');
assert.equal((await f.call('GET', '/api/state', null, ft)).status, 403);
assert.equal((await f.call('POST', '/api/sync', { changes: [] }, ft)).status, 403);
assert.equal((await f.call('GET', '/api/auth/me', null, ft)).status, 200);
assert.equal((await f.call('GET', '/api/auth/me', null, ft)).body.force, true);
assert.equal((await f.call('POST', '/api/auth/password', { oldPassword: 'Temp#Pass-2026', newPassword: 'short' }, ft)).status, 400);
assert.equal((await f.call('POST', '/api/auth/password', { oldPassword: 'Temp#Pass-2026', newPassword: 'alllowercase12' }, ft)).status, 400);
res = await f.call('POST', '/api/auth/password', { oldPassword: 'Temp#Pass-2026', newPassword: 'Arjun-own-2026!' }, ft);
assert.equal(res.status, 400, 'the username may not be in the password');
res = await f.call('POST', '/api/auth/password', { oldPassword: 'Temp#Pass-2026', newPassword: 'Squat-Lunge-4821' }, ft);
assert.equal(res.status, 200);
assert.equal((await f.call('GET', '/api/state', null, res.body.token)).status, 200);
const stored = (await f.store.get('clients', 'c-2')).data.login;
assert(!stored.force && !stored.mustChange);
ok('force flag: everything but password change and me is 403 until the password is changed');
// The app cannot set or clear force
const sneaky = (await f.store.get('clients', 'c-1')).data;
res = await f.call('POST', '/api/sync', { changes: [{ kind: 'clients', id: 'c-1', data: { ...sneaky, login: { ...sneaky.login, salt: '', hash: '', force: true } } }] }, fn);
assert.equal(res.status, 200);
assert(!(await f.store.get('clients', 'c-1')).data.login.force, 'force sent by the app is stripped');
ok('force cannot be set from the app');
// Navin with a force override (saved before the API first reads it)
const g = rig();
await g.store.setMeta('pw_admin', JSON.stringify({ salt: 's', hash: hashPassword('s', 'Coach#Start-2026'), version: 1, updatedAt: '', force: true }));
res = await g.call('POST', '/api/auth/login', { username: 'navin', password: 'Coach#Start-2026' });
assert.equal(res.body.force, true);
assert.equal((await g.call('GET', '/api/state', null, res.body.token)).status, 403);
res = await g.call('POST', '/api/auth/password', { oldPassword: 'Coach#Start-2026', newPassword: 'navin-Strong-2026' }, res.body.token);
assert.equal(res.status, 400);
res = await g.call('POST', '/api/auth/login', { username: 'navin', password: 'Coach#Start-2026' });
res = await g.call('POST', '/api/auth/password', { oldPassword: 'Coach#Start-2026', newPassword: 'Coach#Final-2026' }, res.body.token);
assert.equal(res.status, 200);
assert.equal((await g.call('GET', '/api/state', null, res.body.token)).status, 200);
assert(!JSON.parse(await g.store.getMeta('pw_admin')).force);
ok('admin force override clears on change');

console.log('Tech login checks passed');
