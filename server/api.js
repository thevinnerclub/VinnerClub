// The Vinner API. Plain Node (no framework): createApi() returns handle(request) for the routes below and
// nodeHandler() adapts it to Node's http server and Vite's dev server.
//
//   GET  /api/health                 is the API up, which database
//   GET  /api/public                 the coach's public profile and colours (for the About page)
//   GET  /api/system                 admin: hosting, version, database, calls, settings to fix, maintenance
//   POST /api/system/maintenance     admin: { on, message, startsAt, endsAt } or { off: true }
//   GET  /api/usage?month=YYYY-MM    admin or tech: data moved by calls and the app, call quality, video budget
//   POST /api/usage/call             signed in: { reports: [...] } call statistics measured on this device
//   GET  /api/metrics?days=30        technical admin only: logins, active people, clients, calls, emails, errors, database
//   GET  /api/system/architecture    technical admin only: live status per service for the System design diagram (no secrets)
//   POST /api/auth/logout            ends this session, clears the cookie, records the sign-out in the activity log
//   GET  /api/video/policy           signed in: the video quality rules in force right now
//   POST /api/video/policy           admin or tech: change the rules { mode, budgetGB, maxLevel, tileAware, hiddenLow }
//   GET  /api/data/summary           admin or tech: records per kind, data version, database size
//   POST /api/perf/report            anyone (no sign-in): one browser's page load numbers and errors
//   GET  /api/perf?month=YYYY-MM     admin or tech: website performance
//   POST /api/reminders/test          admins: a sample session reminder to this user's devices
//   GET  /api/google/status, POST /api/google/connect|options|sync|disconnect   Navin: Google Calendar invites
//   GET  /api/google/callback       Google sends Navin back here after he allows calendar access
//   GET/POST /api/security           Amit: security alert settings and recent alerts; POST /api/security/test
//   GET  /api/activity?type=&before= admins: activity log (newest first) and insights for the System tab
//   GET  /api/geocode?q=ADDRESS      admins: find an address on the map (OpenStreetMap Nominatim, cached)
//   GET  /api/geocode?lat=..&lng=..  admins: the address at a spot on the map
//   GET  /api/roles                  admin or tech: who is who, and what Navin may open
//   POST /api/roles                  admins: change your own title ({ coach: { title } } or { tech: { name, title } })
//
// Roles: Navin ("admin") is the coach and admin. Amit (sign-in "amit", token kind "tech") is the technical admin
// with his own fixed powers (all technical pages); neither controls the other's access. Clients see only their
// own data. Inside the API Amit is treated as an admin with who.tech = true.
//   GET  /api/apps, POST /api/apps/settings|build|cancel|publish|link   Amit: build the phone apps on GitHub/GitLab
//   GET  /api/apps/get/android       anyone: the published Android app;  GET /api/apps/file?t=  a signed test download
//   POST /api/signal/send, GET /api/signal/poll, POST /api/signal/leave   call setup messages over HTTP (guests allowed)
//   GET  /api/ice                    STUN/TURN servers for video calls, with a short-lived TURN password
//   GET  /api/push/key               the public key browsers need to turn on call alerts
//   POST /api/push/subscribe         { subscription } turn on call alerts in this browser
//   POST /api/push/unsubscribe       { endpoint } turn them off (also done on sign-out)
//   POST /api/push/test              send a test alert to yourself
//   POST /api/auth/login             { username, password, remember? } -> { token, session } and a session cookie (30 days; remember:false = until the browser closes)
//   GET  /api/auth/me                renew the session (the token or the cookie proves who you are)
//   GET  /api/state                  everything this person may see -> { rev, empty, records }
//   GET  /api/changes?since=REV      what changed since REV (polled by the app)
//   POST /api/sync                   { changes: [{ kind, id, data | deleted }] } -> { rev, rejected }
//   POST /api/import                 admin: load a full app state into an empty database (or replace: true)
//   GET  /api/export                 admin: full backup as app state JSON
//
// Access: the admin sees and changes everything. A client sees only their own record, sessions, invoices,
// workout logs and weigh-ins, the templates shared with or assigned to them, the exercise library and the
// coach's public settings. A client may only change a few things: their colours, their weight and goal
// weight, their own workout logs and weigh-ins, and on their own sessions a reschedule request or a cancellation.
import { adminFrom, adminVer, checkLogin, clearCookies, clientVer, COOKIE_NAME, isProduction, limiter, newLogin, newSession, parseCookies, passwordProblem, randomSecret, readToken, RENEW_AFTER_MS, same, SESSION_DAYS, sessionCookies, signToken, techFrom, techVer, verifySecret } from './auth.js';
import { createTracking, deviceOf } from './tracking.js';
import { cleanTabPerms, docTab, isLocked, isTab, TAB_ALIASES, TAB_DEFS, tabForKind, tabForRequest } from './tabs.js';
import { CSV_LIMIT, EVENT_LABELS, GROUP_LABELS, MAX_PAGE, searchLog, toCsv } from './auditlog.js';
import { createUsage, monthOf } from './usage.js';
import { buildMetrics, clampDays } from './metrics.js';
import { architectureStatus } from './architecture.js';
import { createPerf } from './perf.js';
import { geocode, reverseGeocode } from './geocode.js';
import { createReminders } from './reminders.js';
import { cleanRoles } from './roles.js';
import { ownClientIds, TRAINER_EVENTS, trainerAllows, trainerShape } from './trainerlog.js';
import { ACTION_GROUPS, buildInsights, describe, whoOf } from './activity.js';
import { createSecurity } from './security.js';
import { createGcal, emailVerified, unitKeyOf } from './gcal.js';
import { createMailer } from './mailer.js';
import { apkEmail, documentEmail, inviteEmail, resetEmail, techOtpEmail, verifyEmail } from './authmail.js';
import { accessStatus, initialAccess, isGmail, publicAccess, requireVerified } from './access.js';
import { turnProvider } from './turn.js';
import { COLLECTIONS, SETTINGS, stable, stateToRecords, validKind } from './records.js';
import zlib from 'node:zlib';
import { createHash, randomBytes, randomInt } from 'node:crypto';
import { createPush } from './push.js';
import { iceServersFor } from './turn.js';
import { MAINT_KEY, maintActive, parseMaint, systemInfo } from './system.js';
import { quietStore } from './quiet.js';
import { createAppBuilds } from './appbuild.js';
import { createSignalHub, SIGNAL_LIMITS } from './signalhub.js';

const json = (status, body, cookies) => ({ status, body, ...(cookies ? { cookies } : {}) });
const PUBLIC_SETTINGS = ['trainer', 'progression', 'theme', 'reports', 'clientLook', 'hours', 'plans', 'version'];
/** Membership plans anyone may see on the About page (only the ones Navin shows). */
const publicPlans = (p) =>
    p && Array.isArray(p.list)
        ? {
            joinOn: !!p.joinOn,
            intro: String(p.intro ?? '').slice(0, 400),
            payNote: String(p.payNote ?? '').slice(0, 400),
            list: p.list.filter((x) => x && x.visible).sort((a, b) => (a.order ?? 0) - (b.order ?? 0)),
            ...(p.custom ? { custom: p.custom } : {}),
        }
        : null;
const DAY_MS = 864e5;
const joinGuard = new Map();
const clip = (v, n) => String(v ?? '').trim().slice(0, n);
/** A time in the coach's time zone: day key, minutes after midnight, weekday (Monday 0). */
const localParts = (iso, tz) => {
    const f = new Intl.DateTimeFormat('en-GB', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', weekday: 'short', hourCycle: 'h23' });
    const p = Object.fromEntries(f.formatToParts(new Date(iso)).map((x) => [x.type, x.value]));
    return { key: `${p.year}-${p.month}-${p.day}`, min: (Number(p.hour) % 24) * 60 + Number(p.minute), day: ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].indexOf(p.weekday) };
};
/** Does a session fit inside Navin's working hours (and not on time off)? True when no hours are set. */
export const fitsHoursTz = (h, iso, dur, tz) => {
    if (!h || !Array.isArray(h.week)) return true;
    const p = localParts(iso, tz);
    if ((h.off ?? []).some((o) => o.from <= p.key && p.key <= o.to)) return false;
    const m = (s) => {
        const [a, b] = String(s).split(':').map(Number);
        return (a || 0) * 60 + (b || 0);
    };
    return (h.week[p.day] ?? []).some((s) => m(s.from) <= p.min && p.min + dur <= m(s.to));
};
const CLIENT_FIELDS = ['look', 'weightKg', 'goalWeightKg', 'emailPrefs', 'annSeenAt', 'photo', 'email', 'address', 'goal', 'gender', 'profileDone', 'callPhone', 'whatsapp'];
const MAX_PHOTO = 200000;
/** Profile photos must be a small image data URL; anything else is dropped. */
const cleanPhoto = (d) => {
    if (d && typeof d === 'object' && 'photo' in d && !(d.photo === undefined || (typeof d.photo === 'string' && d.photo.length <= MAX_PHOTO && /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(d.photo)))) delete d.photo;
    return d;
};
const SESSION_FIELDS = ['request', 'status', 'cancelledBy', 'cancelReason', 'cancelledAt', 'seenByTrainer'];

/** Never send password hashes to the browser. */
const safeLogin = (login) => (login ? { username: login.username, salt: '', hash: '', version: login.version, updatedAt: login.updatedAt, hasPassword: !!login.hash, ...(login.mustChange ? { mustChange: true } : {}) } : login);
const outData = (kind, data) => (kind === 'clients' && data && data.login ? { ...data, login: safeLogin(data.login) } : data);

const RESET_WORDS = ['squat', 'lunge', 'plank', 'sprint', 'press', 'swing', 'burpee', 'row', 'jump', 'lift', 'power', 'grit'];
/** A readable one-time password in the same style as the app's generatePassword. */
const wordPassword = () => `${RESET_WORDS[randomInt(RESET_WORDS.length)]}-${RESET_WORDS[randomInt(RESET_WORDS.length)]}-${randomInt(1000, 10000)}`;
const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[ch]);
const sha = (s) => createHash('sha256').update(s, 'utf8').digest('hex');
const digitsOf = (s) => String(s ?? '').replace(/\D/g, '');

export function createApi({ store, env = {}, log = console, pushLib, now = () => Date.now(), sendMail }) {
    store = quietStore(store, env); // idle checks are answered from memory, so the database can sleep
    const tech = techFrom(env);
    const usage = createUsage({ store, env, log });
    const staff = (who) => who.kind === 'admin';
    const actor = (who) => (who.tech ? 'tech' : who.kind === 'admin' ? 'admin' : who.clientId);
    const perf = createPerf({ store, env, log });
    const perfGuard = new Map(); // ip -> { n, since }: at most 120 reports per IP in 10 minutes
    const metricsCache = new Map(); // days -> { at, value }: the metrics page is rebuilt at most every 30 s
    const errorAudit = new Map(); // path -> time of the last api_error row
    const signalGuard = new Map(); // ip -> { n, since }: at most 900 call messages per IP per minute
    const pollGuard = new Map(); // ip -> { n, since }: at most 600 call polls per IP per minute
    const signal = createSignalHub({ store });
    const roles = async () => {
        try {
            return cleanRoles(JSON.parse((await store.getMeta('roles')) || 'null'));
        } catch {
            return cleanRoles(null);
        }
    };
    const admin = adminFrom(env);
    const push = createPush({ store, env, log, lib: pushLib });
    const reminders = createReminders({ store, push, env, log });
    const userOf = (who) => (who.tech ? 'tech' : who.kind === 'admin' ? 'admin' : `client:${who.clientId}`);
    const guard = limiter();
    const inviteHits = new Map(); // trainer or client -> [timestamps]: invites created (30 per hour) and emailed (5 per hour per client)
    const resetIp = new Map(); // ip -> [timestamps]: at most 10 reset requests per IP per hour
    const resetLoose = new Map(); // unknown account -> [timestamps], so unknown and known accounts answer alike
    let secret = env.VINNER_TOKEN_SECRET || env.VINNER_SECRET || null;
    const getSecret = async () => {
        if (secret) return secret;
        secret = await store.getMeta('token_secret');
        if (!secret) {
            secret = randomSecret();
            await store.setMeta('token_secret', secret);
        }
        return secret;
    };
    const tracking = createTracking({ store, getSecret, now });
    const gcal = createGcal({ store, env, log, getSecret });
    const mailer = createMailer({ store, gcal, env, log });
    const apps = createAppBuilds({ store, env, log });
    const fileOf = (fl, name) => ({ status: 200, file: { data: fl.data, type: fl.type, name } });
    const slugName = (s) => String(s || 'vinner').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'vinner';
    mailer.start();
    if (!env.VINNER_ADMIN_PASSWORD && !env.VITE_ADMIN_PASSWORD) log.warn?.('[vinner] Using the default admin password. Set VINNER_ADMIN_PASSWORD before going live.');

    // Maintenance mode, read at most every 5 seconds
    let maintCache = { at: 0, value: null };
    const maintenance = async () => {
        if (Date.now() - maintCache.at > 5000) maintCache = { at: Date.now(), value: parseMaint(await store.getMeta(MAINT_KEY)) };
        return maintCache.value;
    };
    const maintOut = (m) => (m ? { ...m, active: maintActive(m) } : { on: false, active: false });

    const security = createSecurity({ store, push, usage, maintenance, env, log });
    security.start();

    const clientsList = async () => (await store.listKind('clients')).map((r) => r.data).filter(Boolean);
    const trainer = async () => (await store.getCached('settings', 'trainer'))?.data ?? null;

    // Client invites: the link holds a random token. Only its hash is stored (hx_meta inv_<hash>), never the token or the temporary password.
    const INVITE_HOURS = 72;
    const invKey = async (token) => `inv_${sha(`${await getSecret()}:inv:${token}`)}`;
    const readMeta = async (key) => {
        try {
            return JSON.parse((await store.getMeta(key)) || 'null');
        } catch {
            return null;
        }
    };
    const publicBase = () => {
        const u = String(env.VINNER_PUBLIC_URL || '').trim().replace(/\/+$/, '');
        return /^https?:\/\/[^\s"'<>]+$/i.test(u) ? u : '';
    };
    const hitsOk = (key, max) => {
        const t = now();
        const list = (inviteHits.get(key) ?? []).filter((x) => t - x < 3600e3);
        if (list.length >= max) return false;
        inviteHits.set(key, [...list, t]);
        if (inviteHits.size > 5000) inviteHits.clear();
        return true;
    };
    const mail = sendMail ?? ((to, subject, html, text, attachments) => gcal.sendMail(to, subject, html, attachments, text));
    const officeEmail = () => {
        const v = String(env.OFFICIAL_EMAIL || env.SMTP_USER || '').trim();
        return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v) ? v : '';
    };
    const EMAIL_RE = /^[A-Za-z0-9._%+-]{1,64}@[A-Za-z0-9-]+(\.[A-Za-z0-9-]+)*\.[A-Za-z]{2,}$/;
    const latestApk = (list) => {
        for (const b of list) {
            const a = b.artifacts?.find((x) => x.kind === 'apk');
            if (a) return { b, a };
        }
        return null;
    };
    /** Emails a download link (never the file) for one APK. Throws { status, error } for the caller to show. */
    const sendApkMail = async ({ b, a, to, by, how }) => {
        const base = publicBase();
        const audited = { kind: 'phone app', how, build: b.build, version: b.version };
        const fail = async (status, error, why) => {
            await store.audit(by, 'email_failed', { ...audited, error: why ?? error });
            throw Object.assign(new Error(error), { status });
        };
        if (!base) await fail(400, 'The site address (VINNER_PUBLIC_URL) is not set, so the email cannot hold a download link.');
        const exp = Date.now() + 30 * 864e5;
        const t = signToken(await getSecret(), { k: 'appdl', b: b.id, a: String(a.key), exp });
        const m = apkEmail({ name: (await apps.settings()).name, version: b.version, build: b.build, commit: b.commit, builtAt: b.finishedAt || b.at, size: a.size, signing: a.signing || '', link: `${base}/api/apps/file?t=${encodeURIComponent(t)}`, base });
        try {
            await mail(to, m.subject, m.html, m.text);
        } catch (e) {
            log.warn?.('[vinner] app email failed:', e?.message ?? e);
            const noMail = e?.code === 'no_mail';
            await store.audit(by, 'email_failed', { ...audited, error: (noMail ? 'email is not set up' : String(e?.message ?? e)).slice(0, 120) });
            throw Object.assign(new Error(noMail ? 'Email is not set up on the server yet (SMTP settings are missing).' : 'The email could not be sent. Try again in a minute.'), { status: noMail ? 400 : 502 });
        }
        await store.audit(by, 'email_sent', { ...audited, to_domain: to.split('@')[1] ?? '' });
    };
    /** Passwords Navin and Amit changed in the app: salted hashes in hx_meta that win over the environment values. */
    const override = async (key) => {
        try {
            const o = JSON.parse((await store.getMeta(key)) || 'null');
            return o && typeof o.salt === 'string' && typeof o.hash === 'string' && o.hash ? o : undefined;
        } catch {
            return undefined;
        }
    };
    const credentials = async () => ({ admin: await override('pw_admin'), tech: await override('pw_tech') });
    /** Who owns this sign-in name (as the login screen reads it)? { identity, kind, clientId?, email } or null. */
    const findAccount = async (username) => {
        const u = String(username ?? '').trim().toLowerCase();
        if (!u) return null;
        const t = await trainer();
        if (u === tech.username && u !== admin.username) return { identity: 'tech', kind: 'tech', email: String(env.VINNER_TECH_EMAIL || '').trim() };
        if (u === admin.username || (t?.email && u === String(t.email).trim().toLowerCase())) return { identity: 'admin', kind: 'admin', email: String(t?.email ?? '').trim() };
        const d = digitsOf(u);
        const c = (await clientsList()).find((x) => !x.deleted && (x.login?.username === u || (x.email && String(x.email).trim().toLowerCase() === u) || (d.length >= 10 && digitsOf(x.phone).slice(-10) === d.slice(-10))));
        if (!c || !c.login?.hash) return null;
        return { identity: `client:${c.id}`, kind: 'client', clientId: c.id, email: String(c.email ?? '').trim() };
    };
    /** Save a new password (hashed). Returns the session that keeps this device signed in; every other session ends. */
    const setPassword = async (acct, pw, extra = {}) => {
        if (acct.kind === 'client') {
            const rec = await store.get('clients', acct.clientId);
            const c = rec && !rec.deleted ? rec.data : null;
            if (!c?.login) throw new Error('No login for this client.');
            const login = { ...newLogin(c.login.username, pw, (Number(c.login.version) || 0) + 1), ...extra };
            await store.putMany([{ kind: 'clients', id: c.id, data: { ...c, login }, deleted: false }], 'system');
            return newSession('client', clientVer(login), c.id);
        }
        const key = acct.kind === 'tech' ? 'pw_tech' : 'pw_admin';
        const cur = await override(key);
        const user = (acct.kind === 'tech' ? tech : admin).username;
        const { salt, hash, version, updatedAt } = newLogin(user, pw, (cur?.version || 0) + 1);
        const ov = { salt, hash, version, updatedAt, ...(extra.force ? { force: true } : {}) };
        await store.setMeta(key, JSON.stringify(ov));
        return newSession(acct.kind, acct.kind === 'tech' ? techVer(tech, ov) : adminVer(admin, ov));
    };

    /** The signed-in person, still valid (password unchanged, client still there), or null. */
    // A session has a random id (`sid`) in its token. Only a hash of it is stored (hx_meta `sess_<hash>`), so one
    // session can be ended on its own (sign out). Tokens from before this existed have no sid and stay valid until they expire.
    const sessKey = (sid) => 'sess_' + sha('sid:' + sid);
    const sessionLive = async (sid) => {
        try {
            const r = JSON.parse((await store.getMeta(sessKey(sid))) || 'null');
            return !!r && !r.revoked;
        } catch {
            return false;
        }
    };
    /** The signed-in person, from the Authorization header or else the session cookie. via: how they proved it. */
    const whoIs = async (headers) => {
        const h = headers.authorization || headers.Authorization || '';
        const bearer = /^Bearer\s+(.+)$/i.exec(h)?.[1];
        const jar = bearer ? {} : parseCookies(headers.cookie || headers.Cookie);
        const tok = bearer || jar[COOKIE_NAME];
        if (!tok) return null;
        const via = bearer ? 'bearer' : 'cookie';
        const p = readToken(await getSecret(), tok);
        if (!p) return null;
        if (p.sid && !(await sessionLive(String(p.sid)))) return null; // signed out
        if (p.k === 'admin') {
            const ov = (await credentials()).admin;
            return p.v === adminVer(admin, ov) && (await notCutOff('admin', p)) ? { kind: 'admin', p, via, force: !!ov?.force } : null;
        }
        if (p.k === 'tech') {
            // Amit's session needs the emailed code (otp) and lasts one day from sign-in, whatever else happens
            if (p.otp !== true || Date.now() >= (p.iat || 0) + DAY_MS) return null;
            const ov = (await credentials()).tech;
            return p.v === techVer(tech, ov) && (await notCutOff('tech', p)) ? { kind: 'admin', tech: true, p, via, force: !!ov?.force } : null;
        }
        if (p.k === 'client' && p.c) {
            const c = (await store.getCached('clients', p.c))?.data;
            if (!c || c.deleted || !c.login?.hash || clientVer(c.login) !== p.v) return null;
            const acc = accessStatus(c);
            if (acc === 'rejected') return null; // a rejection ends every session at once
            if (!(await notCutOff(`client:${p.c}`, p))) return null;
            return { kind: 'client', clientId: p.c, p, acc, gmail: isGmail(c.email), via, force: !!c.login.force };
        }
        return null;
    };
    /** The tabs Amit switched off for Navin (hx_meta `tab_perms`), as { off, updatedAt, by }. */
    const tabPerms = async () => {
        try {
            const r = JSON.parse((await store.getMeta('tab_perms')) || 'null');
            return { off: cleanTabPerms(r?.off), updatedAt: typeof r?.updatedAt === 'string' ? r.updatedAt : null, by: typeof r?.by === 'string' ? r.by : null };
        } catch {
            return { off: [], updatedAt: null, by: null };
        }
    };
    const tabsOff = async () => (await tabPerms()).off;
    /** Records that belong to a tab Amit switched off for Navin are not sent to him (reads mirror the write check in /api/sync). */
    const withoutOffTabs = async (who, recs) => {
        if (who.kind !== 'admin' || who.tech) return recs;
        const off = await tabsOff();
        return off.length ? recs.filter((r) => !off.includes(tabForKind(r.kind, r.id))) : recs;
    };
    /** "Sign out everywhere" for one person: a token issued before the cut-off time (hx_meta nb_<hash of the identity>) is refused. */
    const notCutOff = async (identity, p) => {
        const nb = Number(await store.getMeta(`nb_${sha(identity)}`)) || 0;
        return !nb || (p.iat || 0) >= nb;
    };
    // Session validity Amit sets for Navin and for clients: hours, 1 to 2160 (90 days), 720 (30 days) unless changed
    const POLICY_DEFAULT = 720;
    const cleanHours = (v) => {
        const n = Math.round(Number(v));
        return Number.isFinite(n) && n >= 1 && n <= 2160 ? n : POLICY_DEFAULT;
    };
    const sessionPolicy = async () => {
        try {
            const r = JSON.parse((await store.getMeta('session_policy')) || 'null');
            return { trainerHours: cleanHours(r?.trainerHours), clientHours: cleanHours(r?.clientHours) };
        } catch {
            return { trainerHours: POLICY_DEFAULT, clientHours: POLICY_DEFAULT };
        }
    };
    /** How long this kind of session may last, in ms. Amit's is fixed at one day. */
    const validityMs = async (k) => {
        if (k === 'tech') return DAY_MS;
        const pol = await sessionPolicy();
        return (k === 'admin' ? pol.trainerHours : pol.clientHours) * 36e5;
    };
    const secureFor = (headers) => isProduction(env) || /https/i.test(String(headers?.['x-forwarded-proto'] ?? ''));
    /** Issue (or renew) a session: the token for the app, and Set-Cookie lines. remember=false lasts a day and ends with the browser. */
    const sessionOut = async (p, headers = {}, remember = p.rm !== false) => {
        const t = Date.now();
        const validity = await validityMs(p.k);
        // Amit's session is fixed at one day from sign-in and never extended; the others last as long as Amit set (a day at most when "remember" is off)
        const exp = p.k === 'tech' ? Math.min(p.exp ?? t + DAY_MS, (p.iat ?? t) + DAY_MS) : t + (remember ? validity : Math.min(DAY_MS, validity));
        const sid = p.sid || randomBytes(16).toString('hex');
        if (!p.sid) await store.setMeta(sessKey(sid), JSON.stringify({ k: p.k, c: p.c ?? null, at: t }));
        const token = signToken(await getSecret(), { ...p, sid, rm: remember, ren: t, exp });
        return { body: { token, session: { kind: p.k, clientId: p.c, expiresAt: exp }, remember }, cookies: sessionCookies(token, { remember, secure: secureFor(headers), maxAgeSec: Math.max(1, Math.floor((exp - t) / 1000)) }) };
    };
    /** A state-changing request signed in by cookie alone must come from this site's own pages: a custom header a foreign page cannot send, and a matching Origin. */
    const csrfOk = (headers) => {
        if (headers['x-vinner-csrf'] !== '1') return false;
        const o = headers.origin;
        if (!o) return true;
        try {
            const host = String(headers['x-forwarded-host'] || headers.host || '').split(',')[0].trim();
            return new URL(o).host === host || String(env.VINNER_CORS_ORIGINS || '').split(',').map((s) => s.trim()).includes(o);
        } catch {
            return false;
        }
    };

    const canSee = (who, r) => {
        if (who.kind === 'admin') return true;
        const me = who.clientId;
        if (r.kind === 'clients') return r.id === me;
        // A joint invoice is also visible to the linked client it covers
        if (r.kind === 'invoices') return r.client_id === me || (Array.isArray(r.data?.memberIds) && r.data.memberIds.includes(me));
        if (r.kind === 'sessions' || r.kind === 'logs' || r.kind === 'weights' || r.kind === 'asks') return r.client_id === me;
        if (r.kind === 'templates') return !r.data || r.data.visibility === 'shared' || (Array.isArray(r.data.clientIds) && r.data.clientIds.includes(me));
        if (r.kind === 'library') return true;
        // Messages past their end time are no longer sent to clients
        if (r.kind === 'announcements')
            return !r.data || ((r.data.to === 'all' || (Array.isArray(r.data.to) && r.data.to.includes(me))) && !(r.data.expiresAt && Date.parse(r.data.expiresAt) <= Date.now()));
        if (r.kind === 'settings') return PUBLIC_SETTINGS.includes(r.id);
        return false;
    };
    const visible = (who, list) =>
        list
            .filter((r) => canSee(who, r) || (r.deleted && who.kind === 'client' && r.client_id === who.clientId))
            .map((r) => {
                let data = r.deleted ? null : outData(r.kind, r.data);
                // Clients see Navin's hours and days off, not his notes about them
                if (data && who.kind === 'client' && r.kind === 'settings' && r.id === 'hours') data = { ...data, off: (data.off ?? []).map(({ note: _n, ...o }) => o) };
                return { kind: r.kind, id: r.id, data, deleted: !!r.deleted, rev: r.rev };
            });

    /** Decide what a change may store. Returns { put } or { reject }. */
    const vet = async (who, ch) => {
        const { kind, id } = ch;
        if (!validKind(kind, id)) return { reject: 'Unknown kind or id' };
        const prev = await store.get(kind, id);
        const del = !!ch.deleted;
        const data = del ? null : ch.data;
        if (!del && (data === null || typeof data !== 'object')) return { reject: 'Missing data' };
        if (!del && COLLECTIONS.includes(kind) && data.id !== id) return { reject: 'id does not match' };
        if (who.kind === 'admin') {
            // Keep the stored password hash when the app sends a client back without it
            if (kind === 'clients' && !del && data.login && !data.login.hash && prev?.data?.login?.hash) {
                const old = prev.data.login;
                data.login = { ...data.login, salt: old.salt, hash: old.hash, version: old.version, updatedAt: old.updatedAt };
                if (old.mustChange) data.login.mustChange = true;
                else delete data.login.mustChange;
            }
            // `force` is only ever set by the server: keep the stored one and ignore what the app sends
            if (kind === 'clients' && !del && data.login) {
                if (prev?.data?.login?.force && prev.data.login.hash) data.login.force = true;
                else delete data.login.force;
            }
            if (kind === 'clients' && !del && data.login) delete data.login.hasPassword;
            // Only the verification itself can mark an email verified
            if (kind === 'clients' && !del) {
                if (prev?.data?.emailVerified) data.emailVerified = prev.data.emailVerified;
                else delete data.emailVerified;
                // `access` is decided here: new clients start pending, a changed address starts over, the rest keeps what it had
                const was = prev && !prev.deleted ? prev.data : null;
                const mail = (x) => String(x?.email ?? '').trim().toLowerCase();
                if (!was) data.access = initialAccess(data.email);
                else if (mail(was) !== mail(data) && was.access?.status !== 'rejected') data.access = initialAccess(data.email);
                else if (was.access) data.access = was.access;
                else delete data.access;
            }
            if (!del && (kind === 'clients' || (kind === 'settings' && id === 'trainer'))) cleanPhoto(data);
            return { put: { kind, id, data, deleted: del } };
        }
        const me = who.clientId;
        const live = prev && !prev.deleted ? prev.data : null;
        if (kind === 'clients') {
            if (id !== me || del || !live) return { reject: 'Not allowed' };
            const next = { ...live };
            for (const f of CLIENT_FIELDS) if (f in data) next[f] = data[f];
            if (!('photo' in data)) delete next.photo; // removed in the app
            // What the client fills in themselves (first sign-in or My profile)
            for (const k of ['callPhone', 'whatsapp'])
                if (k in data) {
                    const v = String(data[k] ?? '').trim().slice(0, 24);
                    const d = v.replace(/\D/g, '');
                    if (v && (d.length < 8 || d.length > 15 || /[^\d+\s()-]/.test(v))) return { reject: "That number doesn't look right." };
                    if (v) next[k] = v;
                    else delete next[k];
                }
            if ('address' in data) next.address = String(data.address ?? '').trim().slice(0, 300);
            if ('goal' in data) next.goal = String(data.goal ?? '').trim().slice(0, 140);
            if ('gender' in data) next.gender = ['female', 'male', 'unspecified'].includes(data.gender) ? data.gender : live.gender;
            if ('profileDone' in data) next.profileDone = live.profileDone ?? (data.profileDone ? new Date().toISOString() : undefined);
            for (const k of ['weightKg', 'goalWeightKg'])
                if (k in data && data[k] != null) {
                    const n = Number(data[k]);
                    next[k] = n >= 25 && n <= 300 ? Math.round(n * 10) / 10 : live[k];
                }
            if ('email' in data) {
                const e = String(data.email ?? '').trim().slice(0, 120);
                if (e && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e)) return { reject: "That email doesn't look right." };
                next.email = e;
                if (e.toLowerCase() !== String(live.email ?? '').trim().toLowerCase() && live.access?.status !== 'rejected') next.access = initialAccess(e);
            }
            return { put: { kind, id, data: cleanPhoto(next), deleted: false } };
        }
        if (kind === 'logs' || kind === 'weights') {
            if (live && live.clientId !== me) return { reject: 'Not allowed' };
            if (del) return live && (kind === 'weights' || live.loggedBy === 'client') ? { put: { kind, id, data: null, deleted: true } } : { reject: 'Not allowed' };
            if (data.clientId !== me) return { reject: 'Not allowed' };
            const next = kind === 'logs' ? { ...data, coachNote: live?.coachNote, loggedBy: live?.loggedBy ?? 'client' } : { ...data, by: live?.by ?? 'client' };
            return { put: { kind, id, data: next, deleted: false } };
        }
        if (kind === 'asks') {
            // A client asks for a session (new, pending), or takes back their own pending request
            if (del) return { reject: 'Not allowed' };
            if (live) {
                if (live.clientId !== me) return { reject: 'Not allowed' };
                if (live.status === 'pending' && data.status === 'withdrawn') return { put: { kind, id, data: { ...live, status: 'withdrawn', decidedAt: new Date().toISOString() }, deleted: false } };
                return { reject: 'Not allowed' };
            }
            if (data.clientId !== me) return { reject: 'Not allowed' };
            const reason = String(data.reason ?? '').replace(/\s+/g, ' ').trim().slice(0, 300);
            const times = (Array.isArray(data.times) ? data.times : [])
                .slice(0, 3)
                .filter((t) => typeof t === 'string' && Number.isFinite(Date.parse(t)) && Date.parse(t) > Date.now() - 600000 && Date.parse(t) < Date.now() + 180 * 864e5)
                .map((t) => new Date(t).toISOString());
            if (reason.length < 3) return { reject: 'Please say why you would like a session.' };
            if (!times.length) return { reject: 'Pick at least one time that suits you.' };
            const waiting = (await store.listKind('asks')).filter((r) => !r.deleted && r.data?.clientId === me && r.data?.status === 'pending').length;
            if (waiting >= 3) return { reject: 'You already have 3 requests waiting. Wait for an answer first.' };
            const me2 = (await store.getCached('clients', me))?.data;
            const dur = [30, 45, 60, 75, 90].includes(Number(data.durationMin)) ? Number(data.durationMin) : 60;
            const hours = (await store.getCached('settings', 'hours'))?.data;
            if (hours?.asks === 'inside' && times.some((t) => !fitsHoursTz(hours, t, dur, env.VINNER_TIMEZONE || 'Asia/Kolkata')))
                return { reject: "Pick times inside your coach's working hours." };
            return { put: { kind, id, data: { id, trainerId: me2?.trainerId ?? String(data.trainerId ?? ''), clientId: me, reason, times, durationMin: dur, at: new Date().toISOString(), status: 'pending' }, deleted: false } };
        }
        if (kind === 'sessions') {
            if (!live || live.clientId !== me || del) return { reject: 'Not allowed' };
            const next = { ...live };
            for (const f of SESSION_FIELDS) if (f in data) next[f] = data[f];
            if (data.request === undefined && 'request' in live && !('request' in data)) delete next.request;
            if (next.status !== live.status) {
                if (!(live.status === 'scheduled' && next.status === 'cancelled')) next.status = live.status;
                else Object.assign(next, { cancelledBy: 'client', seenByTrainer: false });
            }
            return { put: { kind, id, data: next, deleted: false } };
        }
        return { reject: 'Not allowed' };
    };

    /** Mark a client's email verified (if it's still their email) and update their calendar events. */
    const markVerified = async (cid, email, how) => {
        const rec = await store.get('clients', cid);
        const c = rec && !rec.deleted ? rec.data : null;
        if (!c || String(c.email ?? '').trim().toLowerCase() !== email) return false;
        await store.putMany([{ kind: 'clients', id: cid, data: { ...c, emailVerified: { email, at: new Date().toISOString(), how } }, deleted: false }], 'system');
        await store.audit(cid, 'email_verified', { email, how });
        void gcal.touch(new Set(), new Set([cid])).catch(() => null);
        return true;
    };

    /** A client's session request was booked or declined: a phone alert for them. */
    const tellAnswered = async (list) => {
        const t = await trainer();
        const first = String(t?.name ?? 'Your coach').split(' ')[0];
        const tz = env.VINNER_TIMEZONE || 'Asia/Kolkata';
        for (const a of list) {
            const s = a.sessionId ? (await store.get('sessions', a.sessionId))?.data : null;
            const when = s ? new Date(s.start).toLocaleString('en-IN', { timeZone: tz, weekday: 'short', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' }) : '';
            await push.send(`client:${a.clientId}`, {
                type: 'ask',
                title: a.status === 'approved' ? `${first} booked your session` : `${first} couldn't fit your request`,
                body: a.status === 'approved' ? `${when}${a.reply ? ` · “${String(a.reply).slice(0, 100)}”` : ''}` : a.reply ? `“${String(a.reply).slice(0, 120)}”` : 'Open Vinner to ask for another time.',
                tag: `vinner-ask-${a.id}`,
                url: '/',
                ttl: 86400,
            });
        }
    };

    /** Call alerts for sessions that just went live. Waits at most 6 s so the sync answer isn't held up. */
    const ringClients = async (list) => {
        let rang = 0;
        try {
            const t = await trainer();
            const first = String(t?.name ?? 'Your coach').split(' ')[0];
            const jobs = list.map(async (s) => {
                if (typeof s.clientId !== 'string') return;
                const started = Date.parse(s.startedAt ?? s.start ?? '') || Date.now();
                if (Date.now() - started > 10 * 60000) return; // an old session synced late: no ring
                const tpl = typeof s.templateId === 'string' ? (await store.get('templates', s.templateId))?.data : null;
                const r = await push.send(`client:${s.clientId}`, {
                    type: 'call',
                    title: `${first} is calling you`,
                    body: s.unplanned ? `${first} started an instant session. Tap to join.` : `Your ${tpl?.name ? `${tpl.name} ` : ''}session has started. Tap to join.`,
                    tag: 'vinner-call',
                    url: '/?answer=1',
                    sessionId: s.id,
                    ttl: 120,
                });
                rang += r.sent;
            });
            await Promise.race([Promise.allSettled(jobs), new Promise((res) => setTimeout(res, 6000))]);
        } catch (e) {
            log.warn?.('[vinner] call alerts failed:', e?.message ?? e);
        }
        return rang;
    };

    /** Phone alerts for new messages, to every client a message is for. */
    const alertNotes = async (list) => {
        let sent = 0;
        try {
            const first = String((await trainer())?.name ?? 'Your coach').split(' ')[0];
            const all = (await clientsList()).map((c) => c.id);
            const jobs = list.flatMap((a) => {
                const left = a.expiresAt ? Math.floor((Date.parse(a.expiresAt) - Date.now()) / 1000) : 86400;
                if (!(left > 0)) return []; // already over: no alert
                return (a.to === 'all' ? all : Array.isArray(a.to) ? a.to : [])
                    .filter((id) => typeof id === 'string')
                    .map(async (id) => {
                        const r = await push.send(`client:${id}`, {
                            type: 'note',
                            title: a.title ? `${first}: ${String(a.title).slice(0, 80)}` : `New message from ${first}`,
                            body: String(a.body ?? '').slice(0, 160),
                            tag: `vinner-note-${a.id}`,
                            url: '/',
                            ttl: Math.min(86400, left),
                        });
                        sent += r.sent;
                    });
            });
            await Promise.race([Promise.allSettled(jobs), new Promise((res) => setTimeout(res, 6000))]);
        } catch (e) {
            log.warn?.('[vinner] message alerts failed:', e?.message ?? e);
        }
        return sent;
    };

    const inner = async ({ method, path, query = {}, headers = {}, body, ip = '', ctx = {} }) => {
        try {
            if (path === '/api/health' && method === 'GET') return json(200, { ok: true, db: store.kind, records: await store.count(), rev: await store.rev() });

            if (path === '/api/public' && method === 'GET') {
                const t = await trainer();
                const theme = (await store.getCached('settings', 'theme'))?.data ?? null;
                const gst = gcal.configured ? await gcal.status().catch(() => null) : null;
                const plans = publicPlans((await store.getCached('settings', 'plans'))?.data);
                return json(200, { trainer: t, theme, ready: !!t, maintenance: maintOut(await maintenance()), calendar: !!(gst?.connected && gst.options.on && gst.options.inviteClients), plans, apps: await apps.publicInfo().catch(() => null) });
            }

            // Someone new picks a plan on the About page and asks to join. No sign-in; a few per hour per address.
            if (path === '/api/join' && method === 'POST') {
                const t = Date.now();
                const g = joinGuard.get(ip);
                if (g && t - g.since < 3600e3 && g.n >= 5) return json(429, { error: 'Too many requests from here. Please message the coach on WhatsApp instead.' });
                if (!g || t - g.since >= 3600e3) joinGuard.set(ip, { n: 1, since: t });
                else g.n += 1;
                if (joinGuard.size > 5000) joinGuard.clear();
                if (body?.website) return json(200, { ok: true }); // a bot filled the hidden field
                const plans = (await store.getCached('settings', 'plans'))?.data;
                if (!plans?.joinOn) return json(400, { error: 'Joining online is paused right now. Please message the coach.' });
                const custom = { on: true, ...(plans.custom ?? {}) };
                const plan =
                    body?.planId === 'custom'
                        ? custom.on
                            ? { id: 'custom', name: 'Custom plan', price: 0, billing: 'month' }
                            : null
                        : (plans.list ?? []).find((x) => x && x.visible && x.id === body?.planId);
                if (!plan) return json(400, { error: 'That plan is no longer available. Pick another one.' });
                if (typeof plan.spots === 'number' && plan.spots <= 0) return json(400, { error: 'That plan is full right now.' });
                const name = clip(body?.name, 80);
                const phone = clip(body?.phone, 24);
                const pd = phone.replace(/\D/g, '');
                if (name.length < 2) return json(400, { error: 'Please add your name.' });
                if (pd.length < 8 || pd.length > 15 || /[^\d+\s()-]/.test(phone)) return json(400, { error: "That mobile number doesn't look right." });
                const whatsapp = clip(body?.whatsapp, 24);
                if (whatsapp && (whatsapp.replace(/\D/g, '').length < 8 || /[^\d+\s()-]/.test(whatsapp))) return json(400, { error: "That WhatsApp number doesn't look right." });
                const email = clip(body?.email, 120).toLowerCase();
                if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return json(400, { error: "That email doesn't look right." });
                const times = Array.isArray(body?.times) ? body.times.slice(0, 8).map((x) => clip(x, 30)).filter(Boolean) : [];
                const id = `j-${randomSecret().replace(/[^a-z0-9]/gi, '').slice(0, 12)}`;
                const at = new Date().toISOString();
                const data = {
                    id,
                    planId: plan.id,
                    planName: clip(plan.name, 80),
                    price: Number(plan.price) || 0,
                    billing: plan.billing,
                    name,
                    phone,
                    ...(whatsapp ? { whatsapp } : {}),
                    ...(email ? { email } : {}),
                    goal: clip(body?.goal, 140),
                    level: clip(body?.level, 30),
                    times,
                    note: clip(body?.note, 600),
                    at,
                    status: 'new',
                };
                await store.putMany([{ kind: 'joins', id, data, deleted: false }], 'system');
                await store.audit('public', 'join_request', { plan: data.planName, name, ip });
                void push.send('admin', { type: 'join', title: `${name} wants to join`, body: `${data.planName} · ${phone}`, tag: `vinner-join-${id}`, url: '/' }).catch(() => null);
                return json(200, { ok: true });
            }

            if (path === '/api/perf/report' && method === 'POST') {
                const g = perfGuard.get(ip);
                const t = Date.now();
                if (g && t - g.since < 10 * 60000 && g.n >= 120) return json(429, { error: 'Too many reports.' });
                if (!g || t - g.since >= 10 * 60000) perfGuard.set(ip, { n: 1, since: t });
                else g.n += 1;
                if (perfGuard.size > 5000) perfGuard.clear();
                if (JSON.stringify(body ?? {}).length > 20000) return json(413, { error: 'Report too big.' });
                return json(200, { ok: perf.report(body) });
            }

            if (path === '/api/push/key' && method === 'GET') {
                const publicKey = await push.publicKey();
                return json(200, { publicKey, enabled: !!publicKey });
            }

            if (path === '/api/push/unsubscribe' && method === 'POST') {
                return json(200, { ok: await push.unsubscribe(String(body?.endpoint ?? '')) });
            }

            // A guest page view from the public pages: page family, browser and system family, hashed address. Always answers 200.
            if (path === '/api/visit' && method === 'POST') {
                if (typeof body?.page === 'string' && body.page) {
                    try {
                        await tracking.recordVisit({ page: body.page, ua: headers['user-agent'], ip });
                    } catch (e) {
                        log.warn?.('[vinner] could not record a visit:', e?.message ?? e);
                    }
                }
                return json(200, { ok: true });
            }

            if (path === '/api/auth/login' && method === 'POST') {
                const key = `${ip}|${String(body?.username ?? '').trim().toLowerCase()}`;
                const wait = guard.blocked(key);
                if (wait) {
                    void security.onLoginFailed(ip, body?.username).catch(() => 0);
                    return json(429, { error: `Too many attempts. Try again in ${Math.ceil(wait / 60)} min.` });
                }
                const r = checkLogin({ admin, tech, trainer: await trainer(), clients: await clientsList(), overrides: await credentials() }, body?.username, body?.password);
                if ('error' in r) {
                    guard.fail(key);
                    await store.audit(String(body?.username ?? '').slice(0, 60), 'login_failed', { ip });
                    void security.onLoginFailed(ip, body?.username).catch(() => 0);
                    return json(401, { error: r.error });
                }
                guard.clear(key);
                // Amit: the password alone opens nothing. A 6-digit code goes to VINNER_TECH_EMAIL and the session is issued when it comes back.
                if (r.session.k === 'tech') {
                    const to = String(env.VINNER_TECH_EMAIL || '').trim();
                    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(to)) {
                        await store.audit('tech', 'otp_mail_failed', { error: 'no technical admin email set' });
                        return json(503, { error: 'The sign-in code cannot be sent because no technical admin email is set up on the server.' });
                    }
                    const t = now();
                    const recent = (list) => (Array.isArray(list) ? list : []).filter((x) => t - x < 3600e3);
                    let cur = null;
                    try {
                        cur = JSON.parse((await store.getMeta('totp_cur')) || 'null');
                    } catch {
                        cur = null;
                    }
                    const sent = recent(cur?.sent);
                    if (sent.length && t - sent[sent.length - 1] < 60e3) return json(429, { error: 'A code was just sent. Wait a minute before asking again.' });
                    if (sent.length >= 5) return json(429, { error: 'Too many codes were sent. Try again in an hour.' });
                    const challenge = randomBytes(24).toString('hex');
                    const code = String(randomInt(0, 1000000)).padStart(6, '0');
                    const salt = await getSecret();
                    const ck = `totp_${sha(`${salt}:totp:${challenge}`)}`;
                    if (cur?.key) await store.setMeta(cur.key, JSON.stringify({ used: t })); // a newer code ends the older one
                    await store.setMeta(ck, JSON.stringify({ hash: sha(`${salt}:totp:${challenge}:${code}`), exp: t + 10 * 60e3, tries: 0, techVer: r.session.v }));
                    await store.setMeta(`${ck}_u`, JSON.stringify({ tries: 0 })); // single-use claim, counted in one statement
                    await store.setMeta('totp_cur', JSON.stringify({ key: ck, sent: [...sent, t] }));
                    const m = techOtpEmail({ base: publicBase(), name: 'Amit', code, device: deviceOf(headers['user-agent']) });
                    try {
                        await mail(to, m.subject, m.html, m.text);
                    } catch (e) {
                        log.warn?.('[vinner] admin sign-in code email failed:', e?.message ?? e);
                        await store.setMeta(ck, JSON.stringify({ used: t }));
                        await store.audit('tech', 'otp_mail_failed', { error: String(e?.message ?? e).slice(0, 120) });
                        return json(503, { error: 'The sign-in code could not be emailed. Try again in a minute.' });
                    }
                    await store.audit('tech', 'tech_otp_sent', { ip });
                    const at = to.indexOf('@');
                    return json(200, { otpRequired: true, challenge, hint: `${to.slice(0, 1)}***${to.slice(at)}`, minutes: 10 });
                }
                const me = r.session.k === 'client' ? (await store.getCached('clients', r.session.c))?.data : null;
                if (me) {
                    const st = accessStatus(me);
                    if (st === 'rejected') return json(403, { error: 'Your account was not approved. Please contact your coach.', code: 'rejected' });
                    if (st === 'pending' && requireVerified(env) && !isGmail(me.email)) return json(403, { error: 'Your account is waiting for approval from your coach. You can sign in once it is approved.', code: 'pending_approval' });
                }
                await store.audit(r.session.k === 'client' ? r.session.c : r.session.k, 'login', { ip });
                await tracking.recordLogin(r.session.k === 'client' ? `client:${r.session.c}` : r.session.k, { ua: headers['user-agent'], ip }).catch(() => 0);
                if (r.session.k !== 'client') void security.onAdminLogin(r.session.k, ip).catch(() => 0);
                // mustChange is advisory: the app asks for a new password at once, but the server does not block other calls until it is changed
                const mustChange = !!me?.login?.mustChange;
                const out = await sessionOut(r.session, headers, body?.remember !== false);
                const forced = !!me?.login?.force || (r.session.k === 'admin' && !!(await credentials()).admin?.force);
                return json(200, { ...out.body, empty: (await store.count()) === 0, tabsOff: r.session.k === 'admin' ? await tabsOff() : [], ...(mustChange || forced ? { mustChange: true } : {}), ...(forced ? { force: true } : {}), ...(me ? { access: publicAccess(me) } : {}) }, out.cookies);
            }

            // Second step of Amit's sign-in: the emailed code. 5 tries, 10 minutes, single use.
            if (path === '/api/auth/login/otp' && method === 'POST') {
                const bad = json(400, { error: 'That code is not right or has expired. Sign in again to get a new one.' });
                const gk = `otp|${ip}`;
                const wait = guard.blocked(gk);
                if (wait) return json(429, { error: `Too many attempts. Try again in ${Math.ceil(wait / 60)} min.` });
                const challenge = String(body?.challenge ?? '');
                const code = String(body?.code ?? '').replace(/\s/g, '');
                if (!/^[0-9a-f]{48}$/.test(challenge) || !/^\d{6}$/.test(code)) {
                    guard.fail(gk);
                    return bad;
                }
                const salt = await getSecret();
                const ck = `totp_${sha(`${salt}:totp:${challenge}`)}`;
                let rec = null;
                try {
                    rec = JSON.parse((await store.getMeta(ck)) || 'null');
                } catch {
                    rec = null;
                }
                if (!rec || !rec.hash || rec.used || now() > rec.exp || rec.tries >= 5) {
                    guard.fail(gk);
                    return bad;
                }
                // Every guess is counted first, in one database statement, so guesses sent together cannot beat the 5-try limit
                const n = (await store.bumpTries(ck)) ?? 99;
                if (n > 5 || !same(sha(`${salt}:totp:${challenge}:${code}`), rec.hash)) {
                    guard.fail(gk);
                    await store.audit('tech', 'otp_failed', { ip });
                    void security.onLoginFailed(ip, tech.username).catch(() => 0);
                    return bad;
                }
                const ver = techVer(tech, (await credentials()).tech);
                if (rec.techVer !== ver || (await store.bumpTries(`${ck}_u`)) !== 1) {
                    guard.fail(gk);
                    return bad;
                }
                await store.setMeta(ck, JSON.stringify({ used: now() }));
                guard.clear(gk);
                await store.audit('tech', 'login', { ip });
                await tracking.recordLogin('tech', { ua: headers['user-agent'], ip }).catch(() => 0);
                void security.onAdminLogin('tech', ip).catch(() => 0);
                const out = await sessionOut({ ...newSession('tech', ver, undefined, { days: 1 }), otp: true }, headers, body?.remember !== false);
                return json(200, { ...out.body, empty: (await store.count()) === 0, tabsOff: [] }, out.cookies);
            }

            // A client opens the invite link and types the temporary password. One use, 5 tries, and every failure reads the same.
            if (path === '/api/auth/invite/redeem' && method === 'POST') {
                const bad = json(400, { error: 'This link is not valid any more. Ask your coach for a new one.' });
                const gk = `iv|${ip}`;
                const wait = guard.blocked(gk);
                if (wait) return json(429, { error: `Too many attempts. Try again in ${Math.ceil(wait / 60)} min.` });
                const token = String(body?.token ?? '');
                if (!/^[0-9a-f]{64}$/.test(token)) {
                    guard.fail(gk);
                    return bad;
                }
                const ik = await invKey(token);
                const rec = await readMeta(ik);
                if (!rec || !rec.cid || rec.used || now() > rec.exp) {
                    guard.fail(gk);
                    return bad;
                }
                // Every attempt is counted first, in one database statement, so attempts sent together cannot beat the limit
                if (((await store.bumpTries(ik)) ?? 99) > 5) {
                    guard.fail(gk);
                    return bad;
                }
                const crec = await store.get('clients', String(rec.cid));
                const c = crec && !crec.deleted ? crec.data : null;
                if (!c?.login?.hash || !verifySecret(String(body?.password ?? '').slice(0, 128), { override: c.login, envPassword: '' })) {
                    guard.fail(gk);
                    return bad;
                }
                if ((await store.bumpTries(`invc_${ik.slice(4)}`)) !== 1) {
                    guard.fail(gk);
                    return bad;
                }
                await store.setMeta(ik, JSON.stringify({ used: now() }));
                if (accessStatus(c) === 'rejected') return bad;
                if (accessStatus(c) === 'pending' && requireVerified(env) && !isGmail(c.email)) return json(403, { error: 'Your account is waiting for approval from your coach. You can sign in once it is approved.', code: 'pending_approval' });
                guard.clear(gk);
                await store.audit(c.id, 'invite_used', { id: c.id, name: c.name });
                await tracking.recordLogin(`client:${c.id}`, { ua: headers['user-agent'], ip }).catch(() => 0);
                const out = await sessionOut(newSession('client', clientVer(c.login), c.id), headers, true);
                return json(200, { ...out.body, empty: (await store.count()) === 0, tabsOff: [], mustChange: true, forceChange: true, access: publicAccess(c) }, out.cookies);
            }
            // Forgotten password: a 6-digit code by email. Public; the answer never says whether the account exists.
            if (path === '/api/auth/reset/request' && method === 'POST') {
                const t = now();
                const recent = (list) => (list ?? []).filter((x) => t - x < 3600e3);
                const hits = recent(resetIp.get(ip));
                if (hits.length >= 10) return json(429, { error: 'Too many requests from here. Try again in a while.' });
                resetIp.set(ip, [...hits, t]);
                if (resetIp.size > 5000) resetIp.clear();
                const same200 = json(200, { ok: true, message: 'If that account has an email on file, a code is on its way. It works for 10 minutes.' });
                const u = String(body?.username ?? '').trim().toLowerCase().slice(0, 120);
                if (!u) return same200;
                const acct = await findAccount(u);
                const identity = acct?.identity ?? `unknown:${u}`;
                const key = `reset_${sha(identity)}`;
                let rec = null;
                if (acct) {
                    try {
                        rec = JSON.parse((await store.getMeta(key)) || 'null');
                    } catch {
                        rec = null;
                    }
                }
                const sent = recent(acct ? rec?.sent : resetLoose.get(identity));
                if (sent.length && t - sent[sent.length - 1] < 60e3) return json(429, { error: 'A code was just sent. Wait a minute before asking again.' });
                if (sent.length >= 5) return json(429, { error: 'Too many codes for this account. Try again in an hour.' });
                if (!acct) {
                    resetLoose.set(identity, [...sent, t]);
                    if (resetLoose.size > 5000) resetLoose.clear();
                    return same200;
                }
                const code = String(randomInt(0, 1000000)).padStart(6, '0');
                // The same email also carries a one-time link (random token, stored only as a hash). Its address comes
                // from VINNER_PUBLIC_URL, never from the request. A new request ends the older link.
                const base = String(env.VINNER_PUBLIC_URL || '').trim().replace(/\/+$/, '');
                const token = /^https?:\/\/[^\s"'<>]+$/i.test(base) ? randomBytes(32).toString('hex') : '';
                if (rec?.link) await store.setMeta(rec.link, JSON.stringify({ used: t }));
                const link = token ? `rl_${sha(`${await getSecret()}:rl:${token}`)}` : '';
                if (link) await store.setMeta(link, JSON.stringify({ identity, exp: t + 10 * 60e3, tries: 0 }));
                await store.setMeta(key, JSON.stringify({ hash: sha(`${await getSecret()}:${identity}:${code}`), exp: t + 10 * 60e3, tries: 0, sent: [...sent, t], ...(link ? { link } : {}) }));
                await store.audit(identity, 'reset_requested', { ip, emailOnFile: !!acct.email });
                if (acct.email) {
                    const nm = acct.kind === 'client' ? (await store.get('clients', acct.clientId))?.data?.name : acct.kind === 'admin' ? (await trainer())?.name : '';
                    const m = resetEmail({ base, name: nm, code, link: token ? `${base}/#reset=${token}` : '' });
                    try {
                        await mail(acct.email, m.subject, m.html, m.text);
                    } catch (e) {
                        log.warn?.('[vinner] password reset email failed:', e?.message ?? e);
                        await store.audit(identity, 'reset_mail_failed', { error: String(e?.message ?? e).slice(0, 120) });
                    }
                }
                return same200;
            }
            if (path === '/api/auth/reset/confirm' && method === 'POST') {
                const bad = json(400, { error: 'That code is not right or has expired. Ask for a new one.' });
                const u = String(body?.username ?? '').trim().toLowerCase().slice(0, 120);
                const code = String(body?.code ?? '').replace(/\s/g, '');
                const pw = String(body?.newPassword ?? '');
                const gk = `rc|${ip}`;
                const wait = guard.blocked(gk);
                if (wait) return json(429, { error: `Too many attempts. Try again in ${Math.ceil(wait / 60)} min.` });
                if (pw.length < 8 || pw.length > 128) return json(400, { error: 'Use a new password of 8 to 128 characters.' });
                // The link from the email: a one-time token instead of username + code
                const tok = String(body?.token ?? '');
                if (tok) {
                    const lk = /^[0-9a-f]{64}$/.test(tok) ? `rl_${sha(`${await getSecret()}:rl:${tok}`)}` : '';
                    let lr = null;
                    try {
                        lr = lk ? JSON.parse((await store.getMeta(lk)) || 'null') : null;
                    } catch {
                        lr = null;
                    }
                    if (!lr || !lr.identity || lr.used || now() > lr.exp) {
                        guard.fail(gk);
                        return bad;
                    }
                    // Only the first of several simultaneous uses gets through (one database statement counts them)
                    if ((await store.bumpTries(lk)) !== 1) {
                        guard.fail(gk);
                        return bad;
                    }
                    await store.setMeta(lk, JSON.stringify({ used: now() }));
                    let la = null;
                    if (lr.identity === 'admin' || lr.identity === 'tech') la = { identity: lr.identity, kind: lr.identity };
                    else {
                        const cr = await store.get('clients', String(lr.identity).replace(/^client:/, ''));
                        if (cr && !cr.deleted && cr.data?.login?.hash) la = { identity: lr.identity, kind: 'client', clientId: cr.data.id ?? cr.id };
                    }
                    if (!la) return bad;
                    const ok = `reset_${sha(la.identity)}`;
                    let or = null;
                    try {
                        or = JSON.parse((await store.getMeta(ok)) || 'null');
                    } catch {
                        or = null;
                    }
                    await store.setMeta(ok, JSON.stringify({ sent: or?.sent ?? [], used: now() })); // the emailed code stops working too
                    await setPassword(la, pw);
                    await store.audit(la.identity, 'password_reset', { role: la.kind, how: 'link' });
                    return json(200, { ok: true, message: 'Password changed. Sign in with your new password.' });
                }
                const acct = u ? await findAccount(u) : null;
                if (!acct) {
                    guard.fail(gk);
                    return bad;
                }
                const key = `reset_${sha(acct.identity)}`;
                let rec = null;
                try {
                    rec = JSON.parse((await store.getMeta(key)) || 'null');
                } catch {
                    rec = null;
                }
                if (!rec || !rec.hash || now() > rec.exp || rec.tries >= 5) {
                    guard.fail(gk);
                    return bad;
                }
                // Every guess is counted first, in one database statement, so guesses sent together cannot beat the 5-try limit
                if (((await store.bumpTries(key)) ?? 99) > 5 || sha(`${await getSecret()}:${acct.identity}:${code}`) !== rec.hash) {
                    guard.fail(gk);
                    return bad;
                }
                await store.setMeta(key, JSON.stringify({ sent: rec.sent ?? [], used: now() })); // single use
                if (rec.link) await store.setMeta(rec.link, JSON.stringify({ used: now() })); // and the emailed link stops working too
                await setPassword(acct, pw);
                await store.audit(acct.identity, 'password_reset', { role: acct.kind });
                return json(200, { ok: true, message: 'Password changed. Sign in with your new password.' });
            }

            // Google sends Navin's browser back here (no sign-in header): the signed state proves it's our request
            if (path === '/api/google/callback' && method === 'GET') {
                let origin = '';
                try {
                    origin = gcal.originOf(query.state);
                    if (!/^https?:\/\/[\w.:[\]-]+$/.test(origin)) origin = '';
                } catch {
                    origin = '';
                }
                const home = env.VINNER_PUBLIC_URL || origin || '/';
                if (gcal.isVerifyState(query.state)) {
                    const back = (q) => ({ status: 302, redirect: `${home.replace(/\/+$/, '')}/?verify=${q}` });
                    if (query.error) return back(`error&msg=${encodeURIComponent('You stopped the Google sign-in.')}`);
                    const v = await gcal.verifyCallback({ code: query.code, state: query.state });
                    if (!v.ok) return back(`error&msg=${encodeURIComponent(v.error ?? 'Something went wrong.')}`);
                    const ok = await markVerified(v.clientId, v.email, 'google');
                    return back(ok ? 'ok' : `error&msg=${encodeURIComponent('Your email changed meanwhile. Try again.')}`);
                }
                if (query.error) return { status: 302, redirect: `${home.replace(/\/+$/, '')}/?gcal=error&msg=${encodeURIComponent(query.error === 'access_denied' ? 'You did not allow calendar access.' : String(query.error))}` };
                const r = await gcal.callback({ code: query.code, state: query.state });
                if (r.ok) void gcal.syncAll().catch(() => null);
                return { status: 302, redirect: `${home.replace(/\/+$/, '')}/?gcal=${r.ok ? 'connected' : 'error'}${r.error ? `&msg=${encodeURIComponent(r.error)}` : ''}` };
            }

            // The published Android app (anyone may download it: it holds no secrets, only this site's address)
            if (path === '/api/apps/get/android' && method === 'GET') {
                try {
                    const s = await apps.settings();
                    if (!s.published) return json(404, { error: 'No Android app published yet.' });
                    return fileOf(await apps.file(s.published.buildId, s.published.key), `${slugName(s.name)}-${s.published.version}.apk`);
                } catch (e) {
                    return json(e.status || 500, { error: e.message });
                }
            }
            // A test download link Amit shared (signed, 7 days)
            if (path === '/api/apps/file' && method === 'GET') {
                const p = readToken(await getSecret(), String(query.t ?? ''));
                if (!p || p.k !== 'appdl') return json(403, { error: 'This download link has expired. Ask for a new one.' });
                try {
                    const fl = await apps.file(p.b, p.a);
                    return fileOf(fl, fl.name);
                } catch (e) {
                    return json(e.status || 500, { error: e.message });
                }
            }

            // The build workflow tells Vinner an Android build succeeded: one email to the office. Shared secret only; it can do nothing else.
            if (path === '/api/apps/built' && method === 'POST') {
                const secret = String(env.VINNER_BUILD_NOTIFY_SECRET || '');
                if (secret.length < 16) return json(503, { error: 'Build notifications are not set up on the server.' });
                if (!hitsOk(`built|${ip || '?'}`, 30) || !hitsOk('built|all', 60)) return json(429, { error: 'Too many requests.' });
                const auth = String(headers.authorization || headers.Authorization || '');
                if (!auth.startsWith('Bearer ') || !same(auth.slice(7), secret)) return json(401, { error: 'Not allowed.' });
                try {
                    const id = String(body?.build_id ?? '').slice(0, 60);
                    const rec = (await apps.builds()).find((x) => x.id === id);
                    if (!rec) return json(404, { error: 'Unknown build.' });
                    if (rec.mailedAt) return json(200, { ok: true, duplicate: true });
                    const b = await apps.announce({ buildId: id, runId: body?.run_id });
                    const a = b.artifacts?.find((x) => x.kind === 'apk');
                    if (!a) return json(200, { ok: true, skipped: 'no apk in this build' });
                    const to = officeEmail();
                    if (!to) return json(503, { error: 'No office email is set up on the server.' });
                    await sendApkMail({ b, a, to, by: 'system', how: 'build finished' });
                    await apps.patch(id, { mailedAt: new Date(now()).toISOString() });
                    return json(200, { ok: true, sent: true });
                } catch (e) {
                    return json(e.status && e.status < 500 && e.status !== 429 ? e.status : 502, { error: e.message });
                }
            }

            // Call signaling over HTTP. Open to guests; a token (when sent) says who may start sessions or join rooms.
            if (path.startsWith('/api/signal/')) {
                const hasAuth = !!(headers.authorization || headers.Authorization);
                const sw = hasAuth ? await whoIs(headers) : null;
                const auth = { staff: sw?.kind === 'admin', clientId: sw?.kind === 'client' ? sw.clientId : '', ip: ip || '?', label: sw ? userOf(sw) : 'guest', peerKey: String((method === 'GET' ? query.key : body?.key) ?? '') };
                try {
                    if (path === '/api/signal/send' && method === 'POST') {
                        const t = Date.now();
                        const g = signalGuard.get(ip);
                        if (g && t - g.since < 60000 && g.n >= 900) return json(429, { error: 'Too many call messages. Wait a moment.' });
                        if (!g || t - g.since >= 60000) signalGuard.set(ip, { n: 1, since: t });
                        else g.n += 1;
                        if (signalGuard.size > 5000) signalGuard.clear();
                        const msgs = Array.isArray(body?.msgs) ? body.msgs : [];
                        if (msgs.length > SIGNAL_LIMITS.maxMsgs) return json(413, { error: 'Too many messages at once.' });
                        if (msgs.some((m) => JSON.stringify(m ?? null).length > SIGNAL_LIMITS.maxMsgBytes)) return json(413, { error: 'Message too big.' });
                        if (!(await signal.handle(String(body?.peerId ?? ''), auth, msgs))) return json(403, { error: 'This call connection belongs to another browser.' });
                        return json(200, { ok: true });
                    }
                    if (path === '/api/signal/poll' && method === 'GET') {
                        const t = Date.now();
                        const g = pollGuard.get(ip);
                        if (g && t - g.since < 60000 && g.n >= 600) return json(429, { error: 'Too many call polls. Wait a moment.' });
                        if (!g || t - g.since >= 60000) pollGuard.set(ip, { n: 1, since: t });
                        else g.n += 1;
                        if (pollGuard.size > 5000) pollGuard.clear();
                        const r = await signal.poll(String(query.peer ?? ''), auth, Math.max(0, Number(query.after) || 0), Math.min(20000, Math.max(0, Number(query.wait) || 0)));
                        if (!r) return json(403, { error: 'This call connection belongs to another browser.' });
                        return json(200, r);
                    }
                    if (path === '/api/signal/leave' && method === 'POST') {
                        if (!(await signal.leave(String(body?.peerId ?? ''), String(body?.key ?? '')))) return json(403, { error: 'This call connection belongs to another browser.' });
                        return json(200, { ok: true });
                    }
                } catch (e) {
                    log.error?.('[vinner] signaling error:', e);
                    return json(503, { error: 'The call server is busy. Trying again.' });
                }
                return json(404, { error: 'Not found' });
            }

            // Sign out: ends this session on the server (a copy of it cannot be used again) and clears the cookie
            if (path === '/api/auth/logout' && method === 'POST') {
                const w = await whoIs(headers);
                if (w?.via === 'cookie' && !csrfOk(headers)) return json(403, { error: 'Blocked: this request did not come from the Vinner app.' });
                if (w?.p?.sid) await store.setMeta(sessKey(String(w.p.sid)), JSON.stringify({ revoked: now() }));
                if (w) await store.audit(actor(w), 'logout', {});
                return json(200, { ok: true }, clearCookies({ secure: secureFor(headers) }));
            }

            const who = await whoIs(headers);
            if (!who) return json(401, { error: 'Please sign in again.' }, headers.cookie && !headers.authorization ? clearCookies({ secure: secureFor(headers) }) : undefined);
            if (who.via === 'cookie' && method !== 'GET' && !csrfOk(headers)) return json(403, { error: 'Blocked: this request did not come from the Vinner app.' });
            // Force gate: a password flagged "must change" may only change it (or ask who it is) until it is done
            if (who.force && path !== '/api/auth/password' && path !== '/api/auth/me') return json(403, { error: 'Please choose a new password first.', code: 'password_change_required' });
            // Last active (saved at most every 5 minutes): page loads and changes only, never the quiet polling
            if ((method === 'GET' && (path === '/api/auth/me' || path === '/api/state')) || (method !== 'GET' && !path.startsWith('/api/push/') && path !== '/api/perf/report' && !path.startsWith('/api/signal/')))
                await tracking.touch(userOf(who)).catch(() => 0);
            // Tabs Amit switched off for Navin: their API routes answer 403 (his session stays valid)
            if (who.kind === 'admin' && !who.tech) {
                const tab = tabForRequest(method, path);
                if (tab && (await tabsOff()).includes(tab)) return json(403, { error: 'Amit turned this off for you.', code: 'tab_disabled' });
            }
            // sliding: activity keeps the session going (never Amit's, which ends one day after sign-in)
            if (!who.tech && Date.now() - (who.p.ren ?? who.p.iat ?? 0) > Math.min(RENEW_AFTER_MS, (await validityMs(who.p.k)) / 2)) ctx.renew = who.p;

            // Verification (only when VINNER_REQUIRE_VERIFIED is on): a pending client may only verify their email
            if (who.kind === 'client' && who.acc === 'pending' && requireVerified(env) && !path.startsWith('/api/auth/') && !path.startsWith('/api/verify/') && path !== '/api/health' && path !== '/api/public')
                return json(403, who.gmail ? { error: 'Confirm your Gmail address first.', code: 'verification_required' } : { error: 'Your account is waiting for approval from your coach.', code: 'pending_approval' });

            // Maintenance: clients wait; the admin keeps working
            if (who.kind === 'client' && path !== '/api/auth/me') {
                const m = await maintenance();
                if (maintActive(m)) return json(503, { error: m.message || 'Vinner is under maintenance. Please try again soon.', maintenance: maintOut(m) });
            }

            // Phone apps: Amit builds them on GitHub Actions / GitLab CI and hands them out
            if (path.startsWith('/api/apps')) {
                if (!who.tech) return json(403, { error: 'Only the technical admin builds the apps.' });
                try {
                    if (path === '/api/apps' && method === 'GET') {
                        const list = query.refresh === '0' ? await apps.builds() : await apps.refresh();
                        return json(200, { provider: apps.provider, missing: apps.missing, target: apps.target, connection: await apps.connection(query.check === '1'), settings: await apps.settings(), builds: list, publicUrl: env.VINNER_PUBLIC_URL || '', mail: { ready: !!sendMail || (await gcal.canMail().catch(() => false)), office: officeEmail(), auto: String(env.VINNER_BUILD_NOTIFY_SECRET || '').length >= 16 } });
                    }
                    if (path === '/api/apps/settings' && method === 'POST') {
                        const s = await apps.saveSettings(body ?? {});
                        await store.audit(actor(who), 'app_settings', { name: s.name, appId: s.appId, version: s.version, url: s.url });
                        return json(200, { settings: s });
                    }
                    if (path === '/api/apps/build' && method === 'POST') {
                        const b = await apps.start({ platforms: body?.platforms, notes: body?.notes, by: actor(who) });
                        await store.audit(actor(who), 'app_build', { id: b.id, platforms: b.platforms, version: b.version, build: b.build });
                        return json(200, { build: b });
                    }
                    if (path === '/api/apps/email' && method === 'POST') {
                        if (!apps.provider) return json(400, { error: 'The app build service is not connected: VINNER_GITHUB_TOKEN is missing, so the server cannot fetch the APK for the link.', code: 'no_token' });
                        const list = await apps.builds();
                        const pick = body?.buildId ? list.filter((x) => x.id === String(body.buildId)) : list;
                        const hit = latestApk(pick);
                        if (!hit) return json(404, { error: 'There is no finished Android APK to send yet. Build one first.', code: 'no_apk' });
                        const raw = String(body?.to ?? '').trim();
                        const to = raw || officeEmail();
                        if (!EMAIL_RE.test(to) || to.length > 120) return json(400, { error: raw ? 'That email address does not look right.' : 'No office email is set up on the server. Type an address.' });
                        if (!hitsOk('apkmail|all', 10) || !hitsOk(`apkmail|${to.toLowerCase()}`, 5)) return json(429, { error: 'Too many app emails. Try again in an hour.' });
                        await sendApkMail({ ...hit, to, by: actor(who), how: 'manual' });
                        return json(200, { sent: true, to, build: hit.b.build, version: hit.b.version });
                    }
                    if (path === '/api/apps/cancel' && method === 'POST') return json(200, { build: await apps.cancel(String(body?.id ?? '')) });
                    if (path === '/api/apps/publish' && method === 'POST') {
                        const s = await apps.publish({ buildId: body?.buildId, key: body?.key, iosLink: body?.iosLink });
                        await store.audit(actor(who), 'app_publish', { android: s.published ? `${s.published.version} (${s.published.build})` : null, ios: s.iosLink || null });
                        return json(200, { settings: s });
                    }
                    if (path === '/api/apps/link' && method === 'POST') {
                        const b = (await apps.builds()).find((x) => x.id === body?.buildId);
                        if (!b?.artifacts?.some((x) => x.key === body?.key)) return json(404, { error: 'That file is not available.' });
                        const exp = Date.now() + 7 * 864e5;
                        const t = signToken(await getSecret(), { k: 'appdl', b: b.id, a: String(body.key), exp });
                        return json(200, { url: `/api/apps/file?t=${encodeURIComponent(t)}`, expiresAt: new Date(exp).toISOString() });
                    }
                } catch (e) {
                    return json(e.status || 500, { error: e.message });
                }
                return json(404, { error: 'Not found' });
            }

            if (path === '/api/perf' && method === 'GET') {
                if (!staff(who)) return json(403, { error: 'Only the admins can see this.' });
                return json(200, await perf.summary(String(query.month ?? monthOf(Date.now()))));
            }
            // A signed-in client opening a meet link: a short proof of who they are, sent with their request to join
            if (path === '/api/meet/ticket' && method === 'POST') {
                if (who.kind !== 'client') return json(403, { error: 'Only signed-in clients get a meet ticket.' });
                const c = (await store.get('clients', who.clientId))?.data;
                if (!c) return json(404, { error: 'Client not found.' });
                const ticket = signToken(await getSecret(), { k: 'meet', c: who.clientId, exp: Date.now() + 12 * 3600e3 });
                return json(200, { ticket, clientId: who.clientId, name: String(c.name ?? ''), phone: String(c.phone ?? ''), email: String(c.email ?? '') });
            }
            // Navin's device checks a meet ticket, so a client who joins with the link shows as that client, not a guest
            if (path === '/api/meet/check' && method === 'POST') {
                if (who.kind !== 'admin') return json(403, { error: 'Only the coach checks meet tickets.' });
                const p = readToken(await getSecret(), String(body?.ticket ?? ''));
                if (!p || p.k !== 'meet' || !p.c || !(Number(p.exp) > Date.now())) return json(200, { ok: false });
                const rec = await store.get('clients', String(p.c));
                if (!rec || rec.deleted || !rec.data) return json(200, { ok: false });
                return json(200, { ok: true, clientId: String(p.c), name: String(rec.data.name ?? '') });
            }
            // Navin confirms a client's email himself (he checked it with them), while email sending isn't set up
            if (path === '/api/verify/coach' && method === 'POST') {
                if (who.kind !== 'admin') return json(403, { error: 'Only the coach can confirm a client email.' });
                const cid = String(body?.clientId ?? '');
                const rec = await store.get('clients', cid);
                const c = rec && !rec.deleted ? rec.data : null;
                if (!c) return json(404, { error: 'Client not found.' });
                const email = String(c.email ?? '').trim().toLowerCase();
                if (body?.off) {
                    const { emailVerified: _v, ...rest } = c;
                    await store.putMany([{ kind: 'clients', id: cid, data: rest, deleted: false }], 'system');
                    await store.audit(actor(who), 'email_unverified', { client: cid, email });
                    void gcal.touch(new Set(), new Set([cid])).catch(() => null);
                    return json(200, { verified: false });
                }
                if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return json(400, { error: 'Add a valid email for this client first.' });
                if (!isGmail(email)) return json(400, { error: 'Only Gmail addresses are marked verified. For any other address, use Approve in the approval list.' });
                await markVerified(cid, email, 'coach');
                return json(200, { verified: true });
            }
            if (path.startsWith('/api/verify/')) {
                if (who.kind !== 'client') return json(403, { error: 'Only clients verify their own email.' });
                const cid = who.clientId;
                const c = (await store.get('clients', cid))?.data;
                const email = String(c?.email ?? '').trim().toLowerCase();
                if (path === '/api/verify/status' && method === 'GET')
                    return json(200, { email, verified: emailVerified(c), at: c?.emailVerified?.at ?? null, google: gcal.configured, code: isGmail(email) && (await gcal.canMail().catch(() => false)), access: publicAccess(c) });
                if (!email) return json(400, { error: 'Add your email first.' });
                if (emailVerified(c)) return json(200, { verified: true });
                if (path === '/api/verify/google' && method === 'POST') {
                    if (!gcal.configured) return json(400, { error: 'Google sign-in is not set up yet. Ask your coach.' });
                    const origin = String(body?.origin ?? '');
                    if (!/^https?:\/\/[\w.:[\]-]+$/.test(origin)) return json(400, { error: 'Missing the app address.' });
                    return json(200, { url: await gcal.verifyUrl(origin, cid, email) });
                }
                // Codes are for Gmail only and are tracked per address, not per client
                if (!isGmail(email)) return json(400, { error: `Codes are only sent to Gmail addresses. ${String((await trainer())?.name ?? 'Your coach').split(' ')[0]} will approve your email instead.` });
                const key = `otp_${sha(email)}`;
                let st = {};
                try {
                    st = JSON.parse((await store.getMeta(key)) || '{}') || {};
                } catch {
                    st = {};
                }
                const t = now();
                if (path === '/api/verify/code/send' && method === 'POST') {
                    const sent = (st.sent ?? []).filter((x) => t - x < 3600e3);
                    if (sent.length && t - sent[sent.length - 1] < 60000) return json(429, { error: `A code was just sent. Wait ${Math.ceil((60000 - (t - sent[sent.length - 1])) / 1000)} seconds before asking again.`, retryAfter: Math.ceil((60000 - (t - sent[sent.length - 1])) / 1000) });
                    if (sent.length >= 5) return json(429, { error: 'Too many codes for this address this hour. Try again later.' });
                    const code = String(randomInt(0, 1000000)).padStart(6, '0');
                    const tr = await trainer();
                    const coach = String(tr?.name ?? 'your coach');
                    const m = verifyEmail({ base: publicBase(), name: c.name, email, coach, code });
                    try {
                        await mail(email, m.subject, m.html, m.text);
                    } catch (e) {
                        await store.audit(cid, 'email_failed', { kind: 'otp', client: cid, error: String(e?.message ?? e).slice(0, 120) });
                        return json(e?.code === 'no_mail' ? 400 : 502, { error: e?.code === 'no_mail' ? `Codes by email aren't set up yet. Use Verify with Google, or ask ${coach.split(' ')[0]}.` : `Couldn't send the email (${e?.message ?? e}).` });
                    }
                    await store.setMeta(key, JSON.stringify({ hash: sha(`${await getSecret()}:${email}:${code}`), exp: t + 10 * 60000, tries: 0, sent: [...sent, t] }));
                    await store.audit(cid, 'otp_sent', { client: cid, email });
                    await store.audit(cid, 'email_sent', { kind: 'otp', client: cid, to_domain: email.split('@')[1] });
                    return json(200, { sent: true, to: email, expiresInSec: 600 });
                }
                if (path === '/api/verify/code/check' && method === 'POST') {
                    const code = String(body?.code ?? '').replace(/\D/g, '');
                    if (!st.hash || t > st.exp) return json(400, { error: 'That code has expired. Send a new one.' });
                    const tries = (await store.bumpTries(key)) ?? (st.tries ?? 0) + 1; // every guess is counted first, in one database statement, so guesses sent together cannot beat the limit
                    if (tries > 5) return json(429, { error: 'Too many wrong codes. Send a new one.', locked: true });
                    if (sha(`${await getSecret()}:${email}:${code}`) !== st.hash) {
                        await store.audit(cid, 'otp_failed', { client: cid, tries });
                        if (tries >= 5) {
                            await store.audit(cid, 'otp_locked', { client: cid, email });
                            return json(429, { error: 'Too many wrong codes. Send a new one.', locked: true });
                        }
                        return json(400, { error: `That code is wrong. ${5 - tries} tries left.` });
                    }
                    await store.setMeta(key, JSON.stringify({ sent: st.sent ?? [], used: t })); // single use
                    await markVerified(cid, email, 'code');
                    return json(200, { verified: true });
                }
                return json(404, { error: 'Not found' });
            }

            // Approval list: Navin and Amit both decide (clients get 403)
            if (path.startsWith('/api/approvals')) {
                if (!staff(who)) return json(403, { error: 'Only the admins can see the approval list.' });
                const order = { pending: 0, rejected: 1, approved: 2, verified: 3 };
                if (path === '/api/approvals' && method === 'GET') {
                    const items = (await clientsList())
                        .filter((c) => !c.deleted)
                        .map((c) => ({
                            id: c.id,
                            name: String(c.name ?? ''),
                            email: String(c.email ?? ''),
                            phone: String(c.phone ?? ''),
                            status: accessStatus(c),
                            how: c.access?.how ?? 'existing',
                            at: c.access?.at ?? null,
                            by: c.access?.by ?? null,
                            isGmail: isGmail(c.email),
                            createdAt: c.createdAt ?? c.joinedAt ?? null,
                            emailVerifiedAt: c.emailVerified?.at ?? null,
                            hasLogin: !!c.login?.hash,
                        }))
                        .sort((a, b) => order[a.status] - order[b.status] || a.name.localeCompare(b.name));
                    return json(200, { items, pending: items.filter((x) => x.status === 'pending').length });
                }
                const rec = method === 'POST' ? await store.get('clients', String(body?.clientId ?? '')) : null;
                const c = rec && !rec.deleted ? rec.data : null;
                if (method !== 'POST' || !['/api/approvals/approve', '/api/approvals/reject', '/api/approvals/reopen'].includes(path)) return json(404, { error: 'Not found' });
                if (!c) return json(404, { error: 'Client not found.' });
                const at = new Date().toISOString();
                const save = (data) => store.putMany([{ kind: 'clients', id: c.id, data, deleted: false }], 'system');
                if (path === '/api/approvals/reject') {
                    await save({ ...c, access: { status: 'rejected', how: 'rejected', at, by: actor(who), ...(body?.reason ? { reason: clip(body.reason, 200) } : {}) } });
                    await store.audit(actor(who), 'client_rejected', { id: c.id, name: c.name });
                    return json(200, { rejected: true });
                }
                if (path === '/api/approvals/reopen') {
                    await save({ ...c, access: { ...initialAccess(c.email, at), by: actor(who) } });
                    await store.audit(actor(who), 'client_reopened', { id: c.id, name: c.name });
                    return json(200, { reopened: true, status: accessStatus({ ...c, access: initialAccess(c.email, at) }) });
                }
                // approve
                if (isGmail(c.email)) return json(400, { error: 'Gmail clients confirm their address with a code, or use Mark verified.' });
                const email = String(c.email ?? '').trim();
                let tempPassword = '';
                let login = c.login;
                if (!login?.hash) {
                    const taken = new Set([admin.username, tech.username, ...(await clientsList()).filter((x) => x.id !== c.id && x.login?.username).map((x) => x.login.username)]);
                    const base = String(c.name ?? '').split(/\s+/)[0].toLowerCase().replace(/[^a-z0-9]/g, '') || 'client';
                    let username = base.length >= 3 ? base : `${base}fit`;
                    for (let i = 2; taken.has(username); i++) username = `${base}${i}`;
                    tempPassword = wordPassword();
                    login = newLogin(username, tempPassword, 1, { mustChange: true });
                }
                await save({ ...c, login, access: { status: 'approved', how: 'approval', at, by: actor(who) } });
                await store.audit(actor(who), 'client_approved', { id: c.id, name: c.name });
                const url = String(env.VINNER_PUBLIC_URL || '').trim();
                const first = String(c.name ?? '').split(' ')[0] || 'there';
                const html = `<div style="font-family:Arial,sans-serif;max-width:480px;margin:auto;padding:24px;color:#111"><h2 style="margin:0 0 8px">Your Vinner account is ready</h2><p>Hi ${esc(first)}, your coach approved your account.</p>${url ? `<p>Open Vinner: <a href="${esc(url)}">${esc(url)}</a></p>` : ''}<p>Username: <b>${esc(login.username)}</b></p>${tempPassword ? `<p>Temporary password: <b>${esc(tempPassword)}</b><br><span style="color:#555">You will be asked to choose your own password when you sign in.</span></p>` : '<p style="color:#555">Your password has not changed. Use the one you already have, or choose "Forgot password" on the sign-in page.</p>'}</div>`;
                let emailSent = false;
                let error = '';
                if (!email) error = 'This client has no email address.';
                else
                    try {
                        await mail(email, 'Your Vinner account is ready', html);
                        emailSent = true;
                        await store.audit(actor(who), 'email_sent', { kind: 'credentials', client: c.id, to_domain: email.split('@')[1] ?? '' });
                    } catch (e) {
                        error = e?.code === 'no_mail' ? 'Email is not set up yet.' : String(e?.message ?? e).slice(0, 160);
                        await store.audit(actor(who), 'email_failed', { kind: 'credentials', client: c.id, error: error.slice(0, 120) });
                    }
                return json(200, { approved: true, emailSent, ...(error ? { error } : {}), username: login.username, ...(tempPassword ? { tempPassword } : { existingLogin: true }) });
            }

            // Client invites: only Navin, only his own clients. The temporary password is set here and never leaves except once in this answer.
            if (path.startsWith('/api/invites')) {
                if (!(who.kind === 'admin' && !who.tech)) return json(403, { error: 'Only the trainer can invite clients.' });
                if (method !== 'POST' || (path !== '/api/invites/create' && path !== '/api/invites/send')) return json(404, { error: 'Not found' });
                const crec = await store.get('clients', String(body?.clientId ?? ''));
                const c = crec && !crec.deleted ? crec.data : null;
                const me = await trainer();
                if (!c || (c.trainerId && c.trainerId !== me?.id)) return json(404, { error: 'Client not found.' });
                if (path === '/api/invites/send') {
                    const token = String(body?.token ?? '');
                    const rec = /^[0-9a-f]{64}$/.test(token) ? await readMeta(await invKey(token)) : null;
                    if (!rec || rec.cid !== c.id || rec.used || now() > rec.exp) return json(400, { error: 'This invite is not valid any more. Create a new one.' });
                    const to = String(c.email ?? '').trim();
                    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(to)) return json(400, { error: 'This client has no email' });
                    const base = publicBase();
                    if (!base) return json(400, { error: 'Set VINNER_PUBLIC_URL to email links' });
                    if (!hitsOk(`send|${c.id}`, 5)) return json(429, { error: 'Too many emails for this client. Try again in an hour.' });
                    const m = inviteEmail({ base, name: c.name, coach: me?.name, link: `${base}/#invite=${token}`, hours: INVITE_HOURS, username: c.login?.username });
                    try {
                        await mail(to, m.subject, m.html, m.text);
                    } catch (e) {
                        log.warn?.('[vinner] invite email failed:', e?.message ?? e);
                        await store.audit(actor(who), 'invite_mail_failed', { id: c.id });
                        return json(502, { error: 'The email could not be sent. Use Copy or WhatsApp instead.' });
                    }
                    await store.audit(actor(who), 'invite_emailed', { id: c.id });
                    return json(200, { sent: true });
                }
                if (!hitsOk(`create|${me?.id ?? 'trainer'}`, 30)) return json(429, { error: 'Too many invites this hour. Try again later.' });
                let username = String(c.login?.username ?? '');
                if (!username) {
                    const taken = new Set([admin.username, tech.username, ...(await clientsList()).filter((x) => x.id !== c.id && x.login?.username).map((x) => x.login.username)]);
                    const base = String(c.name ?? '').split(/\s+/)[0].toLowerCase().replace(/[^a-z0-9]/g, '') || 'client';
                    username = base.length >= 3 ? base : `${base}fit`;
                    for (let i = 2; taken.has(username); i++) username = `${base}${i}`;
                }
                const typed = body?.password == null || body.password === '' ? '' : String(body.password);
                const why = typed ? passwordProblem(typed, { username }) : '';
                if (why) return json(400, { error: why });
                const pw = typed || wordPassword();
                const login = newLogin(username, pw, (Number(c.login?.version) || 0) + 1, { mustChange: true, force: true });
                await store.putMany([{ kind: 'clients', id: c.id, data: { ...c, login }, deleted: false }], 'system'); // signs the client out everywhere
                const token = randomBytes(32).toString('hex');
                const ik = await invKey(token);
                const prev = await readMeta(`invcur_${c.id}`);
                if (prev?.key) await store.setMeta(prev.key, JSON.stringify({ used: now() })); // a new invite ends the older link
                const expiresAt = now() + INVITE_HOURS * 3600e3;
                await store.setMeta(ik, JSON.stringify({ cid: c.id, exp: expiresAt, by: 'admin', tries: 0 }));
                await store.setMeta(`invc_${ik.slice(4)}`, JSON.stringify({ tries: 0 }));
                await store.setMeta(`invcur_${c.id}`, JSON.stringify({ key: ik }));
                await store.audit(actor(who), 'invite_created', { id: c.id, name: c.name });
                const base = publicBase();
                return json(200, { token, link: base ? `${base}/#invite=${token}` : '', expiresAt, username, ...(typed ? {} : { password: pw }) });
            }
            // Email a client PDF (made in the browser) to the client's stored address. The recipient is never taken from the request.
            if (path === '/api/documents/email') {
                if (!staff(who)) return json(403, { error: 'Only the trainer can email documents to clients.' });
                if (method !== 'POST') return json(404, { error: 'Not found' });
                const docKind = String(body?.kind ?? '');
                const tab = docTab(docKind);
                if (!tab) return json(400, { error: 'Unknown document type.' });
                if (!who.tech && (await tabsOff()).includes(tab)) return json(403, { error: 'Amit turned this off for you.', code: 'tab_disabled' });
                const crec = await store.get('clients', String(body?.clientId ?? ''));
                const c = crec && !crec.deleted ? crec.data : null;
                const me = await trainer();
                if (!c || (!who.tech && c.trainerId && c.trainerId !== me?.id)) return json(404, { error: 'Client not found.' });
                if (!hitsOk(`doc|${actor(who)}`, 40) || !hitsOk(`doc|${c.id}`, 10)) return json(429, { error: 'Too many documents emailed. Try again in an hour.' });
                const to = String(c.email ?? '').trim();
                const audited = { kind: 'document', doc: docKind, client: c.id };
                if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(to)) {
                    await store.audit(actor(who), 'email_failed', { ...audited, error: 'client has no email' });
                    return json(400, { error: `${c.name ?? 'This client'} has no email saved. Add one to their profile first.`, code: 'no_email' });
                }
                const b64 = typeof body?.pdf === 'string' ? body.pdf : '';
                if (!b64) return json(400, { error: 'No PDF was sent.' });
                if (b64.length > Math.ceil((MAX_DOC_BYTES * 4) / 3) + 8) return json(413, { error: `The PDF is too big to email (limit ${MAX_DOC_BYTES / 1048576} MB). Download it and send it yourself.` });
                if (!/^[A-Za-z0-9+/]+={0,2}$/.test(b64)) return json(400, { error: 'The PDF could not be read.' });
                const data = Buffer.from(b64, 'base64');
                if (data.length > MAX_DOC_BYTES) return json(413, { error: `The PDF is too big to email (limit ${MAX_DOC_BYTES / 1048576} MB). Download it and send it yourself.` });
                if (data.length < 100 || data.subarray(0, 5).toString('latin1') !== '%PDF-') return json(400, { error: 'That file is not a PDF.' });
                const oneLine = (s, n) => String(s ?? '').replace(/[\r\n\u2028\u2029\0]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, n);
                const title = oneLine(body?.title, 100) || 'Your document from Vinner';
                const subject = oneLine(body?.subject, 150) || `${title} for ${oneLine(c.name, 40).split(' ')[0] || 'you'}`.slice(0, 150);
                const filename = `${oneLine(body?.filename, 120).replace(/\.pdf$/i, '').replace(/[^A-Za-z0-9._-]+/g, '-').replace(/^[-.]+|[-.]+$/g, '').slice(0, 100) || 'Vinner-document'}.pdf`;
                const message = String(body?.message ?? '').replace(/\r\n?/g, '\n').replace(/\0/g, '').slice(0, 3000);
                const m = documentEmail({ name: c.name, coach: me?.name, title, message, filename, kb: Math.max(1, Math.round(data.length / 1024)), base: publicBase() });
                try {
                    await mail(to, subject, m.html, m.text, [{ filename, type: 'application/pdf', data }]);
                } catch (e) {
                    log.warn?.('[vinner] document email failed:', e?.message ?? e);
                    await store.audit(actor(who), 'email_failed', { ...audited, error: (e?.code === 'no_mail' ? 'email is not set up' : String(e?.message ?? e)).slice(0, 120) });
                    return json(e?.code === 'no_mail' ? 400 : 502, { error: e?.code === 'no_mail' ? 'Email is not set up on the server yet.' : 'The email could not be sent. Use Download or WhatsApp instead.' });
                }
                await store.audit(actor(who), 'email_sent', { ...audited, to_domain: to.split('@')[1] ?? '', bytes: data.length });
                return json(200, { sent: true, to });
            }
            if (path.startsWith('/api/emails')) {
                if (!staff(who)) return json(403, { error: 'Only the admins can see this.' });
                if (path === '/api/emails' && method === 'GET') {
                    const clients = (await clientsList()).filter((c) => !c.deleted);
                    return json(200, {
                        settings: await mailer.settings(),
                        canSend: await mailer.canSend(),
                        google: gcal.configured,
                        smtp: !!gcal.smtp?.configured,
                        smtpFrom: gcal.smtp?.configured ? gcal.smtp.from : '',
                        serverless: mailer.serverless,
                        verified: clients.filter((c) => emailVerified(c)).map((c) => c.name),
                        unverified: clients.filter((c) => !emailVerified(c)).map((c) => c.name),
                        log: (await mailer.log()).slice(0, 30),
                    });
                }
                if (who.tech) return json(403, { error: 'Only Navin can change client emails.' });
                if (path === '/api/emails' && method === 'POST') {
                    const s2 = await mailer.setSettings(body ?? {});
                    await store.audit(actor(who), 'email_settings', s2);
                    return json(200, { settings: s2 });
                }
                if (path === '/api/emails/test' && method === 'POST') {
                    try {
                        return json(200, { result: await mailer.test() });
                    } catch (e) {
                        return json(400, { error: String(e?.message ?? e) });
                    }
                }
                if (path === '/api/emails/invoice' && method === 'POST') return json(200, { result: await mailer.sendInvoiceNow(String(body?.id ?? '')) });
                return json(404, { error: 'Not found' });
            }

            if (path.startsWith('/api/google/')) {
                if (!staff(who)) return json(403, { error: 'Only the admins can see this.' });
                const coach = !who.tech; // only Navin connects his own calendar
                if (path === '/api/google/status' && method === 'GET') {
                    const st = await gcal.status();
                    const clients = (await clientsList()).filter((c) => !c.deleted);
                    const noEmail = clients.filter((c) => !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(c.email ?? '').trim())).map((c) => c.name);
                    const optedOut = clients.filter((c) => c.emailPrefs?.calendar === false).map((c) => c.name);
                    const unverified = clients.filter((c) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(c.email ?? '').trim()) && !emailVerified(c)).map((c) => c.name);
                    const canMail = await gcal.canMail().catch(() => false);
                    const upcoming = (await store.listKind('sessions')).filter((r) => !r.deleted && r.data?.status === 'scheduled' && Date.parse(r.data.start) > Date.now()).length;
                    return json(200, { ...st, noEmail, optedOut, unverified, canMail, upcoming, canConnect: coach, serverless: gcal.serverless, timezone: gcal.tz });
                }
                if (!coach) return json(403, { error: 'Only Navin can change his Google Calendar.' });
                if (path === '/api/google/connect' && method === 'POST') {
                    if (!gcal.configured) return json(400, { error: 'Google sign-in is not set up on the server yet (see DEPLOY.md).' });
                    const origin = String(body?.origin ?? '');
                    if (!/^https?:\/\/[\w.:[\]-]+$/.test(origin)) return json(400, { error: 'Missing the app address.' });
                    return json(200, { url: await gcal.authUrl(origin), redirectUri: gcal.redirectUri(origin) });
                }
                if (path === '/api/google/options' && method === 'POST') {
                    const o = await gcal.setOptions(body ?? {});
                    await store.audit(actor(who), 'gcal_options', o);
                    return json(200, { options: o });
                }
                if (path === '/api/google/sync' && method === 'POST') return json(200, { result: await gcal.syncAll() });
                if (path === '/api/google/disconnect' && method === 'POST') {
                    await gcal.disconnect();
                    return json(200, { ok: true });
                }
                return json(404, { error: 'Not found' });
            }

            if (path === '/api/security' && method === 'GET') {
                if (!who.tech) return json(403, { error: 'Security alerts are for the technical admin.' });
                const recent = (await store.auditList({ limit: 400 })).filter((x) => x.action === 'security_alert').slice(0, 8);
                return json(200, { settings: await security.settings(), recent: recent.map((x) => ({ at: x.at, ...x.detail })), devices: await push.devices('tech'), serverChecks: !security.serverless });
            }
            if (path === '/api/security' && method === 'POST') {
                if (!who.tech) return json(403, { error: 'Security alerts are for the technical admin.' });
                const s = await security.setSettings(body ?? {});
                await store.audit('tech', 'security_settings', s);
                return json(200, { settings: s });
            }
            if (path === '/api/security/test' && method === 'POST') {
                if (!who.tech) return json(403, { error: 'Security alerts are for the technical admin.' });
                const r = await push.send('tech', { type: 'security', title: 'Security alerts are on', body: 'This is how a security alert looks on this device.', tag: 'vinner-sec-test', url: '/' });
                return json(200, r);
            }

            if (path === '/api/activity' && method === 'GET') {
                if (!staff(who)) return json(403, { error: 'Only the admins can see this.' });
                const r = await roles();
                const clientRecs = (await store.all()).filter((x) => x.kind === 'clients' && !x.deleted);
                const names = { coach: (await trainer())?.name ?? 'Coach', tech: r.tech.name, clients: new Map(clientRecs.map((x) => [x.id, x.data?.name ?? x.id])) };
                const type = String(query.type ?? 'all');
                const before = Number(query.before) || 0;
                const want = ACTION_GROUPS[type];
                let items = await store.auditList({ limit: want ? 600 : 60, before });
                const more = items.length >= (want ? 600 : 60);
                if (want) items = items.filter((x) => want.includes(x.action)).slice(0, 60);
                const out = items.map((x) => ({ id: x.id, at: x.at, action: x.action, ...describe(x), who: whoOf(x.action === 'login_failed' ? null : x.actor, names), ip: x.detail?.ip ?? null }));
                let insights = null;
                if (!before) {
                    const since = new Date(Date.now() - 31 * 864e5).toISOString();
                    const audit = await store.auditList({ limit: 1000, since });
                    const changes = (await store.changesBy?.(new Date(Date.now() - 7 * 864e5).toISOString())) ?? [];
                    insights = buildInsights({ audit, changes, clients: clientRecs.map((x) => ({ id: x.id, name: x.data?.name ?? x.id, hasLogin: !!x.data?.login?.hash, loginSince: x.data?.login?.updatedAt ?? null })) });
                    insights.lastBackupBy = insights.lastBackup ? whoOf(insights.lastBackup.actor, names).name : null;
                    insights.lastRestoreBy = insights.lastRestore ? whoOf(insights.lastRestore.actor, names).name : null;
                }
                return json(200, { items: out, more, next: out.length ? out[out.length - 1].id : 0, insights });
            }

            if (path === '/api/geocode' && method === 'GET') {
                if (!staff(who)) return json(403, { error: 'Only the admins can search addresses.' });
                if (query.lat !== undefined || query.lng !== undefined) {
                    const lat = Number(query.lat);
                    const lng = Number(query.lng);
                    if (!Number.isFinite(lat) || !Number.isFinite(lng) || Math.abs(lat) > 90 || Math.abs(lng) > 180) return json(400, { error: 'Bad location.' });
                    try {
                        return json(200, { place: await reverseGeocode(lat, lng, env) });
                    } catch (e) {
                        return json(503, { error: e?.message || 'The map search is not available right now.' });
                    }
                }
                const q = String(query.q ?? '').trim().slice(0, 200);
                if (q.length < 3) return json(400, { error: 'Type an address first.' });
                try {
                    return json(200, { hit: await geocode(q, env, undefined, String(query.city ?? '').slice(0, 40)) });
                } catch (e) {
                    return json(503, { error: e?.message || 'The map search is not available right now.' });
                }
            }
            if (path === '/api/roles' && method === 'GET') {
                if (!staff(who)) return json(403, { error: 'Only the admins can see this.' });
                return json(200, { ...(await roles()), techUsername: tech.username, techDefaultPassword: !env.VINNER_TECH_PASSWORD && !env.VITE_TECH_PASSWORD && !(await credentials()).tech });
            }
            if (path === '/api/roles' && method === 'POST') {
                if (!staff(who)) return json(403, { error: 'Only the admins can change their titles.' });
                // Each admin changes only their own name and title
                const cur = await roles();
                const next = cleanRoles({
                    coach: who.tech ? cur.coach : { title: body?.coach?.title ?? cur.coach.title },
                    tech: who.tech ? { name: body?.tech?.name ?? cur.tech.name, title: body?.tech?.title ?? cur.tech.title } : cur.tech,
                    updatedAt: new Date().toISOString(),
                });
                await store.setMeta('roles', JSON.stringify(next));
                await store.audit(actor(who), 'roles', next);
                return json(200, { ...next, techUsername: tech.username, techDefaultPassword: !env.VINNER_TECH_PASSWORD && !env.VITE_TECH_PASSWORD });
            }

            // Navin's Activity tab: only his own actions and events about his own clients (see trainerlog.js). Clients and Amit get no entry here.
            if (path === '/api/activity/mine' && method === 'GET') {
                if (who.kind !== 'admin' || who.tech) return json(403, { error: 'This page is for the coach.' });
                const me = await trainer();
                const mineRecs = (await clientsList()).filter((c) => c?.id && (!c.trainerId || c.trainerId === me?.id));
                const mine = ownClientIds(mineRecs, me?.id);
                const names = { coach: me?.name ?? 'Coach', tech: 'Technical admin', clients: new Map(mineRecs.map((c) => [c.id, c.name ?? c.id])) };
                const idents = {};
                for (const c of mineRecs) idents[`client:${c.id}`] = [c.login?.username, c.email, c.phone && digitsOf(c.phone)];
                const query2 = { ...query, user: query.user === 'admin' || (String(query.user ?? '').startsWith('client:') && mine.has(String(query.user).slice(7))) ? query.user : query.user ? 'none' : '' };
                const csv = query.format === 'csv';
                const page = await searchLog({ store, names, idents, query: query2, limit: csv ? CSV_LIMIT : undefined, max: csv ? CSV_LIMIT : MAX_PAGE, allow: trainerAllows(mine), shape: trainerShape(names) });
                if (csv) return json(200, { name: `vinner-activity-${new Date(now()).toISOString().slice(0, 10)}.csv`, csv: toCsv(page.items), rows: page.items.length, more: page.more });
                const types = [...Object.entries(GROUP_LABELS).filter(([id]) => ['signin', 'changes'].includes(id)).map(([id, label]) => ({ id, label, group: true })), ...Object.entries(EVENT_LABELS).filter(([id]) => TRAINER_EVENTS.has(id)).map(([id, label]) => ({ id, label }))];
                const people = [{ id: 'admin', name: names.coach }, ...mineRecs.filter((c) => !c.deleted).map((c) => ({ id: `client:${c.id}`, name: c.name ?? c.id }))];
                return json(200, { ...page, types, people });
            }

            // Access (technical admin only): who is signed in where, session validity, Navin's tabs, guests, initial passwords
            if (path.startsWith('/api/access/')) {
                if (!who.tech) return json(403, { error: 'Only the technical admin can open Access.' });
                const idOk = (id) => id === 'tech' || id === 'admin' || /^client:.+/.test(id);
                if (path === '/api/access/overview' && method === 'GET') {
                    const r = await roles();
                    const t = await trainer();
                    const ovs = await credentials();
                    const row = async (identity, extra) => ({ identity, ...extra, ...(await tracking.presence(identity)), revokedAt: Number(await store.getMeta(`nb_${sha(identity)}`)) || null });
                    const users = [
                        await row('tech', { role: 'tech', name: r.tech.name, username: tech.username, status: 'active', passwordSource: ovs.tech ? 'app' : env.VINNER_TECH_PASSWORD || env.VITE_TECH_PASSWORD ? 'env' : 'default' }),
                        await row('admin', { role: 'admin', name: t?.name ?? 'Navin', username: admin.username, status: 'active', passwordSource: ovs.admin ? 'app' : env.VINNER_ADMIN_PASSWORD || env.VITE_ADMIN_PASSWORD ? 'env' : 'default', force: !!ovs.admin?.force }),
                    ];
                    for (const c of (await clientsList()).filter((x) => !x.deleted && x.login?.hash)) users.push(await row(`client:${c.id}`, { role: 'client', name: c.name, username: c.login.username, status: accessStatus(c), passwordSource: 'app', force: !!c.login.force }));
                    const perms = await tabPerms();
                    return json(200, { users, policy: { ...(await sessionPolicy()), techHours: 24, minHours: 1, maxHours: 2160 }, tabs: { defs: TAB_DEFS.map((d) => ({ ...d, off: perms.off.includes(d.id) })), off: perms.off, updatedAt: perms.updatedAt, by: perms.by }, retentionDays: 90 });
                }
                if (path === '/api/access/user' && method === 'GET') {
                    const id = String(query.id ?? '');
                    if (!idOk(id)) return json(400, { error: 'Pick a person.' });
                    const cid = id.startsWith('client:') ? id.slice(7) : '';
                    const c = cid ? (await store.get('clients', cid))?.data : null;
                    if (cid && (!c || c.deleted)) return json(404, { error: 'Not found' });
                    const who2 = id === 'tech' ? 'tech' : id === 'admin' ? 'admin' : cid;
                    const list = (await store.auditList({ limit: 300, actor: who2 })).map((x) => ({ at: x.at, action: x.action, ...describe(x) }));
                    // Failed sign-ins are logged under what was typed: match the username, email or phone of this person
                    const names = new Set([id === 'tech' ? tech.username : id === 'admin' ? admin.username : c?.login?.username, c?.email, c?.phone && digitsOf(c.phone)].filter(Boolean).map((s) => String(s).trim().toLowerCase()));
                    const failed = (await store.auditList({ limit: 1000 })).filter((x) => x.action === 'login_failed' && (names.has(String(x.actor ?? '').trim().toLowerCase()) || (digitsOf(x.actor).length >= 10 && names.has(digitsOf(x.actor))))).slice(0, 20).map((x) => ({ at: x.at }));
                    return json(200, { identity: id, ...(await tracking.presence(id)), logins: list.filter((x) => x.action === 'login').slice(0, 20), logouts: list.filter((x) => x.action === 'logout').slice(0, 20), failed, actions: list.filter((x) => !['login', 'logout'].includes(x.action)).slice(0, 30) });
                }
                if (path === '/api/access/guests' && method === 'GET') return json(200, await tracking.visitStats(query.days));
                // The full audit log, filtered and paged here. Shows only what is already recorded, with secrets hidden.
                if (path === '/api/access/activity' && method === 'GET') {
                    const r = await roles();
                    const clientRecs = (await clientsList()).filter((x) => !x.deleted);
                    const names = { coach: (await trainer())?.name ?? 'Coach', tech: r.tech.name, clients: new Map(clientRecs.map((c) => [c.id, c.name ?? c.id])) };
                    const idents = { tech: [tech.username], admin: [admin.username] };
                    for (const c of clientRecs) idents[`client:${c.id}`] = [c.login?.username, c.email, c.phone && digitsOf(c.phone)];
                    const csv = query.format === 'csv';
                    const page = await searchLog({ store, names, idents, query, limit: csv ? CSV_LIMIT : undefined, max: csv ? CSV_LIMIT : MAX_PAGE });
                    const types = [...Object.entries(GROUP_LABELS).map(([id, label]) => ({ id, label, group: true })), ...Object.entries(EVENT_LABELS).map(([id, label]) => ({ id, label }))];
                    if (csv) return json(200, { name: `vinner-activity-${new Date(now()).toISOString().slice(0, 10)}.csv`, csv: toCsv(page.items), rows: page.items.length, more: page.more });
                    const people = [{ id: 'tech', name: names.tech }, { id: 'admin', name: names.coach }, ...clientRecs.map((c) => ({ id: `client:${c.id}`, name: c.name ?? c.id }))];
                    return json(200, { ...page, types, people });
                }
                // Client invites: pending, used or expired (no tokens or passwords, they are never stored)
                if (path === '/api/access/invites' && method === 'GET') {
                    const log = await store.auditList({ limit: 1000 });
                    const t = now();
                    const out = [];
                    for (const c of (await clientsList()).filter((x) => !x.deleted)) {
                        const mine = log.filter((x) => x.detail?.id === c.id && ['invite_created', 'invite_emailed', 'invite_used'].includes(x.action));
                        const created = mine.find((x) => x.action === 'invite_created');
                        if (!created) continue;
                        const used = mine.find((x) => x.action === 'invite_used' && x.id > created.id);
                        const emailed = mine.find((x) => x.action === 'invite_emailed' && x.id > created.id);
                        const cur = await readMeta(`invcur_${c.id}`);
                        const rec = cur?.key ? await readMeta(cur.key) : null;
                        const exp = Number(rec?.exp) || Date.parse(created.at) + INVITE_HOURS * 3600e3;
                        out.push({ id: c.id, name: c.name, createdAt: created.at, emailedAt: emailed?.at ?? null, usedAt: used?.at ?? null, expiresAt: new Date(exp).toISOString(), status: used ? 'used' : t > exp || rec?.used ? 'expired' : 'pending' });
                    }
                    out.sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1));
                    return json(200, { invites: out, hours: INVITE_HOURS, canEmail: !!(await mailer.canSend()) });
                }
                if (method !== 'POST') return json(404, { error: 'Not found' });
                if (path === '/api/access/policy') {
                    const cur = await sessionPolicy();
                    const pick = (v, d) => (v === undefined ? d : v);
                    const a = pick(body?.trainerHours, cur.trainerHours);
                    const b = pick(body?.clientHours, cur.clientHours);
                    const okH = (v) => typeof v === 'number' && Number.isInteger(v) && v >= 1 && v <= 2160;
                    if (!okH(a) || !okH(b)) return json(400, { error: 'Session validity must be a whole number of hours, from 1 to 2160 (90 days).' });
                    const next = { trainerHours: a, clientHours: b, updatedAt: new Date(now()).toISOString(), by: 'tech' };
                    await store.setMeta('session_policy', JSON.stringify(next));
                    await store.audit('tech', 'session_policy_changed', { trainerHours: a, clientHours: b, was: cur });
                    return json(200, { policy: { trainerHours: a, clientHours: b, techHours: 24, minHours: 1, maxHours: 2160 } });
                }
                if (path === '/api/access/tabs') {
                    const list = Array.isArray(body?.off) ? body.off : null;
                    if (!list || list.some((x) => typeof x !== 'string' || !(isTab(x) || TAB_ALIASES[x]) || isLocked(x))) return json(400, { error: 'Some of those tabs do not exist or cannot be switched off.' });
                    const before = (await tabPerms()).off;
                    const off = cleanTabPerms(list);
                    const next = { off, updatedAt: new Date(now()).toISOString(), by: 'tech' };
                    await store.setMeta('tab_perms', JSON.stringify(next));
                    await store.audit('tech', 'tab_perms', { off, added: off.filter((x) => !before.includes(x)), removed: before.filter((x) => !off.includes(x)) });
                    return json(200, { off, updatedAt: next.updatedAt, by: next.by });
                }
                if (path === '/api/access/signout') {
                    const id = String(body?.identity ?? '');
                    if (id === 'tech') return json(400, { error: 'Use Sign out for your own session.' });
                    if (!idOk(id)) return json(400, { error: 'Pick a person.' });
                    if (id.startsWith('client:') && !(await store.get('clients', id.slice(7)))?.data) return json(404, { error: 'Not found' });
                    const at = Date.now();
                    await store.setMeta(`nb_${sha(id)}`, String(at));
                    await store.audit('tech', 'signout_everywhere', { target: id });
                    return json(200, { ok: true, at });
                }
                if (path === '/api/access/password') {
                    const target = String(body?.target ?? '');
                    const given = body?.newPassword == null ? '' : String(body.newPassword);
                    if (target === 'tech') {
                        const cur = String(body?.currentPassword ?? '');
                        const gk = `pw|tech`;
                        const wait = guard.blocked(gk);
                        if (wait) return json(429, { error: `Too many attempts. Try again in ${Math.ceil(wait / 60)} min.` });
                        if (!cur || !verifySecret(cur, { override: (await credentials()).tech, envPassword: tech.password })) {
                            guard.fail(gk);
                            return json(400, { error: 'Your current password is not right.' });
                        }
                        const why = passwordProblem(given, { username: tech.username });
                        if (why) return json(400, { error: why });
                        if (given === cur) return json(400, { error: 'Pick a password different from the current one.' });
                        guard.clear(gk);
                        const session = { ...(await setPassword({ identity: 'tech', kind: 'tech' }, given)), iat: who.p.iat, exp: who.p.exp, otp: true };
                        await store.audit('tech', 'password_set_by_tech', { target: 'tech' });
                        const out = await sessionOut(session, headers, who.p.rm !== false);
                        return json(200, { ok: true, ...out.body }, out.cookies);
                    }
                    if (target === 'admin') {
                        const pw = given || wordPassword();
                        const why = given ? passwordProblem(given, { username: admin.username }) : '';
                        if (why) return json(400, { error: why });
                        await setPassword({ identity: 'admin', kind: 'admin' }, pw, { force: true });
                        await store.audit('tech', 'password_set_by_tech', { target: 'admin' });
                        return json(200, { ok: true, force: true, ...(given ? {} : { password: pw }) });
                    }
                    return json(400, { error: 'Pick who to set the password for.' });
                }
                return json(404, { error: 'Not found' });
            }

            if (path === '/api/system/architecture' && method === 'GET') {
                if (!who.tech) return json(403, { error: 'The system design is for the technical admin.' });
                return json(200, await architectureStatus({ store, env, apps }));
            }
            if (path === '/api/metrics' && method === 'GET') {
                if (!who.tech) return json(403, { error: 'Metrics are for the technical admin.' });
                const days = clampDays(query.days);
                const hit = metricsCache.get(days);
                if (hit && now() - hit.at < 30000) return json(200, hit.value);
                const value = await buildMetrics({ store, now, days, perf, signal });
                metricsCache.set(days, { at: now(), value });
                return json(200, value);
            }
            if (path === '/api/usage' && method === 'GET') {
                if (!staff(who)) return json(403, { error: 'Only the admins can see this.' });
                return json(200, await usage.report(String(query.month ?? monthOf(Date.now())), turnProvider(env)));
            }
            if (path === '/api/usage/call' && method === 'POST') {
                return json(200, { saved: await usage.addReports(who, body?.reports) });
            }
            if (path === '/api/video/policy' && method === 'GET') {
                return json(200, { policy: await usage.getPolicy(), effective: await usage.effective(), provider: turnProvider(env) });
            }
            if (path === '/api/video/policy' && method === 'POST') {
                if (!staff(who)) return json(403, { error: 'Only the admins can change this.' });
                const policy = await usage.setPolicy(body ?? {}, actor(who));
                await store.audit(actor(who), 'video_policy', policy);
                return json(200, { policy, effective: await usage.effective() });
            }
            if (path === '/api/data/summary' && method === 'GET') {
                if (!staff(who)) return json(403, { error: 'Only the admins can see this.' });
                const all = await store.all();
                const kinds = {};
                for (const r of all) kinds[r.kind] = (kinds[r.kind] ?? 0) + 1;
                const version = all.find((r) => r.kind === 'settings' && r.id === 'version')?.data?.value ?? null;
                let info = null;
                try {
                    info = (await store.info?.()) ?? null;
                } catch {
                    info = null;
                }
                return json(200, { kinds, records: all.length, version, rev: await store.rev(), db: store.kind, sizeBytes: info?.sizeBytes ?? 0, engine: info?.engine ?? '' });
            }

            if (path === '/api/system' && method === 'GET') {
                if (!staff(who)) return json(403, { error: 'Only the admins can see this.' });
                const info = await systemInfo({ store, env, push, pushDevices: async () => (await store.getMeta('push_subs')) ? Object.keys(JSON.parse(await store.getMeta('push_subs'))).length : 0 });
                return json(200, { ...info, maintenance: maintOut(await maintenance()), serverTime: new Date().toISOString() });
            }

            if (path === '/api/system/maintenance' && method === 'POST') {
                if (!staff(who)) return json(403, { error: 'Only the admins can do this.' });
                let m = null;
                if (!body?.off) {
                    const iso = (v) => (v && !Number.isNaN(Date.parse(v)) ? new Date(v).toISOString() : undefined);
                    m = { on: !!body?.on, message: String(body?.message ?? '').slice(0, 300), startsAt: iso(body?.startsAt), endsAt: iso(body?.endsAt), setAt: new Date().toISOString() };
                    if (!m.on && !m.startsAt) return json(400, { error: 'Turn it on now, or give a start time.' });
                    if (m.endsAt && Date.parse(m.endsAt) <= Date.now()) return json(400, { error: 'The end time has already passed.' });
                    if (m.startsAt && m.endsAt && Date.parse(m.endsAt) <= Date.parse(m.startsAt)) return json(400, { error: 'The end time must be after the start.' });
                }
                await store.setMeta(MAINT_KEY, JSON.stringify(m));
                maintCache = { at: Date.now(), value: m };
                await store.audit(actor(who), m ? (m.on ? 'maintenance_on' : 'maintenance_scheduled') : 'maintenance_off', m);
                return json(200, { maintenance: maintOut(m) });
            }

            if (path === '/api/ice' && method === 'GET') {
                return json(200, { ...(await iceServersFor(env, who.kind === 'client' ? who.clientId : actor(who))), video: await usage.effective() });
            }

            if (path === '/api/push/subscribe' && method === 'POST') {
                if (!(await push.publicKey())) return json(503, { error: 'Call alerts are not set up on the server yet.' });
                const ok = await push.subscribe(userOf(who), body?.subscription);
                return ok ? json(200, { ok: true, devices: await push.devices(userOf(who)) }) : json(400, { error: 'That is not a valid subscription.' });
            }

            if (path === '/api/reminders/test' && method === 'POST') {
                if (who.kind !== 'admin') return json(403, { error: 'Only the admins get session reminders.' });
                const r = await push.send(userOf(who), { type: 'reminder', title: 'Session in 10 min · test', body: 'This is how session reminders look on this device.', tag: 'vinner-rem-test', url: '/' });
                return json(200, { ...r, serverReminders: !reminders.serverless });
            }

            if (path === '/api/push/test' && method === 'POST') {
                const r = await push.send(userOf(who), { type: 'test', title: 'Call alerts are on', body: 'You will get a ring here when your session starts.', tag: 'vinner-test', url: '/' });
                return json(200, r);
            }

            // Change your own password (any role). The device that changed it stays signed in; every other session ends.
            if (path === '/api/auth/password' && method === 'POST') {
                const me = userOf(who);
                const gk = `pw|${me}`;
                const wait = guard.blocked(gk);
                if (wait) return json(429, { error: `Too many attempts. Try again in ${Math.ceil(wait / 60)} min.` });
                const oldPw = String(body?.oldPassword ?? '');
                const pw = String(body?.newPassword ?? '');
                const acct = who.kind === 'client' ? { identity: me, kind: 'client', clientId: who.clientId } : { identity: who.tech ? 'tech' : 'admin', kind: who.tech ? 'tech' : 'admin' };
                let source;
                if (acct.kind === 'client') {
                    const l = (await store.get('clients', acct.clientId))?.data?.login;
                    source = { override: l && l.hash ? { salt: l.salt, hash: l.hash } : { salt: '', hash: '-' } };
                } else {
                    source = { override: (await credentials())[acct.kind], envPassword: (acct.kind === 'tech' ? tech : admin).password };
                }
                if (!oldPw || !verifySecret(oldPw, source)) {
                    guard.fail(gk);
                    return json(400, { error: 'Your current password is not right.' });
                }
                if (pw.length < 8 || pw.length > 128) return json(400, { error: 'Use a new password of 8 to 128 characters.' });
                // Amit, Navin and anyone told to choose a new password must pick a strong one
                if (acct.kind !== 'client' || who.force) {
                    const why = passwordProblem(pw, { username: acct.kind === 'tech' ? tech.username : acct.kind === 'admin' ? admin.username : (await store.get('clients', acct.clientId))?.data?.login?.username });
                    if (why) return json(400, { error: why });
                }
                if (pw === oldPw) return json(400, { error: 'Pick a password different from the current one.' });
                guard.clear(gk);
                let session = await setPassword(acct, pw);
                // Amit's one day does not restart: the new token keeps the original sign-in time, expiry and code proof
                if (acct.kind === 'tech') session = { ...session, iat: who.p.iat, exp: who.p.exp, otp: true };
                await store.audit(actor(who), 'password_changed', { role: acct.kind });
                const out = await sessionOut(session, headers, who.p.rm !== false);
                return json(200, { ok: true, ...out.body }, out.cookies);
            }
            // Staff reset: Amit may reset clients and Navin; Navin may reset clients. A new password is made if none is given.
            if (path === '/api/auth/reset/manual' && method === 'POST') {
                if (!staff(who)) return json(403, { error: 'Only the admins can reset passwords.' });
                const target = String(body?.target ?? '');
                if (target === 'tech') return json(403, { error: "Nobody can reset the technical admin's password from the app. Use the recovery command on the server." });
                if (target !== 'admin' && !/^client:.+/.test(target)) return json(400, { error: 'Pick who to reset.' });
                if (target === 'admin' && !who.tech) return json(403, { error: 'Only the technical admin can reset the coach password.' });
                const given = body?.newPassword == null || body.newPassword === '' ? '' : String(body.newPassword);
                if (given && (given.length < 8 || given.length > 128)) return json(400, { error: 'Use a new password of 8 to 128 characters.' });
                const pw = given || wordPassword();
                if (target === 'admin') await setPassword({ identity: 'admin', kind: 'admin' }, pw);
                else {
                    const cid = target.slice(7);
                    const c = (await store.get('clients', cid))?.data;
                    if (!c || c.deleted || !c.login) return json(404, { error: 'That client has no login yet.' });
                    await setPassword({ identity: target, kind: 'client', clientId: cid }, pw, { mustChange: true });
                }
                await store.audit(actor(who), 'password_reset_manual', { by: actor(who), target });
                return json(200, { ok: true, password: pw, ...(target === 'admin' ? {} : { mustChange: true }) });
            }

            if (path === '/api/auth/me' && method === 'GET') {
                const me = who.kind === 'client' ? (await store.getCached('clients', who.clientId))?.data : null;
                const out = await sessionOut(who.p, headers);
                return json(200, { ...out.body, empty: (await store.count()) === 0, tabsOff: who.kind === 'admin' && !who.tech ? await tabsOff() : [], ...(who.force ? { force: true } : {}), ...(me ? { access: publicAccess(me), verifyRequired: who.acc === 'pending' && requireVerified(env) } : {}) }, out.cookies);
            }

            if (path === '/api/state' && method === 'GET') {
                const rev = await store.rev();
                const all = await store.all();
                return json(200, { rev, empty: all.length === 0, records: await withoutOffTabs(who, visible(who, all)) });
            }

            if (path === '/api/changes' && method === 'GET') {
                const since = Math.max(0, Number(query.since) || 0);
                const list = await store.since(since);
                const rev = list.length ? list[list.length - 1].rev : Math.max(since, await store.rev());
                return json(200, { rev, more: list.length >= 5000, changes: await withoutOffTabs(who, visible(who, list)) });
            }

            if (path === '/api/sync' && method === 'POST') {
                const changes = Array.isArray(body?.changes) ? body.changes.slice(0, 5000) : null;
                if (!changes) return json(400, { error: 'changes must be a list' });
                const puts = [];
                const rejected = [];
                let same = 0;
                const rings = [];
                const notes = [];
                const asks = []; // a client asked to move, cancelled or asked for a session: tell the coach
                const answered = []; // Navin booked or declined a client's request
                const clientBefore = new Map(); // for the activity log
                const mailChanges = []; // Navin's saves that may email a client (new invoice, paid, session booked/moved/cancelled)
                const calKeys = new Set();
                const calChoices = []; // clients who turned calendar events on or off
                const calClients = new Set();
                const off = who.kind === 'admin' && !who.tech ? await tabsOff() : [];
                for (const ch of changes) {
                    const owner = off.length ? tabForKind(ch?.kind, ch?.id) : null;
                    const v = owner && off.includes(owner) ? { reject: 'This area is turned off for you.' } : await vet(who, ch ?? {});
                    if (v.put) {
                        const prev = await store.get(v.put.kind, v.put.id);
                        if (v.put.kind === 'clients') clientBefore.set(v.put.id, prev);
                        if (who.kind === 'admin' && !who.tech && (v.put.kind === 'invoices' || v.put.kind === 'sessions') && !v.put.deleted)
                            mailChanges.push({ kind: v.put.kind, prev: prev && !prev.deleted ? prev.data : null, next: v.put.data });
                        // Google Calendar: this session (and the class it was in) may need its event updated
                        if (v.put.kind === 'sessions') {
                            calKeys.add(v.put.id);
                            if (v.put.data) calKeys.add(unitKeyOf(v.put.data));
                            if (prev?.data) calKeys.add(unitKeyOf(prev.data));
                        }
                        const calOn = (d) => d?.emailPrefs?.calendar !== false; // on unless turned off
                        if (v.put.kind === 'clients' && (who.kind === 'admin' || calOn(prev?.data) !== calOn(v.put.data) || String(prev?.data?.email ?? '') !== String(v.put.data?.email ?? ''))) calClients.add(v.put.id);
                        if (v.put.kind === 'clients' && who.kind === 'client' && prev?.data && calOn(prev.data) !== calOn(v.put.data))
                            calChoices.push({ id: v.put.id, name: v.put.data?.name, on: calOn(v.put.data) });
                        if (prev && prev.deleted === v.put.deleted && stable(prev.data) === stable(v.put.data)) same += 1;
                        else {
                            puts.push(v.put);
                            // Navin just started this session: ring the client
                            const d = v.put.data;
                            if (who.kind === 'admin' && v.put.kind === 'sessions' && !v.put.deleted && d?.status === 'live' && !d?.viaLink && (prev?.deleted || prev?.data?.status !== 'live'))
                                rings.push(d);
                            if (who.kind === 'client' && v.put.kind === 'asks' && d?.status === 'pending' && !prev) asks.push({ type: 'ask', ask: d });
                            // Navin answered a request: tell the client
                            if (who.kind === 'admin' && v.put.kind === 'asks' && d && prev?.data?.status === 'pending' && (d.status === 'approved' || d.status === 'declined')) answered.push(d);
                            if (who.kind === 'client' && v.put.kind === 'sessions' && !v.put.deleted && d) {
                                const was = prev?.data;
                                if (d.request?.status === 'pending' && was?.request?.at !== d.request.at) asks.push({ type: 'request', session: d });
                                if (d.status === 'cancelled' && was?.status !== 'cancelled') asks.push({ type: 'cancel', session: d });
                            }
                            // A new message from Navin with a phone alert
                            if (who.kind === 'admin' && v.put.kind === 'announcements' && !v.put.deleted && d?.alert && (!prev || prev.deleted)) notes.push(d);
                        }
                    }
                    else {
                        const cur = validKind(ch?.kind, ch?.id) ? await store.get(ch.kind, ch.id) : null;
                        rejected.push({ kind: ch?.kind, id: ch?.id, reason: v.reject, current: cur && canSee(who, cur) && !cur.deleted ? outData(cur.kind, cur.data) : null });
                    }
                }
                const rev = puts.length ? await store.putMany(puts, actor(who)) : await store.rev();
                // Worth a line in the activity log: client sign-ins, added and removed clients
                if (who.kind === 'admin')
                    for (const p of puts) {
                        if (p.kind !== 'clients') continue;
                        const was = clientBefore.get(p.id);
                        if (p.deleted) {
                            if (was && !was.deleted) await store.audit(actor(who), 'client_removed', { id: p.id, name: was.data?.name });
                        } else if (!was || was.deleted) await store.audit(actor(who), 'client_added', { id: p.id, name: p.data?.name });
                        else if (p.data?.login?.hash && p.data.login.hash !== was.data?.login?.hash) await store.audit(actor(who), 'client_login', { id: p.id, name: p.data?.name, created: !was.data?.login?.hash });
                    }
                for (const p of puts) {
                    if (p.kind !== 'clients' || p.deleted) continue;
                    const was = clientBefore.get(p.id);
                    const before = was && !was.deleted ? accessStatus(was.data) : null;
                    const after = accessStatus(p.data);
                    if (before !== after) await store.audit(actor(who), 'client_access', { id: p.id, status: after });
                }
                for (const c of calChoices) await store.audit(c.id, 'client_calendar', c);
                if (calKeys.size || calClients.size) {
                    const cal = gcal.touch(calKeys, calClients).catch(() => null);
                    if (gcal.serverless) await Promise.race([cal, new Promise((res) => setTimeout(res, 8000))]);
                }
                if (mailChanges.length) {
                    const m = mailer.onSaved(mailChanges).catch(() => []);
                    if (mailer.serverless) await Promise.race([m, new Promise((res) => setTimeout(res, 8000))]);
                }
                if (answered.length) await Promise.race([tellAnswered(answered).catch(() => 0), new Promise((res) => setTimeout(res, 4000))]);
                const rang = rings.length ? await ringClients(rings) : 0;
                const alerted = notes.length ? await alertNotes(notes) : 0;
                if (asks.length) {
                    const me = (await store.getCached('clients', who.clientId))?.data?.name ?? 'A client';
                    await Promise.race([reminders.clientChange(asks, me).catch(() => 0), new Promise((res) => setTimeout(res, 4000))]);
                }
                return json(200, { rev, applied: puts.length, unchanged: same, rejected, rang, alerted });
            }

            if (path === '/api/import' && method === 'POST') {
                if (!staff(who)) return json(403, { error: 'Only the admins can import.' });
                const state = body?.state;
                if (!state || !state.trainer || !Array.isArray(state.clients)) return json(400, { error: 'That is not a Vinner data file.' });
                const n = await store.count();
                if (n > 0 && !body.replace) return json(409, { error: 'The database already has data. Send replace: true to overwrite it.', records: n });
                const incoming = stateToRecords(state);
                const keep = new Set(incoming.map((r) => `${r.kind}/${r.id}`));
                const gone = body.replace ? (await store.all()).filter((r) => !keep.has(`${r.kind}/${r.id}`)).map((r) => ({ kind: r.kind, id: r.id, deleted: true })) : [];
                const rev = await store.putMany([...incoming, ...gone], actor(who));
                await store.audit(actor(who), body.replace ? 'replace' : 'import', { records: incoming.length, removed: gone.length });
                return json(200, { rev, imported: incoming.length, removed: gone.length });
            }

            if (path === '/api/export' && method === 'GET') {
                if (!staff(who)) return json(403, { error: 'Only the admins can export.' });
                const all = await store.all();
                const state = Object.fromEntries(COLLECTIONS.map((k) => [k, []]));
                for (const r of all) {
                    if (r.kind === 'settings') {
                        if (r.id === 'version') state.version = r.data?.value;
                        else if (SETTINGS.includes(r.id)) state[r.id] = r.data;
                    } else if (state[r.kind]) state[r.kind].push(r.data);
                }
                await store.audit(actor(who), 'export', { records: all.length });
                return json(200, { exportedAt: new Date().toISOString(), state });
            }
            return json(404, { error: 'Not found' });
        } catch (e) {
            log.error?.('[vinner] API error:', e);
            return json(500, { error: 'Something went wrong on the server.' });
        }
    };
    // Every API answer is timed for Settings > Performance
    const handle = async (req) => {
        const t = Date.now();
        const ctx = {};
        const res = await inner({ ...req, ctx });
        if (ctx.renew && res.status < 400 && !res.cookies)
            try {
                res.cookies = (await sessionOut(ctx.renew, req.headers ?? {})).cookies;
            } catch (e) {
                log.warn?.('[vinner] could not renew a session:', e?.message ?? e);
            }
        if (req.path !== '/api/perf/report' && req.path !== '/api/signal/poll') perf.api(req.path, res.status, Date.now() - t);
        if (res.status >= 500 && res.status !== 503) {
            void security.onServerError().catch(() => 0);
            const p = String(req.path ?? '').slice(0, 80);
            if (now() - (errorAudit.get(p) ?? 0) > 60000) {
                errorAudit.set(p, now());
                if (errorAudit.size > 500) errorAudit.clear();
                void store.audit('system', 'api_error', { path: p, status: res.status }).catch(() => 0);
            }
        }
        return res;
    };
    return { handle, usage, perf, reminders, security, gcal, mailer, signal };
}

const MAX_BODY = 12 * 1024 * 1024;
/** A client PDF sent by email: 3 MB as a file (about 4 MB as base64 in JSON), under Vercel's 4.5 MB request limit and far under Gmail's 25 MB. */
const MAX_DOC_BYTES = 3 * 1024 * 1024;
const readBody = (req) =>
    new Promise((resolve, reject) => {
        let size = 0;
        const parts = [];
        req.on('data', (c) => {
            size += c.length;
            if (size > MAX_BODY) {
                reject(Object.assign(new Error('too big'), { status: 413 }));
                req.destroy();
            } else parts.push(c);
        });
        req.on('end', () => resolve(Buffer.concat(parts).toString('utf8')));
        req.on('error', reject);
    });

/** Connect-style middleware for Node http and Vite. Answers /api/*, passes everything else to next(). */
export function nodeHandler(getApi, env = {}) {
    let apiRef = null; // for counting the data the API sends (Settings > Usage)
    const countOut = (n) => apiRef?.usage?.addApi(n);
    const origins = String(env.VINNER_CORS_ORIGINS || '').split(',').map((s) => s.trim()).filter(Boolean);
    return async (req, res, next) => {
        const url = new URL(req.url ?? '/', 'http://localhost');
        if (!url.pathname.startsWith('/api/')) return next ? next() : undefined;
        const origin = req.headers.origin;
        const cors = origin && (origins.includes('*') || origins.includes(origin)) ? { 'access-control-allow-origin': origin, vary: 'Origin', 'access-control-allow-headers': 'authorization, content-type, x-vinner-csrf', 'access-control-allow-methods': 'GET, POST, OPTIONS', 'access-control-max-age': '600' } : {};
        const send = (status, body, cookies) => {
            const text = JSON.stringify(body);
            const head = { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', 'x-content-type-options': 'nosniff', vary: 'Accept-Encoding', ...cors, ...(cookies?.length ? { 'set-cookie': cookies } : {}) };
            // Big answers (the first load of all the data) go compressed: often 5 to 10 times smaller
            if (text.length > 2048 && /\bgzip\b/.test(String(req.headers['accept-encoding'] ?? ''))) {
                const buf = zlib.gzipSync(text, { level: 6 });
                countOut(buf.length);
                res.writeHead(status, { ...head, 'content-encoding': 'gzip', 'content-length': buf.length });
                res.end(buf);
                return;
            }
            countOut(Buffer.byteLength(text));
            res.writeHead(status, head);
            res.end(text);
        };
        if (req.method === 'OPTIONS') {
            res.writeHead(204, cors);
            return res.end();
        }
        let body;
        if (req.method === 'POST') {
            try {
                const raw = await readBody(req);
                body = raw ? JSON.parse(raw) : {};
            } catch (e) {
                return send(e.status === 413 ? 413 : 400, { error: e.status === 413 ? 'Too much data in one request.' : 'Bad JSON.' });
            }
        }
        let api;
        try {
            api = await getApi();
            apiRef = api;
        } catch (e) {
            console.error('[vinner] database is not available:', e.message);
            return send(503, { error: 'The database is not available.', detail: e.message });
        }
        const ip = String(req.headers['x-forwarded-for'] ?? req.socket?.remoteAddress ?? '').split(',')[0].trim();
        const r = await api.handle({ method: req.method, path: url.pathname, query: Object.fromEntries(url.searchParams), headers: req.headers, body, ip });
        if (r.redirect) {
            res.writeHead(r.status || 302, { location: r.redirect, 'cache-control': 'no-store' });
            res.end();
            return;
        }
        if (r.file) {
            const d = r.file.data;
            countOut(d.length);
            const name = String(r.file.name || 'download').replace(/[^\w.-]+/g, '-');
            res.writeHead(r.status || 200, { 'content-type': r.file.type || 'application/octet-stream', 'content-length': d.length, 'content-disposition': `attachment; filename="${name}"`, 'cache-control': 'private, max-age=300', 'x-content-type-options': 'nosniff', ...cors });
            // Big files (an APK) go out in slices: one huge write is refused by Vercel above ~4.5 MB
            const SLICE = 256 * 1024;
            for (let o = 0; o < d.length; o += SLICE) res.write(d.subarray(o, o + SLICE));
            res.end();
            return;
        }
        send(r.status, r.body, r.cookies);
    };
}
