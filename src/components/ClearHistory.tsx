// Navin: clear past sessions (attended, missed, cancelled) from the history: the last week, the last month,
// a custom date range or everything, for all clients or one. Booked and live sessions are never touched;
// invoices stay. Asks for confirmation (typing CLEAR for big clears) and can be undone right after.
import { useMemo, useState } from 'react';
import type { Session } from '../data';
import { useStore } from '../store';
import { Field, Icon, Modal } from '../ui';

type Range = 'week' | 'month' | 'all' | 'custom';
const RANGES: Array<[Range, string, string]> = [
    ['week', 'Last 7 days', 'Sessions from the past week'],
    ['month', 'Last 30 days', 'Sessions from the past month'],
    ['custom', 'Custom dates', 'Pick a from and to date'],
    ['all', 'All history', 'Every past session'],
];
const dayStr = (t: number) => {
    const d = new Date(t);
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};
const isPast = (s: Session, now: number) => s.status === 'completed' || s.status === 'missed' || (s.status === 'cancelled' && Date.parse(s.start) <= now);

export const ClearHistoryModal = ({ clientId, onClose }: { clientId?: string; onClose: () => void }) => {
    const { state, update, notify } = useStore();
    const now = Date.now();
    const [range, setRange] = useState<Range>('week');
    const [who, setWho] = useState(clientId ?? 'all');
    const [from, setFrom] = useState(dayStr(now - 30 * 864e5));
    const [to, setTo] = useState(dayStr(now));
    const [logsToo, setLogsToo] = useState(false);
    const [typed, setTyped] = useState('');
    const [sure, setSure] = useState(false);

    const picked = useMemo(() => {
        const lo = range === 'week' ? now - 7 * 864e5 : range === 'month' ? now - 30 * 864e5 : range === 'custom' ? Date.parse(`${from}T00:00:00`) : -Infinity;
        const hi = range === 'custom' ? Date.parse(`${to}T23:59:59`) : Infinity;
        return state.sessions.filter((s) => (who === 'all' || s.clientId === who) && isPast(s, now) && Date.parse(s.start) >= lo && Date.parse(s.start) <= hi);
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [state.sessions, range, who, from, to]);
    const ids = new Set(picked.map((s) => s.id));
    const logs = state.logs.filter((l) => l.sessionId && ids.has(l.sessionId));
    const by = (st: Session['status']) => picked.filter((s) => s.status === st).length;
    const big = range === 'all' || picked.length > 20;
    const badDates = range === 'custom' && (!from || !to || from > to);
    const ok = picked.length > 0 && !badDates && (big ? typed.trim().toUpperCase() === 'CLEAR' : sure);
    const whoName = who === 'all' ? 'all clients' : state.clients.find((c) => c.id === who)?.name ?? 'this client';

    const clear = () => {
        const before = { sessions: state.sessions, logs: state.logs };
        update((s) => ({
            ...s,
            sessions: s.sessions.filter((x) => !ids.has(x.id)),
            logs: logsToo ? s.logs.filter((l) => !(l.sessionId && ids.has(l.sessionId))) : s.logs,
        }));
        notify(`${picked.length} ${picked.length === 1 ? 'session' : 'sessions'} cleared from the history${logsToo && logs.length ? `, with ${logs.length} workout logs` : ''}`, () =>
            update((s) => ({ ...s, sessions: before.sessions, logs: before.logs })),
        );
        onClose();
    };

    return (
        <Modal
            title="Clear session history"
            onClose={onClose}
            footer={
                <>
                    <button className="btn ghost" onClick={onClose}>
                        Cancel
                    </button>
                    <button className="btn danger" disabled={!ok} onClick={clear}>
                        <Icon name="trash" size={14} /> Clear {picked.length || ''} {picked.length === 1 ? 'session' : 'sessions'}
                    </button>
                </>
            }
        >
            <style>{clearCss}</style>
            <div className="chx">
                <div className="chxranges" role="radiogroup" aria-label="What to clear">
                    {RANGES.map(([id, label, sub]) => (
                        <button key={id} role="radio" aria-checked={range === id} className={`chxr${range === id ? ' on' : ''}${id === 'all' ? ' bad' : ''}`} onClick={() => (setRange(id), setTyped(''), setSure(false))}>
                            <b>{label}</b>
                            <small>{sub}</small>
                        </button>
                    ))}
                </div>
                {range === 'custom' && (
                    <div className="chxdates">
                        <Field label="From">
                            <input className="input" type="date" value={from} max={to} onChange={(e) => setFrom(e.target.value)} />
                        </Field>
                        <Field label="To">
                            <input className="input" type="date" value={to} min={from} max={dayStr(now)} onChange={(e) => setTo(e.target.value)} />
                        </Field>
                    </div>
                )}
                {!clientId && (
                    <Field label="Clients">
                        <select className="input" value={who} onChange={(e) => setWho(e.target.value)}>
                            <option value="all">All clients</option>
                            {state.clients.map((c) => (
                                <option key={c.id} value={c.id}>
                                    {c.name}
                                </option>
                            ))}
                        </select>
                    </Field>
                )}
                <div className={`chxsum${picked.length ? '' : ' none'}`}>
                    {badDates ? (
                        <span>The From date must be before the To date.</span>
                    ) : picked.length ? (
                        <>
                            <b>
                                {picked.length} past {picked.length === 1 ? 'session' : 'sessions'} for {whoName}
                            </b>
                            <span>
                                {by('completed')} attended · {by('missed')} missed · {by('cancelled')} cancelled
                            </span>
                        </>
                    ) : (
                        <span>Nothing to clear for this choice.</span>
                    )}
                </div>
                <ul className="chxnote">
                    <li>Booked and live sessions are not touched.</li>
                    <li>Invoices and payments stay as they are.</li>
                    <li>Attendance, streaks and Analytics for these dates will no longer count them.</li>
                </ul>
                {logs.length > 0 && (
                    <label className="cnsame">
                        <input type="checkbox" checked={logsToo} onChange={(e) => setLogsToo(e.target.checked)} /> Also delete the {logs.length} workout {logs.length === 1 ? 'log' : 'logs'} (sets, weights, personal bests) from these sessions
                    </label>
                )}
                {picked.length > 0 &&
                    !badDates &&
                    (big ? (
                        <Field label="Type CLEAR to confirm">
                            <input className="input" autoComplete="off" value={typed} onChange={(e) => setTyped(e.target.value)} placeholder="CLEAR" />
                        </Field>
                    ) : (
                        <label className="cnsame chxsure">
                            <input type="checkbox" checked={sure} onChange={(e) => setSure(e.target.checked)} /> Yes, clear these {picked.length} {picked.length === 1 ? 'session' : 'sessions'}
                        </label>
                    ))}
            </div>
        </Modal>
    );
};

const clearCss = `
.chx{display:flex;flex-direction:column;gap:12px}
.chxranges{display:grid;grid-template-columns:1fr 1fr;gap:8px}
.chxr{display:flex;flex-direction:column;gap:2px;padding:10px 12px;border-radius:12px;border:1.5px solid var(--line);background:var(--surface);font:inherit;color:inherit;text-align:left;cursor:pointer}
.chxr b{font-size:14px}
.chxr small{font-size:12px;color:var(--muted)}
.chxr.on{border-color:var(--accent);background:color-mix(in srgb,var(--accent) 7%,var(--surface))}
.chxr.bad.on{border-color:var(--bad);background:color-mix(in srgb,var(--bad) 7%,var(--surface))}
.chxdates{display:grid;grid-template-columns:1fr 1fr;gap:8px}
.chxsum{display:flex;flex-direction:column;gap:2px;padding:10px 12px;border-radius:12px;background:color-mix(in srgb,var(--bad) 8%,transparent);font-size:13.5px}
.chxsum.none{background:var(--line2);color:var(--muted)}
.chxsum span{font-size:12.5px;color:var(--muted)}
.chxnote{margin:0;padding-left:18px;font-size:12.5px;color:var(--muted);display:flex;flex-direction:column;gap:2px}
.cnsame{display:flex;align-items:flex-start;gap:8px;font-size:13.5px;cursor:pointer}
.cnsame input{width:16px;height:16px;margin-top:2px;accent-color:var(--bad);flex:none}
.chxsure{font-weight:650}
@media (max-width:480px){.chxranges,.chxdates{grid-template-columns:1fr}}
`;
