// Header for a live group class. Same workout for everyone: one block navigator for the whole class.
// Different workouts: where each client is in their own workout, and a button to move everyone on.
// Broadcast and End class either way.
import { sessionPlan } from '../data';
import { sessionClient } from '../data';
import type { Session } from '../data';
import { withEvents } from '../liveFlow';
import { useNow, useStore } from '../store';
import { clock, Icon } from '../ui';
import { useCalls } from '../video/CallProvider';
import { roomFor } from '../video/config';
import { ExerciseMedia, mediaFor } from '../exerciseMedia';
import { endSummary, finishSession, liveLogs } from './liveUtils';

export const ClassBar = ({ name, sessions }: { name: string; sessions: Session[] }) => {
    const { state, update, notify, celebrate } = useStore();
    const calls = useCalls();
    const now = useNow();
    const first = sessions[0];
    if (!first) return null;
    const tplOf = (x: Session) => sessionPlan(state, x);
    const sig = (x: Session) => `${x.templateId}|${x.exercises ? x.exercises.map((e) => e.name).join(',') : ''}`;
    const mixed = sessions.some((x) => sig(x) !== sig(first));
    const tpl = mixed ? undefined : tplOf(first);

    const ids = new Set(sessions.map((s) => s.id));
    const rooms = sessions.map((s) => roomFor(s.trainerId, s.clientId));
    const classCalls = rooms.map((r) => calls.getCall(r));
    const connected = classCalls.filter((c) => c?.status === 'connected').length;
    const broadcasting = !!calls.broadcast && rooms.every((r) => calls.broadcast?.includes(r));
    const idx = tpl ? Math.min(first.currentExercise ?? 0, Math.max(0, tpl.exercises.length - 1)) : 0;
    const exNow = tpl?.exercises[idx];
    const nameOf = (x: Session) => sessionClient(state, x)?.name.split(' ')[0] ?? 'Client';
    const workouts = new Set(sessions.map(sig)).size;
    // Mixed class: move every client one exercise on, each within their own workout
    const everyoneOn = () =>
        update((s) => ({
            ...s,
            sessions: s.sessions.map((x) => {
                if (!ids.has(x.id)) return x;
                const n = sessionPlan(s, x)?.exercises.length ?? 0;
                const i = x.currentExercise ?? 0;
                return i < n - 1 ? withEvents({ ...x, currentExercise: i + 1, restUntil: undefined, restFor: undefined }, [{ k: 'ex', ex: i + 1, by: 'trainer' }]) : x;
            }),
        }));
    const elapsed = now - new Date(first.startedAt ?? first.start).getTime();

    const setBlock = (i: number) =>
        update((s) => ({ ...s, sessions: s.sessions.map((x) => (ids.has(x.id) ? withEvents({ ...x, currentExercise: i, restUntil: undefined, restFor: undefined }, [{ k: 'ex', ex: i, by: 'trainer' }]) : x)) }));

    const endClass = () => {
        const before = state.sessions.filter((x) => ids.has(x.id));
        const patches = new Map<string, Partial<Session>>(
            sessions.map((s, i): [string, Partial<Session>] => [s.id, finishSession(state, s, classCalls[i])]),
        );
        const added = liveLogs(state, sessions);
        const addedIds = new Set(added.map((l) => l.id));
        update((s) => ({ ...s, logs: [...s.logs, ...added], sessions: s.sessions.map((x) => (patches.has(x.id) ? { ...x, ...patches.get(x.id) } : x)) }));
        const sum = endSummary([...patches.values()]);
        const undo = () =>
            update((s) => ({ ...s, logs: s.logs.filter((l) => !addedIds.has(l.id)), sessions: s.sessions.map((x) => before.find((b) => b.id === x.id) ?? x) }));
        if (!sum) {
            notify(`Nobody joined ${name}. Class closed.`, undo);
            return;
        }
        celebrate({
            title: 'Class crushed',
            subtitle: `${name} is done for ${sum.people} ${sum.people === 1 ? 'client' : 'clients'}.`,
            stats: [
                { label: 'clients', value: String(sum.people) },
                { label: 'client minutes', value: String(sum.minutes) },
                { label: 'kcal burned', value: sum.kcal.toLocaleString('en-IN') },
            ],
        });
        notify(`${name} ended${sum.noShows ? ` · ${sum.noShows} didn't join` : ''}`, undo);
    };

    return (
        <div className="classbar">
            <div style={{ minWidth: 0, flex: '1 1 220px' }}>
                <div className="row" style={{ gap: 8 }}>
                    <span className="livedot" />
                    <h3>{name}</h3>
                    <span className="num muted" style={{ fontSize: 13 }}>{clock(elapsed)}</span>
                </div>
                <div className="muted" style={{ fontSize: 13 }}>
                    {tpl ? tpl.name : `${workouts} different workouts`} · {connected} of {sessions.length} clients on video
                </div>
            </div>
            {mixed && (
                <div className="classmix">
                    <div className="mixhead">
                        <span>Each client is on their own workout</span>
                        <button className="btn sm" onClick={everyoneOn} title="Each client moves to the next exercise in their own workout">
                            Everyone next <Icon name="right" size={14} />
                        </button>
                    </div>
                    <div className="mixchips">
                        {sessions.map((x) => {
                            const t = tplOf(x);
                            const n = t?.exercises.length ?? 0;
                            const i = Math.min(x.currentExercise ?? 0, Math.max(0, n - 1));
                            const e = t?.exercises[i];
                            return (
                                <span key={x.id} className={`mixchip${x.workoutDone ? ' done' : ''}`} title={t?.name}>
                                    <b>{nameOf(x)}</b>
                                    <span>{x.workoutDone ? 'Workout done' : e ? `${e.name} · ${i + 1}/${n}` : t?.name ?? 'No workout'}</span>
                                </span>
                            );
                        })}
                    </div>
                </div>
            )}
            {tpl && exNow && (
                <div className="row" style={{ flexWrap: 'nowrap', gap: 6, flex: '1 1 260px', minWidth: 0 }}>
                    <button className="btn sm" aria-label="Previous block for the class" disabled={idx === 0} onClick={() => setBlock(idx - 1)}>
                        <Icon name="left" size={16} />
                    </button>
                    <ExerciseMedia file={mediaFor(state.library, exNow)} name={exNow.name} size={44} play="always" />
                    <div style={{ minWidth: 0 }}>
                        <div className="muted" style={{ fontSize: 12.5 }}>
                            Class block {idx + 1} of {tpl.exercises.length}
                        </div>
                        <div style={{ fontWeight: 600, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                            {exNow.name}{' '}
                            <span className="num muted" style={{ fontWeight: 400, fontSize: 13 }}>
                                {exNow.sets} x {exNow.reps} · {exNow.load}
                            </span>
                        </div>
                    </div>
                    <button
                        className="btn sm"
                        aria-label="Next block for the class"
                        disabled={idx >= tpl.exercises.length - 1}
                        onClick={() => setBlock(idx + 1)}
                    >
                        <Icon name="right" size={16} />
                    </button>
                </div>
            )}
            <div className="row">
                <button
                    className={`btn sm${broadcasting ? ' primary' : ''}`}
                    aria-pressed={broadcasting}
                    disabled={!classCalls.some(Boolean)}
                    onClick={() => calls.setBroadcast(broadcasting ? null : rooms)}
                >
                    <Icon name="broadcast" size={15} /> {broadcasting ? 'Stop broadcast' : 'Broadcast to class'}
                </button>
                <button className="btn sm primary" onClick={endClass}>
                    <Icon name="stop" size={15} /> End class
                </button>
            </div>
        </div>
    );
};
