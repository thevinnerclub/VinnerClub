// Who is using Vinner, without keeping anything that identifies a device: the browser and system are reduced to
// a few families, and an address is only ever kept as a keyed hash.
import crypto from 'node:crypto';

/** The browser, system and kind of device behind a User-Agent header, as families only. */
export const deviceOf = (userAgent) => {
    const ua = String(userAgent ?? '').slice(0, 400);
    let browser = 'other';
    if (/SamsungBrowser/i.test(ua)) browser = 'Samsung Internet';
    else if (/Edg(e|A|iOS)?\//i.test(ua)) browser = 'Edge';
    else if (/Firefox\/|FxiOS\//i.test(ua)) browser = 'Firefox';
    else if (/Chrome\/|CriOS\//i.test(ua)) browser = 'Chrome';
    else if (/Safari\//i.test(ua)) browser = 'Safari';
    let os = 'other';
    if (/Windows/i.test(ua)) os = 'Windows';
    else if (/Android/i.test(ua)) os = 'Android';
    else if (/iPhone|iPad|iPod/i.test(ua)) os = 'iOS';
    else if (/Mac OS X|Macintosh/i.test(ua)) os = 'macOS';
    else if (/Linux|X11/i.test(ua)) os = 'Linux';
    let kind = 'desktop';
    if (!ua || /bot|crawl|spider|slurp|headless|curl|wget/i.test(ua)) kind = 'bot';
    else if (/iPad|Tablet/i.test(ua) || (/Android/i.test(ua) && !/Mobile/i.test(ua))) kind = 'tablet';
    else if (/Mobi|iPhone|iPod|Android/i.test(ua)) kind = 'mobile';
    return { browser, os, kind };
};

/** 16 hex characters of a keyed SHA-256 of an address (plus an optional day, so it cannot be followed across days). The address itself is never kept. */
export const ipHash = (secret, ip, day = '') => crypto.createHmac('sha256', String(secret)).update(`iph:${day}:${String(ip ?? '')}`).digest('hex').slice(0, 16);

const MIN = 60e3;
const HOUR = 60 * MIN;
const DAY = 864e5;
export const VISIT_RETENTION_DAYS = 90;
const sha = (s) => crypto.createHash('sha256').update(s, 'utf8').digest('hex');
/** A day in India time, e.g. 2026-03-01. */
const dayOf = (ms) => new Date(ms + 5.5 * HOUR).toISOString().slice(0, 10);
const PAGES = ['about', 'plans', 'login', 'join', 'other'];

/** The few page names a visit is stored under. Anything else, including join codes and paths, becomes "other". */
export const pageOf = (page) => {
    const p = String(page ?? '').trim().toLowerCase().split(/[?#]/)[0].replace(/^\/+|\/+$/g, '').slice(0, 40);
    if (p === '' || p === 'about' || p === 'home' || p === 'landing') return 'about';
    if (PAGES.includes(p)) return p;
    if (p === 'signin' || p === 'sign-in') return 'login';
    return 'other';
};

/** Last active time and device per person (hx_meta pres_<hash>), and guest visits (hx_visits). Only families and hashes are kept. */
export function createTracking({ store, getSecret, now = () => Date.now() }) {
    const touched = new Map(); // identity -> time of the last write: a person's last-active time is saved at most every 5 minutes
    const perIp = new Map(); // ip -> { n, since }: at most 30 visits per address per hour
    const seen = new Map(); // iph|page -> time: the same visitor and page count once in 30 minutes
    const daily = { day: '', n: 0 }; // at most 3000 visits a day in total
    const key = (identity) => `pres_${sha(`pres:${identity}`)}`;
    const read = async (identity) => {
        try {
            const r = JSON.parse((await store.getMeta(key(identity))) || 'null');
            return r && typeof r === 'object' ? r : {};
        } catch {
            return {};
        }
    };
    const stamp = (t) => new Date(t).toISOString();

    return {
        /** The person did something: remember when (at most every 5 minutes). */
        async touch(identity) {
            const t = now();
            if (t - (touched.get(identity) ?? 0) < 5 * MIN) return false;
            touched.set(identity, t);
            if (touched.size > 5000) touched.clear();
            const rec = await read(identity);
            await store.setMeta(key(identity), JSON.stringify({ ...rec, lastActive: stamp(t) }));
            return true;
        },
        /** A session was issued: keep the device (families and a hashed address) as the last login, and the last five. */
        async recordLogin(identity, { ua, ip } = {}) {
            const t = now();
            const d = deviceOf(ua);
            const entry = { at: stamp(t), browser: d.browser, os: d.os, kind: d.kind, iph: ipHash(await getSecret(), ip) };
            const rec = await read(identity);
            const recent = [entry, ...(Array.isArray(rec.recent) ? rec.recent : [])].slice(0, 5);
            await store.setMeta(key(identity), JSON.stringify({ lastActive: entry.at, lastLogin: entry, recent }));
            touched.set(identity, t);
            return entry;
        },
        /** { lastActive, lastLogin, recent } for a person, or empty values. */
        async presence(identity) {
            const r = await read(identity);
            return { lastActive: r.lastActive ?? null, lastLogin: r.lastLogin ?? null, recent: Array.isArray(r.recent) ? r.recent : [] };
        },
        /** One guest page view. Returns whether a row was stored; callers always answer 200 so the limits are not an oracle. */
        async recordVisit({ page, ua, ip } = {}) {
            const t = now();
            const d = deviceOf(ua);
            if (d.kind === 'bot') return false;
            const g = perIp.get(ip);
            if (g && t - g.since < HOUR && g.n >= 30) return false;
            if (!g || t - g.since >= HOUR) perIp.set(ip, { n: 1, since: t });
            else g.n += 1;
            if (perIp.size > 5000) perIp.clear();
            const day = dayOf(t);
            if (daily.day !== day) {
                daily.day = day;
                daily.n = 0;
            }
            if (daily.n >= 3000) return false;
            const pg = pageOf(page);
            const iph = ipHash(await getSecret(), ip, day);
            const k = `${iph}|${pg}`;
            if (t - (seen.get(k) ?? 0) < 30 * MIN) return false;
            seen.set(k, t);
            if (seen.size > 20000) seen.clear();
            daily.n += 1;
            await store.addVisit({ at: stamp(t), page: pg, browser: d.browser, os: d.os, kind: d.kind, iph });
            return true;
        },
        /** Guest visits over the last N days (1 to 90): per day, pages, devices, and the last 50 visits (no address hash). */
        async visitStats(days = 30) {
            const n = Math.min(VISIT_RETENTION_DAYS, Math.max(1, Math.round(Number(days)) || 30));
            const t = now();
            const rows = await store.visitsSince(stamp(t - n * DAY));
            const byDay = new Map();
            for (let i = n - 1; i >= 0; i--) byDay.set(dayOf(t - i * DAY), { day: dayOf(t - i * DAY), visits: 0, uniques: new Set() });
            const tally = (f) => {
                const m = new Map();
                for (const r of rows) m.set(f(r) || 'other', (m.get(f(r) || 'other') ?? 0) + 1);
                return [...m.entries()].sort((a, b) => b[1] - a[1]).map(([k, c]) => ({ k, n: c }));
            };
            for (const r of rows) {
                const e = byDay.get(dayOf(Date.parse(r.at)));
                if (!e) continue;
                e.visits += 1;
                e.uniques.add(r.iph);
            }
            const perDay = [...byDay.values()].map((e) => ({ day: e.day, visits: e.visits, uniques: e.uniques.size }));
            return {
                days: n,
                retentionDays: VISIT_RETENTION_DAYS,
                total: rows.length,
                uniques: perDay.reduce((a, e) => a + e.uniques, 0),
                perDay,
                pages: tally((r) => r.page),
                browsers: tally((r) => r.browser),
                systems: tally((r) => r.os),
                kinds: tally((r) => r.kind),
                recent: rows.slice(-50).reverse().map(({ at, page, browser, os, kind }) => ({ at, page, browser, os, kind })),
            };
        },
    };
}
