// Full-screen call view for a client. A client is only ever connected to their own trainer,
// so this screen shows the trainer's video and the client's own preview, nothing else.
import { useEffect, useRef, useState } from 'react';
import { ChatPanel } from './ChatPanel';
import { WorkoutFlow } from './WorkoutFlow';
import { Confetti, Lifter } from '../fun/Anim';
import { ReelCard } from '../fun/ReelCard';
import { clientReel } from '../fun/reelClips';
import { doneQuotes, QUOTES, useQuote, useRotatingQuote } from '../fun/quotes';
import { useNow, useStore } from '../store';
import { lookOf } from '../data';
import { buzz } from '../mobile';
import { Avatar, clock, Icon } from '../ui';
import { useCalls } from './CallProvider';
import { roomFor } from './config';
import { callStatusText } from './status';
import { VideoView } from './VideoView';

// Phones (and phones turned sideways): coach video on top, the workout docked below it, labels on the buttons
const PHONE_Q = '(max-width: 640px), (max-height: 500px) and (pointer: coarse)';
const useIsPhone = () => {
    const [phone, setPhone] = useState(() => typeof window.matchMedia === 'function' && window.matchMedia(PHONE_Q).matches);
    useEffect(() => {
        if (typeof window.matchMedia !== 'function') return;
        const m = window.matchMedia(PHONE_Q);
        const f = () => setPhone(m.matches);
        f();
        m.addEventListener?.('change', f);
        return () => m.removeEventListener?.('change', f);
    }, []);
    return phone;
};

type Lock = { release: () => Promise<void> };
/** Keep the screen on during the session, so the phone doesn't dim or lock between sets. */
const useWakeLock = (on: boolean) => {
    useEffect(() => {
        if (!on) return;
        const wl = (navigator as unknown as { wakeLock?: { request: (t: 'screen') => Promise<Lock> } }).wakeLock;
        if (!wl) return;
        let lock: Lock | null = null;
        let alive = true;
        const get = () => {
            if (document.visibilityState !== 'visible') return;
            wl.request('screen')
                .then((l) => {
                    if (alive) lock = l;
                    else void l.release().catch(() => undefined);
                })
                .catch(() => undefined);
        };
        get();
        document.addEventListener('visibilitychange', get);
        return () => {
            alive = false;
            document.removeEventListener('visibilitychange', get);
            void lock?.release().catch(() => undefined);
        };
    }, [on]);
};

const CallButton = ({
    label,
    icon,
    onClick,
    off,
    end,
    raised,
    disabled,
    badge = 0,
}: {
    badge?: number;
    label: string;
    icon: string;
    onClick: () => void;
    off?: boolean;
    end?: boolean;
    raised?: boolean;
    disabled?: boolean;
}) => (
    <div className="callctl">
        <button
            className={`callbtn${off ? ' off' : ''}${end ? ' end' : ''}${raised ? ' raised' : ''}`}
            aria-label={label}
            aria-pressed={raised}
            disabled={disabled}
            onClick={onClick}
        >
            <Icon name={icon} size={22} />
            {badge > 0 && <span className="callbadge">{badge > 9 ? '9+' : badge}</span>}
        </button>
        <span>{label}</span>
    </div>
);

export const CallRoom = () => {
    const { state, role, openLogger } = useStore();
    const c = useCalls();
    useNow(1000);
    const coach = state.trainer.name;
    const bestMs = useRef(0);
    const lastWorkout = useRef('');
    const waitQuote = useRotatingQuote(QUOTES.waiting(coach));
    const myGender = role.kind === 'client' ? state.clients.find((x) => x.id === role.clientId)?.gender : undefined;
    const look = lookOf(state);
    const doneQuote = useQuote(doneQuotes(look.funCopy ? myGender : undefined));
    const [chatOpen, setChatOpen] = useState(false);
    const [peekHidden, setPeekHidden] = useState('');
    const phone = useIsPhone();
    const [pipMini, setPipMini] = useState(false);
    const [fill, setFill] = useState(false);
    useWakeLock(role.kind === 'client' && c.clientCallOpen);
    useEffect(() => {
        if (!c.clientCallOpen) setChatOpen(false);
    }, [c.clientCallOpen]);

    if (role.kind !== 'client' || !c.clientCallOpen) {
        bestMs.current = 0;
        lastWorkout.current = '';
        return null;
    }
    const client = state.clients.find((x) => x.id === role.clientId);
    if (!client) return null;
    const first = client.name.split(' ')[0];

    const chatRoom = roomFor(client.trainerId, client.id);
    const call = c.getCall(chatRoom);
    if (call) bestMs.current = Math.max(bestMs.current, call.connectedMs());
    const remote = call?.status === 'connected' ? call.remoteStream : null;
    const meta = call?.remoteMeta;
    if (meta?.workout) lastWorkout.current = meta.workout;
    const talk = remote ? call?.remoteTalk : null;
    const prog = meta?.progress;
    const restLeft = prog?.restLeft && call ? Math.max(0, prog.restLeft - Math.floor((Date.now() - call.remoteMetaAt) / 1000)) : 0;
    const js = c.joinState;

    // The coach ended a session this client actually took part in: celebrate
    if ((js === 'ended' || call?.status === 'ended') && bestMs.current > 0) {
        const mins = Math.max(1, Math.round(bestMs.current / 60000));
        return (
            <div className="callroom" role="dialog" aria-label="Session complete">
                {look.celebrations && look.animations && <Confetti />}
                <div className="donewrap">
                    <Lifter size={130} tone="#fff" />
                    <h2>Session crushed!</h2>
                    <p>
                        {coach} ended the session. Great work today, {first}.
                    </p>
                    <div className="donestats">
                        <div>
                            <b className="num">{mins}</b>
                            <span>minutes with {coach}</span>
                        </div>
                        {lastWorkout.current && (
                            <div>
                                <b>{lastWorkout.current}</b>
                                <span>workout</span>
                            </div>
                        )}
                    </div>
                    <p className="waitquote">"{doneQuote}"</p>
                    <div className="row" style={{ marginTop: 8, justifyContent: 'center' }}>
                        <button
                            className="btn primary"
                            onClick={() => {
                                const sid = state.sessions
                                    .filter((s) => s.clientId === client.id && (s.status === 'completed' || s.status === 'live'))
                                    .sort((a, b) => b.start.localeCompare(a.start))[0]?.id;
                                c.closeClientCall();
                                openLogger({ clientId: client.id, sessionId: sid });
                            }}
                        >
                            <Icon name="clipboard" size={16} /> Log your sets
                        </button>
                        <button className="btn" onClick={c.closeClientCall}>
                            Close
                        </button>
                    </div>
                </div>
            </div>
        );
    }

    const message = c.mediaError
        ? c.mediaError
        : js === 'ended'
          ? `${coach} ended the session`
          : js === 'over'
            ? "This session's time is over"
            : js === 'waiting'
              ? `Waiting for ${coach} to start the session`
              : js === 'connecting' && !call
                ? 'Checking the session'
                : !c.stream
                  ? 'Starting your camera'
                  : callStatusText(call?.status, coach, c.signalStatus, 'client');
    const closed = js === 'ended' || js === 'over';
    const handLowered = !c.myHandUp && !!call?.handLoweredAt && Date.now() - call.handLoweredAt < 6000;
    const mySession =
        state.sessions.find((s) => s.clientId === client.id && s.status === 'live') ??
        state.sessions.filter((s) => s.clientId === client.id && s.status === 'scheduled').sort((a, b) => a.start.localeCompare(b.start))[0];
    const workout =
        meta && (meta.exercise || meta.finished) && call ? (
            <WorkoutFlow meta={meta} metaAt={call.remoteMetaAt} canAct={!!remote} coach={coach} onAct={c.sendAct} dock={phone} intro={look.exerciseIntro && look.animations} />
        ) : null;

    return (
        <div className={`callroom${phone ? ' phone' : ''}${phone && workout ? ' hasdock' : ''}`} role="dialog" aria-label={`Video session with ${coach}`}>
            <div className="callhead">
                <div style={{ minWidth: 0 }}>
                    <b>
                        <span className={`callconn${remote ? ' on' : ''}`} aria-hidden />
                        Session with {coach}
                    </b>
                    <div className="callsub">{remote && call ? `Connected with ${coach} · ${clock(call.connectedMs())}` : message}</div>
                </div>
            </div>
            <div className="callnotes">
            {remote && call?.remoteMicOn === false && talk !== 'muted' && (
                <div className="talkbanner" role="status">
                    <Icon name="micoff" size={16} /> {coach} has muted their mic.
                </div>
            )}
            {talk === 'muted' && (
                <div className="talkbanner" role="status">
                    <Icon name="micoff" size={16} /> {coach}'s mic is muted for now.
                </div>
            )}
            {c.myHandUp && (
                <div className="talkbanner hand" role="status">
                    <Icon name="hand" size={16} /> Your hand is raised. {coach} can see it{remote ? '' : ' once the call connects'}.
                </div>
            )}
            {handLowered && (
                <div className="talkbanner" role="status">
                    <Icon name="hand" size={16} /> {coach} lowered your hand.
                </div>
            )}
            </div>
            <div className="callstage">
                {remote && call?.remoteCamOn === false ? (
                    <div className="callcamoff">
                        <Avatar name={coach} size={phone ? 120 : 150} tone="var(--accent)" />
                        <b>{coach}</b>
                        <span>
                            <Icon name="camoff" size={15} /> Camera off for now. You can still hear {coach.split(' ')[0]}.
                        </span>
                    </div>
                ) : remote ? (
                    <VideoView stream={remote} fit={phone && fill ? 'cover' : 'contain'} />
                ) : (
                    <div className={`callwait lobby${closed || c.mediaError ? ' over' : ''}`}>
                        <div className="lbpair" aria-hidden>
                            <span className="lbme">
                                {c.stream && c.camOn ? <VideoView stream={c.stream} mirror={c.facing === 'user'} /> : <Avatar name={client.name} size={phone ? 72 : 84} />}
                                <small>You</small>
                            </span>
                            <span className={`lblink${closed || c.mediaError ? ' off' : ''}`}>
                                <i />
                                <i />
                                <i />
                            </span>
                            <span className={`lbcoach${closed || c.mediaError ? '' : ' pulse'}`}>
                                <Avatar name={coach} size={phone ? 72 : 84} tone="var(--accent)" />
                                <small>{coach.split(' ')[0]}</small>
                            </span>
                        </div>
                        <h3 className="lbtitle">
                            {c.mediaError || closed ? message : js === 'waiting' ? `Waiting for ${coach}` : `Connecting to ${coach}`}
                        </h3>
                        {!c.mediaError && !closed && (
                            <p className="lbsub">
                                {js === 'waiting' ? "You'll be let in the moment the session starts." : c.signalStatus === 'reconnecting' ? 'The connection dropped. Reconnecting…' : 'This usually takes a few seconds.'}
                            </p>
                        )}
                        {c.mediaError ? (
                            <button className="btn primary" onClick={() => void c.start()}>
                                Try again
                            </button>
                        ) : (
                            !closed && (
                                <div className="lbchecks">
                                    <button className={`lbchk ${!c.stream ? 'wait' : c.camOn ? 'ok' : 'warn'}`} onClick={c.toggleCam} disabled={!c.stream}>
                                        <Icon name={c.camOn ? 'video' : 'camoff'} size={15} /> {!c.stream ? 'Starting camera' : c.camOn ? 'Camera on' : 'Camera off'}
                                    </button>
                                    <button className={`lbchk ${c.micOn ? 'ok' : 'warn'}`} onClick={c.toggleMic} disabled={!c.stream}>
                                        <Icon name={c.micOn ? 'mic' : 'micoff'} size={15} /> {c.micOn ? 'Mic on' : 'Muted'}
                                    </button>
                                    <span className={`lbchk ${c.signalStatus === 'reconnecting' ? 'warn' : 'wait'}`}>
                                        <span className="lbspin" aria-hidden /> {js === 'waiting' ? 'Session not started' : 'Connecting'}
                                    </span>
                                </div>
                            )
                        )}
                        {!c.mediaError && !closed && !phone && <ReelCard className="rcwait" {...clientReel(state, mySession, false)} />}
                        {!c.mediaError && !closed && <p className="waitquote">{waitQuote}</p>}
                    </div>
                )}
                {phone && remote && call?.remoteCamOn !== false && (
                    <button className="callfit" onClick={() => setFill((f) => !f)} aria-label={fill ? 'Show the whole picture' : 'Fill the screen'}>
                        <Icon name={fill ? 'shrink' : 'expand'} size={16} />
                    </button>
                )}
                {c.stream && remote && (
                    <div
                        className={`pip${phone && pipMini ? ' mini' : ''}`}
                        onClick={phone ? () => setPipMini((m) => !m) : undefined}
                        title={phone ? (pipMini ? 'Show your camera bigger' : 'Make your camera smaller') : undefined}
                    >
                        {c.camOn ? (
                            <VideoView stream={c.stream} mirror={c.facing === 'user'} />
                        ) : (
                            <div className="pipoff">
                                <Avatar name={client.name} size={phone && pipMini ? 40 : 52} tone="var(--accent)" />
                                <small>Camera off</small>
                            </div>
                        )}
                        {!c.micOn && (
                            <span className="vmuted pipmute" aria-label="You are muted">
                                <Icon name="micoff" size={12} />
                            </span>
                        )}
                    </div>
                )}
                {!phone && workout}
            </div>
            {phone && workout && <div className="calldock">{workout}</div>}
            {(() => {
                const last = c.chatFor(chatRoom).filter((m) => !m.mine).slice(-1)[0];
                const show = !chatOpen && last && c.chatUnread(chatRoom) > 0 && Date.now() - last.at < 10000 && peekHidden !== last.id;
                return show ? (
                    <button
                        className="chatpeek"
                        onClick={() => {
                            setPeekHidden(last.id);
                            setChatOpen(true);
                        }}
                    >
                        <b>{coach}:</b> <span>{last.text}</span>
                    </button>
                ) : null;
            })()}
            {chatOpen && (
                <div className="chatdrawer">
                    <ChatPanel room={chatRoom} other={coach} as="client" connected={!!remote} dark autoFocus onClose={() => setChatOpen(false)} />
                </div>
            )}
            <div className="callbar">
                <CallButton label={c.micOn ? 'Mute' : 'Unmute'} icon={c.micOn ? 'mic' : 'micoff'} off={!c.micOn} onClick={c.toggleMic} />
                <CallButton label={c.camOn ? 'Stop video' : 'Start video'} icon={c.camOn ? 'video' : 'camoff'} off={!c.camOn} onClick={c.toggleCam} />
                <CallButton label={c.myHandUp ? 'Lower hand' : 'Raise hand'} icon="hand" raised={c.myHandUp} disabled={!c.stream || !call} onClick={() => {
                        buzz(20);
                        c.toggleHand();
                    }} />
                <CallButton
                    label="Chat"
                    icon="chat"
                    raised={chatOpen}
                    badge={chatOpen ? 0 : c.chatUnread(chatRoom)}
                    onClick={() => {
                        buzz(10);
                        setChatOpen((o) => !o);
                    }}
                />
                {c.canFlip && <CallButton label="Flip camera" icon="flip" onClick={() => void c.flip()} />}
                <CallButton label={js === 'open' ? 'Leave' : 'Close'} icon="hangup" end onClick={c.closeClientCall} />
            </div>
        </div>
    );
};
