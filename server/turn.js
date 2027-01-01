// TURN credentials for video calls (coturn "use-auth-secret", the TURN REST API scheme).
// The server and coturn share one secret; every signed-in person gets a username "<expiry>:<who>" and a password
// HMAC-SHA1(secret, username) that coturn checks on its own. They stop working at the expiry, so nothing long-lived
// ever reaches a browser, and no user list has to be kept on the TURN server.
//
//   VINNER_TURN_URLS     turn:turn.vinner.club:3478?transport=udp,turn:turn.vinner.club:3478?transport=tcp,turns:turn.vinner.club:5349?transport=tcp
//   VINNER_TURN_SECRET   same value as static-auth-secret in turnserver.conf
//   VINNER_TURN_TTL      seconds a password lasts (default 6 hours)
//   VINNER_STUN_URLS     optional, default stun:stun.cloudflare.com:3478,stun:stun.l.google.com:19302
// A managed TURN service with a fixed login works too: VINNER_TURN_USERNAME and VINNER_TURN_CREDENTIAL instead of the secret.
//
// Simplest: Metered (free Open Relay plan, 20 GB a month). Set VINNER_METERED_APP (the app name in
// <name>.metered.live) and VINNER_METERED_API_KEY. The server fetches the TURN servers and logins from Metered
// (cached 10 minutes) and passes them on; the API key never reaches a browser. Falls back to the settings above.
import crypto from 'node:crypto';

const list = (v) => String(v ?? '').split(',').map((s) => s.trim()).filter(Boolean);
const DEFAULT_STUN = ['stun:stun.cloudflare.com:3478', 'stun:stun.l.google.com:19302'];

export const turnPassword = (secret, username) => crypto.createHmac('sha1', secret).update(username).digest('base64');

/** ICE servers for one person. `who` is only a label in coturn's logs. */
export function iceFor(env, who, now = Date.now()) {
    const stun = list(env.VINNER_STUN_URLS);
    const turn = list(env.VINNER_TURN_URLS).filter((u) => /^turns?:/.test(u));
    const ttl = Math.min(Math.max(Number(env.VINNER_TURN_TTL) || 6 * 3600, 600), 7 * 86400);
    const servers = [{ urls: stun.length ? stun : DEFAULT_STUN }];
    let mode = 'stun-only';
    if (turn.length && env.VINNER_TURN_SECRET) {
        const username = `${Math.floor(now / 1000) + ttl}:${String(who).replace(/[^\w.-]/g, '').slice(0, 40) || 'user'}`;
        servers.push({ urls: turn, username, credential: turnPassword(env.VINNER_TURN_SECRET, username) });
        mode = 'turn';
    } else if (turn.length && env.VINNER_TURN_USERNAME && env.VINNER_TURN_CREDENTIAL) {
        servers.push({ urls: turn, username: env.VINNER_TURN_USERNAME, credential: env.VINNER_TURN_CREDENTIAL });
        mode = 'turn-static';
    }
    return { iceServers: servers, ttl, mode };
}

// Managed TURN services. The server fetches logins and passes them on; their keys never reach a browser.
//   Cloudflare (1,000 GB a month free, then $0.05/GB): VINNER_CLOUDFLARE_TURN_KEY_ID + VINNER_CLOUDFLARE_TURN_KEY_SECRET
//   Metered (Open Relay, 20 GB a month free):          VINNER_METERED_APP + VINNER_METERED_API_KEY
// Cloudflare is used when both are set. Answers are cached; if the service can't be reached the last good one is reused.
const cache = new Map(); // provider -> { at, servers, life }

export const turnProvider = (env) =>
    env.VINNER_CLOUDFLARE_TURN_KEY_ID && env.VINNER_CLOUDFLARE_TURN_KEY_SECRET
        ? 'Cloudflare'
        : env.VINNER_METERED_APP && env.VINNER_METERED_API_KEY
          ? 'Metered'
          : env.VINNER_TURN_SECRET
            ? 'Own coturn'
            : env.VINNER_TURN_USERNAME
              ? 'Managed TURN'
              : 'None';

const timeout = () => (typeof AbortSignal !== 'undefined' && AbortSignal.timeout ? AbortSignal.timeout(5000) : undefined);
const validList = (list) => (Array.isArray(list) ? list.filter((s) => s && (typeof s.urls === 'string' || Array.isArray(s.urls))) : []);

async function fetchCloudflare(env, fetchImpl) {
    const id = String(env.VINNER_CLOUDFLARE_TURN_KEY_ID).trim();
    if (!/^[a-f0-9]{16,64}$/i.test(id)) throw new Error('VINNER_CLOUDFLARE_TURN_KEY_ID does not look like a TURN key ID');
    const r = await fetchImpl(`https://rtc.live.cloudflare.com/v1/turn/keys/${id}/credentials/generate-ice-servers`, {
        method: 'POST',
        headers: { authorization: `Bearer ${String(env.VINNER_CLOUDFLARE_TURN_KEY_SECRET).trim()}`, 'content-type': 'application/json' },
        body: JSON.stringify({ ttl: 6 * 3600, customIdentifier: 'vinner' }),
        signal: timeout(),
    });
    const servers = validList(r.ok ? (await r.json())?.iceServers : null);
    if (!servers.length) throw new Error(`Cloudflare answered ${r.status} without servers. Check the TURN key ID and secret.`);
    return { servers, life: 60 * 60000 }; // logins last 6 h; refresh hourly
}

async function fetchMetered(env, fetchImpl) {
    const app = String(env.VINNER_METERED_APP).trim().replace(/\.metered\.live$/i, '');
    if (!/^[a-z0-9-]{1,63}$/i.test(app)) throw new Error('VINNER_METERED_APP should be just the name before .metered.live');
    const r = await fetchImpl(`https://${app}.metered.live/api/v1/turn/credentials?apiKey=${encodeURIComponent(String(env.VINNER_METERED_API_KEY).trim())}`, { signal: timeout() });
    const servers = validList(r.ok ? await r.json() : null);
    if (!servers.length) throw new Error(`Metered answered ${r.status} without servers. Check VINNER_METERED_APP and VINNER_METERED_API_KEY.`);
    return { servers, life: 10 * 60000 };
}

/** ICE servers for one person: from Cloudflare or Metered when set up, else from the settings above. Never throws. */
export async function iceServersFor(env, who, now = Date.now(), fetchImpl = globalThis.fetch) {
    const provider = turnProvider(env);
    const get = provider === 'Cloudflare' ? fetchCloudflare : provider === 'Metered' ? fetchMetered : null;
    if (get && typeof fetchImpl === 'function') {
        const ck = `${provider}:${provider === 'Cloudflare' ? env.VINNER_CLOUDFLARE_TURN_KEY_ID : env.VINNER_METERED_APP}`;
        const hit = cache.get(ck);
        if (hit && now - hit.at < hit.life) return { iceServers: hit.servers, ttl: 3600, mode: 'turn', provider };
        try {
            const { servers, life } = await get(env, fetchImpl);
            cache.set(ck, { at: now, servers, life });
            return { iceServers: servers, ttl: 3600, mode: 'turn', provider };
        } catch (e) {
            console.warn(`[vinner] ${provider} TURN:`, e?.message ?? e);
            if (hit) return { iceServers: hit.servers, ttl: 1800, mode: 'turn', provider }; // last good answer
        }
    }
    return { ...iceFor(env, who, now), provider: provider === 'Cloudflare' || provider === 'Metered' ? 'None' : provider };
}
