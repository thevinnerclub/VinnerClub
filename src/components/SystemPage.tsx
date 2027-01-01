// Admin only: where Vinner runs, which version, database health, call servers, settings to fix, and maintenance mode.
import { useEffect, useState, type ReactNode } from 'react';
import { ApiError, request } from '../cloud/api';
import { iceMode, iceServers } from '../video/config';
import { useStore } from '../store';
import { ActivityPanel, activityCss } from './ActivityLog';
import { openActivityFor } from './ActivityLogTab';
import { SecurityAlerts, securityCss } from './SecurityAlerts';
import { Icon } from '../ui';
import { BusyButton, LoadingBlock } from './Busy';

declare const __VINNER_VERSION__: string;
declare const __VINNER_BUILT__: string;
const appVersion = typeof __VINNER_VERSION__ !== 'undefined' ? __VINNER_VERSION__ : 'dev';
const builtAt = typeof __VINNER_BUILT__ !== 'undefined' ? __VINNER_BUILT__ : '';

interface MaintLocal {
    on: boolean;
    active: boolean;
    message?: string;
    startsAt?: string;
    endsAt?: string;
    setAt?: string;
}
interface Info {
    app: { name: string; version: string; sha: string; branch: string; message: string; node: string; startedAt: string; uptimeSec: number };
    hosting: { platform: string; env: string; region: string; url: string; hostname: string; os: string; cpus: number; memoryMb: number; heapMb: number };
    database: { quiet?: { since: number; checks: number; fromMemory: number; dbReads: number; checkSeconds: number } | null; kind: string; ok: boolean; error: string; engine?: string; host?: string; database?: string; region?: string; pooled?: boolean; sizeBytes?: number; records?: number; rev?: number; latencyMs?: number; auditRows?: number; pool?: { total: number; idle: number; waiting: number; max: number } | null };
    calls: { signaling: { servers: number; sockets: number; rooms: number; live: number }; separateSignaling: boolean; signalUrl: string; turnMode: string; turnProvider: string; iceUrls: string[] };
    alerts: { configured: boolean; devices: number };
    checks: Array<{ level: 'bad' | 'warn' | 'info'; title: string; fix: string }>;
    maintenance: MaintLocal;
    serverTime: string;
}

const dur = (s: number) => {
    const d = Math.floor(s / 86400);
    const h = Math.floor((s % 86400) / 3600);
    const m = Math.floor((s % 3600) / 60);
    return d ? `${d} d ${h} h` : h ? `${h} h ${m} min` : `${m} min`;
};
const size = (b?: number) => (!b ? '–' : b > 1e9 ? `${(b / 1e9).toFixed(2)} GB` : b > 1e6 ? `${(b / 1e6).toFixed(1)} MB` : `${Math.round(b / 1e3)} KB`);
const when = (iso?: string) => (iso ? new Date(iso).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' }) : '–');
const pad = (n: number) => String(n).padStart(2, '0');
const localInput = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;

const Card = ({ title, icon, status, children }: { title: string; icon: string; status?: 'ok' | 'warn' | 'bad'; children: ReactNode }) => (
    <section className={`syscard${status ? ` s-${status}` : ''}`}>
        <h3>
            <Icon name={icon} size={16} /> {title}
            {status && <span className="sysdot" aria-label={status === 'ok' ? 'Healthy' : status === 'warn' ? 'Needs attention' : 'Problem'} />}
        </h3>
        <dl>{children}</dl>
    </section>
);
const Row = ({ k, v }: { k: string; v: ReactNode }) => (
    <>
        <dt>{k}</dt>
        <dd>{v === '' || v === undefined || v === null ? '–' : v}</dd>
    </>
);

const MaintenanceCard = ({ m, onSaved }: { m: MaintLocal; onSaved: (m: MaintLocal) => void }) => {
    const { notify } = useStore();
    const [mode, setMode] = useState<'now' | 'later'>('now');
    const [message, setMessage] = useState(m.message || 'Vinner is getting an upgrade. We will be back shortly.');
    const [start, setStart] = useState(localInput(new Date(Date.now() + 3600e3)));
    const [mins, setMins] = useState(30);
    const [busy, setBusy] = useState(false);
    const [err, setErr] = useState('');
    const save = async (body: object, msg: string) => {
        setBusy(true);
        setErr('');
        try {
            const r = await request<{ maintenance: MaintLocal }>('/api/system/maintenance', { method: 'POST', body });
            onSaved(r.maintenance);
            notify(msg);
        } catch (e) {
            setErr(e instanceof ApiError ? e.message : 'Could not save.');
        } finally {
            setBusy(false);
        }
    };
    const end = (from: number) => (mins > 0 ? new Date(from + mins * 60000).toISOString() : undefined);
    const scheduled = !m.active && !!m.startsAt;
    return (
        <section className={`syscard sysmaint${m.active ? ' on' : scheduled ? ' soon' : ''}`}>
            <h3>
                <Icon name="lock" size={16} /> Maintenance mode
            </h3>
            {m.active ? (
                <p className="sysmstate">
                    <b>On now.</b> Clients see a maintenance screen and can't save anything. You can keep working.
                    {m.endsAt ? ` Turns off by itself at ${when(m.endsAt)}.` : ''}
                </p>
            ) : scheduled ? (
                <p className="sysmstate">
                    <b>Planned for {when(m.startsAt)}</b>
                    {m.endsAt ? ` to ${when(m.endsAt)}` : ''}. Clients see a notice about it until then.
                </p>
            ) : (
                <p className="muted" style={{ margin: '0 0 8px', fontSize: 13 }}>
                    Off. Use it while you update the app or the database, so clients don't lose changes.
                </p>
            )}
            {(m.active || scheduled) && m.message && <p className="sysmmsg">“{m.message}”</p>}
            {m.active || scheduled ? (
                <BusyButton className="btn primary" busy={busy} busyLabel="Saving…" onClick={() => void save({ off: true }, 'Maintenance mode is off. Clients can use Vinner again.')}>
                    {m.active ? 'Turn off now' : 'Cancel the planned maintenance'}
                </BusyButton>
            ) : (
                <>
                    <div className="seg" role="group" aria-label="When">
                        <button aria-pressed={mode === 'now'} onClick={() => setMode('now')}>Now</button>
                        <button aria-pressed={mode === 'later'} onClick={() => setMode('later')}>Plan for later</button>
                    </div>
                    <label className="sysfield">
                        <span>Message for clients</span>
                        <input className="input" maxLength={300} value={message} onChange={(e) => setMessage(e.target.value)} />
                    </label>
                    <div className="sysrow2">
                        {mode === 'later' && (
                            <label className="sysfield">
                                <span>Starts</span>
                                <input className="input" type="datetime-local" value={start} onChange={(e) => setStart(e.target.value)} />
                            </label>
                        )}
                        <label className="sysfield">
                            <span>Lasts</span>
                            <select className="input" value={mins} onChange={(e) => setMins(Number(e.target.value))}>
                                {[15, 30, 60, 120, 240].map((v) => (
                                    <option key={v} value={v}>{v < 60 ? `${v} min` : `${v / 60} h`}</option>
                                ))}
                                <option value={0}>Until I turn it off</option>
                            </select>
                        </label>
                    </div>
                    <BusyButton
                        className="btn primary"
                        busy={busy}
                        busyLabel="Saving…"
                        onClick={() => {
                            if (mode === 'now') return void save({ on: true, message, endsAt: end(Date.now()) }, 'Maintenance mode is on');
                            const t = new Date(start).getTime();
                            if (!(t > Date.now())) return setErr('Pick a start time in the future.');
                            void save({ on: false, message, startsAt: new Date(t).toISOString(), endsAt: end(t) }, `Maintenance planned for ${when(new Date(t).toISOString())}`);
                        }}
                    >
                        <Icon name="lock" size={15} /> {mode === 'now' ? 'Turn on now' : 'Plan it'}
                    </BusyButton>
                </>
            )}
            {err && <p style={{ color: 'var(--bad)', fontSize: 13, margin: '6px 0 0' }}>{err}</p>}
        </section>
    );
};

export const SystemPage = () => {
    const { dataMode, sync, auth, setView, tabsOff } = useStore();
    const [info, setInfo] = useState<Info | null>(null);
    const [err, setErr] = useState('');
    const [at, setAt] = useState(0);
    const load = async () => {
        try {
            setInfo(await request<Info>('/api/system', { timeout: 15000 }));
            setErr('');
        } catch (e) {
            setErr(e instanceof ApiError ? e.message : String(e));
        }
        setAt(Date.now());
    };
    useEffect(() => {
        if (dataMode !== 'cloud') return;
        void load();
        const t = window.setInterval(() => document.visibilityState === 'visible' && void load(), 60000);
        return () => window.clearInterval(t);
    }, [dataMode]);

    const browser = (
        <Card title="This browser" icon="eye">
            <Row k="App build" v={`${appVersion}${builtAt ? ` · built ${when(builtAt)}` : ''}`} />
            <Row k="Data" v={dataMode === 'cloud' ? `Server (${sync?.status ?? '…'})` : 'This browser only (demo)'} />
            <Row k="Call servers" v={iceMode() === 'turn' || iceMode() === 'turn-static' ? 'STUN + TURN' : 'STUN only'} />
            <Row k="Online" v={navigator.onLine ? 'Yes' : 'No'} />
        </Card>
    );

    if (dataMode !== 'cloud')
        return (
            <div className="syspage">
                <p className="muted">Vinner is running without the server, so everything is saved in this browser. Start it with <code>npm run dev</code> or <code>npm start</code> to see the server, database and maintenance controls here.</p>
                <div className="sysgrid">{browser}</div>
            </div>
        );

    const d = info?.database;
    const c = info?.calls;
    const bad = info?.checks.filter((x) => x.level === 'bad').length ?? 0;
    return (
        <div className="syspage">
            <div className="row" style={{ justifyContent: 'space-between', marginBottom: 12 }}>
                <span className="muted" style={{ fontSize: 13 }}>{at ? `Updated ${new Date(at).toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit', second: '2-digit' })}, refreshes every minute` : 'Loading…'}</span>
                <button className="btn sm" onClick={() => void load()}><Icon name="repeat" size={14} /> Refresh</button>
            </div>
            {err && <div className="sysbad" role="alert">Couldn't reach the server: {err}</div>}
            {!info && !err && <LoadingBlock label="Loading system status…" rows={4} />}
            {info && (
                <>
                    <MaintenanceCard m={info.maintenance} onSaved={(m) => setInfo({ ...info, maintenance: m })} />
                    {info.checks.length > 0 && (
                        <section className={`syscard syschecks${bad ? ' s-bad' : ' s-warn'}`}>
                            <h3><Icon name="flame" size={16} /> To fix before launch ({info.checks.length})</h3>
                            <ul>
                                {info.checks.map((x) => (
                                    <li key={x.title} className={x.level}>
                                        <b>{x.title}</b>
                                        <span>{x.fix}</span>
                                    </li>
                                ))}
                            </ul>
                        </section>
                    )}
                    <div className="sysgrid">
                        <Card title="App" icon="grid" status="ok">
                            <Row k="Version" v={`${info.app.version}${info.app.sha ? ` · ${info.app.sha.slice(0, 7)}` : ''}`} />
                            <Row k="Branch" v={info.app.branch} />
                            {info.app.message && <Row k="Commit" v={info.app.message} />}
                            <Row k="Running since" v={`${when(info.app.startedAt)} (${dur(info.app.uptimeSec)})`} />
                            <Row k="Node" v={info.app.node} />
                        </Card>
                        <Card title="Hosting" icon="external">
                            <Row k="Platform" v={info.hosting.platform} />
                            <Row k="Environment" v={info.hosting.env} />
                            <Row k="Region" v={info.hosting.region} />
                            <Row k="Address" v={info.hosting.url ? <a href={info.hosting.url} target="_blank" rel="noopener noreferrer">{info.hosting.url.replace(/^https?:\/\//, '')}</a> : window.location.host} />
                            <Row k="Server" v={`${info.hosting.os} · ${info.hosting.cpus} CPU · ${info.hosting.memoryMb} MB in use`} />
                        </Card>
                        <Card title="Database" icon="clipboard" status={!d?.ok ? 'bad' : d.kind === 'file' ? 'warn' : (d.latencyMs ?? 0) > 800 ? 'warn' : 'ok'}>
                            <Row k="Type" v={d?.kind === 'neon' ? 'Neon Postgres' : d?.kind === 'postgres' ? 'Postgres' : 'File on the server'} />
                            {!d?.ok && <Row k="Error" v={<span style={{ color: 'var(--bad)' }}>{d?.error}</span>} />}
                            <Row k="Engine" v={d?.engine} />
                            <Row k="Host" v={d?.host ? `${d.host}${d.pooled ? ' (pooled)' : ''}` : ''} />
                            <Row k="Database" v={[d?.database, d?.region].filter(Boolean).join(' · ')} />
                            <Row k="Response time" v={d?.latencyMs !== undefined ? `${d.latencyMs} ms` : ''} />
                            <Row k="Size" v={`${size(d?.sizeBytes)} · ${d?.records ?? 0} records · ${d?.auditRows ?? 0} log entries`} />
                            {d?.pool && <Row k="Connections" v={`${d.pool.total} open, ${d.pool.idle} idle, ${d.pool.waiting} waiting (max ${d.pool.max})`} />}
                            {d?.quiet && (
                                <Row
                                    k="Kept quiet"
                                    v={d.quiet.checks ? `${Math.round((100 * d.quiet.fromMemory) / d.quiet.checks)}% of ${d.quiet.checks.toLocaleString('en-IN')} change checks answered without the database (since ${when(new Date(d.quiet.since).toISOString())})` : 'No change checks yet'}
                                />
                            )}
                        </Card>
                        <Card title="Video calls" icon="video" status={c?.turnMode === 'stun-only' ? 'warn' : 'ok'}>
                            <Row k="Call server" v={c?.separateSignaling ? c.signalUrl : c?.signaling.servers ? 'On this server (/signal)' : 'Not running here'} />
                            <Row k="Right now" v={c ? `${c.signaling.sockets} connected · ${c.signaling.live} live sessions · ${c.signaling.rooms} rooms` : ''} />
                            <Row k="TURN relay" v={c?.turnProvider === 'None' ? 'Not set up' : c?.turnProvider} />
                            <Row k="Servers" v={<span className="sysurls">{(c?.iceUrls ?? iceServers().flatMap((s) => [s.urls].flat()).map(String)).map((u) => <code key={u}>{u}</code>)}</span>} />
                        </Card>
                        <Card title="Call alerts" icon="phone" status={info.alerts.configured ? 'ok' : 'warn'}>
                            <Row k="Web Push" v={info.alerts.configured ? 'Ready' : 'Off (web-push package missing)'} />
                            <Row k="Devices signed up" v={info.alerts.devices} />
                        </Card>
                        {browser}
                    </div>
                    <style>{activityCss + securityCss}</style>
                    {auth?.kind === 'tech' && <SecurityAlerts />}
                    <ActivityPanel />
                    {auth?.kind === 'tech' && (
                        <p style={{ marginTop: 12 }}>
                            <button className="btn sm ghost" onClick={() => openActivityFor('')}>
                                <Icon name="clock" size={13} /> Open Activity log
                            </button>
                        </p>
                    )}
                    {auth?.kind === 'admin' && !tabsOff.includes('activity') && (
                        <p style={{ marginTop: 12 }}>
                            <button className="btn sm ghost" onClick={() => setView('activity')}>
                                <Icon name="clock" size={13} /> Open Activity
                            </button>
                        </p>
                    )}
                </>
            )}
        </div>
    );
};

