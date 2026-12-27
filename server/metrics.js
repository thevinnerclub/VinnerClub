// Settings > Metrics (technical admin only): usage numbers built from the activity log (hx_audit) and the
// records table. The store does the grouping (store.metricsQuery); this file turns it into the page's numbers.
// Days are India time, like the rest of Vinner.

import { accessStatus } from './access.js';

const IST = 5.5 * 3600e3;
const DAY = 864e5;
const dayOf = (t) => new Date(t + IST).toISOString().slice(0, 10);
const NOT_PEOPLE = new Set(['', 'system', 'cli', 'public']);

export const clampDays = (d) => Math.min(90, Math.max(1, Math.round(Number(d)) || 30));

/** { range, logins, active, clients, calls, emails, errors, security, passwords, signaling, db, topActions } */
export async function buildMetrics({ store, now = Date.now, days = 30, perf, signal } = {}) {
    days = clampDays(days);
    const t = now();
    const span = Math.max(days, 30); // active users always look back 30 days
    const list = Array.from({ length: span }, (_, i) => dayOf(t - (span - 1 - i) * DAY));
    const shown = list.slice(span - days);
    const fromDay = list[0];
    const fromIso = new Date(Date.parse(`${fromDay}T00:00:00Z`) - IST).toISOString();
    const q = await store.metricsQuery(fromIso);
    const events = q.events.filter((x) => x.day >= fromDay);
    const changes = q.changes.filter((x) => x.day >= fromDay);
    const inShown = new Set(shown);
    const mine = events.filter((x) => inShown.has(x.day));

    const sum = (rows, f = (x) => x.n) => rows.reduce((a, x) => a + f(x), 0);
    const of = (action) => mine.filter((x) => x.action === action);
    const total = (action) => sum(of(action));
    const series = (rows, f = (x) => x.n) => {
        const m = new Map();
        for (const x of rows) m.set(x.day, (m.get(x.day) ?? 0) + f(x));
        return shown.map((day) => ({ day, n: m.get(day) ?? 0 }));
    };

    // Who is active: a sign-in or a saved change, by distinct person
    const people = (since) => {
        const s = new Set();
        for (const x of events) if (x.action === 'login' && x.day >= since && !NOT_PEOPLE.has(x.actor)) s.add(x.actor);
        for (const x of changes) if (x.day >= since && !NOT_PEOPLE.has(x.by)) s.add(x.by);
        return s.size;
    };
    const today = list[span - 1];
    const activeByDay = shown.map((day) => {
        const s = new Set();
        for (const x of events) if (x.day === day && x.action === 'login' && !NOT_PEOPLE.has(x.actor)) s.add(x.actor);
        for (const x of changes) if (x.day === day && !NOT_PEOPLE.has(x.by)) s.add(x.by);
        return { day, n: s.size };
    });

    const logins = of('login');
    const role = (a) => (a === 'admin' ? 'admin' : a === 'tech' ? 'tech' : 'client');
    const byRole = { admin: 0, tech: 0, client: 0 };
    for (const x of logins) byRole[role(x.actor)] += x.n;

    const ended = of('call_ended');
    const callSec = sum(ended, (x) => x.sec);
    const callCount = sum(ended);
    const callDays = new Map();
    for (const x of ended) callDays.set(x.day, (callDays.get(x.day) ?? 0) + x.sec);
    const callN = new Map(series(ended).map((s) => [s.day, s.n]));

    const emailKinds = {};
    for (const x of [...of('email_sent'), ...of('email_failed')]) {
        const k = x.kind || 'other';
        const e = (emailKinds[k] ??= { sent: 0, failed: 0 });
        e[x.action === 'email_sent' ? 'sent' : 'failed'] += x.n;
    }
    const sentByDay = new Map(series(of('email_sent')).map((s) => [s.day, s.n]));
    const failedByDay = new Map(series(of('email_failed')).map((s) => [s.day, s.n]));

    const tally = new Map();
    for (const x of mine) tally.set(x.action, (tally.get(x.action) ?? 0) + x.n);

    let js = null;
    try {
        if (perf) js = (await perf.summary(dayOf(t).slice(0, 7))).totals.jsErrors;
    } catch {
        js = null;
    }
    let signaling = null;
    try {
        if (signal?.stats) signaling = await signal.stats();
    } catch {
        signaling = null;
    }
    const info = await store.info();
    let clientsTotal = 0;
    const byAccessStatus = { verified: 0, pending: 0, approved: 0, rejected: 0 };
    try {
        const live = (await store.listKind('clients')).filter((r) => !r.deleted && r.data);
        clientsTotal = live.length;
        for (const r of live) byAccessStatus[accessStatus(r.data)] += 1;
    } catch {
        clientsTotal = q.kinds?.clients ?? 0;
    }
    const apiErrorDays = series(of('api_error'));

    return {
        range: { from: shown[0], to: today, days },
        logins: { ok: sum(logins), failed: total('login_failed'), byRole, byDay: series(logins) },
        active: { dau: people(today), wau: people(list[span - 7]), mau: people(list[span - 30]), byDay: activeByDay },
        clients: { total: clientsTotal, added: total('client_added'), removed: total('client_removed'), byAccessStatus },
        verification: { otpSent: total('otp_sent'), otpFailed: total('otp_failed'), approved: total('client_approved'), rejected: total('client_rejected') },
        calls: {
            started: total('call_started'),
            count: callCount,
            totalSec: Math.round(callSec),
            avgSec: callCount ? Math.round(callSec / callCount) : 0,
            relayShare: callCount ? Math.round((1000 * sum(ended, (x) => x.relay)) / callCount) / 1000 : 0,
            byDay: shown.map((day) => ({ day, n: callN.get(day) ?? 0, sec: Math.round(callDays.get(day) ?? 0) })),
        },
        emails: {
            sent: total('email_sent'),
            failed: total('email_failed'),
            byKind: emailKinds,
            byDay: shown.map((day) => ({ day, sent: sentByDay.get(day) ?? 0, failed: failedByDay.get(day) ?? 0 })),
        },
        errors: { api: total('api_error'), js, byDay: apiErrorDays },
        security: { alerts: total('security_alert'), failedLogins: total('login_failed') },
        passwords: { changed: total('password_changed'), resets: total('password_reset') + total('password_reset_manual') },
        signaling,
        db: {
            engine: info.engine,
            kind: store.kind,
            sizeBytes: info.sizeBytes,
            latencyMs: info.latencyMs,
            auditRows: info.auditRows,
            records: q.kinds ?? {},
        },
        topActions: [...tally.entries()].sort((a, b) => b[1] - a[1]).slice(0, 10).map(([action, n]) => ({ action, n })),
    };
}
