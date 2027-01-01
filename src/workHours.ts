// Navin's working hours and time off. Times are wall-clock in Navin's own time zone (the browser's here,
// VINNER_TIMEZONE on the server). Used by the Calendar (greys out the rest), booking warnings, and clients'
// session requests (which must fall inside the hours when Navin chooses so).
import type { AppState } from './data';

export interface WorkSlot {
    /** 'HH:MM' */
    from: string;
    to: string;
}
export interface TimeOff {
    id: string;
    /** 'YYYY-MM-DD', both days included. */
    from: string;
    to: string;
    /** Only Navin sees this. */
    note?: string;
}
export interface WorkHours {
    /** Monday first: week[0] is Monday, week[6] Sunday. An empty list is a day off. */
    week: WorkSlot[][];
    off: TimeOff[];
    /** Client requests: only inside the hours, or any time (the hours are only shown). */
    asks: 'inside' | 'any';
    updatedAt: string;
}

const ms = (a: string, b: string): WorkSlot[] => [{ from: a, to: b }];
export const PRESETS: Array<{ id: string; label: string; week: WorkSlot[][] }> = [
    {
        id: 'split',
        label: 'Mornings and evenings',
        week: [...Array.from({ length: 6 }, () => [{ from: '06:00', to: '10:00' }, { from: '17:00', to: '21:00' }]), []],
    },
    { id: 'office', label: '9 to 6, weekdays', week: [...Array.from({ length: 5 }, () => ms('09:00', '18:00')), [], []] },
    { id: 'long', label: '6 am to 9 pm, every day', week: Array.from({ length: 7 }, () => ms('06:00', '21:00')) },
];
export const DAY_NAMES = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
export const DAY_SHORT = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

export const toMin = (hhmm: string) => {
    const [h, m] = hhmm.split(':').map(Number);
    return (h || 0) * 60 + (m || 0);
};
export const fromMin = (m: number) => `${String(Math.floor(m / 60) % 24).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
export const dayIndex = (t: number) => (new Date(t).getDay() + 6) % 7;
const dateKey = (t: number) => {
    const d = new Date(t);
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};
const midnight = (t: number) => {
    const d = new Date(t);
    d.setHours(0, 0, 0, 0);
    return d.getTime();
};

/** Sorted, cleaned slots (drops empty or back-to-front ones). */
export const cleanSlots = (l: WorkSlot[]) =>
    l
        .filter((s) => /^\d\d:\d\d$/.test(s.from) && /^\d\d:\d\d$/.test(s.to) && toMin(s.to) > toMin(s.from))
        .sort((a, b) => toMin(a.from) - toMin(b.from));

/** Time off covering this day, if any. */
export const offOn = (h: WorkHours | undefined, t: number) => {
    if (!h) return undefined;
    const k = dateKey(t);
    return h.off.find((o) => o.from <= k && k <= o.to);
};
/** Working slots on the day of t (none on time off). */
export const slotsOn = (h: WorkHours | undefined, t: number): WorkSlot[] => (!h || offOn(h, t) ? [] : cleanSlots(h.week[dayIndex(t)] ?? []));

/** Does a session at startMs for durMin fit inside the working hours? True when no hours are set. */
export const fitsHours = (h: WorkHours | undefined, startMs: number, durMin: number) => {
    if (!h) return true;
    const m = (startMs - midnight(startMs)) / 60000;
    return slotsOn(h, startMs).some((s) => toMin(s.from) <= m && m + durMin <= toMin(s.to));
};

/** Why a time doesn't fit, in a few words (or '' when it does). */
export const whyNot = (h: WorkHours | undefined, startMs: number, durMin: number) => {
    if (!h || fitsHours(h, startMs, durMin)) return '';
    const o = offOn(h, startMs);
    if (o) return 'Day off';
    if (!slotsOn(h, startMs).length) return 'Not a working day';
    return 'Outside working hours';
};

const nice = (hhmm: string) => {
    const m = toMin(hhmm);
    const h = Math.floor(m / 60);
    const mm = m % 60;
    const ap = h >= 12 && h < 24 ? 'pm' : 'am';
    const h12 = ((h + 11) % 12) + 1;
    return `${h12}${mm ? `:${String(mm).padStart(2, '0')}` : ''} ${ap}`;
};
export const slotText = (l: WorkSlot[]) => (l.length ? cleanSlots(l).map((s) => `${nice(s.from)}–${nice(s.to)}`).join(', ') : 'Off');

/** "Mon–Sat 6 am–10 am, 5 pm–9 pm · Sun off" */
export const hoursSummary = (h: WorkHours | undefined) => {
    if (!h) return '';
    const parts: string[] = [];
    let i = 0;
    while (i < 7) {
        const t = slotText(h.week[i] ?? []);
        let j = i;
        while (j + 1 < 7 && slotText(h.week[j + 1] ?? []) === t) j++;
        const days = i === j ? DAY_SHORT[i] : `${DAY_SHORT[i]}–${DAY_SHORT[j]}`;
        parts.push(t === 'Off' ? `${days} off` : `${days} ${t}`);
        i = j + 1;
    }
    return parts.join(' · ');
};

/** Minutes of working time in [from, to). */
export const openMinutes = (h: WorkHours | undefined, from: number, to: number) => {
    if (!h) return 0;
    let total = 0;
    for (let d = midnight(from); d < to; d = midnight(d + 36 * 3600e3)) total += slotsOn(h, d).reduce((a, s) => a + toMin(s.to) - toMin(s.from), 0);
    return total;
};

/** The next free starts inside the hours (every 30 min), skipping booked sessions you can see. */
export const nextFree = (state: AppState, h: WorkHours | undefined, durMin: number, count = 6, from = Date.now() + 2 * 3600e3) => {
    const out: number[] = [];
    if (!h) return out;
    const busy = state.sessions
        .filter((s) => s.status === 'scheduled' || s.status === 'live')
        .map((s) => [Date.parse(s.start), Date.parse(s.start) + s.durationMin * 60000] as const);
    for (let d = midnight(from), n = 0; n < 28 && out.length < count; n++, d = midnight(d + 36 * 3600e3)) {
        for (const s of slotsOn(h, d)) {
            for (let m = toMin(s.from); m + durMin <= toMin(s.to) && out.length < count; m += 30) {
                const t = d + m * 60000;
                if (t < from) continue;
                if (busy.some(([a, b]) => a < t + durMin * 60000 && b > t)) continue;
                out.push(t);
                break; // one suggestion per slot keeps the list varied
            }
        }
    }
    return out;
};

export const defaultHours = (): WorkHours => ({ week: PRESETS[0].week.map((d) => d.map((s) => ({ ...s }))), off: [], asks: 'inside', updatedAt: new Date().toISOString() });
