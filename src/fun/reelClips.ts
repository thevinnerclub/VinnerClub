// What the animation card plays in each place: a session's own exercises, else a warm-up flow
// (clients) or a daily exercise spotlight (Navin, sign-in page).
import { sessionPlan } from '../data';
import type { AppState, Exercise, Session, Template } from '../data';
import type { LibraryExercise } from '../exerciseLibrary';
import { fmtTime } from '../ui';
import type { CardClip } from './ReelCard';
import { ROUTINE } from './WorkoutReel';

export interface ReelSpec {
    title: string;
    subtitle?: string;
    clips: CardClip[];
}

const firstLine = (s?: string) => (s ? s.split(/(?<=[.!?])\s+/)[0].replace(/\.$/, '').trim() || undefined : undefined);
const doseOf = (sets?: number, reps?: string, load?: string) => {
    if (!sets || !reps) return undefined;
    const l = load && !/bodyweight/i.test(load) && load.length <= 10 ? ` · ${load}` : '';
    return `${sets} × ${reps}${l}`;
};
const fromLib = (l: LibraryExercise, dose = true): CardClip => ({
    id: l.id,
    name: l.name,
    kind: l.category,
    muscles: l.muscles,
    dose: dose ? doseOf(l.sets, l.reps, l.load) : undefined,
    cue: firstLine(l.cues),
});
const libOf = (state: AppState, e: Pick<Exercise, 'libraryId' | 'name'>) =>
    (e.libraryId && state.library.find((x) => x.id === e.libraryId)) || state.library.find((x) => x.name.toLowerCase() === e.name.trim().toLowerCase());

/** The exercises of a workout, with the sets and reps it prescribes. */
export const templateClips = (state: AppState, tpl: Template | undefined): CardClip[] =>
    (tpl?.exercises ?? []).slice(0, 8).map((e, k) => {
        const l = libOf(state, e);
        return { id: `${e.id}-${k}`, name: e.name, kind: l?.category ?? tpl?.focus, muscles: l?.muscles, dose: doseOf(e.sets, e.reps, e.load), cue: firstLine(l?.cues) };
    });

export const warmupClips = (state: AppState): CardClip[] =>
    ROUTINE.map((c) => {
        const l = state.library.find((x) => x.gif === c.gif);
        return l ? { ...fromLib(l, false), kind: 'Warm-up' } : { id: c.gif, name: c.note ?? c.label, kind: 'Warm-up' };
    });

/** Six exercises, a different mix each day, spread across the training styles. */
export const spotlightClips = (state: AppState, day = Math.floor(Date.now() / 864e5)): CardClip[] => {
    const pool = state.library;
    if (pool.length < 6) return warmupClips(state);
    let seed = (day * 2654435761) >>> 0;
    const rnd = () => ((seed = (Math.imul(seed ^ (seed >>> 15), 2246822507) + 0x9e3779b9) >>> 0) / 2 ** 32);
    const shuffled = [...pool].sort((a, b) => a.id.localeCompare(b.id)).map((l) => [rnd(), l] as const).sort((a, b) => a[0] - b[0]).map((x) => x[1]);
    const picked: LibraryExercise[] = [];
    for (const l of shuffled) {
        if (picked.length >= 6) break;
        if (picked.filter((p) => p.category === l.category).length >= 2 && shuffled.length > 12) continue;
        picked.push(l);
    }
    return picked.map((l) => fromLib(l));
};

/** Client banner: their next session's workout, else a warm-up flow. */
export const clientReel = (state: AppState, next: Session | undefined, live: boolean): ReelSpec => {
    const tpl = next ? sessionPlan(state, next) : undefined;
    const plan = templateClips(state, tpl);
    if (plan.length >= 2 && tpl) return { title: live ? "Today's workout" : 'Your next workout', subtitle: tpl.name, clips: plan };
    return { title: 'Warm-up flow', subtitle: 'Move along while you wait', clips: warmupClips(state) };
};

/** Navin's banner: the workout running now or coming up next, else today's exercise spotlight. */
export const coachReel = (state: AppState, now = Date.now()): ReelSpec => {
    const live = state.sessions.find((s) => s.status === 'live');
    const next =
        live ??
        state.sessions
            .filter((s) => s.status === 'scheduled' && new Date(s.start).getTime() + s.durationMin * 60000 > now)
            .sort((a, b) => a.start.localeCompare(b.start))[0];
    if (next) {
        const tpl = sessionPlan(state, next);
        const plan = templateClips(state, tpl);
        if (tpl && plan.length >= 2) {
            const who = next.groupName ?? state.clients.find((c) => c.id === next.clientId)?.name.split(' ')[0] ?? '';
            const d = new Date(next.start);
            const today = new Date(now).toDateString() === d.toDateString();
            const at = today ? fmtTime(next.start) : d.toLocaleDateString('en-IN', { weekday: 'short' }) + ' ' + fmtTime(next.start);
            return { title: live ? 'Live now' : `Up next · ${at}`, subtitle: [tpl.name, who].filter(Boolean).join(' · '), clips: plan };
        }
    }
    return { title: 'Exercise spotlight', subtitle: 'A fresh mix from your library every day', clips: spotlightClips(state, Math.floor(now / 864e5)) };
};

/** Sign-in page: a taste of the training, from the exercise library. */
export const loginReel = (state: AppState): ReelSpec => ({
    title: 'Train with Vinner',
    subtitle: 'Strength, conditioning, cross training',
    clips: spotlightClips(state),
});
