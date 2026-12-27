// Navin's Calendar page: every session organised by week, month or as a list, with clashes shown.
// Blocks are 1-on-1 sessions or whole classes. Overlapping booked sessions are marked and listed at the top,
// sessions back to back with under 10 min between them are marked "tight". Click a block for details,
// Move or Cancel; click an empty slot in the week view to book at that time.
import { useEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import { sessionClient, type Session } from '../data';
import { calUnits, clashInfo, type CalUnit } from '../calendarUtils';
import { useNow, useStore } from '../store';
import { Avatar, Badge, Icon } from '../ui';
import { CancelModal, movedTo, RescheduleModal } from './SessionActions';
import { ScheduleModal } from './ScheduleModal';
import { AskRequests, askCss } from './SessionAsks';
import { WorkHoursModal, workHoursCss } from './WorkHours';
import { fitsHours, hoursSummary, offOn, openMinutes, slotsOn, toMin, whyNot, type WorkHours } from '../workHours';

type Mode = 'week' | 'month' | 'list';
const DAY = 864e5;
const HOUR_PX = 52;
const startOfDay = (t: number) => {
    const d = new Date(t);
    d.setHours(0, 0, 0, 0);
    return d.getTime();
};
const startOfWeek = (t: number) => {
    const d = new Date(startOfDay(t));
    d.setDate(d.getDate() - ((d.getDay() + 6) % 7)); // Monday
    return d.getTime();
};
const addDays = (t: number, n: number) => {
    const d = new Date(t);
    d.setDate(d.getDate() + n);
    return d.getTime();
};
const tm = (t: number) => new Date(t).toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit' }).replace(' ', '\u202f');
const dayName = (t: number, o: Intl.DateTimeFormatOptions) => new Date(t).toLocaleDateString('en-IN', o);
const mins = (u: CalUnit) => Math.round((u.end - u.start) / 60000);
const usePhone = () => {
    const q = '(max-width: 760px)';
    const [m, setM] = useState(() => typeof window !== 'undefined' && window.matchMedia?.(q).matches);
    useEffect(() => {
        const mq = window.matchMedia?.(q);
        if (!mq) return;
        const f = () => setM(mq.matches);
        mq.addEventListener('change', f);
        return () => mq.removeEventListener('change', f);
    }, []);
    return !!m;
};
const inLabel = (ms: number) => {
    const m = Math.max(0, Math.round(ms / 60000));
    if (m < 1) return 'now';
    if (m < 60) return `in ${m} min`;
    const h = Math.floor(m / 60);
    if (h < 24) return `in ${h} h${m % 60 ? ` ${m % 60} min` : ''}`;
    const d = Math.round(h / 24);
    return d === 1 ? 'tomorrow' : `in ${d} days`;
};
const HUES = [212, 152, 24, 280, 338, 188, 44, 100, 258, 0];
const hueOf = (id: string) => {
    let h = 0;
    for (const c of id) h = (h * 31 + c.charCodeAt(0)) >>> 0;
    return HUES[h % HUES.length];
};
const clientColour = (id: string) => `hsl(${hueOf(id)} 62% 46%)`;
type Tone = (u: CalUnit) => CSSProperties | undefined;
const shortTitle = (u: CalUnit) => (u.isClass ? u.title : u.title.split(' ')[0]);

const Kpi = ({ icon, v, l, sub, tone }: { icon: string; v: string | number; l: string; sub?: string; tone?: 'bad' | 'good' | 'warn' }) => (
    <div className={`calkpi${tone ? ` t-${tone}` : ''}`}>
        <span className="calkpii">
            <Icon name={icon} size={17} />
        </span>
        <div style={{ minWidth: 0 }}>
            <b>{v}</b>
            <span>{l}</span>
            {sub && <small>{sub}</small>}
        </div>
    </div>
);

interface Pending {
    u: CalUnit;
    start: number;
    dur: number;
    kind: 'move' | 'resize';
}
type DropFn = (u: CalUnit, start: number, dur: number, kind: 'move' | 'resize') => void;
interface Drag {
    u: CalUnit;
    kind: 'move' | 'resize';
    x0: number;
    y0: number;
    grab: number;
    day: number;
    startMin: number;
    dur: number;
    active: boolean;
}
const snap15 = (m: number) => Math.round(m / 15) * 15;

const STATUS: Record<Session['status'], string> = { scheduled: 'Booked', live: 'Live now', completed: 'Done', missed: 'Missed', cancelled: 'Cancelled' };

/** Lay out one day's blocks side by side where they overlap. */
const lanes = (list: CalUnit[]) => {
    const out = new Map<string, { lane: number; of: number }>();
    let cluster: CalUnit[] = [];
    let clusterEnd = 0;
    const flush = () => {
        const ends: number[] = [];
        const lane = new Map<string, number>();
        for (const u of cluster) {
            let i = ends.findIndex((e) => e <= u.start);
            if (i < 0) {
                i = ends.length;
                ends.push(u.end);
            } else ends[i] = u.end;
            lane.set(u.key, i);
        }
        for (const u of cluster) out.set(u.key, { lane: lane.get(u.key) ?? 0, of: ends.length });
        cluster = [];
    };
    for (const u of [...list].sort((a, b) => a.start - b.start || b.end - a.end)) {
        if (cluster.length && u.start >= clusterEnd) flush();
        cluster.push(u);
        clusterEnd = Math.max(clusterEnd, u.end);
    }
    if (cluster.length) flush();
    return out;
};

export const CalendarPage = () => {
    const { state, setView, update, notify } = useStore();
    const now = useNow(60000);
    const phone = usePhone();
    const [pending, setPending] = useState<Pending | null>(null);
    const [hoursOpen, setHoursOpen] = useState(false);
    const wh = state.hours;
    const [pendReason, setPendReason] = useState('');
    const [mode, setMode] = useState<Mode>(() => {
        try {
            const v = window.localStorage.getItem('hybrix-cal-mode') as Mode | null;
            if (v === 'week' || v === 'month' || v === 'list') return v;
        } catch {
            /* fine */
        }
        return window.matchMedia?.('(max-width: 760px)').matches ? 'list' : 'week';
    });
    const [anchor, setAnchor] = useState(() => startOfDay(Date.now()));
    const [who, setWho] = useState<string>('');
    const [kind, setKind] = useState<'all' | 'one' | 'class'>('all');
    const [showCancelled, setShowCancelled] = useState(false);
    const [selKey, setSelKey] = useState<string | null>(null);
    const [selDay, setSelDay] = useState<number>(() => startOfDay(Date.now()));
    const [moving, setMoving] = useState<CalUnit | null>(null);
    const [cancelling, setCancelling] = useState<CalUnit | null>(null);
    const [booking, setBooking] = useState<string | null | undefined>(undefined);
    const [colorBy, setColorByRaw] = useState<'status' | 'client'>(() => {
        try {
            return window.localStorage.getItem('hybrix-cal-color') === 'client' ? 'client' : 'status';
        } catch {
            return 'status';
        }
    });
    const setColorBy = (v: 'status' | 'client') => {
        setColorByRaw(v);
        try {
            window.localStorage.setItem('hybrix-cal-color', v);
        } catch {
            /* fine */
        }
    };
    const tone: Tone = (u) => (colorBy === 'client' ? ({ '--c': clientColour(u.isClass ? u.sessions[0]?.groupId ?? u.key : u.sessions[0]?.clientId ?? u.key) } as CSSProperties) : undefined);
    const keyRef = useRef<(e: KeyboardEvent) => void>(() => undefined);
    useEffect(() => {
        const f = (e: KeyboardEvent) => keyRef.current(e);
        window.addEventListener('keydown', f);
        return () => window.removeEventListener('keydown', f);
    }, []);
    const setModeSaved = (m: Mode) => {
        setMode(m);
        try {
            window.localStorage.setItem('hybrix-cal-mode', m);
        } catch {
            /* fine */
        }
    };

    // The range on screen
    const range = useMemo(() => {
        if (mode === 'week') {
            const from = startOfWeek(anchor);
            return { from, to: addDays(from, 7) };
        }
        if (mode === 'month') {
            const d = new Date(anchor);
            const first = new Date(d.getFullYear(), d.getMonth(), 1).getTime();
            const from = startOfWeek(first);
            return { from, to: addDays(from, 42), month: d.getMonth(), monthStart: first };
        }
        const from = startOfDay(anchor);
        return { from, to: addDays(from, 28) };
    }, [mode, anchor]);

    const units = useMemo(
        () => calUnits(state, { from: range.from, to: range.to, cancelled: showCancelled, clientId: who || null, kind }),
        [state, range.from, range.to, showCancelled, who, kind],
    );
    // Clashes are always worked out on everything booked, whatever the filters
    const allNear = useMemo(() => calUnits(state, { from: Math.min(range.from, startOfDay(now)), to: Math.max(range.to, now + 60 * DAY) }), [state, range.from, range.to, now]);
    const { clash, tight } = useMemo(() => clashInfo(allNear), [allNear]);
    const byKey = useMemo(() => new Map(allNear.concat(units).map((u) => [u.key, u])), [allNear, units]);
    const upcomingClashes = useMemo(() => {
        const seen = new Set<string>();
        const pairs: Array<[CalUnit, CalUnit]> = [];
        for (const [k, others] of clash) {
            const a = byKey.get(k);
            if (!a || a.end < now) continue;
            for (const o of others) {
                const id = [k, o].sort().join('|');
                const b = byKey.get(o);
                if (!b || seen.has(id)) continue;
                seen.add(id);
                pairs.push(a.start <= b.start ? [a, b] : [b, a]);
            }
        }
        return pairs.sort((x, y) => x[0].start - y[0].start);
    }, [clash, byKey, now]);

    const sel = selKey ? byKey.get(selKey) ?? units.find((u) => u.key === selKey) ?? null : null;

    // Header numbers for the range (booked + live + done; not cancelled)
    const counted = units.filter((u) => u.status !== 'cancelled');
    const hours = counted.reduce((a, u) => a + mins(u), 0) / 60;
    const people = new Set(counted.flatMap((u) => u.sessions.map((s) => s.clientId))).size;
    const asks = counted.filter((u) => u.sessions.some((s) => s.request?.status === 'pending')).length + (state.asks ?? []).filter((a) => a.status === 'pending').length;
    const next = allNear.find((u) => (u.status === 'scheduled' || u.status === 'live') && u.end > now);

    const step = (n: number) => {
        if (mode === 'week') setAnchor((a) => addDays(a, 7 * n));
        else if (mode === 'month') {
            const d = new Date(anchor);
            setAnchor(new Date(d.getFullYear(), d.getMonth() + n, 1).getTime());
        } else setAnchor((a) => addDays(a, 28 * n));
    };
    const label =
        mode === 'month'
            ? dayName(range.monthStart ?? anchor, { month: 'long', year: 'numeric' })
            : `${dayName(range.from, { day: 'numeric', month: 'short' })} – ${dayName(range.to - 1, { day: 'numeric', month: 'short', year: 'numeric' })}`;
    const atToday = now >= range.from && now < range.to;
    const open = (u: CalUnit) => setSelKey(u.key);
    const jumpTo = (u: CalUnit) => {
        setAnchor(startOfDay(u.start));
        setSelDay(startOfDay(u.start));
        setSelKey(u.key);
    };

    const clients = [...state.clients].sort((a, b) => a.name.localeCompare(b.name));
    const goToday = () => {
        setAnchor(startOfDay(Date.now()));
        setSelDay(startOfDay(Date.now()));
    };
    // Dragging a session: ask before changing it (clients are told, calendars update)
    const propose: DropFn = (u, start, dur, kind) => {
        if (start < Date.now()) return notify("A session can't be moved into the past.");
        setPending({ u, start, dur, kind });
        setPendReason('');
    };
    const applyPending = () => {
        if (!pending) return;
        const { u, start, dur, kind } = pending;
        const ids = new Set(u.sessions.map((x) => x.id));
        const before = state.sessions.filter((x) => ids.has(x.id));
        const delta = start - u.start;
        update((st) => ({
            ...st,
            sessions: st.sessions.map((x) =>
                !ids.has(x.id) ? x : kind === 'resize' ? { ...x, durationMin: dur } : movedTo(x, new Date(Date.parse(x.start) + delta).toISOString(), x.durationMin, pendReason.trim() || undefined, false),
            ),
        }));
        const end = start + (kind === 'resize' ? dur : mins(u)) * 60000;
        notify(
            kind === 'resize' ? `${u.title} is now ${dur} min` : `${u.title} moved to ${dayName(start, { weekday: 'short', day: 'numeric', month: 'short' })}, ${tm(start)}–${tm(end)}`,
            () => update((st) => ({ ...st, sessions: st.sessions.map((x) => before.find((b) => b.id === x.id) ?? x) })),
        );
        setPending(null);
    };
    const pendEnd = pending ? pending.start + (pending.kind === 'resize' ? pending.dur : mins(pending.u)) * 60000 : 0;
    const pendClash = pending
        ? allNear.filter((x) => x.key !== pending.u.key && (x.status === 'scheduled' || x.status === 'live') && x.start < pendEnd && x.end > pending.start)
        : [];
    keyRef.current = (e) => {
        if (e.metaKey || e.ctrlKey || e.altKey || e.repeat) return;
        const t = e.target as HTMLElement | null;
        if (t && t.closest('input, textarea, select, [contenteditable="true"]')) return;
        if (pending) {
            if (e.key === 'Escape') setPending(null);
            else if (e.key === 'Enter') applyPending();
            else return;
            e.preventDefault();
            return;
        }
        if (document.querySelector('.modalback, .nbback, .calsheetback, .callroom')) return;
        const k = e.key.toLowerCase();
        if (k === 'arrowleft') step(-1);
        else if (k === 'arrowright') step(1);
        else if (k === 't') goToday();
        else if (k === 'w') setModeSaved('week');
        else if (k === 'm') setModeSaved('month');
        else if (k === 'l') setModeSaved('list');
        else if (k === 'escape' && selKey) setSelKey(null);
        else return;
        e.preventDefault();
    };
    const openMin = openMinutes(wh, range.from, range.to);
    const done = counted.filter((u) => u.status === 'completed').length;
    const booked = counted.filter((u) => u.status === 'scheduled' || u.status === 'live').length;
    const classes = counted.filter((u) => u.isClass).length;
    const perDay = new Map<number, number>();
    for (const u of counted) perDay.set(startOfDay(u.start), (perDay.get(startOfDay(u.start)) ?? 0) + mins(u));
    const busiest = [...perDay.entries()].sort((a, b) => b[1] - a[1])[0];
    const rangeWord = mode === 'week' ? (atToday ? 'this week' : 'that week') : mode === 'month' ? (atToday ? 'this month' : 'that month') : 'in 4 weeks';
    const nextFirst = next ? next.sessions.map((s) => sessionClient(state, s)?.name ?? 'Client') : [];
    const agendaUnits = allNear.filter((u) => !who || u.sessions.some((s) => s.clientId === who));

    return (
        <div className="calpage">
            <style>{calCss}</style>
            <section className={`calhero${next?.status === 'live' ? ' live' : ''}`}>
                <div className="calheroL">
                    <small>{next ? (next.status === 'live' ? '● Live now' : `Next up · ${inLabel(next.start - now)}`) : 'Nothing booked'}</small>
                    {next ? (
                        <div className="calheroT">
                            <span className="callav">
                                {nextFirst.slice(0, 3).map((n, i) => (
                                    <Avatar key={i} name={n} size={36} />
                                ))}
                            </span>
                            <div style={{ minWidth: 0 }}>
                                <b>{next.title}</b>
                                <span>
                                    {dayName(next.start, { weekday: 'long', day: 'numeric', month: 'short' })} · {tm(next.start)}–{tm(next.end)}
                                    {next.workout ? ` · ${next.workout}` : ''}
                                </span>
                            </div>
                        </div>
                    ) : (
                        <b className="calheroE">Your calendar is open. Book a session to get started.</b>
                    )}
                </div>
                <div className="calheroR">
                    {next && (
                        <button className="btn" onClick={() => (next.status === 'live' ? setView('sessions') : jumpTo(next))}>
                            {next.status === 'live' ? 'Open live session' : 'Show it'}
                        </button>
                    )}
                    <button className="btn" onClick={() => setHoursOpen(true)} title={wh ? hoursSummary(wh) : 'Set your working hours'}>
                        <Icon name="clock" size={15} /> Working hours
                    </button>
                    <button className="btn primary" onClick={() => setBooking(null)}>
                        <Icon name="plus" size={16} /> Book a session
                    </button>
                </div>
            </section>
            {!wh && (
                <div className="calhint">
                    <Icon name="clock" size={16} />
                    <span>
                        <b>Set your working hours</b>
                        <small>The calendar greys out the rest, bookings outside them get a warning, and clients asking for a session see your free times.</small>
                    </span>
                    <button className="btn sm primary" onClick={() => setHoursOpen(true)}>
                        Set hours
                    </button>
                </div>
            )}

            <div className="calkpis">
                <Kpi icon="calendar" v={counted.length} l={`${counted.length === 1 ? 'session' : 'sessions'} ${rangeWord}`} sub={`${done} done · ${booked} booked`} />
                <Kpi icon="clock" v={hours % 1 ? hours.toFixed(1) : hours} l="hours coaching" sub={wh && openMin ? `${Math.round((100 * hours * 60) / openMin)}% of your ${Math.round(openMin / 60)} open hours` : busiest ? `Busiest ${dayName(busiest[0], { weekday: 'short', day: 'numeric' })} · ${(busiest[1] / 60).toFixed(1).replace('.0', '')} h` : 'Nothing yet'} />
                <Kpi icon="users" v={people} l={people === 1 ? 'client' : 'clients'} sub={`${classes} ${classes === 1 ? 'class' : 'classes'} · ${counted.length - classes} 1-on-1`} />
                <Kpi icon="flame" v={upcomingClashes.length} l={upcomingClashes.length === 1 ? 'clash ahead' : 'clashes ahead'} sub={upcomingClashes.length ? 'Fix them below' : 'All clear'} tone={upcomingClashes.length ? 'bad' : 'good'} />
                {asks > 0 && <Kpi icon="hand" v={asks} l={asks === 1 ? 'request waiting' : 'requests waiting'} sub="See above the calendar" tone="warn" />}
            </div>

            <style>{askCss}</style>
            <AskRequests />

            {upcomingClashes.length > 0 && (
                <section className="calclash" role="alert">
                    <div className="calclashh">
                        <Icon name="flame" size={16} />
                        <b>
                            {upcomingClashes.length === 1 ? 'Two sessions overlap' : `${upcomingClashes.length} overlaps coming up`}
                        </b>
                        <span className="muted">You can only coach one at a time. Move one of them.</span>
                    </div>
                    <ul>
                        {upcomingClashes.slice(0, 5).map(([a, b]) => (
                            <li key={a.key + b.key}>
                                <span className="calclashd">{dayName(a.start, { weekday: 'short', day: 'numeric', month: 'short' })}</span>
                                <button className="calclashu" onClick={() => jumpTo(a)}>
                                    <b>{a.title}</b> {tm(a.start)}–{tm(a.end)}
                                </button>
                                <span className="muted">and</span>
                                <button className="calclashu" onClick={() => jumpTo(b)}>
                                    <b>{b.title}</b> {tm(b.start)}–{tm(b.end)}
                                </button>
                                <span className="calclashm">{Math.round((Math.min(a.end, b.end) - b.start) / 60000)} min overlap</span>
                                <button className="btn sm" onClick={() => setMoving(b)}>
                                    Move {b.isClass ? 'class' : b.title.split(' ')[0]}
                                </button>
                            </li>
                        ))}
                        {upcomingClashes.length > 5 && <li className="muted">and {upcomingClashes.length - 5} more</li>}
                    </ul>
                </section>
            )}

            <div className="caltools">
                <div className="row" style={{ gap: 6, flexWrap: 'nowrap' }}>
                    <button className="btn sm" onClick={() => step(-1)} aria-label="Earlier">
                        <Icon name="left" size={16} />
                    </button>
                    <button className="btn sm" onClick={() => step(1)} aria-label="Later">
                        <Icon name="right" size={16} />
                    </button>
                    <button className="btn sm" disabled={atToday} onClick={goToday} title="Today (T)">
                        Today
                    </button>
                    <b className="callabel">{label}</b>
                </div>
                <span className="calkeys" aria-hidden>
                    <kbd>←</kbd>
                    <kbd>→</kbd> move · <kbd>T</kbd> today · <kbd>W</kbd> <kbd>M</kbd> <kbd>L</kbd> views · drag to move
                </span>
                <div className="seg calseg" role="group" aria-label="View">
                    {(['week', 'month', 'list'] as Mode[]).map((m) => (
                        <button key={m} aria-pressed={mode === m} onClick={() => setModeSaved(m)}>
                            {m === 'week' ? 'Week' : m === 'month' ? 'Month' : 'List'}
                        </button>
                    ))}
                </div>
            </div>
            <div className="calfilters">
                <select className="input" value={who} onChange={(e) => setWho(e.target.value)} aria-label="Client">
                    <option value="">All clients</option>
                    {clients.map((c) => (
                        <option key={c.id} value={c.id}>
                            {c.name}
                        </option>
                    ))}
                </select>
                {(['all', 'one', 'class'] as const).map((k) => (
                    <button key={k} className={`chip${kind === k ? ' on' : ''}`} aria-pressed={kind === k} onClick={() => setKind(k)}>
                        {k === 'all' ? 'Everything' : k === 'one' ? '1-on-1' : 'Classes'}
                    </button>
                ))}
                <label className="calcheck">
                    <input type="checkbox" checked={showCancelled} onChange={(e) => setShowCancelled(e.target.checked)} /> Show cancelled
                </label>
                <div className="seg calseg sm" role="group" aria-label="Colour by">
                    <button aria-pressed={colorBy === 'status'} onClick={() => setColorBy('status')}>
                        By status
                    </button>
                    <button aria-pressed={colorBy === 'client'} onClick={() => setColorBy('client')}>
                        By client
                    </button>
                </div>
                <span className="callegend" aria-hidden>
                    {colorBy === 'status' ? (
                        <>
                            <i className="lg s-scheduled" /> Booked <i className="lg s-live" /> Live <i className="lg s-completed" /> Done <i className="lg clash" /> Clash
                        </>
                    ) : (
                        clients.slice(0, 7).map((c) => (
                            <span key={c.id}>
                                <i className="lg" style={{ background: clientColour(c.id) }} /> {c.name.split(' ')[0]}
                            </span>
                        ))
                    )}
                </span>
            </div>

            <div className={`calbody${phone ? '' : ' withrail'}`}>
                <div className="calmain">
                    {mode === 'week' && (
                        <WeekView
                            from={range.from}
                            units={units}
                            clash={clash}
                            tight={tight}
                            now={now}
                            selKey={selKey}
                            phone={phone}
                            tone={tone}
                            onOpen={open}
                            onBook={(iso) => setBooking(iso)}
                            onDrop={propose}
                            wh={wh}
                            pending={pending ? { key: pending.u.key, start: pending.start, dur: pending.kind === 'resize' ? pending.dur : mins(pending.u) } : null}
                        />
                    )}
                    {mode === 'month' && (
                        <MonthView
                            from={range.from}
                            month={range.month ?? 0}
                            units={units}
                            clash={clash}
                            now={now}
                            selDay={selDay}
                            tone={tone}
                            canDrag={!phone}
                            hours={wh}
                            onDropDay={(u, start) => propose(u, start, mins(u), 'move')}
                            onDay={(d) => {
                                setSelDay(d);
                                setSelKey(null);
                            }}
                            onOpen={open}
                        />
                    )}
                    {mode === 'list' && <ListView units={units} clash={clash} tight={tight} now={now} selKey={selKey} tone={tone} onOpen={open} empty={!units.length} />}
                    {mode === 'month' && phone && (
                        <div className="calday">
                            <h3>{dayName(selDay, { weekday: 'long', day: 'numeric', month: 'long' })}</h3>
                            <ListView units={units.filter((u) => startOfDay(u.start) === selDay)} clash={clash} tight={tight} now={now} selKey={selKey} tone={tone} onOpen={open} empty compact />
                            <button className="btn sm" onClick={() => setBooking(new Date(selDay + 9 * 3600e3).toISOString())}>
                                <Icon name="plus" size={14} /> Book on this day
                            </button>
                        </div>
                    )}
                </div>
                {!phone && (
                    <div className="calrail">
                        {sel ? (
                            <Detail
                                u={sel}
                                clashWith={(clash.get(sel.key) ?? []).map((k) => byKey.get(k)).filter((x): x is CalUnit => !!x)}
                                tight={tight.has(sel.key)}
                                phone={false}
                                onClose={() => setSelKey(null)}
                                onMove={() => setMoving(sel)}
                                onCancel={() => setCancelling(sel)}
                                onLive={() => setView('sessions')}
                                onJump={jumpTo}
                            />
                        ) : (
                            <Agenda
                                units={agendaUnits}
                                dayUnits={mode === 'month' ? units.filter((u) => startOfDay(u.start) === selDay) : null}
                                selDay={selDay}
                                clash={clash}
                                now={now}
                                tone={tone}
                                onOpen={jumpTo}
                                onBook={(iso) => setBooking(iso)}
                            />
                        )}
                    </div>
                )}
            </div>
            {phone && sel && (
                <Detail
                    u={sel}
                    clashWith={(clash.get(sel.key) ?? []).map((k) => byKey.get(k)).filter((x): x is CalUnit => !!x)}
                    tight={tight.has(sel.key)}
                    phone
                    onClose={() => setSelKey(null)}
                    onMove={() => setMoving(sel)}
                    onCancel={() => setCancelling(sel)}
                    onLive={() => setView('sessions')}
                    onJump={jumpTo}
                />
            )}

            {pending && (
                <div className="calconfirm" role="dialog" aria-label="Confirm the change">
                    <div className="calconfh">
                        <span className="calkpii">
                            <Icon name={pending.kind === 'resize' ? 'clock' : 'repeat'} size={17} />
                        </span>
                        <div style={{ minWidth: 0, flex: 1 }}>
                            <b>{pending.kind === 'resize' ? `Change ${pending.u.title} to ${pending.dur} min?` : `Move ${pending.u.title}?`}</b>
                            <span>
                                <s>
                                    {dayName(pending.u.start, { weekday: 'short', day: 'numeric', month: 'short' })}, {tm(pending.u.start)}–{tm(pending.u.end)}
                                </s>{' '}
                                →{' '}
                                <b>
                                    {dayName(pending.start, { weekday: 'short', day: 'numeric', month: 'short' })}, {tm(pending.start)}–{tm(pendEnd)}
                                </b>
                            </span>
                        </div>
                    </div>
                    {whyNot(wh, pending.start, pending.kind === 'resize' ? pending.dur : mins(pending.u)) && (
                        <div className="caldwarn">
                            <b>{whyNot(wh, pending.start, pending.kind === 'resize' ? pending.dur : mins(pending.u))}</b>
                            <span>{hoursSummary(wh)}</span>
                        </div>
                    )}
                    {pendClash.length > 0 && (
                        <div className="caldwarn bad">
                            <b>Overlaps with {pendClash.map((x) => `${x.title} (${tm(x.start)})`).join(', ')}</b>
                        </div>
                    )}
                    {pending.kind === 'move' && (
                        <input
                            className="input"
                            autoFocus
                            maxLength={120}
                            placeholder="Reason for the client (optional)"
                            value={pendReason}
                            onChange={(e) => setPendReason(e.target.value)}
                            onKeyDown={(e) => {
                                if (e.key === 'Enter') applyPending();
                                if (e.key === 'Escape') setPending(null);
                            }}
                        />
                    )}
                    <small className="muted">
                        {pending.u.isClass ? `All ${pending.u.sessions.length} in the class move together. ` : ''}
                        {pending.u.isClass ? 'They' : pending.u.title.split(' ')[0]} will see it in {pending.u.isClass ? 'their' : 'their'} notifications and calendar.
                    </small>
                    <div className="calconfb">
                        <button className="btn" onClick={() => setPending(null)}>
                            Cancel <kbd>Esc</kbd>
                        </button>
                        <button className="btn primary" onClick={applyPending}>
                            <Icon name="check" size={15} /> {pending.kind === 'resize' ? 'Change length' : 'Move it'} <kbd>↵</kbd>
                        </button>
                    </div>
                </div>
            )}
            {hoursOpen && (
                <>
                    <style>{workHoursCss}</style>
                    <WorkHoursModal onClose={() => setHoursOpen(false)} />
                </>
            )}
            {moving && <RescheduleModal sessions={moving.sessions} focus={moving.sessions.length === 1 ? moving.sessions[0] : undefined} as="trainer" onClose={() => setMoving(null)} />}
            {cancelling && (
                <CancelModal
                    sessions={cancelling.sessions}
                    focus={cancelling.sessions.length === 1 ? cancelling.sessions[0] : undefined}
                    as="trainer"
                    onClose={() => setCancelling(null)}
                    onReschedule={() => {
                        setMoving(cancelling);
                        setCancelling(null);
                    }}
                />
            )}
            {booking !== undefined && <ScheduleModal onClose={() => setBooking(undefined)} presetClientId={who || undefined} presetStart={booking ?? undefined} />}
        </div>
    );
};

// ---------- Week
const WeekView = ({
    from,
    units,
    clash,
    tight,
    now,
    selKey,
    phone,
    tone,
    onOpen,
    onBook,
    onDrop,
    pending,
    wh,
}: {
    from: number;
    units: CalUnit[];
    clash: Map<string, string[]>;
    tight: Set<string>;
    now: number;
    selKey: string | null;
    phone: boolean;
    tone: Tone;
    onOpen: (u: CalUnit) => void;
    onBook: (iso: string) => void;
    onDrop: DropFn;
    pending: { key: string; start: number; dur: number } | null;
    wh: WorkHours | undefined;
}) => {
    const days = Array.from({ length: 7 }, (_, i) => addDays(from, i));
    // Hours shown: 6 am to 9 pm, stretched to fit anything earlier or later
    const hourOf = (t: number) => new Date(t).getHours() + new Date(t).getMinutes() / 60;
    const first = Math.min(6, ...units.map((u) => Math.floor(hourOf(u.start))));
    const last = Math.max(21, ...units.map((u) => Math.ceil(hourOf(u.end) || 24)));
    const hours = Array.from({ length: last - first }, (_, i) => first + i);
    const scroller = useRef<HTMLDivElement>(null);
    useEffect(() => {
        // Start the view around now (or the first session) instead of 6 am
        const h = now >= from && now < addDays(from, 7) ? hourOf(now) - 1.5 : units.length ? Math.min(...units.map((u) => hourOf(u.start))) - 0.5 : 8;
        if (scroller.current) scroller.current.scrollTop = Math.max(0, (h - first) * HOUR_PX);
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [from]);
    // ---- drag to move (and drag the bottom edge to change the length). Mouse and pen only; phones use Move.
    const colRefs = useRef<Array<HTMLDivElement | null>>([]);
    const [drag, setDrag] = useState<Drag | null>(null);
    const dragRef = useRef<Drag | null>(null);
    dragRef.current = drag;
    const suppress = useRef(false);
    const minAt = (col: number, y: number) => {
        const el = colRefs.current[col];
        return el ? first * 60 + ((y - el.getBoundingClientRect().top) / HOUR_PX) * 60 : 0;
    };
    const startDrag = (u: CalUnit, kind: 'move' | 'resize') => (e: React.PointerEvent) => {
        if (e.button !== 0 || e.pointerType === 'touch' || phone || u.status !== 'scheduled') return;
        e.stopPropagation();
        const day = startOfDay(u.start);
        const col = days.indexOf(day);
        if (col < 0) return;
        const startMin = (u.start - day) / 60000;
        setDrag({ u, kind, x0: e.clientX, y0: e.clientY, grab: minAt(col, e.clientY) - startMin, day, startMin, dur: mins(u), active: false });
    };
    useEffect(() => {
        if (!drag) return;
        const move = (e: PointerEvent) => {
            const d = dragRef.current;
            if (!d) return;
            if (!d.active && Math.hypot(e.clientX - d.x0, e.clientY - d.y0) < 5) return;
            let col = colRefs.current.findIndex((el) => {
                if (!el) return false;
                const r = el.getBoundingClientRect();
                return e.clientX >= r.left && e.clientX < r.right;
            });
            if (col < 0 || d.kind === 'resize') col = days.indexOf(d.day);
            const sc = scroller.current;
            if (sc) {
                const r = sc.getBoundingClientRect();
                if (e.clientY < r.top + 36) sc.scrollTop -= 14;
                else if (e.clientY > r.bottom - 36) sc.scrollTop += 14;
            }
            const pm = minAt(col, e.clientY);
            const next: Drag =
                d.kind === 'move'
                    ? { ...d, active: true, day: days[col], startMin: Math.min(Math.max(snap15(pm - d.grab), first * 60), last * 60 - d.dur) }
                    : { ...d, active: true, dur: Math.min(Math.max(15, snap15(pm - d.startMin)), last * 60 - d.startMin) };
            dragRef.current = next;
            setDrag(next);
        };
        const up = () => {
            const d = dragRef.current;
            dragRef.current = null;
            setDrag(null);
            if (!d || !d.active) return;
            suppress.current = true; // the click that follows the drop is not a click
            window.setTimeout(() => (suppress.current = false), 0);
            const start = d.day + d.startMin * 60000;
            if (start !== d.u.start || d.dur !== mins(d.u)) onDrop(d.u, start, d.dur, d.kind);
        };
        const key = (e: KeyboardEvent) => {
            if (e.key !== 'Escape') return;
            dragRef.current = null;
            setDrag(null);
        };
        window.addEventListener('pointermove', move);
        window.addEventListener('pointerup', up);
        window.addEventListener('keydown', key);
        return () => {
            window.removeEventListener('pointermove', move);
            window.removeEventListener('pointerup', up);
            window.removeEventListener('keydown', key);
        };
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [drag?.u.key, drag?.kind]);
    const ghost = drag?.active
        ? { key: drag.u.key, day: drag.day, startMin: drag.startMin, dur: drag.dur, live: true }
        : pending && days.includes(startOfDay(pending.start))
          ? { key: pending.key, day: startOfDay(pending.start), startMin: (pending.start - startOfDay(pending.start)) / 60000, dur: pending.dur, live: false }
          : null;
    const gStart = ghost ? ghost.day + ghost.startMin * 60000 : 0;
    const gEnd = ghost ? gStart + ghost.dur * 60000 : 0;
    const gBad = !!ghost && units.some((x) => x.key !== ghost.key && (x.status === 'scheduled' || x.status === 'live') && x.start < gEnd && x.end > gStart);
    const gPast = !!ghost && gStart < now;
    const gOut = !!ghost && !fitsHours(wh, gStart, ghost.dur);
    const book = (day: number, e: React.MouseEvent<HTMLDivElement>) => {
        if (e.target !== e.currentTarget || suppress.current) return;
        const r = e.currentTarget.getBoundingClientRect();
        const h = first + (e.clientY - r.top) / HOUR_PX;
        const at = day + Math.floor(h * 2) * 1800e3; // to the half hour
        if (at < now - 1800e3) return;
        onBook(new Date(at).toISOString());
    };
    return (
        <div className={`calweek${drag?.active ? ' dragging' : ''}`} style={{ '--hour': `${HOUR_PX}px` } as CSSProperties}>
            <div className="calweekh">
                <span />
                {days.map((d) => {
                    const list = units.filter((u) => startOfDay(u.start) === d && u.status !== 'cancelled');
                    const m = list.reduce((a, u) => a + mins(u), 0);
                    const today = startOfDay(now) === d;
                    return (
                        <div key={d} className={`calwd${today ? ' today' : ''}${d < startOfDay(now) ? ' past' : ''}`}>
                            <small>{dayName(d, { weekday: phone ? 'narrow' : 'short' })}</small>
                            <b>{new Date(d).getDate()}</b>
                            <span>{list.length ? `${list.length} · ${m >= 60 ? `${(m / 60).toFixed(m % 60 ? 1 : 0)}h` : `${m}m`}` : wh && !slotsOn(wh, d).length ? 'Off' : '—'}</span>
                        </div>
                    );
                })}
            </div>
            <div className="calweekb" ref={scroller}>
                <div className="calhours">
                    {hours.map((h) => (
                        <span key={h} style={{ height: HOUR_PX }}>
                            {h === 0 ? '12 am' : h < 12 ? `${h} am` : h === 12 ? '12 pm' : `${h - 12} pm`}
                        </span>
                    ))}
                </div>
                {days.map((d, ci) => {
                    const list = units.filter((u) => startOfDay(u.start) === d);
                    const lay = lanes(list);
                    const today = startOfDay(now) === d;
                    return (
                        <div
                            key={d}
                            ref={(el) => {
                                colRefs.current[ci] = el;
                            }}
                            className={`calcol${today ? ' today' : ''}${ghost?.live && ghost.day === d ? ' dropcol' : ''}`}
                            style={{ height: hours.length * HOUR_PX }}
                            onClick={(e) => book(d, e)}
                            title="Click an empty time to book"
                        >
                            {ghost && ghost.day === d && (
                                <div
                                    className={`calghost${gBad ? ' bad' : ''}${gPast ? ' past' : ''}${gOut && !gBad && !gPast ? ' out' : ''}${ghost.live ? '' : ' pending'}`}
                                    style={{ top: (ghost.startMin / 60 - first) * HOUR_PX, height: Math.max(22, (ghost.dur / 60) * HOUR_PX - 2) }}
                                >
                                    <b>
                                        {tm(gStart)}–{tm(gEnd)}
                                    </b>
                                    <small>{gPast ? "Can't move into the past" : gBad ? 'Overlaps another session' : gOut ? `${ghost.dur} min · outside your hours` : `${ghost.dur} min`}</small>
                                </div>
                            )}
                            {hours.map((h) => (
                                <i key={h} className="calline" style={{ top: (h - first) * HOUR_PX }} />
                            ))}
                            {wh &&
                                (() => {
                                    const off = offOn(wh, d);
                                    const sl = slotsOn(wh, d);
                                    if (off || !sl.length)
                                        return (
                                            <span className="calclosed full" style={{ top: 0, height: (last - first) * HOUR_PX }}>
                                                <em>{off ? off.note || 'Day off' : 'Not working'}</em>
                                            </span>
                                        );
                                    const gaps: Array<[number, number]> = [];
                                    let at = first * 60;
                                    for (const x of sl) {
                                        if (toMin(x.from) > at) gaps.push([at, toMin(x.from)]);
                                        at = Math.max(at, toMin(x.to));
                                    }
                                    if (at < last * 60) gaps.push([at, last * 60]);
                                    return gaps.map(([a, b]) => <span key={a} className="calclosed" style={{ top: (a / 60 - first) * HOUR_PX, height: ((b - a) / 60) * HOUR_PX }} />);
                                })()}
                            {today && <i className="calnow" style={{ top: (hourOf(now) - first) * HOUR_PX }} />}
                            {list.map((u) => {
                                const l = lay.get(u.key) ?? { lane: 0, of: 1 };
                                const top = (hourOf(u.start) - first) * HOUR_PX;
                                const h = Math.max(22, (mins(u) / 60) * HOUR_PX - 2);
                                return (
                                    <Block
                                        key={u.key}
                                        u={u}
                                        clash={clash.has(u.key)}
                                        tight={tight.has(u.key)}
                                        sel={selKey === u.key}
                                        style={{ ...tone(u), top, height: h, left: `calc(${(100 * l.lane) / l.of}% + 2px)`, width: `calc(${100 / l.of}% - 4px)` }}
                                        short={h < 44 || l.of > 2}
                                        onOpen={(x) => !suppress.current && onOpen(x)}
                                        dim={ghost?.key === u.key}
                                        canDrag={!phone && u.status === 'scheduled'}
                                        onMoveStart={startDrag(u, 'move')}
                                        onResizeStart={startDrag(u, 'resize')}
                                    />
                                );
                            })}
                        </div>
                    );
                })}
            </div>
        </div>
    );
};

const Block = ({
    u,
    clash,
    tight,
    sel,
    style,
    short,
    onOpen,
    dim,
    canDrag,
    onMoveStart,
    onResizeStart,
}: {
    u: CalUnit;
    clash: boolean;
    tight: boolean;
    sel: boolean;
    style: CSSProperties;
    short: boolean;
    onOpen: (u: CalUnit) => void;
    dim?: boolean;
    canDrag?: boolean;
    onMoveStart?: (e: React.PointerEvent) => void;
    onResizeStart?: (e: React.PointerEvent) => void;
}) => {
    const ask = u.sessions.some((s) => s.request?.status === 'pending');
    return (
        <button
            className={`calblk s-${u.status}${clash ? ' clash' : ''}${tight && !clash ? ' tight' : ''}${sel ? ' sel' : ''}${short ? ' short' : ''}${dim ? ' dim' : ''}${canDrag ? ' can' : ''}`}
            style={style}
            onPointerDown={canDrag ? onMoveStart : undefined}
            title={canDrag ? 'Drag to move · drag the bottom edge to change the length' : undefined}
            onClick={(e) => {
                e.stopPropagation();
                onOpen(u);
            }}
            aria-label={`${u.title}, ${tm(u.start)} to ${tm(u.end)}, ${STATUS[u.status]}${clash ? ', overlaps another session' : ''}`}
        >
            <b>
                {clash && <span className="calwarn">!</span>}
                {u.isClass && <Icon name="users" size={11} />} {u.title}
            </b>
            {!short && (
                <small>
                    {tm(u.start)}–{tm(u.end)}
                    {u.isClass ? ` · ${u.sessions.length}` : ''}
                </small>
            )}
            {!short && u.workout && <small className="calw">{u.workout}</small>}
            {ask && <span className="calask" title="Asked to move" />}
            {canDrag && <span className="calresize" onPointerDown={onResizeStart} aria-hidden />}
        </button>
    );
};

// ---------- Month
const MonthView = ({
    from,
    month,
    units,
    clash,
    now,
    selDay,
    tone,
    canDrag,
    onDropDay,
    hours,
    onDay,
    onOpen,
}: {
    from: number;
    month: number;
    units: CalUnit[];
    clash: Map<string, string[]>;
    now: number;
    selDay: number;
    tone: Tone;
    canDrag: boolean;
    onDropDay: (u: CalUnit, start: number) => void;
    hours: WorkHours | undefined;
    onDay: (d: number) => void;
    onOpen: (u: CalUnit) => void;
}) => {
    const days = Array.from({ length: 42 }, (_, i) => addDays(from, i));
    const today = startOfDay(now);
    const [dragKey, setDragKey] = useState<string | null>(null);
    const [over, setOver] = useState<number | null>(null);
    return (
        <div className="calmonth">
            {['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map((d) => (
                <span key={d} className="calmh">
                    {d}
                </span>
            ))}
            {days.map((d) => {
                const list = units.filter((u) => startOfDay(u.start) === d);
                const act = list.filter((u) => u.status !== 'cancelled');
                const m = act.reduce((a, u) => a + mins(u), 0);
                const bad = list.some((u) => clash.has(u.key));
                const out = new Date(d).getMonth() !== month;
                const wk = (new Date(d).getDay() + 6) % 7 >= 5;
                const off = offOn(hours, d);
                const closed = !!hours && !slotsOn(hours, d).length;
                return (
                    <div
                        key={d}
                        role="button"
                        tabIndex={0}
                        className={`calmd${out ? ' out' : ''}${d === today ? ' today' : ''}${d === selDay ? ' sel' : ''}${bad ? ' bad' : ''}${d < today ? ' past' : ''}${wk ? ' wkend' : ''}${closed ? ' closed' : ''}${over === d ? (d < today ? ' dropno' : ' dropover') : ''}`}
                        onClick={() => onDay(d)}
                        onDragOver={(e) => {
                            if (!dragKey) return;
                            e.preventDefault();
                            e.dataTransfer.dropEffect = d < today ? 'none' : 'move';
                            if (over !== d) setOver(d);
                        }}
                        onDragLeave={(e) => {
                            if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setOver((o) => (o === d ? null : o));
                        }}
                        onDrop={(e) => {
                            e.preventDefault();
                            const u = units.find((x) => x.key === dragKey);
                            setDragKey(null);
                            setOver(null);
                            if (u && startOfDay(u.start) !== d) onDropDay(u, d + (u.start - startOfDay(u.start)));
                        }}
                        onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && onDay(d)}
                        aria-label={`${dayName(d, { weekday: 'long', day: 'numeric', month: 'long' })}: ${act.length} sessions${bad ? ', has a clash' : ''}`}
                    >
                        <div className="calmdh">
                            <span className="calmn">{new Date(d).getDate()}</span>
                            {bad && <span className="calwarn" title="Sessions overlap">!</span>}
                            {closed && <span className="caloffl">{off ? off.note || 'Off' : 'Off'}</span>}
                            {act.length > 0 && <span className="calmc">{m >= 60 ? `${(m / 60).toFixed(m % 60 ? 1 : 0)}h` : `${m}m`}</span>}
                        </div>
                        {act.length > 0 && (
                            <span className="calload" aria-hidden>
                                <i style={{ width: `${Math.min(100, (m / 360) * 100)}%` }} />
                            </span>
                        )}
                        {list.slice(0, 3).map((u) => (
                            <button
                                key={u.key}
                                className={`calpill s-${u.status}${clash.has(u.key) ? ' clash' : ''}${dragKey === u.key ? ' dim' : ''}`}
                                style={tone(u)}
                                draggable={canDrag && u.status === 'scheduled'}
                                onDragStart={(e) => {
                                    e.dataTransfer.setData('text/plain', u.key);
                                    e.dataTransfer.effectAllowed = 'move';
                                    setDragKey(u.key);
                                }}
                                onDragEnd={() => {
                                    setDragKey(null);
                                    setOver(null);
                                }}
                                title={`${u.title} · ${tm(u.start)}–${tm(u.end)}${u.workout ? ` · ${u.workout}` : ''}`}
                                onClick={(e) => {
                                    e.stopPropagation();
                                    onDay(d);
                                    onOpen(u);
                                }}
                            >
                                <i className="calpd" />
                                <span>{tm(u.start).replace(/\u202f?(am|pm)$/i, (x) => x.trim()[0])}</span> {shortTitle(u)}
                                {u.isClass && <Icon name="users" size={10} />}
                            </button>
                        ))}
                        {list.length > 3 && (
                            <button
                                className="calmore"
                                onClick={(e) => {
                                    e.stopPropagation();
                                    onDay(d);
                                }}
                            >
                                +{list.length - 3} more
                            </button>
                        )}
                    </div>
                );
            })}
        </div>
    );
};

// ---------- Right rail: the chosen day (month view) and what's coming up
const Agenda = ({
    units,
    dayUnits,
    selDay,
    clash,
    now,
    tone,
    onOpen,
    onBook,
}: {
    units: CalUnit[];
    dayUnits: CalUnit[] | null;
    selDay: number;
    clash: Map<string, string[]>;
    now: number;
    tone: Tone;
    onOpen: (u: CalUnit) => void;
    onBook: (iso: string) => void;
}) => {
    const upcoming = units.filter((u) => (u.status === 'scheduled' || u.status === 'live') && u.end > now).slice(0, 10);
    const today = startOfDay(now);
    const groups = new Map<number, CalUnit[]>();
    for (const u of upcoming) groups.set(startOfDay(u.start), [...(groups.get(startOfDay(u.start)) ?? []), u]);
    const dayLabel = (d: number) => (d === today ? 'Today' : d === addDays(today, 1) ? 'Tomorrow' : dayName(d, { weekday: 'long', day: 'numeric', month: 'short' }));
    const row = (u: CalUnit, first = false) => (
        <button key={u.key} className={`agrow s-${u.status}${clash.has(u.key) ? ' clash' : ''}`} style={tone(u)} onClick={() => onOpen(u)}>
            <span className="agt">
                <b>{tm(u.start)}</b>
                <small>{mins(u)} min</small>
            </span>
            <span className="agbar" />
            <span className="agm">
                <b>
                    {u.isClass && <Icon name="users" size={12} />} {u.title}
                </b>
                <small>{u.workout || (u.isClass ? `${u.sessions.length} people` : 'No workout picked')}</small>
            </span>
            {clash.has(u.key) ? <span className="calwarn">!</span> : u.status === 'live' ? <span className="agin live">Live</span> : first ? <span className="agin">{inLabel(u.start - now)}</span> : null}
        </button>
    );
    let firstDone = false;
    return (
        <aside className="calagenda">
            {dayUnits && (
                <section>
                    <h3>
                        {dayName(selDay, { weekday: 'long', day: 'numeric', month: 'long' })}
                        <small>{dayUnits.filter((u) => u.status !== 'cancelled').length || 'Free'}</small>
                    </h3>
                    {dayUnits.length ? dayUnits.map((u) => row(u)) : <p className="muted agempty">Nothing on this day.</p>}
                    {selDay >= today && (
                        <button className="btn sm" style={{ marginTop: 6 }} onClick={() => onBook(new Date(selDay + 9 * 3600e3).toISOString())}>
                            <Icon name="plus" size={14} /> Book on this day
                        </button>
                    )}
                </section>
            )}
            <section>
                <h3>
                    Coming up <small>{upcoming.length ? `next ${upcoming.length}` : ''}</small>
                </h3>
                {upcoming.length ? (
                    [...groups.entries()].map(([d, list]) => (
                        <div key={d}>
                            <h4>{dayLabel(d)}</h4>
                            {list.map((u) => {
                                const f = !firstDone;
                                firstDone = true;
                                return row(u, f);
                            })}
                        </div>
                    ))
                ) : (
                    <p className="muted agempty">Nothing booked in the next 60 days.</p>
                )}
            </section>
        </aside>
    );
};

// ---------- List (also the day list under the month)
const ListView = ({
    units,
    clash,
    tight,
    now,
    selKey,
    tone,
    onOpen,
    empty,
    compact,
}: {
    units: CalUnit[];
    clash: Map<string, string[]>;
    tight: Set<string>;
    now: number;
    selKey: string | null;
    onOpen: (u: CalUnit) => void;
    tone: Tone;
    empty: boolean;
    compact?: boolean;
}) => {
    const { state } = useStore();
    const days = new Map<number, CalUnit[]>();
    for (const u of units) {
        const d = startOfDay(u.start);
        days.set(d, [...(days.get(d) ?? []), u]);
    }
    if (!units.length) return empty ? <p className="muted calempty">{compact ? 'Nothing on this day.' : 'Nothing booked in these four weeks.'}</p> : null;
    const today = startOfDay(now);
    return (
        <div className={`callist${compact ? ' compact' : ''}`}>
            {[...days.entries()].map(([d, list]) => (
                <section key={d}>
                    {!compact && (
                        <h3 className={d === today ? 'today' : ''}>
                            {d === today ? 'Today' : d === addDays(today, 1) ? 'Tomorrow' : dayName(d, { weekday: 'long' })}
                            <span>{dayName(d, { day: 'numeric', month: 'long' })}</span>
                            <small>
                                {list.filter((u) => u.status !== 'cancelled').length} · {(list.filter((u) => u.status !== 'cancelled').reduce((a, u) => a + mins(u), 0) / 60).toFixed(1).replace('.0', '')} h
                            </small>
                        </h3>
                    )}
                    {list.map((u, i) => {
                        const gap = i > 0 ? Math.round((u.start - list[i - 1].end) / 60000) : null;
                        return (
                            <div key={u.key}>
                                {gap !== null && gap >= 30 && !compact && <div className="calgap">{gap >= 60 ? `${Math.floor(gap / 60)} h ${gap % 60 ? `${gap % 60} min ` : ''}free` : `${gap} min free`}</div>}
                                <button className={`callrow s-${u.status}${clash.has(u.key) ? ' clash' : ''}${selKey === u.key ? ' sel' : ''}`} style={tone(u)} onClick={() => onOpen(u)}>
                                    <span className="callt">
                                        <b>{tm(u.start)}</b>
                                        <small>{mins(u)} min</small>
                                    </span>
                                    <span className="callbar" aria-hidden />
                                    <span className="callm">
                                        <b>
                                            {u.title}
                                            {u.isClass && <small> · class of {u.sessions.length}</small>}
                                        </b>
                                        <small>{u.workout || 'No workout picked'}</small>
                                    </span>
                                    <span className="callav">
                                        {u.sessions.slice(0, 4).map((s) => {
                                            const c = sessionClient(state, s);
                                            return <Avatar key={s.id} name={c?.name ?? 'Client'} size={26} />;
                                        })}
                                        {u.sessions.length > 4 && <small>+{u.sessions.length - 4}</small>}
                                    </span>
                                    <span className="calltags">
                                        {clash.has(u.key) && <Badge tone="bad">Clash</Badge>}
                                        {!clash.has(u.key) && tight.has(u.key) && <Badge tone="warn">Back to back</Badge>}
                                        {u.sessions.some((s) => s.request?.status === 'pending') && <Badge tone="warn">Wants to move</Badge>}
                                        {u.status !== 'scheduled' && <Badge tone={u.status === 'live' ? 'acc' : u.status === 'completed' ? 'good' : u.status === 'missed' ? 'bad' : 'neutral'}>{STATUS[u.status]}</Badge>}
                                    </span>
                                </button>
                            </div>
                        );
                    })}
                </section>
            ))}
        </div>
    );
};

// ---------- Details of one block
const Detail = ({
    u,
    clashWith,
    tight,
    phone,
    onClose,
    onMove,
    onCancel,
    onLive,
    onJump,
}: {
    u: CalUnit;
    clashWith: CalUnit[];
    tight: boolean;
    phone: boolean;
    onClose: () => void;
    onMove: () => void;
    onCancel: () => void;
    onLive: () => void;
    onJump: (u: CalUnit) => void;
}) => {
    const { state } = useStore();
    const tplIds = [...new Set(u.sessions.map((s) => s.templateId))];
    const tpl = tplIds.length === 1 ? state.templates.find((t) => t.id === tplIds[0]) : undefined;
    const future = u.status === 'scheduled';
    const reqs = u.sessions.filter((s) => s.request?.status === 'pending');
    const moved = u.sessions.find((s) => s.movedFrom);
    const body = (
        <aside className={`caldetail${phone ? ' sheet' : ''}`} role="dialog" aria-label={u.title}>
            <div className="caldh">
                <span className={`caldot s-${u.status}`} />
                <div style={{ minWidth: 0, flex: 1 }}>
                    <small>{u.isClass ? `Class · ${u.sessions.length} clients` : '1-on-1'}</small>
                    <h3>{u.title}</h3>
                </div>
                <button className="btn sm ghost" onClick={onClose} aria-label="Close">
                    <Icon name="x" size={16} />
                </button>
            </div>
            <div className="caldwhen">
                <Icon name="clock" size={15} />
                <span>
                    <b>{dayName(u.start, { weekday: 'long', day: 'numeric', month: 'long' })}</b>
                    <br />
                    {tm(u.start)} – {tm(u.end)} · {mins(u)} min
                </span>
                <Badge tone={u.status === 'live' ? 'acc' : u.status === 'completed' ? 'good' : u.status === 'missed' ? 'bad' : 'neutral'}>{STATUS[u.status]}</Badge>
            </div>
            {clashWith.length > 0 && (
                <div className="caldwarn bad">
                    <b>Overlaps with</b>
                    {clashWith.map((c) => (
                        <button key={c.key} onClick={() => onJump(c)}>
                            {c.title} · {tm(c.start)}–{tm(c.end)}
                        </button>
                    ))}
                </div>
            )}
            {!clashWith.length && tight && <div className="caldwarn">Less than 10 minutes to the next or previous session.</div>}
            {reqs.map((s) => (
                <div key={s.id} className="caldwarn">
                    <b>{sessionClient(state, s)?.name.split(' ')[0]} asked to move it</b>
                    <span>“{s.request?.reason}”</span>
                </div>
            ))}
            {moved?.movedFrom && <small className="muted">Moved from {dayName(Date.parse(moved.movedFrom), { day: 'numeric', month: 'short' })}, {tm(Date.parse(moved.movedFrom))}{moved.moveReason ? ` · ${moved.moveReason}` : ''}</small>}
            <div className="caldsec">
                <small>Who</small>
                {u.sessions.map((s) => {
                    const c = sessionClient(state, s);
                    return (
                        <div key={s.id} className="caldp">
                            <Avatar name={c?.name ?? 'Client'} size={28} />
                            <span>
                                {c?.name ?? 'Client'}
                                {s.guest ? <small className="muted"> · guest</small> : null}
                                {s.status !== u.status ? <small className="muted"> · {STATUS[s.status]}</small> : null}
                            </span>
                        </div>
                    );
                })}
            </div>
            <div className="caldsec">
                <small>Workout</small>
                {tpl ? (
                    <>
                        <b>{tpl.name}</b>
                        <ol className="caldplan">
                            {tpl.exercises.slice(0, 6).map((e) => (
                                <li key={e.id}>
                                    {e.name} <span className="muted">{e.sets} × {e.reps}</span>
                                </li>
                            ))}
                            {tpl.exercises.length > 6 && <li className="muted">and {tpl.exercises.length - 6} more</li>}
                        </ol>
                    </>
                ) : (
                    <span>{u.workout || 'No workout picked'}</span>
                )}
            </div>
            {u.sessions[0]?.notes && (
                <div className="caldsec">
                    <small>Notes</small>
                    <span>{u.sessions[0].notes}</span>
                </div>
            )}
            <div className="caldact">
                {u.status === 'live' && (
                    <button className="btn primary" onClick={onLive}>
                        <Icon name="video" size={15} /> Open the live session
                    </button>
                )}
                {future && (
                    <>
                        <button className="btn primary" onClick={onMove}>
                            <Icon name="repeat" size={15} /> Move
                        </button>
                        <button className="btn" onClick={onCancel}>
                            <Icon name="x" size={15} /> Cancel
                        </button>
                    </>
                )}
            </div>
        </aside>
    );
    if (!phone) return body;
    return (
        <div className="calsheetback" onClick={onClose}>
            <div onClick={(e) => e.stopPropagation()}>{body}</div>
        </div>
    );
};

const calCss = `
.calpage{display:flex;flex-direction:column;gap:14px}
.calhead{display:flex;align-items:flex-end;justify-content:space-between;gap:12px;flex-wrap:wrap}
.calhead h1{margin:0;font-size:26px}
.calhead p{margin:2px 0 0;font-size:14px}
.calstats{display:grid;grid-template-columns:repeat(auto-fit,minmax(130px,1fr));gap:10px}
.calstats>div{background:var(--surface);border:1px solid var(--line);border-radius:14px;padding:12px 14px;display:flex;flex-direction:column}
.calstats b{font-size:24px;line-height:1.1;font-variant-numeric:tabular-nums}
.calstats span{font-size:12.5px;color:var(--muted)}
.calstats .bad{border-color:color-mix(in srgb,var(--bad) 45%,var(--line));background:color-mix(in srgb,var(--bad) 7%,var(--surface))}
.calstats .bad b{color:var(--bad)}
.calstats .good b{color:var(--good)}
.calstats .warn b{color:#B45309}
.calclash{border:1px solid color-mix(in srgb,var(--bad) 40%,var(--line));background:color-mix(in srgb,var(--bad) 6%,var(--surface));border-radius:14px;padding:12px 14px}
.calclashh{display:flex;align-items:center;gap:8px;flex-wrap:wrap;margin-bottom:6px}
.calclashh svg{color:var(--bad)}
.calclashh .muted{font-size:13px}
.calclash ul{list-style:none;margin:0;padding:0;display:flex;flex-direction:column;gap:4px}
.calclash li{display:flex;align-items:center;gap:8px;flex-wrap:wrap;font-size:13.5px;padding:4px 0}
.calclashd{font-weight:700;min-width:96px}
.calclashu{background:none;border:0;padding:0;font:inherit;color:var(--ink);cursor:pointer;text-decoration:underline;text-decoration-color:var(--line);text-underline-offset:3px}
.calclashm{font-size:12px;color:var(--bad);font-weight:700}
.caltools{display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap}
.callabel{font-size:16px;margin-left:6px;white-space:nowrap}
.calseg{margin:0}
.calfilters{display:flex;align-items:center;gap:8px;flex-wrap:wrap}
.calfilters select{width:auto;min-width:160px;height:34px}
.calcheck{display:flex;align-items:center;gap:6px;font-size:13px;cursor:pointer}
.callegend{margin-left:auto;display:flex;align-items:center;gap:6px;font-size:12px;color:var(--muted)}
.callegend .lg{width:10px;height:10px;border-radius:3px;display:inline-block;margin-left:6px}
@media (max-width:760px){.callegend{display:none}}
.calbody{display:grid;grid-template-columns:minmax(0,1fr);gap:14px;align-items:start}
.calbody.withdetail{grid-template-columns:minmax(0,1fr) 320px}
.calmain{min-width:0;display:flex;flex-direction:column;gap:14px}
/* status colours */
.s-scheduled{--c:var(--accent)}
.s-live{--c:var(--energy,#C2410C)}
.s-completed{--c:var(--good)}
.s-missed{--c:var(--bad)}
.s-cancelled{--c:var(--muted)}
.lg.s-scheduled,.lg.s-live,.lg.s-completed{background:var(--c)}
.lg.clash{background:transparent;border:2px solid var(--bad)}
/* week */
.calweek{background:var(--surface);border:1px solid var(--line);border-radius:16px;overflow:hidden}
.calweekh{display:grid;grid-template-columns:52px repeat(7,minmax(0,1fr));border-bottom:1px solid var(--line);background:var(--surface)}
.calwd{display:flex;flex-direction:column;align-items:center;padding:8px 2px;gap:1px;border-left:1px solid var(--line2)}
.calwd small{font-size:11px;font-weight:700;text-transform:uppercase;letter-spacing:.05em;color:var(--muted)}
.calwd b{font-size:20px;line-height:1.1;width:34px;height:34px;display:grid;place-items:center;border-radius:50%}
.calwd span{font-size:11px;color:var(--muted)}
.calwd.today b{background:var(--accent);color:#fff}
.calwd.past b{color:var(--muted)}
.calweekb{display:grid;grid-template-columns:52px repeat(7,minmax(0,1fr));max-height:calc(100dvh - 300px);min-height:420px;overflow-y:auto;position:relative}
.calhours span{display:block;font-size:11px;color:var(--muted);text-align:right;padding-right:8px;transform:translateY(-7px)}
.calhours span:first-child{transform:none}
.calcol{position:relative;border-left:1px solid var(--line2);cursor:copy}
.calcol.today{background:color-mix(in srgb,var(--accent) 4%,transparent)}
.calline{position:absolute;left:0;right:0;height:1px;background:var(--line2);pointer-events:none}
.calnow{position:absolute;left:-4px;right:0;height:2px;background:var(--bad);z-index:3;pointer-events:none}
.calnow::before{content:'';position:absolute;left:0;top:-4px;width:10px;height:10px;border-radius:50%;background:var(--bad)}
.calblk{position:absolute;z-index:2;display:flex;flex-direction:column;align-items:flex-start;gap:1px;padding:4px 7px;border:0;border-left:3px solid var(--c);border-radius:8px;background:color-mix(in srgb,var(--c) 14%,var(--surface));color:var(--ink);font:inherit;text-align:left;cursor:pointer;overflow:hidden;box-shadow:0 1px 2px rgba(0,0,0,.06);transition:box-shadow .15s,transform .15s}
.calblk:hover{box-shadow:0 6px 16px -8px rgba(0,0,0,.35);z-index:4}
.calblk b{font-size:12.5px;line-height:1.25;display:flex;align-items:center;gap:4px;max-width:100%;overflow:hidden;white-space:nowrap;text-overflow:ellipsis}
.calblk small{font-size:11px;color:var(--muted);white-space:nowrap;overflow:hidden;text-overflow:ellipsis;max-width:100%}
.calblk.short{padding:2px 6px;justify-content:center}
.calblk.s-completed,.calblk.s-missed{opacity:.72}
.calblk.s-cancelled{opacity:.6;background:repeating-linear-gradient(135deg,var(--line2) 0 6px,var(--surface) 6px 12px);text-decoration:line-through}
.calblk.s-live{background:color-mix(in srgb,var(--c) 22%,var(--surface))}
.calblk.clash{outline:2px solid var(--bad);outline-offset:-2px}
.calblk.tight{box-shadow:inset 0 -3px 0 #F59E0B}
.calblk.sel{outline:2px solid var(--ink);outline-offset:1px;z-index:5}
.calwarn{display:inline-grid;place-items:center;width:15px;height:15px;border-radius:50%;background:var(--bad);color:#fff;font-size:10px;font-weight:900;flex:none}
.calask{position:absolute;top:5px;right:5px;width:8px;height:8px;border-radius:50%;background:#F59E0B}
@media (max-width:760px){.calweek{overflow-x:auto}.calweekh,.calweekb{min-width:640px}}
/* month */
.calmonth{display:grid;grid-template-columns:repeat(7,minmax(0,1fr));gap:1px;background:var(--line2);border:1px solid var(--line);border-radius:16px;overflow:hidden}
.calmh{background:var(--surface);font-size:11px;font-weight:700;text-transform:uppercase;letter-spacing:.05em;color:var(--muted);padding:8px;text-align:center}
.calmd{background:var(--surface);min-height:96px;padding:6px;display:flex;flex-direction:column;gap:3px;cursor:pointer;min-width:0}
.calmd:hover{background:color-mix(in srgb,var(--accent) 4%,var(--surface))}
.calmd.out{background:color-mix(in srgb,var(--line2) 40%,var(--surface))}
.calmd.out .calmn{color:var(--muted)}
.calmd.sel{box-shadow:inset 0 0 0 2px var(--accent)}
.calmd.bad{box-shadow:inset 0 0 0 2px color-mix(in srgb,var(--bad) 55%,transparent)}
.calmd.sel.bad{box-shadow:inset 0 0 0 2px var(--accent),inset 0 0 0 4px color-mix(in srgb,var(--bad) 55%,transparent)}
.calmn{font-size:13px;font-weight:700;display:flex;align-items:center;gap:4px}
.calmd.today .calmn{color:var(--accent)}
.calpill{display:block;width:100%;text-align:left;border:0;border-radius:6px;padding:2px 6px;font:inherit;font-size:11.5px;background:color-mix(in srgb,var(--c) 14%,transparent);color:var(--ink);white-space:nowrap;overflow:hidden;text-overflow:ellipsis;cursor:pointer;border-left:3px solid var(--c)}
.calpill span{font-weight:700}
.calpill.clash{outline:1.5px solid var(--bad);outline-offset:-1.5px}
.calpill.s-cancelled{text-decoration:line-through;opacity:.6}
.calmore{font-size:11px;color:var(--muted);padding-left:4px}
@media (max-width:760px){.calmd{min-height:56px;padding:4px}.calpill{font-size:0;height:6px;padding:0;border-left:0;background:var(--c)}.calpill span{display:none}}
.calday{background:var(--surface);border:1px solid var(--line);border-radius:16px;padding:14px;display:flex;flex-direction:column;gap:10px}
.calday h3{margin:0;font-size:16px}
/* list */
.callist{display:flex;flex-direction:column;gap:14px}
.callist h3{display:flex;align-items:baseline;gap:8px;margin:0 0 6px;font-size:15px}
.callist h3 span{font-weight:500;color:var(--muted);font-size:13px}
.callist h3 small{margin-left:auto;font-size:12px;color:var(--muted);font-weight:500}
.callist h3.today{color:var(--accent)}
.callrow{display:grid;grid-template-columns:64px 4px minmax(0,1fr) auto;grid-template-areas:'t b m av' 't b tags tags';column-gap:12px;row-gap:4px;align-items:center;width:100%;padding:10px 12px;margin-bottom:6px;border:1px solid var(--line);border-radius:12px;background:var(--surface);color:var(--ink);font:inherit;text-align:left;cursor:pointer;transition:border-color .15s,box-shadow .15s}
.callrow:hover{box-shadow:0 6px 18px -12px rgba(0,0,0,.35)}
.callrow.sel{border-color:var(--accent);box-shadow:0 0 0 1px var(--accent)}
.callrow.clash{border-color:color-mix(in srgb,var(--bad) 55%,var(--line))}
.callrow.s-completed,.callrow.s-missed,.callrow.s-cancelled{opacity:.7}
.callt{grid-area:t;display:flex;flex-direction:column}
.callt b{font-size:14.5px;font-variant-numeric:tabular-nums}
.callt small{font-size:11.5px;color:var(--muted)}
.callbar{grid-area:b;align-self:stretch;border-radius:2px;background:var(--c)}
.callm{grid-area:m;display:flex;flex-direction:column;min-width:0}
.callm b{font-size:14.5px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.callm b small{font-weight:500;color:var(--muted)}
.callm>small{font-size:12.5px;color:var(--muted);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.callav{grid-area:av;display:flex;align-items:center}
.callav>*{margin-left:-6px;border:2px solid var(--surface);border-radius:50%}
.callav small{font-size:11px;color:var(--muted);border:0;margin-left:4px}
.calltags{grid-area:tags;display:flex;gap:6px;flex-wrap:wrap}
.calltags:empty{display:none}
.callist.compact .callrow{grid-template-columns:56px 4px minmax(0,1fr);grid-template-areas:'t b m' 't b tags'}
.callist.compact .callav{display:none}
.calgap{font-size:11.5px;color:var(--muted);padding:0 0 6px 76px;display:flex;align-items:center;gap:8px}
.calgap::after{content:'';flex:1;border-top:1px dashed var(--line)}
.calempty{padding:24px 0;text-align:center}
/* details */
.caldetail{position:sticky;top:76px;background:var(--surface);border:1px solid var(--line);border-radius:16px;padding:16px;display:flex;flex-direction:column;gap:12px;max-height:calc(100dvh - 100px);overflow-y:auto}
.caldh{display:flex;gap:10px;align-items:flex-start}
.caldh small{font-size:11.5px;font-weight:700;text-transform:uppercase;letter-spacing:.05em;color:var(--muted)}
.caldh h3{margin:0;font-size:18px;line-height:1.25}
.caldot{width:12px;height:12px;border-radius:4px;background:var(--c);margin-top:4px;flex:none}
.caldwhen{display:flex;gap:10px;align-items:flex-start;font-size:14px}
.caldwhen svg{margin-top:3px;color:var(--muted);flex:none}
.caldwhen>span{flex:1}
.caldwarn{display:flex;flex-direction:column;gap:3px;font-size:13px;padding:8px 10px;border-radius:10px;background:color-mix(in srgb,#F59E0B 14%,transparent)}
.caldwarn.bad{background:color-mix(in srgb,var(--bad) 10%,transparent)}
.caldwarn button{background:none;border:0;padding:0;font:inherit;text-align:left;color:var(--ink);text-decoration:underline;cursor:pointer}
.caldsec{display:flex;flex-direction:column;gap:6px;padding-top:10px;border-top:1px solid var(--line2);font-size:14px}
.caldsec>small{font-size:11.5px;font-weight:700;text-transform:uppercase;letter-spacing:.05em;color:var(--muted)}
.caldp{display:flex;align-items:center;gap:8px}
.caldplan{margin:0;padding-left:18px;font-size:13px;display:flex;flex-direction:column;gap:2px}
.caldact{display:flex;gap:8px;flex-wrap:wrap;padding-top:4px}
.calsheetback{position:fixed;inset:0;z-index:72;background:rgba(10,12,14,.45);display:flex;align-items:flex-end}
.calsheetback>div{width:100%}
.caldetail.sheet{position:static;border-radius:20px 20px 0 0;max-height:82dvh;padding-bottom:calc(16px + env(safe-area-inset-bottom));animation:calUp .22s cubic-bezier(.2,.8,.2,1)}
@keyframes calUp{from{transform:translateY(30px);opacity:0}to{transform:none;opacity:1}}
/* ---- polish */
.calhero{display:flex;align-items:center;justify-content:space-between;gap:16px;flex-wrap:wrap;padding:16px 20px;border-radius:18px;background:linear-gradient(120deg,#14181C 0%,#1E2730 55%,color-mix(in srgb,var(--accent) 40%,#14181C) 100%);color:#fff;box-shadow:0 18px 40px -26px rgba(0,0,0,.7)}
.calhero.live{background:linear-gradient(120deg,#431407,#9A3412 60%,var(--energy,#C2410C))}
.calheroL{display:flex;flex-direction:column;gap:8px;min-width:0;flex:1}
.calheroL>small{font-size:11.5px;font-weight:800;letter-spacing:.09em;text-transform:uppercase;color:#FDBA74}
.calheroT{display:flex;align-items:center;gap:12px;min-width:0}
.calheroT b{display:block;font-size:20px;line-height:1.2}
.calheroT span{font-size:13.5px;color:rgba(255,255,255,.78)}
.calheroT .callav{flex:none}
.calheroT .callav>*{border-color:#1E2730}
.calheroE{font-size:16px}
.calheroR{display:flex;gap:8px;flex-wrap:wrap}
.calhero .btn:not(.primary){background:rgba(255,255,255,.1);border-color:rgba(255,255,255,.22);color:#fff}
.calkpis{display:grid;grid-template-columns:repeat(auto-fit,minmax(180px,1fr));gap:10px}
.calkpi{display:flex;gap:12px;align-items:center;padding:12px 14px;background:var(--surface);border:1px solid var(--line);border-radius:14px}
.calkpii{width:38px;height:38px;border-radius:11px;display:grid;place-items:center;flex:none;background:color-mix(in srgb,var(--accent) 12%,transparent);color:var(--accent)}
.calkpi b{display:block;font-size:22px;line-height:1.1;font-variant-numeric:tabular-nums}
.calkpi span{font-size:12.5px;color:var(--muted)}
.calkpi small{display:block;font-size:11.5px;color:var(--muted);margin-top:2px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.calkpi.t-bad{border-color:color-mix(in srgb,var(--bad) 45%,var(--line));background:color-mix(in srgb,var(--bad) 6%,var(--surface))}
.calkpi.t-bad .calkpii{background:color-mix(in srgb,var(--bad) 14%,transparent);color:var(--bad)}
.calkpi.t-bad b{color:var(--bad)}
.calkpi.t-good .calkpii{background:color-mix(in srgb,var(--good) 14%,transparent);color:var(--good)}
.calkpi.t-warn .calkpii{background:color-mix(in srgb,#F59E0B 16%,transparent);color:#B45309}
.calkeys{font-size:11.5px;color:var(--muted);display:flex;align-items:center;gap:3px;margin-left:auto;margin-right:6px}
.calkeys kbd{font:inherit;font-size:10.5px;font-weight:700;padding:1px 5px;border-radius:5px;border:1px solid var(--line);background:var(--surface)}
@media (max-width:1000px){.calkeys{display:none}}
.calseg.sm button{padding:5px 10px;font-size:12.5px}
.callegend>span{display:inline-flex;align-items:center;gap:4px}
.calbody.withrail{grid-template-columns:minmax(0,1fr) 330px}
@media (max-width:1180px){.calbody.withrail{grid-template-columns:minmax(0,1fr)}}
.calrail{position:sticky;top:76px;max-height:calc(100dvh - 96px);overflow-y:auto;border-radius:16px}
.calrail .caldetail{position:static;max-height:none}
@media (max-width:1180px){.calrail{position:static;max-height:none}}
.calagenda{background:var(--surface);border:1px solid var(--line);border-radius:16px;padding:14px;display:flex;flex-direction:column;gap:16px}
.calagenda h3{margin:0 0 4px;font-size:15px;display:flex;align-items:baseline;gap:8px}
.calagenda h3 small{margin-left:auto;font-size:12px;font-weight:600;color:var(--muted)}
.calagenda h4{margin:10px 0 2px;font-size:11px;font-weight:800;text-transform:uppercase;letter-spacing:.06em;color:var(--muted)}
.agempty{font-size:13px;margin:4px 0}
.agrow{display:grid;grid-template-columns:58px 3px minmax(0,1fr) auto;gap:10px;align-items:center;width:100%;padding:8px 6px;border:0;border-radius:10px;background:none;color:var(--ink);font:inherit;text-align:left;cursor:pointer}
.agrow:hover{background:var(--line2)}
.agt b{display:block;font-size:13px;font-variant-numeric:tabular-nums}
.agt small{font-size:11px;color:var(--muted)}
.agbar{align-self:stretch;border-radius:2px;background:var(--c)}
.agm{min-width:0}
.agm b{display:flex;align-items:center;gap:4px;font-size:13.5px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.agm small{display:block;font-size:12px;color:var(--muted);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.agin{font-size:11px;font-weight:700;padding:2px 8px;border-radius:99px;background:color-mix(in srgb,var(--accent) 12%,transparent);color:var(--accent);white-space:nowrap}
.agin.live{background:var(--energy,#C2410C);color:#fff}
.agrow.clash{box-shadow:inset 0 0 0 1.5px color-mix(in srgb,var(--bad) 60%,transparent)}
/* month: lighter, easier to scan */
.calmonth{box-shadow:0 1px 2px rgba(0,0,0,.04)}
.calmd{min-height:122px;gap:3px;padding:6px 6px 8px;transition:background .15s}
.calmd.wkend{background:color-mix(in srgb,var(--line2) 30%,var(--surface))}
.calmd.out{background:color-mix(in srgb,var(--line2) 55%,var(--surface))}
.calmd.out>*{opacity:.6}
.calmdh{display:flex;align-items:center;gap:6px;min-height:24px}
.calmn{width:24px;height:24px;border-radius:50%;display:grid;place-items:center;font-size:12.5px}
.calmd.today .calmn{background:var(--accent);color:#fff}
.calmd.past .calmn{color:var(--muted)}
.calmd.today.past .calmn{color:#fff}
.calmc{margin-left:auto;font-size:11px;font-weight:700;color:var(--muted);font-variant-numeric:tabular-nums}
.calload{display:block;height:3px;border-radius:2px;background:var(--line2);overflow:hidden;margin:0 2px 2px}
.calload i{display:block;height:100%;background:color-mix(in srgb,var(--accent) 65%,transparent);border-radius:2px}
.calpill{display:flex;align-items:center;gap:5px;border-left:0;background:transparent;padding:2px 5px;line-height:1.35}
.calpill:hover{background:color-mix(in srgb,var(--c) 14%,transparent)}
.calpill.s-scheduled,.calpill.s-live{background:color-mix(in srgb,var(--c) 10%,transparent)}
.calpill span{font-weight:700;font-variant-numeric:tabular-nums}
.calpill svg{margin-left:auto;flex:none;color:var(--muted)}
.calpd{width:7px;height:7px;border-radius:50%;background:var(--c);flex:none}
.calpill.s-live .calpd{box-shadow:0 0 0 3px color-mix(in srgb,var(--c) 30%,transparent)}
.calpill.clash{outline:1.5px solid var(--bad);outline-offset:-1.5px;background:color-mix(in srgb,var(--bad) 8%,transparent)}
.calmd.past .calpill{opacity:.55}
.calmore{border:0;background:none;font:inherit;font-size:11.5px;color:var(--accent);font-weight:700;text-align:left;padding:1px 5px;cursor:pointer}
.calmore:hover{text-decoration:underline}
@media (max-width:760px){.calmd{min-height:60px}.calpill{padding:0;height:5px;border-radius:3px;background:var(--c)!important}.calpd,.calpill span,.calpill svg,.calmc,.calload{display:none}.calmore{font-size:10px;padding:0}}
/* ---- drag to move */
.calweek.dragging{user-select:none;-webkit-user-select:none;cursor:grabbing}
.calweek.dragging .calcol{cursor:grabbing}
.calblk.can{cursor:grab}
.calblk.dim,.calpill.dim{opacity:.32}
.calresize{position:absolute;left:0;right:0;bottom:0;height:8px;cursor:ns-resize;z-index:1}
.calresize::after{content:'';position:absolute;left:50%;bottom:2px;width:20px;height:3px;margin-left:-10px;border-radius:2px;background:var(--c);opacity:0;transition:opacity .15s}
.calblk:hover .calresize::after{opacity:.7}
.calcol.dropcol{background:color-mix(in srgb,var(--accent) 5%,transparent)}
.calghost{position:absolute;left:2px;right:2px;z-index:7;display:flex;flex-direction:column;gap:1px;padding:3px 8px;border:2px dashed var(--accent);border-radius:8px;background:color-mix(in srgb,var(--accent) 14%,var(--surface));color:var(--ink);pointer-events:none;overflow:hidden;box-shadow:0 10px 24px -14px rgba(0,0,0,.5)}
.calghost b{font-size:12px;font-variant-numeric:tabular-nums;white-space:nowrap}
.calghost small{font-size:11px;color:var(--muted);white-space:nowrap}
.calghost.bad{border-color:var(--bad);background:color-mix(in srgb,var(--bad) 10%,var(--surface))}
.calghost.bad small{color:var(--bad);font-weight:700}
.calghost.past{border-color:var(--muted);background:var(--line2)}
.calghost.pending{border-style:solid}
.calpill[draggable=true]{cursor:grab}
.calmd.dropover{box-shadow:inset 0 0 0 2px var(--accent);background:color-mix(in srgb,var(--accent) 9%,var(--surface))}
.calmd.dropno{box-shadow:inset 0 0 0 2px var(--line);cursor:not-allowed}
.calconfirm{position:fixed;left:50%;bottom:24px;transform:translateX(-50%);z-index:74;width:min(560px,calc(100vw - 24px));display:flex;flex-direction:column;gap:10px;padding:14px 16px;background:var(--surface);color:var(--ink);border:1px solid var(--line);border-radius:16px;box-shadow:0 26px 60px -22px rgba(0,0,0,.55);animation:calUp .2s cubic-bezier(.2,.8,.2,1)}
.calconfh{display:flex;gap:12px;align-items:flex-start}
.calconfh b{display:block;font-size:15px}
.calconfh span{font-size:13.5px}
.calconfh s{color:var(--muted)}
.calconfb{display:flex;justify-content:flex-end;gap:8px}
.calconfb kbd{font:inherit;font-size:10.5px;font-weight:700;padding:0 5px;margin-left:4px;border-radius:4px;background:rgba(0,0,0,.08)}
.calconfb .primary kbd{background:rgba(255,255,255,.2)}
/* ---- working hours */
.calhint{display:flex;align-items:center;gap:12px;flex-wrap:wrap;padding:12px 14px;border-radius:14px;border:1px dashed color-mix(in srgb,var(--accent) 45%,var(--line));background:color-mix(in srgb,var(--accent) 6%,var(--surface))}
.calhint>svg{color:var(--accent)}
.calhint>span{flex:1;min-width:200px;display:flex;flex-direction:column}
.calhint small{color:var(--muted);font-size:12.5px}
.calclosed{position:absolute;left:0;right:0;z-index:0;pointer-events:none;background:repeating-linear-gradient(135deg,color-mix(in srgb,var(--line) 55%,transparent) 0 1px,transparent 1px 8px),color-mix(in srgb,var(--line2) 55%,transparent)}
.calclosed.full{display:flex;align-items:flex-start;justify-content:center}
.calclosed em{position:sticky;top:8px;margin-top:10px;font-style:normal;font-size:11px;font-weight:700;letter-spacing:.04em;text-transform:uppercase;color:var(--muted);background:var(--surface);padding:2px 8px;border-radius:99px;border:1px solid var(--line)}
.calghost.out{border-color:#F59E0B;background:color-mix(in srgb,#F59E0B 12%,var(--surface))}
.calghost.out small{color:#B45309;font-weight:700}
.calmd.closed{background:repeating-linear-gradient(135deg,color-mix(in srgb,var(--line) 45%,transparent) 0 1px,transparent 1px 8px),var(--surface)}
.caloffl{margin-left:auto;font-size:10.5px;font-weight:800;text-transform:uppercase;letter-spacing:.04em;color:var(--muted);padding:1px 6px;border-radius:99px;background:var(--line2);max-width:60%;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.calmd.closed .calmc{display:none}
`;
