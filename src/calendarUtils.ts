// Calendar helpers (small, so the side menu badge can use them without loading the Calendar page).
// A "unit" is one block on the calendar: a 1-on-1 session, or a whole group class (sessions sharing a groupId).
import { sessionPlan } from './data';
import { sessionClient, type AppState, type Session } from './data';

export interface CalUnit {
    key: string;
    sessions: Session[];
    start: number;
    end: number;
    status: Session['status'];
    title: string;
    isClass: boolean;
    workout: string;
}

const RANK: Record<Session['status'], number> = { live: 0, scheduled: 1, completed: 2, missed: 3, cancelled: 4 };
const endOf = (s: Session) => Date.parse(s.start) + (Number(s.durationMin) || 45) * 60000;

export interface UnitFilter {
    from: number;
    to: number;
    cancelled?: boolean;
    clientId?: string | null;
    kind?: 'all' | 'one' | 'class';
}

export const calUnits = (state: AppState, f: UnitFilter): CalUnit[] => {
    const map = new Map<string, Session[]>();
    for (const s of state.sessions) {
        const st = Date.parse(s.start);
        if (!Number.isFinite(st) || endOf(s) <= f.from || st >= f.to) continue;
        if (s.status === 'cancelled' && !f.cancelled) continue;
        const key = `${s.groupId ?? s.id}${s.status === 'cancelled' ? ':x' : ''}`;
        const list = map.get(key);
        if (list) list.push(s);
        else map.set(key, [s]);
    }
    const out: CalUnit[] = [];
    for (const [key, list] of map) {
        const first = list[0];
        const isClass = list.length > 1 || !!first.groupId;
        if (f.kind === 'one' && isClass) continue;
        if (f.kind === 'class' && !isClass) continue;
        if (f.clientId && !list.some((s) => s.clientId === f.clientId)) continue;
        const status = list.reduce((a, s) => (RANK[s.status] < RANK[a] ? s.status : a), first.status);
        const tpls = [...new Set(list.map((s) => sessionPlan(state, s)?.name).filter(Boolean))] as string[];
        out.push({
            key,
            sessions: list,
            start: Math.min(...list.map((s) => Date.parse(s.start))),
            end: Math.max(...list.map(endOf)),
            status,
            title: isClass ? first.groupName ?? 'Group class' : sessionClient(state, first)?.name ?? 'Client',
            isClass,
            workout: tpls.length === 0 ? '' : tpls.length > 2 ? 'Mixed workouts' : tpls.join(', '),
        });
    }
    return out.sort((a, b) => a.start - b.start || b.end - a.end);
};

/** Booked or live blocks that overlap (clash), and ones that run into each other with under 10 min to spare (tight). */
export const clashInfo = (units: CalUnit[]) => {
    const act = units.filter((u) => u.status === 'scheduled' || u.status === 'live').sort((a, b) => a.start - b.start);
    const clash = new Map<string, string[]>();
    const tight = new Set<string>();
    const add = (a: string, b: string) => clash.set(a, [...(clash.get(a) ?? []), b]);
    for (let i = 0; i < act.length; i++) {
        for (let j = i + 1; j < act.length && act[j].start < act[i].end; j++) {
            add(act[i].key, act[j].key);
            add(act[j].key, act[i].key);
        }
        const nxt = act.slice(i + 1).find((u) => u.start >= act[i].end);
        if (nxt && nxt.start - act[i].end < 10 * 60000 && new Date(nxt.start).toDateString() === new Date(act[i].end).toDateString()) {
            tight.add(act[i].key);
            tight.add(nxt.key);
        }
    }
    return { clash, tight };
};

/** Upcoming blocks (next 60 days) that overlap another one: for the menu badge. */
export const upcomingClashCount = (state: AppState, now = Date.now()) =>
    clashInfo(calUnits(state, { from: now, to: now + 60 * 864e5 })).clash.size;
