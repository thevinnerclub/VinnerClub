// Deliverability test: renders every email Vinner sends (sign-in codes, invite, client documents, invoices,
// reminders, session changes), builds each one the way the SMTP sender does, and checks what spam filters look at:
// From = the signed-in SMTP_USER, Reply-To, Message-ID on the sender's domain, Date, multipart/alternative with a
// real plain-text part, a body with real text (not only the banner image), alt text, links on one domain, a
// plain subject, valid inline-CSS HTML, sensible PDF attachment, no bulk-mail headers. Mock transport only: no
// email is ever sent. Also writes the samples (.html, .txt, .eml) for preview.
//   npm run test:email-deliverability
import assert from 'node:assert/strict';
import { mkdirSync, writeFileSync } from 'node:fs';
import nodemailer from 'nodemailer';
import { apkEmail, documentEmail, inviteEmail, resetEmail, techOtpEmail, verifyEmail } from '../server/authmail.js';
import { htmlToText } from '../server/emailText.js';
import { createMailer } from '../server/mailer.js';
import { createSmtp } from '../server/smtp.js';

const BASE = 'https://vinner.club';
const SENDER = 'thevinnerclub@gmail.com';
const ok = (name) => console.log(`  ok  ${name}`);
const env = { SMTP_HOST: 'smtp.gmail.com', SMTP_PORT: '465', SMTP_USER: SENDER, SMTP_PASS: 'abcd efgh ijkl mnop', OFFICIAL_EMAIL: 'navin@vinner.club', VINNER_PUBLIC_URL: BASE };
const smtp = createSmtp(env, { info() {} });
const catcher = nodemailer.createTransport({ streamTransport: true, buffer: true });

// ---------- every email type
const mails = []; // { name, to, subject, html, text?, attachments? }
const add = (name, m, attachments) => mails.push({ name, to: 'priya@example.com', subject: m.subject, html: m.html, text: m.text, attachments });
add('reset-password', resetEmail({ name: 'Priya Shah', code: '482913', link: `${BASE}/#reset=abc123`, base: BASE }));
add('confirm-email', verifyEmail({ name: 'Priya Shah', email: 'priya@example.com', coach: 'Navin', code: '482913', base: BASE }));
add('admin-sign-in-code', techOtpEmail({ name: 'Amit', code: '482913', device: { browser: 'Chrome', os: 'Windows' }, base: BASE }));
add('client-invite', inviteEmail({ name: 'Priya Shah', coach: 'Navin', link: `${BASE}/#invite=tok123`, hours: 72, username: 'priya', base: BASE }));
const pdf = Buffer.from('%PDF-1.4\n' + ' '.repeat(300) + '\n%%EOF\n');
const doc = documentEmail({ name: 'Priya Shah', coach: 'Navin', title: 'Invoice vinner-202603-01', filename: 'Vinner-invoice-vinner-202603-01.pdf', kb: 3, base: BASE });
add('document-invoice', { ...doc, subject: 'Invoice vinner-202603-01 – Vinner coaching, March 2026' }, [{ filename: 'Vinner-invoice-vinner-202603-01.pdf', type: 'application/pdf', data: pdf }]);
const doc2 = documentEmail({ name: 'Priya Shah', coach: 'Navin', title: 'Training schedule', message: 'Hi Priya,\n\nHere is your schedule for next week.\n\nNavin', filename: 'Vinner-schedule.pdf', kb: 3, base: BASE });
add('document-with-message', { ...doc2, subject: 'Training schedule for Priya' }, [{ filename: 'Vinner-schedule.pdf', type: 'application/pdf', data: pdf }]);

add('apk-ready', apkEmail({ name: 'Vinner', version: '1.0.0', build: 7, commit: '3f2a9c1d8b7e6f5a4c3b2a1908f7e6d5c4b3a291', builtAt: '2026-03-01T09:12:00Z', size: 6291656, signing: 'debug', link: `/api/apps/file?t=abc.def`, base: BASE }));
add('apk-ready-signed', apkEmail({ name: 'Vinner', version: '1.2.0', build: 12, commit: 'abcdef1234567', builtAt: '2026-03-05T04:00:00Z', size: 24117248, signing: 'signed', link: `/api/apps/file?t=abc.def`, base: BASE }));
// The automatic emails, driven through the real mailer with an in-memory store and a capturing Gmail stand-in.
const NOW = Date.parse('2026-03-10T10:30:00Z');
const day = (n) => new Date(NOW + n * 864e5).toISOString().slice(0, 10);
const client = { id: 'c-1', name: 'Priya Shah', email: 'priya@example.com', emailVerified: { email: 'priya@example.com' }, emailPrefs: {}, trainerId: 't-1' };
const inv = (id, extra) => ({ id, clientId: 'c-1', period: '2026-03', description: 'Coaching, March 2026', amount: 6000, issued: day(-5), due: day(10), status: 'pending', ...extra });
const ses = (id, extra) => ({ id, clientId: 'c-1', templateId: 'tp-1', start: new Date(NOW + 2 * 864e5).toISOString(), durationMin: 45, status: 'scheduled', ...extra });
const data = {
    clients: [client],
    templates: [{ id: 'tp-1', name: 'Lower body strength', exercises: [{ name: 'Goblet squat', sets: 3, reps: 10 }, { name: 'Romanian deadlift', sets: 3, reps: 8 }] }],
    invoices: [inv('i-new'), inv('i-paid', { status: 'paid', paidOn: new Date(NOW).toISOString() }), inv('i-due', { due: day(1) }), inv('i-over', { due: day(-1) })],
    sessions: [ses('s-book'), ses('s-move'), ses('s-cancel', { status: 'cancelled' }), ses('s-rem', { start: new Date(NOW + 5 * 36e5).toISOString() })],
    settings: { trainer: { name: 'Navin Kumar', phone: '+91 98110 45120' }, theme: { accent: '#EA580C' }, reports: { paymentNote: 'Pay by UPI to navin@upi.' } },
};
const metaStore = new Map();
const store = {
    listKind: async (k) => (data[k] ?? []).map((d) => ({ kind: k, id: d.id, data: d, deleted: false })),
    get: async (k, id) => (k === 'settings' ? { data: data.settings[id] } : null),
    getMeta: async (k) => metaStore.get(k) ?? null,
    setMeta: async (k, v) => void metaStore.set(k, v),
    audit: async () => undefined,
};
const auto = [];
const gcal = {
    configured: false,
    canMail: async () => true,
    account: async () => null,
    status: async () => null,
    sendMail: async (to, subject, html, attachments) => void auto.push({ to, subject, html, attachments }),
};
const mailer = createMailer({ store, gcal, env, log: { warn() {}, info() {} }, now: () => NOW });
await mailer.onSaved([
    { kind: 'invoices', prev: null, next: data.invoices[0] },
    { kind: 'invoices', prev: { ...data.invoices[1], status: 'pending' }, next: data.invoices[1] },
    { kind: 'sessions', prev: null, next: data.sessions[0] },
    { kind: 'sessions', prev: { ...data.sessions[1], start: new Date(NOW + 3 * 864e5).toISOString() }, next: data.sessions[1] },
    { kind: 'sessions', prev: { ...data.sessions[2], status: 'scheduled' }, next: data.sessions[2] },
]);
await mailer.tick();
const names = ['invoice-new', 'invoice-receipt', 'session-booked', 'session-moved', 'session-cancelled', 'session-reminder', 'invoice-due-tomorrow', 'invoice-overdue'];
assert.equal(auto.length, names.length, `expected ${names.length} automatic emails, got ${auto.length}: ${auto.map((m) => m.subject).join(' | ')}`);
const has = (re) => auto.findIndex((m) => re.test(m.subject));
const order = [/^Invoice vinner/, /Thank you Priya, payment received/, /Session booked for Priya/, /Priya, your session moved/, /is cancelled/, /^Reminder: Lower body/, /due tomorrow/, /^Overdue/];
order.forEach((re, i) => {
    const at = has(re);
    assert.ok(at >= 0, `no automatic email matched ${re}`);
    mails.push({ name: names[i], to: auto[at].to, subject: auto[at].subject, html: auto[at].html, attachments: auto[at].attachments });
});
ok(`rendered ${mails.length} email types`);

// ---------- checks on every email
const BAD_SUBJECT = /\b(free|urgent|act now|winner|guarantee|click here|limited time|100%)\b|!{2,}|\${2,}|\?{2,}/i;
const SHORTENERS = /\/\/(bit\.ly|t\.co|tinyurl\.com|goo\.gl|ow\.ly|is\.gd|buff\.ly|rb\.gy|cutt\.ly)\//i;
const dir = new URL('../.agents/tasks/email-deliverability/samples/', import.meta.url);
mkdirSync(dir, { recursive: true });

for (const m of mails) {
    const built = smtp.build(m.to, m.subject, m.html, m.attachments?.map((a) => ({ ...a })), m.text);
    const raw = (await catcher.sendMail(built)).message.toString();
    const headers = raw.split(/\r?\n\r?\n/)[0].replace(/\r?\n[ \t]+/g, ' ');
    const h = (name) => new RegExp(`^${name}:\\s*(.*)$`, 'im').exec(headers)?.[1] ?? '';
    const tag = `[${m.name}]`;

    // sender alignment
    assert.equal(built.from.address, SENDER, `${tag} From must equal SMTP_USER`);
    assert.ok(h('From').includes(`<${SENDER}>`) && /Vinner Club/.test(h('From')), `${tag} From header: ${h('From')}`);
    assert.ok(h('Reply-To').includes('navin@vinner.club'), `${tag} Reply-To should be OFFICIAL_EMAIL`);
    assert.match(h('Message-ID'), /^<[0-9a-f-]{36}@gmail\.com>$/, `${tag} Message-ID on the sender's domain`);
    assert.ok(!Number.isNaN(Date.parse(h('Date'))), `${tag} Date header`);
    // no bulk / marketing headers
    assert.ok(!/^(Precedence|List-Unsubscribe|X-Mailer-Bulk):/im.test(headers), `${tag} no bulk-mail headers`);
    // subject
    assert.ok(m.subject && m.subject.trim().length >= 8 && m.subject.length <= 120, `${tag} subject length`);
    assert.ok(!BAD_SUBJECT.test(m.subject), `${tag} spammy subject: ${m.subject}`);
    const letters = m.subject.replace(/[^A-Za-z]/g, '');
    assert.ok(letters === letters.toLowerCase() || letters !== letters.toUpperCase(), `${tag} subject is all caps`);
    // multipart/alternative with real text
    assert.ok(/multipart\/(alternative|mixed)/i.test(h('Content-Type')), `${tag} multipart`);
    assert.ok(/Content-Type: text\/plain; charset=utf-8/i.test(raw) && /Content-Type: text\/html; charset=utf-8/i.test(raw), `${tag} has text/plain and text/html parts`);
    assert.ok(raw.search(/text\/plain/i) < raw.search(/text\/html/i), `${tag} plain part comes before html`);
    if (m.attachments) assert.match(h('Content-Type'), /multipart\/mixed/i, `${tag} attachments sit in multipart/mixed`);
    else assert.match(h('Content-Type'), /multipart\/alternative/i, `${tag} top level is multipart/alternative`);
    assert.ok(built.text.trim().length >= 60, `${tag} plain-text part is too short`);
    // no image-only body; html text is a real share of the mail
    const visible = htmlToText(m.html);
    assert.ok(visible.length >= 60, `${tag} html has too little text`);
    assert.ok((m.html.match(/<img\b/gi) ?? []).length <= 1, `${tag} at most the banner image`);
    assert.ok(visible.length / m.html.length > 0.08, `${tag} text to html ratio`);
    // the plain text carries the same content as the html (code, amount, link or title)
    for (const key of [/\b\d{6}\b/, /₹[\d,]+/, /https:\/\/vinner\.club\/[^\s"<]*/].map((re) => re.exec(visible)?.[0]).filter(Boolean)) assert.ok(built.text.includes(key), `${tag} plain text is missing "${key}"`);
    // html hygiene
    assert.match(m.html, /^<!doctype html>/i, `${tag} doctype`);
    assert.match(m.html, /<html lang="en">/, `${tag} lang`);
    assert.match(m.html, /<meta charset="utf-8">/i, `${tag} charset`);
    assert.match(m.html, /<title>[^<]+<\/title>/, `${tag} title`);
    assert.ok(!/<(style|script|iframe|form|link)\b/i.test(m.html), `${tag} inline CSS only`);
    assert.ok(!/display:\s*none|visibility:\s*hidden|font-size:\s*0[;"]?(?!.*line-height)/i.test(m.html.replace(/line-height:0;font-size:0/g, '')), `${tag} hidden text`);
    assert.ok(m.html.length < 40000, `${tag} html size ${m.html.length}`);
    for (const img of m.html.match(/<img\b[^>]*>/gi) ?? []) assert.match(img, /alt="[^"]+"/, `${tag} image alt text`);
    assert.ok(!SHORTENERS.test(m.html) && !SHORTENERS.test(built.text), `${tag} URL shortener`);
    const hosts = new Set([...m.html.matchAll(/(?:href|src)="(https?:\/\/[^"]+)"/gi)].map((x) => new URL(x[1].replace(/&amp;/g, '&')).hostname));
    assert.ok([...hosts].every((x) => x === 'vinner.club'), `${tag} links should all use vinner.club, got ${[...hosts].join(', ')}`);
    // attachments
    for (const a of built.attachments ?? []) {
        assert.equal(a.contentType, 'application/pdf', `${tag} content type`);
        assert.match(a.filename, /^[A-Za-z0-9._-]+\.pdf$/, `${tag} file name`);
        assert.ok(new RegExp(`filename="?${a.filename.replace(/\./g, '\\.')}`).test(raw), `${tag} attachment name in message`);
    }
    writeFileSync(new URL(`${m.name}.html`, dir), m.html);
    writeFileSync(new URL(`${m.name}.txt`, dir), `Subject: ${m.subject}\n\n${built.text}\n`);
    writeFileSync(new URL(`${m.name}.eml`, dir), raw.replace(/^(Content-Transfer-Encoding: base64\r?\n\r?\n)([\s\S]{400})[\s\S]*?(\r?\n--)/gm, '$1$2 ...(shortened)\n$3'));
    ok(`${m.name}: ${m.subject}`);
}

// ---------- sender alignment when OFFICIAL_EMAIL is on another domain, or not set
const other = createSmtp({ ...env, OFFICIAL_EMAIL: 'hello@other-domain.com' }, { info() {} }).build('a@b.com', 'Subject here', '<p>Hello there, this is enough text to pass.</p>');
assert.equal(other.from.address, SENDER, 'From stays SMTP_USER when OFFICIAL_EMAIL differs');
assert.equal(other.replyTo.address, 'hello@other-domain.com', 'OFFICIAL_EMAIL becomes Reply-To');
const none = createSmtp({ ...env, OFFICIAL_EMAIL: '' }, { info() {} }).build('a@b.com', 'Subject here', '<p>Hello there.</p>');
assert.equal(none.from.address, SENDER);
assert.equal(none.replyTo.address, SENDER, 'Reply-To falls back to SMTP_USER');
assert.ok(none.text.includes('Hello there.'), 'plain text is derived from the html when none is given');
assert.equal(createSmtp({ ...env, SMTP_PASS: '' }).configured, false);
ok('From = SMTP_USER even when OFFICIAL_EMAIL is another domain; OFFICIAL_EMAIL is Reply-To only');
console.log(`\nemail deliverability: all ${mails.length} email types pass`);
