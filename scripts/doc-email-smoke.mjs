// Test of "Email to client": a PDF made in the browser is posted to /api/documents/email and sent from Vinner's
// mail account to the client's saved address. Who may send, tab permissions, size and type checks, rate limit,
// the audit trail. In-memory store, fake clock, mock mail transport (no real email is ever sent).
// Also writes the email sample for preview.
//   npm run test:doc-email
import assert from 'node:assert/strict';
import { mkdirSync, writeFileSync } from 'node:fs';
import { createApi } from '../server/api.js';
import { documentEmail } from '../server/authmail.js';
import { fileStore } from '../server/store.js';
import { techSignIn } from './tech-otp.mjs';

const BASE = 'https://vinner.club';
const baseEnv = { VINNER_ADMIN_PASSWORD: 'AdminPass#2026', VINNER_TECH_PASSWORD: 'TechPass#2026', VINNER_TOKEN_SECRET: 'test-secret-test-secret-test-secret', VINNER_TECH_EMAIL: 'amit@example.com', VINNER_PUBLIC_URL: BASE };
const ok = (name) => console.log(`  ok  ${name}`);
const HOUR = 36e5;
const MB = 1024 * 1024;
const bearer = (t) => ({ authorization: `Bearer ${t}` });
const state = {
    version: 17,
    trainer: { id: 't-1', name: 'Navin', email: 'navin@vinner.club' },
    clients: [
        { id: 'c-1', name: 'Priya Shah', phone: '+91 98110 45120', email: 'priya@example.com', trainerId: 't-1', login: undefined },
        { id: 'c-2', name: 'Arjun', phone: '+91 99860 23314', trainerId: 't-1' },
        { id: 'c-3', name: 'Other', email: 'other@example.com', trainerId: 't-9' },
        { id: 'c-4', name: 'Meera', email: 'meera@example.com', trainerId: 't-1' },
        { id: 'c-5', name: 'Five', email: 'five@example.com', trainerId: 't-1' },
        { id: 'c-6', name: 'Six', email: 'six@example.com', trainerId: 't-1' },
        { id: 'c-7', name: 'Seven', email: 'seven@example.com', trainerId: 't-1' },
    ],
    templates: [], sessions: [], invoices: [], expenses: [], library: [], logs: [], weights: [], progression: {}, theme: {}, reports: {},
};
/** A small but real-looking PDF: header, body, trailer. */
const pdfBytes = (size = 2000) => {
    const head = Buffer.from('%PDF-1.4\n1 0 obj<</Type/Catalog>>endobj\n');
    const tail = Buffer.from('\ntrailer<<>>\n%%EOF\n');
    return Buffer.concat([head, Buffer.alloc(Math.max(0, size - head.length - tail.length), 0x20), tail]);
};
const b64 = (b) => b.toString('base64');
const PDF = pdfBytes();

const base = fileStore(null);
const store = base;
const mails = [];
const clock = { t: Date.parse('2026-03-01T10:00:00Z') };
let fail = null;
let n = 0;
const api = createApi({
    store,
    env: baseEnv,
    log: { warn() { }, error: console.error, info() { } },
    now: () => clock.t,
    sendMail: async (to, subject, html, text, attachments) => {
        if (fail) throw fail;
        mails.push({ to, subject, html, text, attachments });
    },
});
const call = (method, path, body, token) => api.handle({ method, path, body, query: {}, headers: token ? bearer(token) : {}, ip: `ip-${n++}` });
const amit = await techSignIn(call, mails, { password: baseEnv.VINNER_TECH_PASSWORD });
assert.equal((await call('POST', '/api/import', { state }, amit)).status, 200);
const navin = (await call('POST', '/api/auth/login', { username: 'navin', password: baseEnv.VINNER_ADMIN_PASSWORD })).body.token;
assert(navin);
const send = (token, over = {}) =>
    call('POST', '/api/documents/email', { clientId: 'c-1', kind: 'invoice', title: 'Invoice vinner-202603-01', subject: 'Invoice vinner-202603-01 – Vinner coaching, March 2026', filename: 'Vinner-Invoice-vinner-202603-01-Priya-Shah.pdf', message: 'Hi Priya,\n\nYour invoice is attached.\n\nNavin', pdf: b64(PDF), ...over }, token);
const auditOf = async () => (await store.auditList({ limit: 500 })).filter((x) => x.action === 'email_sent' || x.action === 'email_failed');

// ---- Who may use it ----
assert.equal((await send(null)).status, 401);
assert.equal(mails.length, 0);
// A client signs in (invite, temporary password, new password) and is refused
const inv = await call('POST', '/api/invites/create', { clientId: 'c-4' }, navin);
assert.equal(inv.status, 200);
const li = await call('POST', '/api/auth/login', { username: inv.body.username, password: inv.body.password });
const chg = await call('POST', '/api/auth/password', { oldPassword: inv.body.password, newPassword: 'Mine#Secure2026z' }, li.body.token);
assert.equal(chg.status, 200);
const client = chg.body.token;
assert.equal((await send(client, { clientId: 'c-4' })).status, 403);
assert.equal((await send(client)).status, 403, 'a client cannot email another client');
assert.equal(mails.length, 0);
ok('anonymous 401, clients 403 (even for their own record)');

// ---- Navin: success with attachment ----
const bodyOther = await send(navin, { to: 'evil@attacker.test', email: 'evil@attacker.test', cc: 'evil@attacker.test', message: 'Hi <script>alert(1)</script> & co\n\nSecond paragraph', filename: '../../evil name.pdf' });
assert.equal(bodyOther.status, 200);
assert.equal(bodyOther.body.sent, true);
assert.equal(bodyOther.body.to, 'priya@example.com');
assert.equal(mails.length, 1);
const m = mails[0];
assert.equal(m.to, 'priya@example.com', 'recipient is the stored address, never one from the request');
assert.equal(m.subject, 'Invoice vinner-202603-01 – Vinner coaching, March 2026');
assert.equal(m.attachments.length, 1);
assert.equal(m.attachments[0].filename, 'evil-name.pdf', 'file name is cleaned');
assert.equal(m.attachments[0].type, 'application/pdf');
assert(Buffer.from(m.attachments[0].data).equals(PDF), 'the attachment is the uploaded PDF');
assert(m.html.includes(`${BASE}/email/vinner-banner.png`), 'Vinner banner');
assert(m.html.includes('evil-name.pdf'));
assert(!m.html.includes('<script>'), 'message is escaped');
assert(m.html.includes('&lt;script&gt;'));
assert(m.text.includes('Second paragraph') && m.text.includes('Attached: evil-name.pdf'), 'plain-text part');
assert(!JSON.stringify(m).includes('attacker.test'));
ok('Navin: sent to the stored address with the PDF attached, banner, plain text, escaped message, request address ignored');

// ---- Audit entry, no PDF contents ----
let rows = await auditOf();
const sent = rows.find((x) => x.action === 'email_sent');
assert(sent, 'email_sent written');
assert.equal(sent.actor, 'admin');
const flat = JSON.stringify(sent);
assert(flat.includes('"kind":"document"') && flat.includes('"doc":"invoice"') && flat.includes('"client":"c-1"') && flat.includes('example.com') && flat.includes(`"bytes":${PDF.length}`));
assert(!flat.includes(b64(PDF).slice(0, 40)) && !flat.includes('priya@example.com') && !flat.includes('%PDF'), 'no PDF contents and no full address in the audit row');
ok('audit: email_sent with document type, client, domain and size; no PDF contents');

// ---- Amit can send to any client; other trainer's client is blocked for Navin ----
const a3 = await send(amit, { clientId: 'c-3', kind: 'schedule' });
assert.equal(a3.status, 200);
assert.equal(mails.at(-1).to, 'other@example.com');
assert.equal((await auditOf()).filter((x) => x.action === 'email_sent').at(0).actor, 'tech');
const before = mails.length;
const n3 = await send(navin, { clientId: 'c-3' });
assert.equal(n3.status, 404, "another trainer's client");
assert.equal((await send(navin, { clientId: 'nobody' })).status, 404);
assert.equal(mails.length, before);
ok("tech admin sends to any client; Navin gets 404 for another trainer's or unknown client, nothing is sent");

// ---- No email on file ----
const noMail = await send(navin, { clientId: 'c-2' });
assert.equal(noMail.status, 400);
assert.equal(noMail.body.code, 'no_email');
assert.match(noMail.body.error, /no email/i);
assert.equal(mails.length, before);
rows = await auditOf();
assert(rows.some((x) => x.action === 'email_failed' && JSON.stringify(x).includes('no email') && JSON.stringify(x).includes('c-2')));
ok('client without an email: clear 400 (no_email), nothing sent, email_failed audited');

// ---- Tab permissions ----
assert.equal((await call('POST', '/api/access/tabs', { off: ['finance'] }, amit)).status, 200);
const fin = await send(navin, { kind: 'invoice' });
assert.equal(fin.status, 403);
assert.equal(fin.body.code, 'tab_disabled');
assert.equal((await send(navin, { kind: 'session' })).status, 200, 'other areas keep working');
assert.equal((await send(amit, { kind: 'invoice' })).status, 200, 'Amit is never blocked by tab switches');
assert.equal((await call('POST', '/api/access/tabs', { off: ['sessions'] }, amit)).status, 200);
for (const kind of ['schedule', 'session', 'timing']) assert.equal((await send(navin, { kind })).body.code, 'tab_disabled', kind);
assert.equal((await send(navin, { kind: 'invoice' })).status, 200, 'invoices work again with finance on');
assert.equal((await call('POST', '/api/access/tabs', { off: [] }, amit)).status, 200);
assert.equal((await send(navin, { kind: 'unknown' })).status, 400);
ok('disabled tabs block their documents (finance: invoices; sessions: schedule, session, timing); Amit unaffected; unknown type 400');

// ---- Size and type ----
clock.t += 2 * HOUR; // a fresh rate-limit window
const count = mails.length;
const big = pdfBytes(3 * MB + 1);
assert.equal((await send(navin, { pdf: b64(big) })).status, 413, 'over 3 MB');
assert.equal((await send(navin, { pdf: b64(pdfBytes(3 * MB)) })).status, 200, 'exactly 3 MB is fine');
mails.pop();
assert.equal((await send(navin, { pdf: b64(Buffer.from('<html>not a pdf, just some html text that is long enough to pass the size check</html>'.repeat(3))) })).status, 400, 'wrong type');
clock.t += 2 * HOUR;
assert.equal((await send(navin, { pdf: b64(Buffer.concat([Buffer.from('MZ'), PDF])) })).status, 400, 'magic bytes must be first');
assert.equal((await send(navin, { pdf: b64(Buffer.from('%PDF-')) })).status, 400, 'too small');
assert.equal((await send(navin, { pdf: 'not base64 !!!' })).status, 400);
assert.equal((await send(navin, { pdf: '' })).status, 400);
assert.equal((await send(navin, { pdf: undefined })).status, 400);
assert.equal((await send(navin, { pdf: { x: 1 } })).status, 400);
assert.equal(mails.length, count, 'nothing invalid was sent');
ok('oversize (413), wrong type, bad magic bytes, too small, bad base64 and missing PDF are all refused, nothing sent');

// ---- Mail server down ----
clock.t += 2 * HOUR;
fail = new Error('smtp down: 535 auth failed for smtp-user');
const down = await send(navin);
assert.equal(down.status, 502);
assert(!JSON.stringify(down.body).includes('smtp-user'), 'the mail error is not shown to the browser');
fail = Object.assign(new Error('SMTP is not set up.'), { code: 'no_mail' });
assert.equal((await send(navin)).status, 400);
fail = null;
rows = await auditOf();
const failedRows = rows.filter((x) => x.action === 'email_failed' && JSON.stringify(x).includes('"doc":"invoice"') && !JSON.stringify(x).includes('no email'));
assert.equal(failedRows.length, 2, 'both failures audited');
assert(!JSON.stringify(failedRows).includes(b64(PDF).slice(0, 40)));
ok('mail failure: 502 / 400, email_failed audited without PDF contents');

// ---- Rate limit ----
clock.t += 3 * HOUR;
let last = 0;
for (let i = 0; i < 10; i++) last = (await send(navin, { clientId: 'c-4' })).status;
assert.equal(last, 200);
const limited = await send(navin, { clientId: 'c-4' });
assert.equal(limited.status, 429, 'at most 10 per client per hour');
assert.equal((await send(navin, { clientId: 'c-1' })).status, 200, 'another client is not affected');
clock.t += 2 * HOUR;
assert.equal((await send(navin, { clientId: 'c-4' })).status, 200, 'allowed again after the hour');
clock.t += 2 * HOUR;
for (const id of ['c-1', 'c-4', 'c-5', 'c-6']) for (let i = 0; i < 10; i++) assert.equal((await send(navin, { clientId: id })).status, 200, ` #11586`);
assert.equal((await send(navin, { clientId: 'c-7' })).status, 429, 'at most 40 per trainer per hour, whichever client');
assert.equal((await send(amit, { clientId: 'c-7' })).status, 200, 'Amit has his own count');
ok('rate limits: 10 per client and 40 per trainer per hour, reset after the hour');

// ---- Sample ----
const dir = new URL('../.agents/tasks/pdf-email/samples/', import.meta.url);
mkdirSync(dir, { recursive: true });
const sample = documentEmail({
    name: 'Priya Shah',
    coach: 'Navin',
    title: 'Invoice vinner-202603-01',
    message: 'Hi Priya,\n\nPlease find attached your Vinner invoice vinner-202603-01 for March 2026: ₹8,000, due by 5 Mar 2026.\n\nYou can pay by UPI or bank transfer. Please share the payment screenshot once done.\n\nThank you,\nNavin\nVinner',
    filename: 'Vinner-Invoice-vinner-202603-01-Priya-Shah.pdf',
    kb: 42,
    base: BASE,
});
writeFileSync(new URL('document-email.html', dir), sample.html);
writeFileSync(new URL('document-email.txt', dir), `Subject: ${sample.subject}\n\n${sample.text}\n`);
assert(sample.html.includes(`${BASE}/email/vinner-banner.png`));
ok('sample written to .agents/tasks/pdf-email/samples');

console.log('doc-email smoke: all passed');
