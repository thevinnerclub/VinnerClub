// Maintenance mode for everyone (kept small, loaded with the app): a full-screen notice for clients while it is on,
// a notice before planned maintenance, and a reminder bar for the admin. The System page turns it on and off.
import { useEffect, useState } from 'react';
import { request } from '../cloud/api';
import { useStore } from '../store';
import { Icon } from '../ui';

export interface Maint {
    on: boolean;
    active: boolean;
    message?: string;
    startsAt?: string;
    endsAt?: string;
    setAt?: string;
}
const when = (iso?: string) => (iso ? new Date(iso).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' }) : '–');

/** Everyone: the maintenance screen for clients, a notice before planned maintenance, and a reminder for the admin. */
export const MaintenanceGate = () => {
    const { dataMode, role, auth, setView, state } = useStore();
    const [m, setM] = useState<Maint | null>(null);
    useEffect(() => {
        if (dataMode !== 'cloud') return;
        let on = true;
        let last = 0;
        let active = false;
        const check = () => {
            last = Date.now();
            return request<{ maintenance?: Maint }>('/api/public', { auth: false, timeout: 8000 })
                .then((r) => {
                    if (!on) return;
                    active = !!r.maintenance?.active;
                    setM(r.maintenance ?? null);
                })
                .catch(() => undefined);
        };
        void check();
        // Only while the app is on screen: every 60 s, or every 20 s while maintenance is on so clients get back quickly
        const t = window.setInterval(() => {
            if (document.visibilityState === 'hidden') return;
            if (Date.now() - last >= (active ? 20000 : 60000)) void check();
        }, 5000);
        const onVis = () => document.visibilityState === 'visible' && Date.now() - last > 15000 && void check();
        const on503 = (e: Event) => {
            const d = (e as CustomEvent<Maint>).detail;
            if (d && on) {
                active = !!d.active;
                setM(d);
            }
        };
        document.addEventListener('visibilitychange', onVis);
        window.addEventListener('vinner-maintenance', on503);
        return () => {
            on = false;
            window.clearInterval(t);
            document.removeEventListener('visibilitychange', onVis);
            window.removeEventListener('vinner-maintenance', on503);
        };
    }, [dataMode]);
    if (!m || (!m.active && !m.startsAt)) return null;
    const soon = !m.active && m.startsAt && Date.parse(m.startsAt) - Date.now() < 48 * 3600e3;
    if ((auth?.kind === 'admin' || auth?.kind === 'tech') && role.kind === 'trainer')
        return m.active ? (
            <button
                className="maintbar admin"
                onClick={() => {
                    try {
                        window.localStorage.setItem('vinner-settings-tab', 'system');
                    } catch {
                        // fine
                    }
                    window.dispatchEvent(new CustomEvent('vinner-settings-tab', { detail: 'system' }));
                    setView('settings');
                }}
            >
                <Icon name="lock" size={15} /> Maintenance mode is on. Clients can't use Vinner. <u>Open Settings, System</u>
            </button>
        ) : null;
    if (m.active)
        return (
            <div className="maintscreen" role="alertdialog" aria-label="Maintenance">
                <div>
                    <span className="maintic"><Icon name="lock" size={28} /></span>
                    <h2>Back soon</h2>
                    <p>{m.message || 'Vinner is getting an upgrade.'}</p>
                    {m.endsAt && <p className="muted">Expected back by {when(m.endsAt)}.</p>}
                    <p className="muted" style={{ fontSize: 13 }}>{state.trainer.name}'s team · This page checks again by itself.</p>
                </div>
            </div>
        );
    return soon ? (
        <div className="maintbar" role="status">
            <Icon name="clock" size={15} /> Planned maintenance {when(m.startsAt)}
            {m.endsAt ? ` to ${new Date(m.endsAt).toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit' })}` : ''}. Vinner will be unavailable for a short while.
        </div>
    ) : null;
};


export const systemCss = `
.syspage{max-width:1100px}
.sysgrid{display:grid;grid-template-columns:repeat(auto-fill,minmax(300px,1fr));gap:12px;margin-top:12px}
.syscard{position:relative;padding:14px 16px;border:1px solid var(--line);border-radius:16px;background:var(--surface)}
.syscard h3{display:flex;align-items:center;gap:8px;margin:0 0 10px;font-size:15px}
.sysdot{width:9px;height:9px;border-radius:50%;margin-left:auto;background:var(--good)}
.syscard.s-warn .sysdot{background:#E3B341}
.syscard.s-bad .sysdot{background:var(--bad)}
.syscard dl{display:grid;grid-template-columns:auto minmax(0,1fr);gap:6px 14px;margin:0;font-size:13.5px}
.syscard dt{color:var(--muted)}
.syscard dd{margin:0;min-width:0;overflow-wrap:anywhere}
.sysurls{display:flex;flex-direction:column;gap:2px}
.sysurls code{font-size:11.5px;background:var(--line2);padding:1px 6px;border-radius:5px;width:fit-content;max-width:100%;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.syschecks{margin-top:12px;border-left:4px solid #E3B341}
.syschecks.s-bad{border-left-color:var(--bad)}
.syschecks ul{list-style:none;margin:0;padding:0;display:flex;flex-direction:column;gap:8px}
.syschecks li{display:flex;flex-direction:column;padding-left:12px;border-left:3px solid #E3B341;font-size:13.5px}
.syschecks li.bad{border-left-color:var(--bad)}
.syschecks li.info{border-left-color:var(--line)}
.syschecks li span{color:var(--muted);font-size:12.5px}
.sysmaint{display:flex;flex-direction:column;gap:10px;align-items:flex-start}
.sysmaint.on{border-color:var(--bad);background:var(--bad-soft)}
.sysmaint.soon{border-color:#E3B341;background:var(--warn-soft)}
.sysmaint .seg{margin-bottom:2px}
.sysmstate{margin:0;font-size:14px}
.sysmmsg{margin:0;font-style:italic;color:var(--muted)}
.sysfield{display:flex;flex-direction:column;gap:4px;width:100%;font-size:12.5px;color:var(--muted)}
.sysrow2{display:flex;gap:10px;width:100%;flex-wrap:wrap}
.sysrow2 .sysfield{flex:1;min-width:180px}
.sysbad{padding:10px 14px;border-radius:12px;background:var(--bad-soft);color:var(--bad);margin-bottom:12px}
.maintbar{position:sticky;top:0;z-index:35;display:flex;align-items:center;justify-content:center;gap:8px;width:100%;padding:8px 14px;border:0;background:#3A2F12;color:#FCE7B2;font:inherit;font-size:13.5px;text-align:center}
.maintbar.admin{background:#B42318;color:#fff;cursor:pointer}
.maintscreen{position:fixed;inset:0;z-index:95;display:grid;place-items:center;padding:24px;text-align:center;background:var(--night,#14181C);color:#fff}
.maintscreen>div{max-width:380px;display:flex;flex-direction:column;align-items:center;gap:8px}
.maintscreen h2{margin:6px 0 0;font-size:26px}
.maintscreen p{margin:0;color:#E6EDF3}
.maintscreen .muted{color:#AEB7C0}
.maintic{width:64px;height:64px;border-radius:50%;display:grid;place-items:center;background:rgba(255,255,255,.08);color:var(--energy-light)}
`;
