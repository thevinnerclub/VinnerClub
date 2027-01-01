// Session reminders for the coach, sent as phone and laptop alerts (Web Push) so they arrive even when Vinner
// is closed. Checks every 30 s. Reads the sessions from the server's memory (server/quiet.js keeps them), so it
// doesn't keep the database awake. Each reminder is sent once (remembered in hx_meta "reminders_sent").
// When Vinner is open on screen, the app shows its own reminder instead (the service worker hands it over).
// Not on Vercel (no always-on process there): the app's own in-page reminders still work.

export const DEFAULT_NOTIFY = { sessionReminders: true, leadMinutes: [10], sound: true, push: true, requests: true, cancellations: true, payments: true };
const WINDOW_MS = 5 * 60000; // a reminder can still go out up to 5 min late (e.g. right after a restart)

export const notifyOf = (n) => {
    const x = { ...DEFAULT_NOTIFY, ...(n && typeof n === 'object' ? n : {}) };
    const lead = [...new Set((Array.isArray(x.leadMinutes) ? x.leadMinutes : []).map(Number).filter((m) => Number.isFinite(m) && m >= 1 && m <= 240))].sort((a, b) => b - a);
    return { ...x, leadMinutes: lead.length ? lead : [10] };
};

/** A start time as ms. Times without a zone are read as India time. */
export const startMs = (s) => {
    const v = String(s ?? '');
    return Date.parse(/[zZ]|[+-]\d\d:?\d\d$/.test(v) ? v : `${v}+05:30`);
};

/**
 * Reminders due now: one per session, or one per group class. Pure, so it can be tested.
 * @returns {Array<{ key: string, at: number, start: number, lead: number, sessions: any[] }>}
 */
export const dueReminders = (sessions, notify, now, done) => {
    const n = notifyOf(notify);
    if (!n.sessionReminders) return [];
    const units = new Map();
    for (const s of sessions) {
        if (!s || s.status !== 'scheduled') continue;
        const start = startMs(s.start);
        if (!Number.isFinite(start) || start <= now || start - now > 241 * 60000) continue;
        const k = s.groupId ? `g:${s.groupId}` : `s:${s.id}`;
        const u = units.get(k) ?? { k, start, sessions: [] };
        u.sessions.push(s);
        u.start = Math.min(u.start, start);
        units.set(k, u);
    }
    const out = [];
    for (const u of units.values()) {
        // Only the closest lead time that is due (so a late check doesn't send 30 and 10 together)
        const due = n.leadMinutes.filter((m) => now >= u.start - m * 60000 && now < u.start - m * 60000 + WINDOW_MS).sort((a, b) => a - b)[0];
        if (due === undefined) continue;
        const key = `${u.k}@${u.start}:${due}`;
        if (done.has(key)) continue;
        out.push({ key, at: u.start - due * 60000, start: u.start, lead: due, sessions: u.sessions });
    }
    return out;
};

export const reminderText = (r, names, tpls, tz = 'Asia/Kolkata', now = Date.now()) => {
    const s = r.sessions[0];
    const time = new Date(r.start).toLocaleTimeString('en-IN', { timeZone: tz, hour: 'numeric', minute: '2-digit' });
    const mins = Math.max(1, Math.round((r.start - now) / 60000));
    const what = tpls.get(s.templateId) || '';
    const who = r.sessions.length > 1 ? `${s.groupName || 'Group class'} · ${r.sessions.length} clients` : names.get(s.clientId) || 'Client';
    return { title: `Session in ${mins} min · ${time}`, body: [who, what].filter(Boolean).join(' · ') };
};

export function createReminders({ store, push, env = {}, log = console }) {
    const serverless = !!(env.VERCEL || env.AWS_LAMBDA_FUNCTION_NAME || env.NETLIFY);
    const tz = env.VINNER_TZ || 'Asia/Kolkata';
    let done = null; // Map key -> sent at
    let busy = false;
    const load = async () => {
        if (done) return done;
        try {
            done = new Map(Object.entries(JSON.parse((await store.getMeta('reminders_sent')) || '{}')));
        } catch {
            done = new Map();
        }
        return done;
    };
    const tick = async (now = Date.now()) => {
        if (busy) return 0;
        busy = true;
        try {
            const sent = await load();
            const all = await store.all(); // from memory between writes
            const sessions = [];
            const names = new Map();
            const tpls = new Map();
            let notify = null;
            for (const r of all) {
                if (r.deleted) continue;
                if (r.kind === 'sessions') sessions.push(r.data);
                else if (r.kind === 'clients') names.set(r.id, r.data?.name);
                else if (r.kind === 'templates') tpls.set(r.id, r.data?.name);
                else if (r.kind === 'settings' && r.id === 'notify') notify = r.data;
            }
            const n = notifyOf(notify);
            let count = 0;
            // Payments: one summary alert a day, at 9:00 India time or the first check after
            const ist = new Date(now + 5.5 * 3600e3);
            const today = ist.toISOString().slice(0, 10);
            const payKey = `pay:${today}`;
            if (n.payments && n.push && ist.getUTCHours() >= 9 && !sent.has(payKey)) {
                sent.set(payKey, now);
                const invoices = all.filter((r) => r.kind === 'invoices' && !r.deleted && r.data?.status !== 'paid').map((r) => r.data);
                const dueToday = invoices.filter((i) => i.due === today);
                const late = invoices.filter((i) => i.due < today || i.status === 'overdue');
                if (dueToday.length || late.length) {
                    const sum = (l) => l.reduce((a, i) => a + (Number(i.amount) || 0), 0);
                    const inr = (x) => `₹${Math.round(x).toLocaleString('en-IN')}`;
                    const parts = [dueToday.length ? `${dueToday.length} due today (${inr(sum(dueToday))})` : '', late.length ? `${late.length} overdue (${inr(sum(late))})` : ''].filter(Boolean);
                    const res = await push.send('admin', { type: 'payment', title: 'Payments to collect', body: parts.join(' · '), tag: `vinner-pay-${today}`, url: '/', ttl: 8 * 3600 });
                    count += res.sent || 0;
                }
                await store.setMeta('reminders_sent', JSON.stringify(Object.fromEntries(sent)));
            }
            const due = dueReminders(sessions, n, now, sent);
            if (!due.length) return count;
            for (const r of due) {
                sent.set(r.key, now);
                if (!n.push) continue;
                const t = reminderText(r, names, tpls, tz, now);
                const res = await push.send('admin', { type: 'reminder', ...t, tag: `vinner-rem-${r.key}`, url: '/', key: r.key, start: r.start, ttl: Math.max(60, Math.round((r.start - now) / 1000)) });
                count += res.sent || 0;
            }
            for (const [k, at] of sent) if (now - at > 2 * 864e5) sent.delete(k);
            await store.setMeta('reminders_sent', JSON.stringify(Object.fromEntries(sent)));
            return count;
        } catch (e) {
            log.warn?.('[vinner] session reminders:', e?.message ?? e);
            return 0;
        } finally {
            busy = false;
        }
    };
    if (!serverless) {
        const t = setInterval(() => void tick(), 30000);
        t.unref?.();
    }
    /** A client asked to move or cancelled a session: tell the coach's devices now. */
    const clientChange = async (events, clientName) => {
        if (!events.length) return 0;
        let n;
        try {
            n = notifyOf((await store.getCached?.('settings', 'notify'))?.data ?? JSON.parse('null'));
        } catch {
            n = notifyOf(null);
        }
        if (!n.push) return 0;
        let count = 0;
        for (const e of events) {
            if ((e.type === 'request' && !n.requests) || (e.type === 'cancel' && !n.cancellations) || (e.type === 'ask' && !n.requests)) continue;
            if (e.type === 'ask') {
                const t0 = e.ask.times?.[0];
                const when = t0 ? new Date(t0).toLocaleString('en-IN', { timeZone: tz, weekday: 'short', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' }) : '';
                const res = await push.send('admin', { type: 'request', title: `${clientName} wants a session`, body: [when ? `Best: ${when}` : '', e.ask.reason ? `“${String(e.ask.reason).slice(0, 120)}”` : ''].filter(Boolean).join(' · '), tag: `vinner-ask-${e.ask.id}`, url: '/', ttl: 86400 });
                count += res.sent || 0;
                continue;
            }
            const when = new Date(startMs(e.session.start)).toLocaleString('en-IN', { timeZone: tz, weekday: 'short', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });
            const title = e.type === 'request' ? `${clientName} asked to move a session` : `${clientName} cancelled a session`;
            const reason = e.type === 'request' ? e.session.request?.reason : e.session.cancelReason;
            const res = await push.send('admin', { type: e.type, title, body: [when, reason ? `“${String(reason).slice(0, 120)}”` : ''].filter(Boolean).join(' · '), tag: `vinner-${e.type}-${e.session.id}`, url: '/', ttl: 86400 });
            count += res.sent || 0;
        }
        return count;
    };
    return { tick, serverless, clientChange };
}
