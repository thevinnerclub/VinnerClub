// Training streaks. A training day is a day with an attended session or a logged workout.
// Weekly streak: weeks in a row (Monday to Sunday) hitting the weekly goal from the client's plan
// ("Core 3x/week" = 3 days, otherwise 3). The current week only counts once its goal is met, and it
// never breaks the streak while it is still running.
import type { AppState, Client } from './data';

const pad = (n: number) => String(n).padStart(2, '0');
export const dayKey = (t: number) => {
    const d = new Date(t);
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
};
const startOfDay = (t: number) => {
    const d = new Date(t);
    d.setHours(0, 0, 0, 0);
    return d.getTime();
};
const addDays = (t: number, n: number) => {
    const d = new Date(t);
    d.setDate(d.getDate() + n);
    return d.getTime();
};
const mondayOf = (t: number) => {
    const s = startOfDay(t);
    return addDays(s, -((new Date(s).getDay() + 6) % 7));
};

export const weeklyGoal = (c?: Pick<Client, 'plan'>) => {
    const m = c?.plan.match(/(\d+)\s*x\s*\/?\s*w/i);
    return m ? Math.min(7, Math.max(1, Number(m[1]))) : 3;
};

type Src = Pick<AppState, 'sessions' | 'logs' | 'clients'>;

export const trainingDays = (s: Src, clientId: string, now = Date.now()) => {
    const set = new Set<string>();
    for (const x of s.sessions)
        if (x.clientId === clientId && x.status === 'completed') {
            const t = new Date(x.start).getTime();
            if (t <= now) set.add(dayKey(t));
        }
    for (const l of s.logs)
        if (l.clientId === clientId) {
            const t = new Date(l.date).getTime();
            if (t <= now) set.add(dayKey(t));
        }
    return set;
};

export interface StreakDay {
    key: string;
    label: string;
    trained: boolean;
    planned: boolean;
    today: boolean;
    future: boolean;
}

export interface Streak {
    goal: number;
    /** Weeks in a row hitting the goal (this week included once its goal is met). */
    weeks: number;
    bestWeeks: number;
    /** Training days in a row, ending today or yesterday. */
    days: number;
    thisWeek: number;
    trainedToday: boolean;
    /** Whether this week's goal can still be met. */
    reachable: boolean;
    week: StreakDay[];
}

const LETTERS = ['M', 'T', 'W', 'T', 'F', 'S', 'S'];

export const streakFor = (s: Src, clientId: string, now = Date.now()): Streak => {
    const goal = weeklyGoal(s.clients.find((x) => x.id === clientId));
    const days = trainingDays(s, clientId, now);
    const today = startOfDay(now);
    const mon = mondayOf(now);
    const countWeek = (m: number) => {
        let n = 0;
        for (let i = 0; i < 7; i++) if (days.has(dayKey(addDays(m, i)))) n++;
        return n;
    };
    const thisWeek = countWeek(mon);

    let weeks = 0;
    let m = thisWeek >= goal ? mon : addDays(mon, -7);
    for (let i = 0; i < 260 && countWeek(m) >= goal; i++) {
        weeks++;
        m = addDays(m, -7);
    }

    let earliest = Infinity;
    for (const k of days) {
        const [y, mo, d] = k.split('-').map(Number);
        earliest = Math.min(earliest, new Date(y, mo - 1, d).getTime());
    }
    let best = weeks;
    if (earliest < Infinity) {
        let run = 0;
        for (let w = mondayOf(earliest); w <= mon; w = addDays(w, 7)) {
            if (countWeek(w) >= goal) {
                run++;
                best = Math.max(best, run);
            } else if (w !== mon) run = 0;
        }
    }

    const trainedToday = days.has(dayKey(today));
    let inRow = 0;
    for (let d = trainedToday ? today : addDays(today, -1), i = 0; i < 400 && days.has(dayKey(d)); i++, d = addDays(d, -1)) inRow++;

    const dow = (new Date(today).getDay() + 6) % 7;
    const daysLeft = 6 - dow + (trainedToday ? 0 : 1);
    const planned = new Set<string>();
    for (const x of s.sessions)
        if (x.clientId === clientId && (x.status === 'scheduled' || x.status === 'live')) planned.add(dayKey(new Date(x.start).getTime()));
    const week = LETTERS.map((label, i): StreakDay => {
        const t = addDays(mon, i);
        const key = dayKey(t);
        return { key, label, trained: days.has(key), planned: planned.has(key), today: t === today, future: t > today };
    });
    return { goal, weeks, bestWeeks: best, days: inRow, thisWeek, trainedToday, reachable: thisWeek >= goal || daysLeft >= goal - thisWeek, week };
};

export const MILESTONES = [
    { weeks: 2, label: '2 weeks' },
    { weeks: 4, label: '1 month' },
    { weeks: 8, label: '2 months' },
    { weeks: 12, label: '3 months' },
    { weeks: 26, label: '6 months' },
    { weeks: 52, label: '1 year' },
];
export const nextMilestone = (w: number) => MILESTONES.find((m) => m.weeks > w);
