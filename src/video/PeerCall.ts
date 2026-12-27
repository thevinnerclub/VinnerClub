// One video call between the trainer and one client, over a direct WebRTC connection.
// Uses the "perfect negotiation" pattern so either side can (re)start the connection
// without the two offers colliding: the client is the polite peer, the trainer the impolite one.
import { iceServers } from './config';
import { queueUsage, targetFor, type UsageReport } from './quality';
import type { CallMeta, PeerInfo, PeerRole, ServerMsg, SignalClient, SignalData, TalkState } from './SignalClient';

export type CallStatus = 'waiting' | 'connecting' | 'connected' | 'reconnecting' | 'replaced' | 'ended' | 'notlive';

export class PeerCall {
    status: CallStatus = 'waiting';
    remote: PeerInfo | null = null;
    remoteStream: MediaStream | null = null;
    remoteMeta: CallMeta | null = null;
    /** When the last meta arrived (local clock), for counting down the rest timer. */
    remoteMetaAt = 0;
    /** Client side: what the trainer's audio is doing for this client. */
    remoteTalk: TalkState | null = null;
    /** Trainer side: this client has a hand raised, and since when. */
    remoteHand = false;
    remoteHandAt: number | null = null;
    /** Client side: your own hand is raised. */
    handUp = false;
    /** Client side: when the coach last lowered your hand. */
    handLoweredAt: number | null = null;
    sendingAudio = true;
    sendingVideo = true;
    /** Own camera on, as told to the other side. */
    camOn = true;
    /** The other person's camera is on. A switched-off camera still sends black video, so they tell us. */
    remoteCamOn = true;
    /** Own mic on, as told to the other side. */
    micOn = true;
    /** The other person's mic is on. */
    remoteMicOn = true;
    readonly room: string;
    readonly role: PeerRole;

    private readonly signal: SignalClient;
    private stream: MediaStream;
    private readonly onChange: () => void;
    private readonly polite: boolean;
    private pc: RTCPeerConnection | null = null;
    private makingOffer = false;
    private ignoreOffer = false;
    /** This side's current connection id, and the other side's. A new id means "I started over". */
    private cid = '';
    private remoteCid: string | null = null;
    /** Restarts the connection if it is still not up after a while (both sides can get stuck otherwise). */
    private watchdog: number | undefined;
    private retries = 0;
    private remotePresent = false;
    private connectedSince: number | null = null;
    private connectedTotal = 0;
    private lastMeta: CallMeta | null = null;
    private lastTalk: TalkState | null = null;
    private maxBitrate: number | null = null;
    private closed = false;
    // ---- quality and usage (see quality.ts) ----
    /** This call goes through the TURN relay (on either side). */
    relayed = false;
    /** What this side is sending right now, e.g. { level: '480p', why: 'relay' }. */
    sendQuality: { level: string; why: string } | null = null;
    private statsTimer: number | undefined;
    private viewHint: { h: number; vis: boolean } | null = null;
    private viewSent: { h: number; vis: boolean; at: number } | null = null;
    private applied = '';
    private last = { pair: '', in: 0, out: 0, at: 0, lost: 0, recv: 0 };
    private chunk: UsageReport = this.blankChunk();
    private samples = 0;
    private readonly unsubscribe: () => void;

    constructor(signal: SignalClient, room: string, role: PeerRole, name: string, stream: MediaStream, onChange: () => void) {
        this.signal = signal;
        this.room = room;
        this.role = role;
        this.stream = stream;
        this.onChange = onChange;
        this.polite = role === 'client';
        this.unsubscribe = signal.join(room, role, name, (m) => this.onMessage(m));
    }

    /** Total time both sides were actually connected, in ms. */
    connectedMs() {
        return this.connectedTotal + (this.connectedSince !== null ? Date.now() - this.connectedSince : 0);
    }

    /**
     * Send or stop sending this side's audio or video on this call only. Other calls are unaffected:
     * the track is removed from this connection, so the other person receives nothing at all.
     */
    setSending(kind: 'audio' | 'video', on: boolean) {
        if ((kind === 'audio' ? this.sendingAudio : this.sendingVideo) === on) return;
        if (kind === 'audio') this.sendingAudio = on;
        else this.sendingVideo = on;
        this.applySenders();
        this.onChange();
    }

    /**
     * Cap the video bitrate this side sends on this call. The trainer uploads one stream per
     * client, so with a full class each stream gets a smaller share of the upload bandwidth.
     */
    setMaxBitrate(bps: number | null) {
        this.maxBitrate = bps;
        void this.applyBitrate();
    }

    /** Share what is being coached right now with the other side. */
    sendMeta(meta: CallMeta) {
        this.lastMeta = meta;
        if (this.remote) this.signal.send(this.room, this.remote.peerId, { meta });
    }

    /** Tell the client whether the trainer is with the class, with them privately, or away. */
    sendTalk(talk: TalkState) {
        if (talk === this.lastTalk) return;
        this.lastTalk = talk;
        if (this.remote) this.signal.send(this.room, this.remote.peerId, { talk });
    }

    /** Tell the other side our camera went on or off. */
    setCam(on: boolean) {
        if (this.camOn === on) return;
        this.camOn = on;
        if (this.remote && !this.closed) this.signal.send(this.room, this.remote.peerId, { cam: on });
    }

    /** Tell the other side our microphone went on or off. */
    setMic(on: boolean) {
        if (this.micOn === on) return;
        this.micOn = on;
        if (this.remote && !this.closed) this.signal.send(this.room, this.remote.peerId, { mic: on });
    }

    /** Client: raise or lower your hand. Trainer: lower this client's hand (up=false). */
    setHand(up: boolean) {
        if (this.role === 'client') {
            if (this.handUp === up) return;
            this.handUp = up;
        } else {
            if (up || !this.remoteHand) return;
            this.remoteHand = false;
            this.remoteHandAt = null;
        }
        if (this.remote) this.signal.send(this.room, this.remote.peerId, { hand: up });
        this.onChange();
    }

    /** Trainer: called when the client taps Set done, a rest timer or Next exercise. */
    onAct: ((act: NonNullable<SignalData['act']>) => void) | null = null;

    /** Private chat: called with chat, chatAck and typing messages from the other side. */
    onChat: ((data: SignalData) => void) | null = null;

    /** Send something to the other person in this room only. False when nobody is there yet. */
    sendData(data: SignalData) {
        if (!this.remote || this.closed) return false;
        this.signal.send(this.room, this.remote.peerId, data);
        return true;
    }

    /** Ask to be let in again after the server refused this call. */
    retryJoin() {
        if (!this.closed) this.signal.rejoin(this.room);
    }

    /** Swap in a new local camera stream (for example after flipping cameras). */
    setStream(stream: MediaStream) {
        this.stream = stream;
        this.applySenders();
    }

    close(reason: 'ended' | 'left' = 'left') {
        if (this.closed) return;
        if (this.remote) this.signal.send(this.room, this.remote.peerId, { bye: reason });
        this.closed = true;
        this.teardown(null);
        this.unsubscribe();
    }

    private onMessage(m: ServerMsg) {
        if (this.closed) return;
        switch (m.type) {
            case 'joined': {
                const other = m.peers.find((p) => p.role !== this.role);
                if (other) {
                    this.remotePresent = true;
                    this.startWith(other);
                } else {
                    this.remotePresent = false;
                    if (this.pc?.connectionState !== 'connected') this.teardown(this.status === 'ended' ? 'ended' : 'waiting');
                }
                break;
            }
            case 'peer-joined':
                if (m.peer.role !== this.role) {
                    this.remotePresent = true;
                    this.startWith(m.peer);
                }
                break;
            case 'peer-left':
                if (this.remote?.peerId === m.peerId) {
                    this.remotePresent = false;
                    // keep a live media connection through a brief signaling blip
                    if (this.pc?.connectionState !== 'connected') this.teardown('waiting');
                }
                break;
            case 'signal':
                void this.onSignal(m.from, m.data);
                break;
            case 'replaced':
                this.teardown('replaced');
                break;
            case 'refused':
                // session not started, ended or past its end time
                this.remotePresent = false;
                this.teardown('notlive');
                break;
            default:
                break;
        }
    }

    /**
     * Start a fresh connection with this person. The same person arriving again (same peer id, e.g. after
     * their phone slept or their signaling reconnected) keeps the current connection only if it is up:
     * a half-made or dead one is replaced, otherwise the two sides end up on different connections and the
     * call hangs on "Connecting".
     */
    private startWith(peer: PeerInfo, force = false) {
        if (!force && this.pc && this.remote?.peerId === peer.peerId && this.pc.connectionState === 'connected') {
            this.remote = peer;
            return;
        }
        this.teardown(null);
        this.remote = peer;
        this.cid = Math.random().toString(36).slice(2, 10);
        const cid = this.cid;
        this.viewHint = null;
        this.viewSent = null;
        this.relayed = false;
        const pc = new RTCPeerConnection({ iceServers: iceServers() });
        this.pc = pc;
        for (const t of this.stream.getTracks()) pc.addTrack(t, this.stream);
        this.applySenders();

        pc.ontrack = (e) => {
            if (e.streams[0]) this.remoteStream = e.streams[0];
            else {
                if (!this.remoteStream) this.remoteStream = new MediaStream();
                this.remoteStream.addTrack(e.track);
            }
            this.onChange();
        };
        pc.onicecandidate = (e) => {
            if (e.candidate) this.signal.send(this.room, peer.peerId, { candidate: e.candidate.toJSON(), cid, to: this.remoteCid ?? undefined });
        };
        pc.onnegotiationneeded = async () => {
            try {
                this.makingOffer = true;
                await pc.setLocalDescription();
                if (pc.localDescription) this.signal.send(this.room, peer.peerId, { description: pc.localDescription.toJSON(), cid, to: this.remoteCid ?? undefined });
            } catch (err) {
                console.warn('[vinner] could not create offer', err);
            } finally {
                this.makingOffer = false;
            }
        };
        pc.onconnectionstatechange = () => this.onState(pc);
        this.armWatchdog(pc);
        this.set('connecting');
    }

    /** Not connected after a while: start over with a new connection id; the other side follows. */
    private armWatchdog(pc: RTCPeerConnection) {
        window.clearTimeout(this.watchdog);
        // the trainer retries first; the client later, so both don't restart at the same moment
        const base = this.role === 'trainer' ? 12000 : 20000;
        this.watchdog = window.setTimeout(() => {
            if (this.closed || this.pc !== pc || pc.connectionState === 'connected' || !this.remote || !this.remotePresent) return;
            this.retries += 1;
            console.info(`[vinner] call ${this.room} still not connected, starting over (try ${this.retries})`);
            this.startWith(this.remote, true);
        }, base * Math.min(3, 1 + this.retries));
    }

    private async onSignal(from: string, data: SignalData) {
        if (data.act) {
            if (this.role === 'trainer') this.onAct?.(data.act);
            return;
        }
        if (data.chat || data.chatAck || typeof data.typing === 'boolean') {
            if (data.chat) this.signal.send(this.room, from, { chatAck: data.chat.id });
            this.onChat?.(data);
            return;
        }
        if (data.bye) {
            if (this.remote?.peerId === from) {
                this.remotePresent = false;
                this.teardown(data.bye === 'ended' ? 'ended' : 'waiting');
            }
            return;
        }
        if (data.view) {
            const h = Number(data.view.h);
            this.viewHint = { h: Number.isFinite(h) ? Math.max(0, Math.min(h, 4320)) : 0, vis: data.view.vis !== false };
            void this.applyBitrate();
            return;
        }
        if (typeof data.cam === 'boolean' || typeof data.mic === 'boolean') {
            if (typeof data.cam === 'boolean') this.remoteCamOn = data.cam;
            if (typeof data.mic === 'boolean') this.remoteMicOn = data.mic;
            this.onChange();
            return;
        }
        if (typeof data.hand === 'boolean') {
            if (this.role === 'trainer') {
                if (data.hand && !this.remoteHand) this.remoteHandAt = Date.now();
                if (!data.hand) this.remoteHandAt = null;
                this.remoteHand = data.hand;
            } else if (!data.hand && this.handUp) {
                this.handUp = false;
                this.handLoweredAt = Date.now();
            }
            this.onChange();
            return;
        }
        if (data.talk) {
            this.remoteTalk = data.talk;
            this.onChange();
            return;
        }
        if (data.meta) {
            this.remoteMeta = data.meta;
            this.remoteMetaAt = Date.now();
            this.onChange();
            return;
        }
        const isOffer = data.description?.type === 'offer';
        // An answer or candidate meant for a connection of ours that was replaced: drop it
        if (!isOffer && data.to && this.cid && data.to !== this.cid) return;
        if (!this.pc || this.remote?.peerId !== from) {
            if (!isOffer) return;
            this.remotePresent = true;
            this.startWith({ peerId: from, role: this.role === 'trainer' ? 'client' : 'trainer', name: '' });
        } else if (data.cid && this.remoteCid && data.cid !== this.remoteCid) {
            // The other side started a new connection. Follow it on a fresh one of ours
            // (answering it on the old one is what left calls stuck on "Connecting").
            if (!isOffer) return; // leftovers from their old connection
            this.startWith({ ...(this.remote as PeerInfo) }, true);
        }
        const pc = this.pc;
        if (!pc) return;
        try {
            if (data.description) {
                const d = data.description;
                const fresh = pc.signalingState === 'stable' && !pc.remoteDescription && !pc.localDescription;
                const collision = d.type === 'offer' && !fresh && (this.makingOffer || pc.signalingState !== 'stable');
                this.ignoreOffer = !this.polite && collision;
                if (this.ignoreOffer) return;
                await pc.setRemoteDescription(d);
                if (this.pc !== pc) return;
                if (data.cid) this.remoteCid = data.cid;
                if (d.type === 'offer') {
                    await pc.setLocalDescription();
                    if (pc.localDescription && this.pc === pc) this.signal.send(this.room, from, { description: pc.localDescription.toJSON(), cid: this.cid, to: data.cid });
                }
            } else if (data.candidate) {
                try {
                    await pc.addIceCandidate(data.candidate);
                } catch (err) {
                    if (!this.ignoreOffer) console.warn('[vinner] network candidate rejected', err);
                }
            }
        } catch (err) {
            console.warn('[vinner] call setup error', err);
        }
    }

    private onState(pc: RTCPeerConnection) {
        if (pc !== this.pc) return;
        const s = pc.connectionState;
        if (s === 'connected') {
            window.clearTimeout(this.watchdog);
            this.retries = 0;
            if (this.connectedSince === null) this.connectedSince = Date.now();
            if (this.remote) {
                if (this.lastMeta) this.signal.send(this.room, this.remote.peerId, { meta: this.lastMeta });
                if (this.lastTalk) this.signal.send(this.room, this.remote.peerId, { talk: this.lastTalk });
                if (this.role === 'client') this.signal.send(this.room, this.remote.peerId, { hand: this.handUp });
                this.signal.send(this.room, this.remote.peerId, { cam: this.camOn, mic: this.micOn });
            }
            void this.applyBitrate();
            this.startStats();
            this.set('connected');
            return;
        }
        this.pauseClock();
        if (s === 'disconnected') this.set('reconnecting');
        else if (s === 'failed') {
            if (this.remotePresent) {
                pc.restartIce();
                this.set('reconnecting');
            } else this.teardown('waiting');
        } else if (s === 'closed') this.teardown('waiting');
        else this.set('connecting');
    }

    private applySenders() {
        if (!this.pc) return;
        for (const t of this.pc.getTransceivers()) {
            if (t.currentDirection === 'stopped') continue;
            const kind = t.receiver.track?.kind;
            if (kind !== 'audio' && kind !== 'video') continue;
            const local = kind === 'audio' ? this.stream.getAudioTracks()[0] : this.stream.getVideoTracks()[0];
            const on = kind === 'audio' ? this.sendingAudio : this.sendingVideo;
            const want = on ? local ?? null : null;
            if (t.sender.track !== want) t.sender.replaceTrack(want).catch(() => undefined);
        }
    }

    private async applyBitrate() {
        const pc = this.pc;
        if (!pc) return;
        const t = targetFor({ relayed: this.relayed, viewH: this.viewHint?.h ?? null, viewVisible: this.viewHint?.vis ?? true, groupCap: this.maxBitrate });
        this.sendQuality = { level: t.level, why: t.why };
        const camH = this.stream.getVideoTracks()[0]?.getSettings().height || 720;
        const scale = Math.max(1, Math.round((camH / t.h) * 100) / 100);
        const key = `${t.bps}|${scale}|${t.fps}`;
        if (key === this.applied) return;
        let done = false;
        for (const tr of pc.getTransceivers()) {
            if (tr.currentDirection === 'stopped' || tr.receiver.track?.kind !== 'video') continue;
            const params = tr.sender.getParameters();
            const enc = params.encodings?.[0];
            if (!enc) continue; // encodings exist once connected
            enc.maxBitrate = t.bps;
            enc.scaleResolutionDownBy = scale;
            enc.maxFramerate = t.fps;
            try {
                await tr.sender.setParameters(params);
                done = true;
            } catch {
                // some browsers refuse changes mid-negotiation; the next check tries again
            }
        }
        if (done) this.applied = key;
    }

    private blankChunk(): UsageReport {
        return { room: this.room, sec: 0, relay: false, relayIn: 0, relayOut: 0, directIn: 0, directOut: 0, hOut: 0, hIn: 0, fpsIn: 0, kbpsOut: 0, loss: 0, rtt: 0 };
    }

    private startStats() {
        if (this.statsTimer !== undefined) return;
        this.last = { pair: '', in: 0, out: 0, at: Date.now(), lost: 0, recv: 0 };
        this.statsTimer = window.setInterval(() => void this.sample(), 5000);
    }

    private stopStats(final: boolean) {
        if (this.statsTimer !== undefined) window.clearInterval(this.statsTimer);
        this.statsTimer = undefined;
        this.applied = '';
        if (this.chunk.sec > 0) queueUsage({ ...this.chunk, room: this.room, final });
        this.chunk = this.blankChunk();
        this.samples = 0;
    }

    /** Every 5 s: measure the connection, adjust what we send, and tell the other side how we show their video. */
    private async sample() {
        const pc = this.pc;
        if (!pc || pc.connectionState !== 'connected') return;
        let stats: RTCStatsReport;
        try {
            stats = await pc.getStats();
        } catch {
            return;
        }
        const byId = new Map<string, Record<string, unknown>>();
        stats.forEach((r) => byId.set(r.id, r as unknown as Record<string, unknown>));
        let pair: Record<string, unknown> | undefined;
        stats.forEach((r) => {
            const x = r as unknown as Record<string, unknown>;
            if (x.type === 'transport' && typeof x.selectedCandidatePairId === 'string') pair = byId.get(x.selectedCandidatePairId);
        });
        if (!pair)
            stats.forEach((r) => {
                const x = r as unknown as Record<string, unknown>;
                if (!pair && x.type === 'candidate-pair' && (x.selected === true || (x.nominated === true && x.state === 'succeeded'))) pair = x;
            });
        let hOut = 0;
        let hIn = 0;
        let fpsIn = 0;
        let lost = 0;
        let recv = 0;
        let rtt = 0;
        stats.forEach((r) => {
            const x = r as unknown as Record<string, number | string>;
            if (x.kind !== 'video') return;
            if (x.type === 'outbound-rtp') hOut = Math.max(hOut, Number(x.frameHeight) || 0);
            if (x.type === 'inbound-rtp') {
                hIn = Math.max(hIn, Number(x.frameHeight) || 0);
                fpsIn = Math.max(fpsIn, Number(x.framesPerSecond) || 0);
                lost += Number(x.packetsLost) || 0;
                recv += Number(x.packetsReceived) || 0;
            }
            if (x.type === 'remote-inbound-rtp' && x.roundTripTime) rtt = Number(x.roundTripTime) * 1000;
        });
        const now = Date.now();
        const sec = Math.min(30, (now - this.last.at) / 1000);
        if (pair) {
            const local = byId.get(String(pair.localCandidateId));
            const remote = byId.get(String(pair.remoteCandidateId));
            const mine = local?.candidateType === 'relay';
            const wasRelayed = this.relayed;
            this.relayed = mine || remote?.candidateType === 'relay';
            const bin = Number(pair.bytesReceived) || 0;
            const bout = Number(pair.bytesSent) || 0;
            const id = String(pair.id);
            const dIn = id === this.last.pair ? Math.max(0, bin - this.last.in) : bin;
            const dOut = id === this.last.pair ? Math.max(0, bout - this.last.out) : bout;
            // Only the side whose own connection uses the relay counts relay traffic, so it isn't counted twice
            if (mine) {
                this.chunk.relayIn += dIn;
                this.chunk.relayOut += dOut;
            } else {
                this.chunk.directIn += dIn;
                this.chunk.directOut += dOut;
            }
            if (!rtt && pair.currentRoundTripTime) rtt = Number(pair.currentRoundTripTime) * 1000;
            this.chunk.kbpsOut = sec > 0 ? Math.round((dOut * 8) / sec / 1000) : 0;
            this.last.pair = id;
            this.last.in = bin;
            this.last.out = bout;
            if (wasRelayed !== this.relayed) this.onChange();
        }
        const dLost = Math.max(0, lost - this.last.lost);
        const dRecv = Math.max(0, recv - this.last.recv);
        this.last.lost = lost;
        this.last.recv = recv;
        this.last.at = now;
        const w = this.chunk.sec;
        const avg = (a: number, b: number) => (w + sec > 0 ? (a * w + b * sec) / (w + sec) : b);
        this.chunk.hOut = avg(this.chunk.hOut, hOut);
        this.chunk.hIn = avg(this.chunk.hIn, hIn);
        this.chunk.fpsIn = avg(this.chunk.fpsIn, fpsIn);
        this.chunk.rtt = avg(this.chunk.rtt, rtt);
        this.chunk.loss = avg(this.chunk.loss, dLost + dRecv > 0 ? (100 * dLost) / (dLost + dRecv) : 0);
        this.chunk.sec += sec;
        this.chunk.relay = this.chunk.relay || this.relayed;
        this.chunk.level = this.sendQuality?.level;
        await this.applyBitrate();
        this.sendView();
        // send what we have every minute
        this.samples += 1;
        if (this.samples >= 12) {
            queueUsage({ ...this.chunk, room: this.room });
            this.chunk = this.blankChunk();
            this.samples = 0;
        }
    }

    /** How large we show the other person's video, so they don't send more than we can see. */
    private sendView() {
        const rs = this.remoteStream;
        if (!this.remote || !rs) return;
        let h = 0;
        let vis = typeof document === 'undefined' || document.visibilityState === 'visible';
        if (vis) {
            const dpr = Math.min(window.devicePixelRatio || 1, 2);
            document.querySelectorAll('video').forEach((v) => {
                if (v.srcObject !== rs) return;
                const r = v.getBoundingClientRect();
                if (r.width < 2 || r.height < 2 || r.bottom < 0 || r.top > window.innerHeight || r.right < 0 || r.left > window.innerWidth) return;
                const ratio = v.videoWidth ? v.videoHeight / v.videoWidth : 9 / 16;
                const cover = getComputedStyle(v).objectFit === 'cover';
                h = Math.max(h, (cover ? Math.max(r.height, r.width * ratio) : Math.min(r.height, r.width * ratio)) * dpr);
            });
            vis = h > 0;
        }
        h = Math.round(h);
        const s = this.viewSent;
        const changed = !s || s.vis !== vis || Math.abs(s.h - h) > Math.max(60, s.h * 0.25);
        if (!changed && Date.now() - (s?.at ?? 0) < 60000) return;
        this.viewSent = { h, vis, at: Date.now() };
        this.signal.send(this.room, this.remote.peerId, { view: { h, vis } });
    }

    private pauseClock() {
        if (this.connectedSince !== null) {
            this.connectedTotal += Date.now() - this.connectedSince;
            this.connectedSince = null;
        }
    }

    private teardown(next: CallStatus | null) {
        this.pauseClock();
        this.stopStats(true);
        const pc = this.pc;
        if (pc) {
            pc.ontrack = null;
            pc.onicecandidate = null;
            pc.onnegotiationneeded = null;
            pc.onconnectionstatechange = null;
            pc.close();
        }
        this.pc = null;
        this.remote = null;
        this.remoteStream = null;
        this.remoteMeta = null;
        this.remoteTalk = null;
        this.remoteHand = false;
        this.remoteHandAt = null;
        this.remoteCamOn = true;
        this.remoteMicOn = true;
        if (next === 'ended') this.handUp = false;
        this.makingOffer = false;
        this.ignoreOffer = false;
        window.clearTimeout(this.watchdog);
        this.watchdog = undefined;
        this.cid = '';
        this.remoteCid = null;
        if (next) this.set(next);
        else this.onChange();
    }

    private set(s: CallStatus) {
        this.status = s;
        this.onChange();
    }
}
