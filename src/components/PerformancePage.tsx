// Settings > Performance: how the website performs for real visitors (measured in their browsers, src/perf.ts)
// and how quickly the server answers (timed on the server, server/perf.js).
import { useEffect, useState } from 'react';
import { Bar, CartesianGrid, ComposedChart, Legend, Line, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { ApiError, request } from '../cloud/api';
import { useStore } from '../store';
import { Icon } from '../ui';
import { LoadingBlock } from './Busy';

interface P3 { p50: number | null; p75: number | null; p95: number | null }
interface PerfData {
    month: string;
    totals: { views: number; visitors: number; visitorsToday: number; viewsToday: number; kinds: Record<string, number>; jsErrors: number; apiFails: number; api: { n: number; err: number } & P3 };
    vitals: { ttfb: P3; load: P3; ready: P3; lcp: P3; inp: P3; cls: P3 };
    devices: Array<{ device: string; n: number } & P3>;
    days: Array<{ day: string; views: number; visitors: number; ready75: number | null; lcp75: number | null; api95: number | null; errors: number }>;
    routes: Array<{ route: string; n: number; avg: number; p95: number | null; max: number; err: number }>;
    errors: Array<{ at: number; msg: string; src: string; page: string; kind: string; device: string; ua: string }>;
    savedEvery: string;
}

const IST = 5.5 * 3600e3;
const monthNow = () => new Date(Date.now() + IST).toISOString().slice(0, 7);
const prevMonth = (m: string) => {
    const [y, mo] = m.split('-').map(Number);
    return mo === 1 ? `${y - 1}-12` : `${y}-${String(mo - 1).padStart(2, '0')}`;
};
const secs = (ms: number | null) => (ms == null ? '–' : ms >= 1000 ? `${(ms / 1000).toFixed(ms >= 10000 ? 0 : 1)} s` : `${Math.round(ms)} ms`);
type Tone = 'good' | 'warn' | 'bad' | undefined;
// Google's thresholds for a good experience
const rate = (v: number | null, good: number, poor: number): Tone => (v == null ? undefined : v <= good ? 'good' : v <= poor ? 'warn' : 'bad');
const word = (t: Tone) => (t === 'good' ? 'Good' : t === 'warn' ? 'Needs work' : t === 'bad' ? 'Slow' : 'No data yet');

const Vital = ({ label, value, tone, sub }: { label: string; value: string; tone: Tone; sub: string }) => (
    <div className={`ustile${tone ? ` t-${tone}` : ''}`}>
        <span>{label}</span>
        <b>{value}</b>
        <small>
            <i className={`pfdot t-${tone ?? 'none'}`} /> {word(tone)} · {sub}
        </small>
    </div>
);

export const PerformancePage = () => {
    const { dataMode } = useStore();
    const [month, setMonth] = useState(monthNow);
    const [d, setD] = useState<PerfData | null>(null);
    const [err, setErr] = useState('');
    useEffect(() => {
        if (dataMode !== 'cloud') return;
        let on = true;
        const load = () =>
            request<PerfData>(`/api/perf?month=${month}`, { timeout: 15000 })
                .then((x) => on && (setD(x), setErr('')))
                .catch((e) => on && setErr(e instanceof ApiError ? e.message : String(e)));
        void load();
        const t = window.setInterval(() => document.visibilityState === 'visible' && month === monthNow() && void load(), 60000);
        return () => {
            on = false;
            window.clearInterval(t);
        };
    }, [dataMode, month]);

    if (dataMode !== 'cloud') return <p className="muted">Performance is collected by the server. Start Vinner with the API (<code>npm run dev</code> or <code>npm start</code>) to see it here.</p>;
    const v = d?.vitals;
    const t = d?.totals;
    const errRate = t && t.api.n ? (100 * t.api.err) / t.api.n : 0;
    const chart = (d?.days ?? []).map((x) => ({ day: Number(x.day.slice(8)), Visits: x.views, 'Ready (s)': x.ready75 == null ? null : +(x.ready75 / 1000).toFixed(1), Errors: x.errors }));

    return (
        <div className="usage">
            <div className="row" style={{ justifyContent: 'space-between', marginBottom: 12, gap: 8, flexWrap: 'wrap' }}>
                <div className="seg" role="group" aria-label="Month">
                    <button aria-pressed={month === monthNow()} onClick={() => setMonth(monthNow())}>This month</button>
                    <button aria-pressed={month === prevMonth(monthNow())} onClick={() => setMonth(prevMonth(monthNow()))}>Last month</button>
                </div>
                <span className="muted" style={{ fontSize: 13 }}>Real visitors, measured in their browsers · times shown for 3 out of 4 visits</span>
            </div>
            {err && <div className="sysbad" role="alert">Couldn't load performance: {err}</div>}
            {!d && !err && <LoadingBlock label="Loading performance…" rows={4} />}
            {d && v && t && (
                <>
                    <div className="ustiles">
                        <div className="ustile">
                            <span>Visits</span>
                            <b>{t.views.toLocaleString('en-IN')}</b>
                            <small>{t.viewsToday} today · {t.visitorsToday} people today</small>
                        </div>
                        <Vital label="Ready to use" value={secs(v.ready.p75)} tone={rate(v.ready.p75, 2500, 5000)} sub="first screen drawn" />
                        <Vital label="Main content shown (LCP)" value={secs(v.lcp.p75)} tone={rate(v.lcp.p75, 2500, 4000)} sub="Google: under 2.5 s" />
                        <Vital label="Tap response (INP)" value={secs(v.inp.p75)} tone={rate(v.inp.p75, 200, 500)} sub="Google: under 200 ms" />
                        <Vital label="Layout jumps (CLS)" value={v.cls.p75 == null ? '–' : String(v.cls.p75)} tone={rate(v.cls.p75, 0.1, 0.25)} sub="Google: under 0.1" />
                        <Vital label="Server answers" value={secs(t.api.p95)} tone={rate(t.api.p95, 500, 1500)} sub="19 of 20 requests" />
                        <div className={`ustile${errRate > 1 || t.jsErrors > 20 ? ' t-warn' : ''}`}>
                            <span>Errors</span>
                            <b>{t.jsErrors + t.api.err}</b>
                            <small>{t.jsErrors} in browsers · {t.api.err} on the server ({errRate.toFixed(2)}%) · {t.apiFails} failed requests</small>
                        </div>
                    </div>

                    <section className="syscard" style={{ marginTop: 12 }}>
                        <h3><Icon name="chart" size={16} /> Visits and speed per day</h3>
                        {chart.length ? (
                            <div style={{ width: '100%', height: 240 }}>
                                <ResponsiveContainer>
                                    <ComposedChart data={chart} margin={{ top: 6, right: 8, left: -16, bottom: 0 }}>
                                        <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="var(--line)" />
                                        <XAxis dataKey="day" tickLine={false} axisLine={false} fontSize={12} />
                                        <YAxis yAxisId="l" tickLine={false} axisLine={false} fontSize={12} allowDecimals={false} />
                                        <YAxis yAxisId="r" orientation="right" tickLine={false} axisLine={false} fontSize={12} unit=" s" />
                                        <Tooltip />
                                        <Legend wrapperStyle={{ fontSize: 12 }} />
                                        <Bar yAxisId="l" dataKey="Visits" fill="var(--accent, #1F6FEB)" opacity={0.6} />
                                        <Bar yAxisId="l" dataKey="Errors" fill="var(--bad, #B42318)" />
                                        <Line yAxisId="r" dataKey="Ready (s)" stroke="var(--energy, #C2410C)" strokeWidth={2} dot={false} connectNulls />
                                    </ComposedChart>
                                </ResponsiveContainer>
                            </div>
                        ) : (
                            <p className="muted">No visits yet this month.</p>
                        )}
                    </section>

                    <div className="sysgrid">
                        <section className="syscard">
                            <h3><Icon name="phone" size={16} /> By device</h3>
                            <dl>
                                {d.devices.map((x) => (
                                    <div key={x.device} style={{ display: 'contents' }}>
                                        <dt style={{ textTransform: 'capitalize' }}>{x.device}</dt>
                                        <dd>{x.n ? `${x.n} visits · ready in ${secs(x.p75)}` : 'No visits'}</dd>
                                    </div>
                                ))}
                                <dt>Who</dt>
                                <dd>
                                    {t.kinds.client ?? 0} client visits · {(t.kinds.admin ?? 0) + (t.kinds.tech ?? 0)} admin · {t.kinds.guest ?? 0} not signed in
                                </dd>
                            </dl>
                        </section>
                        <section className="syscard">
                            <h3><Icon name="clock" size={16} /> Page load details</h3>
                            <dl>
                                <dt>First byte</dt>
                                <dd>{secs(v.ttfb.p75)} (server and network)</dd>
                                <dt>Page loaded</dt>
                                <dd>{secs(v.load.p75)}</dd>
                                <dt>Ready to use</dt>
                                <dd>typical {secs(v.ready.p50)} · slowest {secs(v.ready.p95)}</dd>
                                <dt>Main content</dt>
                                <dd>typical {secs(v.lcp.p50)} · slowest {secs(v.lcp.p95)}</dd>
                            </dl>
                        </section>
                    </div>

                    <section className="syscard" style={{ marginTop: 12 }}>
                        <h3><Icon name="grid" size={16} /> Server requests</h3>
                        {d.routes.length ? (
                            <div className="ustable">
                                <table>
                                    <thead>
                                        <tr>
                                            <th>Request</th>
                                            <th>Count</th>
                                            <th>Average</th>
                                            <th>Slowest 1 in 20</th>
                                            <th>Errors</th>
                                        </tr>
                                    </thead>
                                    <tbody>
                                        {d.routes.map((r) => (
                                            <tr key={r.route}>
                                                <td data-label="Request"><code>{r.route}</code></td>
                                                <td data-label="Count">{r.n.toLocaleString('en-IN')}</td>
                                                <td data-label="Average">{secs(r.avg)}</td>
                                                <td data-label="Slowest 1 in 20">{secs(r.p95)}</td>
                                                <td data-label="Errors" style={{ color: r.err ? 'var(--bad)' : undefined }}>{r.err}</td>
                                            </tr>
                                        ))}
                                    </tbody>
                                </table>
                            </div>
                        ) : (
                            <p className="muted">No requests yet.</p>
                        )}
                    </section>

                    <section className="syscard" style={{ marginTop: 12 }}>
                        <h3><Icon name="flame" size={16} /> Latest errors in browsers</h3>
                        {d.errors.length ? (
                            <ul className="pferrs">
                                {d.errors.map((e, i) => (
                                    <li key={`${e.at}-${i}`}>
                                        <b>{e.msg || 'Error'}</b>
                                        <small>
                                            {new Date(e.at).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })} · {e.page} · {e.kind} · {e.device} {e.ua}
                                            {e.src ? ` · ${e.src}` : ''}
                                        </small>
                                    </li>
                                ))}
                            </ul>
                        ) : (
                            <p className="muted">No errors. 🎉</p>
                        )}
                    </section>
                    <p className="muted" style={{ fontSize: 12.5, marginTop: 12 }}>
                        Each visit sends one small report (load times and errors, no personal data). Saved every {d.savedEvery}, so the last few minutes may not show yet.
                    </p>
                </>
            )}
        </div>
    );
};

export const perfCss = `
.pfdot{display:inline-block;width:8px;height:8px;border-radius:50%;background:var(--line);vertical-align:middle}
.pfdot.t-good{background:var(--good)}
.pfdot.t-warn{background:#E3B341}
.pfdot.t-bad{background:var(--bad)}
.ustile.t-good{border-color:color-mix(in srgb,var(--good) 45%,var(--line))}
.pferrs{list-style:none;margin:0;padding:0;display:flex;flex-direction:column;gap:8px}
.pferrs li{display:flex;flex-direction:column;padding-left:10px;border-left:3px solid var(--bad)}
.pferrs b{font-size:13.5px;font-weight:600;overflow-wrap:anywhere}
.pferrs small{color:var(--muted);font-size:12px}
`;
