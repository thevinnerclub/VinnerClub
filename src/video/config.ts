// Call configuration. Override with env vars (see .env.example).
import { request } from '../cloud/api';
import { setServerQuality } from './quality';

const env = import.meta.env;

/** WebSocket address of the signaling server. Defaults to /signal on the same host. */
export const signalUrl = (): string => {
    const explicit = env.VITE_SIGNAL_URL;
    if (explicit) return explicit;
    const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    return `${proto}//${window.location.host}/signal`;
};

// STUN only helps each browser discover its public address; no media goes through it.
// TURN (our coturn server, see deploy/coturn) relays the call when the two can't connect directly,
// which is common on mobile data and office Wi-Fi. Its servers and password come from the API.
const DEFAULT_ICE: RTCIceServer[] = [{ urls: ['stun:stun.cloudflare.com:3478', 'stun:stun.l.google.com:19302'] }];

// From the server (GET /api/ice): STUN plus our TURN server with a password that expires after a few hours.
let fromServer: { servers: RTCIceServer[]; until: number; mode: string } | null = null;
let loading: Promise<void> | null = null;

/** Fetch the call servers (again when the password is close to expiring). Never throws. */
export const loadIceServers = (force = false): Promise<void> => {
    if (!force && fromServer && fromServer.until - Date.now() > 10 * 60000) return Promise.resolve();
    if (loading) return loading;
    loading = request<{ iceServers: RTCIceServer[]; ttl: number; mode: string; video?: unknown }>('/api/ice', { timeout: 5000 })
        .then((r) => {
            setServerQuality(r.video);
            if (Array.isArray(r.iceServers) && r.iceServers.length) fromServer = { servers: r.iceServers, until: Date.now() + r.ttl * 1000, mode: r.mode };
        })
        .catch(() => undefined) // no API (demo mode) or offline: the defaults below
        .finally(() => {
            loading = null;
        });
    return loading;
};
/** 'turn' when calls can fall back to our relay server, else 'stun-only'. */
export const iceMode = () => (fromServer && fromServer.until > Date.now() ? fromServer.mode : env.VITE_ICE_SERVERS ? 'env' : 'stun-only');

export const iceServers = (): RTCIceServer[] => {
    if (fromServer && fromServer.until > Date.now()) return fromServer.servers;
    const raw = env.VITE_ICE_SERVERS;
    if (raw) {
        try {
            const parsed = JSON.parse(raw) as RTCIceServer[];
            if (Array.isArray(parsed) && parsed.length) return parsed;
        } catch {
            console.warn('[vinner] VITE_ICE_SERVERS is not valid JSON, using defaults');
        }
    }
    return DEFAULT_ICE;
};

/** One call room per trainer and client pair, so both devices find each other without shared data. */
export const roomFor = (trainerId: string, clientId: string) => `${trainerId}:${clientId}`;
