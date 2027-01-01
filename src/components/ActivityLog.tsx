// Settings > System: insights for the admins (sign-ins, failed sign-ins, backups, changes). The full log is in Settings > Activity log.
import { useEffect, useState } from 'react';
import { ApiError, request } from '../cloud/api';
import { useStore } from '../store';
import { fmtDay, Icon } from '../ui';

interface Insights {
    signins7: { total: number; admin: number; tech: number; client: number; activeClients: number };
    failed7: { total: number; users: Array<{ k: string; n: number }>; ips: Array<{ k: string; n: number }>; alert: boolean };
    lastBackup: { at: string; daysAgo: number; records: number | null } | null;
    lastBackupBy: string | null;
    lastRestore: { at: string } | null;
    lastRestoreBy: string | null;
    lastMaintenance: { at: string; action: string } | null;
    lastVideoChange: { at: string } | null;
    quietClients: Array<{ id: string; name: string; lastSeen: string | null }>;
    withLogin: number;
    changes7: { admin: number; tech: number; client: number; kinds: Record<string, number> };
    hours: number[];
    logStarts: string | null;
}
interface Res {
    insights: Insights | null;
}

const KIND_NAMES: Record<string, string> = { sessions: 'sessions', clients: 'clients', logs: 'workout logs', weights: 'weigh-ins', invoices: 'invoices', templates: 'templates', library: 'exercises', announcements: 'messages', settings: 'settings', expenses: 'expenses' };

const Tile = ({ label, value, sub, tone, children }: { label: string; value: string; sub?: string; tone?: 'good' | 'warn' | 'bad'; children?: React.ReactNode }) => (
    <div className={`ustile${tone ? ` t-${tone}` : ''}`}>
        <span>{label}</span>
        <b>{value}</b>
        {sub && <small>{sub}</small>}
        {children}
    </div>
);

export const ActivityPanel = () => {
    const { state } = useStore();
    const [ins, setIns] = useState<Insights | null>(null);
    const [err, setErr] = useState('');
    useEffect(() => {
        request<Res>('/api/activity?type=all', { timeout: 15000 })
            .then((r) => {
                if (r.insights) setIns(r.insights);
                setErr('');
            })
            .catch((e: unknown) => setErr(e instanceof ApiError ? e.message : String(e)));
    }, []);
    const i = ins;
    const peak = i ? Math.max(1, ...i.hours) : 1;
    const busiest = i ? i.hours.indexOf(Math.max(...i.hours)) : -1;
    const hr = (h: number) => `${((h + 11) % 12) + 1} ${h < 12 ? 'am' : 'pm'}`;
    const kinds = i ? Object.entries(i.changes7.kinds).sort((a, b) => b[1] - a[1]).slice(0, 3) : [];
    return (
        <div className="actpanel">
            {err && <p style={{ color: 'var(--bad)' }}>{err}</p>}
            {i && (
                <section className="syscard" style={{ marginTop: 12 }}>
                    <h3><Icon name="trendup" size={16} /> Insights · last 7 days</h3>
                    <div className="ustiles" style={{ marginTop: 4 }}>
                        <Tile label="Sign-ins" value={String(i.signins7.total)} sub={`${state.trainer.name.split(' ')[0]} ${i.signins7.admin} · Tech ${i.signins7.tech} · clients ${i.signins7.client}`} />
                        <Tile label="Clients active" value={`${i.signins7.activeClients} of ${i.withLogin}`} sub="signed in this week" tone={i.withLogin && i.signins7.activeClients < i.withLogin / 2 ? 'warn' : undefined} />
                        <Tile label="Failed sign-ins" value={String(i.failed7.total)} sub={i.failed7.users.length ? `Most: “${i.failed7.users[0].k}” (${i.failed7.users[0].n})` : 'None'} tone={i.failed7.alert ? 'bad' : i.failed7.total ? 'warn' : 'good'} />
                        <Tile
                            label="Last backup"
                            value={i.lastBackup ? (i.lastBackup.daysAgo === 0 ? 'Today' : `${i.lastBackup.daysAgo} days ago`) : 'Never'}
                            sub={i.lastBackup ? `by ${i.lastBackupBy ?? '?'} · ${i.lastBackup.records ?? '?'} records` : 'Settings > Data > Download a backup'}
                            tone={!i.lastBackup || i.lastBackup.daysAgo > 7 ? 'warn' : 'good'}
                        />
                        <Tile label="Changes saved" value={String(i.changes7.admin + i.changes7.tech + i.changes7.client)} sub={`${state.trainer.name.split(' ')[0]} ${i.changes7.admin} · Tech ${i.changes7.tech} · clients ${i.changes7.client}`}>
                            {kinds.length > 0 && <small>Mostly {kinds.map(([k, n]) => `${KIND_NAMES[k] ?? k} (${n})`).join(', ')}</small>}
                        </Tile>
                        <Tile
                            label="Last maintenance"
                            value={i.lastMaintenance ? fmtDay(i.lastMaintenance.at) : 'None'}
                            sub={i.lastRestore ? `Last restore ${fmtDay(i.lastRestore.at)} by ${i.lastRestoreBy ?? '?'}` : 'No restores'}
                        />
                    </div>
                    <div className="actgrid">
                        <div className="acthours">
                            <b>When people sign in · last 30 days</b>
                            <div className="acthbars" role="img" aria-label={busiest >= 0 && i.hours[busiest] ? `Busiest around ${hr(busiest)}` : 'No sign-ins yet'}>
                                {i.hours.map((n, h) => (
                                    <i key={h} title={`${hr(h)}: ${n}`} style={{ height: `${Math.max(3, (n / peak) * 100)}%` }} className={h === busiest && n ? 'top' : ''} />
                                ))}
                            </div>
                            <div className="acthlab"><span>12 am</span><span>6 am</span><span>12 pm</span><span>6 pm</span><span>11 pm</span></div>
                            <small className="muted">{busiest >= 0 && i.hours[busiest] ? `Busiest around ${hr(busiest)} (India time). A good time to avoid maintenance.` : 'No sign-ins yet.'}</small>
                        </div>
                        <div className="actlists">
                            {i.failed7.ips.length > 0 && (
                                <div>
                                    <b>Failed sign-ins by address</b>
                                    <ul>{i.failed7.ips.map((x) => <li key={x.k}><code>{x.k}</code> <span className="muted">{x.n}×</span></li>)}</ul>
                                    {i.failed7.alert && <small style={{ color: 'var(--bad)' }}>Many failures: someone may be guessing passwords. Sign-ins lock for 10 min after 8 tries.</small>}
                                </div>
                            )}
                            <div>
                                <b>Clients not seen for 14 days ({i.quietClients.length})</b>
                                {i.quietClients.length ? (
                                    <ul>{i.quietClients.slice(0, 6).map((c) => <li key={c.id}>{c.name} <span className="muted">· {c.lastSeen ? `last ${fmtDay(c.lastSeen)}` : 'no sign-in on record'}</span></li>)}</ul>
                                ) : (
                                    <small className="muted">Everyone with a sign-in used it recently.</small>
                                )}
                            </div>
                        </div>
                    </div>
                    {i.logStarts && <small className="muted">The log goes back to {fmtDay(i.logStarts)}.</small>}
                </section>
            )}


        </div>
    );
};

export const activityCss = `
.actgrid{display:grid;grid-template-columns:minmax(0,1.2fr) minmax(0,1fr);gap:14px;margin:14px 0 6px}
@media (max-width:760px){.actgrid{grid-template-columns:minmax(0,1fr)}}
.acthours{display:flex;flex-direction:column;gap:6px}
.acthours b,.actlists b{font-size:13px}
.acthbars{display:flex;align-items:flex-end;gap:3px;height:70px;padding:4px 0;border-bottom:1px solid var(--line2)}
.acthbars i{flex:1;border-radius:3px 3px 0 0;background:color-mix(in srgb,var(--accent) 35%,transparent);min-height:3px}
.acthbars i.top{background:var(--energy,#C2410C)}
.acthlab{display:flex;justify-content:space-between;font-size:10.5px;color:var(--muted)}
.actlists{display:flex;flex-direction:column;gap:12px}
.actlists ul{list-style:none;margin:4px 0 0;padding:0;font-size:13px;display:flex;flex-direction:column;gap:3px}
.actlists code{font-size:12px;background:var(--line2);padding:1px 6px;border-radius:5px}
`;
