// Details and controls for the client selected in the video grid, including live set logging.
import { sessionPlan } from '../data';
import { sessionClient } from '../data';
import { useState } from 'react';
import type { Session } from '../data';
import { ExerciseMedia, mediaFor } from '../exerciseMedia';
import { useNow, useStore } from '../store';
import { Badge, clock, Icon } from '../ui';
import { useCalls } from '../video/CallProvider';
import { roomFor } from '../video/config';
import { logStats } from '../workouts';
import { LiveSetLog } from './LiveSetLog';
import { usableFor } from './workoutPick';
import { withEvents } from '../liveFlow';
import { ChatPanel } from '../video/ChatPanel';
import { finishSession, liveLogs } from './liveUtils';
import { AddExerciseBox, LivePlanEditor, livePlanCss } from './LivePlan';
import { LIVE_WORKOUT } from '../data';

export const ClientPanel = ({ session, hideWorkout = false }: { session: Session; hideWorkout?: boolean }) => {
    const { state, update, notify, celebrate } = useStore();
    const calls = useCalls();
    useNow(1000);
    const [notes, setNotes] = useState(session.notes ?? '');
    const [tabRaw, setTabRaw] = useState<PanelTab>(readTab);
    const setTab = (t: PanelTab) => {
        setTabRaw(t);
        try {
            window.localStorage.setItem(TAB_KEY, t);
        } catch {
            /* fine */
        }
    };
    const client = sessionClient(state, session);
    const tpl = sessionPlan(state, session);
    if (!client || !tpl) return null;

    const room = roomFor(session.trainerId, session.clientId);
    const call = calls.getCall(room);
    const first = client.name.split(' ')[0];
    const bc = calls.broadcast;
    const oneToOne = !bc && calls.talkTo === room;
    const inBroadcast = !!bc && bc.includes(room);
    const sends = calls.sendsTo(room);
    const hears = calls.hears(room);
    const inClass = !!session.groupId;
    const ex = tpl.exercises;
    const idx = Math.min(session.currentExercise ?? 0, Math.max(0, ex.length - 1));
    const exNow = ex[idx];
    const connected = call?.status === 'connected';

    const patch = (p: Partial<Session>) =>
        update((s) => ({ ...s, sessions: s.sessions.map((x) => (x.id === session.id ? { ...x, ...p } : x)) }));

    // Moving between exercises is recorded for the timing report
    const goEx = (i: number, finished: boolean) =>
        update((s) => ({
            ...s,
            sessions: s.sessions.map((x) =>
                x.id === session.id
                    ? withEvents({ ...x, currentExercise: i, restUntil: undefined, restFor: undefined }, [
                          ...(x.restUntil ? [{ k: 'restEnd' as const, ex: idx, by: 'trainer' as const }] : []),
                          ...(finished ? [{ k: 'exDone' as const, ex: idx, by: 'trainer' as const }] : []),
                          { k: 'ex', ex: i, by: 'trainer' },
                      ])
                    : x,
            ),
        }));

    const end = () => {
        const prev = session;
        const done = finishSession(state, session, call);
        const added = liveLogs(state, [session]);
        const addedIds = new Set(added.map((l) => l.id));
        const sets = added.reduce((a, l) => a + logStats(l).sets, 0);
        update((s) => ({
            ...s,
            logs: [...s.logs, ...added],
            sessions: s.sessions.map((x) => (x.id === session.id ? { ...x, ...done, notes, restUntil: undefined } : x)),
        }));
        const undo = () =>
            update((s) => ({
                ...s,
                logs: s.logs.filter((l) => !addedIds.has(l.id)),
                sessions: s.sessions.map((x) => (x.id === prev.id ? prev : x)),
            }));
        if (done.status !== 'completed') {
            // Never joined: nothing to celebrate, no minutes or calories
            notify(`${client.name} didn't join. Session closed.`, undo);
            return;
        }
        if (!inClass)
            celebrate({
                title: 'Session crushed',
                subtitle: `${client.name} is done. Great coaching.`,
                stats: [
                    { label: 'minutes', value: String(done.minutesAttended ?? 0) },
                    { label: 'kcal burned', value: (done.calories ?? 0).toLocaleString('en-IN') },
                    ...(sets ? [{ label: 'sets logged', value: String(sets) }] : []),
                ],
            });
        notify(`${client.name}: ${done.minutesAttended} min${sets ? ` and ${sets} sets` : ''} logged`, undo);
    };

    const audioText = oneToOne
        ? `Talking 1:1. Only you and ${first} hear each other.`
        : !bc
          ? `On hold. ${first} can't hear you, and you can't hear ${first}.`
          : !inBroadcast
            ? `On hold during your broadcast.`
            : !sends && !hears
              ? `In your broadcast, but your mic and ${first}'s sound are both off.`
              : !sends
                ? `In your broadcast, but ${first} can't hear you.`
                : !hears
                  ? `${first} hears your broadcast. You've muted their sound.`
                  : `${first} hears your broadcast.`;

    // Give this client a different workout mid-session; sets already logged stay in the log
    const swapWorkout = (id: string) => {
        if (id === tpl.id && !session.exercises) return;
        const next = id === LIVE_WORKOUT ? { name: 'a workout you build as you go' } : state.templates.find((t) => t.id === id);
        if (!next) return;
        const before = session;
        update((s) => ({
            ...s,
            sessions: s.sessions.map((x) =>
                x.id === session.id ? withEvents({ ...x, templateId: id, exercises: id === LIVE_WORKOUT ? [] : undefined, planName: undefined, currentExercise: 0, restUntil: undefined, restFor: undefined, workoutDone: false }, [{ k: 'ex', ex: 0, by: 'trainer' }]) : x,
            ),
        }));
        notify(`${first} is now on ${next.name}`, () => update((s) => ({ ...s, sessions: s.sessions.map((x) => (x.id === before.id ? before : x)) })));
    };

    const unread = calls.chatUnread(room);
    const tab = hideWorkout && tabRaw === 'workout' ? 'chat' : tabRaw;

    return (
        <aside className="card panel cpanel" aria-label={`${client.name} details`}>
            <style>{livePlanCss + panelCss}</style>
            <div className="cphead">
                <div className="row" style={{ justifyContent: 'space-between' }}>
                    <h3>{client.name}</h3>
                    <Badge tone={connected ? 'good' : 'neutral'}>{connected ? 'On video' : 'Not connected'}</Badge>
                </div>
                <div className="muted" style={{ fontSize: 13 }}>
                    {session.guest ? 'Guest' : client.level} · {session.groupName ?? '1-on-1'}
                </div>
                <label className="wkswap">
                    <span>Workout</span>
                    <select className="input" value={tpl.id} onChange={(e) => swapWorkout(e.target.value)} aria-label={`Workout for ${first}`}>
                        {tpl.id !== LIVE_WORKOUT && !usableFor(state, client.id).some((t) => t.id === tpl.id) && <option value={tpl.id}>{tpl.name}</option>}
                        {usableFor(state, client.id).map((t) => (
                            <option key={t.id} value={t.id}>
                                {t.name}
                                {t.visibility !== 'shared' ? ' (their plan)' : ''}
                            </option>
                        ))}
                        <option value={LIVE_WORKOUT}>Build as you go (add exercises live)</option>
                    </select>
                </label>
            </div>

            {call?.remoteHand && (
                <div className="handnote" role="status">
                    <div className="row" style={{ gap: 6 }}>
                        <Icon name="hand" size={16} /> <b>{first} has a hand raised</b>
                    </div>
                    <div className="row" style={{ gap: 6, marginTop: 8 }}>
                        <button className="btn sm primary" onClick={() => calls.setTalkTo(room)}>
                            Talk 1:1
                        </button>
                        <button className="btn sm" onClick={() => calls.lowerHand(room)}>
                            Lower hand
                        </button>
                    </div>
                </div>
            )}

            <div className={`cpaudio${oneToOne ? ' on' : ''}`}>
                <Icon name={sends ? 'mic' : 'micoff'} size={14} />
                <span>{audioText}</span>
                {!oneToOne && (
                    <button className="btn sm" disabled={!call} onClick={() => calls.setTalkTo(room)}>
                        Talk 1:1
                    </button>
                )}
                {inBroadcast && (
                    <>
                        <button className={`btn sm${sends ? '' : ' danger'}`} onClick={() => calls.setMuted([room], sends)} aria-label={sends ? `Mute for ${first}` : `Unmute for ${first}`} title={sends ? 'Hears you' : 'Muted for them'}>
                            <Icon name={sends ? 'mic' : 'micoff'} size={14} />
                        </button>
                        <button className={`btn sm${hears ? '' : ' danger'}`} aria-label={`Sound from ${first}`} title={hears ? 'Sound on' : 'Sound off'} onClick={() => calls.toggleListen(room)}>
                            <Icon name={hears ? 'volume' : 'volumeoff'} size={14} />
                        </button>
                    </>
                )}
            </div>

            <div className="cptabs" role="tablist" aria-label={`${first}'s panel`}>
                <button role="tab" aria-selected={tab === 'workout'} className={tab === 'workout' ? 'on' : ''} onClick={() => setTab('workout')}>
                    <Icon name="dumbbell" size={14} /> Workout
                </button>
                <button role="tab" aria-selected={tab === 'chat'} className={tab === 'chat' ? 'on' : ''} onClick={() => setTab('chat')}>
                    <Icon name="chat" size={14} /> Chat
                    {unread > 0 && tab !== 'chat' && <i className="num">{unread > 9 ? '9+' : unread}</i>}
                </button>
                <button role="tab" aria-selected={tab === 'info'} className={tab === 'info' ? 'on' : ''} onClick={() => setTab('info')}>
                    <Icon name="edit" size={14} /> Notes
                </button>
            </div>

            <div className="cpbody" role="tabpanel">
                {tab === 'workout' && (
                    <>
            {hideWorkout ? (
                <div className="muted cpempty">
                    <Icon name="dumbbell" size={16} /> {first}'s workout is open next to the video.
                </div>
            ) : (
            <div className="cpwork">
                {exNow ? (
                    <>
                        <div className="muted" style={{ fontSize: 12.5 }}>
                            {inClass ? 'Class block' : 'Block'} {idx + 1} of {ex.length}
                        </div>
                        <div className="row" style={{ justifyContent: 'space-between', flexWrap: 'nowrap' }}>
                            <ExerciseMedia file={mediaFor(state.library, exNow)} name={exNow.name} size={56} play="always" />
                            <div style={{ minWidth: 0, flex: 1 }}>
                                <div style={{ fontWeight: 600 }}>{exNow.name}</div>
                                <div className="num" style={{ fontSize: 13 }}>
                                    {exNow.sets} x {exNow.reps} · {exNow.load} · rest {exNow.rest}
                                </div>
                            </div>
                            {!inClass && (
                                <div className="row" style={{ flexWrap: 'nowrap', gap: 4 }}>
                                    <button className="btn sm" aria-label="Previous block" disabled={idx === 0} onClick={() => goEx(idx - 1, false)}>
                                        <Icon name="left" size={16} />
                                    </button>
                                    <button
                                        className="btn sm"
                                        aria-label="Next block"
                                        disabled={idx >= ex.length - 1}
                                        onClick={() => goEx(idx + 1, false)}
                                    >
                                        <Icon name="right" size={16} />
                                    </button>
                                </div>
                            )}
                        </div>
                        {inClass && (
                            <div className="muted" style={{ fontSize: 12.5, marginTop: 4 }}>
                                Change the block for everyone from the class bar.
                            </div>
                        )}
                        <LiveSetLog
                            key={`${session.id}-${exNow.id}`}
                            session={session}
                            exercise={exNow}
                            who={first}
                            canAdvance={!inClass && idx < ex.length - 1}
                            onNext={() => goEx(idx + 1, true)}
                        />
                        <LivePlanEditor session={session} />
                    </>
                ) : (
                    <>
                        <div className="muted" style={{ fontSize: 13 }}>No exercises yet. Add them as you go.</div>
                        <AddExerciseBox key={session.id} session={session} startOpen />
                    </>
                )}
            </div>
            )}

                    </>
                )}
                {tab === 'chat' && <ChatPanel key={room} room={room} other={first} as="trainer" connected={connected} />}
                {tab === 'info' && (
                    <div className="cpinfo">
                {session.guest && (
                    <div className="guestbox">
                        <span>
                            <Icon name="phone" size={13} /> <a href={`tel:${session.guest.phone.replace(/[^\d+]/g, '')}`}>{session.guest.phone}</a>
                        </span>
                        {session.guest.email && (
                            <span>
                                <Icon name="mail" size={13} /> <a href={`mailto:${session.guest.email}`}>{session.guest.email}</a>
                            </span>
                        )}
                        {session.guest.note && <span className="muted">“{session.guest.note}”</span>}
                        <small className="muted">Joined with the meet link. Not saved as a client; their sets aren't kept.</small>
                    </div>
                )}
                        {client.goal && !session.guest && (
                            <div className="cpgoal">
                                <small>Goal</small>
                                <span>{client.goal}</span>
                            </div>
                        )}
            <div className="field">
                <label htmlFor={`n-${session.id}`}>Coach notes for {first}</label>
                <textarea id={`n-${session.id}`} className="input" rows={3} value={notes} onChange={(e) => setNotes(e.target.value)} onBlur={() => patch({ notes })} />
            </div>

                    </div>
                )}
            </div>

            <div className="cpfoot">
            <div className="row" style={{ justifyContent: 'space-between' }}>
                <span className="muted num" style={{ fontSize: 13 }}>{call && call.connectedMs() > 0 ? `Video time ${clock(call.connectedMs())}` : ''}</span>
                <button className="btn sm" onClick={end}>
                    <Icon name="stop" size={14} /> {inClass ? `End for ${first}` : 'End session'}
                </button>
            </div>
            </div>
        </aside>
    );
};

const TAB_KEY = 'hybrix-panel-tab';
type PanelTab = 'workout' | 'chat' | 'info';
const readTab = (): PanelTab => {
    try {
        const v = window.localStorage.getItem(TAB_KEY);
        return v === 'chat' || v === 'info' ? v : 'workout';
    } catch {
        return 'workout';
    }
};

const panelCss = `
.cpanel{position:sticky;top:12px;max-height:calc(100dvh - 24px);padding:0;gap:0;overflow:hidden}
.cpanel>*{flex:none}
.cphead{padding:14px 14px 10px}
.cphead h3{margin:0;font-size:17px}
.cpanel>.handnote{margin:0 14px 10px}
.cpaudio{display:flex;align-items:center;gap:8px;margin:0 14px 10px;padding:7px 8px 7px 10px;border-radius:10px;background:var(--line2);font-size:12.5px;line-height:1.35;color:var(--muted)}
.cpaudio.on{background:color-mix(in srgb,var(--good) 12%,transparent);color:var(--ink)}
.cpaudio>span{flex:1;min-width:0}
.cpaudio .btn{flex:none}
.cptabs{display:flex;gap:2px;padding:0 10px;border-bottom:1px solid var(--line2)}
.cptabs button{position:relative;flex:1;display:inline-flex;align-items:center;justify-content:center;gap:6px;padding:9px 6px 10px;border:0;background:none;color:var(--muted);font:inherit;font-size:13.5px;font-weight:650;cursor:pointer;border-bottom:2px solid transparent;margin-bottom:-1px}
.cptabs button:hover{color:var(--ink)}
.cptabs button.on{color:var(--ink);border-bottom-color:var(--energy,#C2410C)}
.cptabs i{font-style:normal;min-width:18px;height:18px;padding:0 5px;border-radius:9px;background:#DC2626;color:#fff;font-size:11px;font-weight:800;display:grid;place-items:center}
.cpbody{flex:1 1 auto;min-height:0;overflow-y:auto;overscroll-behavior:contain;padding:12px 14px;display:flex;flex-direction:column;gap:10px}
.cpbody>.chat{flex:1;min-height:320px;border:0;border-radius:0;margin:-12px -14px}
.cpbody>.chat .chathead{display:none}
.cpbody>.chat .chatlist{max-height:none}
.cpempty{display:flex;align-items:center;gap:8px;font-size:13px;padding:8px 0}
.cpinfo{display:flex;flex-direction:column;gap:10px}
.cpinfo .guestbox{margin:0}
.cpgoal small{display:block;font-size:11.5px;font-weight:700;letter-spacing:.04em;text-transform:uppercase;color:var(--muted)}
.cpgoal span{font-size:13.5px}
.cpinfo .field{margin:0}
.cpfoot{padding:10px 14px;border-top:1px solid var(--line2)}
.cpfoot>.row{flex-wrap:nowrap}
@media (max-width:1100px){.cpanel{position:static;max-height:none}.cpbody{overflow:visible}}
`;
