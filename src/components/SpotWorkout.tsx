// Spotlight view: the pinned client's workout next to their video, inside the stage (so it shows in full screen too).
// The whole plan with sets done, the current exercise with its animation, set logging and rest, and moving on.
import { sessionPlan } from '../data';
import type { Session } from '../data';
import { sessionClient } from '../data';
import { ExerciseMedia, mediaFor } from '../exerciseMedia';
import { withEvents } from '../liveFlow';
import { useNow, useStore } from '../store';
import { Icon } from '../ui';
import { exKey } from '../workouts';
import { LiveSetLog } from './LiveSetLog';
import { useState } from 'react';
import { AddExerciseBox, canRemove, livePlanCss, useRemoveLive } from './LivePlan';

export const SpotWorkout = ({ session, onHide }: { session: Session; onHide: () => void }) => {
    const { state, update } = useStore();
    const now = useNow(1000);
    const [edit, setEdit] = useState(false);
    const remove = useRemoveLive(session);
    const client = sessionClient(state, session);
    const tpl = sessionPlan(state, session);
    if (!client || !tpl) return null;
    const first = client.name.split(' ')[0];
    const ex = tpl.exercises;
    const idx = Math.min(session.currentExercise ?? 0, Math.max(0, ex.length - 1));
    const exNow = ex[idx];
    const inClass = !!session.groupId && state.sessions.filter((s) => s.status === 'live' && s.groupId === session.groupId).length > 1;
    const restLeft = session.restUntil ? Math.max(0, Math.round((session.restUntil - now) / 1000)) : 0;

    const progress = ex.map((e) => {
        const lg = session.liveLog?.find((l) => exKey(l.name) === exKey(e.name));
        const total = lg ? lg.sets.length : e.sets;
        const done = lg ? lg.sets.filter((x) => x.done).length : 0;
        return { done, total };
    });
    const setsDone = progress.reduce((a, p) => a + p.done, 0);
    const setsTotal = progress.reduce((a, p) => a + p.total, 0);

    // Moving between exercises is recorded for the timing report (same as the client panel)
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

    return (
        <aside className="spotside" aria-label={`${first}'s workout`}>
            <div className="spothead">
                <div style={{ minWidth: 0 }}>
                    <small>{first}'s workout{session.guest ? ' · guest' : ''}</small>
                    <b>{tpl.name}</b>
                </div>
                <button className={`btn sm${edit ? ' primary' : ' ghost'}`} onClick={() => setEdit(!edit)} aria-pressed={edit} title="Add or take out exercises">
                    <Icon name="edit" size={14} /> {edit ? 'Done' : 'Edit'}
                </button>
                <button className="btn sm ghost" onClick={onHide} aria-label="Hide workout" title="Hide workout (W)">
                    <Icon name="x" size={15} />
                </button>
            </div>
            <div className="spotbar" aria-label={`${setsDone} of ${setsTotal} sets done`}>
                <i style={{ width: `${setsTotal ? (100 * setsDone) / setsTotal : 0}%` }} />
            </div>
            <small className="muted num">
                {setsDone} of {setsTotal} sets · exercise {idx + 1} of {ex.length}
                {session.workoutDone ? ' · finished' : ''}
            </small>

            <ol className="spotplan">
                {ex.map((e, i) => {
                    const p = progress[i];
                    const cur = i === idx;
                    const done = p.total > 0 && p.done >= p.total;
                    return (
                        <li key={e.id} className={`${cur ? 'cur' : ''}${done ? ' done' : ''}`}>
                            <button disabled={inClass || cur} onClick={() => goEx(i, false)} title={inClass ? 'Change the exercise for the class from the class bar' : cur ? 'Now' : `Go to ${e.name}`}>
                                <span className="spotnum">{done ? <Icon name="check" size={12} /> : i + 1}</span>
                                <span className="spotname">{e.name}</span>
                                <span className="spotsets num">
                                    {p.done}/{p.total}
                                </span>
                            </button>
                            {edit && canRemove(session, ex, i) && (
                                <button className="lpx" onClick={() => remove(i)} aria-label={`Take out ${e.name}`} title="Take out">
                                    <Icon name="x" size={13} />
                                </button>
                            )}
                        </li>
                    );
                })}
            </ol>
            {(edit || !ex.length || session.workoutDone) && <AddExerciseBox key={session.id} session={session} startOpen={!ex.length} />}

            {exNow ? (
                <div className="spotnow">
                    <div className="spotnowh">
                        <ExerciseMedia file={mediaFor(state.library, exNow)} name={exNow.name} size={84} play="always" />
                        <div style={{ minWidth: 0, flex: 1 }}>
                            <small>Now</small>
                            <b>{exNow.name}</b>
                            <span className="num">
                                {exNow.sets} × {exNow.reps}
                                {exNow.load ? ` · ${exNow.load}` : ''} · rest {exNow.rest}
                            </span>
                            {restLeft > 0 && <span className="spotrest num">Resting {Math.floor(restLeft / 60)}:{String(restLeft % 60).padStart(2, '0')}</span>}
                        </div>
                    </div>
                    {!inClass && (
                        <div className="row" style={{ gap: 6 }}>
                            <button className="btn sm" disabled={idx === 0} onClick={() => goEx(idx - 1, false)}>
                                <Icon name="left" size={14} /> Previous
                            </button>
                            <button className="btn sm" disabled={idx >= ex.length - 1} onClick={() => goEx(idx + 1, false)}>
                                Next <Icon name="right" size={14} />
                            </button>
                        </div>
                    )}
                    {inClass && <small className="muted">In a class, move everyone on from the class bar.</small>}
                    <LiveSetLog key={`${session.id}-${exNow.id}`} session={session} exercise={exNow} who={first} canAdvance={!inClass && idx < ex.length - 1} onNext={() => goEx(idx + 1, true)} />
                </div>
            ) : (
                <p className="muted">No exercises yet. Add one above and {first} sees it straight away.</p>
            )}
        </aside>
    );
};

export const spotWorkoutCss = livePlanCss + `
.spot.withside{display:grid;grid-template-columns:minmax(0,1fr) minmax(300px,380px);grid-template-areas:'big side' 'strip side';gap:10px;align-items:start}
.spot.withside>.vtile{grid-area:big;max-width:none;margin:0}
.spot.withside>.strip{grid-area:strip}
.spot.withside>.spotside{grid-area:side}
.spotside{background:var(--surface);color:var(--ink);border-radius:14px;padding:14px;display:flex;flex-direction:column;gap:10px;max-height:calc(100dvh - 190px);overflow-y:auto;min-width:0}
.stage.isfull .spotside{max-height:calc(100dvh - 170px)}
.spothead{display:flex;align-items:flex-start;gap:6px}
.spothead>div{flex:1}
.spothead small{display:block;font-size:11.5px;font-weight:700;letter-spacing:.05em;text-transform:uppercase;color:var(--muted)}
.spothead b{display:block;font-size:16px;line-height:1.25}
.spotbar{height:6px;border-radius:3px;background:var(--line2);overflow:hidden}
.spotbar i{display:block;height:100%;background:var(--energy,#C2410C);border-radius:3px;transition:width .3s}
.spotplan{list-style:none;margin:0;padding:0;display:flex;flex-direction:column;gap:2px}
.spotplan button{display:flex;align-items:center;gap:8px;width:100%;padding:6px 8px;border:0;border-radius:8px;background:transparent;color:var(--ink);font:inherit;font-size:13.5px;text-align:left;cursor:pointer}
.spotplan button:hover:not(:disabled){background:var(--line2)}
.spotplan button:disabled{cursor:default}
.spotplan li.cur button{background:color-mix(in srgb,var(--energy,#C2410C) 12%,transparent);font-weight:650}
.spotplan li.done .spotname{color:var(--muted);text-decoration:line-through}
.spotnum{width:20px;height:20px;flex:none;border-radius:50%;display:grid;place-items:center;font-size:11px;font-weight:800;background:var(--line2);color:var(--muted)}
.spotplan li.cur .spotnum{background:var(--energy,#C2410C);color:#fff}
.spotplan li.done .spotnum{background:var(--good);color:#fff}
.spotname{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.spotsets{font-size:12px;color:var(--muted)}
.spotnow{display:flex;flex-direction:column;gap:10px;padding-top:10px;border-top:1px solid var(--line2)}
.spotnowh{display:flex;gap:12px;align-items:center}
.spotnowh small{display:block;font-size:11px;font-weight:800;letter-spacing:.06em;text-transform:uppercase;color:var(--energy,#C2410C)}
.spotnowh b{display:block;font-size:16px}
.spotnowh span{display:block;font-size:13px;color:var(--muted)}
.spotnowh .spotrest{color:#B45309;font-weight:700}
@media (max-width:900px){.spot.withside{grid-template-columns:minmax(0,1fr);grid-template-areas:'big' 'side' 'strip'}.spotside{max-height:none}}
`;
