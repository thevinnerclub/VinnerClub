// Amit's Activity log tab: the full audit log (hx_audit) with filters, readable sentences and CSV.
// Only shows what is already recorded. Secrets never leave the server: keys that can hold one are hidden,
// and so is anything in a value that looks like a token.
import { ACTION_GROUPS, describe, whoOf } from './activity.js';

export const MAX_PAGE = 200;
const SCAN_BATCH = 1000;
const SCAN_BATCHES = 20; // at most 20,000 entries looked at per request
const CSV_ROWS = 5000;
const IST = 5.5 * 3600e3;

/** Event names people can filter on. Other recorded events still show, with a readable name. */
export const EVENT_LABELS = {
    login: 'Sign-in',
    login_failed: 'Failed sign-in',
    logout: 'Sign-out',
    tech_otp_sent: 'Sign-in code sent',
    otp_failed: 'Wrong sign-in code',
    otp_mail_failed: 'Sign-in code email failed',
    password_changed: 'Password changed',
    password_reset: 'Password reset',
    password_reset_manual: 'Password reset by hand',
    password_set_by_tech: 'Password set by the technical admin',
    password_override_removed: 'Password override removed',
    reset_requested: 'Password reset asked for',
    reset_mail_failed: 'Password reset email failed',
    invite_created: 'Invite created',
    invite_emailed: 'Invite emailed',
    invite_mail_failed: 'Invite email failed',
    invite_used: 'Invite opened',
    tab_perms: 'Tab permissions changed',
    session_policy_changed: 'Session length changed',
    signout_everywhere: 'Signed out everywhere',
    email_sent: 'Email sent',
    email_failed: 'Email failed',
    email_settings: 'Email settings changed',
    email_verified: 'Email confirmed',
    email_unverified: 'Email confirmation taken back',
    otp_sent: 'Email code sent',
    otp_locked: 'Email code locked',
    client_added: 'Client added',
    client_removed: 'Client removed',
    client_login: 'Client sign-in set',
    client_calendar: 'Client calendar setting',
    join_request: 'Join request',
    maintenance_on: 'Maintenance on',
    maintenance_scheduled: 'Maintenance planned',
    maintenance_off: 'Maintenance off',
    video_policy: 'Video quality changed',
    roles: 'Titles changed',
    gcal_connected: 'Calendar connected',
    gcal_disconnected: 'Calendar disconnected',
    gcal_options: 'Calendar options changed',
    gcal_error: 'Calendar problem',
    app_build: 'App build',
    app_publish: 'App published',
    app_settings: 'App details changed',
    call_started: 'Call started',
    call_ended: 'Call ended',
    api_error: 'Server error',
    import: 'Data loaded',
    replace: 'Backup restored',
    export: 'Backup downloaded',
    security_alert: 'Security alert',
    security_settings: 'Security settings changed',
};
export const GROUP_LABELS = { signin: 'Sign-ins', changes: 'Changes', errors: 'Errors', data: 'Data and backups', security: 'Security' };

const SECRET_KEY = /pass(word)?|pwd|token|otp|secret|hash|salt|cookie|authori[sz]ation|bearer|challenge|credential|api[-_]?key|private|signature|session|^code$|^link$|^key$/i;
const SECRET_VALUE = [/\b[0-9a-f]{32,}\b/gi, /\bBearer\s+\S+/gi, /\bey[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{4,}/g, /(#|\?)(invite|token|t|code)=[^\s&"']+/gi, /\b[A-Za-z0-9_-]{40,}\b/g];
const HIDDEN = '[hidden]';

/** A string without anything that looks like a token or link secret. */
export const scrubText = (s) => SECRET_VALUE.reduce((t, re) => t.replace(re, (m) => (m.startsWith('#') || m.startsWith('?') ? `${m[0]}[hidden]` : HIDDEN)), String(s));

/** Log details made safe to show: secret-looking keys are hidden, long or token-like text is scrubbed, size is capped. */
export const redact = (v, depth = 0) => {
    if (v == null) return v;
    if (typeof v === 'string') return scrubText(v).slice(0, 500);
    if (typeof v === 'number' || typeof v === 'boolean') return v;
    if (depth >= 4) return HIDDEN;
    if (Array.isArray(v)) return v.slice(0, 50).map((x) => redact(x, depth + 1));
    if (typeof v === 'object') return Object.fromEntries(Object.entries(v).slice(0, 50).map(([k, x]) => [k, SECRET_KEY.test(k) ? HIDDEN : redact(x, depth + 1)]));
    return undefined;
};

/** Who the entry is about, as an access identity: 'tech', 'admin', 'client:<id>' or the raw actor. */
const identityOf = (actor, names) => (actor === 'tech' || actor === 'admin' ? actor : actor && names.clients.has(actor) ? `client:${actor}` : actor || '');
const targetName = (t, names) => {
    const id = String(t ?? '');
    if (id === 'tech') return names.tech;
    if (id === 'admin') return names.coach;
    return names.clients.get(id.startsWith('client:') ? id.slice(7) : id) ?? '';
};
const lower1 = (s) => (s ? s[0].toLowerCase() + s.slice(1) : s);

/** One entry in a sentence such as "Navin sent an invite to Priya". */
export const sentence = (x, who, names) => {
    const d = x.detail ?? {};
    const name = who.name;
    const client = d.name || targetName(d.id ?? d.client, names);
    const target = targetName(d.target, names) || (d.target ? 'someone' : '');
    switch (x.action) {
        case 'login':
            return `${name} signed in`;
        case 'logout':
            return `${name} signed out`;
        case 'login_failed':
            return `Failed sign-in as “${scrubText(x.actor ?? '').slice(0, 60)}”`;
        case 'tech_otp_sent':
            return `A sign-in code was emailed to ${names.tech}`;
        case 'otp_failed':
            return `A wrong sign-in code was entered for ${name}`;
        case 'invite_created':
            return `${name} created an invite for ${client || 'a client'}`;
        case 'invite_emailed':
            return `${name} sent an invite to ${client || 'a client'}`;
        case 'invite_used':
            return `${client || name} opened a sign-in invite`;
        case 'password_set_by_tech':
            return `${name} set a new password for ${target || targetName(d.target, names) || 'someone'}`;
        case 'password_changed':
            return `${name} changed their password`;
        case 'password_reset':
            return `${name} reset their password`;
        case 'tab_perms': {
            const a = Array.isArray(d.added) ? d.added.length : 0;
            const r = Array.isArray(d.removed) ? d.removed.length : 0;
            return `${name} changed which tabs ${names.coach} can open (${a} switched off, ${r} switched on)`;
        }
        case 'session_policy_changed': {
            const was = d.was ?? {};
            return `${name} changed how long sign-ins last: ${names.coach} ${was.trainerHours ?? '?'} h → ${d.trainerHours ?? '?'} h, clients ${was.clientHours ?? '?'} h → ${d.clientHours ?? '?'} h`;
        }
        case 'signout_everywhere':
            return `${name} signed ${target || 'someone'} out of every device`;
        case 'email_sent':
            return `A ${d.kind ?? ''} email was sent${d.to_domain ? ` to ${d.to_domain}` : ''}`.replace('A  email', 'An email');
        case 'email_failed':
            return `A ${d.kind ?? ''} email could not be sent${d.error ? `: ${scrubText(d.error)}` : ''}`.replace('A  email', 'An email');
        default: {
            const text = describe(x).text;
            return `${name}: ${lower1(text)}`;
        }
    }
};

/** What a "filter by user" value matches: the person's own entries, failed sign-ins typed as them, and entries about them. */
const userMatcher = (user, names, idents) => {
    const id = String(user ?? '');
    if (!id) return null;
    const cid = id.startsWith('client:') ? id.slice(7) : '';
    const typed = new Set((idents?.[id] ?? []).map((s) => String(s).trim().toLowerCase()).filter(Boolean));
    return (x) => {
        if (identityOf(x.actor, names) === id) return true;
        if (x.action === 'login_failed' && typed.has(String(x.actor ?? '').trim().toLowerCase())) return true;
        const d = x.detail ?? {};
        if (d.target === id) return true;
        if (cid && (d.id === cid || d.client === cid)) return true;
        return false;
    };
};

/** A date typed as YYYY-MM-DD means that day in India time. Returns ms or NaN. */
const dayStart = (s) => (/^\d{4}-\d{2}-\d{2}$/.test(s) ? Date.parse(`${s}T00:00:00Z`) - IST : Date.parse(s));
export const parseRange = (from, to) => {
    const a = from ? dayStart(String(from)) : NaN;
    const b = to ? (/^\d{4}-\d{2}-\d{2}$/.test(String(to)) ? dayStart(String(to)) + 864e5 : Date.parse(String(to))) : NaN;
    return { from: Number.isFinite(a) ? a : null, to: Number.isFinite(b) ? b : null };
};

/** A log entry ready to send: readable text, who, safe details. */
export const toEntry = (x, names) => {
    const who = whoOf(x.action === 'login_failed' ? null : x.actor, names);
    const d = describe(x);
    return {
        id: x.id,
        at: x.at,
        action: x.action,
        label: EVENT_LABELS[x.action] ?? x.action.replace(/_/g, ' '),
        group: d.group,
        tone: d.tone,
        user: x.action === 'login_failed' ? '' : identityOf(x.actor, names),
        who: { name: who.name, role: who.role, kind: who.kind },
        text: sentence(x, who, names),
        ip: typeof x.detail?.ip === 'string' ? scrubText(x.detail.ip).slice(0, 60) : null,
        detail: redact(x.detail ?? {}),
    };
};

/**
 * One page of the log, newest first. Filtering happens here (not in the browser) so a page is always full when the log has more.
 * query: user, type (an event name or a group), from, to, q, before (entry id to continue after), limit.
 * allow(rawEntry) limits what may appear at all; shape(entry) trims an entry before it is searched and returned.
 */
export const searchLog = async ({ store, names, idents, query = {}, max = MAX_PAGE, limit, allow, shape }) => {
    const want = Math.min(max, Math.max(1, Number(limit ?? query.limit) || 50));
    const type = String(query.type ?? '');
    const groups = Object.keys(GROUP_LABELS);
    const actions = type ? (groups.includes(type) ? ACTION_GROUPS[type] : [type]) : null;
    const range = parseRange(query.from, query.to);
    const byUser = userMatcher(query.user, names, idents);
    const needle = String(query.q ?? '').trim().toLowerCase().slice(0, 100);
    const out = [];
    let cursor = Number(query.before) || 0;
    let more = false;
    for (let i = 0; i < SCAN_BATCHES && !more; i++) {
        const batch = await store.auditList({ limit: SCAN_BATCH, before: cursor, since: range.from != null ? new Date(range.from).toISOString() : '' });
        if (!batch.length) break;
        for (const x of batch) {
            cursor = x.id;
            if (allow && !allow(x)) continue;
            if (actions && !actions.includes(x.action)) continue;
            const t = Date.parse(x.at);
            if (range.to != null && t >= range.to) continue;
            if (byUser && !byUser(x)) continue;
            const e = shape ? shape(toEntry(x, names)) : toEntry(x, names);
            if (needle && !`${e.text} ${e.label} ${e.action} ${e.who.name} ${e.ip ?? ''} ${JSON.stringify(e.detail)}`.toLowerCase().includes(needle)) continue;
            if (out.length >= want) {
                more = true;
                break;
            }
            out.push(e);
            cursor = x.id;
        }
        if (batch.length < SCAN_BATCH) break;
    }
    return { items: out, more, next: out.length ? out[out.length - 1].id : 0 };
};

/** A cell that a spreadsheet will not run as a formula. */
const cell = (v) => {
    let s = v == null ? '' : String(v);
    if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
    return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};
export const CSV_HEAD = ['Time (UTC)', 'Time (India)', 'Person', 'Role', 'Event', 'What happened', 'Address', 'Details'];
export const toCsv = (items) => {
    const rows = items.map((e) => [e.at, new Date(Date.parse(e.at) + IST).toISOString().replace('T', ' ').slice(0, 19), e.who.name, e.who.role, e.label, e.text, e.ip ?? '', JSON.stringify(e.detail)]);
    return `\ufeff${[CSV_HEAD, ...rows].map((r) => r.map(cell).join(',')).join('\r\n')}\r\n`;
};
export const CSV_LIMIT = CSV_ROWS;
