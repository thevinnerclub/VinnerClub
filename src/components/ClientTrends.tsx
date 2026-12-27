// Client window: last 3 months at a glance. Weekly sessions (attended and missed, with attendance %),
// and body weight against the goal. Small, readable charts; tap or hover a week for the numbers.
import { Bar, CartesianGrid, ComposedChart, Line, LineChart, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import type { Client } from '../data';
import { weekly } from '../metrics';
import { useStore } from '../store';
import { Icon } from '../ui';

const WEEKS = 13;
const dm = (iso: string) => new Date(`${iso}T12:00:00`).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' });

export const ClientTrends = ({ c }: { c: Client }) => {
    const { state } = useStore();
    const mine = state.sessions.filter((s) => s.clientId === c.id);
    const weeks = weekly(mine, WEEKS).map((w) => {
        const booked = w.attended + w.missed;
        return { ...w, rate: booked ? Math.round((100 * w.attended) / booked) : null };
    });
    const att = weeks.reduce((a, w) => a + w.attended, 0);
    const miss = weeks.reduce((a, w) => a + w.missed, 0);
    const half = Math.floor(WEEKS / 2);
    const rateOf = (ws: typeof weeks) => {
        const a = ws.reduce((x, w) => x + w.attended, 0);
        const b = ws.reduce((x, w) => x + w.attended + w.missed, 0);
        return b ? Math.round((100 * a) / b) : null;
    };
    const early = rateOf(weeks.slice(0, half));
    const late = rateOf(weeks.slice(-half));
    const attTrend = early !== null && late !== null ? late - early : null;

    const from = new Date(Date.now() - 92 * 864e5).toISOString().slice(0, 10);
    const ws = state.weights.filter((w) => w.clientId === c.id && w.date >= from).sort((a, b) => a.date.localeCompare(b.date));
    const wdata = ws.map((w) => ({ d: dm(w.date), kg: w.kg }));
    const first = ws[0]?.kg;
    const last = ws[ws.length - 1]?.kg;
    const change = first !== undefined && last !== undefined ? Math.round((last - first) * 10) / 10 : null;
    const goal = c.goalWeightKg;
    const towards = change !== null && goal !== undefined && first !== undefined ? (Math.abs(last! - goal) < Math.abs(first - goal) ? 'good' : change === 0 ? 'flat' : 'bad') : null;
    const kgs = [...ws.map((w) => w.kg), ...(goal ? [goal] : [])];
    const lo = kgs.length ? Math.floor(Math.min(...kgs) - 1) : 0;
    const hi = kgs.length ? Math.ceil(Math.max(...kgs) + 1) : 1;

    return (
        <div className="xct">
            <section className="xcdcard xctcard">
                <h4>
                    <Icon name="chart" size={14} /> Sessions · last 3 months
                    {attTrend !== null && (
                        <span className={`xcttag ${attTrend > 2 ? 'good' : attTrend < -2 ? 'bad' : ''}`}>
                            {attTrend > 2 ? '▲' : attTrend < -2 ? '▼' : '●'} {attTrend > 0 ? '+' : ''}
                            {attTrend} pts
                        </span>
                    )}
                </h4>
                <p className="xctsum">
                    <b>{att}</b> attended · <b>{miss}</b> missed
                    {att + miss ? ` · ${Math.round((100 * att) / (att + miss))}% attendance` : ''}
                </p>
                {att + miss ? (
                    <div className="xctchart" role="img" aria-label={`Weekly sessions over ${WEEKS} weeks: ${att} attended, ${miss} missed`}>
                        <ResponsiveContainer width="100%" height="100%">
                            <ComposedChart data={weeks} margin={{ top: 6, right: 4, bottom: 0, left: -28 }} barCategoryGap="22%">
                                <CartesianGrid vertical={false} stroke="var(--line2)" />
                                <XAxis dataKey="week" tickLine={false} axisLine={false} fontSize={10.5} interval="preserveStartEnd" minTickGap={18} />
                                <YAxis yAxisId="n" allowDecimals={false} tickLine={false} axisLine={false} fontSize={10.5} width={40} />
                                <YAxis yAxisId="r" hide domain={[0, 100]} />
                                <Tooltip
                                    cursor={{ fill: 'rgba(0,0,0,.04)' }}
                                    contentStyle={{ borderRadius: 10, border: '1px solid var(--line)', fontSize: 12.5 }}
                                    labelFormatter={(l) => `Week of ${l}`}
                                    formatter={(v: number, n: string) => (n === 'rate' ? [`${v}%`, 'Attendance'] : [v, n === 'attended' ? 'Attended' : 'Missed'])}
                                />
                                <Bar yAxisId="n" dataKey="attended" stackId="s" fill="var(--accent,#1F6FEB)" radius={[0, 0, 0, 0]} />
                                <Bar yAxisId="n" dataKey="missed" stackId="s" fill="#F1A9A0" radius={[4, 4, 0, 0]} />
                                <Line yAxisId="r" dataKey="rate" stroke="var(--energy,#C2410C)" strokeWidth={2} dot={false} connectNulls type="monotone" />
                            </ComposedChart>
                        </ResponsiveContainer>
                    </div>
                ) : (
                    <p className="muted xctempty">No sessions in the last 3 months.</p>
                )}
                <div className="xctlegend">
                    <span><i style={{ background: 'var(--accent,#1F6FEB)' }} /> Attended</span>
                    <span><i style={{ background: '#F1A9A0' }} /> Missed</span>
                    <span><i className="ln" style={{ background: 'var(--energy,#C2410C)' }} /> Attendance %</span>
                </div>
            </section>

            <section className="xcdcard xctcard">
                <h4>
                    <Icon name="trendup" size={14} /> Body weight · last 3 months
                    {change !== null && ws.length > 1 && (
                        <span className={`xcttag ${towards === 'good' ? 'good' : towards === 'bad' ? 'bad' : ''}`}>
                            {change > 0 ? '+' : ''}
                            {change} kg
                        </span>
                    )}
                </h4>
                <p className="xctsum">
                    {last !== undefined ? (
                        <>
                            <b>{last} kg</b> now{goal ? <> · goal <b>{goal} kg</b>{Math.abs(last - goal) >= 0.1 ? ` · ${Math.round(Math.abs(last - goal) * 10) / 10} kg to go` : ' · reached 🎉'}</> : ''}
                        </>
                    ) : (
                        <>
                            <b>{c.weightKg} kg</b> on the profile
                        </>
                    )}
                </p>
                {wdata.length > 1 ? (
                    <div className="xctchart" role="img" aria-label={`Weight from ${first} kg to ${last} kg over ${ws.length} weigh-ins`}>
                        <ResponsiveContainer width="100%" height="100%">
                            <LineChart data={wdata} margin={{ top: 6, right: 8, bottom: 0, left: -22 }}>
                                <CartesianGrid vertical={false} stroke="var(--line2)" />
                                <XAxis dataKey="d" tickLine={false} axisLine={false} fontSize={10.5} interval="preserveStartEnd" minTickGap={22} />
                                <YAxis domain={[lo, hi]} tickLine={false} axisLine={false} fontSize={10.5} width={40} allowDecimals={false} />
                                <Tooltip contentStyle={{ borderRadius: 10, border: '1px solid var(--line)', fontSize: 12.5 }} formatter={(v: number) => [`${v} kg`, 'Weight']} />
                                {goal ? <ReferenceLine y={goal} stroke="var(--good,#1A7F37)" strokeDasharray="5 4" label={{ value: 'Goal', position: 'insideTopRight', fontSize: 10.5, fill: 'var(--good,#1A7F37)' }} /> : null}
                                <Line dataKey="kg" stroke="var(--accent,#1F6FEB)" strokeWidth={2.5} dot={wdata.length <= 14 ? { r: 2.5 } : false} type="monotone" />
                            </LineChart>
                        </ResponsiveContainer>
                    </div>
                ) : (
                    <p className="muted xctempty">{wdata.length === 1 ? 'Only one weigh-in so far. The chart starts after the second.' : 'No weigh-ins in the last 3 months. Clients log them on My progress.'}</p>
                )}
                <div className="xctlegend">
                    <span><i className="ln" style={{ background: 'var(--accent,#1F6FEB)' }} /> Weight</span>
                    {goal ? <span><i className="ln dash" /> Goal</span> : null}
                    <span className="muted">{ws.length} weigh-ins</span>
                </div>
            </section>
        </div>
    );
};

export const trendsCss = `
.xct{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px;margin-top:8px}
.xctcard{gap:4px}
.xctcard h4{flex-wrap:wrap}
.xcttag{margin-left:auto;text-transform:none;letter-spacing:0;font-size:12px;font-weight:700;padding:1px 8px;border-radius:99px;background:var(--line2);color:var(--muted)}
.xcttag.good{background:var(--good-soft,#E6F4EA);color:var(--good)}
.xcttag.bad{background:var(--bad-soft,#FDECEA);color:var(--bad)}
.xctsum{margin:0;font-size:13px;color:var(--muted)}
.xctsum b{color:var(--ink,#1F2328)}
.xctchart{height:150px;width:100%;min-width:0;margin-top:4px}
.xctempty{font-size:12.5px;margin:10px 0;padding:18px 10px;text-align:center;border:1px dashed var(--line2);border-radius:10px}
.xctlegend{display:flex;gap:12px;flex-wrap:wrap;font-size:11.5px;color:var(--muted)}
.xctlegend span{display:inline-flex;align-items:center;gap:5px}
.xctlegend i{width:10px;height:10px;border-radius:3px;display:inline-block}
.xctlegend i.ln{height:3px;width:14px;border-radius:2px}
.xctlegend i.dash{background:repeating-linear-gradient(90deg,var(--good,#1A7F37) 0 4px,transparent 4px 7px)}
.xct .recharts-wrapper,.xct svg{overflow:visible}
@media (max-width:640px){.xct{grid-template-columns:minmax(0,1fr)}.xctchart{height:140px}}
`;
