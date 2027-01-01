// Web Push for call alerts: the server sends a notification to a client's phone or laptop when Navin
// starts a session with them, even when Vinner is closed or the phone is locked.
// Uses the "web-push" package (VAPID). Keys come from VINNER_VAPID_PUBLIC_KEY / VINNER_VAPID_PRIVATE_KEY,
// or are created once and kept in the database. Subscriptions are kept in hx_meta ("push_subs"), one per
// browser (endpoint), so a phone signed in by another client moves to that client.
let cached = null;
const loadLib = async () => {
    if (cached !== null) return cached;
    try {
        cached = (await import('web-push')).default;
    } catch {
        cached = false;
    }
    return cached;
};

const MAX_PER_USER = 6;
const okSub = (s) =>
    s &&
    typeof s.endpoint === 'string' &&
    /^https:\/\//.test(s.endpoint) &&
    s.endpoint.length <= 1200 &&
    typeof s.keys?.p256dh === 'string' &&
    typeof s.keys?.auth === 'string' &&
    s.keys.p256dh.length <= 200 &&
    s.keys.auth.length <= 100;

/** @param {{ store: any, env?: Record<string,string>, log?: any, lib?: any }} o  lib is for tests */
export function createPush({ store, env = {}, log = console, lib }) {
    let ready = null;
    let missingWarned = false;
    const init = async () => {
        const wp = lib ?? (await loadLib());
        if (!wp) {
            if (!missingWarned) log.warn?.('[vinner] Call alerts are off: the "web-push" package is missing. Run npm install.');
            missingWarned = true;
            return null;
        }
        let pub = env.VINNER_VAPID_PUBLIC_KEY;
        let priv = env.VINNER_VAPID_PRIVATE_KEY;
        if (!pub || !priv) {
            pub = await store.getMeta('vapid_public');
            priv = await store.getMeta('vapid_private');
            if (!pub || !priv) {
                const k = wp.generateVAPIDKeys();
                pub = k.publicKey;
                priv = k.privateKey;
                await store.setMeta('vapid_public', pub);
                await store.setMeta('vapid_private', priv);
            }
        }
        wp.setVapidDetails(env.VINNER_VAPID_SUBJECT || (env.OFFICIAL_EMAIL ? 'mailto:' + env.OFFICIAL_EMAIL : 'mailto:admin@vinner.club'), pub, priv);
        return { wp, pub };
    };
    const get = () =>
        (ready ??= init().catch((e) => {
            log.error?.('[vinner] Could not set up call alerts:', e?.message ?? e);
            ready = null;
            return null;
        }));
    const load = async () => {
        try {
            const m = JSON.parse((await store.getMeta('push_subs')) ?? '{}');
            return m && typeof m === 'object' ? m : {};
        } catch {
            return {};
        }
    };
    const save = (m) => store.setMeta('push_subs', JSON.stringify(m));

    return {
        async publicKey() {
            return (await get())?.pub ?? null;
        },
        async subscribe(user, sub) {
            if (!okSub(sub)) return false;
            const m = await load();
            m[sub.endpoint] = { user, sub: { endpoint: sub.endpoint, keys: { p256dh: sub.keys.p256dh, auth: sub.keys.auth } }, at: Date.now() };
            const mine = Object.entries(m)
                .filter(([, v]) => v.user === user)
                .sort((a, b) => b[1].at - a[1].at);
            for (const [k] of mine.slice(MAX_PER_USER)) delete m[k];
            await save(m);
            return true;
        },
        async unsubscribe(endpoint) {
            const m = await load();
            if (!m[endpoint]) return false;
            delete m[endpoint];
            await save(m);
            return true;
        },
        async devices(user) {
            return Object.values(await load()).filter((v) => v.user === user).length;
        },
        /** Send to every browser this user turned alerts on in. Dead subscriptions are removed. */
        async send(user, payload) {
            const p = await get();
            if (!p) return { sent: 0, devices: 0, off: true };
            const subs = Object.values(await load()).filter((v) => v.user === user);
            const gone = [];
            let sent = 0;
            await Promise.all(
                subs.map(async (s) => {
                    try {
                        await p.wp.sendNotification(s.sub, JSON.stringify(payload), { TTL: payload.ttl ?? 120, urgency: payload.type === 'call' || payload.type === 'security' ? 'high' : 'normal', ...(payload.type === 'call' ? { topic: 'vinnercall' } : {}) });
                        sent += 1;
                    } catch (e) {
                        if (e?.statusCode === 404 || e?.statusCode === 410) gone.push(s.sub.endpoint);
                        else log.warn?.('[vinner] call alert failed:', e?.statusCode ?? '', e?.body ?? e?.message ?? e);
                    }
                }),
            );
            if (gone.length) {
                const m = await load();
                for (const g of gone) delete m[g];
                await save(m);
            }
            return { sent, devices: subs.length };
        },
    };
}
