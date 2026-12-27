import { sessionPlan } from '../data';
import { useState } from 'react';
// One tile in the trainer's video grid, plus the trainer's own "You" tile.
import { sessionClient } from '../data';
import type { Session } from '../data';
import { useNow, useStore } from '../store';
import { Avatar, clock, Icon } from '../ui';
import { useCalls } from '../video/CallProvider';
import { roomFor } from '../video/config';
import { callStatusText } from '../video/status';
import { useSpeaking } from '../video/useSpeaking';
import { VideoView, type VideoShape } from '../video/VideoView';
import { exKey } from '../workouts';

export const VideoTile = ({
    session,
    selected,
    pinned,
    big = false,
    onSelect,
    onPin,
    handOrder = 0,
    keyNum = 0,
}: {
    session: Session;
    selected: boolean;
    pinned: boolean;
    big?: boolean;
    onSelect: () => void;
    onPin: () => void;
    handOrder?: number;
    keyNum?: number;
}) => {
    const [shape, setShape] = useState<VideoShape>('landscape');
    const { state } = useStore();
    const calls = useCalls();
    const now = useNow();
    const client = sessionClient(state, session);
    const room = roomFor(session.trainerId, session.clientId);
    const call = calls.getCall(room);
    const remote = call?.status === 'connected' ? call.remoteStream : null;
    const speaking = useSpeaking(remote);
    if (!client) return null;

    const first = client.name.split(' ')[0];
    const bc = calls.broadcast;
    const oneToOne = !bc && calls.talkTo === room;
    const inBroadcast = !!bc && bc.includes(room);
    const onHold = !oneToOne && !inBroadcast;
    const sends = calls.sendsTo(room);
    const hears = calls.hears(room);
    const elapsed = now - new Date(session.startedAt ?? session.start).getTime();
    const over = elapsed > session.durationMin * 60000;
    const status = !calls.stream ? 'Your camera is off' : callStatusText(call?.status, first, calls.signalStatus, 'trainer');
    const tplT = sessionPlan(state, session);
    const exList = tplT?.exercises ?? [];
    const exNow = exList[Math.min(session.currentExercise ?? 0, Math.max(0, exList.length - 1))];
    const logged = exNow ? session.liveLog?.find((x) => exKey(x.name) === exKey(exNow.name)) : undefined;
    const setsDone = logged ? logged.sets.filter((x) => x.done).length : 0;
    const setsTotal = Math.min(8, logged ? logged.sets.length : exNow?.sets ?? 0);
    const restLeft = session.restUntil ? Math.max(0, session.restUntil - now) : 0;
    const cls = ['vtile', shape === 'portrait' && remote && 'tall', big && 'big', selected && 'sel', handOrder > 0 && 'hand', oneToOne && 'private', speaking && 'speaking', onHold && 'dim']
        .filter(Boolean)
        .join(' ');

    return (
        <div
            className={cls}
            role="button"
            tabIndex={0}
            aria-pressed={selected}
            aria-label={`${client.name}, ${remote ? 'on video' : status}${oneToOne ? ', talking 1:1' : onHold ? ', on hold' : ''}${remote && call?.remoteMicOn === false ? ', muted' : ''}${handOrder ? ', hand raised' : ''}${calls.chatUnread(room) ? `, ${calls.chatUnread(room)} new chat messages` : ''}`}
            onClick={onSelect}
            onKeyDown={(e) => {
                if (e.target === e.currentTarget && (e.key === 'Enter' || e.key === ' ')) {
                    e.preventDefault();
                    onSelect();
                }
            }}
        >
            {remote && call?.remoteCamOn === false ? (
                <div className="vwait camoff">
                    <Avatar name={client.name} size={big ? 96 : 56} tone="#3D454D" />
                    <span>
                        <Icon name="camoff" size={13} /> Camera off
                    </span>
                </div>
            ) : remote ? (
                <VideoView stream={remote} fit="auto" onShape={setShape} />
            ) : (
                <div className="vwait">
                    <Avatar name={client.name} size={big ? 72 : 44} tone="#3D454D" />
                    <span>{status}</span>
                </div>
            )}
            {keyNum > 0 && keyNum <= 9 && (
                <span className="vkey" aria-hidden>
                    {keyNum}
                </span>
            )}
            <div className="vtop">
                {restLeft > 0 && <span className="vchip rest num">Rest {clock(restLeft + 999)}</span>}
                {handOrder > 0 && (
                    <span className="vchip hand">
                        <Icon name="hand" size={12} /> Hand {handOrder}
                    </span>
                )}
                {calls.chatUnread(room) > 0 && (
                    <span className="vchip chat" title={calls.chatFor(room).filter((m) => !m.mine).slice(-1)[0]?.text}>
                        <Icon name="chat" size={12} /> {calls.chatUnread(room)}
                    </span>
                )}
                {oneToOne && (
                    <span className="vchip priv">
                        <Icon name="mic" size={12} /> 1:1
                    </span>
                )}
                {onHold && <span className="vchip">On hold</span>}
                <span className="vchip num" style={over ? { color: 'var(--energy-light)' } : undefined}>
                    {clock(elapsed)}
                </span>
            </div>
            {exNow && (
                <div className="vex">
                    <span className="vexname">{exNow.name}</span>
                    {setsTotal > 0 && (
                        <span className="vsets" aria-label={`${setsDone} of ${setsTotal} sets done`}>
                            {Array.from({ length: setsTotal }, (_, k) => (
                                <i key={k} className={k < setsDone ? 'on' : ''} />
                            ))}
                        </span>
                    )}
                </div>
            )}
            {remote && call?.remoteMicOn === false && (
                <span className="vmuted" title={`${first} is muted`} aria-label={`${first} is muted`}>
                    <Icon name="micoff" size={14} />
                </span>
            )}
            <div className="vname">
                {inBroadcast && !sends && <Icon name="micoff" size={13} />}
                {inBroadcast && !hears && <Icon name="volumeoff" size={13} />}
                <span>{first}</span>
                {session.guest && <span className="vguest">Guest</span>}
            </div>
            <div className="vactions" onClick={(e) => e.stopPropagation()} onKeyDown={(e) => e.stopPropagation()}>
                {!oneToOne && (
                    <button
                        className="vbtn"
                        aria-label={`Talk 1:1 with ${first}`}
                        title={`Talk 1:1 with ${first}`}
                        disabled={!call}
                        onClick={() => calls.setTalkTo(room)}
                    >
                        <Icon name="lock" size={15} />
                    </button>
                )}
                {inBroadcast && (
                    <button
                        className={`vbtn${sends ? '' : ' off'}`}
                        aria-label={sends ? `Mute your broadcast for ${first}` : `Unmute your broadcast for ${first}`}
                        title={sends ? `Mute your broadcast for ${first}` : `Unmute your broadcast for ${first}`}
                        onClick={() => calls.setMuted([room], sends)}
                    >
                        <Icon name={sends ? 'mic' : 'micoff'} size={15} />
                    </button>
                )}
                <button
                    className={`vbtn${pinned ? ' on' : ''}`}
                    aria-label={pinned ? 'Back to grid' : `Spotlight ${first}`}
                    title={pinned ? 'Back to grid' : `Spotlight ${first}`}
                    onClick={onPin}
                >
                    <Icon name="pin" size={15} />
                </button>
            </div>
        </div>
    );
};

export const SelfTile = () => {
    const { state } = useStore();
    const c = useCalls();
    const speaking = useSpeaking(c.stream && c.micOn ? c.stream : null);
    return (
        <div className={`vtile self${speaking ? ' speaking' : ''}`} aria-label="Your camera">
            {c.stream && c.camOn ? (
                <VideoView stream={c.stream} mirror={c.facing === 'user'} />
            ) : (
                <div className="vwait">
                    <Avatar name={state.trainer.name} size={c.stream ? 56 : 44} tone="var(--accent)" />
                    {c.stream ? (
                        <span>Your video is off</span>
                    ) : (
                        <>
                            <span>{c.mediaError || 'Your camera is off'}</span>
                            <button className="btn sm primary" disabled={c.mediaState === 'starting'} onClick={() => void c.start()}>
                                {c.mediaState === 'starting' ? 'Starting camera' : 'Turn on camera'}
                            </button>
                        </>
                    )}
                </div>
            )}
            <div className="vname">
                {c.stream && !c.micOn && <Icon name="micoff" size={13} />}
                <span>You</span>
            </div>
        </div>
    );
};
