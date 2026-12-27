import { sessionPlan } from '../data';
import { estimateCalories, type AppState, type Session, sessionClient } from '../data';
import type { PeerCall } from '../video/PeerCall';
import { liveSessionLog, type WorkoutLog } from '../workouts';

export const openLink = (url: string) => {
    if (url) window.open(url, '_blank', 'noopener');
};

/** Did the client actually take part: on video at some point, or sets ticked, or they pressed something on their screen. */
export const didJoin = (session: Session, call: PeerCall | undefined) =>
    (call?.connectedMs() ?? 0) > 0 ||
    call?.status === 'connected' ||
    !!session.liveLog?.some((l) => l.sets.some((x) => x.done)) ||
    !!session.timeline?.some((e) => e.by === 'client');

/** Fields to save when a live session ends. Uses real video time when the call connected for a minute or more.
 *  Nobody joined: no minutes or calories. A booked session counts as missed; one started on the spot is just closed. */
export const finishSession = (state: AppState, session: Session, call: PeerCall | undefined, now = Date.now()): Partial<Session> => {
    if (!didJoin(session, call))
        return session.unplanned
            ? { status: 'cancelled', endedAt: new Date(now).toISOString(), restUntil: undefined, minutesAttended: 0, calories: 0, cancelledBy: 'trainer', cancelReason: "Didn't join", cancelledAt: new Date(now).toISOString(), seenByTrainer: true }
            : { status: 'missed', endedAt: new Date(now).toISOString(), restUntil: undefined, minutesAttended: 0, calories: 0 };
    const client = sessionClient(state, session);
    const tpl = sessionPlan(state, session);
    const elapsed = now - new Date(session.startedAt ?? session.start).getTime();
    const videoMs = call?.connectedMs() ?? 0;
    const minutes = Math.max(1, Math.round((videoMs >= 60000 ? videoMs : elapsed) / 60000));
    return {
        status: 'completed',
        endedAt: new Date(now).toISOString(),
        restUntil: undefined,
        minutesAttended: minutes,
        calories: client && tpl ? estimateCalories(tpl.focus, client.weightKg, minutes) : 0,
    };
};

/** The "Session crushed" numbers for the sessions that really happened (null when nobody joined). */
export const endSummary = (vals: Partial<Session>[]) => {
    const done = vals.filter((p) => p.status === 'completed');
    if (!done.length) return null;
    return {
        people: done.length,
        minutes: done.reduce((a, p) => a + (p.minutesAttended ?? 0), 0),
        kcal: done.reduce((a, p) => a + (p.calories ?? 0), 0),
        noShows: vals.length - done.length,
    };
};

/** A group class (sessions sharing a groupId) or a single 1-on-1 session. */
export interface Unit {
    key: string;
    name: string | null;
    sessions: Session[];
}

export const toUnits = (list: Session[]): Unit[] => {
    const map = new Map<string, Unit>();
    for (const s of list) {
        const key = s.groupId ?? s.id;
        let u = map.get(key);
        if (!u) {
            u = { key, name: s.groupId ? s.groupName ?? 'Group class' : null, sessions: [] };
            map.set(key, u);
        }
        u.sessions.push(s);
    }
    return [...map.values()];
};

/** Workout logs for the sets Navin ticked during these live sessions (none for sessions already logged). */
export const liveLogs = (state: AppState, list: Session[], now = Date.now()): WorkoutLog[] =>
    list
        .filter((s) => !s.guest) // guests have no workout history to save into
        .map((s) =>
            liveSessionLog(s, sessionPlan(state, s)?.name ?? 'Live session', state.logs.some((l) => l.sessionId === s.id), now),
        )
        .filter((l): l is WorkoutLog => !!l);
