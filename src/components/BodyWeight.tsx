// Body weight: clients log weigh-ins and see the trend over time; Navin sees (and can log) it for any client.
// One weigh-in per day: logging again on the same day replaces it. The latest weigh-in also updates the
// client's profile weight, which the calorie estimates use.
import { useMemo, useRef, useState } from 'react';
import { Pager, usePager } from './Pager';
import { Area, CartesianGrid, ComposedChart, Line, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { uid, type AppState, type WeightEntry } from '../data';
import { dayKey } from '../streak';
import { useStore } from '../store';
import { Field, Icon, Modal } from '../ui';

const DAY = 864e5;
const tOf = (k: string) => {
    const [y, m, d] = k.split('-').map(Number);
    return new Date(y, m - 1, d).getTime();
};
const short = (t: number) => new Date(t).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' });
const long = (t: number) => new Date(t).toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' });
const round1 = (v: number) => Math.round(v * 10) / 10;
const kg1 = (v: number) => `${v.toFixed(1)} kg`;
const signed = (v: number) => `${v > 0 ? '+' : v < 0 ? '−' : '±'}${Math.abs(v).toFixed(1)} kg`;
const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));

export const weightsFor = (all: WeightEntry[] | undefined, clientId: string) =>
    (all ?? []).filter((w) => w.clientId === clientId).sort((a, b) => a.date.localeCompare(b.date));

/** Keep the profile weight equal to the latest weigh-in. */
const sync = (s: AppState, clientId: string): AppState => {
    const list = weightsFor(s.weights, clientId);
    const last = list[list.length - 1];
    return last ? { ...s, clients: s.clients.map((c) => (c.id === clientId ? { ...c, weightKg: last.kg } : c)) } : s;
};

export const WeightLogModal = ({ clientId, onClose }: { clientId: string; onClose: () => void }) => {
    const { state, role, update, notify } = useStore();
    const client = state.clients.find((c) => c.id === clientId);
    const list = weightsFor(state.weights, clientId);
    const last = list[list.length - 1];
    const today = dayKey(Date.now());
    const [date, setDate] = useState(today);
    const same = list.find((w) => w.date === date);
    const [text, setText] = useState(((same ?? last)?.kg ?? client?.weightKg ?? 70).toFixed(1));
    const [note, setNote] = useState(same?.note ?? '');
    const [err, setErr] = useState('');
    const kg = Number(text.replace(',', '.'));
    const valid = Number.isFinite(kg) && kg >= 25 && kg <= 300;
    const before = [...list].reverse().find((w) => w.date < date);
    const diff = before && valid ? round1(kg - before.kg) : null;
    const me = role.kind === 'client';

    const bump = (d: number) => {
        const base = valid ? kg : last?.kg ?? client?.weightKg ?? 70;
        setText(round1(clamp(base + d, 25, 300)).toFixed(1));
        setErr('');
    };
    const pickDate = (v: string) => {
        setDate(v);
        const s2 = list.find((w) => w.date === v);
        if (s2) {
            setText(s2.kg.toFixed(1));
            setNote(s2.note ?? '');
        }
    };
    const save = () => {
        if (!valid) return setErr('Enter a weight between 25 and 300 kg.');
        if (!date || date > today) return setErr('Pick today or an earlier date.');
        const entry: WeightEntry = { id: uid('w'), clientId, date, kg: round1(kg), note: note.trim() || undefined, by: me ? 'client' : 'trainer' };
        const prev = same;
        update((s) => sync({ ...s, weights: [...s.weights.filter((w) => !(w.clientId === clientId && w.date === date)), entry] }, clientId));
        const goal = client?.goalWeightKg;
        const start = list[0];
        const dir = goal && start ? Math.sign(goal - start.kg) : 0;
        const hit = (v: number) => !!goal && dir !== 0 && (dir < 0 ? v <= goal : v >= goal);
        const reached = date >= (last?.date ?? '') && hit(entry.kg) && !(last && hit(last.kg));
        notify(
            reached ? `Goal weight reached: ${kg1(entry.kg)}. Brilliant work!` : `Logged ${kg1(entry.kg)}${diff ? ` (${signed(diff)})` : ''}`,
            () => update((s) => sync({ ...s, weights: [...s.weights.filter((w) => w.id !== entry.id), ...(prev ? [prev] : [])] }, clientId)),
        );
        onClose();
    };

    return (
        <Modal
            title={me ? 'Log your weight' : `Log ${client?.name.split(' ')[0] ?? 'client'}'s weight`}
            onClose={onClose}
            footer={
                <>
                    <button className="btn" onClick={onClose}>
                        Cancel
                    </button>
                    <button className="btn primary" onClick={save} disabled={!valid}>
                        <Icon name="check" size={15} /> {same ? 'Update' : 'Save'}
                    </button>
                </>
            }
        >
            <div className="wtentry">
                <button type="button" className="wtstep" aria-label="0.1 kg less" onClick={() => bump(-0.1)}>
                    −
                </button>
                <label className="wtinput">
                    <input
                        inputMode="decimal"
                        aria-label="Body weight in kg"
                        value={text}
                        onChange={(e) => {
                            setText(e.target.value.replace(/[^0-9.,]/g, ''));
                            setErr('');
                        }}
                        onKeyDown={(e) => {
                            if (e.key === 'ArrowUp') (e.preventDefault(), bump(0.1));
                            if (e.key === 'ArrowDown') (e.preventDefault(), bump(-0.1));
                            if (e.key === 'Enter') save();
                        }}
                    />
                    <span>kg</span>
                </label>
                <button type="button" className="wtstep" aria-label="0.1 kg more" onClick={() => bump(0.1)}>
                    +
                </button>
            </div>
            <div className="wtquick" role="group" aria-label="Quick adjust">
                {[-1, -0.5, 0.5, 1].map((d) => (
                    <button key={d} type="button" className="chip" onClick={() => bump(d)}>
                        {d > 0 ? '+' : '−'}
                        {Math.abs(d)}
                    </button>
                ))}
            </div>
            <div className="wtdiff">
                {diff !== null && before ? (
                    <>
                        <b className={diff === 0 ? '' : diff < 0 ? 'down' : 'up'}>{signed(diff)}</b> since {short(tOf(before.date))} ({kg1(before.kg)})
                    </>
                ) : (
                    <span>{list.length ? 'Your earliest weigh-in' : 'Your first weigh-in. This is your starting point.'}</span>
                )}
                {same && <div className="muted" style={{ marginTop: 4 }}>Replaces the {kg1(same.kg)} logged that day.</div>}
            </div>
            <div className="grid" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(160px, 1fr))' }}>
                <Field label="Date">
                    <input type="date" className="input" value={date} max={today} onChange={(e) => pickDate(e.target.value)} />
                </Field>
                <Field label="Note (optional)">
                    <input className="input" value={note} maxLength={80} placeholder="For example: morning, after travel" onChange={(e) => setNote(e.target.value)} />
                </Field>
            </div>
            <p className="muted" style={{ fontSize: 12.5, margin: '12px 0 0' }}>
                Tip: weigh in at the same time, ideally in the morning before eating. Day to day ups and downs are normal; the 7-day average shows the real trend.
            </p>
            {err && <div style={{ color: 'var(--bad)', marginTop: 10 }}>{err}</div>}
        </Modal>
    );
};

const GoalModal = ({ clientId, onClose }: { clientId: string; onClose: () => void }) => {
    const { state, update, notify } = useStore();
    const client = state.clients.find((c) => c.id === clientId);
    const latest = weightsFor(state.weights, clientId).slice(-1)[0];
    const [text, setText] = useState(String(client?.goalWeightKg ?? round1((latest?.kg ?? client?.weightKg ?? 70) - 2)));
    const [err, setErr] = useState('');
    const set = (g: number | undefined) => {
        const prev = client?.goalWeightKg;
        update((s) => ({ ...s, clients: s.clients.map((c) => (c.id === clientId ? { ...c, goalWeightKg: g } : c)) }));
        notify(g ? `Goal weight set to ${kg1(g)}` : 'Goal weight removed', () =>
            update((s) => ({ ...s, clients: s.clients.map((c) => (c.id === clientId ? { ...c, goalWeightKg: prev } : c)) })),
        );
        onClose();
    };
    const save = () => {
        const g = Number(text.replace(',', '.'));
        if (!Number.isFinite(g) || g < 25 || g > 300) return setErr('Enter a goal between 25 and 300 kg.');
        set(round1(g));
    };
    return (
        <Modal
            title="Goal weight"
            onClose={onClose}
            footer={
                <>
                    {client?.goalWeightKg && (
                        <button className="btn ghost danger" style={{ marginRight: 'auto' }} onClick={() => set(undefined)}>
                            Remove goal
                        </button>
                    )}
                    <button className="btn" onClick={onClose}>
                        Cancel
                    </button>
                    <button className="btn primary" onClick={save}>
                        Save goal
                    </button>
                </>
            }
        >
            <Field label="Goal weight (kg)">
                <input className="input" inputMode="decimal" value={text} onChange={(e) => setText(e.target.value.replace(/[^0-9.,]/g, ''))} onKeyDown={(e) => e.key === 'Enter' && save()} />
            </Field>
            <p className="muted" style={{ fontSize: 13, margin: '10px 0 0' }}>
                The goal shows as a dashed line on the graph, with how far there is to go.
                {latest ? ` Latest weigh-in: ${kg1(latest.kg)}.` : ''}
            </p>
            {err && <div style={{ color: 'var(--bad)', marginTop: 10 }}>{err}</div>}
        </Modal>
    );
};

const RANGES: Array<[number, string, string]> = [
    [30, '1M', '30 days'],
    [90, '3M', '3 months'],
    [180, '6M', '6 months'],
    [0, 'All', 'all time'],
];

export const BodyWeight = ({ clientId }: { clientId: string }) => {
    const { state, role, update, notify, colors } = useStore();
    const [range, setRange] = useState(90);
    const [logging, setLogging] = useState(false);
    const [goalOpen, setGoalOpen] = useState(false);
    const listRef = useRef<HTMLDivElement>(null);
    const client = state.clients.find((c) => c.id === clientId);
    const list = useMemo(() => weightsFor(state.weights, clientId), [state.weights, clientId]);
    const me = role.kind === 'client';
    const first = client?.name.split(' ')[0] ?? 'Client';
    const goal = client?.goalWeightKg;
    const now = Date.now();
    const since = range ? now - range * DAY : 0;
    const rangeLabel = RANGES.find((r) => r[0] === range)?.[2] ?? '';

    const pts = useMemo(() => list.map((w) => ({ t: tOf(w.date), kg: w.kg })), [list]);
    const data = useMemo(
        () =>
            pts
                .filter((p) => p.t >= since - DAY)
                .map((p) => {
                    const win = pts.filter((q) => q.t <= p.t && q.t > p.t - 7 * DAY);
                    return { ...p, avg: round1(win.reduce((a, q) => a + q.kg, 0) / win.length) };
                }),
        [pts, since],
    );

    const latest = list[list.length - 1];
    const start = list[0];
    const change = latest && data.length > 1 ? round1(latest.kg - data[0].kg) : null;
    const dir = goal && start ? Math.sign(goal - start.kg) : 0;
    const tone = (v: number | null) => (v === null || v === 0 || !dir ? '' : Math.sign(v) === dir ? 'good' : 'bad');
    const toGo = goal && latest ? round1(goal - latest.kg) : null;
    const reached = toGo !== null && dir !== 0 && (dir < 0 ? toGo >= 0 : toGo <= 0);
    const progress = goal && start && latest && start.kg !== goal ? clamp((start.kg - latest.kg) / (start.kg - goal), 0, 1) : null;
    const recent = pts.filter((p) => p.t >= now - 28 * DAY);
    const spanWeeks = recent.length > 1 ? (recent[recent.length - 1].t - recent[0].t) / (7 * DAY) : 0;
    const rate = spanWeeks >= 1 ? round1((recent[recent.length - 1].kg - recent[0].kg) / spanWeeks) : null;

    const vals = [...data.map((d) => d.kg), ...(goal ? [goal] : [])];
    const lo = vals.length ? Math.floor(Math.min(...vals) - 0.8) : 0;
    const hi = vals.length ? Math.ceil(Math.max(...vals) + 0.8) : 100;
    const gid = `wg-${clientId}`;

    const remove = (w: WeightEntry) => {
        update((s) => sync({ ...s, weights: s.weights.filter((x) => x.id !== w.id) }, clientId));
        notify(`Removed the ${kg1(w.kg)} weigh-in`, () => update((s) => sync({ ...s, weights: [...s.weights, w] }, clientId)));
    };
    const rows = useMemo(() => [...list].reverse(), [list]);
    const pager = usePager(rows, 6, clientId);
    const shown = pager.items;
    const loggedToday = latest?.date === dayKey(now);

    return (
        <section className="section wt">
            <div className="wthead">
                <div>
                    <h2>{me ? 'Body weight' : `${first}'s body weight`}</h2>
                    <div className="muted" style={{ fontSize: 13, marginTop: 2 }}>
                        {latest ? (loggedToday ? 'Logged today' : `Last weigh-in ${short(tOf(latest.date))}`) : 'No weigh-ins yet'}
                    </div>
                </div>
                <div className="row" style={{ gap: 8 }}>
                    {list.length > 1 && (
                        <div className="seg" role="group" aria-label="Graph range">
                            {RANGES.map(([d, l]) => (
                                <button key={l} aria-pressed={range === d} onClick={() => setRange(d)}>
                                    {l}
                                </button>
                            ))}
                        </div>
                    )}
                    <button className="btn primary" onClick={() => setLogging(true)}>
                        <Icon name="plus" size={16} /> {loggedToday ? 'Update today' : 'Log weight'}
                    </button>
                </div>
            </div>

            {!latest ? (
                <div className="card wtempty">
                    <span className="wtempty-ico" aria-hidden>
                        <Icon name="trendup" size={26} />
                    </span>
                    <b>{me ? 'Log your first weigh-in' : `${first} hasn't logged a weigh-in yet`}</b>
                    <span className="muted">
                        {client?.weightKg ? `The profile says ${kg1(client.weightKg)}. ` : ''}Log a weigh-in every few days to see the trend here.
                    </span>
                    <button className="btn primary" onClick={() => setLogging(true)}>
                        <Icon name="plus" size={15} /> Log weight
                    </button>
                </div>
            ) : (
                <div className="card wtcard">
                    <div className="wttiles">
                        <div className="wttile">
                            <div className="l">Current</div>
                            <div className="v num">
                                {latest.kg.toFixed(1)}
                                <small>kg</small>
                            </div>
                            <div className="s">{loggedToday ? 'Today' : short(tOf(latest.date))}</div>
                        </div>
                        <div className="wttile">
                            <div className="l">Change</div>
                            <div className={`v num ${tone(change)}`}>{change === null ? '–' : signed(change)}</div>
                            <div className="s">Over {rangeLabel}</div>
                        </div>
                        <div className="wttile">
                            <div className="l">Weekly trend</div>
                            <div className={`v num ${tone(rate)}`}>{rate === null ? '–' : `${signed(rate)}`}</div>
                            <div className="s">{rate === null ? 'Needs 2 weeks of weigh-ins' : 'Per week, last 4 weeks'}</div>
                        </div>
                        <div className="wttile">
                            <div className="l row" style={{ justifyContent: 'space-between' }}>
                                Goal
                                <button className="linkbtn" style={{ fontSize: 12 }} onClick={() => setGoalOpen(true)}>
                                    {goal ? 'Edit' : 'Set'}
                                </button>
                            </div>
                            {goal ? (
                                <>
                                    <div className={`v num${reached ? ' good' : ''}`}>
                                        {goal.toFixed(1)}
                                        <small>kg</small>
                                    </div>
                                    <div className="s">{reached ? 'Reached. Well done!' : `${Math.abs(toGo ?? 0).toFixed(1)} kg to go`}</div>
                                    {progress !== null && (
                                        <div className="wtbar" aria-label={`${Math.round(progress * 100)}% of the way`}>
                                            <i style={{ width: `${Math.round(progress * 100)}%` }} />
                                        </div>
                                    )}
                                </>
                            ) : (
                                <>
                                    <div className="v muted">–</div>
                                    <div className="s">No goal set</div>
                                </>
                            )}
                        </div>
                    </div>

                    {data.length > 1 ? (
                        <div className="wtchart">
                            <ResponsiveContainer width="100%" height="100%">
                                <ComposedChart data={data} margin={{ top: 10, right: 12, left: -8, bottom: 0 }}>
                                    <defs>
                                        <linearGradient id={gid} x1="0" y1="0" x2="0" y2="1">
                                            <stop offset="0%" stopColor={colors.accent} stopOpacity={0.3} />
                                            <stop offset="100%" stopColor={colors.accent} stopOpacity={0} />
                                        </linearGradient>
                                    </defs>
                                    <CartesianGrid stroke="#ECE8DF" vertical={false} />
                                    <XAxis
                                        dataKey="t"
                                        type="number"
                                        scale="time"
                                        domain={['dataMin', 'dataMax']}
                                        tickFormatter={(t) => short(Number(t))}
                                        minTickGap={28}
                                        tick={{ fontSize: 12, fill: '#57606A' }}
                                        tickLine={false}
                                        axisLine={{ stroke: '#DAD6CC' }}
                                    />
                                    <YAxis domain={[lo, hi]} width={42} allowDecimals={false} tick={{ fontSize: 12, fill: '#57606A' }} tickLine={false} axisLine={false} />
                                    <Tooltip
                                        labelFormatter={(t) => long(Number(t))}
                                        formatter={(v) => kg1(Number(v))}
                                        contentStyle={{ borderRadius: 10, border: '1px solid #DAD6CC', fontSize: 13, boxShadow: '0 10px 24px -12px rgba(0,0,0,.25)' }}
                                    />
                                    {goal && (
                                        <ReferenceLine
                                            y={goal}
                                            stroke="#1E7B34"
                                            strokeDasharray="6 4"
                                            label={{ value: `Goal ${goal.toFixed(1)} kg`, position: 'insideTopRight', fontSize: 11, fill: '#1E7B34' }}
                                        />
                                    )}
                                    <Area
                                        type="monotone"
                                        dataKey="kg"
                                        name="Weigh-in"
                                        stroke={colors.accent}
                                        strokeWidth={2.5}
                                        fill={`url(#${gid})`}
                                        dot={{ r: 3, fill: colors.accent, strokeWidth: 0 }}
                                        activeDot={{ r: 5 }}
                                    />
                                    <Line type="monotone" dataKey="avg" name="7-day average" stroke="#1F2328" strokeWidth={1.5} strokeDasharray="4 4" dot={false} />
                                </ComposedChart>
                            </ResponsiveContainer>
                        </div>
                    ) : (
                        <div className="wtone muted">
                            {data.length ? 'One weigh-in in this range. Log another to start the graph.' : `No weigh-ins in the last ${rangeLabel}.`}
                        </div>
                    )}
                    {data.length > 1 && (
                        <div className="wtlegend" aria-hidden>
                            <span><i className="a" /> Weigh-in</span>
                            <span><i className="b" /> 7-day average</span>
                            {goal && <span><i className="c" /> Goal</span>}
                        </div>
                    )}

                    <div className="wtlist pganchor" ref={listRef}>
                        <h3>Weigh-ins</h3>
                        {shown.map((w) => {
                            const i = list.indexOf(w);
                            const d = i > 0 ? round1(w.kg - list[i - 1].kg) : null;
                            return (
                                <div key={w.id} className="wtrow">
                                    <span className="d">{short(tOf(w.date))}</span>
                                    <b className="num">{kg1(w.kg)}</b>
                                    <span className={`chg num ${tone(d)}`}>{d === null ? 'Start' : d === 0 ? 'No change' : signed(d)}</span>
                                    <span className="n">
                                        {w.note}
                                        {w.by === 'trainer' && !me ? '' : w.by === 'trainer' ? `${w.note ? ' · ' : ''}by ${state.trainer.name}` : !me ? `${w.note ? ' · ' : ''}by ${first}` : ''}
                                    </span>
                                    <button className="btn sm ghost" aria-label={`Remove ${kg1(w.kg)} on ${short(tOf(w.date))}`} onClick={() => remove(w)}>
                                        <Icon name="x" size={14} />
                                    </button>
                                </div>
                            );
                        })}
                        <Pager pager={pager} noun="weigh-ins" anchor={listRef} />
                    </div>
                </div>
            )}
            {logging && <WeightLogModal clientId={clientId} onClose={() => setLogging(false)} />}
            {goalOpen && <GoalModal clientId={clientId} onClose={() => setGoalOpen(false)} />}
        </section>
    );
};
