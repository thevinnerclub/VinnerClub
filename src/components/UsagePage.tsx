// Settings > Usage: data moved by video calls (direct and through the TURN relay), what the app itself sends,
// call quality, and the monthly relay budget. Numbers come from the call devices (measured with WebRTC
// statistics) and from the server; see server/usage.js.
import { useEffect, useMemo, useState } from 'react';
import { Bar, BarChart, CartesianGrid, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { ApiError, request } from '../cloud/api';
import { useStore } from '../store';
import { Icon } from '../ui';
import { LoadingBlock } from './Busy';
import { LEVEL_NAMES, type EffectiveQuality, type Level, type VideoPolicy } from '../video/quality';

interface Day { day: string; calls: number; sec: number; relayCalls: number; relayIn: number; relayOut: number; directIn: number; directOut: number; api: number; apiReq: number; files: number }
interface CallRow { id: string; room: string; start: number; end: number; sec: number; relay: boolean; relayBytes: number; directBytes: number; coachSends: number; clientSends: number; level?: string; loss: number; rtt: number; fps: number }
export interface UsageReportData {
    month: string;
    thisMonth: boolean;
    provider: string;
    plan: { freeGB: number; perGB: number | null; note: string } | null;
    policy: VideoPolicy;
    effective: EffectiveQuality | null;
    totals: Day & { relay: number; direct: number };
    projectedRelay: number;
    estCost: number | null;
    overFree: boolean;
    quality: { coachSends: number; clientSends: number; loss: number; rtt: number };
    days: Day[];
    calls: CallRow[];
    serverless: boolean;
}

export const fmtBytes = (b: number) => (b >= 1e9 ? `${(b / 1e9).toFixed(b >= 1e11 ? 0 : 1)} GB` : b >= 1e6 ? `${(b / 1e6).toFixed(b >= 1e8 ? 0 : 1)} MB` : b >= 1e3 ? `${Math.round(b / 1e3)} KB` : `${Math.round(b)} B`);
const hrs = (s: number) => (s >= 3600 ? `${(s / 3600).toFixed(1)} h` : `${Math.round(s / 60)} min`);
const IST = 5.5 * 3600e3;
const monthNow = () => new Date(Date.now() + IST).toISOString().slice(0, 7);
const prevMonth = (m: string) => {
    const [y, mo] = m.split('-').map(Number);
    return mo === 1 ? `${y - 1}-12` : `${y}-${String(mo - 1).padStart(2, '0')}`;
};
const monthName = (m: string) => new Date(`${m}-15T00:00:00`).toLocaleDateString('en-IN', { month: 'long', year: 'numeric' });

const Tile = ({ label, value, sub, tone }: { label: string; value: string; sub?: string; tone?: 'good' | 'warn' | 'bad' }) => (
    <div className={`ustile${tone ? ` t-${tone}` : ''}`}>
        <span>{label}</span>
        <b>{value}</b>
        {sub && <small>{sub}</small>}
    </div>
);

export const UsagePage = () => {
    const { dataMode, state } = useStore();
    const [month, setMonth] = useState(monthNow);
    const [r, setR] = useState<UsageReportData | null>(null);
    const [err, setErr] = useState('');
    const [more, setMore] = useState(25);
    useEffect(() => {
        if (dataMode !== 'cloud') return;
        let on = true;
        const load = () =>
            request<UsageReportData>(`/api/usage?month=${month}`, { timeout: 15000 })
                .then((x) => on && (setR(x), setErr('')))
                .catch((e) => on && setErr(e instanceof ApiError ? e.message : String(e)));
        void load();
        const t = window.setInterval(() => document.visibilityState === 'visible' && month === monthNow() && void load(), 60000);
        return () => {
            on = false;
            window.clearInterval(t);
        };
    }, [dataMode, month]);

    const nameOf = useMemo(() => {
        const m = new Map(state.clients.map((c) => [c.id, c.name]));
        return (room: string) => {
            const id = room.split(':').pop() ?? room;
            return m.get(id) ?? `Client ${id}`;
        };
    }, [state.clients]);

    if (dataMode !== 'cloud')
        return <p className="muted">Usage is measured by the server. Start Vinner with <code>npm run dev</code> or <code>npm start</code> (with the API) to see it here.</p>;

    const chart = (r?.days ?? []).map((d) => ({ day: Number(d.day.slice(8)), 'Through the relay': +((d.relayIn + d.relayOut) / 1e9).toFixed(2), Direct: +((d.directIn + d.directOut) / 1e9).toFixed(2), App: +((d.api + d.files) / 1e9).toFixed(3) }));
    const t = r?.totals;
    const budget = r?.policy.budgetGB ?? 900;
    const usedGB = (t?.relay ?? 0) / 1e9;
    const pct = Math.min(100, (100 * usedGB) / budget);
    const projPct = Math.min(140, (100 * (r?.projectedRelay ?? 0) / 1e9) / budget);
    const tone = projPct > 100 ? 'bad' : projPct > 80 ? 'warn' : 'good';
    const relayShare = t?.calls ? Math.round((100 * t.relayCalls) / t.calls) : 0;
    const eff = r?.effective;

    return (
        <div className="usage">
            <div className="row" style={{ justifyContent: 'space-between', marginBottom: 12, gap: 8, flexWrap: 'wrap' }}>
                <div className="seg" role="group" aria-label="Month">
                    <button aria-pressed={month === monthNow()} onClick={() => setMonth(monthNow())}>This month</button>
                    <button aria-pressed={month === prevMonth(monthNow())} onClick={() => setMonth(prevMonth(monthNow()))}>Last month</button>
                </div>
                <span className="muted" style={{ fontSize: 13 }}>{monthName(month)} · India time</span>
            </div>
            {err && <div className="sysbad" role="alert">Couldn't load usage: {err}</div>}
            {!r && !err && <LoadingBlock label="Loading usage…" rows={4} />}
            {r && t && (
                <>
                    <section className={`syscard usbudget t-${tone}`}>
                        <h3><Icon name="video" size={16} /> Relay traffic this month</h3>
                        <div className="usbig">
                            <b>{fmtBytes(t.relay)}</b>
                            <span>of your {budget} GB budget{r.plan ? ` · ${r.provider} gives ${r.plan.freeGB.toLocaleString('en-IN')} GB free` : ''}</span>
                        </div>
                        <div className="usbar" role="img" aria-label={`${Math.round(pct)}% of the budget used`}>
                            <i style={{ width: `${pct}%` }} />
                            {r.thisMonth && <em style={{ left: `${Math.min(100, projPct)}%` }} title="Projected by the end of the month" />}
                        </div>
                        <p className="muted" style={{ margin: '6px 0 0', fontSize: 13 }}>
                            {r.thisMonth ? `Heading for about ${fmtBytes(r.projectedRelay)} by the end of the month. ` : ''}
                            {r.provider === 'None'
                                ? 'No TURN relay is set up, so calls that cannot connect directly fail instead of costing anything.'
                                : r.estCost === null
                                  ? r.overFree
                                      ? `${r.plan?.note}.`
                                      : 'Within the free allowance.'
                                  : r.estCost > 0
                                    ? `Estimated bill: about $${r.estCost.toFixed(2)} for this month.`
                                    : 'Estimated bill: $0, inside the free allowance.'}
                        </p>
                        {eff && (
                            <p className="usnow">
                                <b>Video right now:</b> direct calls {LEVEL_NAMES[eff.direct as Level]}, relayed calls {LEVEL_NAMES[eff.relay as Level]}. <span className="muted">{eff.reason}</span>
                            </p>
                        )}
                    </section>

                    <div className="ustiles">
                        <Tile label="Call connections" value={String(t.calls)} sub={`${hrs(t.sec)} in total`} />
                        <Tile label="Needed the relay" value={`${relayShare}%`} sub={`${t.relayCalls} of ${t.calls} calls`} tone={relayShare > 40 ? 'warn' : undefined} />
                        <Tile label="Direct call data (free)" value={fmtBytes(t.direct)} sub="Never touches a server" />
                        <Tile label="App data sent" value={fmtBytes(t.api + t.files)} sub={`${t.apiReq.toLocaleString('en-IN')} API requests`} />
                        <Tile label="Navin sends" value={r.quality.coachSends ? `${r.quality.coachSends}p` : '–'} sub="Average picture height" />
                        <Tile label="Clients send" value={r.quality.clientSends ? `${r.quality.clientSends}p` : '–'} sub={`Loss ${r.quality.loss}% · delay ${r.quality.rtt || '–'} ms`} tone={r.quality.loss > 3 ? 'warn' : undefined} />
                    </div>

                    <section className="syscard" style={{ marginTop: 12 }}>
                        <h3><Icon name="chart" size={16} /> Data per day (GB)</h3>
                        {chart.length ? (
                            <div style={{ width: '100%', height: 230 }}>
                                <ResponsiveContainer>
                                    <BarChart data={chart} margin={{ top: 6, right: 8, left: -16, bottom: 0 }}>
                                        <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="var(--line)" />
                                        <XAxis dataKey="day" tickLine={false} axisLine={false} fontSize={12} />
                                        <YAxis tickLine={false} axisLine={false} fontSize={12} />
                                        <Tooltip formatter={(v: number) => `${v} GB`} labelFormatter={(d) => `${d} ${monthName(month).split(' ')[0]}`} />
                                        <Legend wrapperStyle={{ fontSize: 12 }} />
                                        <Bar dataKey="Through the relay" stackId="a" fill="var(--energy, #C2410C)" />
                                        <Bar dataKey="Direct" stackId="a" fill="var(--accent, #1F6FEB)" opacity={0.55} />
                                        <Bar dataKey="App" stackId="a" fill="#8B949E" />
                                    </BarChart>
                                </ResponsiveContainer>
                            </div>
                        ) : (
                            <p className="muted">No calls yet this month.</p>
                        )}
                    </section>

                    <section className="syscard" style={{ marginTop: 12 }}>
                        <h3><Icon name="clock" size={16} /> Calls</h3>
                        {r.calls.length ? (
                            <div className="ustable">
                                <table>
                                    <thead>
                                        <tr>
                                            <th>When</th>
                                            <th>Client</th>
                                            <th>Length</th>
                                            <th>Path</th>
                                            <th>Data</th>
                                            <th>Picture sent</th>
                                            <th>Loss</th>
                                        </tr>
                                    </thead>
                                    <tbody>
                                        {r.calls.slice(0, more).map((c) => (
                                            <tr key={c.id}>
                                                <td data-label="When">{new Date(c.start).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })}</td>
                                                <td data-label="Client">{nameOf(c.room)}</td>
                                                <td data-label="Length">{hrs(c.sec)}</td>
                                                <td data-label="Path"><span className={`uspath${c.relay ? ' relay' : ''}`}>{c.relay ? 'Relay' : 'Direct'}</span></td>
                                                <td data-label="Data">{c.relay ? `${fmtBytes(c.relayBytes)} relayed` : fmtBytes(c.directBytes)}</td>
                                                <td data-label="Picture sent">{c.coachSends ? `Navin ${Math.round(c.coachSends)}p` : '–'}{c.clientSends ? ` · client ${Math.round(c.clientSends)}p` : ''}</td>
                                                <td data-label="Loss">{c.loss ? `${c.loss}%` : '0%'}</td>
                                            </tr>
                                        ))}
                                    </tbody>
                                </table>
                                {r.calls.length > more && (
                                    <button className="btn sm ghost" style={{ marginTop: 8 }} onClick={() => setMore((m) => m + 50)}>
                                        Show more ({r.calls.length - more})
                                    </button>
                                )}
                            </div>
                        ) : (
                            <p className="muted">No calls yet this month.</p>
                        )}
                    </section>

                    <p className="muted" style={{ fontSize: 12.5, marginTop: 12 }}>
                        How this is measured: each phone or laptop in a call reports what its own connection sent and received, every minute.
                        Relay traffic counts both directions, so it's on the safe side: {r.provider === 'Cloudflare' ? "Cloudflare's own figure is usually lower. " : ''}
                        Group classes count as one connection per client. App data is what the Vinner server sent{r.serverless ? ' (on Vercel, app files come from Vercel and are not counted)' : ''}. Numbers are saved about once a minute during calls.
                    </p>
                </>
            )}
        </div>
    );
};

export const usageCss = `
.usbudget .usbig{display:flex;align-items:baseline;gap:10px;flex-wrap:wrap}
.usbudget .usbig b{font-size:30px;letter-spacing:-.02em}
.usbudget .usbig span{color:var(--muted);font-size:13.5px}
.usbar{position:relative;height:12px;border-radius:99px;background:var(--line2);margin-top:10px;overflow:visible}
.usbar i{position:absolute;inset:0 auto 0 0;border-radius:99px;background:var(--good)}
.usbudget.t-warn .usbar i{background:#E3B341}
.usbudget.t-bad .usbar i{background:var(--bad)}
.usbar em{position:absolute;top:-4px;bottom:-4px;width:2px;background:var(--ink,#111);opacity:.6;transform:translateX(-1px)}
.usnow{margin:10px 0 0;padding:8px 12px;border-radius:10px;background:var(--line2);font-size:13.5px}
.ustiles{display:grid;grid-template-columns:repeat(auto-fill,minmax(170px,1fr));gap:10px;margin-top:12px}
.ustile{padding:12px 14px;border:1px solid var(--line);border-radius:14px;background:var(--surface);display:flex;flex-direction:column;gap:2px}
.ustile span{font-size:12.5px;color:var(--muted)}
.ustile b{font-size:22px}
.ustile small{font-size:12px;color:var(--muted)}
.ustile.t-warn{border-color:#E3B341}
.ustile.t-bad{border-color:var(--bad)}
.ustable{overflow-x:auto}
.ustable table{width:100%;border-collapse:collapse;font-size:13.5px}
.ustable th{text-align:left;font-weight:600;color:var(--muted);padding:6px 8px;border-bottom:1px solid var(--line)}
.ustable td{padding:7px 8px;border-bottom:1px solid var(--line2)}
.uspath{display:inline-block;padding:1px 8px;border-radius:99px;font-size:12px;background:var(--good-soft,#E6F4EA);color:var(--good)}
.uspath.relay{background:var(--warn-soft,#FFF4D6);color:#9A6700}
.vqmodes{display:grid;grid-template-columns:repeat(auto-fit,minmax(200px,1fr));gap:10px}
.vqmode{text-align:left;padding:12px 14px;border:2px solid var(--line);border-radius:14px;background:var(--surface);font:inherit;cursor:pointer;display:flex;flex-direction:column;gap:4px;color:inherit}
.vqmode[aria-pressed="true"]{border-color:var(--accent,#1F6FEB);box-shadow:0 0 0 3px color-mix(in srgb,var(--accent,#1F6FEB) 18%,transparent)}
.vqmode b{font-size:15px}
.vqmode small{color:var(--muted);font-size:12.5px;line-height:1.4}
.vqchips{display:flex;gap:6px;flex-wrap:wrap;margin-top:6px}
.vqnow{display:grid;grid-template-columns:repeat(auto-fit,minmax(150px,1fr));gap:10px;margin-top:8px}
.vqnow div{padding:10px 12px;border-radius:12px;background:var(--line2);display:flex;flex-direction:column}
.vqnow span{font-size:12.5px;color:var(--muted)}
.vqnow b{font-size:18px}
.settabs{display:flex;gap:4px;flex-wrap:wrap;margin-bottom:14px;border-bottom:1px solid var(--line);padding-bottom:0}
.settabs button{border:0;background:none;font:inherit;padding:9px 12px;border-bottom:3px solid transparent;color:var(--muted);cursor:pointer;display:inline-flex;align-items:center;gap:6px;margin-bottom:-1px}
.settabs button[aria-selected="true"]{color:var(--ink,inherit);border-bottom-color:var(--energy,#C2410C);font-weight:600}
@media (max-width:640px){.settabs{flex-wrap:nowrap;overflow-x:auto;scrollbar-width:none}.settabs button{white-space:nowrap}}
.techshell{min-height:100dvh;background:var(--bg)}
.techhead{position:sticky;top:0;z-index:30;display:flex;align-items:center;gap:12px;padding:10px 18px;background:var(--night,#14181C);color:#fff}
.techhead .tbrand{display:flex;flex-direction:column;line-height:1.05}
.techhead .tbrand b{font-size:18px;font-style:italic}
.techhead .tbrand small{font-size:10.5px;letter-spacing:.12em;opacity:.75}
.techhead .twho{margin-left:auto;font-size:13.5px;opacity:.85}
.techmain{max-width:1140px;margin:0 auto;padding:18px}
.techmain h1{margin:0 0 4px;font-size:24px}
`;
