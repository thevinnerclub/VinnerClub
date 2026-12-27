// Security alerts for the technical admin (Amit), sent to his phone and laptop (Web Push) and written to the
// activity log. Amit sets them up on Settings > System.
//   Right away: many failed sign-ins, an admin signing in from a new address, a burst of server errors.
//   Checked every minute: backup overdue (once a day at 10:00 India time), relay budget running out (once a day),
//   maintenance mode left on with no end time.
// Counting happens in memory, so it adds no database reads. On Vercel only the "right away" alerts work.
export const DEFAULT_SECURITY = { on: true, failedThreshold: 8, newAddress: true, serverErrors: true, backupDays: 7, budget: true, maintenanceHours: 2 };
const MIN = 60000;
const IST = 5.5 * 3600e3;

export const cleanSecurity = (s) => {
    const x = { ...DEFAULT_SECURITY, ...(s && typeof s === 'object' ? s : {}) };
    const n = (v, lo, hi, d) => (Number.isFinite(Number(v)) ? Math.min(hi, Math.max(lo, Math.round(Number(v)))) : d);
    return {
        on: x.on !== false,
        failedThreshold: n(x.failedThreshold, 3, 100, 8),
        newAddress: x.newAddress !== false,
        serverErrors: x.serverErrors !== false,
        backupDays: n(x.backupDays, 0, 60, 7), // 0 = off
        budget: x.budget !== false,
        maintenanceHours: n(x.maintenanceHours, 0, 48, 2), // 0 = off
    };
};

export function createSecurity({ store, push, usage, maintenance, env = {}, log = console, now = () => Date.now() }) {
    const serverless = !!(env.VERCEL || env.AWS_LAMBDA_FUNCTION_NAME || env.NETLIFY);
    let cfg = null;
    let cfgAt = 0;
    const failed = []; // { at, ip, user }
    const errors = []; // timestamps
    const cool = new Map(); // alert key -> last sent
    let sentDaily = null; // key -> at (kept in hx_meta "security_sent")

    const settings = async () => {
        if (cfg && now() - cfgAt < 60000) return cfg;
        try {
            cfg = cleanSecurity(JSON.parse((await store.getMeta('security_alerts')) || 'null'));
        } catch {
            cfg = cleanSecurity(null);
        }
        cfgAt = now();
        return cfg;
    };
    const daily = async () => {
        if (sentDaily) return sentDaily;
        try {
            sentDaily = new Map(Object.entries(JSON.parse((await store.getMeta('security_sent')) || '{}')));
        } catch {
            sentDaily = new Map();
        }
        return sentDaily;
    };
    const saveDaily = async () => {
        const m = await daily();
        for (const [k, at] of m) if (now() - at > 14 * 864e5) m.delete(k);
        await store.setMeta('security_sent', JSON.stringify(Object.fromEntries(m)));
    };

    /** Send one alert (unless the same one went out within `coolMs`). */
    const alert = async (type, title, body, coolMs = 60 * MIN) => {
        const c = await settings();
        if (!c.on) return 0;
        const last = cool.get(type) ?? 0;
        if (now() - last < coolMs) return 0;
        cool.set(type, now());
        await store.audit('system', 'security_alert', { type, title, body });
        const r = await push.send('tech', { type: 'security', title, body, tag: `hybrix-sec-${type}`, url: '/', ttl: 6 * 3600 }).catch(() => ({ sent: 0 }));
        return r.sent || 0;
    };

    return {
        settings,
        async setSettings(s) {
            const c = cleanSecurity(s);
            await store.setMeta('security_alerts', JSON.stringify(c));
            cfg = c;
            cfgAt = now();
            return c;
        },
        alert,
        /** A failed (or blocked) sign-in. */
        async onLoginFailed(ip, user) {
            const t = now();
            failed.push({ at: t, ip, user: String(user ?? '').slice(0, 40) });
            while (failed.length && t - failed[0].at > 15 * MIN) failed.shift();
            const c = await settings();
            if (failed.length < c.failedThreshold) return 0;
            const ips = new Set(failed.map((f) => f.ip));
            const users = [...new Set(failed.map((f) => f.user))].slice(0, 3).map((u) => `“${u}”`);
            return alert('failed', `${failed.length} failed sign-ins in 15 min`, `As ${users.join(', ')} from ${ips.size} ${ips.size === 1 ? 'address' : 'addresses'}${ips.size === 1 ? ` (${[...ips][0]})` : ''}. Each address is locked for 10 min after 8 tries.`);
        },
        /** Navin or Amit signed in: alert when it's from an address not seen before. */
        async onAdminLogin(kind, ip) {
            if (!ip) return 0;
            let known = {};
            try {
                known = JSON.parse((await store.getMeta('admin_ips')) || '{}') || {};
            } catch {
                known = {};
            }
            const list = Array.isArray(known[kind]) ? known[kind] : [];
            const seen = list.includes(ip);
            known[kind] = [ip, ...list.filter((x) => x !== ip)].slice(0, 20);
            await store.setMeta('admin_ips', JSON.stringify(known));
            const c = await settings();
            if (seen || !list.length || !c.newAddress) return 0; // the very first sign-in just records the address
            const who = kind === 'tech' ? 'The technical admin' : 'The coach (Navin)';
            return alert(`newip:${kind}:${ip}`, 'Admin sign-in from a new address', `${who} signed in from ${ip}. If this wasn't expected, change the password.`, 0);
        },
        /** A request ended in a server error. */
        async onServerError() {
            const t = now();
            errors.push(t);
            while (errors.length && t - errors[0] > 10 * MIN) errors.shift();
            const c = await settings();
            if (!c.serverErrors || errors.length < 10) return 0;
            return alert('errors', `${errors.length} server errors in 10 min`, 'Requests are failing. Check Settings > Performance and the server logs.');
        },
        /** Every minute (not on Vercel). */
        async tick() {
            const c = await settings();
            if (!c.on) return 0;
            const t = now();
            const ist = new Date(t + IST);
            const today = ist.toISOString().slice(0, 10);
            const sent = await daily();
            let n = 0;
            let dirty = false;
            // Backup overdue: once a day from 10:00
            if (c.backupDays > 0 && ist.getUTCHours() >= 10 && !sent.has(`backup:${today}`)) {
                sent.set(`backup:${today}`, t);
                dirty = true;
                const last = (await store.auditList({ limit: 1000, since: new Date(t - 60 * 864e5).toISOString() })).find((x) => x.action === 'export');
                const days = last ? Math.floor((t - Date.parse(last.at)) / 864e5) : null;
                if (days === null || days >= c.backupDays)
                    n += await alert('backup', 'Backup overdue', days === null ? 'No backup in the last 60 days. Download one from Settings > Data.' : `The last backup was ${days} days ago. Download one from Settings > Data.`, 0);
            }
            // Relay budget: once a day
            if (c.budget && usage && !sent.has(`budget:${today}`)) {
                const e = await usage.effective().catch(() => null);
                if (e && e.budgetGB && (e.usedGB ?? 0) >= 1 && ((e.usedGB ?? 0) > 0.8 * e.budgetGB || (e.projectedGB ?? 0) > e.budgetGB)) {
                    sent.set(`budget:${today}`, t);
                    dirty = true;
                    n += await alert('budget', 'Video relay budget almost used', `${e.usedGB} GB of ${e.budgetGB} GB used this month, heading for about ${e.projectedGB} GB.${e.mode === 'smart' ? ' Relayed calls are being lowered in quality.' : ' Consider Smart mode in Settings > Video quality.'}`, 0);
                }
            }
            // Maintenance left on with no end time
            if (c.maintenanceHours > 0 && maintenance) {
                const m = await maintenance();
                if (m?.on && !m.endsAt && m.setAt && t - Date.parse(m.setAt) > c.maintenanceHours * 3600e3 && !sent.has(`maint:${m.setAt}`)) {
                    sent.set(`maint:${m.setAt}`, t);
                    dirty = true;
                    n += await alert('maint', 'Maintenance mode is still on', `It has been on for over ${c.maintenanceHours} h with no end time, so clients can't use Vinner. Turn it off in Settings > System.`, 0);
                }
            }
            if (dirty) await saveDaily();
            return n;
        },
        start() {
            if (serverless) return;
            const timer = setInterval(() => void this.tick().catch((e) => log.warn?.('[vinner] security check:', e?.message ?? e)), 60000);
            timer.unref?.();
        },
        serverless,
    };
}
