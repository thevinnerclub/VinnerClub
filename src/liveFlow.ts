// What can happen to a live session's workout: a set done, a rest started or stopped, the next exercise.
// Used by Navin's controls and by the client's buttons on the call screen (sent over the private call room).
// Every change is also written to the session timeline, which the timing report is made from.
import { sessionPlan } from './data';
import type { AppState, Session } from './data';
import type { TimingEvent } from './pdf/docs';
import { entryFrom, exKey, lastEntry, parseRest, suggestNext, type ExerciseLog } from './workouts';

export type LiveEvent = TimingEvent;
type NewEvent = Omit<LiveEvent, 't'>;
export type LiveAction = { a: 'set' } | { a: 'next' } | { a: 'rest'; sec: number } | { a: 'restAdd'; sec: number } | { a: 'restStop' };
export const REST_CHOICES = [30, 60, 90, 120];
export const restLabel = (sec: number) => (sec >= 60 && sec % 60 === 0 ? `${sec / 60} min` : sec > 60 ? `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, '0')}` : `${sec} s`);

export const withEvents = (x: Session, evs: NewEvent[], t = Date.now()): Session =>
    evs.length ? { ...x, timeline: [...(x.timeline ?? []), ...evs.map((e) => ({ ...e, t }))].slice(-800) } : x;

export const trackEvents = (s: AppState, id: string, evs: NewEvent[]): AppState => ({
    ...s,
    sessions: s.sessions.map((x) => (x.id === id ? withEvents(x, evs) : x)),
});

export const applyLiveAction = (s: AppState, id: string, act: LiveAction, by: 'trainer' | 'client', now = Date.now()): AppState => {
    const x = s.sessions.find((q) => q.id === id);
    if (!x || x.status !== 'live') return s;
    const exs = sessionPlan(s, x)?.exercises ?? [];
    const idx = Math.min(x.currentExercise ?? 0, Math.max(0, exs.length - 1));
    const e = exs[idx];
    if (!e) return s;
    const resting = !!x.restUntil && x.restUntil > now;
    let next: Session = x;
    const evs: NewEvent[] = [];
    if (act.a === 'set') {
        const key = exKey(e.name);
        const list = x.liveLog ?? [];
        const entry: ExerciseLog = list.find((l) => exKey(l.name) === key) ?? entryFrom(e, lastEntry(s.logs, x.clientId, e.name)?.entry, suggestNext(s, x.clientId, e));
        let i = entry.sets.findIndex((q) => !q.done);
        let sets = entry.sets;
        if (i < 0) {
            // An extra set beyond the plan
            i = sets.length;
            sets = [...sets, { ...(sets[sets.length - 1] ?? { kg: 0, value: 0 }), done: false }];
        }
        const upd: ExerciseLog = { ...entry, sets: sets.map((q, j) => (j === i ? { ...q, done: true } : q)) };
        const allDone = upd.sets.every((q) => q.done);
        const rest = parseRest(e.rest);
        const has = list.some((l) => exKey(l.name) === key);
        next = {
            ...x,
            liveLog: has ? list.map((l) => (exKey(l.name) === key ? upd : l)) : [...list, upd],
            ...(rest > 0 && !allDone ? { restUntil: now + rest * 1000, restFor: rest } : { restUntil: undefined, restFor: undefined }),
        };
        if (resting) evs.push({ k: 'restEnd', ex: idx, by });
        evs.push({ k: 'set', ex: idx, set: i, by });
        if (rest > 0 && !allDone) evs.push({ k: 'rest', ex: idx, sec: rest, by });
    } else if (act.a === 'next') {
        if (resting) evs.push({ k: 'restEnd', ex: idx, by });
        evs.push({ k: 'exDone', ex: idx, by });
        if (idx < exs.length - 1) {
            next = { ...x, currentExercise: idx + 1, restUntil: undefined, restFor: undefined };
            evs.push({ k: 'ex', ex: idx + 1, by });
        } else next = { ...x, workoutDone: true, restUntil: undefined, restFor: undefined };
    } else if (act.a === 'rest') {
        const sec = Math.max(5, Math.min(900, Math.round(act.sec)));
        next = { ...x, restUntil: now + sec * 1000, restFor: sec };
        evs.push({ k: 'rest', ex: idx, sec, by });
    } else if (act.a === 'restAdd') {
        const left = resting ? Math.round(((x.restUntil ?? now) - now) / 1000) : 0;
        const sec = Math.max(5, Math.min(900, left + Math.round(act.sec)));
        next = { ...x, restUntil: now + sec * 1000, restFor: (resting ? x.restFor ?? 0 : 0) + Math.round(act.sec) };
        evs.push({ k: 'rest', ex: idx, sec, by });
    } else if (act.a === 'restStop') {
        if (!x.restUntil) return s;
        next = { ...x, restUntil: undefined, restFor: undefined };
        evs.push({ k: 'restEnd', ex: idx, by });
    }
    return { ...s, sessions: s.sessions.map((q) => (q.id === id ? withEvents(next, evs, now) : q)) };
};
