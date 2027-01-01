// Builds the PDF documents from app data: invoices, training schedules and workout timing reports.
import { sessionPlan } from '../data';
import { waOf, invoiceName, type AppState, type Invoice, type Session, sessionClient } from '../data';
import type { ThemeColors } from '../fun/appTheme';
import { computeTiming, dur, fmtDate, inr } from '../pdf/util';
import type { Timing } from '../pdf/docs';

/** The PDF generator, downloaded the first time a PDF is made. */
const pdf = () => import('../pdf/docs');
import { exKey, FEELINGS, logStats, prsIn, unitOf } from '../workouts';
import type { PdfSessionExercise } from '../pdf/docs';

export interface DocSpec {
    key: string;
    title: string;
    filename: string;
    /** Makes the PDF (loads the generator the first time). */
    build: () => Promise<ArrayBuffer>;
    subject: string;
    /** Message for email (longer) and WhatsApp (short). */
    body: string;
    short: string;
    to?: { name: string; email?: string; phone?: string };
    /** What the PDF is and whose it is, so the server can email it to the client's saved address. */
    kind: 'invoice' | 'schedule' | 'session' | 'timing';
    clientId?: string;
}

const slug = (s: string) => s.replace(/[^A-Za-z0-9]+/g, '-').replace(/^-|-$/g, '');
const today = () => new Date().toISOString().slice(0, 10);
/** "Priya", or "Priya and Arjun" for a joint invoice name. */
const first = (n: string) => n.split(' & ').map((x) => x.split(' ')[0]).join(' and ');
const monthName = (p: string) => {
    const [y, m] = p.split('-').map(Number);
    return new Date(y, m - 1, 1).toLocaleDateString('en-IN', { month: 'long', year: 'numeric' });
};
const brand = (c: ThemeColors) => ({ accent: c.accent, energy: c.energy });

export const invoiceStatus = (i: Invoice): 'paid' | 'pending' | 'overdue' =>
    i.status === 'paid' ? 'paid' : i.status === 'overdue' || Date.now() > new Date(`${i.due}T23:59:59`).getTime() ? 'overdue' : 'pending';

export const invoiceNumber = (state: AppState, inv: Invoice) => {
    const same = state.invoices.filter((x) => x.period === inv.period).sort((a, b) => a.clientId.localeCompare(b.clientId) || a.id.localeCompare(b.id));
    return `vinner-${inv.period.replace('-', '')}-${String(Math.max(0, same.findIndex((x) => x.id === inv.id)) + 1).padStart(2, '0')}`;
};

export const invoiceDoc = (state: AppState, colors: ThemeColors, inv: Invoice): DocSpec => {
    const c = state.clients.find((x) => x.id === inv.clientId);
    const t = state.trainer;
    const number = invoiceNumber(state, inv);
    const status = invoiceStatus(inv);
    const joint = !!inv.lines?.length;
    const name = joint ? invoiceName(state, inv) : c?.name ?? 'Client';
    const note = state.reports?.paymentNote?.trim();
    const body =
        status === 'paid'
            ? `Hi ${first(name)},\n\nThank you for your payment. Your receipt for invoice ${number} (${monthName(inv.period)}, ${inr(inv.amount)}) is attached.\n\nKeep training hard!\n${t.name}\nVinner`
            : `Hi ${first(name)},\n\nPlease find attached your Vinner invoice ${number} for ${monthName(inv.period)}: ${inr(inv.amount)}, due by ${fmtDate(inv.due)}.\n\n${note || 'You can pay by UPI or bank transfer. Please share the payment screenshot once done.'}\n\nThank you,\n${t.name}\nVinner`;
    const short =
        status === 'paid'
            ? `Hi ${first(name)}, thank you for your payment! Here's your receipt for ${monthName(inv.period)} (${inr(inv.amount)}). – ${t.name}, Vinner`
            : `Hi ${first(name)}, here's your Vinner invoice ${number} for ${monthName(inv.period)}: ${inr(inv.amount)}, due ${fmtDate(inv.due)}.${note ? ` ${note}` : ''} Thank you! – ${t.name}`;
    return {
        kind: 'invoice',
        clientId: c?.id,
        key: `inv:${inv.id}:${inv.status}:${inv.amount}:${inv.due}:${note ?? ''}:${colors.accent}`,
        title: status === 'paid' ? `Receipt ${number}` : `Invoice ${number}`,
        filename: `Vinner-${status === 'paid' ? 'Receipt' : 'Invoice'}-${number}-${slug(name)}.pdf`,
        build: async () => (await pdf()).invoicePdf({ ...brand(colors), trainer: t, client: c ? { ...c, name } : { name }, invoice: inv, number, status, paymentNote: note }),
        subject: `${status === 'paid' ? 'Payment receipt' : 'Invoice'} ${number} – Vinner coaching, ${monthName(inv.period)}`,
        body,
        short,
        to: c ? { name: c.name, email: c.email, phone: waOf(c) } : undefined,
    };
};

export type ScheduleKind = 'upcoming' | 'completed';
export const scheduleSessions = (state: AppState, clientId: string, kind: ScheduleKind, from: number, to: number) =>
    state.sessions.filter((s) => {
        if (s.clientId !== clientId) return false;
        const t = new Date(s.start).getTime();
        return kind === 'upcoming'
            ? (s.status === 'scheduled' || s.status === 'live') && t + s.durationMin * 60000 >= Date.now() && t <= to
            : (s.status === 'completed' || s.status === 'missed' || s.status === 'cancelled') && t >= from && t <= to;
    });

export const scheduleDoc = (state: AppState, colors: ThemeColors, clientId: string, kind: ScheduleKind, from: number, to: number): DocSpec => {
    const c = state.clients.find((x) => x.id === clientId);
    const t = state.trainer;
    const name = c?.name ?? 'Client';
    const list = scheduleSessions(state, clientId, kind, from, to);
    const tpl = (id: string) => state.templates.find((x) => x.id === id);
    const sessions = list.map((s) => {
        const log = state.logs.find((l) => l.sessionId === s.id);
        const st = log ? logStats(log) : null;
        return {
            start: s.start,
            durationMin: s.durationMin,
            status: s.status,
            workout: tpl(s.templateId)?.name ?? 'Workout',
            focus: tpl(s.templateId)?.focus,
            minutesAttended: s.minutesAttended,
            calories: s.calories,
            setsLogged: st?.sets,
            volume: st?.volume,
            movedFrom: s.movedFrom,
            cancelReason: s.cancelReason,
            request: s.request?.status === 'pending' ? s.request : undefined,
        };
    });
    const plans =
        kind === 'upcoming'
            ? [...new Set(list.map((s) => s.templateId))]
                  .map((id) => tpl(id))
                  .filter((x): x is NonNullable<typeof x> => !!x)
                  .map((p) => ({ name: p.name, focus: p.focus, durationMin: p.durationMin, exercises: p.exercises }))
            : [];
    const up = kind === 'upcoming';
    const range = `${fmtDate(from)} – ${fmtDate(to)}`;
    const next = up ? [...list].sort((a, b) => a.start.localeCompare(b.start))[0] : undefined;
    const when = (iso: string) => new Date(iso).toLocaleString('en-IN', { weekday: 'short', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });
    const done = list.filter((s) => s.status === 'completed');
    return {
        kind: 'schedule',
        clientId: c?.id,
        key: `sch:${clientId}:${kind}:${from}:${to}:${list.map((s) => `${s.id}${s.status}${s.start}`).join(',')}:${colors.accent}`,
        title: up ? 'Training schedule' : 'Training summary',
        filename: `Vinner-${up ? 'Schedule' : 'Training-summary'}-${slug(name)}-${today()}.pdf`,
        build: async () => (await pdf()).schedulePdf({ ...brand(colors), trainer: t, client: c ?? { name }, kind, from, to, sessions, plans }),
        subject: up ? `Your Vinner training schedule, ${range}` : `Your Vinner training summary, ${range}`,
        body: up
            ? `Hi ${first(name)},\n\nYour training schedule for ${range} is attached: ${list.length} ${list.length === 1 ? 'session' : 'sessions'}${next ? `, starting ${when(next.start)}` : ''}. It also lists the exercises for each workout.\n\nIf you need to move a session, use Reschedule in the Vinner app.\n\nSee you on the mat,\n${t.name}`
            : `Hi ${first(name)},\n\nHere's your training summary for ${range}: ${done.length} ${done.length === 1 ? 'session' : 'sessions'} attended, ${done.reduce((a, s) => a + (s.minutesAttended ?? 0), 0)} minutes of training. Details are in the attached PDF.\n\nGreat work. Let's keep it going!\n${t.name}`,
        short: up
            ? `Hi ${first(name)}, here's your Vinner schedule for ${range}: ${list.length} ${list.length === 1 ? 'session' : 'sessions'}${next ? `, first one ${when(next.start)}` : ''}. – ${t.name}`
            : `Hi ${first(name)}, here's your training summary for ${range}: ${done.length} sessions attended. Great work! – ${t.name}`,
        to: c ? { name: c.name, email: c.email, phone: waOf(c) } : undefined,
    };
};

/** The timing of a live session, or null when nothing was recorded. */
export const timingOf = (state: AppState, s: Session): Timing | null => {
    const ev = s.timeline ?? [];
    if (!ev.some((e) => e.k === 'set')) return null;
    const plan = sessionPlan(state, s)?.exercises ?? [];
    const started = new Date(s.startedAt ?? s.start).getTime();
    const ended = s.endedAt ? new Date(s.endedAt).getTime() : s.status === 'live' ? Date.now() : started + (s.minutesAttended ?? s.durationMin) * 60000;
    const logs = s.liveLog ?? state.logs.find((l) => l.sessionId === s.id)?.entries ?? [];
    return computeTiming({ startedAt: started, endedAt: ended, events: ev, plan, logs });
};

export const timingDoc = (state: AppState, colors: ThemeColors, s: Session): DocSpec | null => {
    const tm = timingOf(state, s);
    if (!tm) return null;
    const c = sessionClient(state, s);
    const t = state.trainer;
    const name = c?.name ?? 'Client';
    const workout = sessionPlan(state, s)?.name ?? 'Workout';
    const date = new Date(s.startedAt ?? s.start).getTime();
    return {
        kind: 'timing',
        clientId: c?.id,
        key: `tim:${s.id}:${(s.timeline ?? []).length}:${s.status}:${colors.accent}`,
        title: 'Workout timing report',
        filename: `Vinner-Workout-${slug(name)}-${new Date(date).toISOString().slice(0, 10)}.pdf`,
        build: async () => (await pdf()).timingPdf({ ...brand(colors), trainer: t, client: c ?? { name }, workout, date, timing: tm, notes: s.notes }),
        subject: `Your workout report – ${workout}, ${fmtDate(date)}`,
        body: `Hi ${first(name)},\n\nGreat session today! Your workout report is attached: ${dur(tm.totalMs)} in total, ${tm.setsDone} sets across ${tm.exercises.length} ${tm.exercises.length === 1 ? 'exercise' : 'exercises'}, with the time for every set and rest.\n\nSee you next time,\n${t.name}`,
        short: `Great session, ${first(name)}! Your workout report: ${dur(tm.totalMs)}, ${tm.setsDone} sets, ${tm.exercises.length} exercises. – ${t.name}`,
        to: c ? { name: c.name, email: c.email, phone: waOf(c) } : undefined,
    };
};

/** Everything about one session for the details window and the session report: plan, sets done, timing, bests. */
export const sessionReport = (state: AppState, s: Session) => {
    const plan = sessionPlan(state, s);
    const log = state.logs.find((l) => l.sessionId === s.id);
    const entries = log?.entries ?? s.liveLog ?? [];
    const tm = s.status === 'completed' ? timingOf(state, s) : null;
    const prs = new Set((log ? prsIn(state.logs, log) : []).map(exKey));
    const rows: PdfSessionExercise[] = (plan?.exercises ?? []).map((e) => {
        const lg = entries.find((x) => exKey(x.name) === exKey(e.name));
        const t = tm?.exercises.find((x) => exKey(x.name) === exKey(e.name));
        return {
            name: e.name,
            plan: `${e.sets} × ${e.reps}${e.load ? ` · ${e.load}` : ''}`,
            rest: e.rest && e.rest !== '-' ? e.rest : '',
            planned: e.sets,
            unit: lg?.unit ?? unitOf(e.reps),
            sets: lg?.sets ?? [],
            timeMs: t?.ms || undefined,
            pr: prs.has(exKey(e.name)),
        };
    });
    // Exercises logged that weren't in the plan (added in the logger)
    for (const lg of entries)
        if (!rows.some((r) => exKey(r.name) === exKey(lg.name)))
            rows.push({ name: lg.name, plan: lg.target, rest: '', planned: lg.sets.length, unit: lg.unit, sets: lg.sets, pr: prs.has(exKey(lg.name)) });
    const done = (r: PdfSessionExercise) => r.sets.filter((x) => x.done);
    const setsDone = rows.reduce((a, r) => a + done(r).length, 0);
    const setsPlanned = rows.reduce((a, r) => a + Math.max(r.planned, r.sets.length), 0);
    const volume = rows.reduce((a, r) => a + (r.unit === 'reps' ? done(r).reduce((v, x) => v + x.kg * x.value, 0) : 0), 0);
    return {
        plan,
        log,
        rows,
        timing: tm,
        setsDone,
        setsPlanned,
        volume: Math.round(volume),
        exDone: rows.filter((r) => done(r).length).length,
        prs: rows.filter((r) => r.pr).map((r) => r.name),
        feeling: log?.feeling ? FEELINGS.find((f) => f.id === log.feeling)?.label : undefined,
    };
};

/** The session report PDF: what was planned, every set done, personal bests and notes. */
export const sessionDoc = (state: AppState, colors: ThemeColors, s: Session): DocSpec => {
    const r = sessionReport(state, s);
    const c = sessionClient(state, s);
    const t = state.trainer;
    const name = c?.name ?? 'Client';
    const workout = r.plan?.name ?? 'Workout';
    const date = new Date(s.startedAt ?? s.start).getTime();
    const ended = s.endedAt ? new Date(s.endedAt).getTime() : undefined;
    const bits = [
        s.minutesAttended ? `${s.minutesAttended} minutes` : '',
        r.setsDone ? `${r.setsDone} sets across ${r.exDone} ${r.exDone === 1 ? 'exercise' : 'exercises'}` : '',
        r.volume ? `${r.volume.toLocaleString('en-IN')} kg lifted` : '',
    ].filter(Boolean);
    const pb = r.prs.length ? ` New personal best${r.prs.length > 1 ? 's' : ''} on ${r.prs.join(', ')}!` : '';
    return {
        kind: 'session',
        clientId: c?.id,
        key: `ses:${s.id}:${s.status}:${r.setsDone}:${r.rows.length}:${(s.notes ?? '').length}:${r.log?.id ?? ''}:${colors.accent}`,
        title: 'Session report',
        filename: `Vinner-Session-${slug(name)}-${new Date(date).toISOString().slice(0, 10)}.pdf`,
        build: async () =>
            (await pdf()).sessionPdf({
                ...brand(colors),
                trainer: t,
                client: c ?? { name },
                workout,
                focus: r.plan?.focus,
                groupName: s.groupName,
                date,
                endedAt: ended,
                minutes: s.minutesAttended,
                calories: s.calories,
                exercises: r.rows,
                feeling: r.feeling,
                clientNotes: r.log?.notes,
                notes: [s.notes, r.log?.coachNote].filter(Boolean).join('\n\n') || undefined,
            }),
        subject: `Your session report – ${workout}, ${fmtDate(date)}`,
        body: `Hi ${first(name)},\n\nGreat work today! Your session report for ${workout} (${fmtDate(date)}) is attached${bits.length ? `: ${bits.join(', ')}` : ''}.${pb}\n\nIt has the plan, every set you did and my notes.\n\nSee you next time,\n${t.name}`,
        short: `Great session, ${first(name)}! Here's your report for ${workout}${bits.length ? `: ${bits.join(', ')}` : ''}.${pb} – ${t.name}`,
        to: c ? { name: c.name, email: c.email, phone: waOf(c) } : undefined,
    };
};
