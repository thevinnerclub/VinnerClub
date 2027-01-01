// The admin's System page: where Vinner runs, which version, database health, call servers, alerts,
// settings that still need attention, and maintenance mode.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { signalingStats } from './signaling.js';
import { iceServersFor, turnProvider } from './turn.js';

const started = Date.now();
let pkg = { name: 'vinner-portal', version: '0.0.0' };
try {
    pkg = JSON.parse(fs.readFileSync(path.resolve(process.cwd(), 'package.json'), 'utf8'));
} catch {
    // fine
}

/** The commit being run: from the host, or the local git checkout. */
const commit = () => {
    const e = process.env;
    const fromHost = e.VINNER_COMMIT || e.VERCEL_GIT_COMMIT_SHA || e.RENDER_GIT_COMMIT || e.RAILWAY_GIT_COMMIT_SHA || e.SOURCE_VERSION || '';
    if (fromHost) return { sha: fromHost.slice(0, 12), branch: e.VERCEL_GIT_COMMIT_REF || e.RENDER_GIT_BRANCH || e.RAILWAY_GIT_BRANCH || '', message: (e.VERCEL_GIT_COMMIT_MESSAGE || '').slice(0, 120) };
    try {
        const g = path.resolve(process.cwd(), '.git');
        const head = fs.readFileSync(path.join(g, 'HEAD'), 'utf8').trim();
        if (head.startsWith('ref: ')) {
            const ref = head.slice(5);
            let sha = '';
            try {
                sha = fs.readFileSync(path.join(g, ref), 'utf8').trim();
            } catch {
                const packed = fs.readFileSync(path.join(g, 'packed-refs'), 'utf8');
                sha = packed.split('\n').find((l) => l.endsWith(` ${ref}`))?.split(' ')[0] ?? '';
            }
            return { sha: sha.slice(0, 12), branch: ref.replace('refs/heads/', ''), message: '' };
        }
        return { sha: head.slice(0, 12), branch: '', message: '' };
    } catch {
        return { sha: '', branch: '', message: '' };
    }
};

const hosting = () => {
    const e = process.env;
    if (e.VERCEL) return { platform: 'Vercel', env: e.VERCEL_ENV || '', region: e.VERCEL_REGION || '', url: e.VERCEL_URL ? `https://${e.VERCEL_URL}` : '' };
    if (e.RENDER) return { platform: 'Render', env: e.RENDER_SERVICE_TYPE || '', region: e.RENDER_REGION || '', url: e.RENDER_EXTERNAL_URL || '' };
    if (e.RAILWAY_ENVIRONMENT || e.RAILWAY_PROJECT_ID) return { platform: 'Railway', env: e.RAILWAY_ENVIRONMENT || '', region: e.RAILWAY_REPLICA_REGION || '', url: e.RAILWAY_PUBLIC_DOMAIN ? `https://${e.RAILWAY_PUBLIC_DOMAIN}` : '' };
    if (e.FLY_APP_NAME) return { platform: 'Fly.io', env: e.FLY_APP_NAME, region: e.FLY_REGION || '', url: `https://${e.FLY_APP_NAME}.fly.dev` };
    const ev = e.npm_lifecycle_event || '';
    return { platform: ev.startsWith('dev') ? `This computer (npm run ${ev})` : ev === 'start' ? 'Node server (npm start)' : 'Node server', env: e.NODE_ENV || '', region: '', url: '' };
};

/** Settings worth fixing, worst first. */
const checks = (env, ice, db, push) => {
    const out = [];
    const add = (level, title, fix) => out.push({ level, title, fix });
    if (!env.VINNER_ADMIN_PASSWORD && !env.VITE_ADMIN_PASSWORD) add('bad', 'The admin password is the default one', 'Set VINNER_ADMIN_PASSWORD on the server.');
    if (!env.VINNER_TECH_PASSWORD && !env.VITE_TECH_PASSWORD) add('bad', "Amit's (technical admin) password is the default one", 'Set VINNER_TECH_PASSWORD on the server (sign-in: amit).');
    if (db.kind === 'file') add('warn', 'Data is in a file on this machine, not a database', 'Set DATABASE_URL to your Neon connection string.');
    if (!env.VINNER_TOKEN_SECRET) add('warn', 'Sign-in tokens use a secret kept in the database', 'Optional: set VINNER_TOKEN_SECRET so it stays the same if the database is replaced.');
    if (ice.mode === 'stun-only') add('warn', 'No TURN server for calls', 'Some calls fail on mobile data and office Wi-Fi. Add Cloudflare or Metered TURN keys (see DEPLOY.md).');
    if (!push) add('warn', 'Call alerts are off', 'Run npm install so the web-push package is there.');
    if (String(env.VITE_DATA_MODE || 'auto') !== 'cloud' && !hosting().platform.startsWith('This computer')) add('info', 'The app can fall back to browser-only demo mode', 'Set VITE_DATA_MODE=cloud in production.');
    return out;
};

export const MAINT_KEY = 'maintenance';
export const parseMaint = (raw) => {
    try {
        const m = JSON.parse(raw || 'null');
        return m && typeof m === 'object' ? m : null;
    } catch {
        return null;
    }
};
/** Is maintenance on right now? Scheduled windows switch on at startsAt and off at endsAt. */
export const maintActive = (m, now = Date.now()) => {
    if (!m || (!m.on && !m.startsAt)) return false;
    const start = m.startsAt ? Date.parse(m.startsAt) : 0;
    const end = m.endsAt ? Date.parse(m.endsAt) : 0;
    if (end && now >= end) return false;
    if (m.on) return true;
    return !!start && now >= start;
};

export async function systemInfo({ store, env, push, pushDevices }) {
    const t = Date.now();
    let db = { kind: store.kind, ok: true, error: '' };
    try {
        const [info, records, rev] = await Promise.all([store.info?.() ?? null, store.count(), store.rev()]);
        db = { ...db, ...(info ?? {}), records, rev, latencyMs: info?.latencyMs || Date.now() - t, quiet: store.quietStats?.() ?? null };
    } catch (e) {
        db = { ...db, ok: false, error: String(e?.message ?? e) };
    }
    const ice = await iceServersFor(env, 'system-check');
    const pubKey = await push.publicKey().catch(() => null);
    const mem = process.memoryUsage();
    return {
        app: { name: pkg.name, version: pkg.version, ...commit(), node: process.version, startedAt: new Date(started).toISOString(), uptimeSec: Math.round((Date.now() - started) / 1000) },
        hosting: { ...hosting(), hostname: os.hostname(), os: `${os.type()} ${os.release()}`, cpus: os.cpus().length, memoryMb: Math.round(mem.rss / 1048576), heapMb: Math.round(mem.heapUsed / 1048576) },
        database: db,
        calls: {
            signaling: signalingStats(),
            separateSignaling: !!env.VITE_SIGNAL_URL,
            signalUrl: env.VITE_SIGNAL_URL || '/signal (same server)',
            turnMode: ice.mode,
            turnProvider: ice.mode === 'stun-only' ? (turnProvider(env) === 'None' ? 'None' : `${turnProvider(env)} (not answering)`) : turnProvider(env),
            iceUrls: ice.iceServers.flatMap((s) => [s.urls].flat()).map(String).slice(0, 12),
        },
        alerts: { configured: !!pubKey, devices: await pushDevices().catch(() => 0) },
        checks: checks(env, ice, db, !!pubKey),
    };
}
