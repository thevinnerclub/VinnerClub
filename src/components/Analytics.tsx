import { sessionPlan } from '../data';
import { useMemo, useState } from 'react';
import { MyAchievements } from './AchievementShare';
import { Arrange } from './Arrange';
import { useClientLayout } from '../clientPages';
import { Bar, CartesianGrid, ComposedChart, Legend, Line, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { daysAgo, rateTone, statsFor, weekly } from '../metrics';
import { useStore } from '../store';
import { Avatar, Badge, fmtDay } from '../ui';
import { RecentLogs, WorkoutProgress } from './WorkoutProgress';
import { Delta } from './Delta';
import { StreakCard } from './Streak';
import { TrainingCalendar } from './TrainingCalendar';
import { BodyWeight } from './BodyWeight';
import { AdminAnalytics } from './AdminAnalytics';

const RANGES = [
    { id: 30, label: 'Last 30 days', weeks: 5 },
    { id: 56, label: 'Last 8 weeks', weeks: 8 },
    { id: 91, label: 'Last 3 months', weeks: 13 },
];

export const Analytics = () => {
    const { state, role, colors } = useStore();
    const layoutP = useClientLayout('progress');
    const isTrainer = role.kind === 'trainer';
    const [range, setRange] = useState(56);
    const [pick, setPick] = useState<string>('all');
    const clientId = role.kind === 'client' ? role.clientId : pick === 'all' ? null : pick;
    const r = RANGES.find((x) => x.id === range) ?? RANGES[1];

    // Access rule: clients only ever get their own sessions
    const scoped = useMemo(
        () => (clientId ? state.sessions.filter((s) => s.clientId === clientId) : state.sessions),
        [state.sessions, clientId],
    );
    const st = statsFor(scoped, daysAgo(range));
    const prev = statsFor(scoped, daysAgo(range * 2), daysAgo(range));
    const vs = `vs the ${range} days before`;
    const series = weekly(scoped, r.weeks);
    const avg = st.attended ? Math.round(st.minutes / st.attended) : 0;

    const byFocus = useMemo(() => {
        const m: Record<string, number> = {};
        scoped
            .filter((s) => s.status === 'completed' && new Date(s.start).getTime() >= daysAgo(range))
            .forEach((s) => {
                const f = sessionPlan(state, s)?.focus ?? 'Other';
                m[f] = (m[f] ?? 0) + (s.minutesAttended ?? 0);
            });
        return Object.entries(m).sort((a, b) => b[1] - a[1]);
    }, [scoped, range, state.templates]);
    const focusTotal = byFocus.reduce((a, [, v]) => a + v, 0);

    const rangeSeg = (
        <div className="seg" role="group" aria-label="Date range">
            {RANGES.map((x) => (
                <button key={x.id} aria-pressed={range === x.id} onClick={() => setRange(x.id)}>{x.label}</button>
            ))}
        </div>
    );
    const clientPick = isTrainer && (
        <div className="field" style={{ width: 220 }}>
            <label htmlFor="ac">Client</label>
            <select id="ac" className="input" value={pick} onChange={(e) => setPick(e.target.value)}>
                <option value="all">All clients</option>
                {state.clients.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </select>
        </div>
    );

    // Navin, all clients: the coaching overview
    if (isTrainer && !clientId)
        return (
            <>
                <AdminAnalytics
                    range={range}
                    weeks={r.weeks}
                    rangeLabel={r.label}
                    controls={<>{rangeSeg}{clientPick}</>}
                    onPick={(id) => {
                        setPick(id);
                        window.scrollTo({ top: 0, behavior: 'smooth' });
                    }}
                    extra={[
                        { id: 'calendar', label: 'Training calendar', first: true, node: <TrainingCalendar clientId={null} /> },
                        { id: 'logs', label: 'Recent workout logs', node: <RecentLogs onPick={setPick} /> },
                    ]}
                />
            </>
        );

    return (
        <>
            <div className="sechead">
                <div className="seg" role="group" aria-label="Date range">
                    {RANGES.map((x) => (
                        <button key={x.id} aria-pressed={range === x.id} onClick={() => setRange(x.id)}>{x.label}</button>
                    ))}
                </div>
                {isTrainer && (
                    <div className="field" style={{ width: 220 }}>
                        <label htmlFor="ac">Client</label>
                        <select id="ac" className="input" value={pick} onChange={(e) => setPick(e.target.value)}>
                            <option value="all">All clients</option>
                            {state.clients.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                        </select>
                    </div>
                )}
            </div>
            <Arrange
                key={isTrainer ? 'vinner-layout-clientview' : `vinner-layout-progress-${clientId}`}
                storageKey={isTrainer ? 'vinner-layout-clientview' : `vinner-layout-progress-${clientId}`}
                {...(isTrainer ? {} : layoutP)}
                blocks={[
                    { id: 'kpis', label: 'Key figures', node: (
                        <>
                    <div className="kpis">
                        <div className="kpi"><div className="l">Sessions attended</div><div className="v">{st.attended}</div><Delta now={st.attended} prev={prev.attended} label={vs} /></div>
                        <div className="kpi"><div className="l">Attendance rate</div><div className="v" style={{ color: st.booked ? `var(--${rateTone(st.rate)})` : undefined }}>{st.booked ? `${st.rate}%` : '-'}</div>{st.booked > 0 && prev.booked > 0 && <Delta now={st.rate} prev={prev.rate} label={vs} points />}</div>
                        <div className="kpi"><div className="l">Time spent</div><div className="v">{Math.floor(st.minutes / 60)} h {st.minutes % 60} m</div><Delta now={st.minutes} prev={prev.minutes} label={vs} /></div>
                        <div className="kpi"><div className="l">Avg session</div><div className="v">{avg} min</div></div>
                        <div className="kpi"><div className="l">Calories burned</div><div className="v">{st.calories.toLocaleString('en-IN')}</div><Delta now={st.calories} prev={prev.calories} label={vs} /></div>
                    </div>
                        </>
                    ) },
                    ...(isTrainer ? [] : [{ id: 'achievements', label: 'My achievements', node: <MyAchievements clientId={clientId ?? ''} /> }]),
                    { id: 'calendar', label: 'Training calendar', node: (
                        <>
                    <TrainingCalendar clientId={clientId} />
                        </>
                    ) },
                    { id: 'weight', label: 'Body weight', node: (
                        <>
                    {clientId && <BodyWeight clientId={clientId} />}
                        </>
                    ) },
                    { id: 'charts', label: 'Weekly sessions and training mix', node: (
                        <>
                    <section className="section">
                        <div className="grid split" style={{ alignItems: 'start' }}>
                            <div style={{ minWidth: 0 }}>
                                <h2 style={{ marginBottom: 10 }}>Weekly sessions and minutes</h2>
                                <div className="card" style={{ padding: '14px 8px 4px', height: 'clamp(210px, 62vw, 290px)' }}>
                                    <ResponsiveContainer width="100%" height="100%">
                                        <ComposedChart data={series} margin={{ top: 6, right: 12, left: -6, bottom: 0 }}>
                                            <CartesianGrid stroke="#ECE8DF" vertical={false} />
                                            <XAxis dataKey="week" tick={{ fontSize: 12, fill: '#57606A' }} tickLine={false} axisLine={{ stroke: '#DAD6CC' }} />
                                            <YAxis yAxisId="l" allowDecimals={false} tick={{ fontSize: 12, fill: '#57606A' }} tickLine={false} axisLine={false} />
                                            <YAxis yAxisId="r" orientation="right" tick={{ fontSize: 12, fill: '#57606A' }} tickLine={false} axisLine={false} />
                                            <Tooltip contentStyle={{ borderRadius: 6, border: '1px solid #DAD6CC', fontSize: 13 }} />
                                            <Legend wrapperStyle={{ fontSize: 12.5 }} />
                                            <Bar yAxisId="l" dataKey="attended" name="Attended" stackId="a" fill="#1F2328" />
                                            <Bar yAxisId="l" dataKey="missed" name="Missed" stackId="a" fill="#E8A598" />
                                            <Line yAxisId="r" dataKey="minutes" name="Minutes" stroke={colors.accent} strokeWidth={2} dot={{ r: 3 }} />
                                        </ComposedChart>
                                    </ResponsiveContainer>
                                </div>
                            </div>
                            <div>
                                <h2 style={{ marginBottom: 10 }}>Training mix</h2>
                                <div className="card" style={{ padding: 14 }}>
                                    {byFocus.length ? byFocus.map(([f, v]) => (
                                        <div key={f} style={{ marginBottom: 10 }}>
                                            <div className="row" style={{ justifyContent: 'space-between' }}>
                                                <span>{f}</span>
                                                <span className="num muted" style={{ fontSize: 13 }}>{v} min · {Math.round((v / focusTotal) * 100)}%</span>
                                            </div>
                                            <div style={{ height: 8, background: '#ECE8DF', borderRadius: 4, marginTop: 4 }}>
                                                <div style={{ width: `${(v / focusTotal) * 100}%`, height: '100%', background: 'var(--accent)', borderRadius: 4 }} />
                                            </div>
                                        </div>
                                    )) : <div className="empty">No completed sessions in this range.</div>}
                                </div>
                            </div>
                        </div>
                    </section>
                        </>
                    ) },
                    { id: 'streak', label: 'Training streak', node: (
                        <>
                    {clientId && <section className="section"><StreakCard clientId={clientId} /></section>}
                        </>
                    ) },
                    { id: 'workouts', label: 'Workout progress and history', node: (
                        <>
                    {clientId && <WorkoutProgress clientId={clientId} />}
                        </>
                    ) },
                ]}
            />

        </>
    );
};
