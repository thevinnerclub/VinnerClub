// Google Calendar: when Navin books a session, it goes on his Google Calendar with each client invited, so it
// shows in the client's calendar too (Google emails them the invite; Gmail adds it to their calendar).
// The event has a clear title, the workout plan, and a link that opens the session in Vinner.
// Moving a session updates the event; cancelling it removes the event (Google tells the clients).
//
// Setup (once): a Google Cloud OAuth client (Web), with redirect URI <app address>/api/google/callback.
//   VINNER_GOOGLE_CLIENT_ID, VINNER_GOOGLE_CLIENT_SECRET, and VINNER_PUBLIC_URL (the address clients open).
// Then Navin presses Connect Google Calendar in Settings > General.
//
// Stored in hx_meta (server only): gcal_account (refresh token, encrypted), gcal_options, gcal_map (session or
// class -> Google event id and a hash of what was sent), gcal_status (last sync, last error).
import { createSmtp } from './smtp.js';
import { htmlToText } from './emailText.js';
import { createCipheriv, createDecipheriv, createHash, createHmac, randomBytes } from 'node:crypto';

const SCOPES = ['openid', 'email', 'https://www.googleapis.com/auth/calendar.events', 'https://www.googleapis.com/auth/gmail.send'];
const b64 = (x) => Buffer.from(String(x)).toString('base64url');
const unb64 = (x) => Buffer.from(String(x ?? ''), 'base64url').toString('utf8');
/** A client's email counts only once they verified it (and it hasn't changed since). */
export const emailVerified = (c) => !!c?.email && !!c.emailVerified?.email && c.emailVerified.email === String(c.email).trim().toLowerCase();
const API = 'https://www.googleapis.com/calendar/v3/calendars';
export const DEFAULT_GCAL = { on: true, inviteClients: true, popupMin: 60 };
const EMOJI = { Strength: '🏋️', Conditioning: '🔥', 'Cross training': '⚡', Mobility: '🧘' };
const esc = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const first = (n) => String(n ?? '').split(' ')[0] || String(n ?? '');
const okEmail = (e) => typeof e === 'string' && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e.trim());
export const unitKeyOf = (s) => s.groupId ?? s.id;

export const cleanGcalOptions = (o) => {
    const x = { ...DEFAULT_GCAL, ...(o && typeof o === 'object' ? o : {}) };
    const m = Number(x.popupMin);
    return { on: x.on !== false, inviteClients: x.inviteClients !== false, popupMin: [0, 10, 15, 30, 60, 120, 1440].includes(m) ? m : 60 };
};

/** Who gets an invite: clients with a verified email who haven't turned calendar events off. */
export const attendeesFor = (sessions, clientsById, opts) =>
    !opts.inviteClients
        ? []
        : sessions
            .map((s) => clientsById.get(s.clientId))
            .filter((c) => c && okEmail(c.email) && emailVerified(c) && c.emailPrefs?.calendar !== false)
            .map((c) => ({ email: c.email.trim().toLowerCase(), displayName: c.name }))
            .filter((a, i, l) => l.findIndex((b) => b.email === a.email) === i);

/** The Google Calendar event for a booked session or class. Pure, so it can be tested. */
export const buildEvent = ({ key, sessions, clientsById, templatesById, trainer, appUrl, tz, opts }) => {
    const s0 = sessions[0];
    const tpls = [...new Set(sessions.map((s) => s.templateId))].map((id) => templatesById.get(id)).filter(Boolean);
    const tpl = tpls.length === 1 ? tpls[0] : null;
    const isClass = sessions.length > 1 || !!s0.groupId;
    const coach = trainer?.name || 'your coach';
    const emoji = EMOJI[tpl?.focus] ?? '💪';
    const what = isClass ? s0.groupName || tpl?.name || 'Group class' : tpl?.name || 'Training session';
    const summary = `${emoji} ${what} with ${first(coach)} · Vinner`;
    const link = `${appUrl.replace(/\/+$/, '')}/#session/${encodeURIComponent(key)}`;
    const startMs = Date.parse(s0.start);
    const endMs = startMs + (Number(s0.durationMin) || 45) * 60000;
    const plan = tpl?.exercises ?? [];
    const lines = [];
    lines.push(`<b>Your Vinner ${isClass ? 'class' : 'session'} with ${esc(coach)}</b>`);
    lines.push(`${esc(what)} · ${Number(s0.durationMin) || 45} min · ${isClass ? 'small group class' : '1-on-1'} · live video`);
    lines.push('');
    lines.push(`<b>▶ Join:</b> <a href="${esc(link)}">Open the session in Vinner</a>`);
    lines.push(`The Join button turns on when ${esc(first(coach))} starts. You'll get a ring on your phone too.`);
    if (plan.length) {
        lines.push('');
        lines.push(`<b>${isClass && !tpl ? 'The plan' : 'Today’s plan'}</b>`);
        lines.push(
            `<ul>${plan
                .slice(0, 8)
                .map((e) => `<li>${esc(e.name)} — ${esc(e.sets)} × ${esc(e.reps)}${e.load && !/^bodyweight$/i.test(e.load) ? ` · ${esc(e.load)}` : ''}</li>`)
                .join('')}${plan.length > 8 ? `<li>and ${plan.length - 8} more</li>` : ''}</ul>`,
        );
    } else if (isClass && tpls.length > 1) {
        lines.push('');
        lines.push('Everyone follows their own plan. Yours is in Vinner.');
    }
    lines.push('');
    lines.push('<b>Before you start</b>');
    lines.push('Water, a towel, space to move, and your phone or laptop where the camera can see you.');
    lines.push('');
    lines.push(`Can't make it? Ask to move it in Vinner: <a href="${esc(link)}">My sessions</a>`);
    lines.push(`Coach: ${esc(coach)}${trainer?.phone ? ` · ${esc(trainer.phone)}` : ''}`);
    const description = lines.join('<br>').replace(/<br><ul>/g, '<ul>').split('</ul><br><br>').join('</ul><br>');
    const attendees = attendeesFor(sessions, clientsById, opts);
    const event = {
        summary,
        description,
        location: link,
        start: { dateTime: new Date(startMs).toISOString(), timeZone: tz },
        end: { dateTime: new Date(endMs).toISOString(), timeZone: tz },
        attendees,
        guestsCanSeeOtherGuests: false, // class members never see each other
        guestsCanInviteOthers: false,
        guestsCanModify: false,
        source: { title: 'Vinner', url: link },
        colorId: '6',
        reminders: opts.popupMin ? { useDefault: false, overrides: [{ method: 'popup', minutes: opts.popupMin }] } : { useDefault: true },
        extendedProperties: { private: { vinner: key } },
    };
    const hash = createHash('sha256')
        .update(JSON.stringify([summary, description, event.start.dateTime, event.end.dateTime, attendees.map((a) => a.email).sort(), opts.popupMin]))
        .digest('hex')
        .slice(0, 24);
    return { event, hash, link };
};

export function createGcal({ store, env = {}, log = console, fetchImpl = globalThis.fetch, now = () => Date.now(), getSecret }) {
    const smtp = createSmtp(env, log);
    const clientId = env.VINNER_GOOGLE_CLIENT_ID || '';
    const clientSecret = env.VINNER_GOOGLE_CLIENT_SECRET || '';
    const tz = env.VINNER_TIMEZONE || 'Asia/Kolkata';
    const configured = !!(clientId && clientSecret);
    const serverless = !!(env.VERCEL || env.AWS_LAMBDA_FUNCTION_NAME || env.NETLIFY);
    let access = null; // { token, until }
    let chain = Promise.resolve();
    let pendingKeys = null;
    let pendingClients = null;
    let timer = null;

    // ---- small helpers
    const metaJson = async (k, d) => {
        try {
            return JSON.parse((await store.getMeta(k)) || 'null') ?? d;
        } catch {
            return d;
        }
    };
    const keyBytes = async () => createHash('sha256').update(`${await getSecret()}:gcal`).digest();
    const seal = async (obj) => {
        const iv = randomBytes(12);
        const c = createCipheriv('aes-256-gcm', await keyBytes(), iv);
        const ct = Buffer.concat([c.update(JSON.stringify(obj), 'utf8'), c.final()]);
        return `${iv.toString('base64')}.${c.getAuthTag().toString('base64')}.${ct.toString('base64')}`;
    };
    const open = async (text) => {
        try {
            const [iv, tag, ct] = String(text).split('.').map((x) => Buffer.from(x, 'base64'));
            const d = createDecipheriv('aes-256-gcm', await keyBytes(), iv);
            d.setAuthTag(tag);
            return JSON.parse(Buffer.concat([d.update(ct), d.final()]).toString('utf8'));
        } catch {
            return null;
        }
    };
    const account = async () => {
        const raw = await store.getMeta('gcal_account');
        return raw ? await open(raw) : null;
    };
    const options = async () => cleanGcalOptions(await metaJson('gcal_options', null));
    const setStatus = async (patch) => {
        const st = { ...(await metaJson('gcal_status', {})), ...patch };
        await store.setMeta('gcal_status', JSON.stringify(st));
        return st;
    };
    const sign = async (s) => createHmac('sha256', await getSecret()).update(`gcal-state:${s}`).digest('base64url');

    const post = async (url, form) => {
        const r = await fetchImpl(url, { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams(form).toString() });
        let body = null;
        try {
            body = await r.json();
        } catch {
            body = null;
        }
        return { ok: r.ok, status: r.status, body };
    };

    const token = async () => {
        if (access && access.until - now() > 60000) return access.token;
        const acc = await account();
        if (!acc?.refresh) throw Object.assign(new Error('Google Calendar is not connected.'), { code: 'not_connected' });
        const r = await post('https://oauth2.googleapis.com/token', { client_id: clientId, client_secret: clientSecret, refresh_token: acc.refresh, grant_type: 'refresh_token' });
        if (!r.ok) {
            if (r.body?.error === 'invalid_grant') {
                await store.setMeta('gcal_account', '');
                access = null;
                await setStatus({ lastError: 'Google access was removed or expired. Connect Google Calendar again.', lastErrorAt: new Date(now()).toISOString(), expired: true });
                await store.audit('system', 'gcal_error', { message: 'Google access expired' });
            }
            throw new Error(`Google sign-in failed (${r.body?.error ?? r.status})`);
        }
        access = { token: r.body.access_token, until: now() + (Number(r.body.expires_in) || 3600) * 1000 };
        return access.token;
    };

    const gapi = async (method, path, body) => {
        const acc = await account();
        const cal = encodeURIComponent(acc?.calendarId || 'primary');
        const t = await token();
        const r = await fetchImpl(`${API}/${cal}/events${path}`, {
            method,
            headers: { authorization: `Bearer ${t}`, ...(body ? { 'content-type': 'application/json' } : {}) },
            body: body ? JSON.stringify(body) : undefined,
        });
        let out = null;
        if (r.status !== 204) {
            try {
                out = await r.json();
            } catch {
                out = null;
            }
        }
        return { ok: r.ok, status: r.status, body: out };
    };

    // ---- reconcile booked sessions with Google
    /** keys: session/class keys to check (null = everything upcoming). clients: client ids whose sessions to check. */
    const run = async (keys, clientIds) => {
        const result = { created: 0, updated: 0, removed: 0, failed: 0, skipped: 0 };
        const acc = await account();
        const opts = await options();
        if (!configured || !acc?.refresh || !opts.on) return { ...result, off: true };
        const [sessRecs, clientRecs, tplRecs, trainerRec] = await Promise.all([store.listKind('sessions'), store.listKind('clients'), store.listKind('templates'), store.get('settings', 'trainer')]);
        const live = (recs) => recs.filter((r) => !r.deleted && r.data).map((r) => r.data);
        const sessions = live(sessRecs);
        const byId = new Map(sessions.map((s) => [s.id, s]));
        const clientsById = new Map(live(clientRecs).map((c) => [c.id, c]));
        const templatesById = new Map(live(tplRecs).map((t) => [t.id, t]));
        const trainer = trainerRec?.data ?? null;
        const map = await metaJson('gcal_map', {});
        const t = now();
        // What should be on the calendar: upcoming booked sessions, grouped by class
        const want = new Map();
        for (const s of sessions) {
            if (s.status !== 'scheduled' || String(s.clientId).startsWith('g-') || Date.parse(s.start) + (Number(s.durationMin) || 45) * 60000 < t) continue;
            const k = unitKeyOf(s);
            if (!want.has(k)) want.set(k, []);
            want.get(k).push(s);
        }
        let todo;
        if (!keys && !clientIds) todo = new Set([...want.keys(), ...Object.keys(map)]);
        else {
            todo = new Set(keys ?? []);
            for (const [k, list] of want) if (list.some((s) => clientIds?.has(s.clientId))) todo.add(k);
            // a session that moved out of an event (another time, or out of a class)
            for (const [k, m] of Object.entries(map)) if ((m.sessions ?? []).some((id) => todo.has(id) || keys?.has(id) || clientIds?.has(byId.get(id)?.clientId))) todo.add(k);
        }
        const appUrl = env.VINNER_PUBLIC_URL || acc.appUrl || 'http://localhost:5173';
        let lastError = '';
        for (const k of todo) {
            const list = want.get(k);
            const m = map[k];
            try {
                if (list?.length) {
                    list.sort((a, b) => String(a.id).localeCompare(String(b.id)));
                    const { event, hash } = buildEvent({ key: k, sessions: list, clientsById, templatesById, trainer, appUrl, tz, opts });
                    const ids = list.map((s) => s.id);
                    if (m?.eventId && m.hash === hash) {
                        if (String(m.sessions) !== String(ids)) map[k] = { ...m, sessions: ids };
                        result.skipped += 1;
                        continue;
                    }
                    let r = m?.eventId ? await gapi('PATCH', `/${encodeURIComponent(m.eventId)}?sendUpdates=all`, event) : null;
                    if (!r || r.status === 404 || r.status === 410) {
                        r = await gapi('POST', '?sendUpdates=all', event);
                        if (r.ok) result.created += 1;
                    } else if (r.ok) result.updated += 1;
                    if (!r.ok) throw new Error(r.body?.error?.message || `Google said ${r.status}`);
                    map[k] = { eventId: r.body.id, hash, sessions: ids, start: list[0].start, link: r.body.htmlLink ?? '' };
                } else if (m) {
                    // Not booked any more. Keep events of sessions that happened; remove cancelled or moved ones.
                    const happened = (m.sessions ?? []).some((id) => ['live', 'completed', 'missed'].includes(byId.get(id)?.status));
                    if (!happened && m.eventId && Date.parse(m.start) > t - 3600e3) {
                        const r = await gapi('DELETE', `/${encodeURIComponent(m.eventId)}?sendUpdates=all`);
                        if (!r.ok && r.status !== 404 && r.status !== 410) throw new Error(r.body?.error?.message || `Google said ${r.status}`);
                        result.removed += 1;
                    }
                    delete map[k];
                }
            } catch (e) {
                result.failed += 1;
                lastError = e?.message ?? String(e);
                if (/not connected|sign-in failed/i.test(lastError)) break;
            }
        }
        // Forget events of sessions long past
        for (const [k, m] of Object.entries(map)) if (Date.parse(m.start) < t - 3 * 864e5) delete map[k];
        await store.setMeta('gcal_map', JSON.stringify(map));
        const changed = result.created + result.updated + result.removed;
        if (changed || result.failed || !keys)
            await setStatus({
                lastSync: new Date(t).toISOString(),
                lastResult: result,
                ...(lastError ? { lastError, lastErrorAt: new Date(t).toISOString() } : {}),
                ...(changed && !lastError ? { lastError: '' } : {}),
                events: Object.keys(map).length,
            });
        if (lastError) log.warn?.('[vinner] Google Calendar:', lastError);
        return result;
    };
    const queue = (fn) => {
        const p = chain.then(fn, fn);
        chain = p.catch(() => undefined);
        return p;
    };

    return {
        configured,
        serverless,
        tz,
        options,
        account,
        async status() {
            const acc = await account();
            const st = await metaJson('gcal_status', {});
            return { configured, connected: !!acc?.refresh, email: acc?.email ?? '', connectedAt: acc?.connectedAt ?? null, options: await options(), status: st, missing: configured ? [] : ['VINNER_GOOGLE_CLIENT_ID', 'VINNER_GOOGLE_CLIENT_SECRET'].filter((k) => !env[k]) };
        },
        async setOptions(o) {
            const c = cleanGcalOptions({ ...(await options()), ...(o ?? {}) });
            await store.setMeta('gcal_options', JSON.stringify(c));
            return c;
        },
        redirectUri: (origin) => `${(env.VINNER_PUBLIC_URL || origin).replace(/\/+$/, '')}/api/google/callback`,
        async authUrl(origin) {
            const state = `${now().toString(36)}.${randomBytes(9).toString('base64url')}.${Buffer.from(origin).toString('base64url')}`;
            const q = new URLSearchParams({
                client_id: clientId,
                redirect_uri: this.redirectUri(origin),
                response_type: 'code',
                scope: SCOPES.join(' '),
                access_type: 'offline',
                prompt: 'consent',
                include_granted_scopes: 'true',
                state: `${state}.${await sign(state)}`,
            });
            return `https://accounts.google.com/o/oauth2/v2/auth?${q}`;
        },
        /** Google sent Navin back with a code. Returns { ok, email } or { error }. */
        async callback({ code, state }) {
            const parts = String(state ?? '').split('.');
            if (parts.length !== 4) return { error: 'The sign-in link was not valid. Try again.' };
            const base = parts.slice(0, 3).join('.');
            if ((await sign(base)) !== parts[3]) return { error: 'The sign-in link was not valid. Try again.' };
            if (now() - parseInt(parts[0], 36) > 15 * 60000) return { error: 'The sign-in took too long. Try again.' };
            const origin = Buffer.from(parts[2], 'base64url').toString('utf8');
            const r = await post('https://oauth2.googleapis.com/token', { code: String(code ?? ''), client_id: clientId, client_secret: clientSecret, redirect_uri: this.redirectUri(origin), grant_type: 'authorization_code' });
            if (!r.ok) return { error: `Google didn't accept the sign-in (${r.body?.error_description ?? r.body?.error ?? r.status}).` };
            if (!String(r.body.scope ?? '').includes('calendar.events')) return { error: 'Calendar access was not allowed. Connect again and tick the calendar box.' };
            const old = await account();
            const refresh = r.body.refresh_token || old?.refresh;
            if (!refresh) return { error: "Google didn't give lasting access. Remove Vinner in your Google account (Security > Third-party access) and connect again." };
            let email = '';
            try {
                email = JSON.parse(Buffer.from(String(r.body.id_token).split('.')[1], 'base64url').toString('utf8')).email ?? '';
            } catch {
                email = '';
            }
            await store.setMeta('gcal_account', await seal({ refresh, email, connectedAt: new Date(now()).toISOString(), calendarId: 'primary', appUrl: origin, scope: String(r.body.scope ?? '') }));
            access = { token: r.body.access_token, until: now() + (Number(r.body.expires_in) || 3600) * 1000 };
            await setStatus({ lastError: '', expired: false });
            await store.audit('admin', 'gcal_connected', { email });
            return { ok: true, email };
        },
        smtp,
        /** Can Vinner send email (SMTP, else Navin's Gmail) (verification codes)? */
        async canMail() {
            if (smtp.configured) return true;
            const acc = await account();
            return !!acc?.refresh && String(acc.scope ?? '').includes('gmail.send');
        },
        /** Send one HTML email from Navin's Gmail. */
        async sendMail(to, subject, html, attachments, text) {
            if (smtp.configured) {
                await smtp.send(to, subject, html, attachments, text);
                return true;
            }
            if (!(await this.canMail())) throw Object.assign(new Error('Email sending is not set up.'), { code: 'no_mail' });
            const t = await token();
            const wrap = (b) => b.toString('base64').replace(/.{76}/g, '$&\r\n');
            const head = [`To: ${to}`, `Subject: =?UTF-8?B?${Buffer.from(subject).toString('base64')}?=`, `Date: ${new Date().toUTCString()}`, 'MIME-Version: 1.0'];
            // Always multipart/alternative: a plain-text part first, then the HTML (inside multipart/mixed when there are attachments)
            const alt = `hx_${randomBytes(9).toString('hex')}`;
            const plain = String(text ?? '').trim() || htmlToText(html);
            const altBody = [
                `--${alt}`, 'Content-Type: text/plain; charset=UTF-8', 'Content-Transfer-Encoding: base64', '', wrap(Buffer.from(plain)),
                `--${alt}`, 'Content-Type: text/html; charset=UTF-8', 'Content-Transfer-Encoding: base64', '', wrap(Buffer.from(html)),
                `--${alt}--`,
            ];
            let raw;
            if (attachments?.length) {
                const bd = `hx_${randomBytes(9).toString('hex')}`;
                raw = [
                    ...head,
                    `Content-Type: multipart/mixed; boundary="${bd}"`,
                    '',
                    `--${bd}`,
                    `Content-Type: multipart/alternative; boundary="${alt}"`,
                    '',
                    ...altBody,
                    ...attachments.flatMap((a) => [`--${bd}`, `Content-Type: ${a.type || 'application/pdf'}; name="${a.filename}"`, `Content-Disposition: attachment; filename="${a.filename}"`, 'Content-Transfer-Encoding: base64', '', wrap(Buffer.from(a.data))]),
                    `--${bd}--`,
                    '',
                ].join('\r\n');
            } else raw = [...head, `Content-Type: multipart/alternative; boundary="${alt}"`, '', ...altBody, ''].join('\r\n');
            const r = await fetchImpl('https://gmail.googleapis.com/gmail/v1/users/me/messages/send', { method: 'POST', headers: { authorization: `Bearer ${t}`, 'content-type': 'application/json' }, body: JSON.stringify({ raw: Buffer.from(raw).toString('base64url') }) });
            if (!r.ok) {
                let msg = '';
                try {
                    msg = (await r.json())?.error?.message ?? '';
                } catch {
                    msg = '';
                }
                throw new Error(`Gmail said ${r.status}${msg ? `: ${msg}` : ''}`);
            }
            return true;
        },
        /** A client proves they own their email by signing in to that Google account (identity only). */
        async verifyUrl(origin, clientIdOfClient, email) {
            const base = ['v', now().toString(36), b64(clientIdOfClient), b64(email), b64(origin)].join('.');
            const q = new URLSearchParams({
                client_id: clientId,
                redirect_uri: this.redirectUri(origin),
                response_type: 'code',
                scope: 'openid email',
                prompt: 'select_account',
                login_hint: email,
                state: `${base}.${await sign(base)}`,
            });
            return `https://accounts.google.com/o/oauth2/v2/auth?${q}`;
        },
        isVerifyState: (state) => String(state ?? '').startsWith('v.'),
        originOf: (state) => {
            const p = String(state ?? '').split('.');
            return unb64(p[0] === 'v' ? p[4] : p[2]);
        },
        /** Back from Google for a client's email check: { clientId, email, ok } or { error }. */
        async verifyCallback({ code, state }) {
            const p = String(state ?? '').split('.');
            if (p.length !== 6 || p[0] !== 'v') return { error: 'The link was not valid. Try again.' };
            const base = p.slice(0, 5).join('.');
            if ((await sign(base)) !== p[5]) return { error: 'The link was not valid. Try again.' };
            if (now() - parseInt(p[1], 36) > 15 * 60000) return { error: 'That took too long. Try again.' };
            const cid = unb64(p[2]);
            const want = unb64(p[3]).trim().toLowerCase();
            const origin = unb64(p[4]);
            const r = await post('https://oauth2.googleapis.com/token', { code: String(code ?? ''), client_id: clientId, client_secret: clientSecret, redirect_uri: this.redirectUri(origin), grant_type: 'authorization_code' });
            if (!r.ok) return { clientId: cid, error: `Google didn't accept the sign-in (${r.body?.error ?? r.status}).` };
            let claims = {};
            try {
                claims = JSON.parse(Buffer.from(String(r.body.id_token).split('.')[1], 'base64url').toString('utf8'));
            } catch {
                claims = {};
            }
            const got = String(claims.email ?? '').toLowerCase();
            if (!got || claims.email_verified === false) return { clientId: cid, error: "Google couldn't confirm that email." };
            if (got !== want) return { clientId: cid, error: `You signed in as ${got}, not ${want}. Pick the right Google account, or change your email.` };
            return { clientId: cid, email: want, ok: true };
        },
        async disconnect() {
            const acc = await account();
            if (acc?.refresh) await fetchImpl(`https://oauth2.googleapis.com/revoke?token=${encodeURIComponent(acc.refresh)}`, { method: 'POST' }).catch(() => undefined);
            await store.setMeta('gcal_account', '');
            access = null;
            await store.audit('admin', 'gcal_disconnected', { email: acc?.email ?? '' });
        },
        /** Check everything upcoming now. */
        syncAll: () => queue(() => run(null, null)),
        /** Sessions (or clients) changed: update their events shortly, batching quick edits. */
        touch(keys, clientIds) {
            if (!configured || (!keys.size && !clientIds.size)) return Promise.resolve(null);
            pendingKeys = new Set([...(pendingKeys ?? []), ...keys]);
            pendingClients = new Set([...(pendingClients ?? []), ...clientIds]);
            const go = () => {
                const k = pendingKeys;
                const c = pendingClients;
                pendingKeys = null;
                pendingClients = null;
                return queue(() => run(k ?? new Set(), c ?? new Set()));
            };
            if (serverless) return go(); // no background work on Vercel: do it within the request
            clearTimeout(timer);
            return new Promise((res) => {
                timer = setTimeout(() => go().then(res, () => res(null)), 1500);
                timer.unref?.();
            });
        },
        _run: run,
    };
}
