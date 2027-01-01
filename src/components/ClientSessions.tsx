import { sessionPlan } from '../data';
import { Hero } from '../fun/Hero';
import { ProfileChecklist } from './ProfileSetup';
import { AlertsPrompt } from '../video/IncomingCall';
import { ClientAnnouncements } from './Announcements';
import { useClientLayout } from '../clientPages';
import { ReelCard } from '../fun/ReelCard';
import { clientReel } from '../fun/reelClips';
import { Arrange } from './Arrange';
import { streakFor } from '../streak';
import { StreakCard } from './Streak';
import { daysAgo, statsFor } from '../metrics';
import { personalBests } from '../workouts';
import { heroTitle, QUOTES, quoteOfDay, todayLabel, useRotatingQuote } from '../fun/quotes';
import { useNow, useStore } from '../store';
import { ExerciseMedia, mediaFor } from '../exerciseMedia';
import { Avatar, Badge, fmtDay, fmtTime, Icon } from '../ui';
import { useCalls, type JoinState } from '../video/CallProvider';
import { CancelModal, RescheduleModal, when } from './SessionActions';
import { SessionHistory } from './SessionHistory';
import { AskSessionModal, askCss, MyAsks } from './SessionAsks';
import { ScheduleSendModal } from './SendDoc';
import { useState } from 'react';
import { BusyButton } from './Busy';
import { lookOf, type Session } from '../data';

const timeOf = (ms: number) => fmtTime(new Date(ms).toISOString());

export const JoinStatus = ({ js, coach, offline }: { js: JoinState; coach: string; offline?: boolean }) => {
    const waitQuote = useRotatingQuote(QUOTES.waiting(coach));
    const text: Record<JoinState, string> = {
        connecting: offline ? 'Reconnecting. One moment.' : 'Checking whether your session has started',
        waiting: `Waiting for ${coach} to start the session. You can join as soon as it starts.`,
        open: `${coach} has started the session. You can join now.`,
        over: "This session's time is over, so joining is closed.",
        ended: `${coach} ended the session, so joining is closed.`,
    };
    return (
        <>
            <div className={`joinstate ${js}`} role="status" aria-live="polite">
                {js === 'open' ? <span className="livedot" /> : js === 'waiting' || js === 'connecting' ? <span className="waitdot" /> : <Icon name="clock" size={15} />}
                <span>{text[js]}</span>
            </div>
            {js === 'waiting' && <p className="waitq">{waitQuote}</p>}
        </>
    );
};

export const ClientSessions = ({ clientId }: { clientId: string }) => {
    const { state } = useStore();
    const [act, setAct] = useState<{ kind: 'move' | 'cancel'; s: Session } | null>(null);
    const [schedPdf, setSchedPdf] = useState(false);
    const [asking, setAsking] = useState(false);
    const calls = useCalls();
    const layoutP = useClientLayout('mysessions');
    const now = useNow(30000);
    // Access rule: a client only ever sees their own sessions and their own trainer
    const mine = state.sessions.filter((s) => s.clientId === clientId);
    const client = state.clients.find((c) => c.id === clientId);
    const coach = state.trainer.name;
    const look = lookOf(state);

    // Whether joining is open comes from the call server (set when the coach starts or ends),
    // so it is right even when the coach is on another device.
    const js = calls.joinState;
    const rs = calls.myRoomState;
    const isOpen = js === 'open';

    const current =
        mine.find((s) => s.status === 'live') ??
        mine
            .filter((s) => s.status === 'scheduled' && new Date(s.start).getTime() + s.durationMin * 60000 > now)
            .sort((a, b) => a.start.localeCompare(b.start))[0];
    const tpl = current ? sessionPlan(state, current) : undefined;
    const upcoming = mine
        .filter((s) => s.status === 'scheduled' && s.id !== current?.id && new Date(s.start).getTime() > now)
        .sort((a, b) => a.start.localeCompare(b.start))
        .slice(0, 5);

    return (
        <>
            {look.showBanner && (
                <Hero
                    foldKey={look.bannerSeconds > 0 ? `client-${clientId}` : undefined}
                    foldMs={[(look.bannerSeconds + 40) * 1000, look.bannerSeconds * 1000]}
                    phoneBar
                    scene={look.workoutCard ? <ReelCard {...clientReel(state, current, isOpen)} /> : null}
                    art="runner"
                    kicker={todayLabel()}
                    title={heroTitle(client?.name.split(' ')[0] ?? 'champ', look.funCopy ? client?.gender : undefined)}
                    sub={
                        isOpen
                            ? `${coach} has started your session. Jump in.`
                            : current
                                ? `Next up: ${fmtDay(current.start)} at ${fmtTime(current.start)}`
                                : `${coach} will book your next session soon`
                    }
                    quote={quoteOfDay(look.funCopy ? client?.gender : undefined)}
                    countdownTo={!isOpen && current ? current.start : undefined}
                    countdownLabel="Next session starts in"
                    chips={[
                        { icon: 'flame', value: streakFor(state, clientId).weeks, label: 'week streak' },
                        { icon: 'clipboard', value: state.logs.filter((l) => l.clientId === clientId).length, label: 'workouts logged' },
                        { icon: 'award', value: personalBests(state.logs, clientId).length, label: 'personal bests' },
                    ]}
                />
            )}
            {look.welcomeNote.trim() && (
                <div className="coachnote" role="note">
                    <span className="coachnoteic">
                        <Icon name="chat" size={16} />
                    </span>
                    <span>
                        <b>From {coach}</b>
                        <span>{look.welcomeNote.trim()}</span>
                    </span>
                </div>
            )}
            <ProfileChecklist clientId={clientId} />
            <AlertsPrompt />
            <Arrange
                key={`vinner-layout-mysessions-${clientId}`}
                storageKey={`vinner-layout-mysessions-${clientId}`}
                {...layoutP}
                blocks={[
                    { id: 'messages', label: 'Messages from your coach', node: <ClientAnnouncements clientId={clientId} /> },
                    {
                        id: 'streak', label: 'Training streak', node: (
                            <>
                                <StreakCard clientId={clientId} />
                            </>
                        )
                    },
                    {
                        id: 'next', label: 'Next session and coming up', node: (
                            <>
                                <div className="grid" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))', alignItems: 'start' }}>
                                    <div className="card" style={{ padding: 16 }}>
                                        <div className="muted" style={{ fontSize: 12.5, marginBottom: 6 }}>{isOpen ? 'Happening now' : 'Next session'}</div>
                                        {current || isOpen ? (
                                            <>
                                                <div className="row" style={{ justifyContent: 'space-between' }}>
                                                    <h2>{tpl?.name ?? `Session with ${coach}`}</h2>
                                                    {isOpen ? (
                                                        <Badge tone="acc">
                                                            <span className="livedot" /> Live
                                                        </Badge>
                                                    ) : tpl ? (
                                                        <Badge tone="neutral">{tpl.focus}</Badge>
                                                    ) : null}
                                                </div>
                                                <div className="num" style={{ marginTop: 4 }}>
                                                    {isOpen && rs
                                                        ? `Started ${timeOf(rs.startedAt)} · ends ${timeOf(rs.endsAt)}`
                                                        : current
                                                            ? `${fmtDay(current.start)} · ${fmtTime(current.start)} · ${current.durationMin} min`
                                                            : ''}
                                                </div>
                                                {current && current.status === 'scheduled' && !isOpen && <ChangeNote s={current} coach={coach} />}
                                                <JoinStatus js={js} coach={coach} offline={calls.signalStatus === 'reconnecting'} />
                                                <div className="row nextacts" style={{ marginTop: 12 }}>
                                                    <BusyButton className="btn primary" disabled={!isOpen} busy={calls.mediaState === 'starting'} busyLabel="Starting camera…" onClick={() => void calls.openClientCall()}>
                                                        <Icon name="video" size={16} /> Join video call
                                                    </BusyButton>
                                                    {isOpen && <span className="muted" style={{ fontSize: 13 }}>Opens here in Vinner with your camera and microphone</span>}
                                                    {!isOpen && current && current.status === 'scheduled' && (
                                                        <>
                                                            {current.request?.status !== 'pending' && (
                                                                <button className="btn ghost" onClick={() => setAct({ kind: 'move', s: current })}>
                                                                    <Icon name="repeat" size={15} /> Reschedule
                                                                </button>
                                                            )}
                                                            <button className="btn ghost danger" onClick={() => setAct({ kind: 'cancel', s: current })}>
                                                                Cancel
                                                            </button>
                                                        </>
                                                    )}
                                                </div>
                                                {tpl && (
                                                    <div style={{ borderTop: '1px solid var(--line2)', marginTop: 14, paddingTop: 10 }}>
                                                        <h3 style={{ marginBottom: 6 }}>Workout plan</h3>
                                                        {tpl.exercises.map((e, i) => (
                                                            <div key={e.id} className="row planrow" style={{ justifyContent: 'space-between', padding: '6px 0', borderTop: i ? '1px solid var(--line2)' : 0 }}>
                                                                <span className="row" style={{ gap: 10, flexWrap: 'nowrap', minWidth: 0 }}>
                                                                    <ExerciseMedia file={mediaFor(state.library, e)} name={e.name} size={40} />
                                                                    <span>
                                                                        {i + 1}. {e.name}
                                                                    </span>
                                                                </span>
                                                                <span className="num muted" style={{ fontSize: 13 }}>
                                                                    {e.sets} × {e.reps}{e.load && !/bodyweight/i.test(e.load) ? ` · ${e.load}` : ''}
                                                                </span>
                                                            </div>
                                                        ))}
                                                    </div>
                                                )}
                                            </>
                                        ) : (
                                            <>
                                                {(js === 'ended' || js === 'over') && <JoinStatus js={js} coach={coach} />}
                                                <div className="askcta">
                                                    <span>
                                                        <b>No more sessions booked</b>
                                                        <small>Want one? Tell {coach.split(' ')[0]} why and when suits you, and he'll book it.</small>
                                                    </span>
                                                    <button className="btn primary" onClick={() => setAsking(true)}>
                                                        <Icon name="plus" size={15} /> Ask for a session
                                                    </button>
                                                </div>
                                            </>
                                        )}
                                    </div>
                                    <div className="card" style={{ padding: 16 }}>
                                        <div className="row" style={{ justifyContent: 'space-between', marginBottom: 6 }}>
                                            <h3>Coming up</h3>
                                            <span className="row" style={{ gap: 6 }}>
                                                <button className="btn sm" onClick={() => setAsking(true)}>
                                                    <Icon name="plus" size={14} /> Ask for a session
                                                </button>
                                                <button className="btn sm" onClick={() => setSchedPdf(true)}>
                                                    <Icon name="copy" size={14} /> Schedule PDF
                                                </button>
                                            </span>
                                        </div>
                                        {upcoming.length ? (
                                            upcoming.map((s, i) => (
                                                <div key={s.id} className="upitem" style={{ borderTop: i ? '1px solid var(--line2)' : 0 }}>
                                                    <div style={{ minWidth: 0, flex: 1 }}>
                                                        <b className="num">{when(s.start)}</b>
                                                        <div className="muted" style={{ fontSize: 12.5 }}>
                                                            {sessionPlan(state, s)?.name ?? 'Workout'} · {s.durationMin} min
                                                        </div>
                                                        <ChangeNote s={s} coach={coach} compact />
                                                    </div>
                                                    <span className="row" style={{ gap: 4, flexWrap: 'nowrap' }}>
                                                        {s.request?.status !== 'pending' && (
                                                            <button className="btn sm ghost" onClick={() => setAct({ kind: 'move', s })}>
                                                                Move
                                                            </button>
                                                        )}
                                                        <button className="btn sm ghost danger" onClick={() => setAct({ kind: 'cancel', s })}>
                                                            Cancel
                                                        </button>
                                                    </span>
                                                </div>
                                            ))
                                        ) : (
                                            <div className="empty" style={{ padding: '12px 0' }}>Nothing else booked yet. Ask {coach.split(' ')[0]} for one, or he'll add your next sessions.</div>
                                        )}
                                        <MyAsks clientId={clientId} />
                                    </div>
                                </div>
                            </>
                        )
                    },
                    {
                        id: 'history', label: 'Session history', node: (
                            <>
                                <SessionHistory clientId={clientId} />
                            </>
                        )
                    },
                ]}
            />
            <style>{askCss}</style>
            {asking && <AskSessionModal clientId={clientId} onClose={() => setAsking(false)} />}
            {schedPdf && <ScheduleSendModal clientId={clientId} self onClose={() => setSchedPdf(false)} />}
            {act?.kind === 'move' && <RescheduleModal sessions={[act.s]} focus={act.s} as="client" onClose={() => setAct(null)} />}
            {act?.kind === 'cancel' && (
                <CancelModal
                    sessions={[act.s]}
                    focus={act.s}
                    as="client"
                    onClose={() => setAct(null)}
                    onReschedule={act.s.request?.status === 'pending' ? undefined : () => setAct({ kind: 'move', s: act.s })}
                />
            )}
            {isOpen && (
                <>
                    <div className="joinbar-spacer" />
                    <div className="joinbar" role="status">
                        <span>
                            <span className="livedot" /> {coach} is live now
                        </span>
                        <BusyButton className="btn primary" busy={calls.mediaState === 'starting'} busyLabel="Starting camera…" onClick={() => void calls.openClientCall()}>
                            <Icon name="video" size={17} /> Join
                        </BusyButton>
                    </div>
                </>
            )}
        </>
    );
};

/** What changed about a session: a pending request, Navin's reply, or a move. */
const ChangeNote = ({ s, coach, compact }: { s: Session; coach: string; compact?: boolean }) => {
    const { update } = useStore();
    const r = s.request;
    const withdraw = () => update((st) => ({ ...st, sessions: st.sessions.map((x) => (x.id === s.id ? { ...x, request: undefined } : x)) }));
    if (r?.status === 'pending')
        return (
            <div className={`changenote wait${compact ? ' compact' : ''}`}>
                <Icon name="clock" size={14} />
                <span>
                    Waiting for {coach} to confirm{r.preferred ? ` ${when(r.preferred)}` : ' a new time'}.{' '}
                    <button className="linkbtn" onClick={withdraw}>
                        Withdraw
                    </button>
                </span>
            </div>
        );
    if (r?.status === 'declined')
        return (
            <div className={`changenote no${compact ? ' compact' : ''}`}>
                <Icon name="x" size={14} />
                <span>
                    {coach} kept this time{r.reply ? `: “${r.reply}”` : '.'}{' '}
                    <button className="linkbtn" onClick={withdraw}>
                        OK
                    </button>
                </span>
            </div>
        );
    if (s.movedFrom)
        return (
            <div className={`changenote moved${compact ? ' compact' : ''}`}>
                <Icon name="repeat" size={14} />
                <span>
                    Moved from {when(s.movedFrom)}
                    {s.moveReason ? `: ${s.moveReason}` : ''}
                </span>
            </div>
        );
    return null;
};
