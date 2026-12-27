// Past sessions, a page at a time, with filters for status, month and (for Navin) client.
import { ClearHistoryModal } from './ClearHistory';
import { clientById } from '../data';
import { useMemo, useRef, useState } from 'react';
import type { Session } from '../data';
import { useNow, useStore } from '../store';
import { Avatar, Badge, fmtDay, fmtTime, Icon } from '../ui';
import { timingDoc } from './docs';
import { ScheduleSendModal, SendDocModal } from './SendDoc';
import { Pager, usePager } from './Pager';
import { statusBadge } from './Sessions';
import { SessionDetail } from './SessionDetail';

type Filter = 'all' | 'completed' | 'missed' | 'cancelled';
const FILTERS: Array<[Filter, string]> = [
    ['all', 'All'],
    ['completed', 'Attended'],
    ['missed', 'Missed'],
    ['cancelled', 'Cancelled'],
];
const PAGE = 8;
const monthKey = (iso: string) => iso.slice(0, 7);
const monthLabel = (k: string) => {
    const [y, m] = k.split('-').map(Number);
    return new Date(y, m - 1, 1).toLocaleDateString('en-IN', { month: 'long', year: 'numeric' });
};

/** clientId set: one client's history (the client's own page). Unset: Navin's history across all clients. */
export const SessionHistory = ({ clientId, title = 'Session history' }: { clientId?: string; title?: string }) => {
    const { state, role, openLogger, colors } = useStore();
    const [timingFor, setTimingFor] = useState<Session | null>(null);
    const [detailId, setDetailId] = useState<string | null>(null);
    const detail = detailId ? state.sessions.find((x) => x.id === detailId) : undefined;
    const [summary, setSummary] = useState(false);
    const [clearing, setClearing] = useState(false);
    const now = useNow(60000);
    const trainer = role.kind === 'trainer';
    const [filter, setFilter] = useState<Filter>('all');
    const [month, setMonth] = useState('all');
    const [who, setWho] = useState(clientId ?? 'all');
    const top = useRef<HTMLElement>(null);
    const coach = state.trainer.name;
    const name = (id: string) => clientById(state, id)?.name ?? 'Former client';
    const tpl = (id: string) => state.templates.find((t) => t.id === id)?.name ?? 'Workout';
    const logged = useMemo(() => new Set(state.logs.map((l) => l.sessionId).filter(Boolean)), [state.logs]);

    // Past = attended or missed, or cancelled (Navin's future cancellations stay in Upcoming)
    const past = useMemo(
        () =>
            state.sessions
                .filter(
                    (s) =>
                        (who === 'all' || s.clientId === who) &&
                        (s.status === 'completed' || s.status === 'missed' || (s.status === 'cancelled' && (!trainer || new Date(s.start).getTime() <= now))),
                )
                .sort((a, b) => b.start.localeCompare(a.start)),
        [state.sessions, who, trainer, now],
    );
    const months = useMemo(() => Array.from(new Set(past.map((s) => monthKey(s.start)))), [past]);
    const inMonth = month === 'all' ? past : past.filter((s) => monthKey(s.start) === month);
    const count = (f: Filter) => (f === 'all' ? inMonth.length : inMonth.filter((s) => s.status === f).length);
    const rows = filter === 'all' ? inMonth : inMonth.filter((s) => s.status === filter);
    const pager = usePager(rows, PAGE, `${filter}|${month}|${who}`);
    const showClient = trainer && who === 'all';
    const mins = inMonth.filter((s) => s.status === 'completed').reduce((a, s) => a + (s.minutesAttended ?? 0), 0);

    const logCell = (s: Session) => {
        if (s.status !== 'completed') return <span className="muted">-</span>;
        if (logged.has(s.id)) return <Badge tone="good">Logged</Badge>;
        // Clients can log a session for 2 weeks; Navin any time
        if (trainer || now - new Date(s.start).getTime() < 14 * 864e5)
            return (
                <button className="btn sm" onClick={() => openLogger({ clientId: s.clientId, sessionId: s.id })}>
                    Log sets
                </button>
            );
        return <span className="muted">-</span>;
    };

    return (
        <section className="section pganchor" ref={top}>
            <div className="sechead histhead">
                <div style={{ minWidth: 0 }}>
                    <h2>{title}</h2>
                    {inMonth.length > 0 && (
                        <div className="muted" style={{ fontSize: 12.5, marginTop: 2 }}>
                            {month === 'all' ? 'All time' : monthLabel(month)} · {Math.floor(mins / 60)} h {mins % 60} m trained
                        </div>
                    )}
                </div>
                <div className="histsel">
                    {trainer && past.length > 0 && (
                        <button className="btn sm ghost danger" onClick={() => setClearing(true)} title="Clear past sessions">
                            <Icon name="trash" size={14} /> Clear history
                        </button>
                    )}
                    {(!trainer || who !== 'all') && past.length > 0 && (
                        <button className="btn sm" onClick={() => setSummary(true)}>
                            <Icon name={trainer ? 'send' : 'copy'} size={14} /> {trainer ? 'Send summary PDF' : 'Summary PDF'}
                        </button>
                    )}
                    {trainer && !clientId && (
                        <select className="input" aria-label="Client" value={who} onChange={(e) => setWho(e.target.value)}>
                            <option value="all">All clients</option>
                            {state.clients.map((c) => (
                                <option key={c.id} value={c.id}>
                                    {c.name}
                                </option>
                            ))}
                        </select>
                    )}
                    {months.length > 1 && (
                        <select className="input" aria-label="Month" value={month} onChange={(e) => setMonth(e.target.value)}>
                            <option value="all">All months</option>
                            {months.map((m) => (
                                <option key={m} value={m}>
                                    {monthLabel(m)}
                                </option>
                            ))}
                        </select>
                    )}
                </div>
            </div>
            {past.length > 0 && (
                <div className="chips histchips" role="group" aria-label="Filter by status">
                    {FILTERS.map(([f, l]) => {
                        const n = count(f);
                        if (!n && f !== 'all' && filter !== f) return null;
                        return (
                            <button key={f} className="chip" aria-pressed={filter === f} onClick={() => setFilter(f)}>
                                {l} <b>{n}</b>
                            </button>
                        );
                    })}
                </div>
            )}
            <div className="tablewrap">
                <table className="fit">
                    <thead>
                        <tr>
                            <th>Date</th>
                            {showClient && <th>Client</th>}
                            <th>Workout</th>
                            <th>Status</th>
                            <th className="right">Minutes</th>
                            <th className="right">Calories</th>
                            <th>Workout log and report</th>
                        </tr>
                    </thead>
                    <tbody key={`${pager.page}|${filter}|${month}|${who}`} className="histbody">
                        {pager.items.map((s) => (
                            <tr
                                key={s.id}
                                className="histrow"
                                tabIndex={0}
                                title="Show session details"
                                onClick={(e) => {
                                    if (!(e.target as HTMLElement).closest('button, a, select, input')) setDetailId(s.id);
                                }}
                                onKeyDown={(e) => {
                                    if (e.target === e.currentTarget && (e.key === 'Enter' || e.key === ' ')) {
                                        e.preventDefault();
                                        setDetailId(s.id);
                                    }
                                }}
                            >
                                <td className="num">
                                    {fmtDay(s.start)}
                                    <div className="muted" style={{ fontSize: 12 }}>
                                        {fmtTime(s.start)}
                                    </div>
                                </td>
                                {showClient && (
                                    <td>
                                        <div className="row" style={{ flexWrap: 'nowrap', gap: 8 }}>
                                            <Avatar name={name(s.clientId)} size={24} />
                                            {name(s.clientId)}
                                        </div>
                                    </td>
                                )}
                                <td>
                                    {tpl(s.templateId)}
                                    {(s.groupName || s.unplanned) && (
                                        <div className="muted" style={{ fontSize: 12 }}>
                                            {[trainer ? s.groupName : '', s.unplanned ? 'Unplanned' : ''].filter(Boolean).join(' · ')}
                                        </div>
                                    )}
                                </td>
                                <td>
                                    {statusBadge(s.status)}
                                    {s.status === 'cancelled' && (s.cancelledBy || s.cancelReason) && (
                                        <div className="muted" style={{ fontSize: 12, marginTop: 3 }}>
                                            {s.cancelledBy === 'client' ? (trainer ? `By ${name(s.clientId).split(' ')[0]}` : 'By you') : s.cancelledBy === 'trainer' ? (trainer ? 'By you' : `By ${coach}`) : ''}
                                            {s.cancelReason ? `${s.cancelledBy ? ': ' : ''}${s.cancelReason}` : ''}
                                        </div>
                                    )}
                                </td>
                                <td className="num right">{s.minutesAttended ?? '-'}</td>
                                <td className="num right">{s.calories ?? '-'}</td>
                                <td>
                                    <span className="row" style={{ gap: 4, flexWrap: 'nowrap' }}>
                                        {logCell(s)}
                                        <button className="btn sm ghost" title="Session details" aria-label="Session details" onClick={() => setDetailId(s.id)}>
                                            <Icon name="right" size={14} /> Details
                                        </button>
                                        {s.status === 'completed' && (s.timeline ?? []).some((e) => e.k === 'set') && (
                                            <button className="btn sm ghost" title="Workout timing report" onClick={() => setTimingFor(s)}>
                                                <Icon name="clock" size={14} /> Timing
                                            </button>
                                        )}
                                    </span>
                                </td>
                            </tr>
                        ))}
                        {!pager.items.length && (
                            <tr>
                                <td colSpan={showClient ? 7 : 6} className="empty">
                                    {past.length ? 'No sessions match these filters.' : 'No past sessions yet.'}
                                </td>
                            </tr>
                        )}
                    </tbody>
                </table>
            </div>
            <Pager pager={pager} noun="sessions" anchor={top} />
            {detail && <SessionDetail session={detail} onClose={() => setDetailId(null)} />}
            <style>{'tr.histrow{cursor:pointer} tr.histrow:hover td,tr.histrow:focus-visible td{background:color-mix(in srgb,var(--accent) 5%,transparent)} tr.histrow:focus-visible{outline:2px solid var(--accent);outline-offset:-2px}'}</style>
            {timingFor &&
                (() => {
                    const d = timingDoc(state, colors, timingFor);
                    return d ? <SendDocModal doc={d} self={!trainer} onClose={() => setTimingFor(null)} /> : null;
                })()}
            {summary && <ScheduleSendModal clientId={who === 'all' ? clientId : who} kind="completed" self={!trainer} onClose={() => setSummary(false)} />}
            {clearing && <ClearHistoryModal clientId={clientId ?? (who !== 'all' ? who : undefined)} onClose={() => setClearing(false)} />}
        </section>
    );
};
