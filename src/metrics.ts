import type { AppState, Session } from './data';

export interface Stats {
    booked: number;
    attended: number;
    missed: number;
    rate: number; // 0..100
    minutes: number;
    calories: number;
}

const past = (s: Session, now: number) => new Date(s.start).getTime() <= now;

export const statsFor = (sessions: Session[], fromMs: number, now = Date.now()): Stats => {
    const inWin = sessions.filter((s) => new Date(s.start).getTime() >= fromMs && past(s, now));
    const attended = inWin.filter((s) => s.status === 'completed');
    const missed = inWin.filter((s) => s.status === 'missed').length;
    const booked = attended.length + missed;
    return {
        booked,
        attended: attended.length,
        missed,
        rate: booked ? Math.round((attended.length / booked) * 100) : 0,
        minutes: attended.reduce((a, s) => a + (s.minutesAttended ?? 0), 0),
        calories: attended.reduce((a, s) => a + (s.calories ?? 0), 0),
    };
};

export const weekly = (sessions: Session[], weeks: number, now = Date.now()) => {
    const d = new Date(now);
    d.setHours(0, 0, 0, 0);
    const dow = (d.getDay() + 6) % 7; // Monday start
    const thisMonday = d.getTime() - dow * 864e5;
    const out: Array<{ week: string; attended: number; missed: number; minutes: number; calories: number }> = [];
    for (let w = weeks - 1; w >= 0; w--) {
        const from = thisMonday - w * 7 * 864e5;
        const to = from + 7 * 864e5;
        const win = sessions.filter((s) => {
            const t = new Date(s.start).getTime();
            return t >= from && t < to && t <= now;
        });
        const att = win.filter((s) => s.status === 'completed');
        out.push({
            week: new Date(from).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' }),
            attended: att.length,
            missed: win.filter((s) => s.status === 'missed').length,
            minutes: att.reduce((a, s) => a + (s.minutesAttended ?? 0), 0),
            calories: att.reduce((a, s) => a + (s.calories ?? 0), 0),
        });
    }
    return out;
};

export const daysAgo = (n: number, now = Date.now()) => now - n * 864e5;

export const nextSessionFor = (state: AppState, clientId: string, now = Date.now()) =>
    state.sessions
        .filter((s) => s.clientId === clientId && (s.status === 'scheduled' || s.status === 'live') && new Date(s.start).getTime() + s.durationMin * 6e4 > now)
        .sort((a, b) => a.start.localeCompare(b.start))[0];

export const rateTone = (r: number) => (r >= 85 ? 'good' : r >= 70 ? 'warn' : 'bad') as 'good' | 'warn' | 'bad';
