import type { LiveAction } from '../liveFlow';
import { getToken } from '../cloud/api';
import { API_URL } from '../cloud/config';
// Browser side of call signaling: one WebSocket per tab, shared by every call room.
export type PeerRole = 'trainer' | 'client';

export interface PeerInfo {
    peerId: string;
    role: PeerRole;
    name: string;
}

/**
 * Who the trainer is talking to, as seen by one client:
 * all = broadcast, private = 1:1 with you, away = with someone else, muted = trainer muted their mic for you.
 */
export type TalkState = 'all' | 'private' | 'away' | 'muted';

/** What the trainer is coaching right now, pushed to the client's call screen. */
export interface CallMeta {
    workout: string;
    /** Always null now: clients are not told about group classes. Kept for compatibility. */
    className: string | null;
    index: number;
    total: number;
    exercise: { name: string; sets: number; reps: string; load: string; rest: string; gif?: string; today?: string } | null;
    /** Sets the coach has ticked for this exercise, and seconds of rest left when sent. */
    progress?: { done: number; total: number; restLeft: number };
    /** Every exercise in today's workout, with sets done. */
    plan?: Array<{ name: string; sets: number; done: number }>;
    /** Length of the running rest, in seconds. */
    restFor?: number;
    /** The client has finished the last exercise. */
    finished?: boolean;
}

export interface SignalData {
    description?: RTCSessionDescriptionInit;
    candidate?: RTCIceCandidateInit;
    /** Which connection of the sender this description / candidate belongs to (new on every restart). */
    cid?: string;
    /** Which connection of the receiver it is meant for, when known. */
    to?: string;
    bye?: 'ended' | 'left';
    meta?: CallMeta;
    talk?: TalkState;
    /** Raised hand. Client to trainer: raised or lowered. Trainer to client: lowered by the coach. */
    hand?: boolean;
    /** Private chat message. Only ever relayed to the other person in this trainer + client room. */
    chat?: ChatWire;
    /** The other side received this chat message id. */
    chatAck?: string;
    /** The other side is typing (true) or stopped (false). */
    typing?: boolean;
    /** Client to trainer: a set done, a rest timer, or the next exercise. */
    act?: LiveAction;
    /** This side turned its camera on (true) or off (false). */
    cam?: boolean;
    /** This side turned its microphone on (true) or off (false). */
    mic?: boolean;
    /** How big this side shows the other's video (device pixels high), and whether it is on screen at all. */
    view?: { h: number; vis: boolean };
}

export interface ChatWire {
    id: string;
    text: string;
    at: number;
}

/** Whether a trainer and client session is open for joining. Published by the trainer, enforced by the server. */
export interface RoomState {
    live: boolean;
    startedAt: number;
    endsAt: number;
    endedAt?: number;
}

export type RefuseReason = 'not-started' | 'ended' | 'over';

export type ServerMsg =
    | { type: 'joined'; room: string; peers: PeerInfo[] }
    | { type: 'peer-joined'; room: string; peer: PeerInfo }
    | { type: 'peer-left'; room: string; peerId: string }
    | { type: 'signal'; room: string; from: string; data: SignalData }
    | { type: 'replaced'; room: string }
    | { type: 'room-state'; room: string; state: RoomState | null; now: number }
    | { type: 'refused'; room: string; reason: RefuseReason }
    | { type: 'error'; room: string; message: string };

export type SignalStatus = 'idle' | 'connecting' | 'open' | 'reconnecting';

/** Guest link messages (guest-knock, guest-admitted, ...). Not tied to a call room. */
export interface GuestMsg {
    type: string;
    code?: string;
    [k: string]: unknown;
}

type StateListener = (state: RoomState | null, serverNow: number) => void;

const makeId = () => {
    try {
        if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') return crypto.randomUUID();
    } catch {
        // randomUUID is missing on insecure pages
    }
    return Math.random().toString(36).slice(2) + Date.now().toString(36);
};

export class SignalClient {
    readonly peerId = makeId();
    /** Secret that proves this tab owns its peerId on the HTTP call server. */
    private readonly peerKey = makeId() + makeId();
    status: SignalStatus = 'idle';
    private ws: WebSocket | null = null;
    private rooms = new Map<string, { role: PeerRole; name: string }>();
    private listeners = new Map<string, Set<(m: ServerMsg) => void>>();
    private watchers = new Map<string, Set<StateListener>>();
    private lastStates = new Map<string, { state: RoomState | null; offset: number }>();
    private published = new Map<string, RoomState>();
    private statusListeners = new Set<(s: SignalStatus) => void>();
    private anyListeners = new Set<(m: GuestMsg) => void>();
    private openListeners = new Set<() => void>();
    private queue: unknown[] = [];
    private holds = 0;
    private retries = 0;
    private timer: number | undefined;
    // HTTP transport state
    private httpOpen = false;
    private polling = false;
    private after = 0;
    private outbox: unknown[] = [];
    private sending = false;
    private sendFails = 0;
    private flushTimer: number | undefined;
    private flushDue = 0;
    private leaveHook: (() => void) | null = null;
    /** 'http' to use the API (works on Vercel), or the address of a WebSocket signaling server. */
    private readonly url: string;

    constructor(url: string) {
        this.url = url;
    }

    onStatus(fn: (s: SignalStatus) => void) {
        this.statusListeners.add(fn);
        fn(this.status);
        return () => {
            this.statusListeners.delete(fn);
        };
    }

    /** Join a call room. Returns a function that leaves it. */
    join(room: string, role: PeerRole, name: string, listener: (m: ServerMsg) => void) {
        this.rooms.set(room, { role, name });
        let set = this.listeners.get(room);
        if (!set) {
            set = new Set();
            this.listeners.set(room, set);
        }
        set.add(listener);
        if (this.isOpen()) this.raw({ type: 'join', room, peerId: this.peerId, role, name });
        else this.connect();

        return () => {
            const s = this.listeners.get(room);
            s?.delete(listener);
            if (!s || s.size === 0) {
                this.listeners.delete(room);
                this.rooms.delete(room);
                this.raw({ type: 'leave', room });
            }
        };
    }

    /** Ask the server to let us into a room again (after it refused us). */
    rejoin(room: string) {
        const r = this.rooms.get(room);
        if (r) this.raw({ type: 'join', room, peerId: this.peerId, role: r.role, name: r.name });
    }

    /** Follow a room's session state without joining the call. Returns a function that stops. */
    watch(room: string, fn: StateListener) {
        let set = this.watchers.get(room);
        const first = !set;
        if (!set) {
            set = new Set();
            this.watchers.set(room, set);
        }
        set.add(fn);
        const last = this.lastStates.get(room);
        if (last) fn(last.state, Date.now() + last.offset);
        if (first) {
            if (this.isOpen()) this.raw({ type: 'watch', room });
            else this.connect();
        }
        return () => {
            const s = this.watchers.get(room);
            s?.delete(fn);
            if (s && !s.size) {
                this.watchers.delete(room);
                this.lastStates.delete(room);
                this.raw({ type: 'unwatch', room });
            }
        };
    }

    /** Trainer: publish whether a room's session is live. Re-sent after every reconnect while live. */
    publish(room: string, state: RoomState) {
        this.published.set(room, state);
        if (this.isOpen()) {
            this.raw({ type: 'state', room, ...state });
            if (!state.live) this.published.delete(room);
        } else this.connect();
    }

    /** Every message from the server (used for guest links). */
    onAny(fn: (m: GuestMsg) => void) {
        this.anyListeners.add(fn);
        return () => {
            this.anyListeners.delete(fn);
        };
    }

    /** Called each time the connection opens (and right away if it is open). */
    onOpen(fn: () => void) {
        this.openListeners.add(fn);
        if (this.isOpen()) fn();
        return () => {
            this.openListeners.delete(fn);
        };
    }

    /** Keep the connection open (reconnecting when it drops) until the returned function is called. */
    hold() {
        this.holds += 1;
        this.connect();
        let done = false;
        return () => {
            if (done) return;
            done = true;
            this.holds = Math.max(0, this.holds - 1);
        };
    }

    /** Send a message now, or as soon as the connection opens. */
    request(m: GuestMsg) {
        if (this.isOpen()) this.raw(m);
        else {
            this.queue.push(m);
            this.connect();
        }
    }

    send(room: string, to: string, data: SignalData) {
        this.raw({ type: 'signal', room, to, data });
    }

    private get http() {
        return this.url === 'http';
    }

    private isOpen() {
        if (this.http) return this.httpOpen;
        return !!this.ws && this.ws.readyState === WebSocket.OPEN;
    }

    private wanted() {
        return this.rooms.size > 0 || this.watchers.size > 0 || this.published.size > 0 || this.holds > 0 || this.queue.length > 0;
    }

    private raw(m: unknown) {
        if (!this.isOpen()) return;
        if (this.http) this.enqueue(m);
        else this.ws?.send(JSON.stringify(m));
    }

    /** Send everything a fresh connection needs: states, watches, joins, queued requests. */
    private opened() {
        // Session states first, so a client's rejoin below finds the session open
        for (const [room, st] of this.published) this.raw({ type: 'state', room, ...st });
        for (const [room, st] of [...this.published]) if (!st.live) this.published.delete(room);
        for (const room of this.watchers.keys()) this.raw({ type: 'watch', room });
        for (const [room, r] of this.rooms) this.raw({ type: 'join', room, peerId: this.peerId, role: r.role, name: r.name });
        const q = this.queue;
        this.queue = [];
        for (const m of q) this.raw(m);
        this.openListeners.forEach((f) => f());
    }

    private dispatch(m: ServerMsg) {
        if (m.type === 'room-state') {
            this.lastStates.set(m.room, { state: m.state, offset: m.now - Date.now() });
            this.watchers.get(m.room)?.forEach((f) => f(m.state, m.now));
        }
        if (m.room) this.listeners.get(m.room)?.forEach((l) => l(m));
        this.anyListeners.forEach((f) => f(m as unknown as GuestMsg));
    }

    // ---- HTTP transport: messages go out with POST /api/signal/send, come in with a long poll

    private authHeaders(): Record<string, string> {
        const token = getToken();
        return token ? { authorization: `Bearer ${token}` } : {};
    }

    /** Queue a message. Call setup messages go within 25 ms, chatter (typing, view size, acks) is grouped for 150 ms. */
    private enqueue(m: unknown) {
        if (this.outbox.length >= 500) this.outbox.shift();
        this.outbox.push(m);
        const x = m as { type?: string; data?: SignalData };
        const urgent = x.type !== 'signal' || !!(x.data?.description || x.data?.candidate || x.data?.bye);
        this.schedule(urgent ? 25 : 150);
    }

    private schedule(ms: number) {
        if (this.flushTimer !== undefined && this.flushDue <= Date.now() + ms) return;
        window.clearTimeout(this.flushTimer);
        this.flushDue = Date.now() + ms;
        this.flushTimer = window.setTimeout(() => void this.flush(), ms);
    }

    private async flush() {
        this.flushTimer = undefined;
        if (this.sending || !this.outbox.length) return;
        this.sending = true;
        const batch = this.outbox.splice(0, 50);
        try {
            const res = await fetch(`${API_URL}/api/signal/send`, {
                method: 'POST',
                headers: { 'content-type': 'application/json', ...this.authHeaders() },
                body: JSON.stringify({ peerId: this.peerId, key: this.peerKey, msgs: batch }),
                keepalive: JSON.stringify(batch).length < 60000,
                cache: 'no-store',
            });
            // A refused batch (too big, bad) is dropped; busy or down is tried again
            if (res.status >= 500 || res.status === 429) throw new Error(String(res.status));
            this.sendFails = 0;
        } catch {
            this.outbox.unshift(...batch);
            this.sendFails += 1;
            this.sending = false;
            this.schedule(Math.min(8000, 500 * 2 ** Math.min(this.sendFails, 5)));
            return;
        }
        this.sending = false;
        if (this.outbox.length) this.schedule(25);
    }

    private connectHttp() {
        if (this.polling) return;
        this.polling = true;
        window.clearTimeout(this.timer);
        this.setStatus(this.retries ? 'reconnecting' : 'connecting');
        if (!this.leaveHook) {
            this.leaveHook = () => {
                // The page is going away: leave the rooms now instead of after the server's 25 s timeout
                try {
                    navigator.sendBeacon(`${API_URL}/api/signal/leave`, new Blob([JSON.stringify({ peerId: this.peerId, key: this.peerKey })], { type: 'application/json' }));
                } catch {
                    // best effort
                }
            };
            window.addEventListener('pagehide', this.leaveHook);
        }
        void this.pollLoop();
    }

    private async pollLoop() {
        while (this.polling) {
            if (!this.wanted() && this.httpOpen) {
                // Nothing to listen for any more: stop polling (the server drops this peer after its timeout)
                this.polling = false;
                this.httpOpen = false;
                this.setStatus('idle');
                return;
            }
            const ctl = new AbortController();
            const kill = window.setTimeout(() => ctl.abort(), 30000);
            try {
                const res = await fetch(`${API_URL}/api/signal/poll?peer=${encodeURIComponent(this.peerId)}&key=${encodeURIComponent(this.peerKey)}&after=${this.after}&wait=${this.httpOpen ? 20000 : 0}`, {
                    headers: this.authHeaders(),
                    signal: ctl.signal,
                    cache: 'no-store',
                });
                if (!res.ok) throw new Error(String(res.status));
                const r = (await res.json()) as { msgs: Array<{ id: number; msg: ServerMsg }>; last: number; resync?: boolean };
                this.retries = 0;
                if (!this.httpOpen) {
                    this.httpOpen = true;
                    this.setStatus('open');
                    this.opened();
                } else {
                    this.setStatus('open');
                    // The server had dropped this browser from its rooms (it was away too long): join again
                    if (r.resync) this.opened();
                }
                this.after = Math.max(this.after, r.last);
                for (const x of r.msgs) this.dispatch(x.msg);
            } catch {
                this.setStatus('reconnecting');
                await new Promise((res) => (this.timer = window.setTimeout(res, Math.min(8000, 500 * 2 ** this.retries++))));
            } finally {
                window.clearTimeout(kill);
            }
        }
    }

    private setStatus(s: SignalStatus) {
        if (this.status === s) return;
        this.status = s;
        this.statusListeners.forEach((f) => f(s));
    }

    private connect() {
        if (this.http) return this.connectHttp();
        if (this.ws && (this.ws.readyState === WebSocket.CONNECTING || this.ws.readyState === WebSocket.OPEN)) return;
        window.clearTimeout(this.timer);
        this.setStatus(this.retries ? 'reconnecting' : 'connecting');
        let ws: WebSocket;
        try {
            ws = new WebSocket(this.url);
        } catch {
            this.scheduleRetry();
            return;
        }
        this.ws = ws;
        ws.onopen = () => {
            this.retries = 0;
            this.setStatus('open');
            this.opened();
        };
        ws.onmessage = (e) => {
            let m: ServerMsg;
            try {
                m = JSON.parse(String(e.data)) as ServerMsg;
            } catch {
                return;
            }
            this.dispatch(m);
        };
        ws.onclose = () => {
            if (this.ws === ws) this.ws = null;
            if (this.wanted()) this.scheduleRetry();
            else this.setStatus('idle');
        };
        ws.onerror = () => {
            // onclose follows and handles the retry
        };
    }

    private scheduleRetry() {
        this.setStatus('reconnecting');
        window.clearTimeout(this.timer);
        const delay = Math.min(8000, 500 * 2 ** this.retries++);
        this.timer = window.setTimeout(() => this.connect(), delay);
    }
}
