// Test of Gmail verification codes, the approval list and the VINNER_REQUIRE_VERIFIED switch, with in-memory
// stores, a fake clock and a captured mailer (no email is sent).
//   npm run test:access
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { accessStatus, initialAccess, isGmail, publicAccess, requireVerified } from '../server/access.js';
import { createApi } from '../server/api.js';
import { hashPassword } from '../server/auth.js';
import { fileStore } from '../server/store.js';
import { techSignIn } from './tech-otp.mjs';

const ok = (name) => console.log(`  ok  ${name}`);
const sha = (s) => createHash('sha256').update(s, 'utf8').digest('hex');
const login = (u, pw = 'vinner123') => ({ username: u, salt: 's', hash: hashPassword('s', pw), version: 1, updatedAt: '' });
const codeFrom = (m) => /letter-spacing:8px[^>]*>(\d{6})</.exec(m.html)[1];

// Pure helpers
for (const [e, want] of [['a@gmail.com', true], ['A@GMAIL.COM', true], ['a@googlemail.com', true], ['a+x@gmail.com', true], ['a@gmail.com.evil.com', false], ['a@notgmail.com', false], ['a@mail.gmail.com', false], ['gmail.com', false], ['', false], [null, false]])
    assert.equal(isGmail(e), want, String(e));
ok('isGmail matrix');
assert.equal(accessStatus({ email: 'x@corp.com' }), 'verified');
assert.equal(accessStatus({ email: 'x@corp.com', access: initialAccess('x@corp.com') }), 'pending');
assert.equal(accessStatus({ email: 'x@corp.com', access: { status: 'approved' } }), 'approved');
assert.equal(accessStatus({ email: 'x@gmail.com', access: initialAccess('x@gmail.com') }), 'pending');
assert.equal(accessStatus({ email: 'x@gmail.com', access: { status: 'rejected' } }), 'rejected');
assert.equal(accessStatus({ email: 'x@gmail.com', access: { status: 'verified', how: 'existing' } }), 'verified');
assert.equal(requireVerified({}), false);
assert.equal(requireVerified({ VINNER_REQUIRE_VERIFIED: '0' }), false);
assert.equal(requireVerified({ VINNER_REQUIRE_VERIFIED: 'true' }), true);
assert.equal(publicAccess({ email: 'x@gmail.com', access: initialAccess('x@gmail.com') }).isGmail, true);
ok('accessStatus, requireVerified, publicAccess');

const baseEnv = { VINNER_ADMIN_PASSWORD: 'AdminPass#2026', VINNER_TECH_PASSWORD: 'TechPass#2026', VINNER_TOKEN_SECRET: 'test-secret-test-secret-test-secret', VINNER_PUBLIC_URL: 'https://app.example', VINNER_TECH_EMAIL: 'amit@example.com' };
const state = {
    version: 17,
    trainer: { id: 't-1', name: 'Navin', email: 'navin@vinner.club' },
    clients: [
        { id: 'c-old', name: 'Priya', phone: '+91 98110 45120', email: 'priya@gmail.com', login: login('priya') },
        { id: 'c-corp', name: 'Arjun', phone: '+91 99860 23314', email: 'arjun@company.com', login: login('arjun') },
    ],
    templates: [], sessions: [], invoices: [], expenses: [], library: [], logs: [], weights: [], progression: {}, theme: {}, reports: {},
};

/** One API over a fresh in-memory store with its own clock and mailbox. */
const rig = async (extraEnv = {}) => {
    const r = { clock: Date.now(), mails: [], failMail: false, n: 0, store: fileStore(null) };
    r.api = createApi({
        store: r.store,
        env: { ...baseEnv, ...extraEnv },
        log: { warn() { }, error: console.error },
        now: () => r.clock,
        sendMail: async (to, subject, html) => {
            if (r.failMail) throw new Error('smtp down');
            r.mails.push({ to, subject, html });
        },
    });
    r.call = (method, path, body, token) => r.api.handle({ method, path, body, headers: token ? { authorization: `Bearer ${token}` } : {}, ip: `ip-${r.n++}` });
    r.signIn = async (u, pw) => (await r.call('POST', '/api/auth/login', { username: u, password: pw })).body.token;
    r.navin = await r.signIn('navin', baseEnv.VINNER_ADMIN_PASSWORD);
    r.amit = await techSignIn(r.call, r.mails, { password: baseEnv.VINNER_TECH_PASSWORD });
    assert.equal((await r.call('POST', '/api/import', { state }, r.navin)).status, 200);
    r.put = (data, token = r.navin) => r.call('POST', '/api/sync', { changes: [{ kind: 'clients', id: data.id, data }] }, token);
    r.rec = async (id) => (await r.store.get('clients', id)).data;
    r.tick = (ms) => void (r.clock += ms);
    return r;
};

// ---- Flag OFF (default) ----
const a = await rig();
let priyaTok = await a.signIn('priya', 'vinner123');
assert(priyaTok);
assert.equal(accessStatus(await a.rec('c-old')), 'verified');
ok('existing client without access is verified and signs in');

assert.equal((await a.put({ id: 'c-g', name: 'Neha', phone: '+91 99000 11111', email: 'neha@gmail.com', login: login('neha') })).status, 200);
assert.equal((await a.rec('c-g')).access.status, 'pending');
assert.equal((await a.rec('c-g')).access.how, 'gmail-code');
assert.equal((await a.put({ id: 'c-n', name: 'Rahul', phone: '+91 99000 22222', email: 'rahul@corp.com' })).status, 200);
assert.equal((await a.rec('c-n')).access.how, 'approval');
assert.equal(accessStatus(await a.rec('c-n')), 'pending');
ok('staff-created Gmail and non-Gmail clients are pending');

// Admin cannot forge access either: a client sent back with a different access keeps the stored one
const forged = { ...(await a.rec('c-n')), access: { status: 'approved', how: 'approval', at: '', by: 'me' } };
await a.put(forged);
assert.equal((await a.rec('c-n')).access.status, 'pending');
ok('access in an incoming client record is ignored');

// A client cannot set access
const nehaTok = await a.signIn('neha', 'vinner123');
assert(nehaTok);
let r = await a.put({ ...(await a.rec('c-g')), access: { status: 'approved', how: 'approval', at: '', by: 'x' }, weightKg: 70 }, nehaTok);
assert.equal(r.status, 200);
assert.equal((await a.rec('c-g')).access.status, 'pending');
ok('client cannot set access through /api/sync');
// Flag off: pending clients sign in and sync
assert.equal((await a.call('GET', '/api/state', null, nehaTok)).status, 200);
assert.equal((await a.call('POST', '/api/auth/login', { username: 'neha', password: 'vinner123' })).status, 200);
ok('flag OFF: pending clients sign in and sync normally');

// Changing the email starts over
await a.put({ ...(await a.rec('c-old')), email: 'priya@corp.com' });
assert.equal(accessStatus(await a.rec('c-old')), 'pending');
await a.put({ ...(await a.rec('c-old')), email: 'priya@gmail.com' });
assert.equal(accessStatus(await a.rec('c-old')), 'pending');
r = await a.put({ ...(await a.rec('c-old')), email: 'priya2@gmail.com' }, priyaTok);
assert.equal(r.status, 200);
assert.equal((await a.rec('c-old')).access.how, 'gmail-code');
ok('changing the email (staff or client) makes access pending again');
// Unchanged email keeps access
const before = (await a.rec('c-old')).access;
await a.put({ ...(await a.rec('c-old')), name: 'Priya S' });
assert.deepEqual((await a.rec('c-old')).access, before);
ok('unchanged email keeps access');
await a.put({ ...(await a.rec('c-old')), email: 'priya@gmail.com' });

// ---- OTP ----
assert.equal((await a.call('POST', '/api/verify/code/send', {})).status, 401);
const corpTok = await a.signIn('rahul', 'x'); // no login yet
assert.equal(corpTok, undefined);
await a.put({ ...(await a.rec('c-n')), login: login('rahul') });
const rahulTok = await a.signIn('rahul', 'vinner123');
r = await a.call('POST', '/api/verify/code/send', {}, rahulTok);
assert.equal(r.status, 400);
assert(/Gmail/.test(r.body.error));
assert.equal(a.mails.length, 0);
ok('non-Gmail cannot get a code');

r = await a.call('POST', '/api/verify/code/send', {}, nehaTok);
assert.equal(r.status, 200);
assert.equal(a.mails.length, 1);
assert.equal(a.mails[0].to, 'neha@gmail.com');
assert(/10 minutes/.test(a.mails[0].html));
const c1 = codeFrom(a.mails[0]);
assert(/^\d{6}$/.test(c1));
const raw = await a.store.getMeta(`otp_${sha('neha@gmail.com')}`);
assert(raw && !raw.includes(c1) && JSON.parse(raw).hash);
ok('code is 6 digits and stored hashed under the address');

r = await a.call('POST', '/api/verify/code/send', {}, nehaTok);
assert.equal(r.status, 429);
ok('resend inside 60 s -> 429');
a.tick(61e3);
assert.equal((await a.call('POST', '/api/verify/code/send', {}, nehaTok)).status, 200);
const c2 = codeFrom(a.mails[1]);
// the older code no longer works (replaced), 5 wrong tries lock the new one
const wrong = c2 === '000000' ? '111111' : '000000';
for (let i = 0; i < 4; i++) {
    r = await a.call('POST', '/api/verify/code/check', { code: wrong }, nehaTok);
    assert.equal(r.status, 400);
}
r = await a.call('POST', '/api/verify/code/check', { code: wrong }, nehaTok);
assert.equal(r.status, 429);
r = await a.call('POST', '/api/verify/code/check', { code: c2 }, nehaTok);
assert.equal(r.status, 429);
assert.equal(accessStatus(await a.rec('c-g')), 'pending');
ok('5 wrong tries lock even the right code');

a.tick(61e3);
assert.equal((await a.call('POST', '/api/verify/code/send', {}, nehaTok)).status, 200);
const c3 = codeFrom(a.mails[2]);
r = await a.call('POST', '/api/verify/code/check', { code: c3 }, nehaTok);
assert.equal(r.status, 200);
assert.equal(accessStatus(await a.rec('c-g')), 'verified');
assert.equal((await a.rec('c-g')).emailVerified.how, 'code');
await a.call('POST', '/api/verify/coach', { clientId: 'c-g', off: true }, a.navin); // un-verify, then try the used code again
r = await a.call('POST', '/api/verify/code/check', { code: c3 }, nehaTok);
assert.equal(r.status, 400);
assert.equal(accessStatus(await a.rec('c-g')), 'pending');
a.tick(61e3);
assert.equal((await a.call('POST', '/api/verify/code/send', {}, nehaTok)).status, 200);
assert.equal((await a.call('POST', '/api/verify/code/check', { code: codeFrom(a.mails[a.mails.length - 1]) }, nehaTok)).status, 200);
ok('correct code verifies; it cannot be used twice');
const audit = await a.store.auditList({ limit: 200 });
for (const act of ['otp_sent', 'otp_failed', 'otp_locked', 'email_verified']) assert(audit.some((x) => x.action === act), act);
assert(!JSON.stringify(audit).includes(c3));
ok('audit rows for otp_sent, otp_failed, otp_locked, email_verified (no codes)');

// Expiry after 10 minutes, and 5 per hour
await a.put({ id: 'c-h', name: 'Hina', phone: '+91 99000 33333', email: 'hina@gmail.com', login: login('hina') });
const hinaTok = await a.signIn('hina', 'vinner123');
assert.equal((await a.call('POST', '/api/verify/code/send', {}, hinaTok)).status, 200);
const ch = codeFrom(a.mails[a.mails.length - 1]);
a.tick(10 * 60e3 + 1000);
r = await a.call('POST', '/api/verify/code/check', { code: ch }, hinaTok);
assert.equal(r.status, 400);
ok('code expires after 10 minutes');
let sends = 1;
a.clock = Date.now() + 3 * 3600e3; // clean hour
const base = a.clock;
let last = 0;
for (let i = 0; i < 5; i++) {
    a.clock = base + i * 61e3;
    last = (await a.call('POST', '/api/verify/code/send', {}, hinaTok)).status;
    assert.equal(last, 200, `send ${i + 1}`);
}
a.clock = base + 5 * 61e3;
assert.equal((await a.call('POST', '/api/verify/code/send', {}, hinaTok)).status, 429);
void sends;
ok('6th code within an hour -> 429');

// ---- Approvals ----
assert.equal((await a.call('GET', '/api/approvals', null, hinaTok)).status, 403);
assert.equal((await a.call('POST', '/api/approvals/approve', { clientId: 'c-n' }, hinaTok)).status, 403);
assert.equal((await a.call('POST', '/api/approvals/reject', { clientId: 'c-n' }, hinaTok)).status, 403);
assert.equal((await a.call('GET', '/api/approvals')).status, 401);
ok('client token gets 403 on the approval list');
r = await a.call('GET', '/api/approvals', null, a.amit);
assert.equal(r.status, 200);
assert(r.body.items.some((x) => x.id === 'c-n' && x.status === 'pending'));
assert.equal(r.body.items[0].status, 'pending');
assert(r.body.pending >= 1);
ok('Amit and Navin see the list, pending first');

// Approve a non-Gmail client without a login: login created with mustChange, email has the username
await a.put({ id: 'c-x', name: 'Karan Mehta', phone: '+91 99000 44444', email: 'karan@corp.com' });
const mailsBefore = a.mails.length;
r = await a.call('POST', '/api/approvals/approve', { clientId: 'c-x' }, a.navin);
assert.equal(r.status, 200);
assert(r.body.approved && r.body.emailSent && r.body.tempPassword && r.body.username === 'karan');
assert(!JSON.stringify(r.body).includes('"hash"'));
const x = await a.rec('c-x');
assert.equal(accessStatus(x), 'approved');
assert(x.login.hash && x.login.mustChange && x.login.hash !== r.body.tempPassword);
assert.equal(a.mails.length, mailsBefore + 1);
const cm = a.mails[a.mails.length - 1];
assert.equal(cm.to, 'karan@corp.com');
assert(cm.html.includes('karan') && cm.html.includes(r.body.tempPassword));
assert.equal((await a.call('POST', '/api/auth/login', { username: 'karan', password: r.body.tempPassword })).status, 200);
ok('approve creates a login (mustChange), emails the username, never returns the hash');

// Approve with a failing mailer still approves
await a.put({ id: 'c-f', name: 'Farah', phone: '+91 99000 55555', email: 'farah@corp.com' });
a.failMail = true;
r = await a.call('POST', '/api/approvals/approve', { clientId: 'c-f' }, a.navin);
a.failMail = false;
assert.equal(r.status, 200);
assert(r.body.approved && r.body.emailSent === false && r.body.error && r.body.tempPassword);
assert.equal(accessStatus(await a.rec('c-f')), 'approved');
ok('approve with a failing mailer still approves (emailSent:false, tempPassword returned once)');

// Existing login: password left alone
const pwBefore = (await a.rec('c-corp')).login.hash;
await a.put({ ...(await a.rec('c-corp')), email: 'arjun@other.com' }); // pending again
r = await a.call('POST', '/api/approvals/approve', { clientId: 'c-corp' }, a.navin);
assert(r.body.approved && !r.body.tempPassword && r.body.existingLogin);
assert.equal((await a.rec('c-corp')).login.hash, pwBefore);
ok('approve leaves an existing password alone');
r = await a.call('POST', '/api/approvals/approve', { clientId: 'c-g' }, a.navin);
assert.equal(r.status, 400);
r = await a.call('POST', '/api/verify/coach', { clientId: 'c-n' }, a.navin);
assert.equal(r.status, 400);
await a.put({ id: 'c-g2', name: 'Gita', phone: '+91 99000 66666', email: 'gita@gmail.com' });
assert.equal((await a.call('POST', '/api/verify/coach', { clientId: 'c-g2' }, a.navin)).status, 200);
assert.equal(accessStatus(await a.rec('c-g2')), 'verified');
assert.equal((await a.call('POST', '/api/verify/coach', { clientId: 'c-g2', off: true }, a.navin)).status, 200);
assert.equal(accessStatus(await a.rec('c-g2')), 'pending');
ok('Approve is non-Gmail only; Mark verified is Gmail only; off still works');

// Reject blocks sign-in (flag OFF) and kills a live token; reopen undoes it
await a.put({ id: 'c-r', name: 'Ravi', phone: '+91 99000 77777', email: 'ravi@corp.com', login: login('ravi') });
const raviTok = await a.signIn('ravi', 'vinner123');
assert.equal((await a.call('GET', '/api/auth/me', null, raviTok)).status, 200);
assert.equal((await a.call('POST', '/api/approvals/reject', { clientId: 'c-r', reason: 'Not a client' }, a.navin)).status, 200);
assert.equal((await a.call('GET', '/api/auth/me', null, raviTok)).status, 401);
r = await a.call('POST', '/api/auth/login', { username: 'ravi', password: 'vinner123' });
assert.equal(r.status, 403);
assert.equal(r.body.code, 'rejected');
assert.equal(accessStatus(await a.rec('c-r')), 'rejected');
ok('reject blocks sign-in and ends the existing session (flag OFF)');
assert.equal((await a.call('POST', '/api/approvals/reopen', { clientId: 'c-r' }, a.amit)).status, 200);
assert.equal(accessStatus(await a.rec('c-r')), 'pending');
assert.equal((await a.call('POST', '/api/auth/login', { username: 'ravi', password: 'vinner123' })).status, 200);
ok('reopen puts a rejected client back to pending');
const audit2 = await a.store.auditList({ limit: 400 });
for (const act of ['client_approved', 'client_rejected', 'client_access', 'email_sent', 'email_failed']) assert(audit2.some((y) => y.action === act), act);
ok('audit rows for client_approved, client_rejected, client_access, email_sent, email_failed');

// Metrics hook
const m = await a.call('GET', '/api/metrics', null, a.amit);
assert.equal(m.status, 200);
assert(m.body.clients.byAccessStatus && typeof m.body.clients.byAccessStatus.pending === 'number');
assert(m.body.verification.otpSent >= 1);
ok('metrics: clients.byAccessStatus and verification counts');

// ---- Flag ON ----
const b = await rig({ VINNER_REQUIRE_VERIFIED: '1' });
await b.put({ id: 'c-g', name: 'Neha', phone: '+91 99000 11111', email: 'neha@gmail.com', login: login('neha') });
await b.put({ id: 'c-n', name: 'Rahul', phone: '+91 99000 22222', email: 'rahul@corp.com', login: login('rahul') });
r = await b.call('POST', '/api/auth/login', { username: 'rahul', password: 'vinner123' });
assert.equal(r.status, 403);
assert.equal(r.body.code, 'pending_approval');
ok('flag ON: non-Gmail pending client cannot sign in');
assert.equal((await b.call('POST', '/api/auth/login', { username: 'priya', password: 'vinner123' })).status, 200);
ok('flag ON: existing (grandfathered) client still signs in');
r = await b.call('POST', '/api/auth/login', { username: 'neha', password: 'vinner123' });
assert.equal(r.status, 200);
assert.equal(r.body.access.status, 'pending');
const nt = r.body.token;
for (const p of ['/api/state', '/api/changes']) {
    const g = await b.call('GET', p, null, nt);
    assert.equal(g.status, 403, p);
    assert.equal(g.body.code, 'verification_required');
}
assert.equal((await b.call('POST', '/api/sync', { changes: [] }, nt)).status, 403);
r = await b.call('GET', '/api/auth/me', null, nt);
assert.equal(r.status, 200);
assert.equal(r.body.verifyRequired, true);
assert.equal((await b.call('GET', '/api/verify/status', null, nt)).status, 200);
assert.equal((await b.call('POST', '/api/verify/code/send', {}, nt)).status, 200);
const cb = codeFrom(b.mails[0]);
assert.equal((await b.call('POST', '/api/verify/code/check', { code: cb }, nt)).status, 200);
assert.equal((await b.call('GET', '/api/state', null, nt)).status, 200);
assert.equal((await b.call('POST', '/api/sync', { changes: [] }, nt)).status, 200);
ok('flag ON: unverified Gmail client is restricted to /api/verify/* until verified, then full access');
// Approved non-Gmail client signs in when the flag is on
r = await b.call('POST', '/api/approvals/approve', { clientId: 'c-n' }, b.navin);
assert.equal(r.status, 200);
assert.equal((await b.call('POST', '/api/auth/login', { username: 'rahul', password: 'vinner123' })).status, 200);
ok('flag ON: approved non-Gmail client signs in');
assert.equal((await b.call('GET', '/api/state', null, b.navin)).status, 200);
ok('staff are never restricted');

console.log('Access checks passed');
