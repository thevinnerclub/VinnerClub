// Usage for the Settings > Usage and Video quality pages: how much data calls move (direct and through the
// TURN relay), how much the app itself sends, call quality, and the video quality rules that keep relay traffic
// inside a monthly budget.
//
// Calls go straight between the two devices, so the server never sees the video. Each device measures its own
// connection (WebRTC statistics) and reports it every minute and when the call ends. The server also counts what
// it sends itself (API answers and app files).
//
// Kept light on the database: numbers are added up in memory and written once a minute while calls report, or
// every 30 minutes otherwise, into one row per month (hx_meta "usage_YYYY-MM").

const IST = 5.5 * 3600e3; // months and days follow India time
export const dayOf = (t) => new Date(t + IST).toISOString().slice(0, 10);
export const monthOf = (t) => dayOf(t).slice(0, 7);
const GB = 1e9;

/** Quality levels: height, video bitrate cap and frame rate. */
export const LEVELS = {
    '720p': { h: 720, kbps: 1200, fps: 30 },
    '540p': { h: 540, kbps: 800, fps: 30 },
    '480p': { h: 480, kbps: 600, fps: 25 },
    '360p': { h: 360, kbps: 350, fps: 24 },
    '240p': { h: 240, kbps: 200, fps: 20 },
};
export const LEVEL_ORDER = ['240p', '360p', '480p', '540p', '720p'];
const lower = (a, b) => (LEVEL_ORDER.indexOf(a) <= LEVEL_ORDER.indexOf(b) ? a : b);

export const DEFAULT_POLICY = { mode: 'smart', budgetGB: 900, maxLevel: '720p', tileAware: true, hiddenLow: true };
export const cleanPolicy = (p) => {
    const d = { ...DEFAULT_POLICY, ...(p && typeof p === 'object' ? p : {}) };
    return {
        mode: ['smart', 'best', 'saver'].includes(d.mode) ? d.mode : 'smart',
        budgetGB: Math.min(100000, Math.max(1, Math.round(Number(d.budgetGB) || DEFAULT_POLICY.budgetGB))),
        maxLevel: LEVELS[d.maxLevel] ? d.maxLevel : '720p',
        tileAware: d.tileAware !== false,
        hiddenLow: d.hiddenLow !== false,
        updatedAt: typeof d.updatedAt === 'string' ? d.updatedAt : undefined,
        updatedBy: typeof d.updatedBy === 'string' ? d.updatedBy : undefined,
    };
};

/** Free allowance and price per GB above it, by TURN provider. */
export const PLANS = {
    Cloudflare: { freeGB: 1000, perGB: 0.05, note: 'Cloudflare: first 1,000 GB a month free, then $0.05 per GB' },
    Metered: { freeGB: 20, perGB: null, note: 'Metered free plan: 20 GB a month, then a paid plan is needed' },
};

/** How far through the month we are (0..1), in India time. */
export const monthFraction = (now) => {
    const d = new Date(now + IST);
    const days = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)).getUTCDate();
    return (d.getUTCDate() - 1 + (d.getUTCHours() * 60 + d.getUTCMinutes()) / 1440) / days;
};

/**
 * Video quality to use right now. Direct calls cost nothing, so they keep the highest quality allowed. Relayed
 * calls are stepped down when this month's relay traffic is heading past the budget.
 */
export const effectiveQuality = (policy, usedBytes, now = Date.now()) => {
    const p = cleanPolicy(policy);
    const base = { tileAware: p.tileAware, hiddenLow: p.hiddenLow, mode: p.mode, budgetGB: p.budgetGB };
    const used = usedBytes / GB;
    if (p.mode === 'best') return { ...base, direct: p.maxLevel, relay: p.maxLevel, reason: 'Best quality: the budget is not applied.' };
    if (p.mode === 'saver') return { ...base, direct: lower('480p', p.maxLevel), relay: lower('360p', p.maxLevel), reason: 'Data saver: lower quality on every call.' };
    const f = Math.max(monthFraction(now), 0.1); // the first few days say little about the month
    const projected = used / f;
    const r = projected / p.budgetGB;
    let relay = used >= p.budgetGB ? '240p' : r <= 0.6 ? '720p' : r <= 0.85 ? '540p' : r <= 1 ? '480p' : r <= 1.25 ? '360p' : '240p';
    relay = lower(relay, p.maxLevel);
    const pct = Math.round((100 * used) / p.budgetGB);
    const reason =
        used >= p.budgetGB
            ? `The ${p.budgetGB} GB relay budget is used up this month, so relayed calls use the lowest quality.`
            : `${used.toFixed(1)} GB of ${p.budgetGB} GB used (${pct}%), heading for about ${Math.round(projected)} GB by the end of the month.`;
    return { ...base, direct: p.maxLevel, relay, usedGB: Number(used.toFixed(2)), projectedGB: Math.round(projected), reason };
};

const num = (v, max) => {
    const n = Number(v);
    return Number.isFinite(n) && n > 0 ? Math.min(n, max) : 0;
};
const emptyDay = () => ({ calls: 0, sec: 0, relayCalls: 0, relayIn: 0, relayOut: 0, directIn: 0, directOut: 0, api: 0, apiReq: 0, files: 0 });

/** Check one report from a device. Returns a clean item or null. */
export const cleanReport = (who, r) => {
    if (!r || typeof r !== 'object') return null;
    const room = String(r.room ?? '').slice(0, 120);
    if (!room.includes(':')) return null;
    if (who.kind === 'client' && !room.endsWith(`:${who.clientId}`)) return null; // a client reports only their own room
    const role = who.kind === 'client' ? 'client' : 'trainer';
    if (who.kind !== 'client' && who.kind !== 'admin') return null;
    const level = LEVELS[r.level] ? r.level : undefined;
    return {
        room,
        role,
        sec: num(r.sec, 3600),
        relay: !!r.relay,
        relayIn: num(r.relayIn, 5 * GB),
        relayOut: num(r.relayOut, 5 * GB),
        directIn: num(r.directIn, 5 * GB),
        directOut: num(r.directOut, 5 * GB),
        hOut: num(r.hOut, 4320),
        hIn: num(r.hIn, 4320),
        fpsIn: num(r.fpsIn, 120),
        kbpsOut: num(r.kbpsOut, 100000),
        loss: num(r.loss, 100),
        rtt: num(r.rtt, 10000),
        level,
        final: !!r.final,
    };
};

export function createUsage({ store, env = {}, log = console, now = () => Date.now() }) {
    const serverless = !!(env.VERCEL || env.AWS_LAMBDA_FUNCTION_NAME || env.NETLIFY);
    let items = []; // call reports not yet saved: { at, ...item }
    let counters = {}; // day -> { api, apiReq, files }
    let countersDirty = false;
    let lastFlush = now();
    let chain = Promise.resolve();

    const key = (month) => `usage_${month}`;
    const readMonth = async (month) => {
        try {
            const raw = await store.getMeta(key(month));
            const d = raw ? JSON.parse(raw) : null;
            if (d && d.days && d.calls) return d;
        } catch {
            // unreadable: start again
        }
        return { v: 1, month, days: {}, calls: {} };
    };

    /** Add pending items and counters into month docs (in place). */
    const apply = (docs, its, ctr, ended = []) => {
        const doc = (t) => {
            const m = monthOf(t);
            if (!docs[m]) throw new Error('missing month ' + m);
            return docs[m];
        };
        for (const [day, c] of Object.entries(ctr)) {
            const d = docs[day.slice(0, 7)];
            if (!d) continue;
            const x = (d.days[day] ??= emptyDay());
            x.api += c.api;
            x.apiReq += c.apiReq;
            x.files += c.files;
        }
        for (const it of its) {
            const d = doc(it.at);
            const day = dayOf(it.at);
            const x = (d.days[day] ??= emptyDay());
            // The same call: same room, still reporting within 5 minutes
            let call = Object.values(d.calls).find((c) => c.room === it.room && it.at - c.last < 5 * 60000 && !c.done?.[it.role]);
            if (!call) {
                const id = `${it.room}@${it.at}`;
                call = d.calls[id] = { id, room: it.room, day, start: it.at - it.sec * 1000, last: it.at, relay: false, sides: {} };
                x.calls += 1;
            }
            call.last = it.at;
            if (it.relay && !call.relay) {
                call.relay = true;
                x.relayCalls += 1;
            }
            const s = (call.sides[it.role] ??= { sec: 0, relayIn: 0, relayOut: 0, directIn: 0, directOut: 0, hOut: 0, hIn: 0, fpsIn: 0, kbpsOut: 0, loss: 0, rtt: 0 });
            const w0 = s.sec;
            const w1 = it.sec;
            const avg = (a, b) => (w0 + w1 > 0 ? (a * w0 + b * w1) / (w0 + w1) : b);
            for (const f of ['hOut', 'hIn', 'fpsIn', 'kbpsOut', 'loss', 'rtt']) if (it[f] || !s[f]) s[f] = Math.round(avg(s[f], it[f]) * 10) / 10;
            s.sec += it.sec;
            for (const f of ['relayIn', 'relayOut', 'directIn', 'directOut']) {
                s[f] += it[f];
                x[f] += it[f];
            }
            if (it.level) s.level = it.level;
            // call length: the longer side's time
            const longest = Math.max(...Object.values(call.sides).map((v) => v.sec));
            const before = call.sec ?? 0;
            call.sec = longest;
            x.sec += Math.max(0, longest - before);
            if (it.final) {
                (call.done ??= {})[it.role] = true;
                if (!call.ended) {
                    call.ended = true; // one call_ended event per call, whichever side finishes first
                    ended.push({ room: call.room, sec: Math.round(call.sec ?? 0), relay: !!call.relay });
                }
            }
        }
        for (const d of Object.values(docs)) {
            const ids = Object.keys(d.calls);
            if (ids.length > 3000) for (const id of ids.sort((a, b) => d.calls[a].last - d.calls[b].last).slice(0, ids.length - 3000)) delete d.calls[id];
        }
    };

    const flush = () => {
        if (!items.length && !countersDirty) return chain;
        const its = items;
        const ctr = counters;
        items = [];
        counters = {};
        countersDirty = false;
        lastFlush = now();
        chain = chain
            .then(async () => {
                const months = new Set([...its.map((i) => monthOf(i.at)), ...Object.keys(ctr).map((d) => d.slice(0, 7))]);
                const docs = {};
                for (const m of months) docs[m] = await readMonth(m);
                const ended = [];
                apply(docs, its, ctr, ended);
                for (const m of months) await store.setMeta(key(m), JSON.stringify(docs[m]));
                for (const e of ended) await store.audit?.('system', 'call_ended', e);
            })
            .catch((e) => {
                log.warn?.('[vinner] could not save usage:', e?.message ?? e);
                items = [...its, ...items]; // try again next time
                for (const [d, c] of Object.entries(ctr)) {
                    const x = (counters[d] ??= { api: 0, apiReq: 0, files: 0 });
                    x.api += c.api;
                    x.apiReq += c.apiReq;
                    x.files += c.files;
                }
                countersDirty = true;
            });
        return chain;
    };

    if (!serverless) {
        const t = setInterval(() => {
            const age = now() - lastFlush;
            if ((items.length && age >= 60000) || (countersDirty && age >= 30 * 60000)) void flush();
        }, 15000);
        t.unref?.();
    }

    const count = (field, n) => {
        const d = dayOf(now());
        const c = (counters[d] ??= { api: 0, apiReq: 0, files: 0 });
        c[field] += n;
        if (field === 'api') c.apiReq += 1;
        countersDirty = true;
    };

    /** This month's doc with unsaved numbers added (nothing is written). */
    const current = async (month) => {
        await chain;
        const docs = { [month]: await readMonth(month) };
        const copy = JSON.parse(JSON.stringify(docs));
        apply(copy, items.filter((i) => monthOf(i.at) === month), Object.fromEntries(Object.entries(counters).filter(([d]) => d.startsWith(month))));
        return copy[month];
    };

    let policyCache = null;
    const getPolicy = async () => cleanPolicy(parse(await store.getMeta('video_policy')));
    const parse = (raw) => {
        try {
            return raw ? JSON.parse(raw) : null;
        } catch {
            return null;
        }
    };
    const relayUsed = (doc) => Object.values(doc.days).reduce((a, d) => a + d.relayIn + d.relayOut, 0);

    return {
        addApi: (bytes) => count('api', bytes),
        addFiles: (bytes) => count('files', bytes),
        async addReports(who, list) {
            const at = now();
            let n = 0;
            for (const r of (Array.isArray(list) ? list : []).slice(0, 50)) {
                const it = cleanReport(who, r);
                if (it) {
                    items.push({ at, ...it });
                    n += 1;
                }
            }
            if (serverless || items.length > 500) await flush();
            return n;
        },
        flush,
        getPolicy,
        async setPolicy(p, by) {
            const clean = cleanPolicy({ ...p, updatedAt: new Date(now()).toISOString(), updatedBy: by });
            await store.setMeta('video_policy', JSON.stringify(clean));
            policyCache = null;
            return clean;
        },
        /** The quality rules every call device follows (cached 5 minutes). */
        async effective() {
            if (policyCache && now() - policyCache.at < 5 * 60000) return policyCache.value;
            const month = monthOf(now());
            const [policy, doc] = await Promise.all([getPolicy(), current(month)]);
            const value = effectiveQuality(policy, relayUsed(doc), now());
            policyCache = { at: now(), value };
            return value;
        },
        async report(month, provider) {
            const m = /^\d{4}-\d{2}$/.test(String(month)) ? month : monthOf(now());
            const doc = await current(m);
            const policy = await getPolicy();
            const days = Object.entries(doc.days)
                .sort(([a], [b]) => a.localeCompare(b))
                .map(([day, d]) => ({ day, ...d }));
            const t = days.reduce((a, d) => {
                for (const k of Object.keys(emptyDay())) a[k] = (a[k] ?? 0) + d[k];
                return a;
            }, emptyDay());
            const relay = t.relayIn + t.relayOut;
            const thisMonth = m === monthOf(now());
            const projected = thisMonth ? relay / Math.max(monthFraction(now()), 0.03) : relay;
            const plan = PLANS[provider] ?? null;
            const over = plan ? Math.max(0, projected / GB - plan.freeGB) : 0;
            const calls = Object.values(doc.calls)
                .sort((a, b) => b.last - a.last)
                .slice(0, 200)
                .map((c) => {
                    const sides = Object.values(c.sides);
                    const sum = (f) => sides.reduce((a, s) => a + s[f], 0);
                    const tr = c.sides.trainer;
                    const cl = c.sides.client;
                    return {
                        id: c.id,
                        room: c.room,
                        start: c.start,
                        end: c.last,
                        sec: c.sec ?? 0,
                        relay: c.relay,
                        relayBytes: sum('relayIn') + sum('relayOut'),
                        directBytes: sum('directIn') + sum('directOut'),
                        coachSends: tr?.hOut || 0,
                        clientSends: cl?.hOut || 0,
                        level: tr?.level ?? cl?.level,
                        loss: Math.max(tr?.loss ?? 0, cl?.loss ?? 0),
                        rtt: Math.round(tr?.rtt || cl?.rtt || 0),
                        fps: Math.round(Math.min(...sides.map((s) => s.fpsIn).filter((v) => v > 0), 999) % 999),
                    };
                });
            const weighted = (f) => {
                const list = calls.filter((c) => c[f] > 0);
                const w = list.reduce((a, c) => a + c.sec, 0);
                return w ? Math.round(list.reduce((a, c) => a + c[f] * c.sec, 0) / w) : 0;
            };
            return {
                month: m,
                thisMonth,
                provider: provider ?? 'None',
                plan,
                policy,
                effective: thisMonth ? effectiveQuality(policy, relay, now()) : null,
                totals: { ...t, relay, direct: t.directIn + t.directOut },
                projectedRelay: Math.round(projected),
                estCost: plan?.perGB ? Math.round(over * plan.perGB * 100) / 100 : null,
                overFree: plan ? over > 0 : false,
                quality: { coachSends: weighted('coachSends'), clientSends: weighted('clientSends'), loss: Number((calls.reduce((a, c) => a + c.loss, 0) / (calls.length || 1)).toFixed(1)), rtt: weighted('rtt') },
                days,
                calls,
                serverless,
            };
        },
    };
}
