// Changing sessions: reschedule, cancel, client requests, and starting an unplanned session now.
import { useState } from 'react';
import { uid, type Session, type SessionRequest } from '../data';
import { useWorkoutChoice } from './workoutPick';
import { useStore } from '../store';
import { Avatar, Badge, Field, fmtDay, fmtTime, Icon, Modal } from '../ui';
import { useCalls } from '../video/CallProvider';
import { useGuests } from '../video/guests';
import { AskRequests, askCss } from './SessionAsks';

const pad = (n: number) => String(n).padStart(2, '0');
const toDate = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const toTime = (d: Date) => `${pad(d.getHours())}:${pad(d.getMinutes())}`;
export const when = (iso: string) => `${fmtDay(iso)}, ${fmtTime(iso)}`;
const DURATIONS = [30, 40, 45, 60, 75, 90];
const CLIENT_REASONS = ['Feeling unwell', 'Work came up', 'Travelling', 'Injury or pain', 'Family commitment'];
const TRAINER_REASONS = ['Coach unavailable', 'Travelling', 'Clashes with another session', 'Moving to a better time'];

const Reason = ({ value, onChange, options, label, hint }: { value: string; onChange: (v: string) => void; options: string[]; label: string; hint: string }) => (
    <Field label={label}>
        <div className="reasonchips" role="group" aria-label="Common reasons">
            {options.map((o) => (
                <button key={o} type="button" className="chip" aria-pressed={value === o} onClick={() => onChange(value === o ? '' : o)}>
                    {o}
                </button>
            ))}
        </div>
        <textarea className="input" rows={2} value={value} placeholder={hint} onChange={(e) => onChange(e.target.value)} />
    </Field>
);

const Scope = ({ value, onChange, className, first, count }: { value: 'all' | 'one'; onChange: (v: 'all' | 'one') => void; className: string; first: string; count: number }) => (
    <div className="seg" role="group" aria-label="Who this applies to" style={{ marginBottom: 12 }}>
        <button aria-pressed={value === 'all'} onClick={() => onChange('all')}>
            Whole {className} ({count})
        </button>
        <button aria-pressed={value === 'one'} onClick={() => onChange('one')}>
            Only {first}
        </button>
    </div>
);

/** Session moved to a new time by Navin (also rebooks a cancelled one). Moving one person out of a class makes it a 1-on-1. */
export const movedTo = (x: Session, at: string, duration: number, reason: string | undefined, leaveClass: boolean): Session => ({
    ...x,
    start: at,
    durationMin: duration,
    status: 'scheduled',
    movedFrom: x.start,
    moveReason: reason || undefined,
    request: undefined,
    cancelledBy: undefined,
    cancelReason: undefined,
    cancelledAt: undefined,
    ...(leaveClass ? { groupId: undefined, groupName: undefined } : {}),
});

const useNames = () => {
    const { state } = useStore();
    return {
        name: (id: string) => state.clients.find((c) => c.id === id)?.name ?? 'Client',
        tpl: (id: string) => state.templates.find((t) => t.id === id)?.name ?? 'Workout',
    };
};

export const RescheduleModal = ({ sessions, focus, as, onClose }: { sessions: Session[]; focus?: Session; as: 'trainer' | 'client'; onClose: () => void }) => {
    const { state, update, notify } = useStore();
    const { name } = useNames();
    const coach = state.trainer.name;
    const canScope = as === 'trainer' && !!focus && sessions.length > 1;
    const [scope, setScope] = useState<'all' | 'one'>(focus?.request?.status === 'pending' ? 'one' : 'all');
    const list = canScope ? (scope === 'one' ? [focus!] : sessions) : focus ? [focus] : sessions;
    const first = list[0];
    const req = first.request?.status === 'pending' ? first.request : undefined;
    const start0 = new Date(req?.preferred ?? first.start);
    const [date, setDate] = useState(toDate(start0));
    const [time, setTime] = useState(toTime(start0));
    const [duration, setDuration] = useState(first.durationMin);
    const [reason, setReason] = useState(as === 'trainer' && req ? 'As you asked' : '');
    const [suggest, setSuggest] = useState(true);
    const [warned, setWarned] = useState(false);
    const [err, setErr] = useState('');
    const groupSize = first.groupId ? state.sessions.filter((x) => x.groupId === first.groupId && (x.status === 'scheduled' || list.some((l) => l.id === x.id))).length : 1;
    const leavesClass = as === 'trainer' && !!first.groupId && list.length < groupSize;
    const isClass = list.length > 1;
    const durations = DURATIONS.includes(first.durationMin) ? DURATIONS : [...DURATIONS, first.durationMin].sort((a, b) => a - b);

    const save = () => {
        const at = new Date(`${date}T${time}:00`);
        if (as === 'client') {
            if (!reason.trim()) return setErr(`Tell ${coach} why you need to move it.`);
            if (suggest && (Number.isNaN(at.getTime()) || at.getTime() < Date.now())) return setErr('Pick a time in the future, or untick "Suggest a new time".');
            const r: SessionRequest = { kind: 'reschedule', reason: reason.trim(), preferred: suggest ? at.toISOString() : undefined, at: new Date().toISOString(), status: 'pending' };
            const before = first.request;
            update((s) => ({ ...s, sessions: s.sessions.map((x) => (x.id === first.id ? { ...x, request: r } : x)) }));
            notify(`Request sent to ${coach}`, () => update((s) => ({ ...s, sessions: s.sessions.map((x) => (x.id === first.id ? { ...x, request: before } : x)) })));
            onClose();
            return;
        }
        if (Number.isNaN(at.getTime())) return setErr('Enter a valid date and time.');
        if (at.getTime() < Date.now() - 60000) return setErr('Pick a time in the future.');
        const ids = new Set(list.map((x) => x.id));
        const clash = state.sessions.find(
            (x) =>
                !ids.has(x.id) &&
                list.some((l) => l.clientId === x.clientId) &&
                (x.status === 'scheduled' || x.status === 'live') &&
                Math.abs(new Date(x.start).getTime() - at.getTime()) < Math.max(x.durationMin, duration) * 60000,
        );
        if (clash && !warned) {
            setWarned(true);
            return setErr(`${name(clash.clientId)} already has a session on ${when(clash.start)}. Press Move again to keep both.`);
        }
        const before = state.sessions.filter((x) => ids.has(x.id));
        const iso = at.toISOString();
        update((s) => ({ ...s, sessions: s.sessions.map((x) => (ids.has(x.id) ? movedTo(x, iso, duration, reason.trim(), leavesClass) : x)) }));
        notify(`${isClass ? first.groupName ?? 'Class' : name(first.clientId)} moved to ${when(iso)}`, () =>
            update((s) => ({ ...s, sessions: s.sessions.map((x) => before.find((b) => b.id === x.id) ?? x) })),
        );
        onClose();
    };

    return (
        <Modal
            title={as === 'client' ? 'Ask to reschedule' : isClass ? `Reschedule ${first.groupName ?? 'class'}` : `Reschedule ${name(first.clientId)}`}
            onClose={onClose}
            footer={
                <>
                    <button className="btn" onClick={onClose}>
                        Keep it
                    </button>
                    <button className="btn primary" onClick={save}>
                        {as === 'client' ? `Send to ${coach}` : first.status === 'cancelled' ? 'Rebook' : 'Move session'}
                    </button>
                </>
            }
        >
            {canScope && <Scope value={scope} onChange={setScope} className={first.groupName ? 'class' : 'group'} first={name(focus!.clientId).split(' ')[0]} count={sessions.length} />}
            <p className="muted" style={{ fontSize: 13.5, margin: '0 0 12px' }}>
                {first.status === 'cancelled' ? 'Was booked for' : 'Booked for'} <b>{when(first.start)}</b> · {first.durationMin} min
                {isClass ? ` · ${list.length} clients` : ''}
            </p>
            {as === 'trainer' && req && (
                <div className="reqreason" style={{ marginBottom: 12 }}>
                    <b>{name(first.clientId).split(' ')[0]} asked:</b> “{req.reason}”{req.preferred ? ` · would like ${when(req.preferred)}` : ''}
                </div>
            )}
            {as === 'client' ? (
                <>
                    <Reason value={reason} onChange={setReason} options={CLIENT_REASONS} label="Why do you need to move it? (required)" hint={`${coach} will see this`} />
                    <label className="row" style={{ gap: 8, margin: '14px 0 8px', cursor: 'pointer' }}>
                        <input type="checkbox" checked={suggest} onChange={(e) => setSuggest(e.target.checked)} /> Suggest a new time
                    </label>
                </>
            ) : null}
            {(as === 'trainer' || suggest) && (
                <div className="grid" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(140px, 1fr))' }}>
                    <Field label={as === 'client' ? 'Preferred date' : 'New date'}>
                        <input type="date" className="input" value={date} min={toDate(new Date())} onChange={(e) => setDate(e.target.value)} />
                    </Field>
                    <Field label={as === 'client' ? 'Preferred time' : 'New time'}>
                        <input type="time" className="input" value={time} onChange={(e) => setTime(e.target.value)} />
                    </Field>
                    {as === 'trainer' && (
                        <Field label="Duration">
                            <select className="input" value={duration} onChange={(e) => setDuration(Number(e.target.value))}>
                                {durations.map((d) => (
                                    <option key={d} value={d}>
                                        {d} min
                                    </option>
                                ))}
                            </select>
                        </Field>
                    )}
                </div>
            )}
            {as === 'trainer' && (
                <div style={{ marginTop: 12 }}>
                    <Reason value={reason} onChange={setReason} options={TRAINER_REASONS} label="Reason (optional, clients see it)" hint="For example: back from travel on Tuesday" />
                </div>
            )}
            {leavesClass && (
                <p className="muted" style={{ fontSize: 13, margin: '10px 0 0' }}>
                    {name(first.clientId).split(' ')[0]} moves out of {first.groupName ?? 'the class'} into a 1-on-1 at the new time.
                </p>
            )}
            {as === 'client' && <p className="muted" style={{ fontSize: 13, margin: '10px 0 0' }}>Your session stays booked until {coach} confirms the new time.</p>}
            {err && <div style={{ color: warned && !err.startsWith('Pick') ? 'var(--warn)' : 'var(--bad)', marginTop: 12 }}>{err}</div>}
        </Modal>
    );
};

export const CancelModal = ({
    sessions,
    focus,
    as,
    onClose,
    onReschedule,
}: {
    sessions: Session[];
    focus?: Session;
    as: 'trainer' | 'client';
    onClose: () => void;
    onReschedule?: () => void;
}) => {
    const { state, update, notify } = useStore();
    const { name } = useNames();
    const coach = state.trainer.name;
    const canScope = as === 'trainer' && !!focus && sessions.length > 1;
    const [scope, setScope] = useState<'all' | 'one'>('all');
    const list = canScope ? (scope === 'one' ? [focus!] : sessions) : focus ? [focus] : sessions;
    const first = list[0];
    const [reason, setReason] = useState('');
    const [err, setErr] = useState('');

    const save = () => {
        if (as === 'client' && !reason.trim()) return setErr(`Tell ${coach} why you're cancelling.`);
        const ids = new Set(list.map((x) => x.id));
        const before = state.sessions.filter((x) => ids.has(x.id));
        const at = new Date().toISOString();
        update((s) => ({
            ...s,
            sessions: s.sessions.map((x) =>
                ids.has(x.id) ? { ...x, status: 'cancelled', cancelledBy: as, cancelReason: reason.trim() || undefined, cancelledAt: at, seenByTrainer: as === 'trainer', request: undefined } : x,
            ),
        }));
        notify(as === 'client' ? `Session cancelled. ${coach} has been told.` : `${list.length > 1 ? first.groupName ?? `${list.length} sessions` : name(first.clientId)} cancelled`, () =>
            update((s) => ({ ...s, sessions: s.sessions.map((x) => before.find((b) => b.id === x.id) ?? x) })),
        );
        onClose();
    };

    return (
        <Modal
            title={as === 'client' ? 'Cancel this session?' : list.length > 1 ? `Cancel ${first.groupName ?? 'class'}?` : `Cancel ${name(first.clientId)}'s session?`}
            onClose={onClose}
            footer={
                <>
                    {onReschedule && (
                        <button className="btn ghost" style={{ marginRight: 'auto' }} onClick={onReschedule}>
                            <Icon name="repeat" size={14} /> {as === 'client' ? 'Ask to reschedule' : 'Reschedule'} instead
                        </button>
                    )}
                    <button className="btn" onClick={onClose}>
                        Keep it
                    </button>
                    <button className="btn primary" onClick={save}>
                        Cancel session
                    </button>
                </>
            }
        >
            {canScope && <Scope value={scope} onChange={setScope} className={first.groupName ? 'class' : 'group'} first={name(focus!.clientId).split(' ')[0]} count={sessions.length} />}
            <p className="muted" style={{ fontSize: 13.5, margin: '0 0 12px' }}>
                <b>{when(first.start)}</b> · {first.durationMin} min{list.length > 1 ? ` · ${list.map((x) => name(x.clientId).split(' ')[0]).join(', ')}` : ''}
            </p>
            <Reason
                value={reason}
                onChange={setReason}
                options={as === 'client' ? CLIENT_REASONS : TRAINER_REASONS.filter((r) => r !== 'Moving to a better time')}
                label={as === 'client' ? 'Why are you cancelling? (required)' : 'Reason (optional, clients see it)'}
                hint={as === 'client' ? `${coach} will see this` : 'For example: back on Monday'}
            />
            {err && <div style={{ color: 'var(--bad)', marginTop: 12 }}>{err}</div>}
        </Modal>
    );
};

/** Navin: reschedule requests and new cancellations from clients. */
export const ClientRequests = () => {
    const { state, update, notify } = useStore();
    const { name, tpl } = useNames();
    const [moving, setMoving] = useState<Session | null>(null);
    const [declining, setDeclining] = useState<string | null>(null);
    const [reply, setReply] = useState('');
    const pending = state.sessions
        .filter((s) => s.status === 'scheduled' && s.request?.status === 'pending')
        .sort((a, b) => (a.request?.at ?? '').localeCompare(b.request?.at ?? ''));
    const cancels = state.sessions
        .filter((s) => s.status === 'cancelled' && s.cancelledBy === 'client' && !s.seenByTrainer)
        .sort((a, b) => (b.cancelledAt ?? '').localeCompare(a.cancelledAt ?? ''));
    if (!pending.length && !cancels.length && !moving)
        return (
            <>
                <style>{askCss}</style>
                <AskRequests />
            </>
        );

    const patch = (id: string, fn: (x: Session) => Session) => update((s) => ({ ...s, sessions: s.sessions.map((x) => (x.id === id ? fn(x) : x)) }));
    const accept = (s: Session) => {
        const pref = s.request?.preferred;
        if (!pref) return;
        const before = s;
        patch(s.id, (x) => movedTo(x, pref, x.durationMin, 'As you asked', !!x.groupId));
        notify(`${name(s.clientId)} moved to ${when(pref)}`, () => patch(s.id, () => before));
    };
    const decline = (s: Session) => {
        const before = s;
        patch(s.id, (x) => (x.request ? { ...x, request: { ...x.request, status: 'declined', reply: reply.trim() || undefined } } : x));
        setDeclining(null);
        notify(`Kept ${name(s.clientId).split(' ')[0]}'s session on ${when(s.start)}`, () => patch(s.id, () => before));
    };
    const seen = (ids: string[]) => update((s) => ({ ...s, sessions: s.sessions.map((x) => (ids.includes(x.id) ? { ...x, seenByTrainer: true } : x)) }));
    const head = [
        pending.length ? `${pending.length} reschedule ${pending.length === 1 ? 'request' : 'requests'}` : '',
        cancels.length ? `${cancels.length} new ${cancels.length === 1 ? 'cancellation' : 'cancellations'}` : '',
    ]
        .filter(Boolean)
        .join(' · ');

    return (
        <>
        <style>{askCss}</style>
        <AskRequests />
        <section className="section">
            {(pending.length > 0 || cancels.length > 0) && (
                <div className="reqs">
                    <div className="reqhead">
                        <Icon name="repeat" size={16} /> From your clients: {head}
                        {cancels.length > 1 && (
                            <button className="btn sm ghost" style={{ marginLeft: 'auto' }} onClick={() => seen(cancels.map((c) => c.id))}>
                                Mark all seen
                            </button>
                        )}
                    </div>
                    {pending.map((s) => {
                        const r = s.request!;
                        return (
                            <div key={s.id} className="reqrow">
                                <Avatar name={name(s.clientId)} size={36} />
                                <div style={{ minWidth: 0, flex: '1 1 220px' }}>
                                    <b>{name(s.clientId)}</b> <Badge tone="warn">Wants to move</Badge>
                                    <div className="muted" style={{ fontSize: 12.5 }}>
                                        Booked {when(s.start)} · {tpl(s.templateId)}
                                        {s.groupName ? ` · ${s.groupName}` : ''} · asked {fmtDay(r.at)}
                                    </div>
                                    <div className="reqreason">“{r.reason}”</div>
                                    <div style={{ fontSize: 13, marginTop: 4 }}>{r.preferred ? <>Would like <b>{when(r.preferred)}</b></> : <span className="muted">No time suggested</span>}</div>
                                    {declining === s.id && (
                                        <div style={{ marginTop: 8 }}>
                                            <textarea
                                                className="input"
                                                rows={2}
                                                aria-label="Reply"
                                                autoFocus
                                                value={reply}
                                                placeholder="Optional reply, for example: that slot is full, see you Monday"
                                                onChange={(e) => setReply(e.target.value)}
                                            />
                                            <div className="row" style={{ gap: 6, marginTop: 6 }}>
                                                <button className="btn sm primary" onClick={() => decline(s)}>
                                                    Keep the original time
                                                </button>
                                                <button className="btn sm ghost" onClick={() => setDeclining(null)}>
                                                    Back
                                                </button>
                                            </div>
                                        </div>
                                    )}
                                </div>
                                {declining !== s.id && (
                                    <div className="acts">
                                        {r.preferred && (
                                            <button className="btn sm primary" onClick={() => accept(s)}>
                                                <Icon name="check" size={14} /> Move to {fmtTime(r.preferred)}, {fmtDay(r.preferred)}
                                            </button>
                                        )}
                                        <button className="btn sm" onClick={() => setMoving(s)}>
                                            Pick a time
                                        </button>
                                        <button
                                            className="btn sm ghost"
                                            onClick={() => {
                                                setDeclining(s.id);
                                                setReply('');
                                            }}
                                        >
                                            Decline
                                        </button>
                                    </div>
                                )}
                            </div>
                        );
                    })}
                    {cancels.map((s) => (
                        <div key={s.id} className="reqrow">
                            <Avatar name={name(s.clientId)} size={36} />
                            <div style={{ minWidth: 0, flex: '1 1 220px' }}>
                                <b>{name(s.clientId)}</b> <Badge tone="bad">Cancelled</Badge>
                                <div className="muted" style={{ fontSize: 12.5 }}>
                                    {when(s.start)} · {tpl(s.templateId)}
                                    {s.groupName ? ` · ${s.groupName}` : ''}
                                </div>
                                {s.cancelReason && <div className="reqreason">“{s.cancelReason}”</div>}
                            </div>
                            <div className="acts">
                                <button className="btn sm" onClick={() => setMoving(s)}>
                                    Book a new time
                                </button>
                                <button className="btn sm ghost" onClick={() => seen([s.id])}>
                                    OK
                                </button>
                            </div>
                        </div>
                    ))}
                </div>
            )}
            {moving && (
                <RescheduleModal
                    sessions={[moving]}
                    focus={moving}
                    as="trainer"
                    onClose={() => {
                        if (moving.status === 'cancelled') seen([moving.id]);
                        setMoving(null);
                    }}
                />
            )}
        </section>
        </>
    );
};

/** Navin starts a session right now, unplanned, with one or more clients. */
export const StartNowModal = ({ onClose }: { onClose: () => void }) => {
    const { state, update, notify } = useStore();
    const calls = useCalls();
    const guests = useGuests();
    const [guestTpl, setGuestTpl] = useState(state.templates[0]?.id ?? '');
    const busy = new Set(state.sessions.filter((s) => s.status === 'live').map((s) => s.clientId));
    const [ids, setIds] = useState<string[]>([]);
    const [className, setClassName] = useState('Drop-in class');
    const [duration, setDuration] = useState(45);
    const [err, setErr] = useState('');
    const wk = useWorkoutChoice(ids);
    const free = state.clients.filter((c) => !busy.has(c.id));
    const toggle = (id: string) => setIds((x) => (x.includes(id) ? x.filter((y) => y !== id) : [...x, id]));

    const start = () => {
        if (!ids.length && !guestTpl) return setErr('Pick a workout.');
        if (ids.length > 10) return setErr('Up to 10 clients at a time.');
        if (wk.error) return setErr(wk.error);
        const now = new Date().toISOString();
        const now0 = new Date().toISOString();
        if (!ids.length) {
            // Guests only: a room that waits for guests, with its link
            const key = guests.startRoom({ name: className.trim() || 'Drop-in class', templateId: guestTpl, start: now0, durationMin: duration });
            if (!calls.stream) void calls.start();
            onClose();
            guests.openInvite(key);
            notify('Live now. Share the meet link so people can join.');
            return;
        }
        const gid = ids.length > 1 ? uid('g') : undefined;
        const gname = className.trim() || 'Drop-in class';
        const created: Session[] = ids.map(
            (cid): Session => ({
                id: uid('s'),
                trainerId: state.trainer.id,
                clientId: cid,
                templateId: wk.pick(cid),
                start: now,
                durationMin: duration,
                status: 'live',
                startedAt: now,
                currentExercise: 0,
                unplanned: true,
                ...(gid ? { groupId: gid, groupName: gname } : {}),
            }),
        );
        const made = new Set(created.map((s) => s.id));
        update((s) => ({ ...s, sessions: [...s.sessions, ...created] }));
        if (!calls.stream) void calls.start();
        const names = ids.map((id) => state.clients.find((c) => c.id === id)?.name.split(' ')[0] ?? 'Client');
        notify(`Live now. ${names.join(', ')} can join straight away.`, () => update((s) => ({ ...s, sessions: s.sessions.filter((x) => !made.has(x.id)) })));
        onClose();
        window.scrollTo({ top: 0, behavior: 'smooth' });
    };

    return (
        <Modal
            title="Start a session now"
            onClose={onClose}
            footer={
                <>
                    <button className="btn" onClick={onClose}>
                        Cancel
                    </button>
                    <button className="btn primary" onClick={start} disabled={!ids.length && !guests.enabled}>
                        <Icon name="play" size={15} /> {ids.length ? `Go live with ${ids.length}` : 'Go live'}
                    </button>
                </>
            }
        >
            <p className="muted" style={{ fontSize: 13.5, margin: '0 0 12px' }}>
                An unplanned session that starts straight away. The clients you pick get a ring on their phone with a Join button.
            </p>
            <div className="row" style={{ justifyContent: 'space-between', marginBottom: 8 }}>
                <b>Clients ({ids.length} picked)</b>
                {free.length > 1 && (
                    <button className="btn sm ghost" onClick={() => setIds(ids.length === free.length ? [] : free.map((c) => c.id))}>
                        {ids.length === free.length ? 'Clear' : 'Pick all'}
                    </button>
                )}
            </div>
            <div className="pickclients">
                {state.clients.map((c) => (
                    <button key={c.id} className="pickclient" aria-pressed={ids.includes(c.id)} disabled={busy.has(c.id)} onClick={() => toggle(c.id)} title={busy.has(c.id) ? 'Already live' : undefined}>
                        <Avatar name={c.name} size={28} />
                        <span>{c.name}</span>
                        {busy.has(c.id) && <small className="muted">Live</small>}
                    </button>
                ))}
            </div>
            <div className="grid" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(160px, 1fr))', marginTop: 14 }}>
                {(ids.length !== 1) && (
                    <Field label={ids.length ? 'Class name (guests see it)' : 'Session name (guests see it)'}>
                        <input className="input" value={className} onChange={(e) => setClassName(e.target.value)} />
                    </Field>
                )}
                <Field label="Duration">
                    <select className="input" value={duration} onChange={(e) => setDuration(Number(e.target.value))}>
                        {DURATIONS.map((d) => (
                            <option key={d} value={d}>
                                {d} min
                            </option>
                        ))}
                    </select>
                </Field>
            </div>
            {ids.length > 0 && wk.ui}
            {guests.enabled && (
                <div className="sgacc">
                    <small className="muted">
                        <Icon name="link" size={13} /> Every session gets a meet link. Share it with anyone without a Vinner account: they add their name and mobile, and you let them in.
                        {!ids.length ? ' No clients picked? Start it anyway and share the link.' : ''}
                    </small>
                </div>
            )}
            {guests.enabled && !ids.length && (
                <div style={{ marginTop: 12 }}>
                    <Field label="Workout">
                        <select className="input" value={guestTpl} onChange={(e) => setGuestTpl(e.target.value)}>
                            {state.templates
                                .filter((t) => t.visibility === 'shared' || !t.visibility)
                                .concat(state.templates.filter((t) => t.visibility && t.visibility !== 'shared'))
                                .map((t) => (
                                    <option key={t.id} value={t.id}>
                                        {t.name}
                                    </option>
                                ))}
                        </select>
                    </Field>
                </div>
            )}
            {err && <div style={{ color: 'var(--bad)', marginTop: 12 }}>{err}</div>}
        </Modal>
    );
};
