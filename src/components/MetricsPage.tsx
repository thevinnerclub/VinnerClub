// Settings > Metrics (technical admin): logins, active people, clients, calls, emails, errors and the database,
// built by the server from the activity log (see server/metrics.js).
import { useEffect, useState } from 'react';
import { Bar, BarChart, CartesianGrid, Legend, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { ApiError, request } from '../cloud/api';
import { useStore } from '../store';
import { Icon } from '../ui';
import { fmtBytes } from './UsagePage';
import { LoadingBlock } from './Busy';

interface DayN { day: string; n: number }
interface Metrics {
    range: { from: string; to: string; days: number };
    logins: { ok: number; failed: number; byRole: { admin: number; tech: number; client: number }; byDay: DayN[] };
    active: { dau: number; wau: number; mau: number; byDay: DayN[] };
    clients: { total: number; added: number; removed: number; byAccessStatus?: { verified: number; pending: number; approved: number; rejected: number } };
    verification?: { otpSent: number; otpFailed: number; approved: number; rejected: number };
    calls: { started: number; count: number; totalSec: number; avgSec: number; relayShare: number; byDay: { day: string; n: number; sec: number }[] };
    emails: { sent: number; failed: number; byKind: Record<string, { sent: number; failed: number }>; byDay: { day: string; sent: number; failed: number }[] };
    errors: { api: number; js: number | null; byDay: DayN[] };
    security: { alerts: number; failedLogins: number };
    passwords: { changed: number; resets: number };
    signaling: { members: number; rooms: number; live: number } | null;
    db: { engine: string; kind: string; sizeBytes: number; latencyMs: number; auditRows: number; records: Record<string, number> };
    topActions: { action: string; n: number }[];
}

const mins = (s: number) => (s >= 3600 ? `${(s / 3600).toFixed(1)} h` : `${Math.round(s / 60)} min`);
const Tile = ({ label, value, sub, tone }: { label: string; value: string; sub?: string; tone?: 'good' | 'warn' | 'bad' }) => (
    <div className={`ustile${tone ? ` t-${tone}` : ''}`}>
        <span>{label}</span>
        <b>{value}</b>
        {sub && <small>{sub}</small>}
    </div>
);

export const MetricsPage = () => {
    const { dataMode } = useStore();
    const [days, setDays] = useState(30);
    const [m, setM] = useState<Metrics | null>(null);
    const [err, setErr] = useState('');
    useEffect(() => {
        if (dataMode !== 'cloud') return;
        let on = true;
        setM(null);
        const load = () =>
            request<Metrics>(`/api/metrics?days=${days}`, { timeout: 20000 })
                .then((x) => on && (setM(x), setErr('')))
                .catch((e) => on && setErr(e instanceof ApiError ? e.message : String(e)));
        void load();
        const t = window.setInterval(() => document.visibilityState === 'visible' && void load(), 60000);
        return () => {
            on = false;
            window.clearInterval(t);
        };
    }, [dataMode, days]);

    if (dataMode !== 'cloud') return <p className="muted">Metrics come from the server. Start Vinner with <code>npm run dev</code> or <code>npm start</code> (with the API) to see them here.</p>;

    const label = (d: string) => d.slice(5);
    const logins = (m?.logins.byDay ?? []).map((x, i) => ({ day: label(x.day), Logins: x.n, 'Active people': m?.active.byDay[i]?.n ?? 0 }));
    const calls = (m?.calls.byDay ?? []).map((x) => ({ day: label(x.day), Calls: x.n, Minutes: Math.round(x.sec / 60) }));
    const mails = (m?.emails.byDay ?? []).map((x) => ({ day: label(x.day), Sent: x.sent, Failed: x.failed }));
    const errors = (m?.errors.byDay ?? []).map((x) => ({ day: label(x.day), 'Server errors': x.n }));

    return (
        <div className="usage">
            <div className="row" style={{ justifyContent: 'space-between', marginBottom: 12, gap: 8, flexWrap: 'wrap' }}>
                <div className="seg" role="group" aria-label="Range">
                    {[7, 30, 90].map((d) => (
                        <button key={d} aria-pressed={days === d} onClick={() => setDays(d)}>
                            {d} days
                        </button>
                    ))}
                </div>
                {m && <span className="muted" style={{ fontSize: 13 }}>{m.range.from} to {m.range.to} · India time</span>}
            </div>
            {err && <div className="sysbad" role="alert">Couldn't load metrics: {err}</div>}
            {!m && !err && <LoadingBlock label="Loading metrics…" rows={4} />}
            {m && (
                <>
                    <div className="ustiles">
                        <Tile label="Sign-ins" value={String(m.logins.ok)} sub={`${m.logins.failed} failed · Navin ${m.logins.byRole.admin} · clients ${m.logins.byRole.client}`} tone={m.logins.failed > 10 ? 'warn' : undefined} />
                        <Tile label="Active people" value={`${m.active.dau} today`} sub={`${m.active.wau} this week · ${m.active.mau} this month`} />
                        <Tile label="Clients" value={String(m.clients.total)} sub={`${m.clients.added} added · ${m.clients.removed} removed`} />
                        {m.verification && m.clients.byAccessStatus && (
                            <Tile
                                label="Email checks"
                                value={`${m.clients.byAccessStatus.pending} pending`}
                                sub={`${m.verification.otpSent} codes sent · ${m.verification.otpFailed} wrong · ${m.verification.approved} approved · ${m.verification.rejected} rejected`}
                                tone={m.clients.byAccessStatus.pending ? 'warn' : undefined}
                            />
                        )}
                        <Tile label="Calls" value={String(m.calls.count)} sub={`${mins(m.calls.totalSec)} total · ${mins(m.calls.avgSec)} average`} />
                        <Tile label="Emails" value={String(m.emails.sent)} sub={`${m.emails.failed} failed`} tone={m.emails.failed ? 'warn' : undefined} />
                        <Tile label="Errors" value={String(m.errors.api)} sub={`server${m.errors.js !== null ? ` · ${m.errors.js} in the browser this month` : ''}`} tone={m.errors.api ? 'bad' : undefined} />
                        <Tile label="Passwords" value={String(m.passwords.changed)} sub={`changed · ${m.passwords.resets} reset`} />
                        <Tile label="Database" value={fmtBytes(m.db.sizeBytes)} sub={`${m.db.engine} · ${m.db.latencyMs} ms · ${m.db.auditRows.toLocaleString('en-IN')} log rows`} />
                    </div>

                    <section className="syscard" style={{ marginTop: 12 }}>
                        <h3><Icon name="chart" size={16} /> Sign-ins and active people per day</h3>
                        <div style={{ width: '100%', height: 220 }}>
                            <ResponsiveContainer>
                                <LineChart data={logins} margin={{ top: 6, right: 8, left: -16, bottom: 0 }}>
                                    <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="var(--line)" />
                                    <XAxis dataKey="day" tickLine={false} axisLine={false} fontSize={12} minTickGap={16} />
                                    <YAxis tickLine={false} axisLine={false} fontSize={12} allowDecimals={false} />
                                    <Tooltip />
                                    <Legend wrapperStyle={{ fontSize: 12 }} />
                                    <Line type="monotone" dataKey="Logins" stroke="var(--accent, #1F6FEB)" dot={false} strokeWidth={2} />
                                    <Line type="monotone" dataKey="Active people" stroke="var(--energy, #C2410C)" dot={false} strokeWidth={2} />
                                </LineChart>
                            </ResponsiveContainer>
                        </div>
                    </section>

                    <section className="syscard" style={{ marginTop: 12 }}>
                        <h3><Icon name="video" size={16} /> Calls per day {m.signaling ? `· ${m.signaling.live} live now` : ''}</h3>
                        <div style={{ width: '100%', height: 220 }}>
                            <ResponsiveContainer>
                                <BarChart data={calls} margin={{ top: 6, right: 8, left: -16, bottom: 0 }}>
                                    <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="var(--line)" />
                                    <XAxis dataKey="day" tickLine={false} axisLine={false} fontSize={12} minTickGap={16} />
                                    <YAxis tickLine={false} axisLine={false} fontSize={12} allowDecimals={false} />
                                    <Tooltip />
                                    <Legend wrapperStyle={{ fontSize: 12 }} />
                                    <Bar dataKey="Calls" fill="var(--accent, #1F6FEB)" />
                                    <Bar dataKey="Minutes" fill="var(--energy, #C2410C)" opacity={0.7} />
                                </BarChart>
                            </ResponsiveContainer>
                        </div>
                        <p className="muted" style={{ margin: '6px 0 0', fontSize: 13 }}>{Math.round(m.calls.relayShare * 100)}% of calls needed the relay. {m.calls.started} sessions started.</p>
                    </section>

                    <section className="syscard" style={{ marginTop: 12 }}>
                        <h3><Icon name="mail" size={16} /> Emails per day</h3>
                        <div style={{ width: '100%', height: 200 }}>
                            <ResponsiveContainer>
                                <BarChart data={mails} margin={{ top: 6, right: 8, left: -16, bottom: 0 }}>
                                    <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="var(--line)" />
                                    <XAxis dataKey="day" tickLine={false} axisLine={false} fontSize={12} minTickGap={16} />
                                    <YAxis tickLine={false} axisLine={false} fontSize={12} allowDecimals={false} />
                                    <Tooltip />
                                    <Legend wrapperStyle={{ fontSize: 12 }} />
                                    <Bar dataKey="Sent" stackId="a" fill="var(--accent, #1F6FEB)" />
                                    <Bar dataKey="Failed" stackId="a" fill="#DC2626" />
                                </BarChart>
                            </ResponsiveContainer>
                        </div>
                        {Object.keys(m.emails.byKind).length > 0 && (
                            <p className="muted" style={{ margin: '6px 0 0', fontSize: 13 }}>
                                {Object.entries(m.emails.byKind).map(([k, v]) => `${k}: ${v.sent} sent${v.failed ? `, ${v.failed} failed` : ''}`).join(' · ')}
                            </p>
                        )}
                    </section>

                    <section className="syscard" style={{ marginTop: 12 }}>
                        <h3><Icon name="bell" size={16} /> Server errors per day</h3>
                        <div style={{ width: '100%', height: 160 }}>
                            <ResponsiveContainer>
                                <BarChart data={errors} margin={{ top: 6, right: 8, left: -16, bottom: 0 }}>
                                    <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="var(--line)" />
                                    <XAxis dataKey="day" tickLine={false} axisLine={false} fontSize={12} minTickGap={16} />
                                    <YAxis tickLine={false} axisLine={false} fontSize={12} allowDecimals={false} />
                                    <Tooltip />
                                    <Bar dataKey="Server errors" fill="#DC2626" />
                                </BarChart>
                            </ResponsiveContainer>
                        </div>
                    </section>

                    <section className="syscard" style={{ marginTop: 12 }}>
                        <h3><Icon name="clock" size={16} /> Most common activity</h3>
                        {m.topActions.length ? (
                            <p className="muted" style={{ margin: 0 }}>{m.topActions.map((a) => `${a.action.replace(/_/g, ' ')} ${a.n}`).join(' · ')}</p>
                        ) : (
                            <p className="muted" style={{ margin: 0 }}>Nothing recorded in this range yet.</p>
                        )}
                        <p className="muted" style={{ margin: '6px 0 0', fontSize: 13 }}>
                            Stored records: {Object.entries(m.db.records).map(([k, n]) => `${k} ${n}`).join(' · ')}
                        </p>
                    </section>
                </>
            )}
        </div>
    );
};
