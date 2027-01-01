// Incoming call for a client: the moment Navin starts a session with them (an instant one from "Start now",
// or a booked one), their app rings like a phone call, on any page of the app.
// - Full-screen ringing card with Join and Not now, a ringtone and vibration, and a flashing tab title.
// - When the tab is in the background, a system notification too (if the client allowed alerts).
// - Rings for 45 seconds, then shrinks to a "Navin is live" bar until the session ends or they join.
// With call alerts on, the server also sends a Web Push notification, so the phone rings with Vinner
// closed or locked; tapping it opens Vinner on this screen, ready to join.
import { sessionPlan } from '../data';
import { useEffect, useRef, useState } from 'react';
import { buzz } from '../mobile';
import { useStore } from '../store';
import { Avatar, fmtTime, Icon } from '../ui';
import { useCalls } from './CallProvider';
import { BusyButton } from '../components/Busy';
import { enablePush, needsHomeScreen, pushIsOn, pushSupported, testPush, type PushResult } from '../cloud/push';
import { audioContext, soundReady } from './useSpeaking';

const RING_MS = 45000;
const SEEN_KEY = 'vinner-ring-seen';
const ANSWER_KEY = 'vinner-answered';

/** The client tapped a call alert: open the call screen without ringing again. */
const markAnswered = () => {
    try {
        window.sessionStorage.setItem(ANSWER_KEY, String(Date.now()));
    } catch {
        // fine
    }
};
const takeAnswered = () => {
    try {
        const at = Number(window.sessionStorage.getItem(ANSWER_KEY) ?? 0);
        window.sessionStorage.removeItem(ANSWER_KEY);
        return Date.now() - at < 3 * 60000;
    } catch {
        return false;
    }
};
if (typeof window !== 'undefined') {
    // Opened from a call alert
    try {
        const u = new URL(window.location.href);
        if (u.searchParams.has('answer')) {
            markAnswered();
            u.searchParams.delete('answer');
            window.history.replaceState(null, '', u.pathname + u.search + u.hash);
        }
    } catch {
        // fine
    }
    navigator.serviceWorker?.addEventListener('message', (e) => {
        if ((e.data as { vinner?: string } | null)?.vinner === 'answer') {
            markAnswered();
            window.dispatchEvent(new Event('vinner-answer'));
        }
    });
}

/** One ring: a bright rising three-note phrase, played twice. */
const ringOnce = () => {
    const ac = audioContext();
    if (!ac) return;
    try {
        if (ac.state === 'suspended') ac.resume().catch(() => undefined);
        const t0 = ac.currentTime + 0.02;
        [0, 0.55].forEach((rep) =>
            [784, 988, 1319].forEach((f, i) => {
                const at = t0 + rep + i * 0.13;
                const o = ac.createOscillator();
                const g = ac.createGain();
                o.type = 'triangle';
                o.frequency.value = f;
                g.gain.setValueAtTime(0.0001, at);
                g.gain.exponentialRampToValueAtTime(0.2, at + 0.015);
                g.gain.exponentialRampToValueAtTime(0.0001, at + 0.32);
                o.connect(g).connect(ac.destination);
                o.start(at);
                o.stop(at + 0.36);
            }),
        );
    } catch {
        // no audio on this device
    }
};

export const alertsSupported = () => typeof window !== 'undefined' && 'Notification' in window;

/** A system notification; via the service worker when there is one (Android needs that). */
const notify = async (title: string, body: string) => {
    if (!alertsSupported() || Notification.permission !== 'granted') return null;
    const opts = { body, tag: 'vinner-call', renotify: true, requireInteraction: true, icon: '/icons/icon-192.png', badge: '/icons/icon-192.png' } as NotificationOptions;
    try {
        const reg = 'serviceWorker' in navigator ? await navigator.serviceWorker.getRegistration() : undefined;
        if (reg) {
            await reg.showNotification(title, opts);
            return () => reg.getNotifications({ tag: 'vinner-call' }).then((ns) => ns.forEach((n) => n.close())).catch(() => undefined);
        }
        const n = new Notification(title, opts);
        n.onclick = () => {
            window.focus();
            n.close();
        };
        return () => n.close();
    } catch {
        return null;
    }
};

const seenKeys = (): string[] => {
    try {
        return JSON.parse(window.sessionStorage.getItem(SEEN_KEY) ?? '[]');
    } catch {
        return [];
    }
};
const markSeen = (k: string) => {
    try {
        window.sessionStorage.setItem(SEEN_KEY, JSON.stringify([...seenKeys().filter((x) => x !== k), k].slice(-20)));
    } catch {
        // fine
    }
};

export const IncomingCall = () => {
    const { state, role, view } = useStore();
    const c = useCalls();
    const [phase, setPhase] = useState<'idle' | 'ringing' | 'missed'>('idle');
    const [joining, setJoining] = useState(false);
    const [quiet, setQuiet] = useState(false);
    const [muted, setMuted] = useState(false);
    const keyRef = useRef('');
    const isClient = role.kind === 'client';
    const rs = c.myRoomState;
    const key = isClient && c.joinState === 'open' && rs?.live ? `${role.clientId}:${rs.startedAt}` : '';
    const coach = state.trainer.name;
    const first = coach.split(' ')[0];
    const session = isClient
        ? state.sessions.filter((s) => s.clientId === role.clientId && s.status === 'live').sort((a, b) => b.start.localeCompare(a.start))[0]
        : undefined;
    const tpl = session ? sessionPlan(state, session) : undefined;
    const instant = !!session?.unplanned;

    // Unlock sound on the first tap anywhere, so the ring can play later without one
    useEffect(() => {
        if (!isClient) return;
        // Not just once: phones switch page sound off again after the app was in the background or the screen locked
        const unlock = () => {
            const ac = audioContext();
            if (ac && ac.state !== 'running' && ac.state !== 'closed') ac.resume().catch(() => undefined);
        };
        const evs = ['pointerdown', 'touchend', 'keydown'] as const;
        evs.forEach((e) => window.addEventListener(e, unlock, { capture: true, passive: true }));
        return () => evs.forEach((e) => window.removeEventListener(e, unlock, { capture: true }));
    }, [isClient]);

    // A new session started: ring (once per session, even across reloads of this tab)
    // Came in with the meet link: they are already on the call page, so no ring in their other tabs
    const viaLink = !!session?.viaLink;
    useEffect(() => {
        if (!key || viaLink) {
            keyRef.current = '';
            setPhase('idle');
            setJoining(false);
            return;
        }
        if (keyRef.current === key) return;
        keyRef.current = key;
        const answered = takeAnswered();
        if (answered && !c.clientCallOpen) {
            setQuiet(true);
            setPhase('ringing');
            return;
        }
        if (c.clientCallOpen || seenKeys().includes(key)) {
            setPhase('missed');
            return;
        }
        setQuiet(false);
        setPhase('ringing');
    }, [key, viaLink]);

    // Tapped the alert while Vinner was already open in the background
    useEffect(() => {
        const f = () => {
            if (!keyRef.current || c.clientCallOpen) return;
            takeAnswered();
            setQuiet(true);
            setPhase('ringing');
        };
        window.addEventListener('vinner-answer', f);
        return () => window.removeEventListener('vinner-answer', f);
    }, [c.clientCallOpen]);

    // Keep this browser's call alerts registered for whoever is signed in
    const { dataMode } = useStore();
    const clientId = role.kind === 'client' ? role.clientId : '';
    useEffect(() => {
        if (!clientId || dataMode !== 'cloud' || !pushSupported() || Notification.permission !== 'granted') return;
        void enablePush(false);
    }, [clientId, dataMode]);

    // In the call: nothing to show
    useEffect(() => {
        if (c.clientCallOpen && key) {
            markSeen(key);
            setPhase('idle');
            setJoining(false);
        }
    }, [c.clientCallOpen, key]);

    // Ringtone, vibration, tab title and system notification while ringing
    useEffect(() => {
        if (phase !== 'ringing' || quiet) return;
        const title = document.title;
        const startedAt = Date.now();
        let flip = false;
        const ring = () => {
            ringOnce();
            buzz([400, 200, 400]);
            // The phone kept the sound off (no tap on the page yet): offer a button for it
            window.setTimeout(() => setMuted(!soundReady()), 300);
        };
        ring();
        const t = window.setInterval(() => {
            if (Date.now() - startedAt > RING_MS) {
                setPhase('missed');
                return;
            }
            ring();
        }, 2600);
        const tt = window.setInterval(() => {
            flip = !flip;
            document.title = flip ? `${first} is calling you` : title;
        }, 1000);
        let close: (() => void) | null = null;
        let alive = true;
        // Hidden tab: show an alert, unless the server's call alert already does
        if (document.visibilityState === 'hidden' && !pushIsOn())
            void notify(`${first} is calling you`, instant ? 'Tap to join the session now.' : `Your ${tpl?.name ?? 'session'} has started. Tap to join.`).then((f) => {
                if (alive) close = f;
                else f?.();
            });
        return () => {
            alive = false;
            window.clearInterval(t);
            window.clearInterval(tt);
            document.title = title;
            close?.();
            navigator.vibrate?.(0);
        };
    }, [phase, quiet]);

    if (!isClient || phase === 'idle' || c.clientCallOpen) return null;

    const join = async () => {
        if (joining) return;
        setJoining(true);
        markSeen(key);
        buzz(15);
        await c.openClientCall();
        setJoining(false);
    };
    const later = () => {
        markSeen(key);
        setPhase('missed');
    };
    const subtitle = instant ? `${first} started an instant session and wants you in.` : `Your ${tpl?.name ? `${tpl.name} session` : 'session'} has started.`;

    // My sessions already has its own "is live now · Join" bar
    if (phase === 'missed' && view === 'sessions') return null;
    if (phase === 'missed')
        return (
            <div className="icbar" role="status">
                <span className="icbarav">
                    <Avatar name={coach} size={30} tone="var(--accent)" />
                    <i className="livedot" />
                </span>
                <span className="icbartext">
                    <b>{first} is live</b>
                    <small>{rs ? `Started ${fmtTime(new Date(rs.startedAt).toISOString())}` : 'Join any time'}</small>
                </span>
                <button className="btn primary sm" onClick={() => void join()} disabled={joining}>
                    <Icon name="video" size={15} /> Join
                </button>
            </div>
        );

    return (
        <div className="icall" role="alertdialog" aria-modal="true" aria-label={`${coach} is calling you`}>
            <div className="icbody">
                <span className="ickick">{instant ? 'Instant session' : 'Session starting'}</span>
                <div className="icav">
                    <i />
                    <i />
                    <i />
                    <Avatar name={coach} size={112} tone="var(--accent)" />
                </div>
                <h2>{coach} is calling you</h2>
                <p>{quiet ? 'Tap Join to connect.' : subtitle}</p>
                {muted && !quiet && (
                    <button
                        className="icsound"
                        onClick={() => {
                            const ac = audioContext();
                            void ac?.resume().then(() => {
                                ringOnce();
                                setMuted(!soundReady());
                            });
                        }}
                    >
                        <Icon name="volume" size={16} /> Tap for ring sound
                    </button>
                )}
                {tpl && (
                    <span className="icworkout">
                        <Icon name="dumbbell" size={15} /> {tpl.name}
                        {session ? ` · ${session.durationMin} min` : ''}
                    </span>
                )}
            </div>
            <div className="icacts">
                <div className="icact">
                    <button className="icbtn no" onClick={later} aria-label="Not now">
                        <Icon name="x" size={28} />
                    </button>
                    <span>Not now</span>
                </div>
                <div className="icact">
                    <button className="icbtn yes" onClick={() => void join()} disabled={joining} aria-label="Join the video call">
                        <Icon name="video" size={28} />
                    </button>
                    <span>{joining ? 'Joining' : 'Join'}</span>
                </div>
            </div>
        </div>
    );
};

/** Asks the client to turn on call alerts, so a session can ring even with Vinner closed. */
export const AlertsPrompt = () => {
    const { role, state, dataMode, notify } = useStore();
    const cloud = dataMode === 'cloud';
    const [res, setRes] = useState<PushResult | 'local-on' | null>(null);
    const [busy, setBusy] = useState(false);
    const [hidden, setHidden] = useState(() => {
        try {
            return window.localStorage.getItem('vinner-alerts-prompt') === 'off';
        } catch {
            return false;
        }
    });
    if (role.kind !== 'client' || hidden) return null;
    const perm = alertsSupported() ? Notification.permission : 'denied';
    const on = cloud ? pushIsOn() : perm === 'granted';
    if ((on && res !== 'on') || res === 'local-on') return null;
    if (!cloud && perm !== 'default') return null;
    // Server-side setup is not the client's business: no prompt, no "not set up" text
    if (res === 'noserver') return null;
    const first = state.trainer.name.split(' ')[0];
    const hide = () => {
        setHidden(true);
        try {
            window.localStorage.setItem('vinner-alerts-prompt', 'off');
        } catch {
            // fine
        }
    };
    const turnOn = async () => {
        setBusy(true);
        if (!cloud) {
            const p = await Notification.requestPermission();
            setBusy(false);
            if (p !== 'default') setRes('local-on');
            return;
        }
        const r = await enablePush(true);
        setBusy(false);
        setRes(r);
        if (r === 'on') {
            notify(`Call alerts are on. You'll get a ring when ${first} starts your session.`);
            void testPush().catch(() => undefined);
            window.setTimeout(hide, 4000);
        }
    };
    const homescreen = res === 'homescreen' || (res === null && needsHomeScreen());
    // Opened by Wi-Fi address (npm run dev:lan): its test certificate isn't trusted, so phones refuse call alerts
    const testAddress = /^\d+\.\d+\.\d+\.\d+$/.test(window.location.hostname);
    const msg: Partial<Record<PushResult, string>> = {
        denied: 'Alerts are blocked for Vinner in this browser. Allow notifications in the browser or phone settings, then try again.',
        unsupported: "This browser can't receive call alerts. Try Chrome, Edge, Firefox or Safari.",
        noserver: "Call alerts aren't set up on the server yet.",
        error: testAddress
            ? "Phones don't allow call alerts on this test address (its security certificate isn't a real one). They work on Vinner's real web address."
            : "Couldn't turn on alerts. Check your connection and try again.",
    };
    return (
        <div className="alertsask">
            <span className="alertsic">
                <Icon name="phone" size={18} />
            </span>
            <span className="alertstext">
                <b>{res === 'on' ? 'Call alerts are on' : `Get a ring when ${first} calls`}</b>
                <small>
                    {res === 'on'
                        ? 'A test alert is on its way.'
                        : homescreen
                            ? 'On iPhone, first add Vinner to your Home Screen: tap Share, then Add to Home Screen. Open it from there and turn alerts on.'
                            : res && msg[res as PushResult]
                                ? msg[res as PushResult]
                                : cloud
                                    ? "So you don't miss a session, even when Vinner is closed or your phone is locked."
                                    : "So you don't miss an instant session, even when Vinner is in the background."}
                </small>
            </span>
            {res !== 'on' && (
                <span className="alertsbtns">
                    {!homescreen && (
                        <BusyButton className="btn primary sm" busy={busy} busyLabel="Turning on…" onClick={() => void turnOn()}>
                            {res ? 'Try again' : 'Turn on'}
                        </BusyButton>
                    )}
                    <button className="btn ghost sm" onClick={hide}>
                        Not now
                    </button>
                </span>
            )}
        </div>
    );
};

export const incomingCss = `
.icall{position:fixed;inset:0;z-index:90;display:flex;flex-direction:column;justify-content:space-between;align-items:center;text-align:center;color:#fff;
 padding:calc(48px + env(safe-area-inset-top)) 24px calc(40px + env(safe-area-inset-bottom));
 background:radial-gradient(120% 70% at 50% 25%,rgba(var(--energy-rgb),.38),transparent 65%),linear-gradient(180deg,var(--night,#14181C),#0B0E11);animation:icIn .35s ease both}
.icbody{display:flex;flex-direction:column;align-items:center;gap:10px;margin-top:4vh}
.icsound{display:inline-flex;align-items:center;gap:7px;margin-top:4px;padding:9px 16px;border-radius:999px;border:1px solid rgba(255,255,255,.25);background:rgba(255,255,255,.1);color:#fff;font:inherit;font-size:14px;font-weight:700;cursor:pointer;animation:icIn .3s ease both}
.ickick{font-size:13px;font-weight:700;color:var(--energy-light);padding:5px 12px;border-radius:999px;background:rgba(255,255,255,.08)}
.icav{position:relative;display:grid;place-items:center;width:200px;height:200px;margin:14px 0 6px}
.icav .avatar{position:relative;z-index:1;box-shadow:0 0 0 4px rgba(255,255,255,.15),0 18px 40px rgba(0,0,0,.45);font-size:40px!important}
.icav i{position:absolute;inset:44px;border-radius:50%;border:2px solid rgba(var(--energy-rgb),.7);animation:icWave 2.4s ease-out infinite}
.icav i:nth-child(2){animation-delay:.8s}.icav i:nth-child(3){animation-delay:1.6s}
.icall h2{margin:0;font-size:26px;font-weight:850;letter-spacing:-.01em}
.icall p{margin:0;max-width:320px;color:#C9D1D9;font-size:15px}
.icworkout{display:inline-flex;align-items:center;gap:7px;margin-top:6px;padding:7px 14px;border-radius:12px;background:rgba(255,255,255,.07);font-size:13.5px;font-weight:650}
.icacts{display:flex;justify-content:center;gap:72px;width:100%}
.icact{display:flex;flex-direction:column;align-items:center;gap:9px;font-size:13.5px;font-weight:650;color:#E6EDF3}
.icbtn{width:72px;height:72px;padding:0;border-radius:50%;border:0;display:grid;place-items:center;color:#fff;cursor:pointer;transition:transform .12s}
.icbtn:active{transform:scale(.92)}
.icbtn.no{background:#B42318}
.icbtn.yes{background:#1E9E45;box-shadow:0 0 0 0 rgba(30,158,69,.6);animation:icJoin 1.6s ease-out infinite}
.icbtn.yes svg{animation:icShake 1.3s ease-in-out infinite}
.icbtn:disabled{opacity:.6;animation:none}
.icbtn:focus-visible{outline:3px solid #fff;outline-offset:3px}
.icbar{position:fixed;z-index:60;left:50%;bottom:calc(96px + env(safe-area-inset-bottom));transform:translateX(-50%);width:min(440px,calc(100% - 20px));
 display:flex;align-items:center;gap:10px;padding:8px 8px 8px 10px;border-radius:16px;background:var(--night,#14181C);color:#fff;box-shadow:0 14px 34px rgba(0,0,0,.4);animation:rise .3s both}
.icbarav{position:relative;flex:none}
.icbarav .livedot{position:absolute;right:-1px;bottom:-1px;border:2px solid var(--night,#14181C)}
.icbartext{flex:1;min-width:0;display:flex;flex-direction:column}
.icbartext b{font-size:14px}
.icbartext small{font-size:12px;color:#AEB7C0}
@media (min-width:861px){.icbar{bottom:22px;left:auto;right:22px;transform:none}}
.alertsask{display:flex;align-items:center;gap:12px;flex-wrap:wrap;margin:0 0 14px;padding:12px 14px;border-radius:14px;border:1px solid var(--line);background:var(--surface)}
.alertsic{flex:none;width:36px;height:36px;border-radius:50%;display:grid;place-items:center;background:var(--accent-soft);color:var(--accent)}
.alertstext{flex:1;min-width:200px;display:flex;flex-direction:column}
.alertstext b{font-size:14px}
.alertstext small{font-size:12.5px;color:var(--muted)}
.alertsbtns{display:flex;gap:6px}
@keyframes icIn{from{opacity:0;transform:scale(1.03)}to{opacity:1;transform:none}}
@keyframes icWave{0%{transform:scale(1);opacity:.9}100%{transform:scale(2.1);opacity:0}}
@keyframes icJoin{0%{box-shadow:0 0 0 0 rgba(30,158,69,.6)}100%{box-shadow:0 0 0 18px rgba(30,158,69,0)}}
@keyframes icShake{0%,60%,100%{transform:rotate(0)}10%,30%,50%{transform:rotate(-12deg)}20%,40%{transform:rotate(12deg)}}
@media (max-height:560px){.icav{width:140px;height:140px;margin:4px 0}.icav .avatar{width:84px!important;height:84px!important}.icbody{margin-top:0}.icall{padding-top:calc(20px + env(safe-area-inset-top))}}
@media (prefers-reduced-motion:reduce){.icav i,.icbtn.yes,.icbtn.yes svg,.icall{animation:none}}
`;
