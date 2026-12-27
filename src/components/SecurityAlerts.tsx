// Settings > System (technical admin only): security alerts sent to Amit's phone and laptop.
import { useEffect, useState } from 'react';
import { enablePush, needsHomeScreen, pushIsOn, pushSupported } from '../cloud/push';
import { ApiError, request } from '../cloud/api';
import { BusyButton, LoadingBlock } from './Busy';
import { useStore } from '../store';
import { fmtDay, fmtTime, Icon } from '../ui';

interface SecSettings {
    on: boolean;
    failedThreshold: number;
    newAddress: boolean;
    serverErrors: boolean;
    backupDays: number;
    budget: boolean;
    maintenanceHours: number;
}
interface SecRes {
    settings: SecSettings;
    recent: Array<{ at: string; type: string; title: string; body: string }>;
    devices: number;
    serverChecks: boolean;
}

const Toggle = ({ on, set, label, sub, disabled }: { on: boolean; set: (v: boolean) => void; label: string; sub: string; disabled?: boolean }) => (
    <label className={`secrow${disabled ? ' off' : ''}`}>
        <input type="checkbox" checked={on} disabled={disabled} onChange={(e) => set(e.target.checked)} />
        <span>
            <b>{label}</b>
            <small>{sub}</small>
        </span>
    </label>
);

export const SecurityAlerts = () => {
    const { notify } = useStore();
    const [d, setD] = useState<SecRes | null>(null);
    const [err, setErr] = useState('');
    const [busy, setBusy] = useState(false);
    const [testing, setTesting] = useState(false);
    const [here, setHere] = useState(pushIsOn());
    const load = async () => {
        try {
            setD(await request<SecRes>('/api/security', { timeout: 10000 }));
            setErr('');
        } catch (e) {
            setErr(e instanceof ApiError ? e.message : String(e));
        }
    };
    useEffect(() => {
        void load();
    }, []);
    const save = async (patch: Partial<SecSettings>) => {
        if (!d) return;
        const next = { ...d.settings, ...patch };
        setD({ ...d, settings: next });
        try {
            const r = await request<{ settings: SecSettings }>('/api/security', { method: 'POST', body: next });
            setD((x) => (x ? { ...x, settings: r.settings } : x));
        } catch (e) {
            notify(e instanceof ApiError ? e.message : "Couldn't save the alert settings.");
            void load();
        }
    };
    const turnOn = async () => {
        setBusy(true);
        const r = await enablePush(true);
        setBusy(false);
        setHere(r === 'on');
        notify(r === 'on' ? 'Security alerts will come to this device' : r === 'denied' ? 'Notifications are blocked. Allow them in the site settings.' : r === 'homescreen' ? 'On iPhone, add Vinner to the Home Screen first, then turn alerts on there.' : r === 'noserver' ? 'Alerts need the Vinner server running.' : "Couldn't turn alerts on.");
        void load();
    };
    const test = async () => {
        setTesting(true);
        try {
            const r = await request<{ sent: number }>('/api/security/test', { method: 'POST', body: {} });
            notify(r.sent ? `Test alert sent to ${r.sent} ${r.sent === 1 ? 'device' : 'devices'}` : 'No device has alerts turned on yet.');
        } catch (e) {
            notify(e instanceof ApiError ? e.message : "Couldn't send a test.");
        } finally {
            setTesting(false);
        }
    };
    if (err) return <section className="syscard" style={{ marginTop: 12 }}><h3><Icon name="lock" size={16} /> Security alerts</h3><p style={{ color: 'var(--bad)' }}>{err}</p></section>;
    if (!d) return <section className="syscard" style={{ marginTop: 12 }}><LoadingBlock label="Loading security alerts…" rows={1} /></section>;
    const s = d.settings;
    const off = !s.on;
    return (
        <section className={`syscard secard${s.on ? '' : ' s-off'}`} style={{ marginTop: 12 }}>
            <div className="sechead">
                <h3><Icon name="lock" size={16} /> Security alerts</h3>
                <label className="secmaster">
                    <input type="checkbox" checked={s.on} onChange={(e) => void save({ on: e.target.checked })} />
                    <span>{s.on ? 'On' : 'Off'}</span>
                </label>
            </div>
            <p className="muted" style={{ margin: '0 0 10px' }}>Sent only to you, on every device where you turn alerts on. Each alert is also written to the activity log.</p>
            <div className="secdevice">
                <span>
                    <Icon name="bell" size={15} /> <b>{d.devices} {d.devices === 1 ? 'device' : 'devices'}</b> {here ? '· this one included' : '· not this one'}
                </span>
                {!here && pushSupported() && (
                    <BusyButton className="btn sm primary" busy={busy} busyLabel="Turning on…" onClick={() => void turnOn()}>Alert this device</BusyButton>
                )}
                {!pushSupported() && <small className="muted">{needsHomeScreen() ? 'On iPhone, add Vinner to the Home Screen first.' : 'This browser can’t show alerts.'}</small>}
                {d.devices > 0 && <BusyButton className="btn sm ghost" busy={testing} busyLabel="Sending…" onClick={() => void test()}>Send a test</BusyButton>}
            </div>
            <div className="secrows">
                <div className="secrow">
                    <span className="secnum">
                        <b>Many failed sign-ins</b>
                        <small>Alert when this many fail within 15 min, from anywhere</small>
                    </span>
                    <select value={s.failedThreshold} disabled={off} onChange={(e) => void save({ failedThreshold: Number(e.target.value) })} aria-label="Failed sign-ins before an alert">
                        {[5, 8, 10, 15, 25].map((n) => <option key={n} value={n}>{n} failures</option>)}
                    </select>
                </div>
                <Toggle on={s.newAddress} disabled={off} set={(v) => void save({ newAddress: v })} label="Admin sign-in from a new address" sub="When you or Navin sign in from an internet address not seen before (new Wi-Fi or phone network counts too)" />
                <Toggle on={s.serverErrors} disabled={off} set={(v) => void save({ serverErrors: v })} label="Server errors" sub="10 or more failed requests within 10 min" />
                <div className="secrow">
                    <span className="secnum">
                        <b>Backup overdue</b>
                        <small>Checked each morning at 10:00</small>
                    </span>
                    <select value={s.backupDays} disabled={off} onChange={(e) => void save({ backupDays: Number(e.target.value) })} aria-label="Backup overdue after">
                        <option value={0}>Off</option>
                        {[3, 7, 14, 30].map((n) => <option key={n} value={n}>After {n} days</option>)}
                    </select>
                </div>
                <Toggle on={s.budget} disabled={off} set={(v) => void save({ budget: v })} label="Video relay budget" sub="Once a day when 80% is used, or the month is heading past it" />
                <div className="secrow">
                    <span className="secnum">
                        <b>Maintenance left on</b>
                        <small>When it's on with no end time, so clients are locked out</small>
                    </span>
                    <select value={s.maintenanceHours} disabled={off} onChange={(e) => void save({ maintenanceHours: Number(e.target.value) })} aria-label="Maintenance alert after">
                        <option value={0}>Off</option>
                        {[1, 2, 4, 8].map((n) => <option key={n} value={n}>After {n} h</option>)}
                    </select>
                </div>
            </div>
            {!d.serverChecks && <p className="muted" style={{ fontSize: 12.5 }}>On Vercel only the sign-in and error alerts work. Backup, budget and maintenance checks need an always-on server (Render).</p>}
            <div className="secrecent">
                <b>Recent alerts</b>
                {d.recent.length ? (
                    <ul>
                        {d.recent.map((x, i) => (
                            <li key={i}>
                                <span>{x.title}</span>
                                <small>{fmtDay(x.at)}, {fmtTime(x.at)} · {x.body}</small>
                            </li>
                        ))}
                    </ul>
                ) : (
                    <small className="muted">None so far. All quiet.</small>
                )}
            </div>
        </section>
    );
};

export const securityCss = `
.sechead{display:flex;align-items:center;justify-content:space-between;gap:10px}
.secmaster{display:flex;align-items:center;gap:6px;font-weight:700;font-size:13px;cursor:pointer}
.secmaster input{width:18px;height:18px;accent-color:var(--accent)}
.secard.s-off .secrows{opacity:.55}
.secdevice{display:flex;align-items:center;gap:10px;flex-wrap:wrap;padding:10px 12px;border-radius:12px;background:var(--line2);margin-bottom:8px;font-size:13.5px}
.secdevice>span{display:flex;align-items:center;gap:6px;margin-right:auto}
.secrows{display:flex;flex-direction:column}
.secrow{display:flex;align-items:center;gap:12px;padding:10px 2px;border-bottom:1px solid var(--line2);cursor:pointer}
.secrow:last-child{border-bottom:0}
.secrow.off{cursor:default}
.secrow input[type=checkbox]{width:18px;height:18px;flex:none;accent-color:var(--accent)}
.secrow>span{display:flex;flex-direction:column;min-width:0;flex:1}
.secrow b{font-size:14px}
.secrow small{font-size:12.5px;color:var(--muted)}
.secrow select{flex:none;height:34px;border-radius:9px;border:1px solid var(--line);background:var(--surface);color:var(--ink);padding:0 8px;font:inherit;font-size:13px}
.secrecent{margin-top:10px;padding-top:10px;border-top:1px solid var(--line2)}
.secrecent b{font-size:13px}
.secrecent ul{list-style:none;margin:6px 0 0;padding:0;display:flex;flex-direction:column;gap:6px}
.secrecent li{display:flex;flex-direction:column;padding:6px 10px;border-left:3px solid var(--bad);background:color-mix(in srgb,var(--bad) 6%,transparent);border-radius:0 8px 8px 0}
.secrecent li span{font-weight:650;font-size:13.5px}
.secrecent li small{font-size:12px;color:var(--muted);overflow-wrap:anywhere}
@media (max-width:640px){.secrow{flex-wrap:wrap}.secrow select{width:100%}}
`;
