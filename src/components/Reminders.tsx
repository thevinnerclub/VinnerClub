// Session reminders for the coach: cards that pop up before a session (with a chime), the notification bell,
// and the settings. Phone alerts come from the server (server/reminders.js); this covers the open app.
import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { LEAD_CHOICES, notifyOf, type NotifySettings } from '../data';
import { addNotif, dueReminders, isDone, markAllRead, markDone, markRead, clearNotifs, nextReminder, scanEvents, settleNotifs, stillOpen, useNotifs, type Due, type Notif, type NotifKind } from '../notify';
import { enablePush, pushIsOn, pushSupported, needsHomeScreen } from '../cloud/push';
import { ApiError, request } from '../cloud/api';
import { BusyButton } from './Busy';
import { useStore } from '../store';
import { Avatar, fmtDay, fmtTime, Icon } from '../ui';

const SNOOZE_MS = 5 * 60000;

/**
 * Open Settings on the General tab and bring "Remind me before sessions" into view, highlighted.
 * (Settings loads on demand, so wait for the section to appear.)
 */
export const goToReminderSettings = (setView: (v: 'settings') => void) => {
    try {
        window.localStorage.setItem('vinner-settings-tab', 'notify');
    } catch {
        // fine
    }
    window.dispatchEvent(new CustomEvent('vinner-settings-tab', { detail: 'notify' }));
    setView('settings');
    const t0 = Date.now();
    const find = () => {
        const el = document.getElementById('remind-settings');
        if (!el) {
            if (Date.now() - t0 < 4000) window.setTimeout(find, 80);
            return;
        }
        el.scrollIntoView({ behavior: 'smooth', block: 'center' });
        el.classList.remove('remflash');
        void el.offsetWidth; // restart the highlight
        el.classList.add('remflash');
        window.setTimeout(() => el.classList.remove('remflash'), 2400);
        (el.querySelector('input[role="switch"]') as HTMLInputElement | null)?.focus({ preventScroll: true });
    };
    window.setTimeout(find, 60);
};
let ctx: AudioContext | null = null;
/** A soft two-note chime. */
export const chime = () => {
    try {
        ctx ??= new (window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext)();
        const t = ctx.currentTime;
        [880, 1318.5].forEach((f, i) => {
            const o = ctx!.createOscillator();
            const g = ctx!.createGain();
            o.type = 'sine';
            o.frequency.value = f;
            g.gain.setValueAtTime(0.0001, t + i * 0.18);
            g.gain.exponentialRampToValueAtTime(0.18, t + i * 0.18 + 0.02);
            g.gain.exponentialRampToValueAtTime(0.0001, t + i * 0.18 + 0.6);
            o.connect(g).connect(ctx!.destination);
            o.start(t + i * 0.18);
            o.stop(t + i * 0.18 + 0.65);
        });
    } catch {
        // no sound on this device
    }
};
const minsTo = (start: number) => Math.max(0, Math.round((start - Date.now()) / 60000));

interface Card extends Due {
    shownAt: number;
}

/** Runs while Navin is signed in: shows reminder cards before each session. */
export const SessionReminders = () => {
    const { state, setView } = useStore();
    const [cards, setCards] = useState<Card[]>([]);
    const snooze = useRef(new Map<string, { until: number; due: Due }>());
    const n = notifyOf(state);
    const stateRef = useRef(state);
    stateRef.current = state;
    const [, tick] = useState(0);

    const nameOf = (d: Due) => {
        const s = d.sessions[0];
        return d.sessions.length > 1 ? `${s.groupName || 'Group class'} · ${d.sessions.length} clients` : stateRef.current.clients.find((c) => c.id === s.clientId)?.name ?? 'Client';
    };
    const whatOf = (d: Due) => stateRef.current.templates.find((t) => t.id === d.sessions[0].templateId)?.name ?? '';

    const show = (d: Due, fromPush = false) => {
        markDone(d.key);
        const s = stateRef.current;
        const settings = notifyOf(s);
        setCards((cs) => (cs.some((c) => c.key === d.key) ? cs : [...cs, { ...d, shownAt: Date.now() }].slice(-3)));
        addNotif({ id: d.key, at: Date.now(), kind: 'reminder', title: `${nameOf(d)} in ${minsTo(d.start)} min`, body: [whatOf(d), fmtTime(new Date(d.start).toISOString())].filter(Boolean).join(' · '), start: d.start, sessionIds: d.sessions.map((x) => x.id) });
        if (settings.sound) chime();
        try {
            navigator.vibrate?.([120, 80, 120]);
        } catch {
            // fine
        }
        // Tab in the background and no phone alerts here: show a system notification from the page
        if (!fromPush && document.visibilityState === 'hidden' && !pushIsOn() && typeof Notification !== 'undefined' && Notification.permission === 'granted') {
            void navigator.serviceWorker?.getRegistration().then((r) =>
                r?.showNotification(`Session in ${minsTo(d.start)} min`, { body: nameOf(d), tag: `vinner-rem-${d.key}`, icon: '/icons/icon-192.png' }),
            );
        }
    };
    const showRef = useRef(show);
    showRef.current = show;

    useEffect(() => {
        const check = () => {
            const now = Date.now();
            const s = stateRef.current;
            for (const d of dueReminders(s.sessions, s.notify, now, isDone)) showRef.current(d);
            for (const [k, v] of snooze.current) {
                if (now >= v.until) {
                    snooze.current.delete(k);
                    const still = s.sessions.some((x) => v.due.sessions.some((y) => y.id === x.id && x.status === 'scheduled'));
                    if (still && v.due.start > now) setCards((cs) => [...cs.filter((c) => c.key !== k), { ...v.due, shownAt: now }].slice(-3)), notifyOf(s).sound && chime();
                }
            }
            // drop cards for sessions that started, were cancelled or went live
            setCards((cs) => cs.filter((c) => c.start > now - 60000 && c.sessions.some((x) => s.sessions.find((y) => y.id === x.id)?.status === 'scheduled')));
            tick((x) => x + 1);
        };
        check();
        const t = window.setInterval(check, 10000);
        const onMsg = (e: MessageEvent) => {
            const m = e.data as { vinner?: string; key?: string };
            if (m?.vinner === 'reminder' || m?.vinner === 'reminder-open') {
                check();
                if (m.vinner === 'reminder-open') setView('sessions');
            }
        };
        navigator.serviceWorker?.addEventListener('message', onMsg);
        return () => {
            window.clearInterval(t);
            navigator.serviceWorker?.removeEventListener('message', onMsg);
        };
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);

    if (!n.sessionReminders || !cards.length) return null;
    const close = (k: string) => setCards((cs) => cs.filter((c) => c.key !== k));
    return createPortal(
        <div className="remstack" role="region" aria-label="Session reminders">
            {cards.map((c) => {
                const s = c.sessions[0];
                const client = state.clients.find((x) => x.id === s.clientId);
                const m = minsTo(c.start);
                return (
                    <div key={c.key} className="remcard" role="alert">
                        <div className="remtop">
                            <span className="rembell"><Icon name="clock" size={16} /></span>
                            <b>{m <= 0 ? 'Starting now' : `Starts in ${m} min`}</b>
                            <span className="remtime">{fmtTime(new Date(c.start).toISOString())}</span>
                            <button className="remx" aria-label="Dismiss" onClick={() => close(c.key)}><Icon name="x" size={15} /></button>
                        </div>
                        <div className="remwho">
                            {c.sessions.length > 1 ? (
                                <span className="remgroup"><Icon name="users" size={18} /></span>
                            ) : (
                                <Avatar name={client?.name ?? 'Client'} size={38} />
                            )}
                            <div>
                                <b>{nameOf(c)}</b>
                                <small>{[whatOf(c), `${s.durationMin} min`].filter(Boolean).join(' · ')}</small>
                            </div>
                        </div>
                        <div className="remacts">
                            <button className="btn sm primary" onClick={() => (close(c.key), setView('sessions'))}><Icon name="video" size={14} /> Open session</button>
                            {c.start - Date.now() > SNOOZE_MS + 30000 && (
                                <button className="btn sm" onClick={() => (snooze.current.set(c.key, { until: Date.now() + SNOOZE_MS, due: c }), close(c.key))}>Snooze 5 min</button>
                            )}
                        </div>
                    </div>
                );
            })}
        </div>,
        document.body,
    );
};

/**
 * Watches for things that need Navin (client requests, client cancellations, payments due or overdue) and adds
 * them to the bell. The first look after opening the app is quiet; anything new after that gets a chime and a toast.
 */
export const CoachEvents = () => {
    const { state, notify } = useStore();
    const first = useRef(true);
    const seen = useRef(new Set<string>());
    useEffect(() => {
        const t = window.setTimeout(() => {
            const items = scanEvents(state);
            const fresh: Notif[] = [];
            for (const n of items) {
                if (seen.current.has(n.id)) continue;
                seen.current.add(n.id);
                if (addNotif(n) && !first.current) fresh.push(n);
            }
            settleNotifs((n) => stillOpen(state, n));
            first.current = false;
            const loud = fresh.filter((n) => n.kind !== 'payment');
            if (loud.length) {
                if (notifyOf(state).sound) chime();
                notify(loud.length === 1 ? loud[0].title : `${loud.length} new notifications`);
            }
        }, 400);
        return () => window.clearTimeout(t);
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [state.sessions, state.invoices, state.notify]);
    return null;
};

const KIND: Record<NotifKind, { icon: string; label: string; view: 'sessions' | 'finance' }> = {
    reminder: { icon: 'clock', label: 'Reminder', view: 'sessions' },
    request: { icon: 'repeat', label: 'Request', view: 'sessions' },
    cancel: { icon: 'x', label: 'Cancelled', view: 'sessions' },
    payment: { icon: 'wallet', label: 'Payment', view: 'finance' },
};
const FILTERS: Array<[string, string]> = [
    ['all', 'All'],
    ['open', 'Needs you'],
    ['reminder', 'Reminders'],
    ['payment', 'Payments'],
];

/** The bell with the notification list. */
export const NotifBell = ({ compact = false }: { compact?: boolean }) => {
    const { setView } = useStore();
    const list = useNotifs();
    const [open, setOpen] = useState(false);
    const [filter, setFilter] = useState('all');
    const unread = list.filter((n) => !n.read).length;
    const openCount = list.filter((n) => n.kind !== 'reminder' && !n.done).length;
    const shown = list.filter((n) => (filter === 'all' ? true : filter === 'open' ? n.kind !== 'reminder' && !n.done : filter === 'payment' ? n.kind === 'payment' : n.kind === filter));
    return (
        <span className="nbwrap">
            <button className={`nbbtn${compact ? ' compact' : ''}`} aria-label={unread ? `Notifications, ${unread} new` : 'Notifications'} aria-expanded={open} onClick={() => setOpen((o) => !o)}>
                <Icon name="bell" size={18} />
                {unread > 0 && <span className="nbdot">{unread > 9 ? '9+' : unread}</span>}
            </button>
            {open &&
                createPortal(
                    <div className="nbback" onMouseDown={(e) => e.target === e.currentTarget && setOpen(false)}>
                        <div className="nbpanel" role="dialog" aria-label="Notifications">
                            <div className="nbhead">
                                <b>Notifications</b>
                                {unread > 0 && <button className="linkbtn" onClick={markAllRead}>Mark all read</button>}
                                <button className="remx" aria-label="Close" onClick={() => setOpen(false)}><Icon name="x" size={15} /></button>
                            </div>
                            <div className="nbfilters" role="group" aria-label="Show">
                                {FILTERS.map(([k, l]) => (
                                    <button key={k} className={`chip${filter === k ? ' on' : ''}`} aria-pressed={filter === k} onClick={() => setFilter(k)}>
                                        {l}
                                        {k === 'open' && openCount > 0 ? <b>{openCount}</b> : null}
                                    </button>
                                ))}
                            </div>
                            {shown.length ? (
                                <ul className="nblist">
                                    {shown.map((n) => {
                                        const k = KIND[n.kind] ?? KIND.reminder;
                                        return (
                                            <li key={n.id}>
                                                <button
                                                    className={`k-${n.kind}${n.read ? '' : ' new'}${n.done ? ' done' : ''}`}
                                                    onClick={() => {
                                                        markRead(n.id);
                                                        setOpen(false);
                                                        setView(k.view);
                                                    }}
                                                >
                                                    <span className="nbic"><Icon name={k.icon} size={15} /></span>
                                                    <span className="nbtext">
                                                        <b>{n.title}</b>
                                                        <small>{n.body}</small>
                                                        <em>
                                                            {k.label} · {fmtDay(new Date(n.at).toISOString())}, {fmtTime(new Date(n.at).toISOString())}
                                                            {n.done ? ' · done' : ''}
                                                        </em>
                                                    </span>
                                                </button>
                                            </li>
                                        );
                                    })}
                                </ul>
                            ) : (
                                <p className="nbempty"><Icon name="bell" size={22} /> {list.length ? 'Nothing here.' : 'No notifications yet. Reminders, client requests, cancellations and payments show up here.'}</p>
                            )}
                            <div className="nbfoot">
                                <button className="linkbtn" onClick={() => (setOpen(false), goToReminderSettings(setView))}>Reminder settings</button>
                                {list.length > 0 && <button className="linkbtn muted" onClick={clearNotifs}>Clear all</button>}
                            </div>
                        </div>
                    </div>,
                    document.body,
                )}
        </span>
    );
};

/** Settings > General: session reminders. */
export const ReminderSettings = () => {
    const { state, update, notify, dataMode } = useStore();
    const n = notifyOf(state);
    const set = (p: Partial<NotifySettings>, msg?: string) => {
        update((s) => ({ ...s, notify: { ...notifyOf(s), ...p } }));
        if (msg) notify(msg);
    };
    const [pushState, setPushState] = useState(pushIsOn() ? 'on' : '');
    const [busy, setBusy] = useState(false);
    const [testing, setTesting] = useState(false);
    const next = nextReminder(state.sessions, state.notify);
    const nextWho = next ? (next.s.groupId ? next.s.groupName || 'Group class' : state.clients.find((c) => c.id === next.s.clientId)?.name ?? 'Client') : '';
    const toggleLead = (m: number) => {
        const has = n.leadMinutes.includes(m);
        if (has && n.leadMinutes.length === 1) return notify('Keep at least one reminder time.');
        set({ leadMinutes: has ? n.leadMinutes.filter((x) => x !== m) : [...n.leadMinutes, m] });
    };
    const turnOn = async () => {
        setBusy(true);
        const r = await enablePush(true);
        setPushState(r);
        setBusy(false);
        notify(r === 'on' ? 'Alerts are on for this device' : r === 'denied' ? 'Alerts are blocked in this browser. Allow notifications in the site settings.' : r === 'homescreen' ? 'On iPhone, add Vinner to the Home Screen first, then turn alerts on there.' : r === 'noserver' ? 'Alerts need the Vinner server running.' : "Couldn't turn alerts on.");
    };
    const test = async () => {
        setTesting(true);
        try {
            const r = await request<{ sent: number; serverReminders: boolean }>('/api/reminders/test', { method: 'POST', body: {} });
            notify(r.sent ? `Test sent to ${r.sent} ${r.sent === 1 ? 'device' : 'devices'}` : 'No device has alerts turned on yet.');
        } catch (e) {
            notify(e instanceof ApiError ? e.message : "Couldn't send a test.");
        } finally {
            setTesting(false);
        }
    };
    return (
        <section className="section setsec" id="remind-settings">
            <h2>Session reminders</h2>
            <p className="muted setsub">A reminder with a chime before each session, in the app and on your phone. Group classes get one reminder.</p>
            <label className="setrow">
                <span className="settext">
                    <b>Remind me before sessions</b>
                    <small>{n.sessionReminders ? (next ? `Next: ${nextWho} at ${fmtTime(next.s.start)} (reminder at ${fmtTime(new Date(next.at).toISOString())}, ${fmtDay(next.s.start)})` : 'No upcoming sessions booked.') : 'Off'}</small>
                </span>
                <span className={`setswitch${n.sessionReminders ? ' on' : ''}`}>
                    <input type="checkbox" role="switch" checked={n.sessionReminders} onChange={(e) => set({ sessionReminders: e.target.checked }, e.target.checked ? 'Session reminders on' : 'Session reminders off')} />
                    <i aria-hidden />
                </span>
            </label>
            {n.sessionReminders && (
                <>
                    <div className="remlead">
                        <b>When</b>
                        <div className="remchips" role="group" aria-label="Minutes before the session">
                            {LEAD_CHOICES.map((m) => (
                                <button key={m} className={`chip${n.leadMinutes.includes(m) ? ' on' : ''}`} aria-pressed={n.leadMinutes.includes(m)} onClick={() => toggleLead(m)}>
                                    {m < 60 ? `${m} min` : '1 hour'} before
                                </button>
                            ))}
                        </div>
                        <small className="muted">Pick one or more. Default: 10 min before.</small>
                    </div>
                    <label className="setrow">
                        <span className="settext">
                            <b>Play a chime</b>
                            <small>A short sound when a reminder pops up in the app.</small>
                        </span>
                        <span className={`setswitch${n.sound ? ' on' : ''}`}>
                            <input type="checkbox" role="switch" checked={n.sound} onChange={(e) => set({ sound: e.target.checked })} />
                            <i aria-hidden />
                        </span>
                    </label>
                    <label className="setrow">
                        <span className="settext">
                            <b>Alerts on phone and laptop</b>
                            <small>Arrive even when Vinner is closed or the phone is locked.{dataMode !== 'cloud' ? ' Needs the Vinner server.' : ''}</small>
                        </span>
                        <span className={`setswitch${n.push ? ' on' : ''}`}>
                            <input type="checkbox" role="switch" checked={n.push} onChange={(e) => set({ push: e.target.checked })} />
                            <i aria-hidden />
                        </span>
                    </label>
                    {n.push && dataMode === 'cloud' && (
                        <div className="rempush">
                            <span className={`remstatus${pushState === 'on' ? ' on' : ''}`}>
                                <i /> {pushState === 'on' ? 'On for this device' : !pushSupported() ? "This browser can't receive alerts" : needsHomeScreen() ? 'iPhone: add Vinner to the Home Screen first' : 'Not on for this device yet'}
                            </span>
                            {pushState !== 'on' && pushSupported() && (
                                <BusyButton className="btn sm primary" busy={busy} busyLabel="Turning on…" onClick={() => void turnOn()}><Icon name="bell" size={14} /> Turn on for this device</BusyButton>
                            )}
                            <BusyButton className="btn sm" busy={testing} busyLabel="Sending…" onClick={() => void test()}>Send a test</BusyButton>
                        </div>
                    )}
                    <button className="btn sm ghost" style={{ alignSelf: 'flex-start', marginTop: 6 }} onClick={() => chime()}><Icon name="volume" size={14} /> Hear the chime</button>
                </>
            )}
            <h3 className="remsub">Also notify me when</h3>
            {(
                [
                    ['requests', 'A client asks to move a session', 'With their reason and the time they would like.'],
                    ['cancellations', 'A client cancels a session', 'With their reason.'],
                    ['payments', 'A payment is due today or overdue', 'In the bell, and one phone alert each morning at 9.'],
                ] as Array<['requests' | 'cancellations' | 'payments', string, string]>
            ).map(([k, label, sub]) => (
                <label key={k} className="setrow">
                    <span className="settext">
                        <b>{label}</b>
                        <small>{sub}</small>
                    </span>
                    <span className={`setswitch${n[k] ? ' on' : ''}`}>
                        <input type="checkbox" role="switch" checked={n[k]} onChange={(e) => set({ [k]: e.target.checked } as Partial<NotifySettings>)} />
                        <i aria-hidden />
                    </span>
                </label>
            ))}
            <small className="muted">These also go to your phone when "Alerts on phone and laptop" is on.</small>
        </section>
    );
};

export const reminderCss = `
.remstack{position:fixed;top:76px;right:20px;z-index:70;display:flex;flex-direction:column;gap:10px;width:min(360px,calc(100vw - 24px))}
@keyframes remIn{from{opacity:0;transform:translateY(-10px) scale(.98)}to{opacity:1;transform:none}}
.remcard{background:var(--surface,#fff);border:1px solid var(--line);border-left:4px solid var(--energy,#C2410C);border-radius:16px;box-shadow:0 18px 44px rgba(20,24,28,.22);padding:12px 14px;display:flex;flex-direction:column;gap:10px;animation:remIn .25s cubic-bezier(.2,.8,.2,1)}
.remtop{display:flex;align-items:center;gap:8px}
.remtop b{font-size:14px;color:var(--energy,#C2410C)}
.rembell{width:28px;height:28px;border-radius:50%;display:grid;place-items:center;background:rgba(var(--energy-rgb,194,65,12),.12);color:var(--energy,#C2410C);animation:remRing 1.2s ease-in-out 2}
@keyframes remRing{0%,100%{transform:rotate(0)}20%{transform:rotate(-14deg)}40%{transform:rotate(12deg)}60%{transform:rotate(-8deg)}80%{transform:rotate(5deg)}}
.remtime{margin-left:auto;font-size:12.5px;color:var(--muted);font-variant-numeric:tabular-nums}
.remx{width:28px;height:28px;border-radius:8px;border:0;background:none;color:var(--muted);display:grid;place-items:center;cursor:pointer}
.remx:hover{background:var(--line2);color:inherit}
.remwho{display:flex;gap:10px;align-items:center;min-width:0}
.remwho>div{display:flex;flex-direction:column;min-width:0}
.remwho b{font-size:15px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.remwho small{font-size:12.5px;color:var(--muted)}
.remgroup{width:38px;height:38px;border-radius:50%;display:grid;place-items:center;background:var(--night,#14181C);color:#fff;flex:none}
.remacts{display:flex;gap:8px}
.remacts .btn{flex:1;justify-content:center}
.nbwrap{position:relative;display:inline-flex}
.nbbtn{position:relative;width:38px;height:38px;border-radius:12px;border:1px solid var(--line);background:var(--surface,#fff);color:inherit;display:grid;place-items:center;cursor:pointer}
.nbbtn.compact{width:34px;height:34px;border-radius:10px;background:rgba(255,255,255,.08);border-color:rgba(255,255,255,.15);color:#fff}
.nbbtn:hover{border-color:var(--accent)}
.nbdot{position:absolute;top:-5px;right:-5px;min-width:18px;height:18px;padding:0 4px;border-radius:9px;background:var(--energy,#C2410C);color:#fff;font-size:11px;font-weight:800;display:grid;place-items:center;border:2px solid var(--surface,#fff);box-sizing:border-box}
.nbback{position:fixed;inset:0;z-index:72}
.nbpanel{position:fixed;top:70px;right:20px;width:min(380px,calc(100vw - 24px));max-height:min(560px,calc(100dvh - 100px));display:flex;flex-direction:column;background:var(--surface,#fff);border:1px solid var(--line);border-radius:16px;box-shadow:0 20px 50px rgba(0,0,0,.22);animation:remIn .18s}
.nbhead{display:flex;align-items:center;gap:10px;padding:12px 14px;border-bottom:1px solid var(--line2)}
.nbhead b{font-size:15px;margin-right:auto}
.nblist{list-style:none;margin:0;padding:6px;overflow-y:auto;flex:1}
.nblist button{display:flex;gap:10px;width:100%;padding:10px;border:0;border-radius:10px;background:none;font:inherit;color:inherit;text-align:left;cursor:pointer}
.nblist button:hover{background:var(--line2)}
.nblist button.new{background:rgba(var(--accent-rgb,31,111,235),.06)}
.nblist button.new .nbic{background:var(--energy,#C2410C);color:#fff}
.nbic{width:30px;height:30px;border-radius:50%;flex:none;display:grid;place-items:center;background:var(--line2);color:var(--muted)}
.nbtext{display:flex;flex-direction:column;gap:1px;min-width:0}
.nbtext b{font-size:13.5px}
.nbtext small{font-size:12.5px;color:var(--muted)}
.nbtext em{font-style:normal;font-size:11.5px;color:var(--muted)}
.nbempty{display:flex;flex-direction:column;align-items:center;gap:8px;padding:30px 20px;text-align:center;color:var(--muted);font-size:13.5px;margin:0}
.nbfoot{display:flex;justify-content:space-between;padding:10px 14px;border-top:1px solid var(--line2);font-size:13px}
.setsec.remflash{animation:remFlash 2.4s ease-out}
@keyframes remFlash{0%,35%{box-shadow:0 0 0 3px var(--energy,#C2410C),0 10px 30px rgba(var(--energy-rgb,194,65,12),.18)}100%{box-shadow:0 0 0 0 transparent}}
#remind-settings{scroll-margin-top:90px}
.remsub{margin:14px 0 2px;font-size:12.5px;font-weight:700;letter-spacing:.05em;text-transform:uppercase;color:var(--muted);padding-top:12px;border-top:1px solid var(--line2)}
.nbfilters{display:flex;gap:6px;padding:8px 12px 4px;flex-wrap:wrap}
.nbfilters .chip{font-size:12.5px;padding:4px 10px}
.nbfilters .chip b{margin-left:4px;background:var(--energy,#C2410C);color:#fff;border-radius:9px;padding:0 6px;font-size:11px}
.nblist button.k-request .nbic{background:rgba(var(--accent-rgb,31,111,235),.12);color:var(--accent)}
.nblist button.k-cancel .nbic{background:var(--bad-soft,#FDECEA);color:var(--bad)}
.nblist button.k-payment .nbic{background:var(--warn-soft,#FFF4D6);color:#9A6700}
.nblist button.new.k-request .nbic{background:var(--accent);color:#fff}
.nblist button.new.k-cancel .nbic{background:var(--bad);color:#fff}
.nblist button.new.k-payment .nbic{background:#E3B341;color:#fff}
.nblist button.done{opacity:.55}
.nblist button.done b{text-decoration:line-through;text-decoration-color:rgba(0,0,0,.3)}
.remlead{display:flex;flex-direction:column;gap:8px;padding:10px 0}
.remlead>b{font-size:14px}
.remchips{display:flex;flex-wrap:wrap;gap:6px}
.rempush{display:flex;gap:8px;align-items:center;flex-wrap:wrap;padding:6px 0 2px}
.remstatus{display:inline-flex;align-items:center;gap:6px;font-size:13px;color:var(--muted);margin-right:auto}
.remstatus i{width:8px;height:8px;border-radius:50%;background:#E3B341}
.remstatus.on i{background:var(--good)}
.remstatus.on{color:var(--good)}
@media (max-width:640px){
 .remstack{top:calc(64px + env(safe-area-inset-top));left:12px;right:12px;width:auto}
 .nbpanel{top:calc(60px + env(safe-area-inset-top));left:8px;right:8px;width:auto}
}
`;
