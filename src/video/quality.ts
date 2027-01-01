// Smart video quality. Every call device follows the same rules, set on Settings > Video quality:
// - Direct calls (most of them) cost nothing, so they keep the best quality allowed.
// - Calls through the TURN relay are stepped down when this month's relay traffic is heading past the budget.
// - Nobody is sent more pixels than their screen shows: a small tile in Navin's grid gets a small picture,
//   and a hidden tab or minimised call gets a tiny one.
// - Phones on data saver send less.
// It also queues the call statistics each device measures and sends them to the server for Settings > Usage.
import { API_URL } from '../cloud/config';
import { getToken } from '../cloud/api';

export type Level = '720p' | '540p' | '480p' | '360p' | '240p';
export const LEVELS: Record<Level | '180p', { h: number; kbps: number; fps: number }> = {
    '720p': { h: 720, kbps: 1200, fps: 30 },
    '540p': { h: 540, kbps: 800, fps: 30 },
    '480p': { h: 480, kbps: 600, fps: 25 },
    '360p': { h: 360, kbps: 350, fps: 24 },
    '240p': { h: 240, kbps: 200, fps: 20 },
    '180p': { h: 180, kbps: 120, fps: 15 },
};
export const LEVEL_NAMES: Record<Level, string> = { '720p': 'HD 720p', '540p': '540p', '480p': 'SD 480p', '360p': '360p', '240p': 'Low 240p' };
const ORDER: Array<Level | '180p'> = ['180p', '240p', '360p', '480p', '540p', '720p'];

/** GB per hour one way at a level's full bitrate (video plus about 50 kbit/s of audio). */
export const gbPerHour = (l: Level) => ((LEVELS[l].kbps + 50) * 1000 * 3600) / 8 / 1e9;

export interface VideoPolicy {
    mode: 'smart' | 'best' | 'saver';
    budgetGB: number;
    maxLevel: Level;
    tileAware: boolean;
    hiddenLow: boolean;
    updatedAt?: string;
    updatedBy?: string;
}
export interface EffectiveQuality {
    direct: Level;
    relay: Level;
    tileAware: boolean;
    hiddenLow: boolean;
    mode?: VideoPolicy['mode'];
    budgetGB?: number;
    usedGB?: number;
    projectedGB?: number;
    reason: string;
}
export const DEFAULT_POLICY: VideoPolicy = { mode: 'smart', budgetGB: 900, maxLevel: '720p', tileAware: true, hiddenLow: true };

const LOCAL_KEY = 'vinner-video-policy';
/** Without the server (demo mode) the rules are kept in this browser. */
export const localPolicy = (): VideoPolicy => {
    try {
        return { ...DEFAULT_POLICY, ...(JSON.parse(window.localStorage.getItem(LOCAL_KEY) ?? 'null') ?? {}) };
    } catch {
        return DEFAULT_POLICY;
    }
};
export const saveLocalPolicy = (p: VideoPolicy) => {
    try {
        window.localStorage.setItem(LOCAL_KEY, JSON.stringify(p));
    } catch {
        // fine
    }
    fromServer = null;
};
const lower = (a: Level, b: Level): Level => (ORDER.indexOf(a) <= ORDER.indexOf(b) ? a : b);
export const fromPolicy = (p: VideoPolicy): EffectiveQuality =>
    p.mode === 'best'
        ? { direct: p.maxLevel, relay: p.maxLevel, tileAware: p.tileAware, hiddenLow: p.hiddenLow, reason: 'Best quality on every call.' }
        : p.mode === 'saver'
          ? { direct: lower('480p', p.maxLevel), relay: lower('360p', p.maxLevel), tileAware: p.tileAware, hiddenLow: p.hiddenLow, reason: 'Data saver on every call.' }
          : { direct: p.maxLevel, relay: p.maxLevel, tileAware: p.tileAware, hiddenLow: p.hiddenLow, reason: 'No server here, so the relay budget is not checked.' };

let fromServer: EffectiveQuality | null = null;
/** Called with the rules the server sends along with the call servers. */
export const setServerQuality = (q: unknown) => {
    const v = q as EffectiveQuality | null;
    if (v && LEVELS[v.direct] && LEVELS[v.relay]) fromServer = v;
};
export const currentQuality = (): EffectiveQuality => fromServer ?? fromPolicy(localPolicy());

const saveData = () => {
    const c = (navigator as unknown as { connection?: { saveData?: boolean } }).connection;
    return !!c?.saveData;
};

/** What to send on one call right now. */
export const targetFor = (o: { relayed: boolean; viewH: number | null; viewVisible: boolean; groupCap: number | null }) => {
    const q = currentQuality();
    let level: Level | '180p' = o.relayed ? q.relay : q.direct;
    if (saveData()) level = ORDER.indexOf(level) > ORDER.indexOf('360p') ? '360p' : level;
    let why = o.relayed ? 'relay' : 'direct';
    if (q.hiddenLow && !o.viewVisible) {
        level = '180p';
        why = 'not on screen';
    } else if (q.tileAware && o.viewH && o.viewH > 0) {
        // the smallest level that still fills the picture as it is shown
        const fit = ORDER.find((l) => LEVELS[l].h >= o.viewH! * 0.9) ?? '720p';
        if (ORDER.indexOf(fit) < ORDER.indexOf(level)) {
            level = fit;
            why = 'small on screen';
        }
    }
    const l = LEVELS[level];
    const bps = Math.min(l.kbps * 1000, o.groupCap ?? Infinity);
    return { level, h: l.h, fps: l.fps, bps, why };
};

// ---- Usage reports (Settings > Usage) ----
export interface UsageReport {
    room: string;
    sec: number;
    relay: boolean;
    relayIn: number;
    relayOut: number;
    directIn: number;
    directOut: number;
    hOut: number;
    hIn: number;
    fpsIn: number;
    kbpsOut: number;
    loss: number;
    rtt: number;
    level?: string;
    final?: boolean;
}
let queue: UsageReport[] = [];
let timer: number | undefined;
const send = (keepalive = false) => {
    const token = getToken();
    if (!queue.length || !token) {
        if (!token) queue = []; // demo mode: nothing to report to
        return;
    }
    const reports = queue.splice(0, 50);
    void fetch(`${API_URL}/api/usage/call`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', authorization: `Bearer ${token}` },
        body: JSON.stringify({ reports }),
        keepalive,
    })
        .then((r) => {
            if (!r.ok && r.status >= 500) queue.unshift(...reports);
        })
        .catch(() => {
            if (queue.length < 200) queue.unshift(...reports);
        });
};
export const queueUsage = (r: UsageReport) => {
    if (r.sec <= 0 && !r.relayIn && !r.directIn) return;
    queue.push(r);
    if (r.final) send(true);
    if (timer === undefined) {
        timer = window.setInterval(() => send(), 60000);
        window.addEventListener('pagehide', () => send(true));
    }
};
