// Test of "Email the app": Amit emails the latest Android APK as a download link (never an attachment), and the
// build workflow's notify step triggers one email to the office when a build succeeds. Who may use it, the shared
// secret, idempotence, rate limit, the audit trail, and the messages shown while the GitHub token or the webhook
// secret is missing. In-memory store, stubbed GitHub API, mock mail transport (no real email is ever sent).
// Also writes the email sample for preview.
//   npm run test:apk-email
import assert from 'node:assert/strict';
import { mkdirSync, writeFileSync } from 'node:fs';
import { createApi } from '../server/api.js';
import { apkEmail } from '../server/authmail.js';
import { fileStore } from '../server/store.js';
import { techSignIn } from './tech-otp.mjs';
const BASE = 'https://vinner.club';
const OFFICE = 'thevinnerclub@gmail.com';
const SECRET = 'build-notify-secret-0123456789abcdef';
const baseEnv = { VINNER_ADMIN_PASSWORD: 'AdminPass#2026', VINNER_TECH_PASSWORD: 'TechPass#2026', VINNER_TOKEN_SECRET: 'test-secret-test-secret-test-secret', VINNER_TECH_EMAIL: 'amit@example.com', VINNER_PUBLIC_URL: BASE, OFFICIAL_EMAIL: OFFICE, SMTP_USER: OFFICE };
const gh = { VINNER_GITHUB_REPO: 'owner/repo', VINNER_GITHUB_TOKEN: 'ghp_test_token' };
const ok = (name) => console.log(`  ok  ${name}`);
const bearer = (t) => ({ authorization: `Bearer ${t}` });
const APK = Buffer.concat([Buffer.from('PK-fake-apk-'), Buffer.alloc(6 * 1024 * 1024, 7)]); // bigger than Vercel's 4.5 MB single-response limit
/** A zip with one stored entry (enough for the server's unzip). */
const zipOf = (name, data) => {
    const n = Buffer.from(name);
    const lh = Buffer.alloc(30);
    lh.writeUInt32LE(0x04034b50, 0);
    lh.writeUInt32LE(data.length, 18);
    lh.writeUInt32LE(data.length, 22);
    lh.writeUInt16LE(n.length, 26);
    const ch = Buffer.alloc(46);
    ch.writeUInt32LE(0x02014b50, 0);
    ch.writeUInt32LE(data.length, 20);
    ch.writeUInt32LE(data.length, 24);
    ch.writeUInt16LE(n.length, 28);
    const cdOff = 30 + n.length + data.length;
    const eo = Buffer.alloc(22);
    eo.writeUInt32LE(0x06054b50, 0);
    eo.writeUInt16LE(1, 8);
    eo.writeUInt16LE(1, 10);
    eo.writeUInt32LE(46 + n.length, 12);
    eo.writeUInt32LE(cdOff, 16);
    return Buffer.concat([lh, n, data, ch, n, eo]);
};
const ZIP = zipOf('vinner.apk', APK);
// Stubbed GitHub API
const res = (status, body) => ({ ok: status < 400, status, statusText: '', text: async () => JSON.stringify(body), arrayBuffer: async () => (Buffer.isBuffer(body) ? body.buffer.slice(body.byteOffset, body.byteOffset + body.length) : new ArrayBuffer(0)) });
const gitCalls = [];
const ghFetch = async (url) => {
    const u = String(url);
    gitCalls.push(u);
    let m;
    if ((m = /\/actions\/runs\/(\d+)\/artifacts/.exec(u))) return res(200, { artifacts: [{ id: Number(m[1]) - 100, name: 'vinner-android-apk-debug', size_in_bytes: APK.length + 200, expired: false, expires_at: '2026-06-01T00:00:00Z' }] });
    if ((m = /\/actions\/runs\/(\d+)\/jobs/.exec(u))) return res(200, { jobs: [] });
    if ((m = /\/actions\/runs\/(\d+)$/.exec(u))) {
        const id = Number(m[1]);
        if (id === 999) return res(200, { id, path: '.github/workflows/other.yml@refs/heads/main', display_title: 'Other bw1', html_url: 'https://github.com/owner/repo/actions/runs/999', head_sha: 'ffffffffffffffffffffffffffffffffffffffff' });
        return res(200, { id, status: 'in_progress', conclusion: null, path: '.github/workflows/vinner-apps.yml@refs/heads/main', display_title: `Vinner apps bw${id - 120}`, html_url: `https://github.com/owner/repo/actions/runs/${id}`, head_sha: '3f2a9c1d8b7e6f5a4c3b2a1908f7e6d5c4b3a291' });
    }
    if (/\/actions\/artifacts\/\d+\/zip/.test(u)) return { ok: true, status: 200, arrayBuffer: async () => ZIP.buffer.slice(ZIP.byteOffset, ZIP.byteOffset + ZIP.length), text: async () => '' };
    return res(200, { full_name: 'owner/repo', html_url: 'https://github.com/owner/repo', private: true });
};
const mails = [];
const clock = { t: Date.parse('2026-03-01T10:00:00Z') };
let failMail = null;
const sendMail = async (to, subject, html, text, attachments) => {
    if (failMail) throw failMail;
    mails.push({ to, subject, html, text, attachments });
};
const quiet = { warn() { }, error: console.error, info() { } };
let n = 0;
const build = (id, runBase, over = {}) => ({ id, at: '2026-03-01T09:00:00Z', by: 'tech', provider: 'github', platforms: ['android-apk'], name: 'Vinner', appId: 'club.vinner.app', url: BASE, version: '1.0.0', build: 7, notes: '', status: 'success', jobs: [], artifacts: [{ key: String(runBase - 100 + 0), name: 'vinner-android-apk-debug', size: APK.length + 200, kind: 'apk', signing: 'debug' }], commit: '3f2a9c1d8b7e6f5a4c3b2a1908f7e6d5c4b3a291', finishedAt: '2026-03-01T09:12:00Z', ...over });
const origFetch = globalThis.fetch;
globalThis.fetch = ghFetch;
const make = async (env, builds = []) => {
    const store = fileStore(null);
    await store.setMeta('app_builds', JSON.stringify(builds));
    const api = createApi({ store, env: { ...baseEnv, ...env }, log: quiet, now: () => clock.t, sendMail });
    const call = (method, path, body, token, headers = {}) => api.handle({ method, path, body, query: {}, headers: { ...(token ? bearer(token) : {}), ...headers }, ip: `ip-${n++}` });
    return { api, store, call };
};
const auditOf = async (store) => (await store.auditList({ limit: 500 })).filter((x) => x.action === 'email_sent' || x.action === 'email_failed');
try {
    const main = await make({ ...gh, VINNER_BUILD_NOTIFY_SECRET: SECRET }, [
        build('b1', 121 + 0, { artifacts: [{ key: '21', name: 'vinner-android-apk-debug', size: APK.length + 200, kind: 'apk', signing: 'debug' }] }),
        build('bw1', 121, { status: 'running', artifacts: [], commit: undefined, finishedAt: undefined, build: 8 }),
        build('bw2', 122, { status: 'running', artifacts: [], commit: undefined, finishedAt: undefined, build: 9 }),
    ]);
    const { call, store } = main;
    const amit = await techSignIn(call, mails, { password: baseEnv.VINNER_TECH_PASSWORD });
    const navin = (await call('POST', '/api/auth/login', { username: 'navin', password: baseEnv.VINNER_ADMIN_PASSWORD })).body.token;
    assert(navin);
    await call('POST', '/api/import', { state: { version: 1, trainer: { id: 't-1', name: 'Navin' }, clients: [{ id: 'c-4', name: 'Meera', email: 'meera@example.com', trainerId: 't-1' }], templates: [], sessions: [], invoices: [], expenses: [], library: [], logs: [], weights: [], progression: {}, theme: {}, reports: {} } }, amit);
    const inv = await call('POST', '/api/invites/create', { clientId: 'c-4' }, navin);
    const li = await call('POST', '/api/auth/login', { username: inv.body.username, password: inv.body.password });
    const chg = await call('POST', '/api/auth/password', { oldPassword: inv.body.password, newPassword: 'Mine#Secure2026z' }, li.body.token);
    const client = chg.body.token;
    assert(client);
    // ---- Who may use it
    assert.equal((await call('POST', '/api/apps/email', {})).status, 401);
    assert.equal((await call('POST', '/api/apps/email', {}, navin)).status, 403);
    assert.equal((await call('POST', '/api/apps/email', {}, client)).status, 403);
    assert.equal((await call('POST', '/api/apps/email', { to: 'x@example.com' }, navin)).status, 403);
    assert.equal(mails.length, 0);
    ok('manual: signed out 401, Navin 403, clients 403, nothing sent');
    // ---- Amit: default to the office, no attachment, link works
    const r1 = await call('POST', '/api/apps/email', {}, amit);
    assert.equal(r1.status, 200, JSON.stringify(r1.body));
    assert.equal(r1.body.to, OFFICE);
    assert.equal(mails.length, 1);
    const m = mails[0];
    assert.equal(m.to, OFFICE);
    assert.equal(m.attachments, undefined, 'no attachment');
    assert(m.subject.includes('1.0.0') && m.subject.includes('build 7'));
    const link = /https:\/\/vinner\.club\/api\/apps\/file\?t=[^\s"<]+/.exec(m.text)?.[0];
    assert(link, 'plain text has the download link');
    assert(m.html.includes(link.replace(/&/g, '&amp;')) || m.html.includes(link), 'html has the download link');
    for (const s of ['1.0.0', '3f2a9c1', 'Debug', '6.0 MB', 'IST']) assert(m.html.includes(s) && m.text.includes(s), `email mentions ${s}`);
    assert(m.html.includes(`${BASE}/email/vinner-banner.png`));
    const dl2 = await main.api.handle({ method: 'GET', path: '/api/apps/file', query: { t: decodeURIComponent(link.split('t=')[1]) }, headers: {}, ip: 'dl' });
    assert.equal(dl2.status, 200);
    assert(Buffer.from(dl2.file.data).equals(APK), 'the link serves the APK');
    ok('Amit: default recipient is the office, link and facts in html and text, banner, no attachment, link downloads the APK');
    // ---- custom address, validation, rate limit
    const r2 = await call('POST', '/api/apps/email', { to: 'tester@example.org' }, amit);
    assert.equal(r2.status, 200);
    assert.equal(mails[1].to, 'tester@example.org');
    for (const bad of ['nope', 'a@b', 'a@b.com, c@d.com', 'a b@c.com', 'x@y.com\r\nBcc: z@z.com']) assert.equal((await call('POST', '/api/apps/email', { to: bad }, amit)).status, 400, bad);
    assert.equal(mails.length, 2);
    for (let i = 0; i < 5; i++) assert.equal((await call('POST', '/api/apps/email', { to: 'rl@example.com' }, amit)).status, 200);
    assert.equal((await call('POST', '/api/apps/email', { to: 'rl@example.com' }, amit)).status, 429);
    assert.equal(mails.length, 7);
    ok('manual: another address works, bad addresses 400, rate limit 429');
    // ---- audit
    const rows = await auditOf(store);
    const sent = rows.filter((x) => x.action === 'email_sent');
    assert.equal(sent.length, 7);
    assert.equal(sent[0].actor, 'tech');
    const flat = JSON.stringify(sent[0]);
    assert(flat.includes('phone app') && flat.includes('example.com') && flat.includes('"build":7'));
    assert(!flat.includes('t=') && !flat.includes('rl@example.com'), 'no link token and no full address in the audit row');
    ok('audit: email_sent per mail, actor tech, no link and no full address');
    // ---- Amit's page data
    const g = await call('GET', '/api/apps', undefined, amit);
    assert.equal(g.status, 200);
    assert.deepEqual(g.body.mail, { ready: true, office: OFFICE, auto: true });
    assert.equal((await call('GET', '/api/apps', undefined, navin)).status, 403);
    // ---- Webhook
    const hook = (secret, over = {}) => call('POST', '/api/apps/built', { build_id: 'bw1', run_id: '121', ...over }, null, secret === undefined ? {} : { authorization: `Bearer ${secret}` });
    mails.length = 0;
    assert.equal((await hook(undefined)).status, 401);
    assert.equal((await hook('wrong-secret-wrong-secret-wrong')).status, 401);
    assert.equal((await hook(SECRET.slice(0, -1))).status, 401);
    assert.equal((await hook(amit)).status, 401, 'an admin session is not the secret');
    assert.equal(mails.length, 0);
    ok('webhook: missing or wrong secret is rejected, nothing sent');
    assert.equal((await hook(SECRET, { build_id: 'nope' })).status, 404);
    assert.equal((await hook(SECRET, { run_id: '999' })).status, 403, 'run of another workflow');
    assert.equal((await hook(SECRET, { run_id: 'abc' })).status, 400);
    assert.equal(mails.length, 0);
    const h1 = await hook(SECRET);
    assert.equal(h1.status, 200, JSON.stringify(h1.body));
    assert.equal(h1.body.sent, true);
    assert.equal(mails.length, 1);
    assert.equal(mails[0].to, OFFICE);
    assert.equal(mails[0].attachments, undefined);
    assert(mails[0].text.includes('/api/apps/file?t=') && mails[0].text.includes('build 8') && mails[0].text.includes('3f2a9c1'));
    const h2 = await hook(SECRET);
    assert.equal(h2.status, 200);
    assert.equal(h2.body.duplicate, true);
    assert.equal(mails.length, 1, 'the same build is mailed once');
    const hookRow = (await auditOf(store)).find((x) => x.actor === 'system');
    assert(hookRow && hookRow.action === 'email_sent' && JSON.stringify(hookRow).includes('build finished'));
    ok('webhook: right secret sends one link email to the office, repeat is a no-op, audit actor system');
    failMail = new Error('smtp down');
    const h3 = await hook(SECRET, { build_id: 'bw2', run_id: '122' });
    assert.equal(h3.status, 502, 'a failed send is reported so curl retries');
    const bw2 = JSON.parse(await store.getMeta('app_builds')).find((x) => x.id === 'bw2');
    assert(!bw2.mailedAt, 'not marked as mailed');
    failMail = null;
    assert.equal((await hook(SECRET, { build_id: 'bw2', run_id: '122' })).status, 200);
    assert.equal(mails.length, 2);
    assert(JSON.parse(await store.getMeta('app_builds')).find((x) => x.id === 'bw2').mailedAt);
    ok('webhook: failed send is 502 and retried later, then marked as mailed');
    // ---- Missing GitHub token: clear message, nothing sent
    const noTok = await make({ VINNER_BUILD_NOTIFY_SECRET: SECRET }, [build('b1', 121)]);
    const a2 = await techSignIn(noTok.call, mails, { password: baseEnv.VINNER_TECH_PASSWORD });
    mails.length = 0;
    const e1 = await noTok.call('POST', '/api/apps/email', {}, a2);
    assert.equal(e1.status, 400);
    assert.equal(e1.body.code, 'no_token');
    assert(/VINNER_GITHUB_TOKEN/.test(e1.body.error));
    const g2 = await noTok.call('GET', '/api/apps', undefined, a2);
    assert.equal(g2.body.provider, null);
    assert.equal(mails.length, 0);
    ok('missing GitHub token: Amit gets a clear message naming VINNER_GITHUB_TOKEN');
    // ---- Missing webhook secret
    const noSec = await make({ ...gh }, [build('b1', 121)]);
    const a3 = await techSignIn(noSec.call, mails, { password: baseEnv.VINNER_TECH_PASSWORD });
    mails.length = 0;
    const w = await noSec.call('POST', '/api/apps/built', { build_id: 'b1', run_id: '121' }, null, { authorization: 'Bearer anything-anything-anything' });
    assert.equal(w.status, 503);
    assert.equal((await noSec.call('POST', '/api/apps/built', { build_id: 'b1', run_id: '121' }, null, { authorization: 'Bearer ' })).status, 503);
    assert.equal((await noSec.call('GET', '/api/apps', undefined, a3)).body.mail.auto, false);
    assert.equal(mails.length, 0);
    ok('missing webhook secret: 503, and the page reports automatic mail is off');
    // ---- No SMTP
    failMail = Object.assign(new Error('not set up'), { code: 'no_mail' });
    const e3 = await call('POST', '/api/apps/email', { to: 'smtp-test@example.com' }, amit);
    assert.equal(e3.status, 400);
    assert(/SMTP/.test(e3.body.error));
    assert((await auditOf(store)).some((x) => x.action === 'email_failed'));
    failMail = null;
    ok('no SMTP: clear message and an email_failed audit row');
    // ---- Sample
    const dir = new URL('../.agents/tasks/apk-email/samples/', import.meta.url);
    mkdirSync(dir, { recursive: true });
    const sample = apkEmail({ name: 'Vinner', version: '1.0.0', build: 7, commit: '3f2a9c1d8b7e6f5a4c3b2a1908f7e6d5c4b3a291', builtAt: '2026-03-01T09:12:00Z', size: 6291656, signing: 'debug', link: `${BASE}/api/apps/file?t=sample-signed-token`, base: BASE });
    writeFileSync(new URL('apk-email.html', dir), sample.html);
    writeFileSync(new URL('apk-email.txt', dir), `Subject: ${sample.subject}\n\n${sample.text}\n`);
    ok('sample written to .agents/tasks/apk-email/samples');
    console.log('apk-email smoke: all passed');
} finally {
    globalThis.fetch = origFetch;
}
