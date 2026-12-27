// Log a workout: the weight and reps actually done, set by set. Prefilled from the last time each
// exercise was logged (else from the plan), so usually only what changed needs typing.
import { useState } from 'react';
import { uid } from '../data';
import { fromLibrary } from '../exerciseLibrary';
import { ExerciseMedia, mediaFor } from '../exerciseMedia';
import { useStore, type LoggerRequest } from '../store';
import { Field, fmtDate, fmtDay, Icon, Modal } from '../ui';
import {
    doneSets,
    entryFrom,
    entrySummary,
    exKey,
    FEELINGS,
    fmtVolume,
    lastEntry,
    parseRest,
    logStats,
    planFromTarget,
    prsIn,
    suggestNext,
    type ExerciseLog,
    type Feeling,
    type LogUnit,
    type SetLog,
    type WorkoutLog,
} from '../workouts';
import { ExercisePicker } from './ExercisePicker';
import { buzz } from '../mobile';
import { SuggestionChip } from './Suggestion';
import { RestBar } from './RestTimer';
import { kgStep, Stepper, valueStep } from './Stepper';
import { streakFor } from '../streak';

const PROGRAM = 'program';
const UNIT_HEAD: Record<LogUnit, string> = { reps: 'Reps', sec: 'Seconds', m: 'Metres' };
const pad = (n: number) => String(n).padStart(2, '0');
const localDate = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

export const WorkoutLogger = ({ req, onClose }: { req: LoggerRequest; onClose: () => void }) => {
    const { state, role, update, notify, celebrate } = useStore();
    const client = state.clients.find((c) => c.id === req.clientId);
    const session = req.sessionId ? state.sessions.find((s) => s.id === req.sessionId) : undefined;
    const visible = state.templates.filter((t) => t.visibility === 'shared' || t.clientIds.includes(req.clientId));
    const templates = session && !visible.some((t) => t.id === session.templateId) ? [...visible, ...state.templates.filter((t) => t.id === session.templateId)] : visible;
    const program = client?.program ?? [];
    const exercisesFor = (p: string) => (p === PROGRAM ? program : state.templates.find((t) => t.id === p)?.exercises ?? []);
    const build = (p: string) =>
        exercisesFor(p).map((ex) => entryFrom(ex, lastEntry(state.logs, req.clientId, ex.name)?.entry, suggestNext(state, req.clientId, ex)));
    const startPlan = req.templateId ?? session?.templateId ?? (program.length ? PROGRAM : templates[0]?.id ?? PROGRAM);

    const [plan, setPlan] = useState(startPlan);
    const [date, setDate] = useState(() => localDate(session ? new Date(session.start) : new Date()));
    const [entries, setEntries] = useState<ExerciseLog[]>(() => build(startPlan));
    const [feeling, setFeeling] = useState<Feeling | undefined>(undefined);
    const [notes, setNotes] = useState('');
    const [err, setErr] = useState('');
    const [openEx, setOpenEx] = useState<Record<string, boolean>>({});
    const [rest, setRest] = useState<{ until: number; total: number; next?: string } | null>(null);
    if (!client) return null;

    const first = client.name.split(' ')[0];
    const isTrainer = role.kind === 'trainer';
    const doneCount = entries.reduce((a, e) => a + e.sets.filter((s) => s.done).length, 0);

    const choosePlan = (p: string) => {
        setPlan(p);
        setEntries(build(p));
    };
    const setEntry = (id: string, fn: (e: ExerciseLog) => ExerciseLog) => setEntries((list) => list.map((e) => (e.id === id ? fn(e) : e)));
    const setSet = (id: string, i: number, patch: Partial<SetLog>) =>
        setEntry(id, (e) => ({ ...e, sets: e.sets.map((s, j) => (j === i ? { ...s, ...patch } : s)) }));

    const totalSets = entries.reduce((a, e) => a + e.sets.length, 0);
    const exDone = entries.filter((e) => e.sets.length > 0 && e.sets.every((s) => s.done)).length;
    const restFor = (e: ExerciseLog) => {
        const k = exKey(e.name);
        const ex = exercisesFor(plan).find((x) => exKey(x.name) === k) ?? state.library.find((l) => l.id === e.libraryId || exKey(l.name) === k);
        return parseRest(ex?.rest ?? '') || 60;
    };
    // Tick a set: start the rest timer, and when an exercise is finished fold it away and move to the next
    const tick = (e: ExerciseLog, i: number) => {
        const on = !e.sets[i]?.done;
        buzz();
        setSet(e.id, i, { done: on });
        if (!on) return;
        const at = entries.findIndex((x) => x.id === e.id);
        const finishes = e.sets.every((s, j) => j === i || s.done);
        const nextEx = finishes ? entries.slice(at + 1).find((x) => !x.sets.every((s) => s.done)) : e;
        if (finishes) {
            setOpenEx((o) => ({ ...o, [e.id]: false }));
            if (nextEx)
                window.setTimeout(
                    () => document.querySelector(`[data-ex="${nextEx.id}"]`)?.scrollIntoView({ behavior: 'smooth', block: 'start' }),
                    300,
                );
        }
        if (!nextEx) {
            setRest(null);
            return;
        }
        const nextSet = e.sets.findIndex((s, j) => j !== i && !s.done);
        const ms = restFor(e) * 1000;
        setRest({ until: Date.now() + ms, total: ms, next: finishes ? nextEx.name : `${e.name}, set ${nextSet + 1}` });
    };

    const save = () => {
        const clean = entries.map((e) => ({ ...e, sets: e.sets.filter((s) => s.done && (s.value > 0 || s.kg > 0)) })).filter((e) => e.sets.length);
        if (!clean.length) return setErr('Tick at least one set you finished.');
        const today = localDate(new Date());
        let when = date === today ? new Date() : new Date(`${date}T19:00:00`);
        if (session && date === localDate(new Date(session.start)))
            when = new Date(new Date(session.start).getTime() + (session.minutesAttended ?? session.durationMin) * 6e4);
        if (Number.isNaN(when.getTime())) return setErr('Enter a valid date.');
        if (when.getTime() > Date.now() + 60000) return setErr("A workout can't be logged for a future date.");

        const log: WorkoutLog = {
            id: uid('wl'),
            clientId: client.id,
            date: when.toISOString(),
            title: plan === PROGRAM ? 'My exercises' : state.templates.find((t) => t.id === plan)?.name ?? 'Workout',
            sessionId: session?.id,
            loggedBy: isTrainer ? 'trainer' : 'client',
            feeling,
            notes: notes.trim() || undefined,
            entries: clean,
        };
        const prs = prsIn([...state.logs, log], log);
        const st = logStats(log);
        update((s) => ({ ...s, logs: [...s.logs, log] }));
        notify(isTrainer ? `Workout logged for ${client.name}` : 'Workout logged', () => update((s) => ({ ...s, logs: s.logs.filter((x) => x.id !== log.id) })));
        const sBefore = streakFor(state, client.id);
        const sAfter = streakFor({ ...state, logs: [...state.logs, log] }, client.id);
        const goalHit = sBefore.thisWeek < sAfter.goal && sAfter.thisWeek >= sAfter.goal;
        celebrate({
            title: prs.length ? (prs.length === 1 ? 'New personal best' : `${prs.length} personal bests`) : 'Workout logged',
            subtitle: prs.length
                ? prs.join(', ')
                : goalHit
                  ? `Weekly goal hit: ${sAfter.thisWeek} of ${sAfter.goal} days. ${sAfter.weeks}-week streak!`
                  : isTrainer ? `${first}'s sets are saved.` : `Every logged set counts, ${first}.`,
            stats: [
                { label: 'sets done', value: String(st.sets) },
                ...(st.volume ? [{ label: 'total lifted', value: fmtVolume(st.volume) }] : []),
                ...(sAfter.weeks ? [{ label: 'week streak', value: String(sAfter.weeks) }] : []),
                { label: prs.length === 1 ? 'personal best' : 'personal bests', value: String(prs.length) },
            ],
        });
        onClose();
    };

    return (
        <Modal
            title={isTrainer ? `Log a workout for ${client.name}` : 'Log your workout'}
            onClose={onClose}
            footer={
                <>
                    <button className="btn" onClick={onClose}>
                        Cancel
                    </button>
                    <button className="btn primary" onClick={save}>
                        <Icon name="check" size={16} /> Save workout ({doneCount} {doneCount === 1 ? 'set' : 'sets'})
                    </button>
                </>
            }
        >
            <div className="grid" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))' }}>
                <Field label="What did you train?">
                    <select className="input" value={plan} onChange={(e) => choosePlan(e.target.value)}>
                        {program.length > 0 && <option value={PROGRAM}>My exercises ({program.length})</option>}
                        {templates.map((t) => (
                            <option key={t.id} value={t.id}>
                                {t.name}
                            </option>
                        ))}
                    </select>
                </Field>
                <Field label="Date">
                    <input type="date" className="input" value={date} max={localDate(new Date())} onChange={(e) => setDate(e.target.value)} />
                </Field>
            </div>
            <p className="muted" style={{ fontSize: 13, margin: '10px 0 0' }}>
                {session ? `For the session on ${fmtDate(session.start)}. ` : ''}
                Filled in from last time. Change what was different and tick each set you finished.
            </p>

            {totalSets > 0 && (
                <div className="logprog" aria-label={`${doneCount} of ${totalSets} sets done`}>
                    <div className="row" style={{ justifyContent: 'space-between' }}>
                        <b>
                            {doneCount} of {totalSets} sets
                        </b>
                        <span className="muted">
                            {exDone} of {entries.length} exercises done
                        </span>
                    </div>
                    <span className="logbar">
                        <i style={{ width: `${Math.round((doneCount / totalSets) * 100)}%` }} />
                    </span>
                </div>
            )}
            <div className="logexs">
                {entries.map((e) => {
                    const last = lastEntry(state.logs, client.id, e.name);
                    const sug = suggestNext(state, client.id, { name: e.name, ...planFromTarget(e.target) });
                    const onSug = !!sug && e.sets.every((x) => x.kg === sug.kg && x.value === sug.value);
                    const lastSets = last ? doneSets(last.entry) : [];
                    const allDone = e.sets.every((s) => s.done);
                    return (
                        <div key={e.id} className={`card logex${allDone ? ' complete' : ''}${allDone && !openEx[e.id] ? ' collapsed' : ''}`} data-ex={e.id}>
                            <div className="logexhead">
                                <ExerciseMedia file={mediaFor(state.library, e)} name={e.name} size={44} />
                                <div style={{ minWidth: 0, flex: 1 }}>
                                    <b>{e.name}</b>
                                    <div className="muted" style={{ fontSize: 12.5 }}>
                                        Plan {e.target}
                                        {last ? ` · last time ${entrySummary(last.entry)} on ${fmtDay(last.log.date)}` : ''}
                                    </div>
                                </div>
                                {allDone && (
                                    <button className="logexdone" aria-expanded={!!openEx[e.id]} onClick={() => setOpenEx((o) => ({ ...o, [e.id]: !o[e.id] }))}>
                                        <Icon name="check" size={14} /> Done: {entrySummary(e)}
                                        <Icon name="right" size={14} />
                                    </button>
                                )}
                                <button
                                    className="btn sm ghost danger"
                                    aria-label={`Remove ${e.name}`}
                                    onClick={() => setEntries((list) => list.filter((x) => x.id !== e.id))}
                                >
                                    <Icon name="trash" size={14} />
                                </button>
                            </div>
                            {sug && (
                                <SuggestionChip
                                    sug={sug}
                                    onUse={onSug ? undefined : () => setEntry(e.id, (x) => ({ ...x, sets: x.sets.map((s) => ({ ...s, kg: sug.kg, value: sug.value })) }))}
                                    onLast={
                                        onSug && lastSets.length
                                            ? () =>
                                                  setEntry(e.id, (x) => ({
                                                      ...x,
                                                      sets: x.sets.map((s, i) => {
                                                          const p = lastSets[Math.min(i, lastSets.length - 1)];
                                                          return { ...s, kg: p.kg, value: p.value };
                                                      }),
                                                  }))
                                            : undefined
                                    }
                                />
                            )}
                            <div className="setgrid head">
                                <span>Set</span>
                                <span>kg</span>
                                <span>{UNIT_HEAD[e.unit]}</span>
                                <span>Done</span>
                                <span />
                            </div>
                            {e.sets.map((s, i) => (
                                <div key={i} className={`setgrid${s.done ? ' done' : ''}`}>
                                    <span className="num">{i + 1}</span>
                                    <Stepper label={`${e.name} set ${i + 1} weight in kg`} value={s.kg} step={kgStep(s.kg)} decimal onChange={(v) => setSet(e.id, i, { kg: v })} />
                                    <Stepper label={`${e.name} set ${i + 1} ${UNIT_HEAD[e.unit].toLowerCase()}`} value={s.value} step={valueStep(e.unit)} onChange={(v) => setSet(e.id, i, { value: v })} />
                                    <button
                                        className={`setcheck${s.done ? ' on' : ''}`}
                                        aria-label={`${e.name} set ${i + 1} done`}
                                        aria-pressed={s.done}
                                        onClick={() => tick(e, i)}
                                    >
                                        <Icon name="check" size={18} />
                                    </button>
                                    <button
                                        className="btn sm ghost"
                                        aria-label={`Remove set ${i + 1}`}
                                        disabled={e.sets.length === 1}
                                        onClick={() => setEntry(e.id, (x) => ({ ...x, sets: x.sets.filter((_, j) => j !== i) }))}
                                    >
                                        <Icon name="x" size={14} />
                                    </button>
                                </div>
                            ))}
                            <div className="row" style={{ gap: 6, marginTop: 6 }}>
                                <button
                                    className="btn sm"
                                    onClick={() =>
                                        setEntry(e.id, (x) => ({ ...x, sets: [...x.sets, { ...(x.sets[x.sets.length - 1] ?? { kg: 0, value: 0 }), done: false }] }))
                                    }
                                >
                                    <Icon name="plus" size={14} /> Add set
                                </button>
                                <button className="btn sm ghost" onClick={() => setEntry(e.id, (x) => ({ ...x, sets: x.sets.map((s) => ({ ...s, done: !allDone })) }))}>
                                    {allDone ? 'Untick all' : 'Tick all sets'}
                                </button>
                                {e.sets.length > 1 && (
                                    <button className="btn sm ghost setless" onClick={() => setEntry(e.id, (x) => ({ ...x, sets: x.sets.slice(0, -1) }))}>
                                        Remove last set
                                    </button>
                                )}
                            </div>
                        </div>
                    );
                })}
                {!entries.length && <div className="card empty">No exercises in this plan yet. Add one below.</div>}
            </div>

            <ExercisePicker
                library={state.library}
                label="Add another exercise"
                added={entries.map((e) => e.libraryId)}
                onPick={(l) => {
                    const ex = fromLibrary(l);
                    setEntries((list) => [...list, entryFrom(ex, lastEntry(state.logs, client.id, l.name)?.entry, suggestNext(state, client.id, ex))]);
                }}
            />

            <h3 style={{ margin: '16px 0 8px' }}>How did it feel?</h3>
            <div className="seg" role="group" aria-label="How did it feel">
                {FEELINGS.map((f) => (
                    <button key={f.id} aria-pressed={feeling === f.id} onClick={() => setFeeling(feeling === f.id ? undefined : f.id)}>
                        {f.label}
                    </button>
                ))}
            </div>
            <Field label="Notes (optional)" style={{ marginTop: 12 }}>
                <textarea className="input" rows={2} value={notes} onChange={(e) => setNotes(e.target.value)} />
            </Field>
            {err && <div style={{ color: 'var(--bad)', marginTop: 12 }}>{err}</div>}
            {rest && (
                <RestBar
                    until={rest.until}
                    total={rest.total}
                    next={rest.next}
                    onAdd={(sec) =>
                        setRest((r) => (r ? { ...r, until: Math.max(Date.now() + 1000, r.until + sec * 1000), total: Math.max(r.total, r.until + sec * 1000 - Date.now()) } : r))
                    }
                    onSkip={() => setRest(null)}
                    onDone={() => {
                        buzz([160, 80, 160]);
                        setRest(null);
                        notify('Rest done. Next set!');
                    }}
                />
            )}
        </Modal>
    );
};
