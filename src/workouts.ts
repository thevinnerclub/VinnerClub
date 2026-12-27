// Workout logging: what a client actually did, set by set, plus progress and personal-best helpers.
// Only type imports from data.ts, so data.ts can import seedLogs without a runtime cycle.
import type { Client, Exercise, Session, Template } from './data';

export type LogUnit = 'reps' | 'sec' | 'm';
export type Feeling = 'easy' | 'good' | 'hard' | 'max';

export interface SetLog {
    kg: number;
    /** Reps, seconds or metres, depending on the exercise's unit. */
    value: number;
    done: boolean;
}

export interface ExerciseLog {
    id: string;
    name: string;
    libraryId?: string;
    unit: LogUnit;
    /** The plan at the time, e.g. "3 x 10 · 16 kg". */
    target: string;
    sets: SetLog[];
}

export interface WorkoutLog {
    id: string;
    clientId: string;
    date: string; // ISO
    title: string;
    sessionId?: string;
    loggedBy: 'client' | 'trainer';
    feeling?: Feeling;
    notes?: string;
    coachNote?: string;
    entries: ExerciseLog[];
}

export const FEELINGS: Array<{ id: Feeling; label: string }> = [
    { id: 'easy', label: 'Easy' },
    { id: 'good', label: 'Good' },
    { id: 'hard', label: 'Hard' },
    { id: 'max', label: 'All out' },
];

const rid = (p: string) => `${p}-${Math.random().toString(36).slice(2, 9)}`;
export const exKey = (name: string) => name.trim().toLowerCase();

export const unitOf = (reps: string): LogUnit => {
    const r = reps.toLowerCase();
    if (/\d\s*(s|sec|min)\b/.test(r)) return 'sec';
    if (/\d\s*(m|km)\b/.test(r)) return 'm';
    return 'reps';
};

export const targetValue = (reps: string): number => {
    const m = reps.match(/(\d+(?:\.\d+)?)/);
    if (!m) return 0;
    const n = Number(m[1]);
    const r = reps.toLowerCase();
    if (/\d\s*min\b/.test(r)) return n * 60;
    if (/\d\s*km\b/.test(r)) return n * 1000;
    return n;
};

export const targetKg = (load: string): number => {
    const l = load.toLowerCase();
    const pair = l.match(/(\d+)\s*x\s*(\d+(?:\.\d+)?)\s*kg/);
    if (pair) return Number(pair[2]);
    const one = l.match(/(\d+(?:\.\d+)?)\s*kg/);
    return one ? Number(one[1]) : 0;
};

export const fmtKg = (kg: number) => `${Number.isInteger(kg) ? kg : Number(kg.toFixed(2))} kg`;
export const fmtVolume = (kg: number) => (kg >= 1000 ? `${(kg / 1000).toFixed(1)} t` : `${Math.round(kg)} kg`);
export const valueText = (v: number, u: LogUnit) =>
    u === 'reps' ? `${v}` : u === 'sec' ? (v >= 120 && v % 60 === 0 ? `${v / 60} min` : `${v} s`) : `${v} m`;

export const doneSets = (e: ExerciseLog) => e.sets.filter((s) => s.done && (s.value > 0 || s.kg > 0));

export interface Best {
    kg: number;
    value: number;
    /** Estimated one-rep max (Epley), weighted rep exercises only. */
    e1rm: number;
    score: number;
}

export const bestOf = (e: ExerciseLog): Best | null => {
    let best: Best | null = null;
    for (const s of doneSets(e)) {
        const e1rm = e.unit === 'reps' && s.kg > 0 ? s.kg * (1 + Math.min(s.value, 12) / 30) : 0;
        const score = e1rm || (s.kg > 0 ? s.kg * 1000 + s.value : s.value);
        if (!best || score > best.score) best = { kg: s.kg, value: s.value, e1rm, score };
    }
    return best;
};

export const entrySummary = (e: ExerciseLog) => {
    const d = doneSets(e);
    if (!d.length) return 'Not done';
    const same = d.every((s) => s.kg === d[0].kg && s.value === d[0].value);
    if (same) return `${d.length} × ${valueText(d[0].value, e.unit)}${d[0].kg ? ` @ ${fmtKg(d[0].kg)}` : ''}`;
    const b = bestOf(e);
    return b ? `${d.length} sets · best ${b.kg ? `${fmtKg(b.kg)} × ` : ''}${valueText(b.value, e.unit)}` : `${d.length} sets`;
};

export const logStats = (l: WorkoutLog) => {
    let sets = 0;
    let volume = 0;
    for (const e of l.entries)
        for (const s of doneSets(e)) {
            sets++;
            if (e.unit === 'reps') volume += s.kg * s.value;
        }
    return { sets, volume };
};

/** Names of the exercises in this log that beat every earlier log of the same client. */
export const prsIn = (logs: WorkoutLog[], log: WorkoutLog): string[] => {
    const earlier = logs.filter((l) => l.clientId === log.clientId && l.id !== log.id && l.date < log.date);
    const out: string[] = [];
    for (const e of log.entries) {
        const b = bestOf(e);
        if (!b) continue;
        const k = exKey(e.name);
        let prev = -1;
        for (const l of earlier)
            for (const x of l.entries) {
                if (exKey(x.name) !== k) continue;
                const pb = bestOf(x);
                if (pb && pb.score > prev) prev = pb.score;
            }
        if (prev >= 0 && b.score > prev + 1e-9) out.push(e.name);
    }
    return out;
};

export const lastEntry = (logs: WorkoutLog[], clientId: string, name: string) => {
    const k = exKey(name);
    const mine = logs.filter((l) => l.clientId === clientId).sort((a, b) => b.date.localeCompare(a.date));
    for (const l of mine) {
        const e = l.entries.find((x) => exKey(x.name) === k && doneSets(x).length);
        if (e) return { log: l, entry: e };
    }
    return null;
};

/** A new log entry for an exercise, prefilled from the last time it was logged, else from the plan. */
export const entryFrom = (
    ex: Pick<Exercise, 'name' | 'libraryId' | 'sets' | 'reps' | 'load'>,
    last?: ExerciseLog | null,
    sug?: Suggestion | null,
): ExerciseLog => {
    const unit = last?.unit ?? unitOf(ex.reps);
    const n = Math.max(1, Math.min(10, ex.sets || 1));
    const prev = last ? doneSets(last) : [];
    const sets = Array.from({ length: n }, (_, i): SetLog => {
        if (sug) return { kg: sug.kg, value: sug.value, done: false };
        const p = prev[Math.min(i, prev.length - 1)];
        return p ? { kg: p.kg, value: p.value, done: false } : { kg: targetKg(ex.load), value: targetValue(ex.reps), done: false };
    });
    return { id: rid('el'), name: ex.name, libraryId: ex.libraryId, unit, target: `${ex.sets} x ${ex.reps}${ex.load ? ` · ${ex.load}` : ''}`, sets };
};

export const exercisesLogged = (logs: WorkoutLog[], clientId: string) => {
    const m = new Map<string, { name: string; unit: LogUnit; count: number; last: string }>();
    for (const l of logs) {
        if (l.clientId !== clientId) continue;
        for (const e of l.entries) {
            if (!doneSets(e).length) continue;
            const k = exKey(e.name);
            const cur = m.get(k);
            if (cur) {
                cur.count++;
                if (l.date > cur.last) cur.last = l.date;
            } else m.set(k, { name: e.name, unit: e.unit, count: 1, last: l.date });
        }
    }
    return [...m.values()].sort((a, b) => b.count - a.count || b.last.localeCompare(a.last));
};

export const historyFor = (logs: WorkoutLog[], clientId: string, name: string) => {
    const k = exKey(name);
    const out: Array<{ date: string; kg: number; value: number; e1rm: number }> = [];
    for (const l of logs) {
        if (l.clientId !== clientId) continue;
        for (const e of l.entries) {
            if (exKey(e.name) !== k) continue;
            const b = bestOf(e);
            if (b) out.push({ date: l.date, kg: b.kg, value: b.value, e1rm: b.e1rm });
        }
    }
    return out.sort((a, b) => a.date.localeCompare(b.date));
};

export const personalBests = (logs: WorkoutLog[], clientId: string) => {
    const m = new Map<string, { name: string; libraryId?: string; best: Best; unit: LogUnit; date: string }>();
    for (const l of logs) {
        if (l.clientId !== clientId) continue;
        for (const e of l.entries) {
            const b = bestOf(e);
            if (!b) continue;
            const k = exKey(e.name);
            const cur = m.get(k);
            if (!cur || b.score > cur.best.score) m.set(k, { name: e.name, libraryId: e.libraryId, best: b, unit: e.unit, date: l.date });
        }
    }
    return [...m.values()]
        .sort((a, b) => b.date.localeCompare(a.date))
        .map((p) => ({
            name: p.name,
            libraryId: p.libraryId,
            date: p.date,
            text: p.best.kg ? `${fmtKg(p.best.kg)} × ${valueText(p.best.value, p.unit)}` : valueText(p.best.value, p.unit),
        }));
};

// ---- Demo data: logs for most past sessions, with weights creeping up week by week ----
const BASE: Record<string, number> = {
    'back squat': 70,
    'front squat': 55,
    'romanian deadlift': 60,
    'conventional deadlift': 100,
    'deficit deadlift': 80,
    'barbell row': 50,
    'bench press': 50,
    'overhead press': 35,
    'hip thrust': 70,
    'good morning': 30,
};
const LEVEL: Record<Client['level'], number> = { Beginner: 0.7, Intermediate: 0.9, Advanced: 1.15 };
const roundKg = (kg: number) => (kg >= 20 ? Math.round(kg / 2.5) * 2.5 : Math.round(kg));
const COACH_NOTES = [
    'Great depth today. Keep that tempo.',
    'Bar speed looked fast. Add 2.5 kg next time.',
    'Nice steady pacing on the intervals.',
    'Rest the full 2 minutes between the heavy sets.',
];

export const seedLogs = (clients: Client[], templates: Template[], sessions: Session[], now = Date.now()): WorkoutLog[] => {
    let seed = 4217;
    const rnd = () => {
        seed = (seed * 9301 + 49297) % 233280;
        return seed / 233280;
    };
    const feelings: Feeling[] = ['easy', 'good', 'good', 'hard', 'hard', 'max'];
    const logs: WorkoutLog[] = [];
    const done = sessions.filter((s) => s.status === 'completed' && new Date(s.start).getTime() < now).sort((a, b) => a.start.localeCompare(b.start));
    for (const s of done) {
        if (rnd() > 0.72) continue;
        const c = clients.find((x) => x.id === s.clientId);
        const t = templates.find((x) => x.id === s.templateId);
        if (!c || !t) continue;
        const weeksAgo = Math.max(0, (now - new Date(s.start).getTime()) / (7 * 864e5));
        const grow = 1 + 0.018 * Math.max(0, 8 - weeksAgo);
        const scale = LEVEL[c.level] * Math.min(1.25, Math.max(0.75, c.weightKg / 75));
        const entries = t.exercises.map((ex): ExerciseLog => {
            const unit = unitOf(ex.reps);
            const base = BASE[exKey(ex.name)];
            const kg0 = base ? base * scale : targetKg(ex.load) * (c.level === 'Beginner' ? 0.85 : 1);
            const kg = kg0 ? roundKg(kg0 * grow) : 0;
            const tv = targetValue(ex.reps);
            const n = Math.max(1, Math.min(8, ex.sets));
            const sets = Array.from({ length: n }, (_, i): SetLog => {
                const tired = unit === 'reps' && i === n - 1 && rnd() < 0.4 ? 1 : 0;
                const v = unit === 'reps' ? Math.max(1, tv - tired) : unit === 'sec' ? Math.round(tv * (0.9 + rnd() * 0.2)) : tv;
                return { kg, value: v, done: true };
            });
            return { id: rid('el'), name: ex.name, libraryId: ex.libraryId, unit, target: `${ex.sets} x ${ex.reps}${ex.load ? ` · ${ex.load}` : ''}`, sets };
        });
        const end = new Date(new Date(s.start).getTime() + ((s.minutesAttended ?? s.durationMin) + 15) * 6e4);
        logs.push({
            id: rid('wl'),
            clientId: c.id,
            date: end.toISOString(),
            title: t.name,
            sessionId: s.id,
            loggedBy: rnd() < 0.8 ? 'client' : 'trainer',
            feeling: feelings[Math.floor(rnd() * feelings.length)],
            coachNote: rnd() < 0.15 ? COACH_NOTES[Math.floor(rnd() * COACH_NOTES.length)] : undefined,
            entries,
        });
    }
    return logs;
};

/** Seconds of rest from a plan value like "1:30", "45 s", "2 min" or "2:00 after set". */
export const parseRest = (rest: string): number => {
    const mm = rest.match(/(\d+):(\d{2})/);
    if (mm) return Number(mm[1]) * 60 + Number(mm[2]);
    const mi = rest.match(/(\d+)\s*min/i);
    if (mi) return Number(mi[1]) * 60;
    const se = rest.match(/(\d+)\s*s\b/i);
    return se ? Number(se[1]) : 0;
};

/** The workout log for the sets ticked during a live session, or null if there are none or it is already logged. */
export const liveSessionLog = (
    s: { id: string; clientId: string; liveLog?: ExerciseLog[] },
    title: string,
    alreadyLogged: boolean,
    when = Date.now(),
): WorkoutLog | null => {
    if (alreadyLogged) return null;
    const entries = (s.liveLog ?? [])
        .map((e) => ({ ...e, sets: e.sets.filter((x) => x.done && (x.value > 0 || x.kg > 0)) }))
        .filter((e) => e.sets.length);
    if (!entries.length) return null;
    return { id: rid('wl'), clientId: s.clientId, date: new Date(when).toISOString(), title, sessionId: s.id, loggedBy: 'trainer', entries };
};

// ---- Progression suggestions ----
export type SuggestKind = 'up' | 'more' | 'repeat' | 'hold' | 'down';

export interface Suggestion {
    kind: SuggestKind;
    kg: number;
    value: number;
    unit: LogUnit;
    /** e.g. "62.5 kg × 10" */
    headline: string;
    /** e.g. "+2.5 kg", empty when repeating */
    delta: string;
    reason: string;
}

export const setText = (s: { kg: number; value: number }, unit: LogUnit) => `${s.kg ? `${fmtKg(s.kg)} × ` : ''}${valueText(s.value, unit)}`;

/** Back from a stored plan text like "4 x 10 · 2 x 12 kg" to sets, reps and load. */
export const planFromTarget = (target: string): { sets: number; reps: string; load: string } => {
    const m = target.match(/^\s*(\d+)\s*x\s*([^·]+?)\s*(?:·\s*(.*))?$/);
    return m ? { sets: Number(m[1]), reps: m[2].trim(), load: (m[3] ?? '').trim() } : { sets: 3, reps: target, load: '' };
};

const LOWER = /squat|deadlift|hip thrust|lunge|leg press|good morning|step-up|sled|wall sit/i;
export interface ProgressionRules {
    /** Big lower-body lifts (squat, deadlift, hip thrust, lunge...) from 60 kg. */
    lowerStep: number;
    /** Other lifts from 20 kg. */
    mainStep: number;
    /** Weights from 8 to 20 kg. */
    lightStep: number;
    /** Weights under 8 kg. */
    tinyStep: number;
    /** Bodyweight reps added (doubled from 15 reps). */
    repStep: number;
    /** Seconds added to holds (doubled from 60 s). */
    secStep: number;
    /** Percent to drop after two missed sessions in a row; 0 = never drop. */
    dropPct: number;
    /** Repeat once more when the last workout was marked All out. */
    holdAllOut: boolean;
}

export type PresetId = 'gentle' | 'standard' | 'bigger';

export const PRESETS: Array<{ id: PresetId; label: string; hint: string; rules: ProgressionRules }> = [
    {
        id: 'gentle',
        label: 'Gentle',
        hint: 'Small jumps for beginners, older clients or anyone coming back from an injury.',
        rules: { lowerStep: 2.5, mainStep: 1.25, lightStep: 1, tinyStep: 0.5, repStep: 1, secStep: 5, dropPct: 10, holdAllOut: true },
    },
    {
        id: 'standard',
        label: 'Standard',
        hint: 'Classic linear progression for most clients.',
        rules: { lowerStep: 5, mainStep: 2.5, lightStep: 2, tinyStep: 1, repStep: 1, secStep: 5, dropPct: 10, holdAllOut: true },
    },
    {
        id: 'bigger',
        label: 'Bigger jumps',
        hint: 'Faster increases for strong, well-recovering clients early in a block.',
        rules: { lowerStep: 10, mainStep: 5, lightStep: 2.5, tinyStep: 2, repStep: 2, secStep: 10, dropPct: 10, holdAllOut: false },
    },
];

export const DEFAULT_RULES: ProgressionRules = PRESETS[1].rules;

export const presetOf = (r: ProgressionRules): PresetId | 'custom' =>
    PRESETS.find((p) => (Object.keys(p.rules) as Array<keyof ProgressionRules>).every((k) => p.rules[k] === r[k]))?.id ?? 'custom';

export const rulesLabel = (r?: ProgressionRules) => (r ? PRESETS.find((p) => p.id === presetOf(r))?.label ?? 'Custom' : 'Coach default');

export interface RulesSource {
    progression?: ProgressionRules;
    clients: Array<{ id: string; progression?: ProgressionRules }>;
}

/** The client's own steps, else the coach default. */
export const rulesFor = (src: RulesSource, clientId: string): ProgressionRules =>
    src.clients.find((c) => c.id === clientId)?.progression ?? src.progression ?? DEFAULT_RULES;

export const stepFor = (name: string, kg: number, r: ProgressionRules = DEFAULT_RULES) =>
    kg >= 60 && LOWER.test(name) ? r.lowerStep : kg >= 20 ? r.mainStep : kg >= 8 ? r.lightStep : r.tinyStep;
const roundDown = (kg: number) => (kg >= 20 ? Math.floor(kg / 2.5) * 2.5 : Math.floor(kg));

const recentEntries = (logs: WorkoutLog[], clientId: string, name: string, n: number) => {
    const k = exKey(name);
    const out: Array<{ log: WorkoutLog; entry: ExerciseLog }> = [];
    const mine = logs.filter((l) => l.clientId === clientId).sort((a, b) => b.date.localeCompare(a.date));
    for (const l of mine) {
        const e = l.entries.find((x) => exKey(x.name) === k && doneSets(x).length);
        if (!e) continue;
        out.push({ log: l, entry: e });
        if (out.length >= n) break;
    }
    return out;
};

const judge = (e: ExerciseLog, planSets: number, target: number) => {
    const d = doneSets(e);
    const topKg = Math.max(0, ...d.map((s) => s.kg));
    const work = d.filter((s) => s.kg >= topKg - 1e-9);
    const best = Math.max(0, ...work.map((s) => s.value));
    const goal = target || best;
    const counted = work.slice(0, planSets);
    const need = planSets * goal;
    const got = counted.reduce((a, s) => a + Math.min(s.value, goal), 0);
    const hit = work.length >= planSets && counted.every((s) => s.value >= goal);
    return { topKg, best, goal, need, got, hit, ratio: need ? got / need : 1 };
};

/**
 * What to do next time, from the last one or two logs of this exercise:
 * every set done -> go up; done but it felt all out -> repeat; missed reps -> repeat;
 * missed reps two sessions in a row -> drop back 10%. Distance work gets no suggestion.
 */
export const suggestNext = (
    src: RulesSource & { logs: WorkoutLog[] },
    clientId: string,
    ex: { name: string; sets: number; reps: string },
): Suggestion | null => {
    const logs = src.logs;
    const r = rulesFor(src, clientId);
    const hist = recentEntries(logs, clientId, ex.name, 2);
    if (!hist.length) return null;
    const { log, entry } = hist[0];
    const unit = entry.unit;
    if (unit === 'm') return null;
    const planSets = Math.max(1, ex.sets || doneSets(entry).length);
    const target = targetValue(ex.reps);
    const j = judge(entry, planSets, target);
    const prev = hist[1] ? judge(hist[1].entry, planSets, target) : null;
    const allOut = r.holdAllOut && log.feeling === 'max';
    const setsWord = `${planSets} ${planSets === 1 ? 'set' : 'sets'}`;
    const make = (kind: SuggestKind, kg: number, value: number, delta: string, reason: string): Suggestion => ({
        kind,
        kg,
        value,
        unit,
        headline: setText({ kg, value }, unit),
        delta,
        reason,
    });

    if (unit === 'reps' && j.topKg > 0) {
        if (j.hit && allOut) return make('hold', j.topKg, j.goal, '', `All ${setsWord} done, but it felt all out. Repeat once more before adding weight.`);
        if (j.hit) {
            const st = stepFor(ex.name, j.topKg, r);
            return make('up', j.topKg + st, j.goal, `+${fmtKg(st)}`, `All ${setsWord} of ${j.goal} done at ${fmtKg(j.topKg)} last time.`);
        }
        if (r.dropPct > 0 && j.ratio < 0.85 && prev && prev.ratio < 0.85) {
            const kg = Math.max(1, roundDown(j.topKg * (1 - r.dropPct / 100)));
            return make('down', kg, j.goal, `−${fmtKg(j.topKg - kg)}`, `Missed reps two sessions in a row (${j.got} of ${j.need} last time). Drop back and build up again.`);
        }
        return make('repeat', j.topKg, j.goal, '', `${j.got} of ${j.need} reps last time. Stay at ${fmtKg(j.topKg)} and finish every set.`);
    }
    if (unit === 'reps') {
        if (j.hit && !allOut) {
            const add = j.best >= 15 ? r.repStep * 2 : r.repStep;
            return make('more', 0, j.best + add, `+${add} ${add === 1 ? 'rep' : 'reps'}`, `All ${setsWord} done last time. Add ${add === 1 ? 'a rep' : `${add} reps`} to every set.`);
        }
        return make('repeat', 0, j.goal, '', j.hit ? 'It felt all out last time. Repeat it to own it.' : `${j.got} of ${j.need} reps last time. Repeat and finish every set.`);
    }
    if (j.hit && !allOut) {
        const add = j.best >= 60 ? r.secStep * 2 : r.secStep;
        return make('more', j.topKg, j.best + add, `+${add} s`, `Held every set last time. Add ${add} seconds.`);
    }
    return make(
        'repeat',
        j.topKg,
        j.goal,
        '',
        j.hit ? 'It felt all out last time. Repeat it to own it.' : `Short of ${valueText(j.goal, 'sec')} on some sets last time. Repeat and hold the full time.`,
    );
};

/** Put a new weight into a plan load text, keeping "2 x 12 kg" style pairs. */
export const loadWithKg = (load: string, kg: number) => {
    const pair = /(\d+)\s*x\s*\d+(?:\.\d+)?\s*kg/i;
    const m = load.match(pair);
    if (m) return load.replace(pair, `${m[1]} x ${fmtKg(kg)}`);
    const one = /\d+(?:\.\d+)?\s*kg/i;
    return one.test(load) ? load.replace(one, fmtKg(kg)) : fmtKg(kg);
};

export const repsWith = (reps: string, value: number, unit: LogUnit) =>
    unit === 'sec' && /min/i.test(reps) ? `${value} s` : /\d/.test(reps) ? reps.replace(/\d+(?:\.\d+)?/, String(value)) : String(value);

/** Whether the plan already has the suggested weight and reps. */
export const planHas = (plan: { reps: string; load: string }, s: Suggestion) =>
    (s.kg ? targetKg(plan.load) === s.kg : true) && (s.kind === 'more' ? targetValue(plan.reps) === s.value : true);

export const applyToPlan = <T extends { reps: string; load: string }>(plan: T, s: Suggestion): T => ({
    ...plan,
    load: s.kg ? loadWithKg(plan.load, s.kg) : plan.load,
    reps: s.kind === 'more' ? repsWith(plan.reps, s.value, s.unit) : plan.reps,
});

/** Plain-language examples of what a set of rules does. */
export const previewRules = (r: ProgressionRules): string[] => [
    `Back squat 60 kg, every set done → ${fmtKg(60 + stepFor('Back squat', 60, r))}`,
    `Bench press 40 kg → ${fmtKg(40 + stepFor('Bench press', 40, r))}`,
    `Dumbbell curl 10 kg → ${fmtKg(10 + stepFor('Bicep curl', 10, r))}`,
    `Front raise 5 kg → ${fmtKg(5 + stepFor('Front raise', 5, r))}`,
    `Push-ups 12 reps → ${12 + r.repStep} reps, 15 reps → ${15 + r.repStep * 2} reps`,
    `Plank 45 s → ${45 + r.secStep} s, 60 s → ${60 + r.secStep * 2} s`,
    r.dropPct > 0
        ? `Missed reps twice in a row at 60 kg → drop to ${fmtKg(Math.max(1, roundDown(60 * (1 - r.dropPct / 100))))}`
        : 'Missed reps twice in a row → repeat the same weight, never drop',
];
