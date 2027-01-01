// Trainer's live video stage: a call grid of every live client plus the trainer's own tile,
// a spotlight layout, a call control bar, and the selected client's panel.
// Audio is 1:1 by default (click a client to talk to them); Broadcast lets everyone shown hear you.
import { sessionPlan } from '../data';
import { sessionClient } from '../data';
import { useEffect, useRef, useState, type CSSProperties } from 'react';
import type { Session } from '../data';
import { useNow, useStore } from '../store';
import { Icon } from '../ui';
import { mediaFor } from '../exerciseMedia';
import { useCalls } from '../video/CallProvider';
import { roomFor } from '../video/config';
import { ClassBar } from './ClassBar';
import { ClientPanel } from './ClientPanel';
import { endSummary, finishSession, liveLogs, toUnits } from './liveUtils';
import { entryFrom, exKey, lastEntry, setText, suggestNext } from '../workouts';
import { SelfTile, VideoTile } from './VideoTile';
import { useGuests } from '../video/guests';
import { SpotWorkout, spotWorkoutCss } from './SpotWorkout';
import { ChatPanel } from '../video/ChatPanel';
import { Avatar } from '../ui';

const colsFor = (n: number) => (n <= 1 ? 1 : n <= 4 ? 2 : n <= 9 ? 3 : 4);

/** Pushes the current exercise to the client's call screen. Never includes class details. */
const MetaSync = ({ session }: { session: Session }) => {
    const { state } = useStore();
    const calls = useCalls();
    const call = calls.getCall(roomFor(session.trainerId, session.clientId));
    const tpl = sessionPlan(state, session);
    const ex = tpl?.exercises ?? [];
    const idx = Math.min(session.currentExercise ?? 0, Math.max(0, ex.length - 1));
    const e = ex[idx];
    const logged = e ? session.liveLog?.find((x) => exKey(x.name) === exKey(e.name)) : undefined;
    const setsDone = logged ? logged.sets.filter((x) => x.done).length : 0;
    const setsTotal = logged ? logged.sets.length : e?.sets ?? 0;
    const planned = e ? logged ?? entryFrom(e, lastEntry(state.logs, session.clientId, e.name)?.entry, suggestNext(state, session.clientId, e)) : undefined;
    const nextSet = planned ? planned.sets.find((x) => !x.done) ?? planned.sets[planned.sets.length - 1] : undefined;
    const today = planned && nextSet ? setText(nextSet, planned.unit) : undefined;
    const plan = ex.map((x) => {
        const lg = session.liveLog?.find((l) => exKey(l.name) === exKey(x.name));
        return { name: x.name, sets: lg ? lg.sets.length : x.sets, done: lg ? lg.sets.filter((q) => q.done).length : 0 };
    });
    const planKey = plan.map((p) => `${p.name}:${p.done}/${p.sets}`).join(',');
    useEffect(() => {
        if (!call || !tpl) return;
        call.sendMeta({
            workout: tpl.name,
            className: null,
            index: idx,
            total: ex.length,
            exercise: e ? { name: e.name, sets: e.sets, reps: e.reps, load: e.load, rest: e.rest, gif: mediaFor(state.library, e), today } : null,
            progress: { done: setsDone, total: setsTotal, restLeft: session.restUntil ? Math.max(0, Math.round((session.restUntil - Date.now()) / 1000)) : 0 },
            plan,
            restFor: session.restUntil ? session.restFor : undefined,
            finished: !!session.workoutDone,
        });
    }, [call, tpl?.id, idx, e?.id, state.library, setsDone, setsTotal, session.restUntil, today, planKey, session.restFor, session.workoutDone]);
    return null;
};

const StageBtn = ({
    label,
    icon,
    onClick,
    off,
    on,
    end,
    disabled,
}: {
    label: string;
    icon: string;
    onClick: () => void;
    off?: boolean;
    on?: boolean;
    end?: boolean;
    disabled?: boolean;
}) => (
    <div className="callctl">
        <button
            className={`callbtn sm${off ? ' off' : ''}${on ? ' on' : ''}${end ? ' end' : ''}`}
            aria-label={label}
            aria-pressed={on}
            title={label}
            disabled={disabled}
            onClick={onClick}
        >
            <Icon name={icon} size={20} />
        </button>
        <span>{label}</span>
    </div>
);

export const LiveStage = ({ live: liveAll }: { live: Session[] }) => {
    const { state, update, notify, celebrate } = useStore();
    // One tile per person: two live sessions in the same call room would show the same client twice
    const live = liveAll.filter((s, i) => liveAll.findIndex((x) => x.id === s.id || (x.trainerId === s.trainerId && x.clientId === s.clientId)) === i);
    const dupGuests = liveAll.filter((s) => s.guest && !live.includes(s)).map((s) => s.id);
    const dupKey = dupGuests.join(',');
    useEffect(() => {
        if (!dupKey) return;
        const drop = new Set(dupKey.split(','));
        update((s) => ({ ...s, sessions: s.sessions.filter((x) => !drop.has(x.id)) }));
    }, [dupKey]);
    const calls = useCalls();
    const guests = useGuests();
    const [filter, setFilter] = useState('all');
    const [selectedId, setSelectedId] = useState<string | null>(null);
    const [pinnedId, setPinnedId] = useState<string | null>(null);
    const nowMs = useNow(15000);
    const stageRef = useRef<HTMLDivElement>(null);
    const [full, setFull] = useState(false);
    const mineFs = useRef(false);
    // Spotlight: show the pinned client's workout beside their video (remembered)
    const [spotPlan, setSpotPlanRaw] = useState(() => {
        try {
            return window.localStorage.getItem('vinner-spot-workout') !== 'off';
        } catch {
            return true;
        }
    });
    const setSpotPlan = (v: boolean) => {
        setSpotPlanRaw(v);
        try {
            window.localStorage.setItem('vinner-spot-workout', v ? 'on' : 'off');
        } catch {
            /* fine */
        }
    };
    const [keysOpen, setKeysOpen] = useState(false);
    // Chats drawer inside the stage (so it works in full screen too): one tab per client on the call
    const [chatOpen, setChatOpen] = useState(false);
    const [chatRoom, setChatRoom] = useState<string | null>(null);
    const keyRef = useRef<(e: KeyboardEvent) => void>(() => undefined);
    useEffect(() => {
        const onKey = (e: KeyboardEvent) => keyRef.current(e);
        // Full screen covers the whole page (with the stage filling it), not just the stage, so windows,
        // messages and pop-ups opened during the call (Meet link, guests asking to join, toasts) stay visible.
        const onFs = () => {
            const on = mineFs.current && document.fullscreenElement === document.documentElement;
            if (!on) mineFs.current = false;
            document.documentElement.classList.toggle('vinner-stagefull', on);
            setFull(on);
        };
        window.addEventListener('keydown', onKey);
        document.addEventListener('fullscreenchange', onFs);
        return () => {
            window.removeEventListener('keydown', onKey);
            document.removeEventListener('fullscreenchange', onFs);
            document.documentElement.classList.remove('vinner-stagefull');
            if (mineFs.current && document.fullscreenElement) void document.exitFullscreen().catch(() => undefined); // leaving the page
            mineFs.current = false;
        };
    }, []);

    const roomOf = (s: Session) => roomFor(s.trainerId, s.clientId);
    const name = (s: Session) => sessionClient(state, s)?.name ?? 'Client';
    const firstName = (s: Session) => name(s).split(' ')[0];

    const units = toUnits(live);
    const unit = units.find((u) => u.key === filter);
    const shown = unit ? unit.sessions : live;
    const broadcasting = !!calls.broadcast;
    const focus = live.find((s) => roomOf(s) === calls.talkTo);
    const selected = shown.find((s) => s.id === selectedId) ?? (focus && shown.includes(focus) ? focus : undefined) ?? shown[0];
    const pinned = shown.find((s) => s.id === pinnedId);
    const classes = (unit ? [unit] : units).filter((u) => u.name);
    const handOrder = new Map(calls.raised.map((c, i): [string, number] => [c.room, i + 1]));
    const raised = calls.raised.map((c) => live.find((s) => roomOf(s) === c.room)).filter((s): s is Session => !!s);
    const connected = shown.filter((s) => calls.getCall(roomOf(s))?.status === 'connected').length;
    const shownRooms = shown.map(roomOf);
    const chatUnread = shown.reduce((a, s) => a + calls.chatUnread(roomOf(s)), 0);
    const chatWith =
        shown.find((s) => roomOf(s) === chatRoom) ??
        shown.find((s) => calls.chatUnread(roomOf(s)) > 0) ??
        (selected && shown.includes(selected) ? selected : shown[0]);
    const openChat = (s?: Session) => {
        if (s) setChatRoom(roomOf(s));
        else if (!chatOpen) setChatRoom(chatWith ? roomOf(chatWith) : null);
        setChatOpen(s ? true : !chatOpen);
    };
    const overBy = (s: Session) => Math.floor((nowMs - new Date(s.startedAt ?? s.start).getTime()) / 60000) - s.durationMin;
    const overdue = shown.filter((s) => overBy(s) >= 0);

    const total = shown.length + 1; // clients plus your own tile
    // Every running session has a guest link: the one on screen (or the only one running)
    const guestKey = unit ? unit.key : units.length === 1 ? units[0].key : null;
    const guestLink = guestKey ? guests.unitFor(guestKey) : undefined;
    const guestWaiting = guests.knocks.filter((k) => (guestLink ? k.code === guestLink.code : guests.units.some((u) => u.code === k.code))).length;
    const gridStyle = { '--cols': colsFor(total), '--rows': Math.ceil(total / colsFor(total)), '--cols-sm': total <= 1 ? 1 : 2 } as CSSProperties;
    const title = unit ? unit.name ?? name(unit.sessions[0]) : units.length === 1 && units[0].name ? units[0].name : 'All live sessions';

    // In 1:1 mode, picking a client is how you talk to them
    const choose = (s: Session) => {
        setSelectedId(s.id);
        if (!broadcasting) calls.setTalkTo(roomOf(s));
    };
    const answer = (s: Session) => {
        if (!shown.some((x) => x.id === s.id)) setFilter('all');
        setSelectedId(s.id);
        calls.setTalkTo(roomOf(s));
    };
    const toggleBroadcast = () => (broadcasting ? calls.setBroadcast(null) : calls.setBroadcast(shownRooms));

    const endList = (list: Session[]) => {
        const ids = new Set(list.map((s) => s.id));
        const before = state.sessions.filter((s) => ids.has(s.id));
        const patches = new Map<string, Partial<Session>>(
            list.map((s): [string, Partial<Session>] => [s.id, finishSession(state, s, calls.getCall(roomOf(s)))]),
        );
        const added = liveLogs(state, list);
        const addedIds = new Set(added.map((l) => l.id));
        update((s) => ({ ...s, logs: [...s.logs, ...added], sessions: s.sessions.map((x) => (patches.has(x.id) ? { ...x, ...patches.get(x.id) } : x)) }));
        const sum = endSummary([...patches.values()]);
        const undo = () =>
            update((s) => ({ ...s, logs: s.logs.filter((l) => !addedIds.has(l.id)), sessions: s.sessions.map((x) => before.find((b) => b.id === x.id) ?? x) }));
        if (!sum) {
            // Nobody joined: no celebration and no made-up minutes or calories
            notify(list.length === 1 ? `${name(list[0])} didn't join. Session closed.` : `Nobody joined. ${list.length} sessions closed.`, undo);
            setFilter('all');
            return;
        }
        notify(list.length === 1 ? `Session with ${name(list[0])} ended` : `${list.length} sessions ended${sum.noShows ? ` · ${sum.noShows} didn't join` : ''}`, undo);
        const many = sum.people > 1;
        celebrate({
            title: many ? 'Class crushed' : 'Session crushed',
            subtitle: many ? `${sum.people} clients done. Great coaching.` : `${name(list.find((s) => patches.get(s.id)?.status === 'completed') ?? list[0])} is done. Great coaching.`,
            stats: [
                ...(many ? [{ label: 'clients', value: String(sum.people) }] : []),
                { label: many ? 'client minutes' : 'minutes', value: String(sum.minutes) },
                { label: 'kcal burned', value: sum.kcal.toLocaleString('en-IN') },
            ],
        });
        setFilter('all');
    };
    const endShown = () => endList(shown);

    const tile = (s: Session, big = false) => (
        <VideoTile
            key={s.id}
            session={s}
            big={big}
            handOrder={handOrder.get(roomOf(s)) ?? 0}
            keyNum={shown.indexOf(s) + 1}
            selected={selected?.id === s.id}
            pinned={pinned?.id === s.id}
            onSelect={() => choose(s)}
            onPin={() => {
                setPinnedId(pinned?.id === s.id ? null : s.id);
                choose(s);
            }}
        />
    );

    const canFull = !!document.fullscreenEnabled;
    const toggleFull = () => {
        if (document.fullscreenElement) void document.exitFullscreen().catch(() => undefined);
        else {
            mineFs.current = true;
            document.documentElement.requestFullscreen().catch(() => {
                mineFs.current = false;
            });
        }
    };
    // Keyboard shortcuts on a laptop: 1-9 pick a client, [ ] step through, M mic, V camera, B broadcast, G layout, F full screen
    keyRef.current = (e) => {
        if (e.metaKey || e.ctrlKey || e.altKey || e.repeat) return;
        const t = e.target as HTMLElement | null;
        if (t && t.closest('input, textarea, select, [contenteditable="true"]')) return;
        if (document.querySelector('.modalback, .sheetback, .celeb, .callroom')) return;
        const k = e.key.toLowerCase();
        if (k === '?') setKeysOpen((o) => !o);
        else if (k === 'escape' && keysOpen) setKeysOpen(false);
        else if (k === 'm' && calls.stream) calls.toggleMic();
        else if (k === 'v') {
            if (calls.stream) calls.toggleCam();
            else void calls.start();
        } else if (k === 'b' && (broadcasting || shown.length > 1)) toggleBroadcast();
        else if (k === 'g') setPinnedId(pinned ? null : selected?.id ?? null);
        else if (k === 'w' && pinned) setSpotPlan(!spotPlan);
        else if (k === 'f' && canFull) toggleFull();
        else if (k === 'c' && shown.length) openChat();
        else if (k === 'escape' && chatOpen) setChatOpen(false);
        else if (/^[1-9]$/.test(k) && shown[Number(k) - 1]) choose(shown[Number(k) - 1]);
        else if ((k === ']' || k === '[') && shown.length) {
            const at = Math.max(0, shown.findIndex((s) => s.id === selected?.id));
            choose(shown[(at + (k === ']' ? 1 : shown.length - 1)) % shown.length]);
        } else return;
        e.preventDefault();
    };

    const headNote =
        calls.stream && calls.signalStatus !== 'open'
            ? 'Trying to reach the call server'
            : broadcasting
              ? 'Broadcast is on'
              : live.length > 1
                ? '1:1 audio. Click a client to talk to them.'
                : 'Clients see and hear only you';

    return (
        <>
            {live.map((s) => (
                <MetaSync key={s.id} session={s} />
            ))}
            {units.length > 1 && (
                <div className="seg scrollseg" role="group" aria-label="Show live sessions">
                    <button aria-pressed={filter === 'all'} onClick={() => setFilter('all')}>
                        All live ({live.length})
                    </button>
                    {units.map((u) => (
                        <button key={u.key} aria-pressed={filter === u.key} onClick={() => setFilter(u.key)}>
                            {u.name ? `${u.name} (${u.sessions.length})` : name(u.sessions[0])}
                        </button>
                    ))}
                </div>
            )}
            {classes.map((u) => (
                <ClassBar key={u.key} name={u.name ?? 'Group class'} sessions={u.sessions} />
            ))}

            <div className="livegrid">
                <div className={`stage${full ? ' isfull' : ''}`} ref={stageRef}>
                    <div className="stagehead">
                        <span className="stagetitle">
                            {full && <span className="fslive"><i />LIVE</span>}
                            <b>{title}</b> · {connected} of {shown.length} on video
                            {full && <FsClock />}
                        </span>
                        <span className="row" style={{ gap: 8, flexWrap: 'nowrap' }}>
                            {headNote}
                            <button className="kbdbtn" aria-label="Keyboard shortcuts" title="Keyboard shortcuts" onClick={() => setKeysOpen((o) => !o)}>
                                ?
                            </button>
                            {full && (
                                <button className="fsexit" onClick={toggleFull} title="Exit full screen (F or Esc)">
                                    <Icon name="shrink" size={14} /> Exit
                                </button>
                            )}
                        </span>
                        {keysOpen && (
                            <div className="kbdhelp" role="dialog" aria-label="Keyboard shortcuts">
                                <div className="row" style={{ justifyContent: 'space-between' }}>
                                    <b>Keyboard shortcuts</b>
                                    <button className="btn sm ghost" aria-label="Close" onClick={() => setKeysOpen(false)}>
                                        <Icon name="x" size={14} />
                                    </button>
                                </div>
                                <ul>
                                    <li><span>Talk 1:1 with client 1 to 9</span><span><kbd>1</kbd> to <kbd>9</kbd></span></li>
                                    <li><span>Next or previous client</span><span><kbd>]</kbd> <kbd>[</kbd></span></li>
                                    <li><span>Mute or unmute</span><kbd>M</kbd></li>
                                    <li><span>Camera on or off</span><kbd>V</kbd></li>
                                    <li><span>Broadcast to everyone</span><kbd>B</kbd></li>
                                    <li><span>Grid or spotlight</span><kbd>G</kbd></li>
                                    <li><span>Show the pinned client's workout</span><kbd>W</kbd></li>
                                    {canFull && <li><span>Full screen</span><kbd>F</kbd></li>}
                                    <li><span>Chats</span><kbd>C</kbd></li>
                                    <li><span>Show this list</span><kbd>?</kbd></li>
                                </ul>
                            </div>
                        )}
                    </div>

                    {broadcasting ? (
                        <div className="talkbar" role="status">
                            <Icon name="broadcast" size={15} />
                            <span>
                                <b>Broadcasting</b> to {calls.broadcast?.length === 1 ? '1 client' : `${calls.broadcast?.length ?? 0} clients`}. They hear
                                you, and you hear them.
                            </span>
                            <button className="btn sm" onClick={() => calls.setBroadcast(null)}>
                                Back to 1:1{focus ? ` with ${firstName(focus)}` : ''}
                            </button>
                        </div>
                    ) : (
                        focus &&
                        live.length > 1 && (
                            <div className="talkbar one" role="status">
                                <Icon name="mic" size={15} />
                                <span>
                                    <b>1:1 with {name(focus)}.</b> Nobody else hears you, and you only hear {firstName(focus)}.
                                </span>
                                {shown.length > 1 && (
                                    <button className="btn sm" onClick={toggleBroadcast}>
                                        <Icon name="broadcast" size={14} /> Broadcast to {shown.length}
                                    </button>
                                )}
                            </div>
                        )
                    )}

                    {overdue.length > 0 && (
                        <div className="talkbar over" role="status">
                            <Icon name="clock" size={15} />
                            <span>
                                <b>Time's up</b>{' '}
                                {overdue.length === 1
                                    ? `for ${name(overdue[0])}. ${overBy(overdue[0]) ? `${overBy(overdue[0])} min over the plan.` : 'The planned time just ended.'}`
                                    : `for ${overdue.length} clients. They are past the planned time.`}
                            </span>
                            <button className="btn sm" onClick={() => endList(overdue)}>
                                {overdue.length === 1 ? 'End session' : `End ${overdue.length} sessions`}
                            </button>
                        </div>
                    )}
                    {raised.length > 0 && (
                        <div className="handbar" role="status" aria-live="polite">
                            <Icon name="hand" size={16} />
                            <b>{raised.length === 1 ? '1 hand raised' : `${raised.length} hands raised`}</b>
                            {raised.map((s, i) => (
                                <span key={s.id} className="handchip">
                                    <span className="num">{i + 1}.</span> {firstName(s)}
                                    <button className="btn sm" onClick={() => answer(s)}>
                                        Talk 1:1
                                    </button>
                                    <button className="btn sm ghost" onClick={() => calls.lowerHand(roomOf(s))}>
                                        Lower
                                    </button>
                                </span>
                            ))}
                        </div>
                    )}

                    <div className="stagebody">
                        {pinned ? (
                            <div className={`spot${spotPlan ? ' withside' : ''}`}>
                                {tile(pinned, true)}
                                {spotPlan && <SpotWorkout key={pinned.id} session={pinned} onHide={() => setSpotPlan(false)} />}
                                <div className="strip">
                                    {shown.filter((s) => s.id !== pinned.id).map((s) => tile(s))}
                                    <SelfTile />
                                </div>
                            </div>
                        ) : (
                            <div className={`vgrid${total <= 2 ? ' few' : ''}`} style={gridStyle}>
                                {shown.map((s) => tile(s))}
                                <SelfTile />
                            </div>
                        )}
                    </div>
                    <div className="stagebar">
                        <StageBtn
                            label={calls.micOn ? 'Mute' : 'Unmute'}
                            icon={calls.micOn ? 'mic' : 'micoff'}
                            off={!calls.micOn}
                            disabled={!calls.stream}
                            onClick={calls.toggleMic}
                        />
                        <StageBtn
                            label={!calls.stream ? 'Turn on camera' : calls.camOn ? 'Stop video' : 'Start video'}
                            icon={calls.stream && calls.camOn ? 'video' : 'camoff'}
                            off={!!calls.stream && !calls.camOn}
                            disabled={calls.mediaState === 'starting'}
                            onClick={calls.stream ? calls.toggleCam : () => void calls.start()}
                        />
                        {calls.canFlip && <StageBtn label="Flip" icon="flip" onClick={() => void calls.flip()} />}
                        <StageBtn
                            label={broadcasting ? 'Stop broadcast' : 'Broadcast'}
                            icon="broadcast"
                            on={broadcasting}
                            disabled={!broadcasting && shown.length < 2}
                            onClick={toggleBroadcast}
                        />
                        {pinned && <StageBtn label={spotPlan ? 'Hide workout' : 'Show workout'} icon="dumbbell" on={spotPlan} onClick={() => setSpotPlan(!spotPlan)} />}
                        <StageBtn
                            label={pinned ? 'Grid view' : 'Spotlight'}
                            icon={pinned ? 'grid' : 'spotlight'}
                            onClick={() => setPinnedId(pinned ? null : selected?.id ?? null)}
                        />
                        {canFull && <StageBtn label={full ? 'Exit full screen' : 'Full screen'} icon={full ? 'shrink' : 'expand'} onClick={toggleFull} />}
                        {guests.enabled && (
                            <StageBtn
                                label={`Meet link${guestWaiting ? ` (${guestWaiting})` : ''}`}
                                icon="link"
                                on={guestWaiting > 0}
                                onClick={() => guests.openInvite(guestKey)}
                            />
                        )}
                        <div className="chatbtnwrap">
                            <StageBtn label="Chats" icon="chat" on={chatOpen} disabled={!shown.length} onClick={() => openChat()} />
                            {chatUnread > 0 && <span className="chatbadge num">{chatUnread > 9 ? '9+' : chatUnread}</span>}
                        </div>
                        <StageBtn label={shown.length === 1 ? 'End session' : `End all ${shown.length}`} icon="hangup" end onClick={endShown} />
                    </div>
                    {chatOpen && chatWith && (
                        <aside className="stagechat" aria-label="Chats">
                            <div className="scthead">
                                <b>Chats</b>
                                <small>Private: each client sees only their own chat</small>
                                <button className="btn sm ghost" onClick={() => setChatOpen(false)} aria-label="Close chats" title="Close (Esc)">
                                    <Icon name="x" size={15} />
                                </button>
                            </div>
                            {shown.length > 1 && (
                                <div className="sctabs" role="tablist">
                                    {shown.map((s) => {
                                        const n = calls.chatUnread(roomOf(s));
                                        const on = s.id === chatWith.id;
                                        return (
                                            <button key={s.id} role="tab" aria-selected={on} className={on ? 'on' : ''} onClick={() => openChat(s)}>
                                                <Avatar name={name(s)} size={22} />
                                                <span>{firstName(s)}</span>
                                                {n > 0 && !on && <i className="num">{n}</i>}
                                            </button>
                                        );
                                    })}
                                </div>
                            )}
                            <div className="sctbody">
                                <ChatPanel
                                    key={roomOf(chatWith)}
                                    room={roomOf(chatWith)}
                                    other={firstName(chatWith)}
                                    as="trainer"
                                    connected={calls.getCall(roomOf(chatWith))?.status === 'connected'}
                                    autoFocus
                                />
                            </div>
                        </aside>
                    )}
                </div>
                {selected && <ClientPanel key={selected.id} session={selected} hideWorkout={!!pinned && spotPlan && pinned.id === selected.id} />}
                <style>{spotWorkoutCss + stageChatCss}</style>
            </div>
        </>
    );
};

/** Clock in the full-screen header, so Navin sees the time without leaving the call. */
const FsClock = () => {
    const now = useNow(15000);
    return <span className="fsclock">{new Date(now).toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit' })}</span>;
};

const stageChatCss = `
.stage:not(.isfull){position:relative}
.chatbadge{position:absolute;min-width:18px;height:18px;padding:0 5px;border-radius:9px;background:#DC2626;color:#fff;font-size:11px;font-weight:800;display:grid;place-items:center;pointer-events:none;box-shadow:0 0 0 2px rgba(20,26,46,.9);z-index:2}
.chatbtnwrap{display:inline-flex;position:relative}
.chatbtnwrap .chatbadge{top:-2px;left:50%;transform:translateX(6px)}
.stagechat{position:absolute;z-index:6;right:14px;top:58px;bottom:96px;width:min(380px,calc(100% - 28px));display:flex;flex-direction:column;background:var(--surface);color:var(--ink);border-radius:16px;box-shadow:0 18px 50px rgba(0,0,0,.45);overflow:hidden;animation:sctin .18s ease-out}
@keyframes sctin{from{opacity:0;transform:translateX(16px)}to{opacity:1;transform:none}}
.scthead{display:grid;grid-template-columns:1fr auto;align-items:center;column-gap:8px;padding:12px 12px 10px 16px;border-bottom:1px solid var(--line2)}
.scthead b{font-size:15px}
.scthead small{grid-row:2;font-size:12px;color:var(--muted)}
.scthead .btn{grid-row:1 / span 2;grid-column:2}
.sctabs{display:flex;gap:6px;padding:8px 10px;overflow-x:auto;scrollbar-width:none;border-bottom:1px solid var(--line2)}
.sctabs::-webkit-scrollbar{display:none}
.sctabs button{flex:none;display:inline-flex;align-items:center;gap:6px;padding:4px 10px 4px 4px;border:1px solid var(--line);border-radius:99px;background:var(--surface);color:var(--ink);font:inherit;font-size:13px;font-weight:600;cursor:pointer}
.sctabs button.on{border-color:var(--energy,#C2410C);background:color-mix(in srgb,var(--energy,#C2410C) 10%,transparent)}
.sctabs i{font-style:normal;min-width:18px;height:18px;padding:0 5px;border-radius:9px;background:#DC2626;color:#fff;font-size:11px;font-weight:800;display:grid;place-items:center}
.sctbody{flex:1;min-height:0;display:flex;flex-direction:column;padding:8px 10px 10px;overflow:hidden}
.sctbody>*{flex:1;min-height:0}
.sctbody .chat{border:0;border-radius:0}
.sctbody .chathead{display:none}
.sctbody .chatlist{max-height:none}
.stage.isfull .stagechat{top:66px;bottom:110px}
@media (max-width:640px){.stagechat{left:8px;right:8px;width:auto;top:50px;bottom:88px}}
`;
