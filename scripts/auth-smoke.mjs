// Test of password change and reset with an in-memory store, a fake clock and a captured mailer.
//   npm run test:auth
import assert from 'node:assert/strict';
import { createApi } from '../server/api.js';
import { hashPassword } from '../server/auth.js';
import { techSignIn } from './tech-otp.mjs';
import { fileStore } from '../server/store.js';

const env = { VINNER_ADMIN_PASSWORD: 'AdminPass#2026', VINNER_TECH_PASSWORD: 'TechPass#2026', VINNER_TOKEN_SECRET: 'test-secret-test-secret-test-secret', VINNER_TECH_EMAIL: 'amit@example.com' };
let clock = Date.now();
const mails = [];
const store = fileStore(null);
const api = createApi({ store, env, log: { warn() {}, error: console.error }, now: () => clock, sendMail: async (to, subject, html) => void mails.push({ to, subject, html }) });
let n = 0;
const call = (method, path, body, token, ip) => api.handle({ method, path, body, headers: token ? { authorization: `Bearer ${token}` } : {}, ip: ip ?? `ip-${n++}` });
const login = (u, pw) => ({ username: u, salt: 's', hash: hashPassword('s', pw), version: 1, updatedAt: '' });
const ok = (name) => console.log(`  ok  ${name}`);
const signIn = async (u, pw) => (await call('POST', '/api/auth/login', { username: u, password: pw })).body.token;
const codeFrom = (m) => /letter-spacing:8px[^>]*>(\d{6})</.exec(m.html)[1];

const state = {
    version: 17,
    trainer: { id: 't-1', name: 'Navin', email: 'navin@vinner.club' },
    clients: [
        { id: 'c-1', name: 'Priya', phone: '+91 98110 45120', email: 'priya@gmail.com', login: login('priya', 'vinner123') },
        { id: 'c-2', name: 'Arjun', phone: '+91 99860 23314', login: login('arjun', 'vinner123') },
        { id: 'c-3', name: 'Meera', phone: '+91 99860 23315', email: 'meera@gmail.com', login: login('meera', 'vinner123') },
    ],
    templates: [], sessions: [], invoices: [], expenses: [], library: [], logs: [], weights: [], progression: {}, theme: {}, reports: {},
};
let navin = await signIn('navin', env.VINNER_ADMIN_PASSWORD);
let amit = await techSignIn(call, mails, { password: env.VINNER_TECH_PASSWORD });
assert(navin && amit);
assert.equal((await call('POST', '/api/import', { state }, navin)).status, 200);

// Clients
let priya = await signIn('priya', 'vinner123');
let r = await call('POST', '/api/auth/password', { oldPassword: 'wrong-one', newPassword: 'NewPass#1234' }, priya);
assert.equal(r.status, 400); ok('wrong old password rejected');
r = await call('POST', '/api/auth/password', { oldPassword: 'vinner123', newPassword: 'short' }, priya);
assert.equal(r.status, 400); ok('short new password rejected');
r = await call('POST', '/api/auth/password', { oldPassword: 'vinner123', newPassword: 'vinner123' }, priya);
assert.equal(r.status, 400); ok('same password rejected');
const priya2 = await signIn('priya', 'vinner123'); // a second device
r = await call('POST', '/api/auth/password', { oldPassword: 'vinner123', newPassword: 'NewPass#1234' }, priya);
assert.equal(r.status, 200); assert(r.body.token);
const priyaNew = r.body.token;
assert.equal((await call('GET', '/api/auth/me', null, priya)).status, 401);
assert.equal((await call('GET', '/api/auth/me', null, priya2)).status, 401); ok('old tokens (other devices) signed out');
assert.equal((await call('GET', '/api/auth/me', null, priyaNew)).status, 200); ok('current device stays signed in');
assert.equal((await call('POST', '/api/auth/login', { username: 'priya', password: 'vinner123' })).status, 401);
assert.equal((await call('POST', '/api/auth/login', { username: 'priya', password: 'NewPass#1234' })).status, 200); ok('old password fails, new works');
const stored = (await store.get('clients', 'c-1')).data.login;
assert(stored.hash && stored.hash !== 'NewPass#1234' && stored.version === 2 && !stored.mustChange);

const meeraTok = await signIn('meera', 'vinner123');
for (let i = 0; i < 8; i++) assert.equal((await call('POST', '/api/auth/password', { oldPassword: `bad-${i}`, newPassword: 'NewPass#1234' }, meeraTok)).status, 400);
assert.equal((await call('POST', '/api/auth/password', { oldPassword: 'vinner123', newPassword: 'NewPass#1234' }, meeraTok)).status, 429); ok('429 after repeated wrong old passwords');

// Admin and tech overrides
const navin2 = await signIn('navin', env.VINNER_ADMIN_PASSWORD);
r = await call('POST', '/api/auth/password', { oldPassword: env.VINNER_ADMIN_PASSWORD, newPassword: 'Coach#New2026' }, navin);
assert.equal(r.status, 200);
const navinNew = r.body.token;
assert.equal((await call('POST', '/api/auth/login', { username: 'navin', password: env.VINNER_ADMIN_PASSWORD })).status, 401); ok('admin env password stops working after override');
assert.equal((await call('POST', '/api/auth/login', { username: 'navin', password: 'Coach#New2026' })).status, 200);
assert.equal((await call('GET', '/api/auth/me', null, navin2)).status, 401); ok('other admin token dies');
assert.equal((await call('GET', '/api/auth/me', null, navinNew)).status, 200);
const rawAdmin = await store.getMeta('pw_admin');
assert(rawAdmin && !rawAdmin.includes('Coach#New2026') && JSON.parse(rawAdmin).hash); ok('stored pw_admin has no plaintext');
navin = navinNew;

clock += 61e3; // the code email may be sent once a minute
const amit2 = await techSignIn(call, mails, { password: env.VINNER_TECH_PASSWORD });
r = await call('POST', '/api/auth/password', { oldPassword: env.VINNER_TECH_PASSWORD, newPassword: 'Tech#Pass-2026!' }, amit);
assert.equal(r.status, 200);
amit = r.body.token;
assert.equal((await call('POST', '/api/auth/login', { username: 'amit', password: env.VINNER_TECH_PASSWORD })).status, 401);
assert.equal((await call('GET', '/api/auth/me', null, amit2)).status, 401);
assert.equal((await call('GET', '/api/auth/me', null, amit)).status, 200); ok('tech override works and signs out others');
assert(!(await store.getMeta('pw_tech')).includes('Tech#Pass-2026!'));

// Forgotten password by email code
const ask = (u, ip) => call('POST', '/api/auth/reset/request', { username: u }, null, ip);
const a1 = await ask('meera', 'r1');
const a2 = await ask('nobody-here', 'r2');
assert.equal(a1.status, 200); assert.deepEqual(a1.body, a2.body); ok('unknown user answers like a known one');
assert.equal(mails.length, 1); assert.equal(mails[0].to, 'meera@gmail.com');
const code = codeFrom(mails[0]);
assert.equal((await ask('meera', 'r3')).status, 429); ok('resend within 60 s -> 429');
for (let i = 0; i < 5; i++) {
    const wrong = code === '000000' ? '111111' : '000000';
    assert.equal((await call('POST', '/api/auth/reset/confirm', { username: 'meera', code: wrong, newPassword: 'MeeraNew#2026' }, null, `w${i}`)).status, 400);
}
assert.equal((await call('POST', '/api/auth/reset/confirm', { username: 'meera', code, newPassword: 'MeeraNew#2026' }, null, 'w-ok')).status, 400); ok('5 wrong tries lock the code');
clock += 61e3;
assert.equal((await ask('meera', 'r4')).status, 200);
const code2 = codeFrom(mails[1]);
r = await call('POST', '/api/auth/reset/confirm', { username: 'meera', code: code2, newPassword: 'MeeraNew#2026' }, null, 'c1');
assert.equal(r.status, 200);
assert.equal((await call('POST', '/api/auth/login', { username: 'meera', password: 'MeeraNew#2026' })).status, 200); ok('correct code resets the password');
assert.equal((await call('POST', '/api/auth/reset/confirm', { username: 'meera', code: code2, newPassword: 'MeeraAgain#2026' }, null, 'c2')).status, 400); ok('code is single use');
clock += 61e3;
assert.equal((await ask('priya', 'r5')).status, 200);
const code3 = codeFrom(mails[2]);
clock += 11 * 60e3;
assert.equal((await call('POST', '/api/auth/reset/confirm', { username: 'priya', code: code3, newPassword: 'PriyaNew#2026' }, null, 'c3')).status, 400); ok('code expires after 10 minutes');
// 6th request in an hour
for (let i = 0; i < 4; i++) {
    clock += 61e3;
    assert.equal((await ask('priya', `h${i}`)).status, 200);
}
clock += 61e3;
assert.equal((await ask('priya', 'h-last')).status, 429); ok('6th request in an hour -> 429');
// Amit's code goes to VINNER_TECH_EMAIL; Navin's to the trainer email
mails.length = 0;
await ask('amit', 'a-1'); await ask('navin', 'a-2');
assert.deepEqual(mails.map((m) => m.to).sort(), ['amit@example.com', 'navin@vinner.club']); ok('admin and tech codes go to their emails');

// Manual reset and permissions
r = await call('POST', '/api/auth/reset/manual', { target: 'tech' }, navin);
assert.equal(r.status, 403);
r = await call('POST', '/api/auth/reset/manual', { target: 'tech' }, amit);
assert.equal(r.status, 403); ok('nobody resets Amit from the app');
r = await call('POST', '/api/auth/reset/manual', { target: 'admin' }, navin);
assert.equal(r.status, 403); ok('Navin cannot reset admin accounts');
r = await call('POST', '/api/auth/reset/manual', { target: 'client:c-2' }, await signIn('arjun', 'vinner123'));
assert.equal(r.status, 403); ok('client cannot call manual reset');
r = await call('POST', '/api/auth/reset/manual', { target: 'client:c-2' }, navin);
assert.equal(r.status, 200); assert(/^[a-z]+-[a-z]+-\d{4}$/.test(r.body.password)); assert.equal(r.body.mustChange, true);
const gen = r.body.password;
r = await call('POST', '/api/auth/login', { username: 'arjun', password: gen });
assert.equal(r.status, 200); assert.equal(r.body.mustChange, true); ok('Navin resets a client, one-time password and mustChange');
r = await call('POST', '/api/auth/password', { oldPassword: gen, newPassword: 'ArjunOwn#2026' }, r.body.token);
assert.equal(r.status, 200);
assert.equal((await call('POST', '/api/auth/login', { username: 'arjun', password: 'ArjunOwn#2026' })).body.mustChange, undefined); ok('changing the password clears mustChange');
r = await call('POST', '/api/auth/reset/manual', { target: 'admin', newPassword: 'ResetByAmit#1' }, amit);
assert.equal(r.status, 200);
assert.equal((await call('POST', '/api/auth/login', { username: 'navin', password: 'ResetByAmit#1' })).status, 200); ok('Amit resets Navin');
assert.equal((await call('GET', '/api/auth/me', null, navin)).status, 401);

// Hashes never reach a client
const pt = await signIn('priya', 'NewPass#1234');
const st = await call('GET', '/api/state', null, pt);
assert(!JSON.stringify(st.body).match(/"hash":"[0-9a-f]{8,}/)); ok('/api/state to a client has no hashes');
const audit = JSON.stringify(await store.auditList?.({}) ?? '');
for (const s of ['NewPass#1234', 'Coach#New2026', 'Tech#Pass-2026!', gen, 'ResetByAmit#1']) assert(!audit.includes(s) && !JSON.stringify(mails).includes(s));
console.log('Auth smoke test passed');
