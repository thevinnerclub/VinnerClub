// The Vinner PDFs: invoice, training schedule (coming or finished sessions), session report and workout timing report.
import { PdfDoc } from './core.js';

const INK = '#1F2328';
const MUTED = '#57606A';
const SOFT = '#8C959F';
const LINE = '#E3DED3';
const PAPER = '#F2EFE8';
const NIGHT = '#0B1122';
const NIGHT3 = '#2B3137';
const GOOD = '#1E7B34';
const BAD = '#B42318';
const WARN = '#8A5A00';
const M = 40;

const pad2 = (v) => String(v).padStart(2, '0');
export const inr = (n) => {
    const v = Math.round(Number(n) || 0);
    let s;
    try {
        s = v.toLocaleString('en-IN');
    } catch {
        s = String(v);
    }
    return `Rs ${s}`;
};
const dObj = (v) => (v instanceof Date ? v : typeof v === 'number' ? new Date(v) : /^\d{4}-\d{2}-\d{2}$/.test(String(v)) ? new Date(`${v}T12:00:00`) : new Date(v));
export const fmtDate = (v) => dObj(v).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });
const fmtDayShort = (v) => dObj(v).toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short' });
const fmtTime = (v) => dObj(v).toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit' }).replace(/\s?(am|pm)$/i, (m) => m.toUpperCase());
const monthName = (p) => {
    const [y, m] = String(p).split('-').map(Number);
    return new Date(y, (m || 1) - 1, 1).toLocaleDateString('en-IN', { month: 'long', year: 'numeric' });
};
export const dur = (ms) => {
    const s = Math.max(0, Math.round((ms || 0) / 1000));
    const h = Math.floor(s / 3600);
    const m = Math.floor((s % 3600) / 60);
    return h ? `${h}h ${pad2(m)}m` : m ? `${m}:${pad2(s % 60)}` : `0:${pad2(s)}`;
};
const mins = (m) => (m >= 60 ? `${Math.floor(m / 60)} h ${m % 60} min` : `${m} min`);

// ---------- shared layout ----------
// The Vinner mark (same shapes as src/brand.tsx): hexagon plate, slanted V with a rising orange arm.
const HEX_PTS = [[59, 32], [45.5, 55.38], [18.5, 55.38], [5, 32], [18.5, 8.62], [45.5, 8.62]];
// The V: white left arm, rising orange right arm (unskewed points, then slanted like the app mark)
const skewX = (x, y) => x - 0.176 * y + 5.632;
const sk = (pts) => pts.map(([a, b]) => [skewX(a, b), b]);
const LEFT_PTS = sk([[14, 17], [23.5, 17], [36.6, 47], [27.4, 47]]);
const RISE_PTS = sk([[41.5, 15], [51, 15], [36.6, 47], [27.4, 47]]);
const logo = (doc, x, y, s) => {
    const u = s / 64;
    const P = (pts) => pts.map(([a, b]) => [x + a * u, y + b * u]);
    doc.poly(P(HEX_PTS), { fill: '#16224A', stroke: '#16224A', lw: 5 * u });
    doc.poly(P(LEFT_PTS), { fill: '#FFFFFF', stroke: '#FFFFFF', lw: 1.2 * u });
    doc.poly(P(RISE_PTS), { fill: '#FF6A1F', stroke: '#0B1122', lw: 2.6 * u });
};

const header = (doc, o) => {
    doc.rect(0, 0, doc.W, 100, { fill: NIGHT });
    doc.rect(0, 100, doc.W, 3, { fill: o.accent });
    logo(doc, M, 30, 38, o.energy || o.accent);
    doc.text('Vinner', M + 50, 52, { size: 21, bold: true, color: '#FFFFFF' });
    doc.text('Strength · Conditioning · Hybrid coaching', M + 50, 67, { size: 8.5, color: '#AEB7C0' });
    doc.text(o.title, doc.W - M, 50, { size: 17, bold: true, color: '#FFFFFF', align: 'right', spacing: 1.2 });
    if (o.subtitle) doc.text(o.subtitle, doc.W - M, 67, { size: 9, color: '#AEB7C0', align: 'right' });
};
const miniHeader = (doc, o) => {
    doc.rect(0, 0, doc.W, 44, { fill: NIGHT });
    doc.rect(0, 44, doc.W, 2, { fill: o.accent });
    logo(doc, M, 11, 22, o.energy || o.accent);
    doc.text('Vinner', M + 30, 27, { size: 12, bold: true, color: '#FFFFFF' });
    doc.text(`${o.title}${o.subtitle ? `  ·  ${o.subtitle}` : ''}`, doc.W - M, 27, { size: 8.5, color: '#AEB7C0', align: 'right' });
};
const footers = (doc, text) => {
    const n = doc.pageCount;
    for (let i = 0; i < n; i++) {
        doc.usePage(i);
        doc.line(M, doc.H - 46, doc.W - M, doc.H - 46, { color: LINE, lw: 0.8 });
        doc.text(text, M, doc.H - 30, { size: 8, color: SOFT, maxWidth: doc.W - 2 * M - 70 });
        doc.text(`Page ${i + 1} of ${n}`, doc.W - M, doc.H - 30, { size: 8, color: SOFT, align: 'right' });
    }
};
const label = (doc, t, x, y, color = SOFT) => doc.text(String(t).toUpperCase(), x, y, { size: 7.5, bold: true, color, spacing: 0.8 });
const BOTTOM = 70;

/** A page break helper: returns a y with at least `need` points of room, starting a new page if needed. */
const room = (doc, y, need, o) => {
    if (y + need <= doc.H - BOTTOM) return y;
    doc.addPage();
    miniHeader(doc, o);
    return 72;
};

const tiles = (doc, y, list, accent) => {
    const gap = 10;
    const w = (doc.W - 2 * M - gap * (list.length - 1)) / list.length;
    list.forEach((t, i) => {
        const x = M + i * (w + gap);
        doc.rect(x, y, w, 58, { fill: i === 0 ? NIGHT : PAPER, r: 9 });
        label(doc, t.label, x + 12, y + 18, i === 0 ? '#AEB7C0' : SOFT);
        doc.text(t.value, x + 12, y + 40, { size: 16, bold: true, color: i === 0 ? '#FFFFFF' : t.color || INK, maxWidth: w - 20 });
        if (t.sub) doc.text(t.sub, x + 12, y + 51, { size: 7.5, color: i === 0 ? '#AEB7C0' : MUTED, maxWidth: w - 20 });
    });
    return y + 58;
};

/** Table with a header row, zebra rows and page breaks (the header repeats on new pages). */
const table = (doc, y, cols, rows, o) => {
    const x0 = M;
    const total = doc.W - 2 * M;
    const fixed = cols.reduce((a, c) => a + (c.w || 0), 0);
    const flex = cols.filter((c) => !c.w).length;
    const widths = cols.map((c) => c.w || (total - fixed) / Math.max(1, flex));
    const head = (yy) => {
        doc.rect(x0, yy, total, 22, { fill: NIGHT, r: 6 });
        let x = x0;
        cols.forEach((c, i) => {
            const tx = c.align === 'right' ? x + widths[i] - 10 : x + 10;
            label(doc, c.label, tx - (c.align === 'right' ? doc.width(String(c.label).toUpperCase(), 7.5, true) + 0.8 * String(c.label).length : 0), yy + 14.5, '#C9D1D9');
            x += widths[i];
        });
        return yy + 22;
    };
    y = head(room(doc, y, 22 + 26, o));
    rows.forEach((r, ri) => {
        const cells = r.cells || r;
        const lines = cells.map((c, i) => doc.wrap(typeof c === 'object' && c ? c.t : c, 9, false, widths[i] - 18).slice(0, 3));
        const h = Math.max(24, 10 + Math.max(...lines.map((l) => l.length)) * 12) + (r.sub ? 11 : 0);
        if (y + h > doc.H - BOTTOM) {
            doc.addPage();
            miniHeader(doc, o);
            y = head(72);
        }
        if (ri % 2 === 1) doc.rect(x0, y, total, h, { fill: '#F8F6F1' });
        doc.line(x0, y + h, x0 + total, y + h, { color: LINE, lw: 0.6 });
        let x = x0;
        cells.forEach((c, i) => {
            const cell = typeof c === 'object' && c ? c : { t: c };
            const col = cols[i];
            lines[i].forEach((ln, k) => {
                const ty = y + 15.5 + k * 12;
                if (col.align === 'right') doc.text(ln, x + widths[i] - 10, ty, { size: 9, bold: !!cell.bold, color: cell.color || INK, align: 'right' });
                else doc.text(ln, x + 10, ty, { size: 9, bold: !!cell.bold, color: cell.color || INK });
            });
            x += widths[i];
        });
        if (r.sub) doc.text(r.sub, x0 + 10, y + h - 7, { size: 7.5, color: MUTED, maxWidth: total - 20 });
        y += h;
    });
    return y;
};

const footerText = (t) => [`Vinner · ${t.name}`, t.email, t.phone, t.location].filter(Boolean).join('  ·  ');

// ---------- invoice ----------
/**
 * @param {{ trainer: any, client: any, invoice: any, number: string, status: 'paid'|'pending'|'overdue', accent: string, energy?: string, paymentNote?: string }} o
 */
export const invoicePdf = (o) => {
    const { trainer: t, client: c, invoice: inv } = o;
    const doc = new PdfDoc({ title: `Invoice ${o.number}`, author: t.name });
    const lay = { title: 'INVOICE', subtitle: o.number, accent: o.accent, energy: o.energy };
    header(doc, lay);

    let y = 136;
    label(doc, 'Billed to', M, y);
    doc.text(c.name, M, y + 18, { size: 13, bold: true });
    let ly = y + 33;
    for (const v of [c.email, c.phone]) if (v) (doc.text(v, M, ly, { size: 9.5, color: MUTED }), (ly += 13));
    if (c.address) ly = doc.paragraph(c.address, M, ly, 230, { size: 9.5, color: MUTED, lh: 13 });

    const rx = 330;
    label(doc, 'From', rx, y);
    doc.text(t.name, rx, y + 18, { size: 13, bold: true });
    let ry = y + 33;
    for (const v of [t.title, t.email, t.phone, t.location]) if (v) (doc.text(v, rx, ry, { size: 9.5, color: MUTED, maxWidth: doc.W - M - rx }), (ry += 13));

    y = Math.max(ly, ry) + 18;
    doc.rect(M, y, doc.W - 2 * M, 54, { fill: PAPER, r: 10 });
    const cells = [
        ['Invoice no', o.number],
        ['Issued', fmtDate(inv.issued)],
        ['Due date', fmtDate(inv.due)],
        ['Period', monthName(inv.period)],
    ];
    const cw = (doc.W - 2 * M) / cells.length;
    cells.forEach(([k, v], i) => {
        label(doc, k, M + 16 + i * cw, y + 21);
        doc.text(v, M + 16 + i * cw, y + 39, { size: 11, bold: true, maxWidth: cw - 24 });
        if (i) doc.line(M + i * cw, y + 12, M + i * cw, y + 42, { color: LINE, lw: 0.8 });
    });
    y += 76;

    y = table(
        doc,
        y,
        [
            { label: 'Description' },
            { label: 'Period', w: 120 },
            { label: 'Qty', w: 50, align: 'right' },
            { label: 'Amount', w: 100, align: 'right' },
        ],
        inv.lines && inv.lines.length
            ? inv.lines.map((l) => ({ cells: [{ t: l.description, bold: true }, monthName(inv.period), '1', { t: inr(l.amount), bold: true }], sub: l.name }))
            : [{ cells: [{ t: inv.description, bold: true }, monthName(inv.period), '1', { t: inr(inv.amount), bold: true }], sub: c.plan ? `Plan: ${c.plan}` : '' }],
        lay,
    );

    // Totals
    y += 16;
    const bx = doc.W - M - 220;
    doc.text('Subtotal', bx, y + 10, { size: 9.5, color: MUTED });
    doc.text(inr(inv.amount), doc.W - M, y + 10, { size: 9.5, align: 'right' });
    doc.text('Tax', bx, y + 26, { size: 9.5, color: MUTED });
    doc.text('Included', doc.W - M, y + 26, { size: 9.5, align: 'right', color: MUTED });
    doc.rect(bx - 12, y + 38, 232, 50, { fill: o.status === 'paid' ? GOOD : o.accent, r: 10 });
    doc.text(o.status === 'paid' ? 'Total paid' : 'Total due', bx, y + 58, { size: 9.5, bold: true, color: '#FFFFFF' });
    doc.text(inr(inv.amount), doc.W - M - 12, y + 70, { size: 20, bold: true, color: '#FFFFFF', align: 'right' });
    doc.text(o.status === 'paid' ? `Paid on ${fmtDate(inv.paidOn || inv.issued)}` : `By ${fmtDate(inv.due)}`, bx, y + 76, { size: 8.5, color: '#FFFFFF' });

    // Status stamp
    const stamp = o.status === 'paid' ? ['PAID', GOOD] : o.status === 'overdue' ? ['OVERDUE', BAD] : ['PAYMENT DUE', WARN];
    const sw = doc.width(stamp[0], 15, true) + 28 + stamp[0].length * 2;
    doc.rect(M, y + 4, sw, 34, { stroke: stamp[1], lw: 2, r: 8 });
    doc.text(stamp[0], M + sw / 2, y + 26, { size: 15, bold: true, color: stamp[1], align: 'center', spacing: 2 });
    if (o.status === 'overdue') {
        const late = Math.max(1, Math.floor((Date.now() - dObj(inv.due).getTime()) / 864e5));
        doc.text(`${late} ${late === 1 ? 'day' : 'days'} past the due date`, M, y + 54, { size: 9, color: BAD });
    }
    y += 112;

    // How to pay
    y = room(doc, y, 110, lay);
    doc.rect(M, y, doc.W - 2 * M, 1, { fill: LINE });
    y += 24;
    label(doc, o.status === 'paid' ? 'Payment received' : 'How to pay', M, y);
    const note =
        o.status === 'paid'
            ? `Thank you, ${c.name.split(' ')[0]}. This invoice is fully paid. Keep this copy for your records.`
            : o.paymentNote || `Please pay by UPI or bank transfer and share the payment screenshot with ${t.name} on WhatsApp (${t.phone}).`;
    y = doc.paragraph(note, M, y + 17, doc.W - 2 * M, { size: 10, lh: 14.5 });
    y += 16;
    doc.text(`Thank you for training with Vinner, ${c.name.split(' & ').map((n) => n.split(' ')[0]).join(' and ')}!`, M, y, { size: 11, bold: true, color: o.accent });
    doc.text('Questions about this invoice? Reply to this message or call your coach.', M, y + 15, { size: 9, color: MUTED });

    footers(doc, footerText(t));
    return doc.bytes();
};

// ---------- schedule ----------
/**
 * @param {{ trainer: any, client: any, kind: 'upcoming'|'completed', from: number, to: number, sessions: any[], plans: any[], accent: string, energy?: string }} o
 */
export const schedulePdf = (o) => {
    const { trainer: t, client: c } = o;
    const up = o.kind === 'upcoming';
    const range = `${fmtDate(o.from)} – ${fmtDate(o.to)}`;
    const doc = new PdfDoc({ title: `${up ? 'Training schedule' : 'Training summary'} – ${c.name}`, author: t.name });
    const lay = { title: up ? 'TRAINING SCHEDULE' : 'TRAINING SUMMARY', subtitle: range, accent: o.accent, energy: o.energy };
    header(doc, lay);
    let y = 134;
    label(doc, up ? 'Prepared for' : 'Training report for', M, y);
    doc.text(c.name, M, y + 19, { size: 15, bold: true });
    doc.text([c.plan, c.level, c.goal ? `Goal: ${c.goal}` : ''].filter(Boolean).join('  ·  '), M, y + 34, { size: 9.5, color: MUTED, maxWidth: 330 });
    label(doc, 'Coach', doc.W - M - 170, y);
    doc.text(t.name, doc.W - M - 170, y + 19, { size: 12, bold: true });
    doc.text(t.title || '', doc.W - M - 170, y + 34, { size: 9, color: MUTED, maxWidth: 170 });
    y += 54;

    const list = [...o.sessions].sort((a, b) => (up ? a.start.localeCompare(b.start) : b.start.localeCompare(a.start)));
    if (up) {
        const booked = list.filter((s) => s.status === 'scheduled');
        const minutesBooked = booked.reduce((a, s) => a + (s.durationMin || 0), 0);
        const next = booked[0];
        y = tiles(
            doc,
            y,
            [
                { label: 'Next session', value: next ? fmtDayShort(next.start) : 'None booked', sub: next ? `${fmtTime(next.start)} · ${next.durationMin} min` : '' },
                { label: 'Sessions booked', value: String(booked.length) },
                { label: 'Training time', value: mins(minutesBooked) },
                { label: 'Workouts', value: String(new Set(booked.map((s) => s.workout)).size) },
            ],
            o.accent,
        );
    } else {
        const att = list.filter((s) => s.status === 'completed');
        const missed = list.filter((s) => s.status === 'missed').length;
        const m = att.reduce((a, s) => a + (s.minutesAttended || 0), 0);
        const kcal = att.reduce((a, s) => a + (s.calories || 0), 0);
        const rate = att.length + missed ? Math.round((att.length / (att.length + missed)) * 100) : 0;
        y = tiles(
            doc,
            y,
            [
                { label: 'Sessions attended', value: String(att.length), sub: att.length + missed ? `${rate}% attendance` : '' },
                { label: 'Time trained', value: mins(m) },
                { label: 'Calories', value: `${kcal.toLocaleString('en-IN')} kcal` },
                { label: 'Missed', value: String(missed), color: missed ? BAD : GOOD },
            ],
            o.accent,
        );
    }
    y += 24;
    label(doc, up ? 'Your sessions' : 'Session history', M, y, INK);
    y += 10;
    const statusCell = (s) =>
        s.status === 'completed'
            ? { t: 'Attended', color: GOOD, bold: true }
            : s.status === 'missed'
              ? { t: 'Missed', color: BAD, bold: true }
              : s.status === 'cancelled'
                ? { t: 'Cancelled', color: SOFT, bold: true }
                : s.status === 'live'
                  ? { t: 'Live now', color: o.accent, bold: true }
                  : { t: s.request ? 'Change requested' : 'Booked', color: s.request ? WARN : INK, bold: true };
    if (!list.length) {
        doc.rect(M, y + 6, doc.W - 2 * M, 50, { fill: PAPER, r: 10 });
        doc.text(up ? 'No sessions booked in this period yet.' : 'No sessions in this period.', doc.W / 2, y + 36, { size: 10, color: MUTED, align: 'center' });
        y += 66;
    } else if (up) {
        y = table(
            doc,
            y + 6,
            [{ label: 'Date', w: 108 }, { label: 'Time', w: 66 }, { label: 'Workout' }, { label: 'Focus', w: 92 }, { label: 'Length', w: 58, align: 'right' }, { label: 'Status', w: 82 }],
            list.map((s) => ({
                cells: [{ t: fmtDayShort(s.start), bold: true }, fmtTime(s.start), s.workout, s.focus || '', `${s.durationMin} min`, statusCell(s)],
                sub: s.movedFrom ? `Moved from ${fmtDayShort(s.movedFrom)}, ${fmtTime(s.movedFrom)}` : '',
            })),
            lay,
        );
    } else {
        y = table(
            doc,
            y + 6,
            [{ label: 'Date', w: 104 }, { label: 'Workout' }, { label: 'Status', w: 74 }, { label: 'Minutes', w: 58, align: 'right' }, { label: 'kcal', w: 54, align: 'right' }, { label: 'Sets logged', w: 92, align: 'right' }],
            list.map((s) => ({
                cells: [
                    { t: fmtDayShort(s.start), bold: true },
                    s.workout,
                    statusCell(s),
                    s.status === 'completed' ? String(s.minutesAttended || 0) : '–',
                    s.status === 'completed' ? String(s.calories || 0) : '–',
                    s.setsLogged ? `${s.setsLogged}${s.volume ? ` · ${Math.round(s.volume).toLocaleString('en-IN')} kg` : ''}` : '–',
                ],
                sub: s.status === 'cancelled' && s.cancelReason ? `Reason: ${s.cancelReason}` : '',
            })),
            lay,
        );
    }

    if (up && o.plans && o.plans.length) {
        y = room(doc, y + 26, 90, lay);
        label(doc, 'Your workouts', M, y, INK);
        y += 8;
        for (const p of o.plans) {
            y = room(doc, y + 14, 80, lay);
            doc.rect(M, y, 4, 16, { fill: o.accent, r: 2 });
            doc.text(p.name, M + 12, y + 12, { size: 11.5, bold: true });
            doc.text([p.focus, p.durationMin ? `${p.durationMin} min` : ''].filter(Boolean).join(' · '), doc.W - M, y + 12, { size: 9, color: MUTED, align: 'right' });
            y = table(
                doc,
                y + 22,
                [{ label: 'Exercise' }, { label: 'Sets x reps', w: 110 }, { label: 'Load', w: 110 }, { label: 'Rest', w: 60, align: 'right' }],
                p.exercises.map((e) => [{ t: e.name, bold: true }, `${e.sets} x ${e.reps}`, e.load || '–', e.rest || '–']),
                lay,
            );
        }
    }
    y = y + 22 > doc.H - 56 ? room(doc, y + 22, 400, lay) : y + 22;
    doc.text(
        up ? 'Times are India time (IST). Need to change a session? Tap Reschedule in the Vinner app.' : 'Keep it up. Consistency builds strength.',
        M,
        y,
        { size: 9, color: MUTED },
    );
    footers(doc, footerText(t));
    return doc.bytes();
};

// ---------- timing ----------
/**
 * Works out how long each exercise, set and rest took from the events recorded during a live session.
 * @param {{ startedAt: number, endedAt: number, events: any[], plan: any[], logs: any[] }} o
 */
export const computeTiming = (o) => {
    const ev = [...(o.events || [])].sort((a, b) => a.t - b.t);
    const start = o.startedAt;
    const end = Math.max(o.endedAt || 0, ev.length ? ev[ev.length - 1].t : start, start);
    const exs = new Map();
    const getEx = (i) => {
        let e = exs.get(i);
        if (!e) {
            const p = o.plan[i] || { name: `Exercise ${i + 1}`, sets: 0, reps: '', rest: '' };
            const log = (o.logs || []).find((l) => String(l.name).trim().toLowerCase() === String(p.name).trim().toLowerCase());
            e = { index: i, name: p.name, planned: p.sets || 0, reps: p.reps, restPlan: p.rest, ms: 0, first: null, done: false, sets: [], log, unit: log ? log.unit : 'reps' };
            exs.set(i, e);
        }
        return e;
    };
    let cur = 0;
    let segStart = start;
    let active = true; // false between "exercise done" and the next exercise starting
    let mark = start;
    let rest = null; // { t, until, by, ex }
    const closeRest = (t) => {
        if (!rest) return;
        const sets = getEx(rest.ex).sets;
        const last = sets[sets.length - 1];
        const endAt = Math.min(t, rest.until);
        if (last) {
            last.restMs = Math.max(0, endAt - rest.t);
            last.restPlanMs = rest.until - rest.t;
        }
        mark = Math.max(mark, endAt);
        rest = null;
    };
    const closeSeg = (t) => {
        if (!active) return;
        const e = getEx(cur);
        e.ms += Math.max(0, t - segStart);
        if (e.first === null) e.first = segStart;
    };
    for (const x of ev) {
        if (x.k === 'ex') {
            if (x.ex === cur && active) continue;
            closeRest(x.t);
            closeSeg(x.t);
            cur = x.ex;
            segStart = x.t;
            mark = x.t;
            active = true;
        } else if (x.k === 'exDone') {
            closeRest(x.t);
            if (x.ex === cur && active) {
                closeSeg(x.t);
                getEx(cur).done = true;
                active = false;
                mark = x.t;
            }
        } else if (x.k === 'set') {
            closeRest(x.t);
            if (!active) {
                cur = x.ex;
                segStart = mark;
                active = true;
            }
            const e = getEx(x.ex);
            const n = typeof x.set === 'number' ? x.set : e.sets.length;
            const lg = e.log && e.log.sets ? e.log.sets[n] : null;
            e.sets.push({ n: n + 1, at: x.t, workMs: Math.max(0, x.t - mark), kg: lg ? lg.kg : 0, value: lg ? lg.value : 0, by: x.by, restMs: 0, restPlanMs: 0 });
            mark = x.t;
        } else if (x.k === 'rest') {
            if (rest && rest.ex === x.ex) rest.until = x.t + (x.sec || 0) * 1000;
            else {
                closeRest(x.t);
                rest = { t: x.t, until: x.t + (x.sec || 0) * 1000, by: x.by, ex: x.ex };
            }
        } else if (x.k === 'restEnd') closeRest(x.t);
    }
    closeRest(end);
    closeSeg(end);
    const list = [...exs.values()].filter((e) => e.ms > 0 || e.sets.length).sort((a, b) => a.index - b.index);
    const restMs = list.reduce((a, e) => a + e.sets.reduce((b, s) => b + (s.restMs || 0), 0), 0);
    const totalMs = end - start;
    const setsDone = list.reduce((a, e) => a + e.sets.length, 0);
    return {
        start,
        end,
        totalMs,
        restMs,
        workMs: Math.max(0, list.reduce((a, e) => a + e.ms, 0) - restMs),
        setsDone,
        exercises: list,
        byClient: ev.filter((x) => x.by === 'client').length,
        byTrainer: ev.filter((x) => x.by === 'trainer').length,
    };
};

const valueText = (v, unit) => (unit === 'sec' ? `${v} s` : unit === 'm' ? `${v} m` : `${v} reps`);

/**
 * @param {{ trainer: any, client: any, workout: string, date: number, timing: any, accent: string, energy?: string, notes?: string }} o
 */
export const timingPdf = (o) => {
    const { trainer: t, client: c, timing: tm } = o;
    const doc = new PdfDoc({ title: `Workout timing – ${c.name} – ${fmtDate(o.date)}`, author: t.name });
    const lay = { title: 'WORKOUT TIMING REPORT', subtitle: `${fmtDate(o.date)} · ${fmtTime(tm.start)}`, accent: o.accent, energy: o.energy };
    header(doc, lay);
    let y = 134;
    label(doc, 'Athlete', M, y);
    doc.text(c.name, M, y + 19, { size: 15, bold: true });
    doc.text(`${o.workout}  ·  coached live by ${t.name}`, M, y + 34, { size: 9.5, color: MUTED, maxWidth: 360 });
    label(doc, 'Session', doc.W - M - 150, y);
    doc.text(`${fmtTime(tm.start)} – ${fmtTime(tm.end)}`, doc.W - M - 150, y + 19, { size: 12, bold: true });
    doc.text(fmtDate(o.date), doc.W - M - 150, y + 34, { size: 9, color: MUTED });
    y += 54;
    y = tiles(
        doc,
        y,
        [
            { label: 'Total time', value: dur(tm.totalMs) },
            { label: 'Working', value: dur(tm.workMs), sub: tm.totalMs ? `${Math.round((tm.workMs / tm.totalMs) * 100)}% of the session` : '' },
            { label: 'Resting', value: dur(tm.restMs) },
            { label: 'Sets done', value: String(tm.setsDone), sub: `${tm.exercises.length} ${tm.exercises.length === 1 ? 'exercise' : 'exercises'}` },
        ],
        o.accent,
    );

    // Timeline bar: one block per exercise, rest shown lighter
    y += 26;
    label(doc, 'Session timeline', M, y, INK);
    y += 10;
    const bw = doc.W - 2 * M;
    const span = Math.max(1, tm.totalMs);
    doc.rect(M, y, bw, 18, { fill: '#ECE8DF', r: 5 });
    const shades = [o.accent, NIGHT3, '#1E7B34', '#6E40C9', '#0969DA', '#BF8700'];
    tm.exercises.forEach((e, i) => {
        if (e.first === null) return;
        const x = M + ((e.first - tm.start) / span) * bw;
        const w = Math.max(2, (e.ms / span) * bw);
        doc.rect(x, y, Math.min(w, M + bw - x), 18, { fill: shades[i % shades.length] });
        for (const s of e.sets) if (s.restMs > 0) {
            const rx = M + ((s.at - tm.start) / span) * bw;
            doc.rect(rx, y + 5, Math.min((s.restMs / span) * bw, M + bw - rx), 8, { fill: '#FFFFFF' });
        }
    });
    y += 28;
    let lx = M;
    tm.exercises.forEach((e, i) => {
        const txt = `${i + 1}. ${e.name}`;
        const w = doc.width(txt, 8.5) + 26;
        if (lx + w > doc.W - M) {
            lx = M;
            y += 14;
        }
        doc.rect(lx, y - 7, 9, 9, { fill: shades[i % shades.length], r: 2 });
        doc.text(txt, lx + 13, y + 1, { size: 8.5, color: MUTED });
        lx += w;
    });
    doc.rect(lx, y - 5, 12, 5, { fill: '#ECE8DF', stroke: '#C9C3B6', lw: 0.6 });
    doc.text('Rest', lx + 16, y + 1, { size: 8.5, color: MUTED });
    y += 22;

    // Summary per exercise
    y = room(doc, y, 60, lay);
    label(doc, 'By exercise', M, y + 8, INK);
    y = table(
        doc,
        y + 16,
        [{ label: 'Exercise' }, { label: 'Time', w: 62, align: 'right' }, { label: 'Sets', w: 58, align: 'right' }, { label: 'Avg set', w: 62, align: 'right' }, { label: 'Avg rest', w: 90, align: 'right' }, { label: 'Status', w: 74 }],
        tm.exercises.map((e) => {
            const work = e.sets.filter((s) => s.workMs > 0);
            const rests = e.sets.filter((s) => s.restMs > 0);
            const avgW = work.length ? work.reduce((a, s) => a + s.workMs, 0) / work.length : 0;
            const avgR = rests.length ? rests.reduce((a, s) => a + s.restMs, 0) / rests.length : 0;
            const avgP = rests.length ? rests.reduce((a, s) => a + s.restPlanMs, 0) / rests.length : 0;
            return [
                { t: e.name, bold: true },
                dur(e.ms),
                `${e.sets.length}${e.planned ? ` / ${e.planned}` : ''}`,
                avgW ? dur(avgW) : '–',
                avgR ? `${dur(avgR)}${avgP ? ` (plan ${dur(avgP)})` : ''}` : '–',
                e.done || (e.planned && e.sets.length >= e.planned) ? { t: 'Done', color: GOOD, bold: true } : { t: 'Partly', color: WARN, bold: true },
            ];
        }),
        lay,
    );

    // Every set
    for (const e of tm.exercises) {
        if (!e.sets.length) continue;
        y = room(doc, y + 24, 70, lay);
        doc.rect(M, y, 4, 16, { fill: o.accent, r: 2 });
        doc.text(e.name, M + 12, y + 12, { size: 11.5, bold: true });
        doc.text([e.reps ? `Plan ${e.planned} x ${e.reps}` : '', e.restPlan ? `rest ${e.restPlan}` : ''].filter(Boolean).join(' · '), doc.W - M, y + 12, { size: 9, color: MUTED, align: 'right' });
        y = table(
            doc,
            y + 22,
            [{ label: 'Set', w: 44 }, { label: 'Done at', w: 70 }, { label: 'Set time', w: 66, align: 'right' }, { label: 'Load and reps' }, { label: 'Rest after', w: 110, align: 'right' }, { label: 'Ticked by', w: 72 }],
            e.sets.map((s) => [
                { t: String(s.n), bold: true },
                fmtTime(s.at),
                s.workMs ? dur(s.workMs) : '–',
                s.kg || s.value ? `${s.kg ? `${s.kg} kg × ` : ''}${valueText(s.value, e.unit)}` : '–',
                s.restMs ? `${dur(s.restMs)}${s.restPlanMs ? ` of ${dur(s.restPlanMs)}` : ''}` : '–',
                s.by === 'client' ? c.name.split(' ')[0] : t.name,
            ]),
            lay,
        );
    }
    if (o.notes) {
        y = room(doc, y + 24, 60, lay);
        label(doc, `Notes from ${t.name}`, M, y, INK);
        y = doc.paragraph(o.notes, M, y + 16, doc.W - 2 * M, { size: 10, lh: 14 });
    }
    y = y + 22 > doc.H - 56 ? room(doc, y + 22, 400, lay) : y + 22;
    doc.text('Set time runs from the end of the previous rest to the tick. Rest runs from the tick until the timer ends, is skipped, or the next set starts.', M, y, {
        size: 8,
        color: SOFT,
        maxWidth: doc.W - 2 * M,
    });
    footers(doc, footerText(t));
    return doc.bytes();
};

// ---------- session report ----------
/**
 * What happened in one session: the plan, every set done, personal bests and notes.
 * o.exercises: [{ name, plan, rest, planned, unit, sets: [{kg, value, done}], timeMs, pr }]
 */
export const sessionPdf = (o) => {
    const { trainer: t, client: c } = o;
    const doc = new PdfDoc({ title: `Session report – ${c.name} – ${fmtDate(o.date)}`, author: t.name });
    const lay = { title: 'SESSION REPORT', subtitle: `${fmtDate(o.date)} · ${fmtTime(o.date)}`, accent: o.accent, energy: o.energy };
    header(doc, lay);
    const exs = o.exercises || [];
    const done = (e) => e.sets.filter((s) => s.done);
    const setsDone = exs.reduce((a, e) => a + done(e).length, 0);
    const setsPlanned = exs.reduce((a, e) => a + Math.max(e.planned || 0, e.sets.length), 0);
    const volume = exs.reduce((a, e) => a + (e.unit === 'reps' ? done(e).reduce((v, s) => v + (s.kg || 0) * (s.value || 0), 0) : 0), 0);
    const exDone = exs.filter((e) => done(e).length).length;

    let y = 134;
    label(doc, 'Athlete', M, y);
    doc.text(c.name, M, y + 19, { size: 15, bold: true });
    doc.text(`${o.workout}${o.focus ? `  ·  ${o.focus}` : ''}  ·  coached by ${t.name}`, M, y + 34, { size: 9.5, color: MUTED, maxWidth: 360 });
    label(doc, 'Session', doc.W - M - 150, y);
    doc.text(o.endedAt ? `${fmtTime(o.date)} – ${fmtTime(o.endedAt)}` : fmtTime(o.date), doc.W - M - 150, y + 19, { size: 12, bold: true });
    doc.text([fmtDate(o.date), o.groupName].filter(Boolean).join(' · '), doc.W - M - 150, y + 34, { size: 9, color: MUTED, maxWidth: 150 });
    y += 54;
    y = tiles(
        doc,
        y,
        [
            { label: 'Training time', value: o.minutes ? mins(o.minutes) : '–' },
            { label: 'Calories', value: o.calories ? `${Number(o.calories).toLocaleString('en-IN')} kcal` : '–', sub: 'estimated' },
            { label: 'Sets done', value: setsPlanned ? `${setsDone} / ${setsPlanned}` : String(setsDone), sub: `${exDone} of ${exs.length} ${exs.length === 1 ? 'exercise' : 'exercises'}` },
            { label: 'Weight lifted', value: volume ? `${Math.round(volume).toLocaleString('en-IN')} kg` : '–', sub: volume ? 'load × reps' : '' },
        ],
        o.accent,
    );

    const prs = exs.filter((e) => e.pr).map((e) => e.name);
    if (prs.length) {
        y += 14;
        const txt = `New personal best${prs.length > 1 ? 's' : ''}: ${prs.join(', ')}`;
        const lines = doc.wrap(txt, 10, true, doc.W - 2 * M - 40);
        const h = 16 + lines.length * 13;
        doc.rect(M, y, doc.W - 2 * M, h, { fill: '#E7F4EA', r: 8 });
        doc.rect(M, y, 4, h, { fill: GOOD, r: 2 });
        lines.forEach((ln, i) => doc.text(ln, M + 16, y + 18 + i * 13, { size: 10, bold: true, color: GOOD }));
        y += h;
    }

    // Plan and result, one row per exercise
    y = room(doc, y + 26, 60, lay);
    label(doc, 'Workout', M, y, INK);
    const best = (e) => {
        const d = done(e);
        if (!d.length) return '–';
        const b = d.reduce((m, s) => (e.unit === 'reps' ? s.kg * 1000 + s.value > m.kg * 1000 + m.value : s.value > m.value) ? s : m, d[0]);
        return `${b.kg ? `${b.kg} kg × ` : ''}${valueText(b.value, e.unit)}`;
    };
    const hasTime = exs.some((e) => e.timeMs);
    y = table(
        doc,
        y + 10,
        [
            { label: '#', w: 30 },
            { label: 'Exercise' },
            { label: 'Plan', w: 118 },
            { label: 'Sets', w: 50, align: 'right' },
            { label: 'Best set', w: 96 },
            ...(hasTime ? [{ label: 'Time', w: 52, align: 'right' }] : []),
            { label: 'Status', w: 62 },
        ],
        exs.map((e, i) => {
            const n = done(e).length;
            const want = Math.max(e.planned || 0, e.sets.length);
            const st = !n ? { t: 'Not done', color: SOFT, bold: true } : n >= want ? { t: 'Done', color: GOOD, bold: true } : { t: 'Partly', color: WARN, bold: true };
            return [
                { t: String(i + 1), bold: true },
                { t: `${e.name}${e.pr ? '  (PB)' : ''}`, bold: true },
                [e.plan, e.rest ? `rest ${e.rest}` : ''].filter(Boolean).join(' · ') || '–',
                want ? `${n} / ${want}` : String(n),
                best(e),
                ...(hasTime ? [e.timeMs ? dur(e.timeMs) : '–'] : []),
                st,
            ];
        }),
        lay,
    );

    // Every set, for the exercises that were done
    const logged = exs.filter((e) => e.sets.some((s) => s.done || s.kg || s.value));
    if (logged.length) {
        y = room(doc, y + 26, 60, lay);
        label(doc, 'Every set', M, y, INK);
        y += 8;
        const colW = (doc.W - 2 * M - 12) / 2;
        let col = 0;
        let rowTop = y;
        let rowH = 0;
        for (const e of logged) {
            const h = 26 + e.sets.length * 15 + 8;
            if (col === 0) {
                rowTop = room(doc, rowTop + rowH + (rowH ? 10 : 4), h, lay);
                if (rowTop < y) rowTop = y + 4;
                rowH = 0;
            }
            const x = M + col * (colW + 12);
            doc.rect(x, rowTop, colW, h, { fill: PAPER, r: 8 });
            doc.rect(x, rowTop, 4, 18, { fill: o.accent, r: 2 });
            doc.text(e.name, x + 12, rowTop + 15, { size: 10.5, bold: true, maxWidth: colW - 70 });
            if (e.pr) doc.text('PB', x + colW - 10, rowTop + 15, { size: 9, bold: true, color: GOOD, align: 'right' });
            e.sets.forEach((s, k) => {
                const sy = rowTop + 33 + k * 15;
                doc.text(`Set ${k + 1}`, x + 12, sy, { size: 9, color: MUTED });
                doc.text(s.kg || s.value ? `${s.kg ? `${s.kg} kg × ` : ''}${valueText(s.value, e.unit)}` : '–', x + 62, sy, { size: 9, bold: s.done });
                doc.text(s.done ? 'Done' : 'Skipped', x + colW - 10, sy, { size: 8.5, bold: true, color: s.done ? GOOD : SOFT, align: 'right' });
            });
            rowH = Math.max(rowH, h);
            col = col === 0 ? 1 : 0;
            y = rowTop + rowH;
        }
    }

    const notes = [
        o.feeling ? [`How it felt`, o.feeling] : null,
        o.clientNotes ? [`${c.name.split(' ')[0]}'s notes`, o.clientNotes] : null,
        o.notes ? [`Notes from ${t.name}`, o.notes] : null,
    ].filter(Boolean);
    for (const [k, v] of notes) {
        y = room(doc, y + 22, 50, lay);
        label(doc, k, M, y, INK);
        y = doc.paragraph(v, M, y + 15, doc.W - 2 * M, { size: 10, lh: 14 });
    }
    y = y + 22 > doc.H - 56 ? room(doc, y + 22, 400, lay) : y + 22;
    doc.text('Calories are an estimate from the type of workout, body weight and training time.', M, y, { size: 8, color: SOFT, maxWidth: doc.W - 2 * M });
    footers(doc, footerText(t));
    return doc.bytes();
};

// ---------- letterhead ----------
/** A blank A4 letterhead: logo band, the coach's name, and contact details in the footer. */
export const letterheadPdf = (o) => {
    const t = o.trainer || {};
    const doc = new PdfDoc({ title: 'Vinner letterhead', author: t.name || 'Vinner' });
    header(doc, { title: t.name || 'Vinner', subtitle: t.title || 'Coach', accent: o.accent || '#FF6A1F', energy: o.energy });
    const bits = [t.phone, t.email, t.location, o.site].filter(Boolean).join('   ·   ');
    doc.line(M, doc.H - 52, doc.W - M, doc.H - 52, { color: LINE, lw: 0.8 });
    doc.text(bits, doc.W / 2, doc.H - 34, { size: 8.5, color: MUTED, align: 'center', maxWidth: doc.W - 2 * M });
    // faint mark bottom right
    const s = 150;
    const u = s / 64;
    const x = doc.W - M - s + 20;
    const y = doc.H - 70 - s;
    doc.poly(HEX_PTS.map(([a, b]) => [x + a * u, y + b * u]), { stroke: '#EFEBE3', lw: 2 });
    return doc.bytes();
};
