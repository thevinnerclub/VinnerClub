import { useMemo, useState } from 'react';
import { clientById } from '../data';
import { Arrange } from './Arrange';
import type { Session } from '../data';
import { useNow, useStore } from '../store';
import { Avatar, Badge, fmtDay, fmtTime, Icon, sameDay } from '../ui';
import { useCalls } from '../video/CallProvider';
import { MyCameraBar } from '../video/MyCameraBar';
import { Hero } from '../fun/Hero';
import { ReelCard } from '../fun/ReelCard';
import { coachReel } from '../fun/reelClips';
import { streakFor } from '../streak';
import { greeting, quoteOfDay, todayLabel } from '../fun/quotes';
import { useMe } from '../roles';
import { ClientSessions } from './ClientSessions';
import { LiveStage } from './LiveStage';
import { toUnits, type Unit } from './liveUtils';
import { ScheduleModal } from './ScheduleModal';
import { SessionHistory } from './SessionHistory';
import { ScheduleSendModal } from './SendDoc';
import { CancelModal, ClientRequests, RescheduleModal, StartNowModal, when } from './SessionActions';
import { GuestLinkCard } from '../video/guests';

export const statusBadge = (s: Session['status']) =>
    s === 'completed' ? <Badge tone="good">Attended</Badge>
    : s === 'missed' ? <Badge tone="bad">Missed</Badge>
    : s === 'cancelled' ? <Badge tone="neutral">Cancelled</Badge>
    : s === 'live' ? <Badge tone="acc">Live</Badge>
    : <Badge tone="neutral">Scheduled</Badge>;

export const Sessions = () => {
    const { role } = useStore();
    return role.kind === 'trainer' ? <TrainerSessions /> : <ClientSessions clientId={role.clientId} />;
};

const TrainerSessions = () => {
    const meFirst = useMe().first;
    const { state, update } = useStore();
    const calls = useCalls();
    const now = useNow(30000);
    const [scheduling, setScheduling] = useState(false);
    const [startingNow, setStartingNow] = useState(false);
    const [sendSched, setSendSched] = useState(false);
    const [act, setAct] = useState<{ kind: 'move' | 'cancel'; sessions: Session[]; focus?: Session } | null>(null);
    const today = new Date(now);

    const byClient = (id: string) => clientById(state, id);
    const byTpl = (id: string) => state.templates.find((t) => t.id === id);

    const live = state.sessions.filter((s) => s.status === 'live');

    const todays = useMemo(
        () => state.sessions.filter((s) => sameDay(new Date(s.start), today)).sort((a, b) => a.start.localeCompare(b.start)),
        [state.sessions, now],
    );
    const upNext = toUnits(todays.filter((s) => s.status === 'scheduled'));
    const doneToday = todays.filter((s) => s.status === 'completed');
    const minutesToday = doneToday.reduce((a, s) => a + (s.minutesAttended ?? 0), 0);
    const upcoming = state.sessions
        .filter((s) => (s.status === 'scheduled' || (s.status === 'cancelled' && s.cancelledBy === 'trainer')) && !sameDay(new Date(s.start), today) && new Date(s.start).getTime() > now)
        .sort((a, b) => a.start.localeCompare(b.start))
        .slice(0, 12);
    // Everyone still booked in the same class, so moving or cancelling can cover the whole class
    const classOf = (s: Session) => (s.groupId ? state.sessions.filter((x) => x.groupId === s.groupId && x.status === s.status) : [s]);

    const patchMany = (ids: Set<string>, p: Partial<Session>) =>
        update((s) => ({ ...s, sessions: s.sessions.map((x) => (ids.has(x.id) ? { ...x, ...p } : x)) }));

    const startUnit = (u: Unit) => {
        patchMany(new Set(u.sessions.map((s) => s.id)), { status: 'live', startedAt: new Date().toISOString(), currentExercise: 0 });
        if (!calls.stream) void calls.start();
    };

    return (
        <>
            <Hero
                foldKey="trainer"
                foldMs={[15000, 15000]}
                scene={<ReelCard {...coachReel(state, now)} />}
                kicker={todayLabel()}
                title={`${greeting()}, ${meFirst}`}
                sub={
                    live.length
                        ? `${live.length} ${live.length === 1 ? 'client' : 'clients'} live right now · ${upNext.length} still to come today`
                        : upNext.length
                          ? `${upNext.length} still to come today. Time to warm up.`
                          : "Today's schedule is done. Recovery counts too."
                }
                quote={quoteOfDay()}
                countdownTo={!live.length && upNext.length ? upNext[0].sessions[0].start : undefined}
                countdownLabel="Next session in"
                chips={[
                    { icon: 'video', value: live.length, label: 'live now' },
                    { icon: 'flame', value: state.clients.filter((c) => streakFor(state, c.id).weeks >= 2).length, label: 'clients on a streak' },
                    { icon: 'clock', value: minutesToday, label: 'min coached today' },
                ]}
            />
            <Arrange
                storageKey="hybrix-layout-sessions"
                blocks={[
                    { id: 'today', label: 'Today at a glance', node: (
                        <>
                    <div className="kpis">
                        <div className="kpi"><div className="l">Clients live now</div><div className="v">{live.length}</div></div>
                        <div className="kpi"><div className="l">Still to come today</div><div className="v">{upNext.length}</div></div>
                        <div className="kpi"><div className="l">Completed today</div><div className="v">{doneToday.length}</div></div>
                        <div className="kpi"><div className="l">Minutes coached today</div><div className="v">{minutesToday}</div></div>
                    </div>
                        </>
                    ) },
                    { id: 'control', label: 'Control room', node: (
                        <>
                    <section className="section">
                        <div className="sechead">
                            <h2>Control room</h2>
                            <div className="row" style={{ gap: 8 }}>
                                <button className="btn" onClick={() => setStartingNow(true)}>
                                    <Icon name="play" size={15} /> Start now
                                </button>
                                <button className="btn primary" onClick={() => setScheduling(true)}>
                                    <Icon name="plus" size={16} /> Schedule session or class
                                </button>
                            </div>
                        </div>
                        {live.length ? (
                            <LiveStage live={live} />
                        ) : (
                            <>
                                <GuestLinkCard />
                                <MyCameraBar />
                                <div className="card empty">
                                    No sessions are live right now. Start one from today's list below, or{' '}
                                    <button className="linkbtn" onClick={() => setStartingNow(true)}>
                                        start an unplanned session now
                                    </button>
                                    .
                                </div>
                            </>
                        )}
                    </section>
                        </>
                    ) },
                    { id: 'requests', label: 'Client requests', node: (
                        <>
                    <ClientRequests />
                        </>
                    ) },
                    { id: 'todaylist', label: 'Today', node: (
                        <>
                    <section className="section">
                        <div className="sechead">
                            <h2>Today</h2>
                            <span className="muted" style={{ fontSize: 13 }}>Clients can join only after you start a session, until its end time</span>
                        </div>
                        {upNext.length ? (
                            <div className="card">
                                {upNext.map((u, i) => {
                                    const s = u.sessions[0];
                                    const names = u.sessions.map((x) => byClient(x.clientId)?.name ?? 'Client');
                                    const mins = Math.round((new Date(s.start).getTime() - now) / 60000);
                                    return (
                                        <div key={u.key} className="row" style={{ padding: '12px 14px', borderTop: i ? '1px solid var(--line2)' : 0, justifyContent: 'space-between' }}>
                                            <div className="row" style={{ gap: 12, minWidth: 0, flexWrap: 'nowrap' }}>
                                                <div className="num" style={{ width: 74, fontWeight: 600, flex: 'none' }}>{fmtTime(s.start)}</div>
                                                {u.name ? (
                                                    <span className="avatar" style={{ width: 30, height: 30, background: 'var(--accent)' }} aria-hidden>
                                                        <Icon name="users" size={16} />
                                                    </span>
                                                ) : (
                                                    <Avatar name={names[0]} size={30} />
                                                )}
                                                <div style={{ minWidth: 0 }}>
                                                    <div style={{ fontWeight: 600 }}>
                                                        {u.name ?? names[0]}
                                                        {u.sessions.some((x) => x.request?.status === 'pending') && (
                                                            <>
                                                                {' '}
                                                                <Badge tone="warn">Wants to move</Badge>
                                                            </>
                                                        )}
                                                    </div>
                                                    <div className="muted" style={{ fontSize: 13 }}>
                                                        {u.name ? `${names.length} clients: ${names.map((n) => n.split(' ')[0]).join(', ')}` : byTpl(s.templateId)?.name} · {s.durationMin} min
                                                    </div>
                                                </div>
                                            </div>
                                            <div className="row">
                                                <span className="muted" style={{ fontSize: 13 }}>
                                                    {mins > 0 ? `in ${mins >= 60 ? `${Math.floor(mins / 60)} h ${mins % 60} min` : `${mins} min`}` : mins > -5 ? 'due now' : `${-mins} min late`}
                                                </span>
                                                <button className="btn sm ghost" onClick={() => setAct({ kind: 'move', sessions: u.sessions })}>
                                                    <Icon name="repeat" size={14} /> Reschedule
                                                </button>
                                                <button className="btn sm ghost danger" onClick={() => setAct({ kind: 'cancel', sessions: u.sessions })}>Cancel</button>
                                                <button className="btn sm primary" onClick={() => startUnit(u)}>
                                                    <Icon name="play" size={14} /> {u.name ? 'Start class' : 'Start'}
                                                </button>
                                            </div>
                                        </div>
                                    );
                                })}
                            </div>
                        ) : (
                            <div className="card empty">Nothing else on today's schedule.</div>
                        )}
                    </section>
                        </>
                    ) },
                    { id: 'upcoming', label: 'Upcoming', node: (
                        <>
                    <section className="section">
                        <div className="sechead">
                            <h2>Upcoming</h2>
                            <button className="btn sm" onClick={() => setSendSched(true)}>
                                <Icon name="send" size={14} /> Send schedule PDF
                            </button>
                        </div>
                        <div className="tablewrap">
                            <table className="fit hc3 hc4">
                                <thead><tr><th>When</th><th>Client</th><th>Class</th><th>Workout</th><th>Duration</th><th>Change</th></tr></thead>
                                <tbody>
                                    {upcoming.map((s) => {
                                        const off = s.status === 'cancelled';
                                        return (
                                            <tr key={s.id} className={off ? 'rowoff' : undefined}>
                                                <td className="num">
                                                    {fmtDay(s.start)}, {fmtTime(s.start)}
                                                    {s.movedFrom && !off && <div className="muted" style={{ fontSize: 12 }}>Moved from {when(s.movedFrom)}</div>}
                                                </td>
                                                <td>
                                                    {byClient(s.clientId)?.name}
                                                    {s.request?.status === 'pending' && (
                                                        <>
                                                            {' '}
                                                            <Badge tone="warn">Wants to move</Badge>
                                                        </>
                                                    )}
                                                    {off && (
                                                        <>
                                                            {' '}
                                                            <Badge tone="neutral">Cancelled</Badge>
                                                        </>
                                                    )}
                                                </td>
                                                <td>{s.groupName ?? <span className="muted">1-on-1</span>}</td>
                                                <td>{byTpl(s.templateId)?.name}</td>
                                                <td className="num">{s.durationMin} min</td>
                                                <td>
                                                    <span className="row" style={{ gap: 4, flexWrap: 'nowrap' }}>
                                                        {off ? (
                                                            <button className="btn sm" onClick={() => setAct({ kind: 'move', sessions: classOf(s), focus: s })}>
                                                                Rebook
                                                            </button>
                                                        ) : (
                                                            <>
                                                                <button className="btn sm ghost" onClick={() => setAct({ kind: 'move', sessions: classOf(s), focus: s })}>
                                                                    <Icon name="repeat" size={14} /> Move
                                                                </button>
                                                                <button className="btn sm ghost danger" onClick={() => setAct({ kind: 'cancel', sessions: classOf(s), focus: s })}>
                                                                    Cancel
                                                                </button>
                                                            </>
                                                        )}
                                                    </span>
                                                </td>
                                            </tr>
                                        );
                                    })}
                                    {!upcoming.length && <tr><td colSpan={6} className="empty">No upcoming sessions booked.</td></tr>}
                                </tbody>
                            </table>
                        </div>
                    </section>
                        </>
                    ) },
                    { id: 'history', label: 'Session history', node: (
                        <>
                    <SessionHistory />
                        </>
                    ) },
                ]}
            />
            {scheduling && <ScheduleModal onClose={() => setScheduling(false)} />}
            {startingNow && <StartNowModal onClose={() => setStartingNow(false)} />}
            {sendSched && <ScheduleSendModal onClose={() => setSendSched(false)} />}
            {act?.kind === 'move' && <RescheduleModal sessions={act.sessions} focus={act.focus} as="trainer" onClose={() => setAct(null)} />}
            {act?.kind === 'cancel' && (
                <CancelModal
                    sessions={act.sessions}
                    focus={act.focus}
                    as="trainer"
                    onClose={() => setAct(null)}
                    onReschedule={() => setAct({ ...act, kind: 'move' })}
                />
            )}
        </>
    );
};
