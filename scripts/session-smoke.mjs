// Test of the persistent sign-in: the session cookie, sliding renewal, sign-out, tampered/expired cookies,
// cookie-only CSRF protection and a password reset ending other sessions. In-memory store, captured mailer.
//   npm run test:session
import assert from 'node:assert/strict';
import { createApi } from '../server/api.js';
import { COOKIE_NAME, clientVer, hashPassword, newSession, signToken } from '../server/auth.js';
import { fileStore } from '../server/store.js';
const SECRET = 'test-secret-test-secret-test-secret';
const env = { HYBRIX_ADMIN_PASSWORD: 'AdminPass#2026', HYBRIX_TECH_PASSWORD: 'TechPass#2026', HYBRIX_TOKEN_SECRET: SECRET, HYBRIX_PUBLIC_URL: 'https://app.vinner.test' };
const mails = [];
const store = fileStore(null);
const api = createApi({ store, env, log: { warn() {}, error: console.error, info() {} }, sendMail: async (to, subject, html, text) => void mails.push({ to, subject, html, text }) });
let n = 0;
const DAY = 864e5;
const CSRF = { 'x-hybrix-csrf': '1' };
const call = (method, path, body, headers = {}) => api.handle({ method, path, body, headers, ip: `ip-${n++}` });
const ok = (name) => console.log(`  ok  ${name}`);
const login = (u, pw) => ({ username: u, salt: 's', hash: hashPassword('s', pw), version: 1, updatedAt: '' });
const bearer = (t) => ({ authorization: `Bearer ${t}` });
/** The session cookie in a response, as a request header and as the raw Set-Cookie line. */
const sessionCookie = (res) => {
    const line = (res.cookies ?? []).find((c) => c.startsWith(`${COOKIE_NAME}=`));
    return line ? { line, header: { cookie: line.split(';')[0] } } : null;
};
const at = async (ms, fn) => {
    const real = Date.now;
    Date.now = () => real() + ms;
    try {
        return await fn();
    } finally {
        Date.now = real;
    }
};

const admin = await call('POST', '/api/auth/login', { username: 'navin', password: env.HYBRIX_ADMIN_PASSWORD });
assert.equal(admin.status, 200);
assert.equal((await call('POST', '/api/import', { state: { version: 17, trainer: { id: 't-1', name: 'Navin', email: 'navin@vinner.club' }, clients: [{ id: 'c-1', name: 'Priya', phone: '+91 98110 45120', email: 'priya@gmail.com', login: login('priya', 'hybrix123') }], templates: [], sessions: [], invoices: [], expenses: [], library: [], logs: [], weights: [], progression: {}, theme: {}, reports: {} } }, bearer(admin.body.token))).status, 200);

// Login sets the cookie
let r = await call('POST', '/api/auth/login', { username: 'priya', password: 'hybrix123' });
assert.equal(r.status, 200);
let c = sessionCookie(r);
assert(c, 'session cookie set');
for (const part of ['HttpOnly', 'SameSite=Lax', 'Path=/', `Max-Age=${30 * 86400}`]) assert(c.line.includes(part), part);
assert(!c.line.includes('Secure'), 'no Secure over plain http');
assert(r.cookies.some((x) => x.startsWith('hybrix_in=1') && !x.includes('HttpOnly')), 'readable marker cookie');
ok('login sets an HttpOnly, SameSite=Lax, 30-day cookie');
r = await call('POST', '/api/auth/login', { username: 'priya', password: 'hybrix123' }, { 'x-forwarded-proto': 'https' });
assert(sessionCookie(r).line.includes('; Secure'));
ok('cookie is Secure over https');
// Only a hash of the session id is stored, never the token
const sid = JSON.parse(Buffer.from(r.body.token.split('.')[0], 'base64url').toString()).sid;
assert(sid && !(await store.getMeta(`sess_${sid}`)));
ok('stored session key is a hash, not the id');

// A request with only the cookie is signed in
const priya = sessionCookie(await call('POST', '/api/auth/login', { username: 'priya', password: 'hybrix123' }));
r = await call('GET', '/api/auth/me', undefined, priya.header);
assert.equal(r.status, 200);
assert.equal(r.body.session.kind, 'client');
assert.equal((await call('GET', '/api/state', undefined, priya.header)).status, 200);
ok('cookie alone authenticates');

// CSRF: a state-changing request by cookie alone needs the app header and a matching origin
const post = (headers) => call('POST', '/api/auth/password', { oldPassword: 'nope', newPassword: 'NewPass#1234' }, { ...priya.header, ...headers });
assert.equal((await post({})).status, 403);
assert.equal((await post({ ...CSRF, origin: 'https://evil.example', host: 'app.vinner.test' })).status, 403);
assert.equal((await post({ ...CSRF, origin: 'https://app.vinner.test', host: 'app.vinner.test' })).status, 400); // got past CSRF, wrong old password
assert.equal((await post(CSRF)).status, 400);
ok('cookie-only POST needs the app header and a same-site origin');

// Sliding renewal: a day later, any request hands back a fresh cookie; a fresh session is left alone
assert(!sessionCookie(await call('GET', '/api/state', undefined, priya.header)), 'no renewal for a new session');
const before = JSON.parse(Buffer.from(priya.header.cookie.split('=')[1].split('.')[0], 'base64url').toString());
const renewed = await at(2 * DAY, async () => {
    const res = await call('GET', '/api/state', undefined, priya.header);
    assert.equal(res.status, 200);
    return sessionCookie(res);
});
assert(renewed, 'renewed cookie');
const after = JSON.parse(Buffer.from(renewed.header.cookie.split('=')[1].split('.')[0], 'base64url').toString());
assert(after.exp > before.exp + DAY && after.sid === before.sid);
assert.equal((await call('GET', '/api/auth/me', undefined, renewed.header)).status, 200);
ok('activity renews the session (same session id, later expiry)');

// Expired and tampered cookies are rejected, and the bad cookie is cleared
const expired = signToken(SECRET, { ...before, exp: Date.now() - 1000 });
r = await call('GET', '/api/auth/me', undefined, { cookie: `${COOKIE_NAME}=${expired}` });
assert.equal(r.status, 401);
assert(r.cookies?.some((x) => x.startsWith(`${COOKIE_NAME}=;`) && x.includes('Max-Age=0')));
const tok = priya.header.cookie.split('=')[1];
const flip = (s, i) => s.slice(0, i) + (s[i] === 'A' ? 'B' : 'A') + s.slice(i + 1);
assert.equal((await call('GET', '/api/auth/me', undefined, { cookie: `${COOKIE_NAME}=${flip(tok, tok.length - 3)}` })).status, 401);
const [body, sig] = tok.split('.');
const forged = Buffer.from(JSON.stringify({ ...before, k: 'admin', c: undefined })).toString('base64url');
assert.equal((await call('GET', '/api/auth/me', undefined, { cookie: `${COOKIE_NAME}=${forged}.${sig}` })).status, 401);
assert.equal((await call('GET', '/api/auth/me', undefined, { cookie: `${COOKIE_NAME}=${body}` })).status, 401);
ok('expired and tampered cookies are rejected');

// Without "keep me signed in": a browser-session cookie and a one-day token
r = await call('POST', '/api/auth/login', { username: 'priya', password: 'hybrix123', remember: false });
assert(!sessionCookie(r).line.includes('Max-Age') && !sessionCookie(r).line.includes('Expires'));
assert(r.body.session.expiresAt < Date.now() + 1.1 * DAY && r.body.remember === false);
assert.equal((await call('GET', '/api/auth/me', undefined, sessionCookie(r).header)).body.remember, false);
ok('remember:false gives a session cookie and a one-day token');

// Sign out revokes the session (the cookie and any copy of the token) and clears the cookie
const dev = await call('POST', '/api/auth/login', { username: 'priya', password: 'hybrix123' });
const devCookie = sessionCookie(dev);
assert.equal((await call('POST', '/api/auth/logout', {}, devCookie.header)).status, 403); // cookie-only needs the app header
assert.equal((await call('GET', '/api/auth/me', undefined, devCookie.header)).status, 200);
r = await call('POST', '/api/auth/logout', {}, { ...devCookie.header, ...CSRF });
assert.equal(r.status, 200);
assert(r.cookies.some((x) => x.startsWith(`${COOKIE_NAME}=;`) && x.includes('Max-Age=0')) && r.cookies.some((x) => x.startsWith('hybrix_in=;')));
assert.equal((await call('GET', '/api/auth/me', undefined, devCookie.header)).status, 401);
assert.equal((await call('GET', '/api/auth/me', undefined, bearer(dev.body.token))).status, 401);
assert.equal((await call('GET', '/api/auth/me', undefined, priya.header)).status, 200, 'other devices stay signed in');
ok('logout revokes the session, clears the cookie, leaves other devices alone');

// A token from before sessions had an id still works, and is upgraded with a cookie on use
const login1 = (await store.get('clients', 'c-1')).data.login;
const legacy = signToken(SECRET, { ...newSession('client', clientVer(login1), 'c-1'), iat: Date.now() - 2 * DAY });
r = await call('GET', '/api/state', undefined, bearer(legacy));
assert.equal(r.status, 200);
const up = sessionCookie(r);
assert(up);
assert.equal((await call('GET', '/api/auth/me', undefined, up.header)).status, 200);
ok('older tokens keep working and gain a cookie');

// A password reset (by emailed code) ends every other session
const a = sessionCookie(await call('POST', '/api/auth/login', { username: 'priya', password: 'hybrix123' }));
const b = sessionCookie(await call('POST', '/api/auth/login', { username: 'priya', password: 'hybrix123' }));
assert.equal((await call('GET', '/api/auth/me', undefined, a.header)).status, 200);
assert.equal((await call('POST', '/api/auth/reset/request', { username: 'priya' })).status, 200);
const code = /letter-spacing:8px[^>]*>(\d{6})</.exec(mails.at(-1).html)[1];
assert.equal((await call('POST', '/api/auth/reset/confirm', { username: 'priya', code, newPassword: 'Fresh#Pass2026' })).status, 200);
assert.equal((await call('GET', '/api/auth/me', undefined, a.header)).status, 401);
assert.equal((await call('GET', '/api/auth/me', undefined, b.header)).status, 401);
assert.equal((await call('GET', '/api/auth/me', undefined, priya.header)).status, 401);
r = await call('POST', '/api/auth/login', { username: 'priya', password: 'Fresh#Pass2026' });
assert.equal(r.status, 200);
assert.equal((await call('GET', '/api/auth/me', undefined, sessionCookie(r).header)).status, 200);
ok('password reset signs out every cookie session; the new password signs in');

// Changing the password keeps only the device that changed it
const d1 = sessionCookie(await call('POST', '/api/auth/login', { username: 'priya', password: 'Fresh#Pass2026' }));
const d2 = sessionCookie(await call('POST', '/api/auth/login', { username: 'priya', password: 'Fresh#Pass2026' }));
r = await call('POST', '/api/auth/password', { oldPassword: 'Fresh#Pass2026', newPassword: 'Newer#Pass2026' }, { ...d1.header, ...CSRF });
assert.equal(r.status, 200);
assert(sessionCookie(r));
assert.equal((await call('GET', '/api/auth/me', undefined, sessionCookie(r).header)).status, 200);
assert.equal((await call('GET', '/api/auth/me', undefined, d1.header)).status, 401);
assert.equal((await call('GET', '/api/auth/me', undefined, d2.header)).status, 401);
ok('password change keeps this device (new cookie) and ends the others');

// Login rate limiting still works
let last;
for (let i = 0; i < 9; i++) last = await api.handle({ method: 'POST', path: '/api/auth/login', body: { username: 'priya', password: 'wrong' }, headers: {}, ip: 'brute' });
assert.equal(last.status, 429);
ok('login rate limit still applies');
console.log('session smoke: all passed');
