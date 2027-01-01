// Keeps the database quiet while nothing changes, so Neon can go to sleep even with the app open on many phones.
//
// Every change goes through this server, so it knows the latest revision. When an app asks "anything new since
// rev N?" and nothing was written since, it answers from memory instead of asking the database. The same goes for
// sign-in checks, the public coach details, settings and the health check. Anything written through the API clears
// the memory at once.
//
// As a safety net (for example a second server, or `npm run db:*` scripts writing directly), the memory is checked
// against the database every VINNER_QUIET_CHECK_SECONDS: 30 minutes on a normal server, 20 seconds on Vercel,
// where several copies of the API can run side by side.
const SETTLE_MS = 20000; // after a write, keep asking the database for a moment (slow transactions can commit late)

export function quietStore(store, env = {}) {
    if (store.__quiet) return store;
    const serverless = !!(env.VERCEL || env.AWS_LAMBDA_FUNCTION_NAME || env.NETLIFY);
    const checkMs = (Number(env.VINNER_QUIET_CHECK_SECONDS) || (serverless ? 20 : 1800)) * 1000;
    let known = -1; // latest revision we are sure of
    let knownAt = 0;
    let lastWrite = 0;
    let writing = 0;
    const memo = new Map(); // key -> { at, value }
    const stats = { since: Date.now(), checks: 0, fromMemory: 0, dbReads: 0, checkSeconds: checkMs / 1000 };

    const fresh = (at) => Date.now() - at < checkMs;
    const cached = async (key, load) => {
        const hit = memo.get(key);
        if (hit && fresh(hit.at)) return hit.value;
        stats.dbReads += 1;
        const value = await load();
        memo.set(key, { at: Date.now(), value });
        return value;
    };
    const settled = () => writing === 0 && Date.now() - lastWrite > SETTLE_MS;
    const learn = (rev) => {
        if (rev > known) known = rev;
        knownAt = Date.now();
    };

    return {
        ...store,
        __quiet: true,
        async rev() {
            if (known >= 0 && fresh(knownAt) && settled()) return known;
            stats.dbReads += 1;
            const r = await store.rev();
            known = r; // the database is the truth here, even if lower (e.g. after a restore)
            knownAt = Date.now();
            return r;
        },
        async since(rev, limit = 5000) {
            stats.checks += 1;
            if (known >= 0 && rev >= known && fresh(knownAt) && settled()) {
                stats.fromMemory += 1;
                return [];
            }
            stats.dbReads += 1;
            const list = await store.since(rev, limit);
            if (list.length < limit) learn(Math.max(rev, list.length ? list[list.length - 1].rev : 0));
            return list;
        },
        count: () => cached('count', () => store.count()),
        all: () => cached('all', () => store.all()),
        getMeta: (key) => cached(`meta:${key}`, () => store.getMeta(key)),
        /** For sign-in checks and public details only. Writes must compare with store.get, which always reads. */
        getCached: (kind, id) => cached(`rec:${kind}/${id}`, () => store.get(kind, id)),
        async bumpTries(key) {
            const n = await store.bumpTries(key);
            memo.delete(`meta:${key}`);
            return n;
        },
        async setMeta(key, value) {
            await store.setMeta(key, value);
            memo.delete(`meta:${key}`);
        },
        async putMany(list, by) {
            writing += 1;
            try {
                const rev = await store.putMany(list, by);
                learn(rev);
                return rev;
            } finally {
                writing -= 1;
                lastWrite = Date.now();
                for (const k of [...memo.keys()]) if (!k.startsWith('meta:')) memo.delete(k);
            }
        },
        quietStats: () => ({ ...stats, knownRev: known }),
    };
}
