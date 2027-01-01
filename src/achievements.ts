// Client achievements: streaks, workouts logged, sessions, calories, personal bests, weight lost, hours
// trained. Each kind has tiers; a client "earns" a tier once and can share it as an Instagram/WhatsApp
// story card (see AchievementShare.tsx). Worked out from the data, nothing extra is stored on the server.
import type { AppState } from './data';
import { streakFor } from './streak';
import { personalBests } from './workouts';

export type AchKind = 'streak' | 'days' | 'workouts' | 'sessions' | 'calories' | 'pbs' | 'weight' | 'goal' | 'hours';
export interface Achievement {
    id: string;
    kind: AchKind;
    /** The tier reached (e.g. 1000 calories). */
    value: number;
    /** Big text on the card, e.g. "1,000". */
    big: string;
    /** Under the big text, e.g. "CALORIES BURNED". */
    unit: string;
    /** "1,000 calories burned" */
    title: string;
    emoji: string;
    /** Rank for "best achievement": bigger is more impressive. */
    rank: number;
}
export interface AchProgress {
    kind: AchKind;
    label: string;
    emoji: string;
    current: number;
    best?: Achievement;
    next?: number;
    nextLabel?: string;
}

const n = (v: number) => Math.round(v).toLocaleString('en-IN');
interface KindDef {
    kind: AchKind;
    label: string;
    emoji: string;
    tiers: number[];
    unit: (t: number) => string;
    big: (t: number) => string;
    title: (t: number) => string;
}
const DEFS: KindDef[] = [
    { kind: 'workouts', label: 'Workouts logged', emoji: '💪', tiers: [1, 5, 10, 25, 50, 100, 250, 500], big: n, unit: (t) => (t === 1 ? 'FIRST WORKOUT' : 'WORKOUTS LOGGED'), title: (t) => (t === 1 ? 'First workout logged' : `${n(t)} workouts logged`) },
    { kind: 'sessions', label: 'Live sessions', emoji: '🎥', tiers: [1, 10, 25, 50, 100, 200, 365], big: n, unit: (t) => (t === 1 ? 'FIRST LIVE SESSION' : 'LIVE SESSIONS'), title: (t) => (t === 1 ? 'First live session done' : `${n(t)} live sessions done`) },
    { kind: 'streak', label: 'Week streak', emoji: '🔥', tiers: [2, 4, 8, 12, 26, 52], big: (t) => String(t), unit: () => 'WEEKS IN A ROW', title: (t) => (t === 52 ? 'A full year of training, every week' : `${t}-week training streak`) },
    { kind: 'days', label: 'Days in a row', emoji: '⚡', tiers: [3, 7, 14, 30], big: (t) => String(t), unit: () => 'DAYS IN A ROW', title: (t) => `${t} days of training in a row` },
    { kind: 'calories', label: 'Calories burned', emoji: '🔥', tiers: [1000, 5000, 10000, 25000, 50000, 100000], big: n, unit: () => 'CALORIES BURNED', title: (t) => `${n(t)} calories burned` },
    { kind: 'hours', label: 'Hours trained', emoji: '⏱️', tiers: [10, 25, 50, 100, 250], big: (t) => String(t), unit: () => 'HOURS TRAINED', title: (t) => `${t} hours of training` },
    { kind: 'pbs', label: 'Personal bests', emoji: '🏆', tiers: [1, 5, 10, 25, 50], big: n, unit: (t) => (t === 1 ? 'FIRST PERSONAL BEST' : 'PERSONAL BESTS'), title: (t) => (t === 1 ? 'First personal best' : `${t} personal bests`) },
    { kind: 'weight', label: 'Kilos lost', emoji: '📉', tiers: [1, 3, 5, 10, 15, 20], big: (t) => String(t), unit: () => 'KG DOWN', title: (t) => `${t} kg down` },
];

/** The numbers behind the achievements for one client. */
export const achStats = (s: AppState, clientId: string) => {
    const c = s.clients.find((x) => x.id === clientId);
    const k = streakFor(s, clientId);
    const done = s.sessions.filter((x) => x.clientId === clientId && x.status === 'completed');
    const ws = (s.weights ?? []).filter((w) => w.clientId === clientId).sort((a, b) => a.date.localeCompare(b.date));
    const start = ws[0]?.kg;
    const latest = ws[ws.length - 1]?.kg ?? c?.weightKg;
    const lost = start && latest && start > latest ? Math.floor((start - latest) * 10) / 10 : 0;
    const goal = c?.goalWeightKg;
    const reachedGoal = !!(goal && start && latest && start > goal && latest <= goal);
    return {
        workouts: s.logs.filter((l) => l.clientId === clientId).length,
        sessions: done.length,
        streak: Math.max(k.weeks, k.bestWeeks),
        days: k.days,
        calories: done.reduce((a, x) => a + (x.calories ?? 0), 0),
        hours: Math.floor(done.reduce((a, x) => a + (x.minutesAttended ?? 0), 0) / 60),
        pbs: personalBests(s.logs, clientId).length,
        weight: lost,
        reachedGoal,
        goal,
    } as Record<AchKind, number> & { reachedGoal: boolean; goal?: number };
};

const make = (d: KindDef, t: number, i: number): Achievement => ({ id: `${d.kind}-${t}`, kind: d.kind, value: t, big: d.big(t), unit: d.unit(t), title: d.title(t), emoji: d.emoji, rank: i * 10 + DEFS.indexOf(d) });

/** Every tier the client has reached, most impressive first. */
export const achievementsFor = (s: AppState, clientId: string): Achievement[] => {
    const st = achStats(s, clientId);
    const out: Achievement[] = [];
    for (const d of DEFS) d.tiers.forEach((t, i) => st[d.kind] >= t && out.push(make(d, t, i)));
    if (st.reachedGoal && st.goal) out.push({ id: `goal-${st.goal}`, kind: 'goal', value: st.goal, big: `${st.goal}`, unit: 'KG · GOAL REACHED', title: 'Goal weight reached', emoji: '🎯', rank: 95 });
    return out.sort((a, b) => b.rank - a.rank);
};

/** Per kind: the best tier so far and how far to the next one. */
export const achProgress = (s: AppState, clientId: string): AchProgress[] => {
    const st = achStats(s, clientId);
    return DEFS.map((d) => {
        const reached = d.tiers.filter((t) => st[d.kind] >= t);
        const bi = reached.length - 1;
        const next = d.tiers[bi + 1];
        return { kind: d.kind, label: d.label, emoji: d.emoji, current: st[d.kind], best: bi >= 0 ? make(d, d.tiers[bi], bi) : undefined, next, nextLabel: next ? d.title(next) : undefined };
    });
};

// ---- Which ones the client has already been shown (this device) ----
const key = (id: string) => `vinner-achv-${id}`;
export const seenAch = (clientId: string): Set<string> | null => {
    try {
        const v = window.localStorage.getItem(key(clientId));
        return v ? new Set(JSON.parse(v) as string[]) : null;
    } catch {
        return new Set();
    }
};
export const markSeen = (clientId: string, ids: string[]) => {
    try {
        const cur = seenAch(clientId) ?? new Set<string>();
        for (const i of ids) cur.add(i);
        window.localStorage.setItem(key(clientId), JSON.stringify([...cur].slice(-300)));
    } catch {
        /* fine */
    }
};
