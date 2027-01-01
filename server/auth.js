// Sign-in for the API: the admin from server environment variables, clients by the salted password hash Navin
// creates for them (the same scheme the app uses). Sessions are signed tokens that last 30 days and are
// renewed on use; changing a password (or the admin password) ends every session made with the old one.
import crypto from 'node:crypto';

export const SESSION_DAYS = 30;
const DAY = 864e5;
const ROUNDS = 1000;

const sha256 = (s) => crypto.createHash('sha256').update(s, 'utf8').digest('hex');
export const hashPassword = (salt, password) => {
    let v = `${salt}:${password}`;
    for (let i = 0; i < ROUNDS; i++) v = sha256(`${salt}:${v}`);
    return v;
};
export const same = (a, b) => {
    const x = Buffer.from(String(a));
    const y = Buffer.from(String(b));
    return x.length === y.length && crypto.timingSafeEqual(x, y);
};

export const adminFrom = (env) => ({
    username: String(env.VINNER_ADMIN_USERNAME || env.VITE_ADMIN_USERNAME || 'navin').trim().toLowerCase(),
    password: String(env.VINNER_ADMIN_PASSWORD || env.VITE_ADMIN_PASSWORD || 'Vinner@2026'),
});
/** Amit: the technical admin, the highest admin level (roles and every technical page). */
export const techFrom = (env) => ({
    username: String(env.VINNER_TECH_USERNAME || env.VITE_TECH_USERNAME || 'amit').trim().toLowerCase(),
    password: String(env.VINNER_TECH_PASSWORD || env.VITE_TECH_PASSWORD || 'Amit@2026'),
});
/** Production (Vercel production, or NODE_ENV=production) must not run with the published default passwords. */
export const isProduction = (env) => env.VERCEL_ENV === 'production' || env.NODE_ENV === 'production';
export const defaultPasswordsInUse = (env) => {
    const out = [];
    if (adminFrom(env).password === 'Vinner@2026') out.push('VINNER_ADMIN_PASSWORD');
    if (techFrom(env).password === 'Amit@2026') out.push('VINNER_TECH_PASSWORD');
    return out;
};
/** Session version of a password saved in the database: changes with every new password. */
export const overrideVer = (kind, user, ov) => sha256(`${kind}:${user}:ov:${ov.version}:${ov.hash}`).slice(0, 20);
export const techVer = (tech, ov) => (ov ? overrideVer('tech', tech.username, ov) : sha256(`tech:${tech.username}:${tech.password}`).slice(0, 20));
export const adminVer = (admin, ov) => (ov ? overrideVer('admin', admin.username, ov) : sha256(`admin:${admin.username}:${admin.password}`).slice(0, 20));
export const clientVer = (login) => `${login.version}:${String(login.hash).slice(0, 16)}`;

const b64 = (s) => Buffer.from(s).toString('base64url');
const unb64 = (s) => Buffer.from(s, 'base64url').toString('utf8');
export const signToken = (secret, payload) => {
    const body = b64(JSON.stringify(payload));
    const sig = crypto.createHmac('sha256', secret).update(body).digest('base64url');
    return `${body}.${sig}`;
};
export const readToken = (secret, token) => {
    if (typeof token !== 'string' || token.length > 2000) return null;
    const [body, sig] = token.split('.');
    if (!body || !sig) return null;
    const want = crypto.createHmac('sha256', secret).update(body).digest('base64url');
    if (!same(sig, want)) return null;
    try {
        const p = JSON.parse(unb64(body));
        return p && typeof p.exp === 'number' && p.exp > Date.now() ? p : null;
    } catch {
        return null;
    }
};
// ---- Cookie: the same signed token also travels in an HttpOnly cookie, so a browser that lost its saved token
// (cleared storage, a home-screen app) is still signed in. `vinner_in` is a non-secret marker the page can read,
// so it only asks the server about a cookie session when one may exist.
export const COOKIE_NAME = 'vinner_session';
export const MARK_NAME = 'vinner_in';
/** A token this old (time since it was last issued) is renewed by the next request. */
export const RENEW_AFTER_MS = DAY;
export const parseCookies = (header) => {
    const out = {};
    for (const part of String(header ?? '').split(';')) {
        const i = part.indexOf('=');
        if (i > 0) out[part.slice(0, i).trim()] = part.slice(i + 1).trim();
    }
    return out;
};
const cookie = (name, value, { secure, httpOnly, maxAge }) =>
    `${name}=${value}; Path=/; SameSite=Lax${httpOnly ? '; HttpOnly' : ''}${secure ? '; Secure' : ''}${maxAge === undefined ? '' : `; Max-Age=${maxAge}; Expires=${new Date(maxAge > 0 ? Date.now() + maxAge * 1000 : 0).toUTCString()}`}`;
/** Set-Cookie lines for a session. remember=false gives a browser-session cookie (gone when the browser closes). */
export const sessionCookies = (token, { remember = true, secure = false, maxAgeSec } = {}) => {
    const maxAge = remember ? Math.max(1, Math.floor(maxAgeSec ?? SESSION_DAYS * 86400)) : undefined;
    return [cookie(COOKIE_NAME, token, { secure, httpOnly: true, maxAge }), cookie(MARK_NAME, '1', { secure, httpOnly: false, maxAge })];
};
export const clearCookies = ({ secure = false } = {}) => [cookie(COOKIE_NAME, '', { secure, httpOnly: true, maxAge: 0 }), cookie(MARK_NAME, '', { secure, httpOnly: false, maxAge: 0 })];

/** A new session payload. days: how long it lasts (default 30); extra: more fields to sign into the token. */
export const newSession = (kind, ver, clientId, { days = SESSION_DAYS, extra = {} } = {}) => {
    const now = Date.now();
    return { k: kind, c: clientId, v: ver, iat: now, exp: now + days * DAY, ...extra };
};

const WEAK_PASSWORDS = ['password', 'passw0rd', 'vinner', 'amit', 'navin', 'qwerty', 'letmein', 'welcome', 'admin', 'iloveyou', '1234567', 'abcdef'];
/** Why a password is too weak, or '' when it is fine: 10 to 128 characters, 3 of 4 character kinds, not the username, not a common one. */
export const passwordProblem = (pw, { username = '' } = {}) => {
    const p = String(pw ?? '');
    if (p.length < 10 || p.length > 128) return 'Use a password of 10 to 128 characters.';
    const kinds = [/[a-z]/, /[A-Z]/, /\d/, /[^A-Za-z0-9]/].filter((r) => r.test(p)).length;
    if (kinds < 3) return 'Mix at least three of: lower case, upper case, numbers and symbols.';
    const low = p.toLowerCase();
    const u = String(username ?? '').trim().toLowerCase();
    if (u.length >= 3 && low.includes(u)) return 'The password must not contain the username.';
    if (WEAK_PASSWORDS.some((w) => low.includes(w))) return 'That password is too easy to guess. Pick another.';
    return '';
};

/** Does this password match? source is { override: {salt, hash} } or { envPassword }. */
export const verifySecret = (pw, source) => (source.override ? same(hashPassword(source.override.salt, pw), source.override.hash) : same(pw, source.envPassword));
/** A new login record (salted hash) for a password. */
export const newLogin = (username, password, version, extra = {}) => {
    const salt = crypto.randomBytes(16).toString('hex');
    return { username, salt, hash: hashPassword(salt, password), version, updatedAt: new Date().toISOString(), ...extra };
};

const digits = (s) => String(s ?? '').replace(/\D/g, '');

/** Find who is signing in. Returns { session } or { error }. */
export const checkLogin = ({ admin, tech, trainer, clients, overrides = {} }, username, password) => {
    const u = String(username ?? '').trim().toLowerCase();
    const pw = String(password ?? '');
    const wrong = { error: 'Wrong username or password.' };
    if (!u || !pw) return wrong;
    if (tech && u === tech.username && u !== admin.username) return verifySecret(pw, { override: overrides.tech, envPassword: tech.password }) ? { session: newSession('tech', techVer(tech, overrides.tech)) } : wrong;
    if (u === admin.username || (trainer?.email && u === String(trainer.email).trim().toLowerCase())) {
        return verifySecret(pw, { override: overrides.admin, envPassword: admin.password }) ? { session: newSession('admin', adminVer(admin, overrides.admin)) } : wrong;
    }
    const d = digits(u);
    const c = clients.find(
        (x) => x.login?.username === u || (x.email && String(x.email).trim().toLowerCase() === u) || (d.length >= 10 && digits(x.phone).slice(-10) === d.slice(-10)),
    );
    if (!c) return wrong;
    if (!c.login || !c.login.hash) return { error: `There's no login for this account yet. Ask ${trainer?.name || 'your coach'} to create one.` };
    if (!same(hashPassword(c.login.salt, pw), c.login.hash)) return wrong;
    return { session: newSession('client', clientVer(c.login), c.id) };
};

/** Simple brute-force guard: a key may fail 8 times in 10 minutes. */
export const limiter = (max = 8, windowMs = 10 * 60000) => {
    const hits = new Map();
    return {
        blocked(key) {
            const h = hits.get(key);
            if (!h) return 0;
            if (Date.now() - h.at > windowMs) {
                hits.delete(key);
                return 0;
            }
            return h.n >= max ? Math.ceil((h.at + windowMs - Date.now()) / 1000) : 0;
        },
        fail(key) {
            const h = hits.get(key);
            if (!h || Date.now() - h.at > windowMs) hits.set(key, { n: 1, at: Date.now() });
            else h.n += 1;
            if (hits.size > 5000) hits.clear();
        },
        clear(key) {
            hits.delete(key);
        },
    };
};

export const randomSecret = () => crypto.randomBytes(32).toString('hex');
