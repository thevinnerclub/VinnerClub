// Website performance for Settings > Performance: how fast the site loads on real phones and laptops, errors,
// and how quickly the API answers. Browsers send one small report per visit (see src/perf.ts); the server also
// times every API request itself. Numbers are kept as histograms, so the page can show typical (median),
// most visitors (75th percentile) and slowest (95th) values.
//
// Light on the database: everything is added up in memory and saved every 15 minutes (on Vercel at most every
// 2 minutes, when reports arrive) into one row per month (hx_meta "perf_YYYY-MM").
import { dayOf, monthOf } from './usage.js';

export const MS = [100, 200, 300, 500, 750, 1000, 1500, 2000, 2500, 3000, 4000, 5000, 7500, 10000, 15000, 30000, Infinity];
export const CLS = [0.01, 0.05, 0.1, 0.15, 0.25, 0.5, 1, Infinity];
const KINDS = ['guest', 'client', 'admin', 'tech'];
const DEVICES = ['phone', 'tablet', 'desktop'];

const hist = (edges) => edges.map(() => 0);
const put = (h, edges, v) => {
    if (!(v >= 0) || !Number.isFinite(v)) return;
    const i = edges.findIndex((e) => v <= e);
    h[i < 0 ? edges.length - 1 : i] += 1;
};
const addH = (a, b) => a.map((x, i) => x + (b?.[i] ?? 0));
/** Value at a percentile, from a histogram (upper edge of the bucket; the last bucket reports the one before). */
export const pct = (h, edges, p) => {
    const n = h.reduce((a, b) => a + b, 0);
    if (!n) return null;
    let seen = 0;
    for (let i = 0; i < h.length; i++) {
        seen += h[i];
        if (seen >= n * p) return Number.isFinite(edges[i]) ? edges[i] : edges[i - 1];
    }
    return edges[edges.length - 2];
};

const emptyDay = () => ({
    views: 0,
    visitors: [],
    kinds: Object.fromEntries(KINDS.map((k) => [k, 0])),
    devices: Object.fromEntries(DEVICES.map((d) => [d, { n: 0, ready: hist(MS) }])),
    ttfb: hist(MS),
    load: hist(MS),
    ready: hist(MS),
    lcp: hist(MS),
    inp: hist(MS),
    cls: hist(CLS),
    jsErrors: 0,
    apiFails: 0,
    api: { n: 0, ms: hist(MS), err: 0, routes: {} },
});

const clean = (s, n) => String(s ?? '').replace(/[\u0000-\u001f]/g, ' ').slice(0, n);
const numOk = (v, max) => {
    const n = Number(v);
    return Number.isFinite(n) && n >= 0 ? Math.min(n, max) : null;
};

export function createPerf({ store, env = {}, log = console, now = () => Date.now() }) {
    const serverless = !!(env.VERCEL || env.AWS_LAMBDA_FUNCTION_NAME || env.NETLIFY);
    let pending = {}; // day -> partial day doc
    let errors = []; // recent errors not yet saved
    let dirty = false;
    let lastFlush = now();
    let chain = Promise.resolve();
    const key = (m) => `perf_${m}`;

    const day = () => {
        const d = dayOf(now());
        return (pending[d] ??= emptyDay());
    };
    const read = async (m) => {
        try {
            const raw = await store.getMeta(key(m));
            const d = raw ? JSON.parse(raw) : null;
            if (d && d.days) return d;
        } catch {
            // start again
        }
        return { v: 1, month: m, days: {}, errors: [] };
    };
    const mergeDay = (a, b) => {
        a.views += b.views;
        a.visitors = [...new Set([...a.visitors, ...b.visitors])].slice(0, 5000);
        for (const k of KINDS) a.kinds[k] = (a.kinds[k] ?? 0) + (b.kinds[k] ?? 0);
        for (const d of DEVICES) {
            a.devices[d] ??= { n: 0, ready: hist(MS) };
            a.devices[d].n += b.devices[d]?.n ?? 0;
            a.devices[d].ready = addH(a.devices[d].ready, b.devices[d]?.ready);
        }
        for (const f of ['ttfb', 'load', 'ready', 'lcp', 'inp']) a[f] = addH(a[f], b[f]);
        a.cls = addH(a.cls, b.cls);
        a.jsErrors += b.jsErrors;
        a.apiFails += b.apiFails;
        a.api.n += b.api.n;
        a.api.err += b.api.err;
        a.api.ms = addH(a.api.ms, b.api.ms);
        for (const [r, x] of Object.entries(b.api.routes)) {
            const y = (a.api.routes[r] ??= { n: 0, total: 0, max: 0, err: 0, ms: hist(MS) });
            y.n += x.n;
            y.total += x.total;
            y.max = Math.max(y.max, x.max);
            y.err += x.err;
            y.ms = addH(y.ms, x.ms);
        }
        return a;
    };
    const applyTo = (docs, p, errs) => {
        for (const [d, x] of Object.entries(p)) {
            const doc = docs[d.slice(0, 7)];
            if (doc) doc.days[d] = mergeDay(doc.days[d] ?? emptyDay(), x);
        }
        for (const e of errs) {
            const doc = docs[monthOf(e.at)];
            if (doc) doc.errors = [e, ...(doc.errors ?? [])].slice(0, 60);
        }
        // only today's and yesterday's visitor lists are needed; older days keep the count
        for (const doc of Object.values(docs))
            for (const [d, x] of Object.entries(doc.days)) {
                if (Array.isArray(x.visitors) && d < dayOf(now() - 2 * 864e5)) {
                    x.visitorCount = x.visitors.length;
                    x.visitors = [];
                }
            }
    };

    const flush = () => {
        if (!dirty) return chain;
        const p = pending;
        const errs = errors;
        pending = {};
        errors = [];
        dirty = false;
        lastFlush = now();
        chain = chain
            .then(async () => {
                const months = new Set([...Object.keys(p).map((d) => d.slice(0, 7)), ...errs.map((e) => monthOf(e.at))]);
                const docs = {};
                for (const m of months) docs[m] = await read(m);
                applyTo(docs, p, errs);
                for (const m of months) await store.setMeta(key(m), JSON.stringify(docs[m]));
            })
            .catch((e) => {
                log.warn?.('[vinner] could not save performance numbers:', e?.message ?? e);
                for (const [d, x] of Object.entries(p)) pending[d] = mergeDay(pending[d] ?? emptyDay(), x);
                errors = [...errs, ...errors].slice(0, 60);
                dirty = true;
            });
        return chain;
    };
    if (!serverless) {
        const t = setInterval(() => dirty && now() - lastFlush >= 15 * 60000 && void flush(), 60000);
        t.unref?.();
    }
    const touched = () => {
        dirty = true;
        if (serverless && now() - lastFlush > 2 * 60000) void flush();
    };

    return {
        /** Time of one API request, measured on the server. */
        api(path, status, ms) {
            const d = day();
            const route = clean(path, 60);
            d.api.n += 1;
            put(d.api.ms, MS, ms);
            const r = (d.api.routes[route] ??= { n: 0, total: 0, max: 0, err: 0, ms: hist(MS) });
            r.n += 1;
            r.total += ms;
            r.max = Math.max(r.max, ms);
            put(r.ms, MS, ms);
            if (status >= 500) {
                d.api.err += 1;
                r.err += 1;
            }
            dirty = true; // saved with the next flush; not worth a write of its own
        },
        /** One report from a browser (see src/perf.ts). Returns false when it isn't usable. */
        report(b) {
            if (!b || typeof b !== 'object') return false;
            const d = day();
            if (b.first) {
                d.views += 1;
                const vid = clean(b.vid, 16);
                if (vid && !d.visitors.includes(vid) && d.visitors.length < 5000) d.visitors.push(vid);
                const kind = KINDS.includes(b.kind) ? b.kind : 'guest';
                d.kinds[kind] += 1;
                const dev = DEVICES.includes(b.device) ? b.device : 'desktop';
                d.devices[dev].n += 1;
                const ready = numOk(b.ready, 120000);
                if (ready !== null) put(d.devices[dev].ready, MS, ready);
                for (const f of ['ttfb', 'load', 'ready', 'lcp']) {
                    const v = numOk(b[f], 120000);
                    if (v !== null && v > 0) put(d[f], MS, v);
                }
                const c = numOk(b.cls, 50);
                if (c !== null) put(d.cls, CLS, c);
                const i = numOk(b.inp, 60000);
                if (i !== null && i > 0) put(d.inp, MS, i);
            }
            d.apiFails += Math.min(50, Math.round(numOk(b.apiFails, 50) ?? 0));
            const errs = Array.isArray(b.errors) ? b.errors.slice(0, 10) : [];
            d.jsErrors += errs.length;
            for (const e of errs) errors.unshift({ at: now(), msg: clean(e?.msg, 300), src: clean(e?.src, 160), page: clean(b.page, 40), kind: KINDS.includes(b.kind) ? b.kind : 'guest', device: DEVICES.includes(b.device) ? b.device : 'desktop', ua: clean(b.ua, 60) });
            errors = errors.slice(0, 60);
            touched();
            return true;
        },
        flush,
        async summary(month) {
            const m = /^\d{4}-\d{2}$/.test(String(month)) ? month : monthOf(now());
            await chain;
            const docs = { [m]: await read(m) };
            const copy = JSON.parse(JSON.stringify(docs));
            applyTo(copy, Object.fromEntries(Object.entries(JSON.parse(JSON.stringify(pending))).filter(([d]) => d.startsWith(m))), errors.filter((e) => monthOf(e.at) === m));
            const doc = copy[m];
            const days = Object.entries(doc.days).sort(([a], [b]) => a.localeCompare(b));
            const all = days.reduce((a, [, x]) => mergeDay(a, x), emptyDay());
            const p = (h, edges = MS) => ({ p50: pct(h, edges, 0.5), p75: pct(h, edges, 0.75), p95: pct(h, edges, 0.95) });
            const today = doc.days[dayOf(now())];
            return {
                month: m,
                totals: {
                    views: all.views,
                    visitors: days.reduce((a, [, x]) => a + (x.visitorCount ?? x.visitors.length), 0),
                    visitorsToday: today ? today.visitors.length : 0,
                    viewsToday: today?.views ?? 0,
                    kinds: all.kinds,
                    jsErrors: all.jsErrors,
                    apiFails: all.apiFails,
                    api: { n: all.api.n, err: all.api.err, ...p(all.api.ms) },
                },
                vitals: { ttfb: p(all.ttfb), load: p(all.load), ready: p(all.ready), lcp: p(all.lcp), inp: p(all.inp), cls: p(all.cls, CLS) },
                devices: DEVICES.map((dname) => ({ device: dname, n: all.devices[dname]?.n ?? 0, ...p(all.devices[dname]?.ready ?? hist(MS)) })),
                days: days.map(([dname, x]) => ({ day: dname, views: x.views, visitors: x.visitorCount ?? x.visitors.length, ready75: pct(x.ready, MS, 0.75), lcp75: pct(x.lcp, MS, 0.75), api95: pct(x.api.ms, MS, 0.95), errors: x.jsErrors + x.api.err })),
                routes: Object.entries(all.api.routes)
                    .map(([route, r]) => ({ route, n: r.n, avg: Math.round(r.total / Math.max(1, r.n)), p95: pct(r.ms, MS, 0.95), max: Math.round(r.max), err: r.err }))
                    .sort((a, b) => b.n - a.n)
                    .slice(0, 30),
                errors: (doc.errors ?? []).slice(0, 40),
                savedEvery: serverless ? '2 minutes' : '15 minutes',
            };
        },
    };
}
