// Progress from logged workouts: one client's trend, personal bests and log history (client and
// trainer), and the trainer's feed of the latest logs across all clients.
import { useRef, useState } from 'react';
import { Pager, usePager } from './Pager';
import { CartesianGrid, Legend, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { ExerciseMedia, mediaFor } from '../exerciseMedia';
import { NextSuggestions } from './Suggestion';
import { useStore } from '../store';
import { Badge, fmtDate, fmtDay, Icon } from '../ui';
import {
    entrySummary,
    exercisesLogged,
    exKey,
    FEELINGS,
    fmtKg,
    fmtVolume,
    historyFor,
    logStats,
    personalBests,
    prsIn,
    valueText,
    type LogUnit,
    type WorkoutLog,
} from '../workouts';

const FEEL_TONE = { easy: 'good', good: 'neutral', hard: 'warn', max: 'bad' } as const;
const DAY = 864e5;
const shortDay = (iso: string) => new Date(iso).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' });

export const WorkoutProgress = ({ clientId }: { clientId: string }) => {
    const { state, role, update, notify, openLogger, colors } = useStore();
    const [pick, setPick] = useState('');
    const histRef = useRef<HTMLElement>(null);
    const [noteFor, setNoteFor] = useState<string | null>(null);
    const [noteText, setNoteText] = useState('');
    const client = state.clients.find((c) => c.id === clientId);
    if (!client) return null;

    const isTrainer = role.kind === 'trainer';
    const first = client.name.split(' ')[0];
    const logs = state.logs.filter((l) => l.clientId === clientId).sort((a, b) => b.date.localeCompare(a.date));
    const logButton = (
        <button className="btn primary" onClick={() => openLogger({ clientId })}>
            <Icon name="plus" size={16} /> {isTrainer ? `Log a workout for ${first}` : 'Log a workout'}
        </button>
    );

    if (!logs.length)
        return (
            <section className="section">
                <div className="sechead">
                    <h2>Workout log</h2>
                    {logButton}
                </div>
                <div className="card empty">
                    {isTrainer ? `${first} hasn't logged a workout yet.` : 'Log the weight and reps you did after each workout, and your progress shows up here.'}
                </div>
            </section>
        );

    const now = Date.now();
    const recent = logs.filter((l) => now - new Date(l.date).getTime() <= 30 * DAY);
    const totals = recent.reduce(
        (a, l) => {
            const s = logStats(l);
            return { sets: a.sets + s.sets, volume: a.volume + s.volume };
        },
        { sets: 0, volume: 0 },
    );
    const prCount = recent.reduce((a, l) => a + prsIn(state.logs, l).length, 0);

    const exList = exercisesLogged(state.logs, clientId);
    const chosen = exList.find((x) => exKey(x.name) === pick) ?? exList[0];
    const points = chosen ? historyFor(state.logs, clientId, chosen.name) : [];
    const weighted = points.some((p) => p.kg > 0);
    const unit: LogUnit = chosen?.unit ?? 'reps';
    const show = (v: number) => (weighted ? fmtKg(v) : valueText(v, unit));
    const data = points.map((p) => ({
        day: shortDay(p.date),
        top: weighted ? p.kg : p.value,
        est: weighted && unit === 'reps' ? Math.round(p.e1rm * 2) / 2 : undefined,
    }));
    const v0 = data[0]?.top ?? 0;
    const v1 = data[data.length - 1]?.top ?? 0;
    const pct = v0 ? Math.round(((v1 - v0) / v0) * 100) : 0;
    const pbs = personalBests(state.logs, clientId);
    const pager = usePager(logs, 5, clientId);
    const shown = pager.items;

    const remove = (l: WorkoutLog) => {
        update((s) => ({ ...s, logs: s.logs.filter((x) => x.id !== l.id) }));
        notify('Workout log deleted', () => update((s) => ({ ...s, logs: [...s.logs, l] })));
    };
    const saveNote = (l: WorkoutLog) => {
        const text = noteText.trim();
        update((s) => ({ ...s, logs: s.logs.map((x) => (x.id === l.id ? { ...x, coachNote: text || undefined } : x)) }));
        setNoteFor(null);
        notify(text ? `Note saved for ${first}` : 'Note removed');
    };

    return (
        <>
            <section className="section">
                <div className="sechead">
                    <h2>{isTrainer ? `${first}'s workout log` : 'Your workout log'}</h2>
                    {logButton}
                </div>
                <div className="kpis">
                    <div className="kpi"><div className="l">Workouts logged, 30 days</div><div className="v">{recent.length}</div></div>
                    <div className="kpi"><div className="l">Sets done</div><div className="v">{totals.sets}</div></div>
                    <div className="kpi"><div className="l">Total lifted</div><div className="v">{fmtVolume(totals.volume)}</div></div>
                    <div className="kpi"><div className="l">New personal bests</div><div className="v" style={{ color: prCount ? 'var(--accent)' : undefined }}>{prCount}</div></div>
                </div>
            </section>

            <NextSuggestions clientId={clientId} />

            {chosen && (
                <section className="section">
                    <div className="sechead">
                        <h2>Exercise progress</h2>
                        <div className="field" style={{ width: 260, maxWidth: '100%' }}>
                            <label htmlFor={`exp-${clientId}`}>Exercise</label>
                            <select id={`exp-${clientId}`} className="input" value={exKey(chosen.name)} onChange={(e) => setPick(e.target.value)}>
                                {exList.map((x) => (
                                    <option key={exKey(x.name)} value={exKey(x.name)}>
                                        {x.name} ({x.count})
                                    </option>
                                ))}
                            </select>
                        </div>
                    </div>
                    <p className="muted" style={{ fontSize: 13, margin: '0 0 10px' }}>
                        {points.length > 1 ? (
                            <>
                                {weighted ? 'Best set' : 'Best effort'} went from <b>{show(v0)}</b> to <b>{show(v1)}</b> since {fmtDate(points[0].date)}
                                {pct ? ` (${pct > 0 ? '+' : ''}${pct}%)` : ''}.
                            </>
                        ) : (
                            `Log ${chosen.name} again to see a trend.`
                        )}
                    </p>
                    <div className="card" style={{ padding: '14px 8px 4px', height: 'clamp(210px, 62vw, 260px)' }}>
                        <ResponsiveContainer width="100%" height="100%">
                            <LineChart data={data} margin={{ top: 6, right: 12, left: -6, bottom: 0 }}>
                                <CartesianGrid stroke="#ECE8DF" vertical={false} />
                                <XAxis dataKey="day" tick={{ fontSize: 12, fill: '#57606A' }} tickLine={false} axisLine={{ stroke: '#DAD6CC' }} />
                                <YAxis tick={{ fontSize: 12, fill: '#57606A' }} tickLine={false} axisLine={false} domain={['auto', 'auto']} />
                                <Tooltip formatter={(v) => show(Number(v))} contentStyle={{ borderRadius: 8, border: '1px solid #DAD6CC', fontSize: 13 }} />
                                <Legend wrapperStyle={{ fontSize: 12.5 }} />
                                <Line dataKey="top" name={weighted ? 'Best set (kg)' : `Best (${unit === 'reps' ? 'reps' : unit === 'sec' ? 'seconds' : 'metres'})`} stroke={colors.accent} strokeWidth={2.5} dot={{ r: 3 }} />
                                {weighted && unit === 'reps' && (
                                    <Line dataKey="est" name="Estimated max (kg)" stroke="#1F2328" strokeWidth={1.5} strokeDasharray="5 4" dot={false} connectNulls />
                                )}
                            </LineChart>
                        </ResponsiveContainer>
                    </div>
                </section>
            )}

            {pbs.length > 0 && (
                <section className="section">
                    <h2 style={{ marginBottom: 10 }}>Personal bests</h2>
                    <div className="pbgrid">
                        {pbs.slice(0, 9).map((p) => (
                            <div key={p.name} className="card pb">
                                <ExerciseMedia file={mediaFor(state.library, { name: p.name, libraryId: p.libraryId })} name={p.name} size={44} />
                                <div style={{ minWidth: 0 }}>
                                    <b>{p.name}</b>
                                    <span className="num">{p.text}</span>
                                    <span className="muted">{fmtDay(p.date)}</span>
                                </div>
                            </div>
                        ))}
                    </div>
                </section>
            )}

            <section className="section pganchor" ref={histRef}>
                <h2 style={{ marginBottom: 10 }}>Workout history</h2>
                <div className="grid histbody" style={{ gap: 10 }} key={pager.page}>
                    {shown.map((l) => {
                        const prs = prsIn(state.logs, l);
                        const st = logStats(l);
                        const feel = FEELINGS.find((f) => f.id === l.feeling);
                        const canDelete = isTrainer || l.loggedBy === 'client';
                        return (
                            <div key={l.id} className="card logcard">
                                <div className="row" style={{ justifyContent: 'space-between', alignItems: 'flex-start' }}>
                                    <div style={{ minWidth: 0 }}>
                                        <b>{l.title}</b>
                                        <div className="muted" style={{ fontSize: 12.5 }}>
                                            {fmtDay(l.date)} · {st.sets} sets{st.volume ? ` · ${fmtVolume(st.volume)} lifted` : ''} · logged by{' '}
                                            {l.loggedBy === 'trainer' ? state.trainer.name : isTrainer ? first : 'you'}
                                        </div>
                                    </div>
                                    <div className="row" style={{ gap: 6 }}>
                                        {prs.length > 0 && (
                                            <Badge tone="acc">
                                                <Icon name="award" size={12} /> {prs.length === 1 ? '1 personal best' : `${prs.length} personal bests`}
                                            </Badge>
                                        )}
                                        {feel && <Badge tone={FEEL_TONE[feel.id]}>{feel.label}</Badge>}
                                    </div>
                                </div>
                                <ul>
                                    {l.entries.map((e) => (
                                        <li key={e.id}>
                                            <span>
                                                {e.name}
                                                {prs.includes(e.name) && <span className="prtag">New best</span>}
                                            </span>
                                            <span className="num muted">{entrySummary(e)}</span>
                                        </li>
                                    ))}
                                </ul>
                                {l.notes && <p className="muted" style={{ fontSize: 13, margin: '8px 0 0' }}>"{l.notes}"</p>}
                                {noteFor === l.id ? (
                                    <div style={{ marginTop: 8 }}>
                                        <textarea
                                            aria-label={`Coach note for ${first}`}
                                            className="input"
                                            rows={2}
                                            value={noteText}
                                            onChange={(e) => setNoteText(e.target.value)}
                                            autoFocus
                                        />
                                        <div className="row" style={{ gap: 6, marginTop: 6 }}>
                                            <button className="btn sm primary" onClick={() => saveNote(l)}>Save note</button>
                                            <button className="btn sm ghost" onClick={() => setNoteFor(null)}>Cancel</button>
                                        </div>
                                    </div>
                                ) : (
                                    l.coachNote && (
                                        <div className="coachnote">
                                            <b>{state.trainer.name}:</b> {l.coachNote}
                                        </div>
                                    )
                                )}
                                {(isTrainer || canDelete) && noteFor !== l.id && (
                                    <div className="row" style={{ gap: 4, marginTop: 8 }}>
                                        {isTrainer && (
                                            <button
                                                className="btn sm ghost"
                                                onClick={() => {
                                                    setNoteFor(l.id);
                                                    setNoteText(l.coachNote ?? '');
                                                }}
                                            >
                                                <Icon name="edit" size={14} /> {l.coachNote ? 'Edit coach note' : 'Add coach note'}
                                            </button>
                                        )}
                                        {canDelete && (
                                            <button className="btn sm ghost danger" onClick={() => remove(l)}>
                                                <Icon name="trash" size={14} /> Delete
                                            </button>
                                        )}
                                    </div>
                                )}
                            </div>
                        );
                    })}
                </div>
                <Pager pager={pager} noun="workouts" anchor={histRef} />
            </section>
        </>
    );
};

/** Trainer: the latest logs across all clients, and who has gone quiet. */
export const RecentLogs = ({ onPick }: { onPick: (clientId: string) => void }) => {
    const { state } = useStore();
    const now = Date.now();
    const logs = [...state.logs].sort((a, b) => b.date.localeCompare(a.date)).slice(0, 8);
    const quiet = state.clients.filter((c) => !state.logs.some((l) => l.clientId === c.id && now - new Date(l.date).getTime() <= 10 * DAY));
    const name = (id: string) => state.clients.find((c) => c.id === id)?.name ?? 'Former client';

    return (
        <section className="section">
            <h2 style={{ marginBottom: 4 }}>Latest workout logs</h2>
            <p className="muted" style={{ fontSize: 13, margin: '0 0 10px' }}>
                {quiet.length
                    ? `No logs in the last 10 days: ${quiet.map((c) => c.name.split(' ')[0]).join(', ')}.`
                    : 'Every client has logged a workout in the last 10 days.'}{' '}
                Select a row to see that client's progress.
            </p>
            {logs.length ? (
                <div className="tablewrap">
                    <table className="fit hc3 hc5">
                        <thead>
                            <tr>
                                <th>When</th>
                                <th>Client</th>
                                <th>Workout</th>
                                <th className="right">Sets</th>
                                <th className="right">Lifted</th>
                                <th>New bests</th>
                            </tr>
                        </thead>
                        <tbody>
                            {logs.map((l) => {
                                const st = logStats(l);
                                const prs = prsIn(state.logs, l);
                                return (
                                    <tr key={l.id} className="click" onClick={() => onPick(l.clientId)}>
                                        <td className="num">{fmtDay(l.date)}</td>
                                        <td>{name(l.clientId)}</td>
                                        <td>{l.title}</td>
                                        <td className="num right">{st.sets}</td>
                                        <td className="num right">{st.volume ? fmtVolume(st.volume) : '-'}</td>
                                        <td>{prs.length ? <Badge tone="acc"><Icon name="award" size={12} /> {prs.length}</Badge> : <span className="muted">None</span>}</td>
                                    </tr>
                                );
                            })}
                        </tbody>
                    </table>
                </div>
            ) : (
                <div className="card empty">No workouts logged yet.</div>
            )}
        </section>
    );
};
