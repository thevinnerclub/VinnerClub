// Navin's Analytics overview for all clients: a headline, key figures with weekly trends, every client placed by
// attendance and frequency, the weekly trend against the period before, the training mix, when sessions happen,
// and a client table. Hovering a client lights it on the chart, in the side list and in the table.
import { sessionPlan } from '../data';
import { useMemo, useState, type CSSProperties, type ReactNode } from 'react';
import { Bar, CartesianGrid, Cell, ComposedChart, Line, Pie, PieChart, ReferenceLine, ResponsiveContainer, Scatter, ScatterChart, Tooltip, XAxis, YAxis } from 'recharts';
import type { Client, Session } from '../data';
import { rateTone, statsFor, weekly } from '../metrics';
import { streakFor, weeklyGoal } from '../streak';
import { useStore } from '../store';
import { Avatar, fmtDay, Icon, inr } from '../ui';
import { Delta } from './Delta';
import { Arrange, type Block } from './Arrange';

const DAY = 864e5;
const TARGET = 85;
type Tone = 'good' | 'warn' | 'bad';
const TONE_COLOR: Record<Tone, string> = { good: '#1E7B34', warn: '#BF8700', bad: '#B42318' };
const TONE_WORD: Record<Tone, string> = { good: 'On track', warn: 'Watch', bad: 'Needs a nudge' };
const WD = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const WD_LONG = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
const SLOTS = [
    [0, 9, '6 am', 'early mornings', 'Early', 'before 9 am'],
    [9, 12, '9 am', 'late mornings', 'Morning', '9 am to 12'],
    [12, 15, '12 pm', 'early afternoons', 'Midday', '12 to 3 pm'],
    [15, 18, '3 pm', 'late afternoons', 'Afternoon', '3 to 6 pm'],
    [18, 21, '6 pm', 'evenings', 'Evening', '6 to 9 pm'],
    [21, 24, '9 pm', 'late evenings', 'Late', 'after 9 pm'],
] as const;
const hm = (m: number) => (m >= 60 ? `${Math.floor(m / 60)} h ${m % 60 ? `${m % 60} m` : ''}`.trim() : `${m} m`);
const first = (n: string) => n.split(' ')[0];

/** Small trend line for a card or a table row. */
const Spark = ({ data, color, className = 'aaspark', label }: { data: number[]; color: string; className?: string; label?: string }) => {
    if (data.length < 2) return null;
    const max = Math.max(...data, 1);
    const pts = data.map((v, i) => [(i * 100) / (data.length - 1), 28 - (v / max) * 24]);
    const line = `M${pts.map((p) => p.map((n) => n.toFixed(1)).join(',')).join(' L')}`;
    return (
        <svg viewBox="0 0 100 30" preserveAspectRatio="none" className={className} role={label ? 'img' : undefined} aria-label={label} aria-hidden={label ? undefined : true}>
            <path d={`${line} L100,30 L0,30 Z`} fill={color} opacity={0.16} />
            <path d={line} fill="none" stroke={color} strokeWidth={2} vectorEffect="non-scaling-stroke" strokeLinejoin="round" strokeLinecap="round" />
        </svg>
    );
};

interface Row {
    c: Client;
    attended: number;
    booked: number;
    rate: number;
    minutes: number;
    calories: number;
    perWeek: number;
    goal: number;
    weeks: number[];
    lastDays: number | null;
    due: number;
    overdue: boolean;
    streak: number;
    tone: Tone;
    reasons: string[];
}

type SortKey = 'attention' | 'name' | 'sessions' | 'rate' | 'hours' | 'last';

export const AdminAnalytics = ({
    range,
    weeks,
    rangeLabel,
    controls,
    onPick,
    extra,
}: {
    range: number;
    weeks: number;
    rangeLabel: string;
    controls: ReactNode;
    onPick: (clientId: string) => void;
    /** More sections from the page (calendar, logs); first ones go above the overview by default. */
    extra?: Array<Block & { first?: boolean }>;
}) => {
    const [arranging, setArranging] = useState(false);
    const { state, colors } = useStore();
    const [hot, setHot] = useState<string | null>(null);
    const [sort, setSort] = useState<SortKey>('attention');
    const now = Date.now();
    const from = now - range * DAY;
    const prevFrom = now - 2 * range * DAY;

    const m = useMemo(() => {
        const all = state.sessions;
        const st = statsFor(all, from, now);
        const pv = statsFor(all, prevFrom, from);
        const wk = weekly(all, weeks, now);
        const ghost = weekly(all, weeks * 2, now).slice(0, weeks);
        const series = wk.map((w, i) => ({ ...w, prev: ghost[i]?.attended ?? 0, hours: Math.round((w.minutes / 60) * 10) / 10 }));

        // Revenue collected, by the date it was paid
        const paidIn = (a: number, b: number) => state.invoices.filter((i) => i.paidOn && new Date(`${i.paidOn}T12:00:00`).getTime() >= a && new Date(`${i.paidOn}T12:00:00`).getTime() < b);
        const rev = paidIn(from, now + DAY).reduce((a, i) => a + i.amount, 0);
        const revPrev = paidIn(prevFrom, from).reduce((a, i) => a + i.amount, 0);
        const d0 = new Date(now);
        d0.setHours(0, 0, 0, 0);
        const monday = d0.getTime() - ((d0.getDay() + 6) % 7) * DAY;
        const revWeeks = Array.from({ length: weeks }, (_, k) => {
            const a = monday - (weeks - 1 - k) * 7 * DAY;
            return paidIn(a, a + 7 * DAY).reduce((x, i) => x + i.amount, 0);
        });
        const due = state.invoices.filter((i) => i.status !== 'paid').reduce((a, i) => a + i.amount, 0);

        const rows: Row[] = state.clients.map((c) => {
            const cs = all.filter((s) => s.clientId === c.id);
            const x = statsFor(cs, from, now);
            const last = cs.filter((s) => s.status === 'completed').sort((a, b) => b.start.localeCompare(a.start))[0];
            const lastDays = last ? Math.max(0, Math.floor((now - new Date(last.start).getTime()) / DAY)) : null;
            const open = state.invoices.filter((i) => i.clientId === c.id && i.status !== 'paid');
            const overdue = open.some((i) => i.status === 'overdue' || now > new Date(`${i.due}T23:59:59`).getTime());
            const reasons: string[] = [];
            if (x.booked && x.rate < 70) reasons.push(`${x.rate}% attendance`);
            else if (x.booked && x.rate < TARGET) reasons.push(`${x.rate}% attendance, under ${TARGET}%`);
            if (lastDays === null) reasons.push('No sessions yet');
            else if (lastDays > 10) reasons.push(`No session in ${lastDays} days`);
            if (overdue) reasons.push('Payment overdue');
            const tone: Tone =
                (x.booked && x.rate < 70) || lastDays === null || lastDays > 14 ? 'bad' : reasons.length || !x.booked ? 'warn' : 'good';
            return {
                c,
                attended: x.attended,
                booked: x.booked,
                rate: x.rate,
                minutes: x.minutes,
                calories: x.calories,
                perWeek: Math.round((x.attended / (range / 7)) * 10) / 10,
                goal: weeklyGoal(c),
                weeks: weekly(cs, weeks, now).map((w) => w.attended),
                lastDays,
                due: open.reduce((a, i) => a + i.amount, 0),
                overdue,
                streak: streakFor(state, c.id).weeks,
                tone,
                reasons,
            };
        });
        const activeNow = rows.filter((r) => r.attended > 0).length;
        const activePrev = state.clients.filter((c) => statsFor(all.filter((s) => s.clientId === c.id), prevFrom, from).attended > 0).length;

        // Training mix by focus
        const done = all.filter((s) => s.status === 'completed' && new Date(s.start).getTime() >= from && new Date(s.start).getTime() <= now);
        const mixMap = new Map<string, { minutes: number; sessions: number }>();
        done.forEach((s) => {
            const f = sessionPlan(state, s)?.focus ?? 'Other';
            const v = mixMap.get(f) ?? { minutes: 0, sessions: 0 };
            v.minutes += s.minutesAttended ?? 0;
            v.sessions += 1;
            mixMap.set(f, v);
        });
        const mix = [...mixMap.entries()].map(([name, v]) => ({ name, ...v })).sort((a, b) => b.minutes - a.minutes);

        // When sessions happen: weekday by time of day
        const heat = WD.map(() => SLOTS.map(() => 0));
        done.forEach((s) => {
            const d = new Date(s.start);
            const h = d.getHours();
            const si = SLOTS.findIndex(([a, b]) => h >= a && h < b);
            heat[(d.getDay() + 6) % 7][si < 0 ? 0 : si] += 1;
        });
        let peak = { d: 0, s: 0, n: 0 };
        heat.forEach((row, d) => row.forEach((n, s) => n > peak.n && (peak = { d, s, n })));
        const dayTotals = heat.map((r) => r.reduce((a, b) => a + b, 0));

        return { st, pv, series, rev, revPrev, revWeeks, due, rows, activeNow, activePrev, mix, heat, peak, dayTotals, doneCount: done.length };
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [state.sessions, state.invoices, state.clients, state.templates, range, weeks]);

    const { st, pv, series, rows } = m;
    const n = rows.length;
    const change = pv.attended ? Math.round(((st.attended - pv.attended) / pv.attended) * 100) : null;
    const vs = `vs the ${range} days before`;
    const lower = rangeLabel.charAt(0).toLowerCase() + rangeLabel.slice(1);
    const headline = `${st.attended} ${st.attended === 1 ? 'session' : 'sessions'} coached in the ${lower}${
        change === null ? '' : change === 0 ? ', the same as the period before' : `, ${change > 0 ? 'up' : 'down'} ${Math.abs(change)}% on the period before`
    }`;
    const rateTone0 = st.booked ? rateTone(st.rate) : 'warn';

    // Client field
    const placed = rows.filter((r) => r.booked > 0);
    const unplaced = rows.filter((r) => r.booked === 0);
    const maxMin = Math.max(1, ...placed.map((r) => r.minutes));
    const lo = Math.max(0, Math.min(60, Math.floor((Math.min(100, ...placed.map((r) => r.rate)) - 8) / 10) * 10));
    const avgGoal = n ? Math.round((rows.reduce((a, r) => a + r.goal, 0) / n) * 10) / 10 : 0;
    const yMax = Math.max(avgGoal + 1, ...placed.map((r) => r.perWeek + 0.6));
    const field = placed.map((r) => ({ id: r.c.id, name: first(r.c.name), x: r.rate, y: r.perWeek, z: r.minutes, tone: r.tone }));
    const onTrack = rows.filter((r) => r.tone === 'good');
    const nudge = rows.filter((r) => r.tone !== 'good').sort((a, b) => (a.tone === b.tone ? a.rate - b.rate : a.tone === 'bad' ? -1 : 1));
    const best = [...placed].sort((a, b) => b.rate - a.rate || b.attended - a.attended)[0];
    const most = [...rows].sort((a, b) => b.minutes - a.minutes)[0];

    const dot = (p: { cx?: number; cy?: number; payload?: (typeof field)[number] }) => {
        const { cx = 0, cy = 0, payload } = p;
        if (!payload) return <g />;
        const r = 9 + 17 * Math.sqrt(payload.z / maxMin);
        const on = !hot || hot === payload.id;
        return (
            <g
                className="aabub"
                style={{ opacity: on ? 1 : 0.22 }}
                onMouseEnter={() => setHot(payload.id)}
                onMouseLeave={() => setHot(null)}
                onClick={() => onPick(payload.id)}
            >
                <circle cx={cx} cy={cy} r={r + (hot === payload.id ? 3 : 0)} fill={TONE_COLOR[payload.tone]} stroke="#fff" strokeWidth={2.5} />
                <text x={cx} y={cy - r - 7} textAnchor="middle" fontSize={12.5} fontWeight={750} fill="#1F2328">
                    {payload.name}
                </text>
            </g>
        );
    };
    const FieldTip = (p: { active?: boolean; payload?: Array<{ payload: (typeof field)[number] }> }) => {
        const d = p.active && p.payload?.[0]?.payload;
        if (!d) return null;
        const r = rows.find((x) => x.c.id === d.id);
        return (
            <div className="aatip">
                <b>{r?.c.name}</b>
                <span>
                    <i style={{ background: TONE_COLOR[d.tone] }} /> {TONE_WORD[d.tone]}
                </span>
                <span>
                    {d.x}% attendance · {d.y} sessions a week
                </span>
                <span>
                    {hm(d.z)} trained · goal {r?.goal} a week
                </span>
                {r && r.reasons.length > 0 && <small>{r.reasons.join(' · ')}</small>}
                <small>Click to open {d.name}</small>
            </div>
        );
    };

    // Mix colours, one per focus everywhere on the page
    const MIX: Record<string, string> = { Strength: '#1F2328', Conditioning: colors.accent, 'Cross training': '#8250DF', Mobility: '#0969DA', Other: '#8C959F' };
    const mixTotal = m.mix.reduce((a, x) => a + x.minutes, 0);
    const heatMax = Math.max(1, ...m.heat.flat());
    const slotTotals = SLOTS.map((_, si) => m.heat.reduce((a, row) => a + row[si], 0));
    const slotMax = Math.max(1, ...slotTotals);
    const dayMax = Math.max(1, ...m.dayTotals);
    const busyDay = m.dayTotals.indexOf(Math.max(...m.dayTotals));
    const busySlot = slotTotals.indexOf(Math.max(...slotTotals));
    const quietDay = m.dayTotals.indexOf(Math.min(...m.dayTotals));

    const sorted = useMemo(() => {
        const rank: Record<Tone, number> = { bad: 0, warn: 1, good: 2 };
        const list = [...rows];
        const by: Record<SortKey, (a: Row, b: Row) => number> = {
            attention: (a, b) => rank[a.tone] - rank[b.tone] || a.rate - b.rate,
            name: (a, b) => a.c.name.localeCompare(b.c.name),
            sessions: (a, b) => b.attended - a.attended,
            rate: (a, b) => b.rate - a.rate,
            hours: (a, b) => b.minutes - a.minutes,
            last: (a, b) => (a.lastDays ?? 1e9) - (b.lastDays ?? 1e9),
        };
        return list.sort(by[sort]);
    }, [rows, sort]);
    const th = (k: SortKey, label: string, right = false) => (
        <th className={right ? 'right' : undefined} aria-sort={sort === k ? 'descending' : 'none'}>
            <button className={`aasort${sort === k ? ' on' : ''}`} onClick={() => setSort(k)}>
                {label}
                {sort === k && <Icon name="trenddown" size={12} />}
            </button>
        </th>
    );
    const keyed = (id: string, base: string) => ({
        'data-key': id,
        onMouseEnter: () => setHot(id),
        onMouseLeave: () => setHot(null),
        className: `${base}${hot && hot !== id ? ' dim' : hot === id ? ' lit' : ''}`,
    });

    const own: Block[] = [
        { id: 'kpis', label: 'Key figures', node: (
            <>
            <div className="aakpis">
                <div className="aak hero" style={{ '--i': 0 } as CSSProperties}>
                    <div className="l">Sessions attended</div>
                    <div className="aaherorow">
                        <div className="v num">{st.attended}</div>
                        <Delta now={st.attended} prev={pv.attended} label={vs} />
                    </div>
                    <div className="ctx">
                        {st.missed} missed · {hm(st.minutes)} coached · {st.calories.toLocaleString('en-IN')} kcal
                    </div>
                    <Spark data={series.map((s) => s.attended)} color={colors.energy} label={`Sessions per week: ${series.map((s) => s.attended).join(', ')}`} />
                </div>
                <div className="aak" style={{ '--i': 1 } as CSSProperties}>
                    <div className="l">
                        <i className="aadot" style={{ background: TONE_COLOR[rateTone0] }} /> Attendance rate
                    </div>
                    <div className="v num" style={{ color: TONE_COLOR[rateTone0] }}>
                        {st.booked ? `${st.rate}%` : 'None'}
                    </div>
                    {st.booked > 0 && pv.booked > 0 && <Delta now={st.rate} prev={pv.rate} label={vs} points />}
                    <div className="aabar" aria-label={`${st.rate}% against a ${TARGET}% target`}>
                        <i style={{ width: `${st.rate}%`, background: TONE_COLOR[rateTone0] }} />
                        <b style={{ left: `${TARGET}%` }} title={`Target ${TARGET}%`} />
                    </div>
                    <div className="ctx">
                        {TONE_WORD[rateTone0]} · target {TARGET}%
                    </div>
                </div>
                <div className="aak" style={{ '--i': 2 } as CSSProperties}>
                    <div className="l">Hours coached</div>
                    <div className="v num">{hm(st.minutes)}</div>
                    <Delta now={st.minutes} prev={pv.minutes} label={vs} />
                    <Spark data={series.map((s) => s.minutes)} color={colors.accent} />
                </div>
                <div className="aak" style={{ '--i': 3 } as CSSProperties}>
                    <div className="l">Active clients</div>
                    <div className="v num">
                        {m.activeNow}
                        <small>/{n}</small>
                    </div>
                    <Delta now={m.activeNow} prev={m.activePrev} label={vs} />
                    <div className="aabar">
                        <i style={{ width: `${n ? (m.activeNow / n) * 100 : 0}%`, background: colors.accent }} />
                    </div>
                    <div className="ctx">Trained at least once</div>
                </div>
                <div className="aak" style={{ '--i': 4 } as CSSProperties}>
                    <div className="l">Revenue collected</div>
                    <div className="v num">{inr(m.rev)}</div>
                    <Delta now={m.rev} prev={m.revPrev} label={vs} />
                    <Spark data={m.revWeeks} color="#1E7B34" />
                    <div className="ctx">{m.due ? `${inr(m.due)} still to collect` : 'Nothing outstanding'}</div>
                </div>
            </div>

            </>
        ) },
        { id: 'clients', label: 'Clients by attendance', node: (
            <>
            <section className="aalead">
                <div className="card aacard aafield">
                    <div className="aacardhead">
                        <div>
                            <h3>Every client by attendance and frequency</h3>
                            <span className="muted">Bubble size is hours trained in the {lower}. Click a client to open them.</span>
                        </div>
                        <div className="aalegend" aria-hidden>
                            {(['good', 'warn', 'bad'] as Tone[]).map((t) => (
                                <span key={t}>
                                    <i style={{ background: TONE_COLOR[t] }} /> {TONE_WORD[t]}
                                </span>
                            ))}
                        </div>
                    </div>
                    {placed.length ? (
                        <div className="aafieldplot" role="img" aria-label={`Clients by attendance rate and sessions per week. ${field.map((f) => `${f.name}: ${f.x}%, ${f.y} a week`).join('; ')}`}>
                            <span className="aaq tr">Thriving</span>
                            <span className="aaq bl">Needs a nudge</span>
                            <ResponsiveContainer width="100%" height="100%">
                                <ScatterChart margin={{ top: 34, right: 26, bottom: 18, left: 0 }}>
                                    <CartesianGrid stroke="#ECE8DF" />
                                    <XAxis
                                        type="number"
                                        dataKey="x"
                                        domain={[lo, 100]}
                                        tickFormatter={(v) => `${v}%`}
                                        tick={{ fontSize: 12, fill: '#57606A' }}
                                        tickLine={false}
                                        axisLine={{ stroke: '#DAD6CC' }}
                                        label={{ value: 'Attendance rate', position: 'insideBottom', offset: -10, fontSize: 12, fill: '#57606A' }}
                                    />
                                    <YAxis
                                        type="number"
                                        dataKey="y"
                                        domain={[0, Math.ceil(yMax)]}
                                        allowDecimals={false}
                                        tick={{ fontSize: 12, fill: '#57606A' }}
                                        tickLine={false}
                                        axisLine={false}
                                        width={44}
                                        label={{ value: 'Sessions a week', angle: -90, position: 'insideLeft', offset: 12, fontSize: 12, fill: '#57606A' }}
                                    />
                                    <ReferenceLine x={TARGET} stroke="#1E7B34" strokeDasharray="5 4" label={{ value: `Target ${TARGET}%`, position: 'top', fontSize: 11, fill: '#1E7B34' }} />
                                    {avgGoal > 0 && (
                                        <ReferenceLine y={avgGoal} stroke="#8C959F" strokeDasharray="3 4" label={{ value: `Avg goal ${avgGoal} a week`, position: 'insideTopLeft', fontSize: 11, fill: '#57606A' }} />
                                    )}
                                    <Tooltip content={(p: unknown) => <FieldTip {...(p as Parameters<typeof FieldTip>[0])} />} cursor={false} />
                                    <Scatter data={field} shape={((p: unknown) => dot(p as Parameters<typeof dot>[0])) as never} isAnimationActive={false} />
                                </ScatterChart>
                            </ResponsiveContainer>
                        </div>
                    ) : (
                        <div className="empty">No sessions were booked in the {lower}.</div>
                    )}
                </div>

                <aside className="card aacard aaside">
                    <div className="aaonrack">
                        <b className="num">
                            {onTrack.length}
                            <small> of {n}</small>
                        </b>
                        <span>clients on track</span>
                    </div>
                    <div className="aatrack" aria-hidden>
                        {(['good', 'warn', 'bad'] as Tone[]).map((t) => {
                            const k = rows.filter((r) => r.tone === t).length;
                            return k ? <i key={t} style={{ flex: k, background: TONE_COLOR[t] }} title={`${k} ${TONE_WORD[t]}`} /> : null;
                        })}
                    </div>
                    {best && (
                        <button {...keyed(best.c.id, 'aaside-row')} onClick={() => onPick(best.c.id)}>
                            <span className="aaside-k">
                                <Icon name="award" size={14} /> Most consistent
                            </span>
                            <span className="aaside-v">
                                <Avatar name={best.c.name} size={24} /> <b>{best.c.name}</b>
                                <em className="num">{best.rate}%</em>
                            </span>
                        </button>
                    )}
                    {most && most.minutes > 0 && (
                        <button {...keyed(most.c.id, 'aaside-row')} onClick={() => onPick(most.c.id)}>
                            <span className="aaside-k">
                                <Icon name="clock" size={14} /> Most hours trained
                            </span>
                            <span className="aaside-v">
                                <Avatar name={most.c.name} size={24} /> <b>{most.c.name}</b>
                                <em className="num">{hm(most.minutes)}</em>
                            </span>
                        </button>
                    )}
                    <div className="aaside-h">
                        <Icon name="flame" size={14} /> Needs a nudge
                    </div>
                    {nudge.length ? (
                        nudge.slice(0, 5).map((r) => (
                            <button key={r.c.id} {...keyed(r.c.id, 'aaside-row')} onClick={() => onPick(r.c.id)}>
                                <span className="aaside-v">
                                    <i className="aadot" style={{ background: TONE_COLOR[r.tone] }} />
                                    <b>{r.c.name}</b>
                                    <em>{TONE_WORD[r.tone]}</em>
                                </span>
                                <span className="aareason">{r.reasons.join(' · ') || 'Fewer sessions than planned'}</span>
                            </button>
                        ))
                    ) : (
                        <div className="aaside-ok">
                            <Icon name="check" size={15} /> Everyone is on track in the {lower}.
                        </div>
                    )}
                    {nudge.length > 0 && onTrack.length > 0 && <div className="aarest">The other {onTrack.length} {onTrack.length === 1 ? 'client is' : 'clients are'} on track.</div>}
                    {unplaced.length > 0 && <div className="aarest">No sessions booked: {unplaced.map((r) => first(r.c.name)).join(', ')}.</div>}
                </aside>
            </section>

            </>
        ) },
        { id: 'trend', label: 'Weekly sessions and training mix', node: (
            <>
            <section className="aarow">
                <div className="card aacard">
                    <div className="aacardhead">
                        <div>
                            <h3>Sessions each week</h3>
                            <span className="muted">The dashed line is the same week in the period before</span>
                        </div>
                    </div>
                    <div className="aatrend">
                        <ResponsiveContainer width="100%" height="100%">
                            <ComposedChart data={series} margin={{ top: 8, right: 10, left: -14, bottom: 0 }}>
                                <CartesianGrid stroke="#ECE8DF" vertical={false} />
                                <XAxis dataKey="week" tick={{ fontSize: 12, fill: '#57606A' }} tickLine={false} axisLine={{ stroke: '#DAD6CC' }} />
                                <YAxis allowDecimals={false} tick={{ fontSize: 12, fill: '#57606A' }} tickLine={false} axisLine={false} />
                                <Tooltip
                                    cursor={{ fill: 'rgba(31,35,40,.05)' }}
                                    contentStyle={{ borderRadius: 10, border: '1px solid #DAD6CC', fontSize: 13, boxShadow: '0 10px 24px -12px rgba(0,0,0,.25)' }}
                                    formatter={(v, name) => [String(v), String(name)]}
                                    labelFormatter={(l) => `Week of ${l}`}
                                />
                                <Bar dataKey="attended" name="Attended" stackId="a" fill={colors.accent} radius={[0, 0, 0, 0]} maxBarSize={38} />
                                <Bar dataKey="missed" name="Missed" stackId="a" fill="#F0B6AA" radius={[5, 5, 0, 0]} maxBarSize={38} />
                                <Line dataKey="prev" name="Period before" stroke="#8C959F" strokeWidth={2} strokeDasharray="5 4" dot={false} type="linear" />
                            </ComposedChart>
                        </ResponsiveContainer>
                    </div>
                    <div className="aalegend sm" aria-hidden>
                        <span>
                            <i style={{ background: colors.accent }} /> Attended
                        </span>
                        <span>
                            <i style={{ background: '#F0B6AA' }} /> Missed
                        </span>
                        <span>
                            <i className="ghost" /> Period before
                        </span>
                    </div>
                </div>

                <div className="card aacard">
                    <div className="aacardhead">
                        <div>
                            <h3>Training mix</h3>
                            <span className="muted">Minutes trained by focus</span>
                        </div>
                    </div>
                    {m.mix.length ? (
                        <div className="aamix">
                            <div className="aadonut">
                                <ResponsiveContainer width="100%" height="100%">
                                    <PieChart>
                                        <Pie data={m.mix} dataKey="minutes" nameKey="name" innerRadius="62%" outerRadius="94%" paddingAngle={2} stroke="none" isAnimationActive={false}>
                                            {m.mix.map((x) => (
                                                <Cell key={x.name} fill={MIX[x.name] ?? MIX.Other} />
                                            ))}
                                        </Pie>
                                    </PieChart>
                                </ResponsiveContainer>
                                <div className="aadonutc">
                                    <b className="num">{Math.round(mixTotal / 60)} h</b>
                                    <span>{m.doneCount} sessions</span>
                                </div>
                            </div>
                            <div className="aamixrows">
                                {m.mix.map((x) => (
                                    <div key={x.name} className="aamixrow">
                                        <i style={{ background: MIX[x.name] ?? MIX.Other }} />
                                        <span>{x.name}</span>
                                        <b className="num">{Math.round((x.minutes / mixTotal) * 100)}%</b>
                                        <small className="num">
                                            {hm(x.minutes)} · {x.sessions}
                                        </small>
                                    </div>
                                ))}
                            </div>
                        </div>
                    ) : (
                        <div className="empty">No completed sessions in the {lower}.</div>
                    )}
                </div>
            </section>

            </>
        ) },
        { id: 'when', label: 'When sessions happen', node: (
            <>
            <section className="card aacard aaheatcard">
                <div className="aacardhead">
                    <div>
                        <span className="aakick">When sessions happen</span>
                        <h3>
                            {m.peak.n
                                ? `${WD_LONG[m.peak.d]} ${SLOTS[m.peak.s][3]} are the busiest, with ${m.peak.n} ${m.peak.n === 1 ? 'session' : 'sessions'}`
                                : 'No sessions attended in this period'}
                        </h3>
                        <span className="muted">Sessions attended in the {lower}, by day and time of day</span>
                    </div>
                </div>
                <div className="aawhen">
                    <div className="aaheatwrap">
                        <div className="aaheat" role="table" aria-label="Sessions attended by weekday and time of day">
                            <div className="aahrow" role="row">
                                <span className="aahc" />
                                {SLOTS.map((sl) => (
                                    <span key={sl[2]} className="aahc top" role="columnheader">
                                        <b>{sl[4]}</b>
                                        <small>{sl[5]}</small>
                                    </span>
                                ))}
                                <span className="aahc top" role="columnheader">
                                    <b>Total</b>
                                </span>
                            </div>
                            {WD.map((d, di) => (
                                <div key={d} className="aahrow" role="row">
                                    <span className={`aahc aaday${di === busyDay ? ' hot' : ''}`} role="rowheader">
                                        {d}
                                    </span>
                                    {m.heat[di].map((v, si) => {
                                        const a2 = v / heatMax;
                                        const isPeak = m.peak.n > 0 && di === m.peak.d && si === m.peak.s;
                                        return (
                                            <span
                                                key={si}
                                                role="cell"
                                                className={`aacell${v ? '' : ' zero'}${isPeak ? ' peak' : ''}`}
                                                style={v ? ({ background: `rgba(var(--accent-rgb), ${(0.14 + a2 * 0.86).toFixed(2)})`, color: a2 > 0.45 ? '#fff' : 'var(--ink)' } as CSSProperties) : undefined}
                                                title={`${WD_LONG[di]}, ${SLOTS[si][4].toLowerCase()} (${SLOTS[si][5]}): ${v} ${v === 1 ? 'session' : 'sessions'}`}
                                            >
                                                {v || ''}
                                            </span>
                                        );
                                    })}
                                    <span className="aatot" role="cell" aria-label={`${m.dayTotals[di]} sessions`}>
                                        <i style={{ width: `${Math.max(4, (m.dayTotals[di] / dayMax) * 56)}px` }} />
                                        <b className="num">{m.dayTotals[di]}</b>
                                    </span>
                                </div>
                            ))}
                            <div className="aahrow" role="row">
                                <span className="aahc aaday" />
                                {slotTotals.map((v, si) => (
                                    <span key={si} className="aacoltot" role="cell" aria-label={`${v} sessions`}>
                                        <i style={{ height: `${(v / slotMax) * 100}%` }} />
                                        <b className="num">{v}</b>
                                    </span>
                                ))}
                                <span />
                            </div>
                        </div>
                        <div className="aaramp" aria-hidden>
                            <span>Fewer</span>
                            <i />
                            <span>More sessions</span>
                        </div>
                    </div>
                    <div className="aawhenside">
                        <div className="aawstat">
                            <span>Busiest day</span>
                            <b>{m.doneCount ? WD_LONG[busyDay] : 'None yet'}</b>
                            <small>{m.dayTotals[busyDay]} sessions</small>
                        </div>
                        <div className="aawstat">
                            <span>Busiest time</span>
                            <b>{m.doneCount ? SLOTS[busySlot][4] : 'None yet'}</b>
                            <small>{SLOTS[busySlot][5]}</small>
                            <small>{m.doneCount ? Math.round((slotTotals[busySlot] / m.doneCount) * 100) : 0}% of sessions</small>
                        </div>
                        <div className="aawstat">
                            <span>Quietest day</span>
                            <b>{WD_LONG[quietDay]}</b>
                            <small>{m.dayTotals[quietDay]} sessions</small>
                        </div>
                        <div className="aawstat">
                            <span>Weekends</span>
                            <b className="num">{m.doneCount ? Math.round(((m.dayTotals[5] + m.dayTotals[6]) / m.doneCount) * 100) : 0}%</b>
                            <small>of all sessions</small>
                        </div>
                    </div>
                </div>
            </section>

            </>
        ) },
        { id: 'table', label: 'Client table', node: (
            <>
            <section className="section">
                <div className="sechead">
                    <h2>Clients in the {lower}</h2>
                    <span className="muted" style={{ fontSize: 13 }}>
                        Sorted by {sort === 'attention' ? 'who needs attention first' : sort === 'last' ? 'last session' : sort}. Click a row to open the client.
                    </span>
                </div>
                <div className="tablewrap">
                    <table className="fit aatable">
                        <thead>
                            <tr>
                                {th('name', 'Client')}
                                {th('sessions', 'Sessions')}
                                {th('rate', 'Attendance')}
                                {th('hours', 'Hours', true)}
                                <th>Streak</th>
                                {th('last', 'Last session')}
                                <th className="right">To collect</th>
                                {th('attention', 'Status')}
                            </tr>
                        </thead>
                        <tbody>
                            {sorted.map((r) => (
                                <tr key={r.c.id} {...keyed(r.c.id, 'click')} onClick={() => onPick(r.c.id)}>
                                    <td>
                                        <div className="row" style={{ flexWrap: 'nowrap', gap: 10 }}>
                                            <Avatar name={r.c.name} size={30} />
                                            <div style={{ minWidth: 0 }}>
                                                <b>{r.c.name}</b>
                                                <div className="muted" style={{ fontSize: 12 }}>
                                                    {r.c.plan}
                                                </div>
                                            </div>
                                        </div>
                                    </td>
                                    <td>
                                        <div className="aasess">
                                            <b className="num">{r.attended}</b>
                                            <Spark data={r.weeks} color={colors.accent} className="aaspark sm" label={`${first(r.c.name)} sessions per week: ${r.weeks.join(', ')}`} />
                                        </div>
                                    </td>
                                    <td>
                                        {r.booked ? (
                                            <div className="aarate">
                                                <span className="aabar sm">
                                                    <i style={{ width: `${r.rate}%`, background: TONE_COLOR[rateTone(r.rate)] }} />
                                                    <b style={{ left: `${TARGET}%` }} />
                                                </span>
                                                <em className="num">{r.rate}%</em>
                                            </div>
                                        ) : (
                                            <span className="muted">None booked</span>
                                        )}
                                    </td>
                                    <td className="num right">{hm(r.minutes)}</td>
                                    <td>{r.streak > 0 ? <span className="aastreak"><Icon name="flame" size={13} /> {r.streak} wk</span> : <span className="muted">0</span>}</td>
                                    <td className="num">{r.lastDays === null ? <span className="muted">Never</span> : r.lastDays === 0 ? 'Today' : r.lastDays === 1 ? 'Yesterday' : `${r.lastDays} days ago`}</td>
                                    <td className="num right" style={{ color: r.overdue ? 'var(--bad)' : undefined }}>
                                        {r.due ? inr(r.due) : <span className="muted">Paid up</span>}
                                    </td>
                                    <td>
                                        <span className="aastatus" title={r.reasons.join(' · ')}>
                                            <i className="aadot" style={{ background: TONE_COLOR[r.tone] }} /> {TONE_WORD[r.tone]}
                                        </span>
                                    </td>
                                </tr>
                            ))}
                        </tbody>
                    </table>
                </div>
            </section>
            </>
        ) },
    ];
    const ext = extra ?? [];
    const all: Block[] = [...ext.filter((b) => b.first), ...own, ...ext.filter((b) => !b.first)];
    return (
        <div className="aa">
            <div className="aahead">
                <div className="aaclaim">
                    <span className="aakick">Coaching overview · all clients</span>
                    <h2>{headline}</h2>
                    <p>
                        {st.booked ? `${st.rate}% attendance` : 'No sessions booked'} across {m.activeNow} active {m.activeNow === 1 ? 'client' : 'clients'}
                        {nudge.length ? `. ${nudge.length} ${nudge.length === 1 ? 'needs' : 'need'} a nudge.` : '. Everyone is on track.'}
                    </p>
                </div>
                <div className="aactl">
                    {controls}
                    <button className={`btn${arranging ? ' primary' : ''}`} aria-pressed={arranging} onClick={() => setArranging((a) => !a)}>
                        <Icon name="grid" size={15} /> {arranging ? 'Done' : 'Arrange'}
                    </button>
                </div>
            </div>

            <Arrange storageKey="hybrix-analytics-layout" blocks={all} editing={arranging} onDone={() => setArranging(false)} />
        </div>
    );
};
