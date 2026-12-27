// Navin logs a client's sets during a live call: kg and reps per set, a tick per finished set,
// and a rest timer that starts on each tick. Kept on the live session until it ends, then saved
// to the client's workout log.
import { sessionPlan } from '../data';
import type { Exercise, Session } from '../data';
import { useNow, useStore } from '../store';
import { clock, Icon } from '../ui';
import { entryFrom, entrySummary, exKey, lastEntry, parseRest, suggestNext, type ExerciseLog, type SetLog } from '../workouts';
import { SuggestionChip } from './Suggestion';
import { buzz } from '../mobile';
import { kgStep, Stepper, valueStep } from './Stepper';
import { applyLiveAction, REST_CHOICES, restLabel, trackEvents } from '../liveFlow';

const UNIT: Record<ExerciseLog['unit'], string> = { reps: 'Reps', sec: 'Sec', m: 'Metres' };

export const LiveSetLog = ({
    session,
    exercise,
    who,
    canAdvance,
    onNext,
}: {
    session: Session;
    exercise: Exercise;
    who: string;
    canAdvance: boolean;
    onNext: () => void;
}) => {
    const { state, update } = useStore();
    const now = useNow(1000);
    const key = exKey(exercise.name);
    const last = lastEntry(state.logs, session.clientId, exercise.name);
    const sug = suggestNext(state, session.clientId, exercise);
    const entry: ExerciseLog = session.liveLog?.find((e) => exKey(e.name) === key) ?? entryFrom(exercise, last?.entry, sug);
    const onSug = !!sug && entry.sets.filter((s) => !s.done).every((s) => s.kg === sug.kg && s.value === sug.value);
    const rest = parseRest(exercise.rest);
    const restLeft = session.restUntil ? Math.max(0, session.restUntil - now) : 0;
    const allDone = entry.sets.length > 0 && entry.sets.every((s) => s.done);
    const total = (session.liveLog ?? []).reduce((a, e) => a + e.sets.filter((s) => s.done).length, 0);

    // Merge inside the update so quick taps never overwrite each other
    const write = (fn: (e: ExerciseLog) => ExerciseLog, extra: Partial<Session> = {}) =>
        update((s) => ({
            ...s,
            sessions: s.sessions.map((x) => {
                if (x.id !== session.id) return x;
                const list = x.liveLog ?? [];
                const has = list.some((e) => exKey(e.name) === key);
                const next = fn(list.find((e) => exKey(e.name) === key) ?? entry);
                return { ...x, ...extra, liveLog: has ? list.map((e) => (exKey(e.name) === key ? next : e)) : [...list, next] };
            }),
        }));
    const setSet = (i: number, p: Partial<SetLog>, extra?: Partial<Session>) =>
        write((e) => ({ ...e, sets: e.sets.map((s, j) => (j === i ? { ...s, ...p } : s)) }), extra);
    const exIdx = Math.max(0, (sessionPlan(state, session)?.exercises ?? []).findIndex((x) => x.id === exercise.id));
    const toggle = (i: number) => {
        buzz();
        const on = !entry.sets[i]?.done;
        setSet(i, { done: on }, on && rest > 0 ? { restUntil: Date.now() + rest * 1000, restFor: rest } : {});
        if (on) update((s) => trackEvents(s, session.id, [{ k: 'set', ex: exIdx, set: i, by: 'trainer' }, ...(rest > 0 ? [{ k: 'rest' as const, ex: exIdx, sec: rest, by: 'trainer' as const }] : [])]));
    };
    const restAct = (a: Parameters<typeof applyLiveAction>[2]) => update((s) => applyLiveAction(s, session.id, a, 'trainer'));
    const applySug = () => sug && write((e) => ({ ...e, sets: e.sets.map((s) => (s.done ? s : { ...s, kg: sug.kg, value: sug.value })) }));
    const skipRest = () => restAct({ a: 'restStop' });

    return (
        <div className="livelog">
            <div className="row" style={{ justifyContent: 'space-between' }}>
                <b style={{ fontSize: 13.5 }}>Log {who}'s sets</b>
                {restLeft > 0 && (
                    <span className="restchip" role="timer" aria-label={`Rest ${Math.ceil(restLeft / 1000)} seconds left`}>
                        Rest <b className="num">{clock(restLeft)}</b>
                        <button onClick={() => restAct({ a: 'restAdd', sec: 15 })}>+15 s</button>
                        <button onClick={skipRest}>Skip</button>
                    </span>
                )}
            </div>
            {last && (
                <div className="muted" style={{ fontSize: 12.5, marginTop: 2 }}>
                    Last time: {entrySummary(last.entry)}
                </div>
            )}
            {sug && <SuggestionChip sug={sug} onUse={onSug ? undefined : applySug} />}
            <div className="setgrid live head" style={{ marginTop: 6 }}>
                <span>Set</span>
                <span>kg</span>
                <span>{UNIT[entry.unit]}</span>
                <span />
            </div>
            {entry.sets.map((s, i) => (
                <div key={i} className={`setgrid live${s.done ? ' done' : ''}`}>
                    <span className="num">{i + 1}</span>
                    <Stepper label={`${exercise.name} set ${i + 1} weight in kg`} value={s.kg} step={kgStep(s.kg)} decimal onChange={(v) => setSet(i, { kg: v })} />
                    <Stepper label={`${exercise.name} set ${i + 1} ${UNIT[entry.unit].toLowerCase()}`} value={s.value} step={valueStep(entry.unit)} onChange={(v) => setSet(i, { value: v })} />
                    <button className={`setcheck${s.done ? ' on' : ''}`} aria-label={`${exercise.name} set ${i + 1} done`} aria-pressed={s.done} onClick={() => toggle(i)}>
                        <Icon name="check" size={18} />
                    </button>
                </div>
            ))}
            <div className="row" style={{ gap: 6, marginTop: 6 }}>
                <button
                    className="btn sm"
                    onClick={() => write((e) => ({ ...e, sets: [...e.sets, { ...(e.sets[e.sets.length - 1] ?? { kg: 0, value: 0 }), done: false }] }))}
                >
                    <Icon name="plus" size={14} /> Set
                </button>
                {entry.sets.length > 1 && (
                    <button className="btn sm ghost" onClick={() => write((e) => ({ ...e, sets: e.sets.slice(0, -1) }))}>
                        Remove last set
                    </button>
                )}
                {canAdvance && allDone && (
                    <button className="btn sm primary" style={{ marginLeft: 'auto' }} onClick={onNext}>
                        Next exercise <Icon name="right" size={14} />
                    </button>
                )}
            </div>
            <div className="restpick" role="group" aria-label="Start a rest timer">
                <span>Rest timer</span>
                {REST_CHOICES.map((sec) => (
                    <button key={sec} className="chip" onClick={() => restAct({ a: 'rest', sec })}>
                        {restLabel(sec)}
                    </button>
                ))}
            </div>
            <div className="muted" style={{ fontSize: 12.5, marginTop: 8 }}>
                {total ? `${total} ${total === 1 ? 'set' : 'sets'} logged this session. ` : ''}
                {who} sees the set count and rest timer. Sets are saved to {who}'s workout log when the session ends.
            </div>
        </div>
    );
};
