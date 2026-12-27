// Changing a client's workout while the session runs: add an exercise (a warm-up first, then the next 2 or 3),
// or take out one that hasn't started. Only this session's list changes; the saved workout stays as it is.
import { useState } from 'react';
import { sessionClient, sessionPlan, type AppState, type Exercise, type Session } from '../data';
import { fromLibrary, newLibraryExercise } from '../exerciseLibrary';
import { ExerciseMedia, mediaFor } from '../exerciseMedia';
import { withEvents } from '../liveFlow';
import { useStore } from '../store';
import { Icon } from '../ui';
import { exKey } from '../workouts';
import { ExercisePicker } from './ExercisePicker';

const planOf = (st: AppState, x: Session) => sessionPlan(st, x)?.exercises ?? [];
const newId = () => `ex-${Math.random().toString(36).slice(2, 9)}`;

/** Adds an exercise to the end of each session's list. A client with nothing left to do moves straight onto it. */
export const addToLive = (st: AppState, ids: string[], e: Exercise): AppState => ({
    ...st,
    sessions: st.sessions.map((x) => {
        if (!ids.includes(x.id) || x.status !== 'live') return x;
        const cur = planOf(st, x);
        const jump = cur.length === 0 || !!x.workoutDone;
        const next: Session = { ...x, exercises: [...cur, { ...e, id: newId() }], workoutDone: false };
        return jump ? withEvents({ ...next, currentExercise: cur.length, restUntil: undefined, restFor: undefined }, [{ k: 'ex', ex: cur.length, by: 'trainer' }]) : next;
    }),
});

/** Sets ticked for an exercise in this session. */
const doneSets = (x: Session, e: Exercise) => x.liveLog?.find((l) => exKey(l.name) === exKey(e.name))?.sets.filter((q) => q.done).length ?? 0;

/** Exercises already done or passed stay (the timing report needs them); the current one or later ones can go if no set is ticked. */
export const canRemove = (x: Session, list: Exercise[], i: number) => i >= Math.min(x.currentExercise ?? 0, Math.max(0, list.length - 1)) && doneSets(x, list[i]) === 0;

export const removeFromLive = (st: AppState, id: string, i: number): AppState => ({
    ...st,
    sessions: st.sessions.map((x) => {
        if (x.id !== id) return x;
        const cur = planOf(st, x);
        if (!cur[i] || !canRemove(x, cur, i)) return x;
        const list = cur.filter((_, k) => k !== i);
        const idx = Math.min(x.currentExercise ?? 0, Math.max(0, cur.length - 1));
        const at = Math.max(0, Math.min(i < idx ? idx - 1 : idx, list.length - 1));
        const next: Session = { ...x, exercises: list, currentExercise: at };
        return i === idx ? withEvents({ ...next, restUntil: undefined, restFor: undefined }, list.length ? [{ k: 'ex', ex: at, by: 'trainer' }] : []) : next;
    }),
});

/** Undo helper: puts these sessions back as they were. */
const restore = (before: Session[]) => (st: AppState): AppState => ({ ...st, sessions: st.sessions.map((x) => before.find((b) => b.id === x.id) ?? x) });

export const useRemoveLive = (session: Session) => {
    const { state, update, notify } = useStore();
    return (i: number) => {
        const e = planOf(state, session)[i];
        if (!e) return;
        update((st) => removeFromLive(st, session.id, i));
        notify(`${e.name} taken out`, () => update(restore([session])));
    };
};

const RESTS = ['0:30', '0:45', '1:00', '1:30', '2:00', '3:00'];

/** "Add exercise": search the library (or type a new one), set sets, reps, load and rest, add. Stays open to add a few in a row. */
export const AddExerciseBox = ({ session, startOpen = false }: { session: Session; startOpen?: boolean }) => {
    const { state, update, notify } = useStore();
    const [open, setOpen] = useState(startOpen);
    const [draft, setDraft] = useState<Exercise | null>(null);
    const plan = sessionPlan(state, session);
    const list = plan?.exercises ?? [];
    const classmates = session.groupId ? state.sessions.filter((s) => s.status === 'live' && s.groupId === session.groupId) : [session];
    const sig = (x: Session) => planOf(state, x).map((e) => e.name).join(',');
    const sameClass = classmates.length > 1 && classmates.every((x) => sig(x) === sig(session));
    const [all, setAll] = useState(sameClass);
    const first = sessionClient(state, session)?.name.split(' ')[0] ?? 'Client';

    if (!open)
        return (
            <button className="btn sm lpaddbtn" onClick={() => setOpen(true)}>
                <Icon name="plus" size={14} /> Add exercise
            </button>
        );

    const add = () => {
        if (!draft || !draft.name.trim()) return;
        const ids = all && classmates.length > 1 ? classmates.map((x) => x.id) : [session.id];
        const before = state.sessions.filter((x) => ids.includes(x.id));
        const e: Exercise = { ...draft, sets: Math.max(1, Math.min(20, Math.round(draft.sets) || 1)) };
        update((st) => addToLive(st, ids, e));
        notify(`${e.name} added for ${ids.length > 1 ? `the class (${ids.length})` : first}`, () => update(restore(before)));
        setDraft(null);
    };
    const set = (p: Partial<Exercise>) => setDraft((d) => (d ? { ...d, ...p } : d));
    const rests = draft && !RESTS.includes(draft.rest) && draft.rest ? [draft.rest, ...RESTS] : RESTS;

    return (
        <div className="lpbox">
            <div className="lpboxh">
                <b>{list.length ? 'Add an exercise' : `Add ${first}'s first exercise`}</b>
                <button className="btn sm ghost" onClick={() => { setOpen(false); setDraft(null); }}>
                    Done
                </button>
            </div>
            {!list.length && <small className="muted">Start with a warm-up, then add the next few as you go.</small>}
            {!draft ? (
                <ExercisePicker
                    library={state.library}
                    added={list.map((e) => e.libraryId)}
                    label="Search exercises"
                    onPick={(l) => setDraft(fromLibrary(l))}
                    onCreate={(name) => {
                        const l = newLibraryExercise(name, plan?.focus ?? 'Cross training');
                        update((st) => ({ ...st, library: [...st.library, l] }));
                        setDraft(fromLibrary(l));
                    }}
                />
            ) : (
                <div className="lpdraft">
                    <div className="lpdh">
                        <ExerciseMedia file={mediaFor(state.library, draft)} name={draft.name} size={44} play="always" />
                        <b>{draft.name}</b>
                        <button className="btn sm ghost" onClick={() => setDraft(null)} aria-label="Pick another exercise" title="Pick another">
                            <Icon name="x" size={14} />
                        </button>
                    </div>
                    <div className="lpfields">
                        <label>
                            <span>Sets</span>
                            <input className="input" type="number" min={1} max={20} inputMode="numeric" value={draft.sets} onChange={(e) => set({ sets: Number(e.target.value) })} />
                        </label>
                        <label>
                            <span>Reps or time</span>
                            <input className="input" value={draft.reps} onChange={(e) => set({ reps: e.target.value })} placeholder="10 or 40 s" />
                        </label>
                        <label>
                            <span>Load</span>
                            <input className="input" value={draft.load} onChange={(e) => set({ load: e.target.value })} placeholder="16 kg" />
                        </label>
                        <label>
                            <span>Rest</span>
                            <select className="input" value={draft.rest} onChange={(e) => set({ rest: e.target.value })}>
                                {rests.map((r) => (
                                    <option key={r} value={r}>
                                        {r}
                                    </option>
                                ))}
                            </select>
                        </label>
                    </div>
                    {classmates.length > 1 && (
                        <label className="lpall">
                            <input type="checkbox" checked={all} onChange={(e) => setAll(e.target.checked)} /> For the whole class ({classmates.length})
                        </label>
                    )}
                    <button className="btn sm primary" onClick={add}>
                        <Icon name="plus" size={14} /> {list.length && !session.workoutDone ? 'Add to the plan' : 'Add and start it'}
                    </button>
                </div>
            )}
        </div>
    );
};

/** Under the current exercise in the client panel: what's coming, with remove, and Add exercise. */
export const LivePlanEditor = ({ session }: { session: Session }) => {
    const { state } = useStore();
    const remove = useRemoveLive(session);
    const list = planOf(state, session);
    const idx = Math.min(session.currentExercise ?? 0, Math.max(0, list.length - 1));
    const next = list.map((e, i) => ({ e, i })).filter((x) => x.i > idx);
    return (
        <div className="lpedit">
            {next.length > 0 && (
                <>
                    <small className="muted">Up next</small>
                    <ol className="lplist">
                        {next.map(({ e, i }) => (
                            <li key={e.id}>
                                <span className="lpn">{i + 1}</span>
                                <span className="lpname">{e.name}</span>
                                <span className="lpdose num">
                                    {e.sets} × {e.reps}
                                </span>
                                {canRemove(session, list, i) && (
                                    <button className="lpx" onClick={() => remove(i)} aria-label={`Take out ${e.name}`} title="Take out">
                                        <Icon name="x" size={13} />
                                    </button>
                                )}
                            </li>
                        ))}
                    </ol>
                </>
            )}
            <AddExerciseBox session={session} />
        </div>
    );
};

export const livePlanCss = `
.lpaddbtn{align-self:flex-start}
.lpedit{display:flex;flex-direction:column;gap:6px;margin-top:10px}
.lplist{list-style:none;margin:0;padding:0;display:flex;flex-direction:column;gap:2px}
.lplist li{display:flex;align-items:center;gap:8px;padding:5px 6px;border-radius:8px;font-size:13px}
.lplist li:hover{background:var(--line2)}
.lpn{width:18px;height:18px;flex:none;border-radius:50%;display:grid;place-items:center;font-size:10.5px;font-weight:800;background:var(--line2);color:var(--muted)}
.lpname{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.lpdose{font-size:12px;color:var(--muted)}
.lpx{flex:none;width:24px;height:24px;display:grid;place-items:center;border:0;border-radius:6px;background:transparent;color:var(--muted);cursor:pointer}
.lpx:hover{background:color-mix(in srgb,var(--bad,#B91C1C) 14%,transparent);color:var(--bad,#B91C1C)}
.lpbox{display:flex;flex-direction:column;gap:8px;padding:10px;border:1px dashed color-mix(in srgb,var(--energy,#C2410C) 45%,var(--line));border-radius:12px;background:color-mix(in srgb,var(--energy,#C2410C) 4%,transparent)}
.lpboxh{display:flex;align-items:center;justify-content:space-between;gap:8px;font-size:13.5px}
.lpdraft{display:flex;flex-direction:column;gap:8px}
.lpdh{display:flex;align-items:center;gap:10px}
.lpdh b{flex:1;min-width:0;font-size:14px}
.lpfields{display:grid;grid-template-columns:70px minmax(0,1fr) minmax(0,1fr) 84px;gap:6px}
.lpfields label{display:flex;flex-direction:column;gap:3px;font-size:11.5px;font-weight:700;color:var(--muted)}
.lpfields .input{height:34px;font-size:13.5px;padding:0 8px;min-width:0}
.lpall{display:flex;align-items:center;gap:6px;font-size:13px}
.lpdraft>.btn.primary{align-self:flex-start}
.spotplan li{display:flex;align-items:center;gap:2px}
.spotplan li>button:first-child{flex:1;min-width:0}
@media (max-width:520px){.lpfields{grid-template-columns:1fr 1fr}}
`;
