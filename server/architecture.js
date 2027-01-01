// Live status for the System design diagram (technical admin only). Each check returns { state, detail }.
// state: ok | warn | down | off (not configured) | unknown (no check exists). Details are fixed text:
// no env values, tokens, hosts or error bodies are ever returned.
import { createSmtp } from './smtp.js';
import { turnProvider } from './turn.js';
const timed = async (fn, ms = 4000) => {
    let timer;
    try {
        return await Promise.race([fn(), new Promise((_, rej) => (timer = setTimeout(() => rej(new Error('timeout')), ms)))]);
    } finally {
        clearTimeout(timer);
    }
};
/** One entry per service id used in src/components/architectureData.ts. A service without an entry shows as unknown. */
const CHECKS = {
    api: async () => ({ state: 'ok', detail: 'Answering this request' }),
    vercel: async ({ env }) => (env.VERCEL ? { state: 'ok', detail: 'Running on Vercel' } : { state: 'unknown', detail: 'Not running on Vercel here' }),
    neon: async ({ store }) => {
        const t = Date.now();
        try {
            await timed(() => store.rev());
            const ms = Date.now() - t;
            const label = store.kind === 'neon' ? 'Neon Postgres' : store.kind === 'postgres' ? 'Postgres' : 'File on the server (not Neon)';
            return { state: store.kind === 'file' ? 'warn' : 'ok', detail: `${label} answered in ${ms} ms`, ms };
        } catch {
            return { state: 'down', detail: 'The database did not answer' };
        }
    },
    github: async ({ env, apps }) => {
        if (!(env.VINNER_GITHUB_REPO && env.VINNER_GITHUB_TOKEN)) return { state: 'off', detail: 'Repository or token not configured' };
        try {
            const c = await timed(() => apps.connection(false), 8000);
            return c.ok ? { state: 'ok', detail: 'Repository and build workflow reachable' } : { state: 'down', detail: 'Configured, but GitHub or the workflow is not reachable' };
        } catch {
            return { state: 'down', detail: 'Configured, but GitHub did not answer' };
        }
    },
    email: async ({ env }) => {
        const smtp = createSmtp(env, { info() { } });
        if (!smtp.configured) return { state: 'off', detail: 'Not configured (SMTP_HOST, SMTP_USER or SMTP_PASS is not set)' };
        try {
            await timed(() => smtp.verify(), 8000);
            return { state: 'ok', detail: 'SMTP server accepted the login' };
        } catch {
            return { state: 'down', detail: 'Configured, but the SMTP server did not accept the login' };
        }
    },
    signaling: async ({ store }) => {
        try {
            await timed(() => store.rev());
            return { state: 'ok', detail: 'Signaling messages go through the database' };
        } catch {
            return { state: 'down', detail: 'Signaling needs the database, which did not answer' };
        }
    },
    webrtc: async ({ env }) => (turnProvider(env) === 'None' ? { state: 'warn', detail: 'STUN only. Some networks may fail without a relay' } : { state: 'unknown', detail: 'Relay is configured, media itself is not checked' }),
    apps: async ({ apps }) => {
        try {
            const b = (await apps.builds())[0];
            return b ? { state: b.status === 'failed' ? 'warn' : 'ok', detail: `Latest build ${b.status}` } : { state: 'unknown', detail: 'No builds yet' };
        } catch {
            return { state: 'unknown', detail: 'Could not read the build list' };
        }
    },
};
export async function architectureStatus(ctx) {
    const out = {};
    await Promise.all(
        Object.entries(CHECKS).map(async ([id, fn]) => {
            try {
                out[id] = await fn(ctx);
            } catch {
                out[id] = { state: 'unknown', detail: 'Check failed' };
            }
        }),
    );
    return { at: new Date().toISOString(), services: out };
}
