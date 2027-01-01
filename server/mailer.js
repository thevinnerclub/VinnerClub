// Automatic emails to clients, sent from Navin's Gmail (the Google connection with "Send email on your behalf").
// Only to clients whose email is VERIFIED, and only the kinds they kept on (My profile > Emails):
//   emailPrefs.invoices:  new invoice (PDF attached), receipt when paid, due tomorrow, overdue (day 1, 7, 14)
//   emailPrefs.reminders: session reminder (N hours before), session booked / moved / cancelled by Navin
//     (skipped when the client already gets the Google Calendar invite, which Google emails anyway)
// Each email goes once (hx_meta "emails_sent"); the last 100 are listed for Navin (hx_meta "emails_log").
// The timed ones (reminders, due, overdue) need an always-on server; on Vercel only the ones caused by a save go.
import { emailVerified } from './gcal.js';
import { invoicePdf } from '../src/pdf/docs.js';

export const DEFAULT_EMAILS = { on: true, invoices: true, receipts: true, paymentReminders: true, sessionReminders: true, reminderHours: 24, changes: true };
export const cleanEmails = (o) => {
    const x = { ...DEFAULT_EMAILS, ...(o && typeof o === 'object' ? o : {}) };
    const h = Number(x.reminderHours);
    return {
        on: x.on !== false,
        invoices: x.invoices !== false,
        receipts: x.receipts !== false,
        paymentReminders: x.paymentReminders !== false,
        sessionReminders: x.sessionReminders !== false,
        reminderHours: [2, 6, 12, 24, 48].includes(h) ? h : 24,
        changes: x.changes !== false,
    };
};

const esc = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const first = (n) => String(n ?? '').split(' ')[0] || 'there';
const inr = (n) => `₹${Math.round(Number(n) || 0).toLocaleString('en-IN')}`;
const monthName = (p) => {
    const [y, m] = String(p).split('-').map(Number);
    return y && m ? new Date(Date.UTC(y, m - 1, 15)).toLocaleDateString('en-IN', { month: 'long', year: 'numeric', timeZone: 'UTC' }) : String(p);
};
export const invoiceNumberOf = (invoices, inv) => {
    const same = invoices.filter((x) => x.period === inv.period).sort((a, b) => String(a.clientId).localeCompare(String(b.clientId)) || String(a.id).localeCompare(String(b.id)));
    return `vinner-${String(inv.period).replace('-', '')}-${String(Math.max(0, same.findIndex((x) => x.id === inv.id)) + 1).padStart(2, '0')}`;
};

/** The email around every message: dark header, white card, one button. */
export const layout = ({ coach, title, intro, rows = [], body = '', cta, foot = '', accent = '#EA580C' }) => `<!doctype html><html><body style="margin:0;background:#F2F4F6;font-family:Arial,Helvetica,sans-serif;color:#14181C">
<div style="max-width:560px;margin:0 auto;padding:24px 14px">
<div style="background:#14181C;border-radius:16px 16px 0 0;padding:18px 22px;color:#fff"><span style="display:inline-block;background:#232A31;border-radius:8px;padding:4px 8px;font-weight:900">H<span style="color:${accent}">X</span></span> <b style="font-size:16px;margin-left:6px">Vinner</b><span style="float:right;color:#9AA6B2;font-size:12px;padding-top:6px">${esc(coach)}</span></div>
<div style="background:#fff;border-radius:0 0 16px 16px;padding:24px 22px">
<h1 style="font-size:21px;line-height:1.25;margin:0 0 10px">${esc(title)}</h1>
${intro ? `<p style="font-size:15px;line-height:1.5;margin:0 0 16px;color:#333">${intro}</p>` : ''}
${rows.length ? `<table role="presentation" style="width:100%;border-collapse:collapse;margin:0 0 16px;font-size:14px">${rows.map(([k, v]) => `<tr><td style="padding:8px 0;color:#6B7680;border-bottom:1px solid #EEF0F2;width:38%">${esc(k)}</td><td style="padding:8px 0;border-bottom:1px solid #EEF0F2"><b>${v}</b></td></tr>`).join('')}</table>` : ''}
${body}
${cta ? `<p style="margin:20px 0 6px"><a href="${esc(cta.url)}" style="display:inline-block;background:${accent};color:#fff;text-decoration:none;font-weight:700;padding:12px 20px;border-radius:12px">${esc(cta.label)}</a></p>` : ''}
${foot ? `<p style="font-size:13px;color:#6B7680;line-height:1.5;margin:16px 0 0">${foot}</p>` : ''}
</div>
<p style="font-size:11.5px;color:#8A949E;text-align:center;line-height:1.5;margin:14px 0 0">You get this because you're training with ${esc(coach)} on Vinner. Turn these emails off in Vinner: My profile › Emails.</p>
</div></body></html>`;

export function createMailer({ store, gcal, env = {}, log = console, now = () => Date.now() }) {
    const tz = env.VINNER_TIMEZONE || 'Asia/Kolkata';
    const serverless = !!(env.VERCEL || env.AWS_LAMBDA_FUNCTION_NAME || env.NETLIFY);
    const meta = async (k, d) => {
        try {
            return JSON.parse((await store.getMeta(k)) || 'null') ?? d;
        } catch {
            return d;
        }
    };
    const settings = async () => cleanEmails(await meta('email_settings', null));
    const when = (iso, opt = {}) => new Date(iso).toLocaleString('en-IN', { timeZone: tz, weekday: 'short', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit', ...opt });
    const dayOnly = (iso) => new Date(iso).toLocaleDateString('en-IN', { timeZone: tz, weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' });
    const appUrl = async () => (env.VINNER_PUBLIC_URL || (await gcal.account?.())?.appUrl || 'http://localhost:5173').replace(/\/+$/, '');
    const live = (recs) => recs.filter((r) => !r.deleted && r.data).map((r) => r.data);
    const load = async () => {
        const [clients, sessions, invoices, templates, tr, theme, reports] = await Promise.all([
            store.listKind('clients'),
            store.listKind('sessions'),
            store.listKind('invoices'),
            store.listKind('templates'),
            store.get('settings', 'trainer'),
            store.get('settings', 'theme'),
            store.get('settings', 'reports'),
        ]);
        return { clients: live(clients), sessions: live(sessions), invoices: live(invoices), templates: live(templates), trainer: tr?.data ?? { name: 'Your coach' }, accent: theme?.data?.accent || '#EA580C', note: reports?.data?.paymentNote ?? '' };
    };
    let chain = Promise.resolve();
    const queue = (fn) => {
        const p = chain.then(fn, fn);
        chain = p.catch(() => undefined);
        return p;
    };

    /** Send once per key, if allowed. Returns 'sent' | 'skipped:<why>' | 'error'. */
    const deliver = async ({ key, kind, pref, client, subject, html, attachments, force = false }) => {
        const s = await settings();
        if (!s.on && !force) return 'skipped:off';
        if (!client || !emailVerified(client)) return 'skipped:unverified';
        if (pref && client.emailPrefs?.[pref] === false && !force) return 'skipped:client-off';
        if (!(await gcal.canMail().catch(() => false))) return 'skipped:no-gmail';
        const sent = await meta('emails_sent', {});
        if (!force && sent[key]) return 'skipped:already';
        const to = String(client.email).trim();
        const entry = { at: new Date(now()).toISOString(), kind, to, clientId: client.id, name: client.name, subject };
        try {
            await gcal.sendMail(`${client.name.replace(/[<>"]/g, '')} <${to}>`, subject, html, attachments);
        } catch (e) {
            await pushLog({ ...entry, error: String(e?.message ?? e).slice(0, 200) });
            await store.audit('system', 'email_failed', { kind, client: client.id, error: String(e?.message ?? e).slice(0, 120) });
            log.warn?.('[vinner] email failed:', e?.message ?? e);
            return 'error';
        }
        sent[key] = now();
        const cut = now() - 120 * 864e5;
        for (const [k, t] of Object.entries(sent)) if (t < cut) delete sent[k];
        await store.setMeta('emails_sent', JSON.stringify(sent));
        await pushLog(entry);
        await store.audit('system', 'email_sent', { kind, to_domain: to.split('@')[1] ?? '', client: client.id });
        return 'sent';
    };
    const pushLog = async (e) => {
        const l = await meta('emails_log', []);
        await store.setMeta('emails_log', JSON.stringify([e, ...l].slice(0, 100)));
    };

    // ---------- the messages
    const invoiceMail = async (d, inv, kind, force = false) => {
        const c = d.clients.find((x) => x.id === inv.clientId);
        if (!c) return 'skipped:no-client';
        const coach = d.trainer.name;
        const number = invoiceNumberOf(d.invoices, inv);
        const paid = kind === 'receipt';
        const url = await appUrl();
        let pdf = null;
        try {
            pdf = Buffer.from(invoicePdf({ accent: d.accent, trainer: d.trainer, client: c, invoice: inv, number, status: paid ? 'paid' : kind === 'overdue' ? 'overdue' : 'pending', paymentNote: d.note }));
        } catch (e) {
            log.warn?.('[vinner] invoice PDF failed:', e?.message ?? e);
        }
        const rows = [
            ['Invoice', esc(number)],
            ['For', esc(inv.description || `Coaching, ${monthName(inv.period)}`)],
            ['Amount', inr(inv.amount)],
            [paid ? 'Paid on' : 'Due by', esc(dayOnly(paid ? inv.paidOn || new Date(now()).toISOString() : `${inv.due}T12:00:00Z`))],
        ];
        const T = {
            invoice: { s: `Invoice ${number} · ${inr(inv.amount)} due ${dayOnly(`${inv.due}T12:00:00Z`)}`, t: `Your invoice for ${monthName(inv.period)}`, i: `Hi ${esc(first(c.name))}, here's your Vinner invoice. The PDF is attached.` },
            due: { s: `Reminder: ${inr(inv.amount)} due tomorrow (${number})`, t: 'A friendly reminder', i: `Hi ${esc(first(c.name))}, your Vinner invoice is due tomorrow.` },
            overdue: { s: `Overdue: ${inr(inv.amount)} for ${monthName(inv.period)} (${number})`, t: 'Your payment is overdue', i: `Hi ${esc(first(c.name))}, we haven't received payment for this invoice yet. If you've already paid, please share the screenshot with ${esc(first(coach))}, and ignore this email.` },
            receipt: { s: `Payment received, thank you! (${number})`, t: 'Thank you for your payment 💪', i: `Hi ${esc(first(c.name))}, ${esc(first(coach))} has received your payment. Your receipt is attached.` },
        }[kind];
        return deliver({
            key: kind === 'overdue' ? `inv-over:${inv.id}:${inv.due}:${Math.floor((now() - Date.parse(`${inv.due}T23:59:59Z`)) / (7 * 864e5))}` : `inv-${kind}:${inv.id}:${inv.due}:${inv.amount}`,
            kind: kind === 'receipt' ? 'Receipt' : kind === 'invoice' ? 'Invoice' : 'Payment reminder',
            pref: 'invoices',
            client: c,
            subject: T.s,
            html: layout({
                coach,
                accent: d.accent,
                title: T.t,
                intro: T.i,
                rows,
                body: !paid && d.note ? `<p style="font-size:14px;line-height:1.5;margin:0 0 6px;padding:12px 14px;background:#F6F7F8;border-radius:10px">${esc(d.note)}</p>` : '',
                cta: { label: paid ? 'Open Vinner' : 'See it in Vinner', url: `${url}/` },
                foot: `Questions? Reply to this email or message ${esc(first(coach))}${d.trainer.phone ? ` on ${esc(d.trainer.phone)}` : ''}.`,
            }),
            attachments: pdf ? [{ filename: `Vinner-${paid ? 'Receipt' : 'Invoice'}-${number}.pdf`, type: 'application/pdf', data: pdf }] : undefined,
            force,
        });
    };

    const sessionMail = async (d, s, kind, extra = {}, force = false) => {
        const c = d.clients.find((x) => x.id === s.clientId);
        if (!c) return 'skipped:no-client';
        const coach = d.trainer.name;
        const tpl = d.templates.find((t) => t.id === s.templateId);
        const url = `${await appUrl()}/#session/${encodeURIComponent(s.groupId ?? s.id)}`;
        const end = new Date(Date.parse(s.start) + (Number(s.durationMin) || 45) * 60000).toISOString();
        const what = s.groupName || tpl?.name || 'Training session';
        const rows = [
            ['When', esc(`${when(s.start)} – ${when(end, { weekday: undefined, day: undefined, month: undefined })}`)],
            ['Session', esc(`${what} · ${s.durationMin} min${s.groupId ? ' · class' : ' · 1-on-1'}`)],
            ['Where', 'Live video in Vinner'],
        ];
        if (kind === 'moved' && extra.from) rows.unshift(['Was', `<s style="color:#8A949E">${esc(when(extra.from))}</s>`]);
        const plan = (tpl?.exercises ?? []).slice(0, 6);
        const planHtml =
            kind === 'reminder' && plan.length
                ? `<p style="font-size:13px;color:#6B7680;margin:0 0 4px;text-transform:uppercase;letter-spacing:.06em"><b>The plan</b></p><ul style="margin:0 0 8px;padding-left:18px;font-size:14px;line-height:1.6">${plan.map((e) => `<li>${esc(e.name)} — ${esc(e.sets)} × ${esc(e.reps)}</li>`).join('')}</ul>`
                : '';
        const T = {
            reminder: { s: `Reminder: ${what} with ${first(coach)}, ${when(s.start)}`, t: `See you ${extra.soon ? 'soon' : when(s.start, { weekday: 'long', day: undefined, month: undefined, hour: undefined, minute: undefined })}!`, i: `Hi ${esc(first(c.name))}, a reminder of your session with ${esc(first(coach))}. Have water, a towel and some space ready. The Join button turns on when he starts.`, cta: 'Open my session' },
            booked: { s: `New session booked: ${when(s.start)}`, t: 'Your session is booked', i: `Hi ${esc(first(c.name))}, ${esc(first(coach))} booked a session for you.`, cta: 'See it in Vinner' },
            moved: { s: `Session moved to ${when(s.start)}`, t: 'Your session has moved', i: `Hi ${esc(first(c.name))}, ${esc(first(coach))} moved your session.${s.moveReason ? ` “${esc(s.moveReason)}”` : ''}`, cta: 'See the new time' },
            cancelled: { s: `Session cancelled: ${when(s.start)}`, t: 'Your session is cancelled', i: `Hi ${esc(first(c.name))}, ${esc(first(coach))} cancelled this session.${s.cancelReason ? ` “${esc(s.cancelReason)}”` : ''} You can ask for another time in Vinner.`, cta: 'Ask for another time' },
        }[kind];
        return deliver({
            key: `ses-${kind}:${s.id}:${s.start}${kind === 'reminder' ? `:${extra.hours}` : ''}`,
            kind: { reminder: 'Session reminder', booked: 'Session booked', moved: 'Session moved', cancelled: 'Session cancelled' }[kind],
            pref: 'reminders',
            client: c,
            subject: T.s,
            html: layout({ coach, accent: d.accent, title: T.t, intro: T.i, rows: kind === 'cancelled' ? rows.slice(0, 2) : rows, body: planHtml, cta: { label: T.cta, url }, foot: kind === 'cancelled' ? '' : `Can't make it? Ask ${esc(first(coach))} to move it in Vinner.` }),
            force,
        });
    };

    /** Would Google already email them about this session (calendar invite)? */
    const getsInvite = async (c) => {
        if (!gcal.configured || !emailVerified(c) || c.emailPrefs?.calendar === false) return false;
        const st = await gcal.status().catch(() => null);
        return !!(st?.connected && st.options?.on && st.options?.inviteClients);
    };

    return {
        settings,
        async setSettings(o) {
            const c = cleanEmails({ ...(await settings()), ...(o ?? {}) });
            await store.setMeta('email_settings', JSON.stringify(c));
            return c;
        },
        log: () => meta('emails_log', []),
        canSend: () => gcal.canMail().catch(() => false),
        serverless,
        /** After a save by Navin: new invoices, invoices paid, sessions booked / moved / cancelled. */
        onSaved(changes) {
            if (!changes.length) return Promise.resolve([]);
            return queue(async () => {
                const s = await settings();
                if (!s.on) return [];
                const d = await load();
                const out = [];
                for (const ch of changes) {
                    if (ch.kind === 'invoices') {
                        const inv = ch.next;
                        if (!inv) continue;
                        if (!ch.prev && inv.status !== 'paid' && s.invoices) out.push(await invoiceMail(d, inv, 'invoice'));
                        else if (ch.prev && ch.prev.status !== 'paid' && inv.status === 'paid' && s.receipts) out.push(await invoiceMail(d, inv, 'receipt'));
                    } else if (ch.kind === 'sessions' && s.changes) {
                        const x = ch.next;
                        const p = ch.prev;
                        if (!x || String(x.clientId).startsWith('g-')) continue;
                        const c = d.clients.find((y) => y.id === x.clientId);
                        if (!c || (await getsInvite(c))) continue;
                        const future = Date.parse(x.start) > now();
                        if (!p && x.status === 'scheduled' && future) out.push(await sessionMail(d, x, 'booked'));
                        else if (p && p.status === 'scheduled' && x.status === 'scheduled' && p.start !== x.start && future) out.push(await sessionMail(d, x, 'moved', { from: p.start }));
                        else if (p && p.status === 'scheduled' && x.status === 'cancelled' && x.cancelledBy !== 'client' && Date.parse(x.start) > now()) out.push(await sessionMail(d, x, 'cancelled'));
                    }
                }
                return out;
            });
        },
        /** Every minute: session reminders; daily from 10:00: due tomorrow and overdue. */
        tick() {
            return queue(async () => {
                const s = await settings();
                if (!s.on || !(await gcal.canMail().catch(() => false))) return 0;
                const d = await load();
                let n = 0;
                const t = now();
                if (s.sessionReminders) {
                    const lead = s.reminderHours * 3600e3;
                    for (const x of d.sessions) {
                        if (x.status !== 'scheduled' || String(x.clientId).startsWith('g-')) continue;
                        const st = Date.parse(x.start);
                        // In the reminder window, but not if booked less than an hour before it would go
                        if (st - t > lead || st - t < 20 * 60000) continue;
                        // Just booked (the "booked" email went out in the last 2 hours): no reminder on top
                        const sent = await meta('emails_sent', {});
                        if (t - (sent[`ses-booked:${x.id}:${x.start}`] ?? 0) < 2 * 3600e3) continue;
                        if ((await sessionMail(d, x, 'reminder', { hours: s.reminderHours, soon: s.reminderHours <= 6 })) === 'sent') n += 1;
                    }
                }
                const hourIst = Number(new Date(t).toLocaleString('en-GB', { timeZone: tz, hour: '2-digit', hourCycle: 'h23' }));
                if (s.paymentReminders && hourIst >= 10) {
                    const today = new Date(t).toLocaleDateString('en-CA', { timeZone: tz });
                    const tomorrow = new Date(t + 864e5).toLocaleDateString('en-CA', { timeZone: tz });
                    for (const inv of d.invoices) {
                        if (inv.status === 'paid') continue;
                        if (inv.due === tomorrow && (await invoiceMail(d, inv, 'due')) === 'sent') n += 1;
                        const late = Math.floor((Date.parse(`${today}T00:00:00Z`) - Date.parse(`${inv.due}T00:00:00Z`)) / 864e5);
                        if ([1, 7, 14].includes(late) && (await invoiceMail(d, inv, 'overdue')) === 'sent') n += 1;
                    }
                }
                return n;
            });
        },
        /** Send a sample of each kind to Navin's own Gmail. */
        async test() {
            const acc = gcal.smtp?.configured ? { email: gcal.smtp.from } : await gcal.account?.();
            if (!acc?.email) throw new Error('Set up email (SMTP) or connect Google first.');
            const d = await load();
            const me = { id: 'me', name: d.trainer.name, email: acc.email, emailVerified: { email: acc.email.toLowerCase() }, emailPrefs: {} };
            const start = new Date(now() + 864e5).toISOString();
            const fake = { ...d, clients: [me] };
            const r1 = await sessionMail(fake, { id: `test-${now()}`, clientId: 'me', templateId: d.templates[0]?.id, start, durationMin: 45, status: 'scheduled' }, 'reminder', { hours: 24 }, true);
            const inv = { id: `test-${now()}`, clientId: 'me', period: start.slice(0, 7), description: 'Coaching (sample)', amount: 6000, issued: start.slice(0, 10), due: start.slice(0, 10), status: 'pending' };
            const r2 = await invoiceMail({ ...fake, invoices: [inv] }, inv, 'invoice', true);
            return [r1, r2];
        },
        /** Navin: email this invoice now (again). Ignores "already sent" and the switches, still needs a verified email. */
        async sendInvoiceNow(id) {
            const d = await load();
            const inv = d.invoices.find((x) => x.id === id);
            if (!inv) return 'skipped:no-invoice';
            return queue(() => invoiceMail(d, inv, inv.status === 'paid' ? 'receipt' : 'invoice', true));
        },
        start() {
            if (serverless) return;
            const timer = setInterval(() => void this.tick().catch((e) => log.warn?.('[vinner] email check:', e?.message ?? e)), 60000);
            timer.unref?.();
        },
    };
}
