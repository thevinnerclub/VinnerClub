// Sign-in for the portal (front-end only for now).
// - Admin: one static login from .env.local (VITE_ADMIN_USERNAME / VITE_ADMIN_PASSWORD), with defaults below.
// - Clients: a username and password Navin creates on the Clients page. Only a salted hash is stored.
// - A sign-in lasts 30 days on that device and is renewed every time the app opens.
// Important: without a backend this keeps people out of the wrong screens, but it is not real security.
// The admin password is built into the app's JavaScript, and client logins live in this browser's storage.
import type { AppState } from './data';

export interface ClientLogin {
    username: string;
    salt: string;
    hash: string;
    /** Goes up on every password change, which signs the client out everywhere. */
    version: number;
    updatedAt: string;
}

export interface AuthSession {
    kind: 'admin' | 'client' | 'tech';
    clientId?: string;
    /** Ties the session to the current password; a changed password ends it. */
    ver: string;
    issuedAt: number;
    expiresAt: number;
}

/** Navin (coach, 'admin') and Amit (technical admin, 'tech') are both admins; Navin is the higher one. */
export const isAdminAuth = (s: { kind: string } | null | undefined) => s?.kind === 'admin' || s?.kind === 'tech';
/** Amit, the technical admin. */
export const isTechAuth = (s: { kind: string } | null | undefined) => s?.kind === 'tech';
/** Navin, the coach and top admin. */
export const isCoachAdmin = (s: { kind: string } | null | undefined) => s?.kind === 'admin';

export const SESSION_DAYS = 30;
const DAY = 864e5;
const AUTH_KEY = 'vinner-auth';
const ROUNDS = 1000;

const env = import.meta.env;
export const ADMIN = {
    username: (env.VITE_ADMIN_USERNAME || 'navin').trim().toLowerCase(),
    password: env.VITE_ADMIN_PASSWORD || 'Vinner@2026',
};
/** Amit: the technical admin, the highest admin level. Roles and every technical page. */
export const TECH = {
    username: (env.VITE_TECH_USERNAME || 'amit').trim().toLowerCase(),
    password: env.VITE_TECH_PASSWORD || 'Amit@2026',
};
/** Password given to the demo clients. Replace these logins before real clients use the portal. */
export const DEMO_PASSWORD = 'vinner123';

// ---- SHA-256 (plain JavaScript, so it also works on http pages where crypto.subtle is missing) ----
const K = new Uint32Array([
    0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5, 0xd807aa98, 0x12835b01, 0x243185be,
    0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174, 0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa,
    0x5cb0a9dc, 0x76f988da, 0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967, 0x27b70a85,
    0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85, 0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3,
    0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070, 0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f,
    0x682e6ff3, 0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
]);

export const sha256 = (msg: string): string => {
    const bytes = new TextEncoder().encode(msg);
    const l = bytes.length;
    const n = ((l + 9 + 63) >> 6) << 6;
    const buf = new Uint8Array(n);
    buf.set(bytes);
    buf[l] = 0x80;
    const dv = new DataView(buf.buffer);
    const bits = l * 8;
    dv.setUint32(n - 4, bits >>> 0);
    dv.setUint32(n - 8, Math.floor(bits / 0x100000000));
    const H = new Uint32Array([0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19]);
    const W = new Uint32Array(64);
    for (let o = 0; o < n; o += 64) {
        for (let i = 0; i < 16; i++) W[i] = dv.getUint32(o + i * 4);
        for (let i = 16; i < 64; i++) {
            const x = W[i - 15];
            const y = W[i - 2];
            const s0 = ((x >>> 7) | (x << 25)) ^ ((x >>> 18) | (x << 14)) ^ (x >>> 3);
            const s1 = ((y >>> 17) | (y << 15)) ^ ((y >>> 19) | (y << 13)) ^ (y >>> 10);
            W[i] = (W[i - 16] + s0 + W[i - 7] + s1) >>> 0;
        }
        let a = H[0], b = H[1], c = H[2], d = H[3], e = H[4], f = H[5], g = H[6], h = H[7];
        for (let i = 0; i < 64; i++) {
            const S1 = ((e >>> 6) | (e << 26)) ^ ((e >>> 11) | (e << 21)) ^ ((e >>> 25) | (e << 7));
            const ch = (e & f) ^ (~e & g);
            const t1 = (h + S1 + ch + K[i] + W[i]) >>> 0;
            const S0 = ((a >>> 2) | (a << 30)) ^ ((a >>> 13) | (a << 19)) ^ ((a >>> 22) | (a << 10));
            const mj = (a & b) ^ (a & c) ^ (b & c);
            const t2 = (S0 + mj) >>> 0;
            h = g;
            g = f;
            f = e;
            e = (d + t1) >>> 0;
            d = c;
            c = b;
            b = a;
            a = (t1 + t2) >>> 0;
        }
        H[0] += a; H[1] += b; H[2] += c; H[3] += d; H[4] += e; H[5] += f; H[6] += g; H[7] += h;
    }
    return Array.from(H, (v) => v.toString(16).padStart(8, '0')).join('');
};

const randomHex = (bytes = 16) => {
    try {
        const a = new Uint8Array(bytes);
        crypto.getRandomValues(a);
        return Array.from(a, (b) => b.toString(16).padStart(2, '0')).join('');
    } catch {
        return Array.from({ length: bytes * 2 }, () => Math.floor(Math.random() * 16).toString(16)).join('');
    }
};

const hashPassword = (salt: string, password: string) => {
    let v = `${salt}:${password}`;
    for (let i = 0; i < ROUNDS; i++) v = sha256(`${salt}:${v}`);
    return v;
};

export const makeLogin = (username: string, password: string, version = 1): ClientLogin => {
    const salt = randomHex();
    return { username: username.trim().toLowerCase(), salt, hash: hashPassword(salt, password), version, updatedAt: new Date().toISOString() };
};

const WORDS = ['squat', 'lunge', 'plank', 'sprint', 'press', 'swing', 'burpee', 'row', 'jump', 'lift', 'power', 'grit'];
export const generatePassword = () => {
    const n = parseInt(randomHex(4), 16);
    return `${WORDS[n % WORDS.length]}-${WORDS[Math.floor(n / 97) % WORDS.length]}-${1000 + (n % 9000)}`;
};

const takenNames = (state: AppState, exceptClientId?: string) =>
    new Set([ADMIN.username, ...state.clients.filter((c) => c.id !== exceptClientId && c.login).map((c) => c.login!.username)]);

/** A first-name username, made unique (priya, priya2...). */
export const usernameFor = (name: string, state: AppState, exceptClientId?: string) => {
    const base = name.split(/\s+/)[0].toLowerCase().replace(/[^a-z0-9]/g, '') || 'client';
    const taken = takenNames(state, exceptClientId);
    let u = base.length >= 3 ? base : `${base}fit`;
    for (let i = 2; taken.has(u); i++) u = `${base}${i}`;
    return u;
};

export const usernameError = (u: string, state: AppState, clientId: string): string | null => {
    if (!/^[a-z0-9._@-]{3,40}$/.test(u)) return 'Use 3 to 40 letters, numbers, dots, dashes or @, with no spaces.';
    if (u === ADMIN.username) return 'That username belongs to the admin.';
    const other = state.clients.find(
        (c) => c.id !== clientId && (c.login?.username === u || (!!c.email && c.email.trim().toLowerCase() === u)),
    );
    return other ? `That username is already used by ${other.name}.` : null;
};

const adminVer = () => sha256(`admin:${ADMIN.username}:${ADMIN.password}`).slice(0, 20);
const techVer = () => sha256(`tech:${TECH.username}:${TECH.password}`).slice(0, 20);
const clientVer = (l: ClientLogin) => `${l.version}:${l.hash.slice(0, 16)}`;
const digits = (s: string) => s.replace(/\D/g, '');

/** Check a username (or the client's email or mobile number) and password. */
export const checkLogin = (state: AppState, username: string, password: string): { session: AuthSession } | { error: string } => {
    const u = username.trim().toLowerCase();
    const now = Date.now();
    const session = (kind: AuthSession['kind'], ver: string, clientId?: string): { session: AuthSession } => ({
        session: { kind, clientId, ver, issuedAt: now, expiresAt: now + SESSION_DAYS * DAY },
    });
    if (u === TECH.username && u !== ADMIN.username) return password === TECH.password ? session('tech', techVer()) : { error: 'Wrong username or password.' };
    if (u === ADMIN.username || (!!state.trainer.email && u === state.trainer.email.trim().toLowerCase())) {
        return password === ADMIN.password ? session('admin', adminVer()) : { error: 'Wrong username or password.' };
    }
    const d = digits(u);
    const client = state.clients.find(
        (c) =>
            c.login?.username === u ||
            (!!c.email && c.email.trim().toLowerCase() === u) ||
            (d.length >= 10 && digits(c.phone).slice(-10) === d.slice(-10)),
    );
    if (!client) return { error: 'Wrong username or password.' };
    if (!client.login) return { error: `There's no login for this account yet. Ask ${state.trainer.name} to create one.` };
    if (hashPassword(client.login.salt, password) !== client.login.hash) return { error: 'Wrong username or password.' };
    return session('client', clientVer(client.login), client.id);
};

/** The session if it is still good: not expired, and the password has not changed since. */
export const validSession = (s: AuthSession | null, state: AppState, now = Date.now()): AuthSession | null => {
    if (!s || !(s.expiresAt > now)) return null;
    if (s.kind === 'admin') return s.ver === adminVer() ? s : null;
    if (s.kind === 'tech') return s.ver === techVer() ? s : null;
    const c = state.clients.find((x) => x.id === s.clientId);
    return c?.login && clientVer(c.login) === s.ver ? s : null;
};

export const renewSession = (s: AuthSession): AuthSession => ({ ...s, expiresAt: Date.now() + SESSION_DAYS * DAY });

export const loadSession = (): AuthSession | null => {
    try {
        const raw = window.localStorage.getItem(AUTH_KEY);
        const s = raw ? (JSON.parse(raw) as AuthSession) : null;
        return s && (s.kind === 'admin' || s.kind === 'client' || s.kind === 'tech') && typeof s.expiresAt === 'number' ? s : null;
    } catch {
        return null;
    }
};

export const saveSession = (s: AuthSession) => {
    try {
        window.localStorage.setItem(AUTH_KEY, JSON.stringify(s));
    } catch {
        // storage unavailable: the sign-in lasts for this visit only
    }
};

export const clearSession = () => {
    try {
        window.localStorage.removeItem(AUTH_KEY);
    } catch {
        // nothing to clear
    }
};

export const AUTH_STORAGE_KEY = AUTH_KEY;
