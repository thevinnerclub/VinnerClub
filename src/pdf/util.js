// Small helpers shared by the app and the PDF generator (money, dates, durations, session timing).
// Kept apart from docs.js so the app doesn't download the PDF generator until a PDF is made.
// The three Vinner PDFs: invoice, training schedule (coming or finished sessions) and workout timing report.


const INK = '#1F2328';
const MUTED = '#57606A';
const SOFT = '#8C959F';
const LINE = '#E3DED3';
const PAPER = '#F2EFE8';
const NIGHT = '#14181C';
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
const logo = (doc, x, y, s, accent) => {
    doc.rect(x, y, s, s, { fill: NIGHT3, r: s * 0.24 });
    const u = s / 28;
    const L = (a, b, c, d, color) => doc.line(x + a * u, y + b * u, x + c * u, y + d * u, { color, lw: 2.4 * u, cap: true });
    L(7, 7, 7, 21, '#FFFFFF');
    L(7, 14, 14, 14, '#FFFFFF');
    L(14, 7, 14, 21, '#FFFFFF');
    L(17, 8, 22, 20, accent);
    L(22, 8, 17, 20, accent);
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
