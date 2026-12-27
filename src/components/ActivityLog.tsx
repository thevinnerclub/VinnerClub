// Settings > System: insights for the technical admin and the activity log (who changed what, and when).
import { useEffect, useState } from 'react';
import { ApiError, request } from '../cloud/api';
import { useStore } from '../store';
import { Avatar, fmtDay, fmtTime, Icon } from '../ui';
import { BusyButton, LoadingBlock } from './Busy';

type Tone = 'info' | 'good' | 'warn' | 'bad';
interface Item {
    id: number;
    at: string;
    action: string;
    text: string;
    tone: Tone;
    group: string;
    who: { name: string; role: string; kind: string };
    ip: string | null;
}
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
    items: Item[];
    more: boolean;
    next: number;
    insights: Insights | null;
}

const FILTERS: Array<[string, string]> = [
    ['all', 'Everything'],
    ['changes', 'Changes'],
    ['data', 'Backups and restores'],
    ['signin', 'Sign-ins'],
    ['security', 'Security'],
];
const ICON: Record<string, string> = {
    login: 'user',
    login_failed: 'lock',
    maintenance_on: 'lock',
    maintenance_scheduled: 'clock',
    maintenance_off: 'check',
    video_policy: 'video',
    roles: 'users',
    replace: 'repeat',
    import: 'repeat',
    export: 'clipboard',
    client_login: 'lock',
    client_added: 'plus',
    client_removed: 'trash',
    security_alert: 'flame',
    security_settings: 'lock',
};
const ago = (iso: string) => {
    const m = Math.round((Date.now() - Date.parse(iso)) / 60000);
    if (m < 1) return 'just now';
    if (m < 60) return `${m} min ago`;
    const h = Math.round(m / 60);
    if (h < 24) return `${h} h ago`;
    const d = Math.round(h / 24);
    return d === 1 ? 'yesterday' : `${d} days ago`;
};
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
    const [type, setType] = useState('all');
    const [items, setItems] = useState<Item[]>([]);
    const [ins, setIns] = useState<Insights | null>(null);
    const [more, setMore] = useState(false);
    const [next, setNext] = useState(0);
    const [err, setErr] = useState('');
    const [busy, setBusy] = useState(false);
    const load = async (t: string, before = 0) => {
        setBusy(true);
        try {
            const r = await request<Res>(`/api/activity?type=${t}${before ? `&before=${before}` : ''}`, { timeout: 15000 });
            setItems((x) => (before ? [...x, ...r.items] : r.items));
            if (r.insights) setIns(r.insights);
            setMore(r.more);
            setNext(r.next);
            setErr('');
        } catch (e) {
            setErr(e instanceof ApiError ? e.message : String(e));
        } finally {
            setBusy(false);
        }
    };
    useEffect(() => {
        void load(type);
    }, [type]);

    const i = ins;
    const peak = i ? Math.max(1, ...i.hours) : 1;
    const busiest = i ? i.hours.indexOf(Math.max(...i.hours)) : -1;
    const hr = (h: number) => `${((h + 11) % 12) + 1} ${h < 12 ? 'am' : 'pm'}`;
    const kinds = i ? Object.entries(i.changes7.kinds).sort((a, b) => b[1] - a[1]).slice(0, 3) : [];
    // group the log by day
    const days: Array<[string, Item[]]> = [];
    for (const x of items) {
        const d = fmtDay(x.at);
        const last = days[days.length - 1];
        if (last && last[0] === d) last[1].push(x);
        else days.push([d, [x]]);
    }

    return (
        <div className="actpanel">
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

            <section className="syscard" style={{ marginTop: 12 }}>
                <h3><Icon name="clock" size={16} /> Activity log</h3>
                <div className="actfilters" role="group" aria-label="Show">
                    {FILTERS.map(([k, l]) => (
                        <button key={k} className={`chip${type === k ? ' on' : ''}`} aria-pressed={type === k} onClick={() => setType(k)}>{l}</button>
                    ))}
                    <button className="btn sm ghost" style={{ marginLeft: 'auto' }} onClick={() => void load(type)} disabled={busy}><Icon name="repeat" size={13} /> Refresh</button>
                </div>
                {err && <p style={{ color: 'var(--bad)' }}>{err}</p>}
                {!items.length && !busy && !err && <p className="muted">Nothing recorded yet.</p>}
                {!items.length && busy && !err && <LoadingBlock label="Loading activity…" rows={3} />}
                {days.map(([d, list]) => (
                    <div key={d} className="actday">
                        <div className="actdayh">{d}</div>
                        <ul className="actlist">
                            {list.map((x) => (
                                <li key={x.id} className={`t-${x.tone}`}>
                                    <span className="acticon"><Icon name={ICON[x.action] ?? 'grid'} size={14} /></span>
                                    {x.action === 'login_failed' ? <span className="actnoav" /> : <Avatar name={x.who.name} size={26} />}
                                    <div className="acttext">
                                        <span>
                                            {x.action !== 'login_failed' && <b>{x.who.name} </b>}
                                            {x.action !== 'login_failed' && x.who.role && <span className="actrole">{x.who.role}</span>} {x.text}
                                        </span>
                                        <small>
                                            {fmtTime(x.at)} · {ago(x.at)}
                                            {x.ip ? ` · ${x.ip}` : ''}
                                        </small>
                                    </div>
                                </li>
                            ))}
                        </ul>
                    </div>
                ))}
                {more && (
                    <BusyButton className="btn sm" busy={busy} busyLabel="Loading…" onClick={() => void load(type, next)} style={{ marginTop: 8 }}>
                        Show older
                    </BusyButton>
                )}
            </section>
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
.actfilters{display:flex;gap:6px;flex-wrap:wrap;align-items:center;margin-bottom:8px}
.actday+.actday{margin-top:8px}
.actdayh{font-size:11.5px;font-weight:700;letter-spacing:.05em;text-transform:uppercase;color:var(--muted);padding:6px 0 4px;position:sticky;top:0;background:var(--surface)}
.actlist{list-style:none;margin:0;padding:0;display:flex;flex-direction:column}
.actlist li{display:flex;gap:10px;align-items:center;padding:8px 4px;border-bottom:1px solid var(--line2);min-width:0}
.actlist li:last-child{border-bottom:0}
.acticon{width:26px;height:26px;border-radius:8px;display:grid;place-items:center;flex:none;background:var(--line2);color:var(--muted)}
.actlist li.t-good .acticon{background:var(--good-soft,#E6F4EA);color:var(--good)}
.actlist li.t-warn .acticon{background:var(--warn-soft,#FFF4D6);color:#9A6700}
.actlist li.t-bad .acticon{background:var(--bad-soft,#FDECEA);color:var(--bad)}
.actnoav{width:26px;height:26px;flex:none}
.acttext{display:flex;flex-direction:column;min-width:0;font-size:13.5px}
.acttext>span{overflow-wrap:anywhere}
.acttext small{font-size:12px;color:var(--muted)}
.actrole{font-size:11px;font-weight:700;padding:0 6px;border-radius:99px;background:var(--line2);color:var(--muted);margin-right:2px}
@media (max-width:640px){.actlist li{align-items:flex-start}.actnoav,.actlist .avatar{display:none}}
`;
