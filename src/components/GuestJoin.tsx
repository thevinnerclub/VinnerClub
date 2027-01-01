// The guest's side of a guest link (#join/<code>[/<pin>]): no account, no saved data.
// 1. Check the link is open (title and coach from the call server).
// 2. Name, mobile, optional email and note, the PIN, and a camera check.
// 3. Ask to join and wait for the coach. 4. The call: the coach's video, your own, and the current exercise.
import { PhoneInput, phoneError } from './PhoneInput';
import { BusyButton } from './Busy';
import { useEffect, useMemo, useReducer, useRef, useState } from 'react';
import { PeerCall } from '../video/PeerCall';
import { SignalClient, type GuestMsg } from '../video/SignalClient';
import { makeSignalClient } from '../video/config';
import { RemoteAudio, VideoView } from '../video/VideoView';
import { Icon } from '../ui';
import { getCloudSession, getToken, request } from '../cloud/api';
import { useVisitBeacon } from '../visits';

type Step = 'checking' | 'closed' | 'form' | 'waiting' | 'denied' | 'call' | 'left' | 'ended' | 'replaced';
interface Info {
    title: string;
    coach: string;
    endsAt: number;
    hostOnline: boolean;
    /** pin: PIN, then the coach admits. ask: the coach admits. open: straight in. */
    access: 'pin' | 'ask' | 'open';
}
interface Me {
    name: string;
    phone: string;
    email: string;
    note: string;
}
interface Msg {
    id: string;
    mine: boolean;
    text: string;
    at: number;
    ok?: boolean;
}

const ME_KEY = 'vinner-guest-me';
const parseHash = () => {
    const m = /^#join\/?([a-z]{3}-[a-z]{4}-[a-z]{3})?(?:\/(\d{4,8}))?/i.exec(window.location.hash);
    return { code: (m?.[1] ?? '').toLowerCase(), pin: m?.[2] ?? '' };
};
const loadMe = (): Me => {
    try {
        return { name: '', phone: '', email: '', note: '', ...JSON.parse(window.localStorage.getItem(ME_KEY) || '{}') };
    } catch {
        return { name: '', phone: '', email: '', note: '' };
    }
};
const first = (n: string) => n.split(' ')[0] || n;
const mmss = (s: number) => `${Math.floor(s / 60)}:${String(Math.max(0, s) % 60).padStart(2, '0')}`;

export default function GuestJoin() {
    useVisitBeacon(!getToken()); // the page is recorded as 'join'; the code is never sent
    const start = useMemo(parseHash, []);
    const signal = useMemo(() => makeSignalClient(), []);
    const [code, setCode] = useState(start.code);
    const [codeIn, setCodeIn] = useState('');
    const [pin, setPin] = useState(start.pin);
    const pinFromLink = !!start.pin;
    const [step, setStep] = useState<Step>(start.code ? 'checking' : 'form');
    const [info, setInfo] = useState<Info | null>(null);
    const [me, setMe] = useState<Me>(loadMe);
    const [agree, setAgree] = useState(false);
    // Signed in as a client on this device: join as yourself (the coach sees your account, not a guest)
    const [acct, setAcct] = useState<{ ticket: string; name: string; phone: string; email: string } | null>(null);
    const [asGuest, setAsGuest] = useState(false);
    const asClient = !!acct && !asGuest;
    useEffect(() => {
        if (getCloudSession()?.kind !== 'client' || !getToken()) return;
        let alive = true;
        request<{ ticket: string; name: string; phone: string; email: string }>('/api/meet/ticket', { method: 'POST', body: {}, timeout: 8000 })
            .then((r) => {
                if (!alive || !r?.ticket) return;
                setAcct(r);
                setMe((m) => ({ ...m, name: r.name || m.name, phone: r.phone || m.phone, email: r.email || m.email }));
            })
            .catch(() => undefined);
        return () => {
            alive = false;
        };
    }, []);
    const [err, setErr] = useState('');
    const [pinErr, setPinErr] = useState('');
    const [denied, setDenied] = useState('');
    const [busy, setBusy] = useState(false);
    const [room, setRoom] = useState('');
    const [online, setOnline] = useState(signal.status === 'open');

    // camera and mic
    const [stream, setStream] = useState<MediaStream | null>(null);
    const streamRef = useRef<MediaStream | null>(null);
    const [mediaErr, setMediaErr] = useState('');
    // Join with camera and mic off; the guest turns them on
    const [micOn, setMicOn] = useState(false);
    const [camOn, setCamOn] = useState(false);
    const [facing, setFacing] = useState<'user' | 'environment'>('user');
    const [canFlip, setCanFlip] = useState(false);

    // the call
    const callRef = useRef<PeerCall | null>(null);
    const [, bump] = useReducer((x: number) => x + 1, 0);
    const [chatOpen, setChatOpen] = useState(false);
    const [msgs, setMsgs] = useState<Msg[]>([]);
    const [unread, setUnread] = useState(0);
    const [draft, setDraft] = useState('');
    const [tick, setTick] = useState(Date.now());
    const everConnected = useRef(false);
    const knockRef = useRef<Record<string, unknown> | null>(null);
    const gidRef = useRef('');
    const retryAt = useRef(0);
    const stepRef = useRef(step);
    stepRef.current = step;

    useEffect(() => {
        document.title = info ? `Join ${info.title} · Vinner` : 'Join a session · Vinner';
    }, [info]);
    useEffect(() => signal.onStatus((s) => setOnline(s === 'open')), [signal]);
    useEffect(() => signal.hold(), [signal]);

    // Messages from the call server
    useEffect(
        () =>
            signal.onAny((m: GuestMsg) => {
                if (m.code && m.code !== code) return;
                switch (m.type) {
                    case 'guest-info':
                        if (m.ok) {
                            setInfo({
                                title: String(m.title || 'Live session'),
                                coach: String(m.coach || 'Your coach'),
                                endsAt: Number(m.endsAt) || 0,
                                hostOnline: !!m.hostOnline,
                                access: m.access === 'ask' || m.access === 'open' ? m.access : 'pin',
                            });
                            if (stepRef.current === 'checking' || stepRef.current === 'closed') setStep('form');
                        } else if (stepRef.current === 'checking' || stepRef.current === 'form') {
                            setInfo(null);
                            setStep('closed');
                        }
                        break;
                    case 'guest-waiting':
                        gidRef.current = String(m.guestId ?? '');
                        setBusy(false);
                        setStep('waiting');
                        setInfo((i) => (i ? { ...i, hostOnline: !!m.hostOnline } : i));
                        break;
                    case 'guest-pin':
                        setBusy(false);
                        knockRef.current = null;
                        setPinErr(`That PIN is wrong. ${m.left} ${m.left === 1 ? 'try' : 'tries'} left.`);
                        setStep('form');
                        break;
                    case 'guest-locked':
                        setBusy(false);
                        knockRef.current = null;
                        setPinErr(`Too many wrong PINs. Try again in ${m.minutes} min.`);
                        setStep('form');
                        break;
                    case 'guest-bad':
                    case 'guest-full':
                        setBusy(false);
                        knockRef.current = null;
                        setErr(m.type === 'guest-full' ? 'Too many people are waiting right now. Try again in a minute.' : String(m.message ?? 'Please check your details.'));
                        setStep('form');
                        break;
                    case 'guest-denied':
                        knockRef.current = null;
                        setDenied(String(m.message || ''));
                        setStep('denied');
                        break;
                    case 'guest-closed':
                        knockRef.current = null;
                        if (stepRef.current !== 'call') setStep('closed');
                        break;
                    case 'guest-admitted':
                        knockRef.current = null;
                        setRoom(String(m.room));
                        setStep('call');
                        break;
                    default:
                }
            }),
        [signal, code],
    );

    // Is the link open? Ask now, after reconnects, and every 15 s while it isn't
    useEffect(() => {
        if (!code) return;
        const ask = () => signal.request({ type: 'guest-info', code });
        ask();
        const off = signal.onOpen(() => {
            if (knockRef.current && stepRef.current === 'waiting') signal.request(knockRef.current as GuestMsg); // the request was lost with the connection
            else ask();
        });
        const t = window.setInterval(() => {
            if (stepRef.current === 'closed' || stepRef.current === 'checking') ask();
        }, 15000);
        return () => {
            off();
            window.clearInterval(t);
        };
    }, [code, signal]);

    // Camera preview from the details step on
    const startMedia = async (face = facing) => {
        if (!window.isSecureContext || !navigator.mediaDevices?.getUserMedia) {
            setMediaErr('Camera and microphone need a secure (https) page.');
            return null;
        }
        setMediaErr('');
        try {
            let s: MediaStream;
            try {
                s = await navigator.mediaDevices.getUserMedia({ video: { facingMode: face, width: { ideal: 1280 }, height: { ideal: 720 } }, audio: { echoCancellation: true, noiseSuppression: true } });
            } catch (e) {
                const n = e instanceof DOMException ? e.name : '';
                if (n === 'NotFoundError' || n === 'NotReadableError' || n === 'OverconstrainedError') s = await navigator.mediaDevices.getUserMedia({ audio: true });
                else throw e;
            }
            s.getAudioTracks().forEach((t) => (t.enabled = micOn));
            s.getVideoTracks().forEach((t) => (t.enabled = camOn));
            streamRef.current?.getTracks().forEach((t) => t.stop());
            streamRef.current = s;
            setStream(s);
            navigator.mediaDevices
                .enumerateDevices()
                .then((d) => setCanFlip(d.filter((x) => x.kind === 'videoinput').length > 1))
                .catch(() => undefined);
            return s;
        } catch (e) {
            const n = e instanceof DOMException ? e.name : '';
            setMediaErr(n === 'NotAllowedError' ? 'Camera and microphone are blocked. Allow them in your browser settings, or join without them.' : 'Could not start your camera.');
            return null;
        }
    };
    useEffect(() => {
        if ((step === 'form' || step === 'waiting') && !streamRef.current) void startMedia();
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [step]);
    useEffect(() => () => streamRef.current?.getTracks().forEach((t) => t.stop()), []);

    const toggleMic = () => {
        const v = !micOn;
        streamRef.current?.getAudioTracks().forEach((t) => (t.enabled = v));
        setMicOn(v);
        callRef.current?.setMic(v);
    };
    const toggleCam = () => {
        const v = !camOn;
        streamRef.current?.getVideoTracks().forEach((t) => (t.enabled = v));
        setCamOn(v);
        callRef.current?.setCam(v);
    };
    const flip = async () => {
        const cur = streamRef.current;
        if (!cur) return;
        const next = facing === 'user' ? 'environment' : 'user';
        cur.getVideoTracks().forEach((t) => t.stop());
        try {
            const v = await navigator.mediaDevices.getUserMedia({ video: { facingMode: next } });
            const track = v.getVideoTracks()[0];
            if (!track) return;
            track.enabled = camOn;
            const s = new MediaStream([...cur.getAudioTracks(), track]);
            streamRef.current = s;
            setStream(s);
            setFacing(next);
            callRef.current?.setStream(s);
        } catch {
            setMediaErr('Could not switch cameras.');
        }
    };

    // Ask to join
    const ask = () => {
        setErr('');
        setPinErr('');
        const c = code || codeIn.trim().toLowerCase();
        if (!/^[a-z]{3}-[a-z]{4}-[a-z]{3}$/.test(c)) return setErr('Enter the code from your invite, like abc-defg-hij.');
        if (me.name.trim().length < 2) return setErr('Please add your name.');
        if (phoneError(me.phone)) return setErr(me.phone.replace(/\D/g, '') ? phoneError(me.phone) : 'Please add your mobile number.');
        if (me.email && !/^\S+@\S+\.\S+$/.test(me.email.trim())) return setErr('That email doesn’t look right.');
        if (needPin && !/^\d{4,8}$/.test(pin)) return setPinErr('Enter the PIN from your invite.');
        if (!agree && !asClient) return setErr('Please tick the box to agree.');
        if (!code) {
            setCode(c);
            window.history.replaceState(null, '', `#join/${c}`);
        }
        if (!asClient)
            try {
                window.localStorage.setItem(ME_KEY, JSON.stringify({ name: me.name.trim(), phone: me.phone.trim(), email: me.email.trim(), note: '' }));
            } catch {
                /* fine */
            }
        const k = {
            type: 'guest-knock',
            code: c,
            pin,
            name: me.name.trim(),
            phone: me.phone.trim(),
            email: me.email.trim(),
            note: me.note.trim(),
            peerId: signal.peerId,
            ...(asClient && acct ? { ticket: acct.ticket } : {}),
        };
        knockRef.current = k;
        setBusy(true);
        signal.request(k);
    };
    const cancel = () => {
        signal.request({ type: 'guest-cancel', code, guestId: gidRef.current });
        knockRef.current = null;
        setStep('form');
    };

    // The call itself
    useEffect(() => {
        if (step !== 'call' || !room) return;
        let alive = true;
        let lock: { release: () => Promise<void> } | null = null;
        (async () => {
            const s = streamRef.current ?? (await startMedia()) ?? new MediaStream();
            if (!alive) return;
            const c = new PeerCall(signal, room, 'client', me.name.trim() || 'Guest', s, bump);
            c.setCam(camOn && s.getVideoTracks().length > 0);
            c.setMic(micOn && s.getAudioTracks().length > 0);
            c.onChat = (d) => {
                if (d.chat) {
                    const w = d.chat;
                    setMsgs((l) => (l.some((x) => x.id === w.id) ? l : [...l, { id: w.id, mine: false, text: String(w.text).slice(0, 500), at: Date.now() }]));
                    setUnread((n) => n + 1);
                }
                if (d.chatAck) setMsgs((l) => l.map((x) => (x.id === d.chatAck ? { ...x, ok: true } : x)));
            };
            callRef.current = c;
            bump();
            try {
                const wl = (navigator as unknown as { wakeLock?: { request: (t: string) => Promise<{ release: () => Promise<void> }> } }).wakeLock;
                lock = wl ? await wl.request('screen') : null;
            } catch {
                lock = null;
            }
        })();
        return () => {
            alive = false;
            void lock?.release().catch(() => undefined);
            callRef.current?.close('left');
            callRef.current = null;
        };
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [step, room, signal]);

    const call = callRef.current;
    useEffect(() => {
        if (!call || step !== 'call') return;
        if (call.status === 'connected') everConnected.current = true;
        if (call.status === 'ended' || (call.status === 'notlive' && everConnected.current)) setStep('ended');
        else if (call.status === 'replaced') setStep('replaced');
        else if (call.status === 'notlive' && Date.now() - retryAt.current > 2000) {
            retryAt.current = Date.now(); // the coach's app is still opening the room: ask again (the 1 s clock re-runs this)
            call.retryJoin();
        }
    });
    useEffect(() => {
        if (chatOpen) setUnread(0);
    }, [chatOpen, msgs.length]);
    useEffect(() => {
        if (step !== 'call') return;
        const t = window.setInterval(() => setTick(Date.now()), 1000);
        return () => window.clearInterval(t);
    }, [step]);
    useEffect(() => {
        if (step === 'ended' || step === 'left' || step === 'replaced') {
            streamRef.current?.getTracks().forEach((t) => t.stop());
            streamRef.current = null;
            setStream(null);
        }
    }, [step]);

    const sendChat = () => {
        const t = draft.trim().slice(0, 500);
        if (!t || !call) return;
        const m: Msg = { id: `m-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`, mine: true, text: t, at: Date.now() };
        call.sendData({ chat: { id: m.id, text: m.text, at: m.at } });
        setMsgs((l) => [...l, m]);
        setDraft('');
    };

    const coach = info?.coach ?? 'your coach';
    const needPin = info?.access === 'pin'; // links no longer use a PIN
    const coachFirst = first(coach);

    // ---------- screens
    const shell = (body: React.ReactNode, wide = false) => (
        <div className="gj">
            <style>{gjCss}</style>
            <header className="gjhead">
                <span className="gjlogo">
                    H<span>X</span>
                </span>
                <b>Vinner</b>
                <span className="gjtag">Guest</span>
                {!online && <span className="gjoff">Reconnecting…</span>}
            </header>
            <main className={`gjmain${wide ? ' wide' : ''}`}>{body}</main>
        </div>
    );

    if (step === 'checking')
        return shell(
            <div className="gjcard gjcenter">
                <div className="gjspin" aria-hidden />
                <p>Opening your invite…</p>
            </div>,
        );

    if (step === 'closed')
        return shell(
            <div className="gjcard gjcenter">
                <Icon name="clock" size={30} />
                <h1>This link isn’t open right now</h1>
                <p className="gjmuted">The session hasn’t started yet, or it has finished. This page checks again by itself every few seconds.</p>
                <button className="gjbtn" onClick={() => signal.request({ type: 'guest-info', code })}>
                    Check again
                </button>
            </div>,
        );

    if (step === 'denied')
        return shell(
            <div className="gjcard gjcenter">
                <Icon name="lock" size={30} />
                <h1>You weren’t let in</h1>
                <p className="gjmuted">{denied || `${coachFirst} didn’t admit you to this session.`}</p>
                <button className="gjbtn" onClick={() => setStep('form')}>
                    Ask again
                </button>
            </div>,
        );

    if (step === 'ended' || step === 'left' || step === 'replaced')
        return shell(
            <div className="gjcard gjcenter">
                <div className="gjbig" aria-hidden>
                    {step === 'ended' ? '🏁' : step === 'replaced' ? '📱' : '👋'}
                </div>
                <h1>{step === 'ended' ? 'That’s a wrap!' : step === 'replaced' ? 'You joined from another tab' : 'You left the session'}</h1>
                <p className="gjmuted">
                    {step === 'ended'
                        ? `Thanks for training with ${coach}. Great work today.`
                        : step === 'replaced'
                          ? 'The session moved to your other tab or device.'
                          : `You can go back in while the session is still on.`}
                </p>
                <div className="gjrow">
                    {step !== 'ended' && (
                        <button
                            className="gjbtn primary"
                            onClick={async () => {
                                await startMedia();
                                everConnected.current = false;
                                setStep('call');
                            }}
                        >
                            Rejoin
                        </button>
                    )}
                    <button className="gjbtn" onClick={() => (window.location.hash = '#about')}>
                        About Vinner
                    </button>
                </div>
            </div>,
        );

    const preview = (
        <div className="gjprev">
            {stream && stream.getVideoTracks().length > 0 && camOn ? (
                <VideoView stream={stream} mirror={facing === 'user'} />
            ) : (
                <div className="gjprevoff">
                    <span className="gjav">{(me.name.trim()[0] || '?').toUpperCase()}</span>
                    <small>{mediaErr || (camOn ? 'Starting your camera…' : 'Camera is off')}</small>
                </div>
            )}
            <div className="gjprevbar">
                <button className={`gjround${micOn ? '' : ' off'}`} onClick={toggleMic} aria-label={micOn ? 'Mute' : 'Unmute'} aria-pressed={!micOn}>
                    <Icon name={micOn ? 'mic' : 'micoff'} size={20} />
                </button>
                <button className={`gjround${camOn ? '' : ' off'}`} onClick={toggleCam} aria-label={camOn ? 'Turn camera off' : 'Turn camera on'} aria-pressed={!camOn}>
                    <Icon name={camOn ? 'video' : 'camoff'} size={20} />
                </button>
                {canFlip && (
                    <button className="gjround" onClick={() => void flip()} aria-label="Switch camera">
                        <Icon name="flip" size={20} />
                    </button>
                )}
            </div>
            {mediaErr && (
                <button className="gjlink" onClick={() => void startMedia()}>
                    Try the camera again
                </button>
            )}
        </div>
    );

    if (step === 'form' || step === 'waiting')
        return shell(
            <div className="gjjoin">
                <section className="gjcard">
                    <span className="gjkicker">You’re invited</span>
                    <h1>{info?.title ?? 'Join a live session'}</h1>
                    <p className="gjmuted">
                        {info ? `with ${coach}` : 'Enter the code and PIN from your invite.'}
                        {info?.endsAt ? ` · until ${new Date(info.endsAt).toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit' })}` : ''}
                    </p>
                    {preview}
                </section>
                {step === 'waiting' ? (
                    <section className="gjcard gjcenter gjwait" aria-live="polite">
                        <div className="gjpulse" aria-hidden>
                            <span />
                        </div>
                        <h2>{info?.access === 'open' ? 'Joining…' : `Asking ${coachFirst} to let you in…`}</h2>
                        <p className="gjmuted">
                            {info?.hostOnline === false
                                ? `${coachFirst} isn’t on the session screen right now. Stay on this page; you’ll join as soon as he lets you in.`
                                : `You’ll join as soon as ${coachFirst} admits you. Keep this page open.`}
                        </p>
                        <button className="gjbtn" onClick={cancel}>
                            Cancel
                        </button>
                    </section>
                ) : (
                    <form
                        className="gjcard gjform"
                        onSubmit={(e) => {
                            e.preventDefault();
                            ask();
                        }}
                    >
                        {asClient && acct ? (
                            <>
                                <h2>Join as yourself</h2>
                                <div className="gjacct">
                                    <span className="gjacctav" aria-hidden>
                                        {acct.name.slice(0, 1).toUpperCase()}
                                    </span>
                                    <span>
                                        <b>{acct.name}</b>
                                        <small>Signed in to Vinner · {coachFirst} sees it’s you, and your sets are saved</small>
                                    </span>
                                </div>
                                <button type="button" className="gjlink" onClick={() => setAsGuest(true)}>
                                    Not you? Join with other details
                                </button>
                            </>
                        ) : (
                            <>
                        <h2>Your details</h2>
                        <p className="gjmuted gjsmall">
                            {info ? (info.access === 'open' ? `${coachFirst} sees these when you join.` : `${coachFirst} sees these before letting you in.`) : ''} Nothing is saved as an account.
                            {!acct && (
                                <>
                                    {' '}
                                    Already a Vinner client? <a href="#login" onClick={() => window.location.assign('/#login')}>Sign in</a>, then open this link again.
                                </>
                            )}
                        </p>
                            </>
                        )}
                        {!code && (
                            <label>
                                <span>Invite code</span>
                                <input value={codeIn} onChange={(e) => setCodeIn(e.target.value)} placeholder="abc-defg-hij" autoCapitalize="none" autoComplete="off" />
                            </label>
                        )}
                        {!asClient && (
                            <>
                        <label>
                            <span>Your name *</span>
                            <input value={me.name} onChange={(e) => setMe({ ...me, name: e.target.value })} autoComplete="name" maxLength={60} required />
                        </label>
                        <label>
                            <span>Mobile number *</span>
                            <PhoneInput value={me.phone} onChange={(v) => setMe({ ...me, phone: v })} inputClass="gjphone" required />
                        </label>
                        <label>
                            <span>Email (optional)</span>
                            <input value={me.email} onChange={(e) => setMe({ ...me, email: e.target.value })} inputMode="email" autoComplete="email" maxLength={80} />
                        </label>
                        <label>
                            <span>Anything {info ? coachFirst : 'the coach'} should know? (optional)</span>
                            <input value={me.note} onChange={(e) => setMe({ ...me, note: e.target.value })} placeholder="e.g. Priya’s friend, knee injury last year" maxLength={140} />
                        </label>
                            </>
                        )}
                        {!pinFromLink && needPin && (
                            <label>
                                <span>PIN *</span>
                                <input
                                    className="gjpin"
                                    value={pin}
                                    onChange={(e) => {
                                        setPin(e.target.value.replace(/\D/g, '').slice(0, 8));
                                        setPinErr('');
                                    }}
                                    inputMode="numeric"
                                    autoComplete="one-time-code"
                                    placeholder="••••••"
                                    aria-invalid={!!pinErr}
                                />
                            </label>
                        )}
                        {pinErr && <p className="gjerr">{pinErr}</p>}
                        {!asClient && (
                        <label className="gjcheck">
                            <input type="checkbox" checked={agree} onChange={(e) => setAgree(e.target.checked)} />
                            <span>
                                I agree that {info ? coach : 'the coach'} can see these details and my video during this session. The session isn’t recorded.
                            </span>
                        </label>
                        )}
                        {err && <p className="gjerr">{err}</p>}
                        <BusyButton className="gjbtn primary gjwide" type="submit" busy={busy} busyLabel="Sending…">
                            {info?.access === 'open' ? 'Join now' : 'Ask to join'}
                        </BusyButton>
                    </form>
                )}
            </div>,
        );

    // step === 'call'
    const remote = call?.status === 'connected' ? call.remoteStream : null;
    const meta = call?.remoteMeta ?? null;
    const ex = meta?.exercise ?? null;
    const restLeft = meta?.progress?.restLeft ? Math.max(0, Math.round(meta.progress.restLeft - (tick - (call?.remoteMetaAt ?? tick)) / 1000)) : 0;
    const talk = call?.remoteTalk;
    const talkText =
        talk === 'private'
            ? `${coachFirst} is talking to you`
            : talk === 'all'
              ? `${coachFirst} is talking to everyone`
              : talk === 'away'
                ? '' // Navin is with someone else: nothing to show the guest
                : talk === 'muted'
                  ? `${coachFirst} muted himself for you`
                  : '';
    const statusText = !online
        ? 'Reconnecting to the call server…'
        : !call || call.status === 'waiting' || call.status === 'notlive'
          ? `Waiting for ${coachFirst}…`
          : call.status === 'connecting'
            ? `Connecting to ${coachFirst}…`
            : call.status === 'reconnecting'
              ? 'Connection dropped. Reconnecting…'
              : '';

    return (
        <div className="gjcall">
            <style>{gjCss}</style>
            <div className="gjstage">
                {remote && call?.remoteCamOn !== false ? (
                    <VideoView stream={remote} />
                ) : (
                    <div className="gjstagewait">
                        <span className="gjav big">{coachFirst[0]?.toUpperCase() ?? 'N'}</span>
                        <p>{statusText || (call?.remoteCamOn === false ? `${coachFirst}’s camera is off` : '')}</p>
                    </div>
                )}
                {remote && <RemoteAudio stream={remote} muted={false} />}
            </div>
            <div className="gjtop">
                <span className="gjtitle">
                    <b>{info?.title ?? 'Live session'}</b>
                    <small>with {coach} · you’re a guest</small>
                </span>
                {talkText && <span className={`gjtalk t-${talk}`}>{talkText}</span>}
            </div>
            {ex && (
                <div className="gjex" aria-live="polite">
                    <small>
                        {meta?.finished ? 'Workout done' : `Exercise ${(meta?.index ?? 0) + 1} of ${meta?.total ?? 1}`}
                    </small>
                    <b>{ex.name}</b>
                    <span>
                        {ex.sets} × {ex.reps}
                        {ex.load ? ` · ${ex.load}` : ''}
                    </span>
                    {meta?.progress && meta.progress.total > 0 && (
                        <span className="gjdots" aria-label={`Set ${Math.min(meta.progress.done + 1, meta.progress.total)} of ${meta.progress.total}`}>
                            {Array.from({ length: Math.min(8, meta.progress.total) }, (_, i) => (
                                <i key={i} className={i < meta.progress!.done ? 'on' : ''} />
                            ))}
                        </span>
                    )}
                    {restLeft > 0 && <span className="gjrest">Rest {mmss(restLeft)}</span>}
                </div>
            )}
            <div className="gjself">
                {stream && stream.getVideoTracks().length > 0 && camOn ? <VideoView stream={stream} mirror={facing === 'user'} /> : <span className="gjav">{(me.name.trim()[0] || 'Y').toUpperCase()}</span>}
                {!micOn && (
                    <span className="gjselfmute">
                        <Icon name="micoff" size={12} />
                    </span>
                )}
            </div>
            {chatOpen && (
                <div className="gjchat" role="dialog" aria-label={`Chat with ${coachFirst}`}>
                    <div className="gjchath">
                        <b>Chat with {coachFirst}</b>
                        <button className="gjx" onClick={() => setChatOpen(false)} aria-label="Close chat">
                            <Icon name="x" size={16} />
                        </button>
                    </div>
                    <div className="gjchatl">
                        {msgs.length ? (
                            msgs.map((m) => (
                                <div key={m.id} className={`gjmsg${m.mine ? ' mine' : ''}`}>
                                    {m.text}
                                    {m.mine && <small>{m.ok ? ' ✓✓' : ' ✓'}</small>}
                                </div>
                            ))
                        ) : (
                            <small className="gjmuted">Only you and {coachFirst} see these messages.</small>
                        )}
                    </div>
                    <form
                        className="gjchatf"
                        onSubmit={(e) => {
                            e.preventDefault();
                            sendChat();
                        }}
                    >
                        <input value={draft} onChange={(e) => setDraft(e.target.value)} placeholder="Message" maxLength={500} aria-label="Message" />
                        <button className="gjround sm" type="submit" aria-label="Send" disabled={!draft.trim()}>
                            <Icon name="send" size={16} />
                        </button>
                    </form>
                </div>
            )}
            <div className="gjbar">
                <button className={`gjround${micOn ? '' : ' off'}`} onClick={toggleMic} aria-label={micOn ? 'Mute' : 'Unmute'}>
                    <Icon name={micOn ? 'mic' : 'micoff'} size={22} />
                </button>
                <button className={`gjround${camOn ? '' : ' off'}`} onClick={toggleCam} aria-label={camOn ? 'Stop video' : 'Start video'}>
                    <Icon name={camOn ? 'video' : 'camoff'} size={22} />
                </button>
                {canFlip && (
                    <button className="gjround" onClick={() => void flip()} aria-label="Switch camera">
                        <Icon name="flip" size={22} />
                    </button>
                )}
                <button className={`gjround${call?.handUp ? ' lit' : ''}`} onClick={() => call?.setHand(!call.handUp)} aria-label={call?.handUp ? 'Lower hand' : 'Raise hand'} aria-pressed={!!call?.handUp}>
                    <Icon name="hand" size={22} />
                </button>
                <button className="gjround" onClick={() => setChatOpen((o) => !o)} aria-label="Chat">
                    <Icon name="chat" size={22} />
                    {unread > 0 && !chatOpen && <span className="gjbadge">{unread}</span>}
                </button>
                <button
                    className="gjround end"
                    onClick={() => {
                        callRef.current?.close('left');
                        callRef.current = null;
                        setStep('left');
                    }}
                    aria-label="Leave"
                >
                    <Icon name="hangup" size={22} />
                </button>
            </div>
        </div>
    );
}

const gjCss = `
.gjacct{display:flex;align-items:center;gap:12px;padding:12px;border-radius:14px;background:rgba(255,255,255,.06);border:1px solid rgba(255,255,255,.12)}
.gjacct b{display:block;font-size:16px}
.gjacct small{display:block;font-size:12.5px;opacity:.75;margin-top:2px}
.gjacctav{width:42px;height:42px;flex:none;border-radius:50%;display:grid;place-items:center;font-weight:800;font-size:18px;background:#C2410C;color:#fff}
.gjlink{align-self:flex-start;background:none;border:0;padding:0;color:inherit;opacity:.75;text-decoration:underline;font:inherit;font-size:13px;cursor:pointer}

.gj,.gjcall{--bg:#0F1418;--card:#182027;--line:#26313A;--ink:#F4F6F8;--muted:#9AA6B2;--accent:#F97316;--good:#22C55E;--bad:#F87171;font-family:Inter,system-ui,-apple-system,'Segoe UI',Roboto,sans-serif;color:var(--ink);background:var(--bg)}
.gj{min-height:100dvh;background:radial-gradient(1200px 600px at 80% -10%,rgba(249,115,22,.18),transparent 60%),var(--bg)}
.gj *,.gjcall *{box-sizing:border-box}
.gjhead{display:flex;align-items:center;gap:10px;padding:14px 18px;padding-top:calc(14px + env(safe-area-inset-top))}
.gjlogo{display:grid;place-items:center;width:34px;height:34px;border-radius:10px;background:#1E262D;font-weight:900;font-size:16px;letter-spacing:-.04em}
.gjlogo span{color:var(--accent)}
.gjhead b{font-size:17px}
.gjtag{font-size:11px;font-weight:800;letter-spacing:.08em;text-transform:uppercase;padding:3px 8px;border-radius:99px;background:rgba(249,115,22,.16);color:#FDBA74}
.gjoff{margin-left:auto;font-size:12.5px;color:#FCD34D}
.gjmain{max-width:980px;margin:0 auto;padding:8px 16px calc(32px + env(safe-area-inset-bottom))}
.gjcard{background:var(--card);border:1px solid var(--line);border-radius:20px;padding:20px}
.gjcard h1{font-size:clamp(22px,4vw,30px);line-height:1.15;margin:4px 0 6px;letter-spacing:-.01em}
.gjcard h2{font-size:18px;margin:0 0 4px}
.gjcenter{display:flex;flex-direction:column;align-items:center;text-align:center;gap:10px;max-width:520px;margin:10vh auto 0;padding:32px 24px}
.gjcenter svg{color:var(--accent)}
.gjmuted{color:var(--muted);margin:0}
.gjsmall{font-size:13px}
.gjkicker{font-size:12px;font-weight:800;letter-spacing:.1em;text-transform:uppercase;color:#FDBA74}
.gjjoin{display:grid;grid-template-columns:minmax(0,1.15fr) minmax(0,1fr);gap:16px;align-items:start}
@media (max-width:820px){.gjjoin{grid-template-columns:minmax(0,1fr)}}
.gjprev{position:relative;margin-top:14px;aspect-ratio:16/10;border-radius:16px;overflow:hidden;background:#0B0F12;border:1px solid var(--line)}
.gjprev video{transform-origin:center}
.gjprevoff,.gjstagewait{position:absolute;inset:0;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:10px;color:var(--muted);text-align:center;padding:16px}
.gjav{display:grid;place-items:center;width:64px;height:64px;border-radius:50%;background:linear-gradient(135deg,#F97316,#DB2777);color:#fff;font-weight:800;font-size:26px}
.gjav.big{width:110px;height:110px;font-size:44px}
.gjprevbar{position:absolute;left:0;right:0;bottom:12px;display:flex;justify-content:center;gap:12px}
.gjlink{position:absolute;top:10px;right:10px;background:rgba(0,0,0,.5);color:#fff;border:0;border-radius:99px;padding:6px 12px;font:inherit;font-size:12.5px;cursor:pointer}
.gjround{position:relative;display:grid;place-items:center;width:52px;height:52px;border-radius:50%;border:0;background:rgba(255,255,255,.14);color:#fff;cursor:pointer;backdrop-filter:blur(8px);-webkit-backdrop-filter:blur(8px);transition:transform .12s,background .15s}
.gjround:active{transform:scale(.94)}
.gjround.off{background:#fff;color:#111}
.gjround.lit{background:#FBBF24;color:#111}
.gjround.end{background:#DC2626;width:64px;border-radius:26px}
.gjround.sm{width:40px;height:40px}
.gjround:disabled{opacity:.5}
.gjround:focus-visible,.gjbtn:focus-visible{outline:2px solid #FDBA74;outline-offset:2px}
.gjbadge{position:absolute;top:-2px;right:-2px;min-width:18px;height:18px;border-radius:9px;background:var(--accent);font-size:11px;font-weight:800;display:grid;place-items:center;padding:0 4px}
.gjform{display:flex;flex-direction:column;gap:12px}
.gjform label{display:flex;flex-direction:column;gap:5px;font-size:13px;color:var(--muted)}
.gjform select.gjphone{height:46px;border-radius:12px;border:1px solid var(--line);background:#10161B;color:var(--ink);font:inherit}
.gjform .phoneccshow{border-radius:12px;color:var(--ink);background:#10161B;min-height:46px}
.gjform input:not([type=checkbox]){height:46px;border-radius:12px;border:1px solid var(--line);background:#10161B;color:var(--ink);padding:0 14px;font:inherit;font-size:16px}
.gjform input:focus{outline:2px solid rgba(249,115,22,.6);outline-offset:0;border-color:transparent}
.gjpin{letter-spacing:.3em;font-variant-numeric:tabular-nums;font-size:20px!important}
.gjcheck{flex-direction:row!important;align-items:flex-start;gap:10px!important;line-height:1.4;cursor:pointer}
.gjcheck input{width:20px;height:20px;margin-top:1px;flex:none;accent-color:var(--accent)}
.gjerr{color:var(--bad);margin:0;font-size:13.5px}
.gjbtn{height:46px;padding:0 20px;border-radius:14px;border:1px solid var(--line);background:#222C34;color:var(--ink);font:inherit;font-weight:700;font-size:15px;cursor:pointer}
.gjbtn.primary{background:linear-gradient(135deg,#F97316,#EA580C);border-color:transparent;color:#fff;box-shadow:0 10px 24px -10px rgba(249,115,22,.7)}
.gjbtn:disabled{opacity:.6}
.gjwide{width:100%;height:52px;font-size:16px}
.gjrow{display:flex;gap:10px;flex-wrap:wrap;justify-content:center}
.gjbig{font-size:54px}
.gjspin{width:38px;height:38px;border-radius:50%;border:3px solid rgba(255,255,255,.15);border-top-color:var(--accent);animation:gjspin .9s linear infinite}
@keyframes gjspin{to{transform:rotate(360deg)}}
.gjwait{margin:0}
.gjpulse{position:relative;width:76px;height:76px;margin:6px 0}
.gjpulse::before,.gjpulse::after,.gjpulse span{content:'';position:absolute;inset:0;border-radius:50%;border:2px solid var(--accent);animation:gjpulse 2s ease-out infinite}
.gjpulse::after{animation-delay:.66s}.gjpulse span{animation-delay:1.33s}
@keyframes gjpulse{from{transform:scale(.4);opacity:1}to{transform:scale(1.2);opacity:0}}
.gjcall{position:fixed;inset:0;overflow:hidden;background:#05080A}
.gjstage{position:absolute;inset:0}
.gjstage video{object-fit:cover}
@media (min-width:900px){.gjstage video{object-fit:contain!important}}
.gjstagewait p{color:#D3DAE0;font-size:16px}
.gjtop{position:absolute;left:0;right:0;top:0;display:flex;align-items:flex-start;justify-content:space-between;gap:10px;flex-wrap:wrap;padding:14px 16px;padding-top:calc(14px + env(safe-area-inset-top));background:linear-gradient(180deg,rgba(0,0,0,.55),transparent)}
.gjtitle{display:flex;flex-direction:column}
.gjtitle b{font-size:16px}
.gjtitle small{color:#C7D0D8;font-size:12.5px}
.gjtalk{font-size:12.5px;font-weight:700;padding:6px 12px;border-radius:99px;background:rgba(0,0,0,.5);backdrop-filter:blur(8px)}
.gjtalk.t-private,.gjtalk.t-all{background:rgba(34,197,94,.85);color:#04210F}
.gjex{position:absolute;left:14px;bottom:calc(96px + env(safe-area-inset-bottom));max-width:min(320px,calc(100vw - 150px));display:flex;flex-direction:column;gap:3px;padding:12px 14px;border-radius:16px;background:rgba(15,20,24,.78);backdrop-filter:blur(10px);-webkit-backdrop-filter:blur(10px);border:1px solid rgba(255,255,255,.08)}
.gjex small{font-size:11px;font-weight:800;letter-spacing:.08em;text-transform:uppercase;color:#FDBA74}
.gjex b{font-size:18px;line-height:1.2}
.gjex span{font-size:13.5px;color:#D3DAE0}
.gjdots{display:flex;gap:5px;margin-top:4px}
.gjdots i{width:18px;height:6px;border-radius:3px;background:rgba(255,255,255,.2)}
.gjdots i.on{background:var(--accent)}
.gjrest{margin-top:4px;font-weight:800;font-size:15px!important;color:#FCD34D!important;font-variant-numeric:tabular-nums}
.gjself{position:absolute;right:14px;bottom:calc(96px + env(safe-area-inset-bottom));width:clamp(96px,22vw,200px);aspect-ratio:3/4;border-radius:16px;overflow:hidden;background:#1E262D;display:grid;place-items:center;border:2px solid rgba(255,255,255,.15);box-shadow:0 10px 30px -10px rgba(0,0,0,.6)}
@media (min-width:700px){.gjself{aspect-ratio:16/10}}
.gjselfmute{position:absolute;top:6px;left:6px;display:grid;place-items:center;width:22px;height:22px;border-radius:50%;background:#DC2626;color:#fff}
.gjbar{position:absolute;left:0;right:0;bottom:0;display:flex;justify-content:center;gap:12px;padding:14px 12px calc(16px + env(safe-area-inset-bottom));background:linear-gradient(0deg,rgba(0,0,0,.6),transparent)}
.gjchat{position:absolute;right:12px;bottom:calc(92px + env(safe-area-inset-bottom));width:min(360px,calc(100vw - 24px));height:min(420px,55dvh);display:flex;flex-direction:column;border-radius:18px;background:rgba(18,24,29,.96);border:1px solid var(--line);box-shadow:0 20px 50px -16px rgba(0,0,0,.7);z-index:3}
.gjchath{display:flex;align-items:center;justify-content:space-between;padding:12px 14px;border-bottom:1px solid var(--line)}
.gjx{background:none;border:0;color:var(--muted);cursor:pointer}
.gjchatl{flex:1;overflow-y:auto;display:flex;flex-direction:column;gap:6px;padding:12px}
.gjmsg{align-self:flex-start;max-width:80%;padding:8px 12px;border-radius:14px 14px 14px 4px;background:#26313A;font-size:14px;overflow-wrap:anywhere}
.gjmsg.mine{align-self:flex-end;border-radius:14px 14px 4px 14px;background:#EA580C}
.gjmsg small{opacity:.75;font-size:11px}
.gjchatf{display:flex;gap:8px;padding:10px;border-top:1px solid var(--line)}
.gjchatf input{flex:1;height:40px;border-radius:20px;border:1px solid var(--line);background:#10161B;color:var(--ink);padding:0 14px;font:inherit;font-size:15px}
@media (prefers-reduced-motion:reduce){.gjpulse::before,.gjpulse::after,.gjpulse span,.gjspin{animation:none}}
`;
