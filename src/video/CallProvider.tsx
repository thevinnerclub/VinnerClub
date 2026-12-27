// Owns the camera/microphone and every active call, so calls keep running while the
// trainer moves between pages. Topology is a star: the trainer has one direct call per
// client, so the trainer sees every client and each client only ever receives the trainer.
//
// Audio routing (trainer side):
// - 1:1 (default): the trainer's mic reaches only the client in talkTo, and the trainer hears only
//   that client. Everyone else receives no audio at all. Clicking a client switches to them.
// - Broadcast: the trainer's mic reaches every client in `broadcast` (minus any muted one), and the
//   trainer hears them. Clients are never told how many others are connected.
import { createContext, useCallback, useContext, useEffect, useMemo, useReducer, useRef, useState, type ReactNode } from 'react';
import { useNow, useStore } from '../store';
import { loadIceServers, roomFor, signalUrl } from './config';
import { PeerCall } from './PeerCall';
import { SignalClient, type RoomState, type SignalStatus, type TalkState } from './SignalClient';
import { chime } from './useSpeaking';
import { uid } from '../data';
import { buzz } from '../mobile';
import type { SignalData } from './SignalClient';
import { applyLiveAction, type LiveAction } from '../liveFlow';
import { RemoteAudio } from './VideoView';

type MediaState = 'off' | 'starting' | 'on';
type Facing = 'user' | 'environment';

/** Client: can I join my coach's call? Decided by the call server from what the coach published. */
export type JoinState = 'connecting' | 'waiting' | 'open' | 'over' | 'ended';

interface CallsApi {
    /** The tab's call-server connection (guest links use it too). */
    signal: SignalClient;
    signalStatus: SignalStatus;
    stream: MediaStream | null;
    mediaState: MediaState;
    mediaError: string;
    micOn: boolean;
    camOn: boolean;
    facing: Facing;
    canFlip: boolean;
    start: () => Promise<MediaStream | null>;
    stop: () => void;
    toggleMic: () => void;
    toggleCam: () => void;
    flip: () => Promise<void>;
    calls: PeerCall[];
    getCall: (room: string) => PeerCall | undefined;
    /** 1:1 mode: the client room the trainer is talking to. */
    talkTo: string | null;
    /** Talk 1:1 with this client. Ends a broadcast and lowers their raised hand. */
    setTalkTo: (room: string) => void;
    /** Broadcast mode: the rooms that hear the trainer, or null in 1:1 mode. */
    broadcast: string[] | null;
    setBroadcast: (rooms: string[] | null) => void;
    /** Whether the trainer's mic currently reaches this client. */
    sendsTo: (room: string) => boolean;
    /** Whether the trainer currently hears this client. */
    hears: (room: string) => boolean;
    setMuted: (rooms: string[], muted: boolean) => void;
    toggleListen: (room: string) => void;
    /** Trainer: calls with a raised hand, first raised first. */
    raised: PeerCall[];
    lowerHand: (room: string) => void;
    /** Client: your hand is raised. */
    myHandUp: boolean;
    toggleHand: () => void;
    clientCallOpen: boolean;
    /** Client: open only after the coach starts the session and before its end time. */
    joinState: JoinState;
    myRoomState: RoomState | null;
    openClientCall: () => Promise<void>;
    closeClientCall: () => void;
    version: number;
    /** Private chat between the trainer and one client, per call room. */
    chatFor: (room: string) => ChatMsg[];
    sendChat: (room: string, text: string) => void;
    sendTyping: (room: string) => void;
    chatUnread: (room: string) => number;
    isTyping: (room: string) => boolean;
    /** The chat for this room is on screen: its messages count as read and do not chime. */
    setChatOpen: (room: string, open: boolean) => void;
    /** Client: tell the coach a set is done, start or stop a rest, or move on. False when not connected. */
    sendAct: (a: LiveAction) => boolean;
}

export interface ChatMsg {
    id: string;
    mine: boolean;
    text: string;
    /** Local time it was sent or received. */
    at: number;
    /** Mine only: waiting for the other person, sent, or received by them. */
    status?: 'sending' | 'sent' | 'delivered';
}

// Chat lives only in each person's own browser tab (sessionStorage) for 12 hours; the call server just relays it.
const CHAT_KEY = 'hybrix-chat-v1';
const CHAT_KEEP = 12 * 3600e3;
const CHAT_MAX = 300;
interface ChatStore {
    msgs: Record<string, ChatMsg[]>;
    read: Record<string, number>;
}
const loadChat = (): ChatStore => {
    try {
        const v = JSON.parse(window.sessionStorage.getItem(CHAT_KEY) || '{}') as Partial<ChatStore>;
        const cut = Date.now() - CHAT_KEEP;
        const msgs: Record<string, ChatMsg[]> = {};
        for (const [k, list] of Object.entries(v.msgs ?? {})) {
            const keep = (Array.isArray(list) ? list : []).filter((m) => m && m.at > cut);
            if (keep.length) msgs[k] = keep;
        }
        return { msgs, read: v.read ?? {} };
    } catch {
        return { msgs: {}, read: {} };
    }
};

const Ctx = createContext<CallsApi | null>(null);

const AUDIO: MediaTrackConstraints = { echoCancellation: true, noiseSuppression: true, autoGainControl: true };
const videoFor = (facing: Facing): MediaTrackConstraints => ({
    facingMode: facing,
    width: { ideal: 1280 },
    height: { ideal: 720 },
    frameRate: { ideal: 24, max: 30 },
});

export const INSECURE_TEXT =
    'Camera and microphone only work on a secure page. Open the app on localhost, or on a phone start it with npm run dev:lan and use the https address.';

const errorText = (e: unknown) => {
    const name = e instanceof DOMException ? e.name : '';
    if (name === 'NotAllowedError' || name === 'SecurityError')
        return 'Camera or microphone access is blocked. Allow it in your browser site settings, then try again.';
    if (name === 'NotFoundError') return 'No camera or microphone was found on this device.';
    if (name === 'NotReadableError') return 'Your camera or microphone is in use by another app. Close it and try again.';
    return 'Could not start your camera and microphone.';
};

// Upload budget per client stream: the trainer sends one copy of their video to each client
const bitrateFor = (calls: number) => (calls <= 2 ? 1_200_000 : calls <= 4 ? 800_000 : calls <= 8 ? 500_000 : 350_000);

export const CallProvider = ({ children }: { children: ReactNode }) => {
    const { state, role, update, auth } = useStore();
    // Call servers (STUN + TURN) for whoever is signed in, refreshed every hour
    const authKey = auth ? `${auth.kind}:${auth.clientId ?? ''}` : '';
    useEffect(() => {
        if (!authKey) return;
        void loadIceServers(true);
        const t = window.setInterval(() => void loadIceServers(), 3600e3);
        return () => window.clearInterval(t);
    }, [authKey]);
    const signal = useMemo(() => new SignalClient(signalUrl()), []);
    const [signalStatus, setSignalStatus] = useState<SignalStatus>(signal.status);
    useEffect(() => signal.onStatus(setSignalStatus), [signal]);

    const [stream, setStream] = useState<MediaStream | null>(null);
    const streamRef = useRef<MediaStream | null>(null);
    const pending = useRef<Promise<MediaStream | null> | null>(null);
    const [mediaState, setMediaState] = useState<MediaState>('off');
    const [mediaError, setMediaError] = useState('');
    const [micOn, setMicOn] = useState(true);
    const [camOn, setCamOn] = useState(true);
    const [facing, setFacing] = useState<Facing>('user');
    const [canFlip, setCanFlip] = useState(false);
    const [clientCallOpen, setClientCallOpen] = useState(false);
    const [listenOff, setListenOff] = useState<Record<string, boolean>>({});
    const [mutedFor, setMutedFor] = useState<Record<string, boolean>>({});
    const [talkTo, setTalkToRaw] = useState<string | null>(null);
    const [broadcast, setBroadcastRaw] = useState<string[] | null>(null);
    const callsRef = useRef(new Map<string, PeerCall>());
    const [version, bump] = useReducer((x: number) => x + 1, 0);

    const myRole = role.kind;
    const me = role.kind === 'client' ? state.clients.find((c) => c.id === role.clientId) : undefined;
    const myName = role.kind === 'trainer' ? state.trainer.name : me?.name ?? 'Client';

    // Client: watch our own room so we know when the coach starts or ends the session
    const myRoom = me ? roomFor(me.trainerId, me.id) : null;
    const [myWatch, setMyWatch] = useState<{ state: RoomState | null; offset: number } | undefined>(undefined);
    useEffect(() => {
        setMyWatch(undefined);
        if (role.kind !== 'client' || !myRoom) return;
        return signal.watch(myRoom, (st, serverNow) => setMyWatch({ state: st, offset: serverNow - Date.now() }));
    }, [role.kind, myRoom, signal]);
    const tick = useNow(5000);
    const serverNow = tick + (myWatch?.offset ?? 0);
    const roomState = myWatch?.state ?? null;
    const inMyCall = !!myRoom && callsRef.current.has(myRoom);
    // Already in the call: stay until the coach ends it, even past the end time
    const joinState: JoinState = !myWatch
        ? 'connecting'
        : !roomState
          ? 'waiting'
          : !roomState.live
            ? roomState.endedAt && serverNow - roomState.endedAt < 30 * 60000
                ? 'ended'
                : 'waiting'
            : serverNow < roomState.endsAt || inMyCall
              ? 'open'
              : 'over';

    // Which call rooms this tab should be in right now
    const roomKey = useMemo(() => {
        if (!stream) return '';
        const rooms = new Set<string>();
        if (role.kind === 'trainer') {
            for (const s of state.sessions) if (s.status === 'live') rooms.add(roomFor(s.trainerId, s.clientId));
        } else if (clientCallOpen && myRoom && joinState === 'open') rooms.add(myRoom);
        return [...rooms].sort().join('|');
    }, [stream, role.kind, state.sessions, clientCallOpen, myRoom, joinState]);

    useEffect(() => {
        const want = new Set(roomKey ? roomKey.split('|') : []);
        const calls = callsRef.current;
        for (const [room, call] of calls) {
            if (!want.has(room) || call.role !== myRole) {
                call.close(streamRef.current && call.role === myRole ? 'ended' : 'left');
                calls.delete(room);
            }
        }
        const s = streamRef.current;
        if (s) for (const room of want) if (!calls.has(room)) calls.set(room, new PeerCall(signal, room, myRole, myName, s, bump));
        if (myRole === 'trainer') {
            const cap = bitrateFor(calls.size);
            calls.forEach((c) => c.setMaxBitrate(cap));
        }
        bump();
    }, [roomKey, myRole, myName, signal]);

    const sendsTo = useCallback(
        (room: string) => (broadcast ? broadcast.includes(room) && !mutedFor[room] : room === talkTo),
        [broadcast, talkTo, mutedFor],
    );
    const hears = useCallback(
        (room: string) => (broadcast ? broadcast.includes(room) && !listenOff[room] : room === talkTo),
        [broadcast, talkTo, listenOff],
    );

    // Apply the trainer's audio routing to every call and tell each client what is happening
    useEffect(() => {
        if (myRole !== 'trainer') return;
        const calls = callsRef.current;
        if (broadcast) {
            const keep = broadcast.filter((r) => calls.has(r));
            if (keep.length !== broadcast.length) {
                setBroadcastRaw(keep.length ? keep : null); // a session in the broadcast ended
                return;
            }
        }
        if (!talkTo || !calls.has(talkTo)) {
            const first = calls.keys().next();
            const next = first.done ? null : first.value; // 1:1 always has someone to talk to
            if (next !== talkTo) {
                setTalkToRaw(next);
                return;
            }
        }
        for (const [room, call] of calls) {
            call.setSending('audio', sendsTo(room));
            const talk: TalkState = broadcast
                ? broadcast.includes(room)
                    ? mutedFor[room]
                        ? 'muted'
                        : 'all'
                    : 'away'
                : room === talkTo
                  ? 'private'
                  : 'away';
            call.sendTalk(talk);
        }
    }, [version, myRole, talkTo, broadcast, mutedFor, sendsTo]);

    // Trainer: tell the call server which sessions are live, so clients can join only then
    const publishedRef = useRef(new Set<string>());
    useEffect(() => {
        // Only the coach's own devices open and close call rooms (Amit's view never does)
        if (role.kind !== 'trainer' || auth?.kind === 'tech') return;
        const live = new Map<string, RoomState>();
        for (const s of state.sessions) {
            if (s.status !== 'live') continue;
            const startedAt = new Date(s.startedAt ?? s.start).getTime();
            const begins = Math.max(new Date(s.start).getTime(), startedAt); // a late start keeps the full duration
            live.set(roomFor(s.trainerId, s.clientId), { live: true, startedAt, endsAt: begins + s.durationMin * 60000 });
        }
        live.forEach((st, room) => signal.publish(room, st));
        // Close every other client room (the server ignores rooms that were not running)
        const closed = new Set([...publishedRef.current, ...state.clients.map((c) => roomFor(c.trainerId, c.id))]);
        closed.forEach((room) => {
            if (!live.has(room)) signal.publish(room, { live: false, startedAt: 0, endsAt: 0 });
        });
        publishedRef.current = new Set(live.keys());
    }, [role.kind, auth?.kind, state.sessions, state.clients, signal]);

    // Client: if the server refused us during a reconnect, try again once the session is open
    const retriedFor = useRef<unknown>(null);
    useEffect(() => {
        if (!myRoom || joinState !== 'open' || retriedFor.current === myWatch) return;
        const c = callsRef.current.get(myRoom);
        if (c?.status === 'notlive') {
            retriedFor.current = myWatch;
            c.retryJoin();
        }
    }, [joinState, version, myRoom, myWatch]);

    // Soft chime for the trainer when a client raises their hand
    const handsRef = useRef(new Set<string>());
    useEffect(() => {
        if (myRole !== 'trainer') return;
        const up = new Set<string>();
        callsRef.current.forEach((c, room) => {
            if (c.remoteHand) up.add(room);
        });
        let fresh = false;
        up.forEach((r) => {
            if (!handsRef.current.has(r)) fresh = true;
        });
        handsRef.current = up;
        if (fresh) chime();
    }, [version, myRole]);

    useEffect(
        () => () => {
            callsRef.current.forEach((c) => c.close('left'));
            callsRef.current.clear();
        },
        [],
    );
    useEffect(() => {
        if (stream) callsRef.current.forEach((c) => c.setStream(stream));
    }, [stream]);
    // Tell everyone in a call when the camera or mic goes off or on (photo instead of black video, mic-off badge)
    useEffect(() => {
        callsRef.current.forEach((c) => {
            c.setCam(camOn);
            c.setMic(micOn);
        });
    }, [camOn, micOn, version]);
    useEffect(() => {
        if (role.kind !== 'client') setClientCallOpen(false);
        setTalkToRaw(null);
        setBroadcastRaw(null);
    }, [role.kind]);

    const start = useCallback(async (): Promise<MediaStream | null> => {
        if (streamRef.current) return streamRef.current;
        if (pending.current) return pending.current;
        void loadIceServers(); // fresh TURN password before the call connects
        if (!window.isSecureContext || !navigator.mediaDevices?.getUserMedia) {
            setMediaError(INSECURE_TEXT);
            return null;
        }
        setMediaState('starting');
        setMediaError('');
        const run = (async () => {
            try {
                let s: MediaStream;
                try {
                    s = await navigator.mediaDevices.getUserMedia({ video: videoFor(facing), audio: AUDIO });
                } catch (e) {
                    const n = e instanceof DOMException ? e.name : '';
                    if (n === 'NotFoundError' || n === 'OverconstrainedError' || n === 'NotReadableError')
                        s = await navigator.mediaDevices.getUserMedia({ audio: AUDIO }); // join with audio only
                    else throw e;
                }
                // Clients join with camera and mic off and turn them on themselves; the coach keeps his choice
                const joinOff = auth?.kind === 'client';
                s.getAudioTracks().forEach((t) => (t.enabled = joinOff ? false : micOn));
                s.getVideoTracks().forEach((t) => (t.enabled = joinOff ? false : camOn));
                if (joinOff) {
                    setMicOn(false);
                    setCamOn(false);
                }
                streamRef.current = s;
                setStream(s);
                setMediaState('on');
                navigator.mediaDevices
                    .enumerateDevices()
                    .then((d) => setCanFlip(d.filter((x) => x.kind === 'videoinput').length > 1))
                    .catch(() => undefined);
                return s;
            } catch (e) {
                setMediaError(errorText(e));
                setMediaState('off');
                return null;
            } finally {
                pending.current = null;
            }
        })();
        pending.current = run;
        return run;
    }, [facing, micOn, camOn, auth?.kind]);

    const stop = useCallback(() => {
        streamRef.current?.getTracks().forEach((t) => t.stop());
        streamRef.current = null;
        setStream(null);
        setMediaState('off');
    }, []);

    useEffect(() => () => streamRef.current?.getTracks().forEach((t) => t.stop()), []);

    const toggleMic = useCallback(() => {
        const next = !micOn;
        streamRef.current?.getAudioTracks().forEach((t) => (t.enabled = next));
        setMicOn(next);
    }, [micOn]);

    const toggleCam = useCallback(() => {
        const next = !camOn;
        streamRef.current?.getVideoTracks().forEach((t) => (t.enabled = next));
        setCamOn(next);
    }, [camOn]);

    const flip = useCallback(async () => {
        const cur = streamRef.current;
        if (!cur) return;
        const next: Facing = facing === 'user' ? 'environment' : 'user';
        cur.getVideoTracks().forEach((t) => t.stop()); // phones often allow one camera at a time
        try {
            const v = await navigator.mediaDevices.getUserMedia({ video: videoFor(next) });
            const track = v.getVideoTracks()[0];
            if (!track) return;
            track.enabled = camOn;
            const s = new MediaStream([...cur.getAudioTracks(), track]);
            streamRef.current = s;
            setStream(s);
            setFacing(next);
        } catch (e) {
            setMediaError(errorText(e));
        }
    }, [facing, camOn]);

    const openClientCall = useCallback(async () => {
        if (joinState !== 'open') return;
        setClientCallOpen(true);
        await start();
    }, [start, joinState]);

    const closeClientCall = useCallback(() => {
        setClientCallOpen(false);
        stop();
        setMediaError('');
    }, [stop]);

    const setMuted = useCallback((rooms: string[], muted: boolean) => {
        setMutedFor((x) => {
            const n = { ...x };
            for (const r of rooms) n[r] = muted;
            return n;
        });
    }, []);

    const setTalkTo = useCallback((room: string) => {
        callsRef.current.get(room)?.setHand(false); // talking to someone answers their raised hand
        setBroadcastRaw(null);
        setTalkToRaw(room);
    }, []);

    const setBroadcast = useCallback((rooms: string[] | null) => {
        if (rooms && rooms.length) {
            setMutedFor((x) => {
                const n = { ...x };
                for (const r of rooms) delete n[r]; // a new broadcast starts with everyone hearing you
                return n;
            });
            setBroadcastRaw([...rooms]);
        } else setBroadcastRaw(null);
    }, []);

    // ---- private chat
    const [chat, setChat] = useState<ChatStore>(loadChat);
    const [typingUntil, setTypingUntil] = useState<Record<string, number>>({});
    const openChats = useRef(new Set<string>());
    const typingSent = useRef<Record<string, number>>({});
    const tries = useRef<Record<string, { at: number; n: number }>>({});
    const ck = (room: string) => `${myRole}:${room}`;
    useEffect(() => {
        try {
            window.sessionStorage.setItem(CHAT_KEY, JSON.stringify(chat));
        } catch {
            /* storage full or off */
        }
    }, [chat]);
    const onChatRef = useRef<(room: string, d: SignalData) => void>(() => {});
    onChatRef.current = (room, d) => {
        const k = ck(room);
        if (d.chat) {
            const w = d.chat;
            const open = openChats.current.has(room);
            setChat((s) => {
                const list = s.msgs[k] ?? [];
                if (list.some((m) => m.id === w.id)) return s;
                const next = [...list, { id: String(w.id), mine: false, text: String(w.text ?? '').slice(0, 500), at: Date.now() }].slice(-CHAT_MAX);
                return { msgs: { ...s.msgs, [k]: next }, read: open ? { ...s.read, [k]: Date.now() } : s.read };
            });
            setTypingUntil((t) => ({ ...t, [room]: 0 }));
            if (!open) {
                chime();
                buzz([15, 40, 15]);
            }
        }
        if (d.chatAck) {
            const id = d.chatAck;
            delete tries.current[id];
            setChat((s) => {
                const list = s.msgs[k];
                if (!list?.some((m) => m.id === id && m.status !== 'delivered')) return s;
                return { ...s, msgs: { ...s.msgs, [k]: list.map((m) => (m.id === id ? { ...m, status: 'delivered' } : m)) } };
            });
        }
        if (typeof d.typing === 'boolean') {
            const on = d.typing;
            setTypingUntil((t) => ({ ...t, [room]: on ? Date.now() + 5000 : 0 }));
        }
    };
    // Trainer: the client's own buttons change their live session here
    const onActRef = useRef<(room: string, a: LiveAction) => void>(() => {});
    onActRef.current = (room, a) =>
        update((s) => {
            const sess = s.sessions.find((x) => x.status === 'live' && roomFor(x.trainerId, x.clientId) === room);
            return sess ? applyLiveAction(s, sess.id, a, 'client') : s;
        });
    callsRef.current.forEach((c, room) => {
        if (!c.onAct) c.onAct = (a) => onActRef.current(room, a);
    });
    // Every call in this tab reports chat messages here
    callsRef.current.forEach((c, room) => {
        if (!c.onChat) c.onChat = (d) => onChatRef.current(room, d);
    });
    // Messages written while the other person was not there yet (or not confirmed) are sent again
    useEffect(() => {
        const now = Date.now();
        callsRef.current.forEach((c, room) => {
            const list = chat.msgs[ck(room)] ?? [];
            for (const m of list) {
                if (!m.mine || m.status === 'delivered') continue;
                const t = tries.current[m.id];
                if (t && (t.n >= 6 || now - t.at < 3000)) continue;
                if (c.sendData({ chat: { id: m.id, text: m.text, at: m.at } })) {
                    tries.current[m.id] = { at: now, n: (t?.n ?? 0) + 1 };
                    if (m.status === 'sending') setChat((s) => ({ ...s, msgs: { ...s.msgs, [ck(room)]: (s.msgs[ck(room)] ?? []).map((x) => (x.id === m.id ? { ...x, status: 'sent' } : x)) } }));
                }
            }
        });
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [version, chat.msgs, myRole]);

    const sendChat = (room: string, text: string) => {
        const t = text.trim().slice(0, 500);
        if (!t) return;
        const m: ChatMsg = { id: uid('m'), mine: true, text: t, at: Date.now(), status: 'sending' };
        const c = callsRef.current.get(room);
        if (c?.sendData({ chat: { id: m.id, text: m.text, at: m.at } })) {
            m.status = 'sent';
            tries.current[m.id] = { at: Date.now(), n: 1 };
            c.sendData({ typing: false });
            typingSent.current[room] = 0;
        }
        const k = ck(room);
        setChat((s) => ({ msgs: { ...s.msgs, [k]: [...(s.msgs[k] ?? []), m].slice(-CHAT_MAX) }, read: { ...s.read, [k]: Date.now() } }));
    };
    const sendTyping = (room: string) => {
        const now = Date.now();
        if (now - (typingSent.current[room] ?? 0) < 2500) return;
        if (callsRef.current.get(room)?.sendData({ typing: true })) typingSent.current[room] = now;
    };
    const chatUnread = (room: string) => {
        const k = ck(room);
        const since = chat.read[k] ?? 0;
        return (chat.msgs[k] ?? []).filter((m) => !m.mine && m.at > since).length;
    };
    const setChatOpen = (room: string, open: boolean) => {
        if (open) {
            openChats.current.add(room);
            const k = ck(room);
            setChat((s) => ({ ...s, read: { ...s.read, [k]: Date.now() } }));
        } else openChats.current.delete(room);
    };

    const calls = [...callsRef.current.values()];
    const raised = calls.filter((c) => c.remoteHand).sort((a, b) => (a.remoteHandAt ?? 0) - (b.remoteHandAt ?? 0));
    const myCall = myRoom ? callsRef.current.get(myRoom) : undefined;

    const api: CallsApi = {
        signal,
        signalStatus,
        stream,
        mediaState,
        mediaError,
        micOn,
        camOn,
        facing,
        canFlip,
        start,
        stop,
        toggleMic,
        toggleCam,
        flip,
        calls,
        getCall: (room) => callsRef.current.get(room),
        talkTo,
        setTalkTo,
        broadcast,
        setBroadcast,
        sendsTo,
        hears,
        setMuted,
        toggleListen: (room) => setListenOff((x) => ({ ...x, [room]: !x[room] })),
        raised,
        lowerHand: (room) => callsRef.current.get(room)?.setHand(false),
        myHandUp: !!myCall?.handUp,
        toggleHand: () => myCall?.setHand(!myCall.handUp),
        clientCallOpen,
        joinState,
        myRoomState: roomState,
        openClientCall,
        closeClientCall,
        version,
        chatFor: (room) => chat.msgs[ck(room)] ?? [],
        sendChat,
        sendTyping,
        chatUnread,
        isTyping: (room) => (typingUntil[room] ?? 0) > Date.now(),
        setChatOpen,
        sendAct: (a) => !!myCall?.sendData({ act: a }),
    };

    return (
        <Ctx.Provider value={api}>
            {children}
            {calls.map((c) =>
                c.remoteStream ? <RemoteAudio key={c.room} stream={c.remoteStream} muted={myRole === 'trainer' && !hears(c.room)} /> : null,
            )}
        </Ctx.Provider>
    );
};

export const useCalls = () => {
    const c = useContext(Ctx);
    if (!c) throw new Error('CallProvider missing');
    return c;
};
