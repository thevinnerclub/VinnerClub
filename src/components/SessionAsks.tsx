// Session requests: a client asks Navin for a session (why, and up to three times that suit them).
// Navin sees it on Live sessions and the Calendar, books one of the times (or another), or says no with a note.
import { useMemo, useState } from 'react';
import { ASK_DURATIONS, uid, type AppState, type Session, type SessionAsk } from '../data';
import { useStore } from '../store';
import { Avatar, Badge, Field, fmtDay, fmtTime, Icon, Modal } from '../ui';
import { defaultFor, usableFor } from './workoutPick';
import { hoursSummary, nextFree, whyNot } from '../workHours';

const pad = (n: number) => String(n).padStart(2, '0');
const localParts = (t: number) => {
    const d = new Date(t);
    return { date: `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`, time: `${pad(d.getHours())}:${pad(d.getMinutes())}` };
};
const toIso = (date: string, time: string) => {
    const t = new Date(`${date}T${time}`).getTime();
    return Number.isFinite(t) ? new Date(t).toISOString() : '';
};
export const askWhen = (iso: string) => `${fmtDay(iso)}, ${fmtTime(iso)}`;

/** Booked or live sessions (anyone's) that overlap this time. */
export const busyAt = (state: AppState, iso: string, durationMin: number, ignoreId?: string) => {
    const a = Date.parse(iso);
    const b = a + durationMin * 60000;
    return state.sessions.filter((s) => {
        if (s.id === ignoreId || (s.status !== 'scheduled' && s.status !== 'live')) return false;
        const x = Date.parse(s.start);
        return x < b && x + s.durationMin * 60000 > a;
    });
};

const REASONS = ['Extra session this week', 'Make up for a missed one', 'Work on my technique', 'Back after a break', 'Getting ready for an event'];

// ---------------- Client side
export const AskSessionModal = ({ clientId, onClose }: { clientId: string; onClose: () => void }) => {
    const { state, update, notify } = useStore();
    const client = state.clients.find((c) => c.id === clientId);
    const coach = state.trainer.name.split(' ')[0];
    const tomorrow = new Date();
    tomorrow.setDate(tomorrow.getDate() + 1);
    tomorrow.setHours(7, 0, 0, 0);
    const [reason, setReason] = useState('');
    const [times, setTimes] = useState([localParts(tomorrow.getTime())]);
    const [duration, setDuration] = useState(60);
    const [err, setErr] = useState('');
    const [row, setRow] = useState(0);
    const hours = state.hours;
    const strict = hours?.asks === 'inside';
    const free = useMemo(() => nextFree(state, hours, duration, 6), [state, hours, duration]);
    const mine = state.sessions.filter((s) => s.clientId === clientId);
    // Start on the first free time, if the coach has set hours
    const [seeded, setSeeded] = useState(false);
    if (!seeded && free.length) {
        setSeeded(true);
        setTimes([localParts(free[0])]);
    }

    const setT = (i: number, p: Partial<{ date: string; time: string }>) => setTimes((l) => l.map((x, j) => (j === i ? { ...x, ...p } : x)));
    const send = () => {
        const r = reason.trim();
        if (r.length < 3) return setErr(`Tell ${coach} why you'd like a session.`);
        const iso = times.map((t) => toIso(t.date, t.time)).filter(Boolean);
        if (!iso.length) return setErr('Pick at least one time.');
        if (iso.some((t) => Date.parse(t) < Date.now() + 15 * 60000)) return setErr('Pick times at least 15 minutes from now.');
        if (new Set(iso).size !== iso.length) return setErr('The times are the same. Change one or remove it.');
        if (strict && iso.some((t) => whyNot(hours, Date.parse(t), duration))) return setErr(`Pick times inside ${coach}'s hours. Tap one of the free times above.`);
        const ask: SessionAsk = { id: uid('ask'), trainerId: client?.trainerId ?? state.trainer.id, clientId, reason: r, times: iso, durationMin: duration, at: new Date().toISOString(), status: 'pending' };
        update((s) => ({ ...s, asks: [...(s.asks ?? []), ask] }));
        notify(`Sent to ${coach}. You'll see the session here once he books it.`);
        onClose();
    };

    return (
        <Modal
            title={`Ask ${coach} for a session`}
            onClose={onClose}
            footer={
                <>
                    <button className="btn" onClick={onClose}>
                        Cancel
                    </button>
                    <button className="btn primary" onClick={send}>
                        <Icon name="send" size={15} /> Send request
                    </button>
                </>
            }
        >
            <div className="askform">
                <Field label="Why would you like a session?">
                    <textarea className="input" rows={3} maxLength={300} value={reason} onChange={(e) => setReason(e.target.value)} placeholder={`e.g. I missed Tuesday and want to make it up`} autoFocus />
                </Field>
                <div className="askchips">
                    {REASONS.map((x) => (
                        <button key={x} type="button" className={`chip${reason === x ? ' on' : ''}`} onClick={() => setReason(x)}>
                            {x}
                        </button>
                    ))}
                </div>
                <div className="asktimes">
                    <b>Times that suit you</b>
                    <small className="muted">Add up to three, best first. {coach} picks one.</small>
                    {hours && (
                        <div className="askhours">
                            <Icon name="clock" size={13} /> {coach}'s hours: {hoursSummary(hours)}
                        </div>
                    )}
                    {free.length > 0 && (
                        <div className="askchips" aria-label="Free times">
                            {free.map((t) => {
                                const p = localParts(t);
                                const on = times[row]?.date === p.date && times[row]?.time === p.time;
                                return (
                                    <button key={t} type="button" className={`chip${on ? ' on' : ''}`} onClick={() => setTimes((l) => l.map((x, j) => (j === row ? p : x)))}>
                                        {askWhen(new Date(t).toISOString())}
                                    </button>
                                );
                            })}
                        </div>
                    )}
                    {times.map((t, i) => {
                        const iso = toIso(t.date, t.time);
                        const own = iso ? mine.filter((s) => (s.status === 'scheduled' || s.status === 'live') && busyAt({ ...state, sessions: [s] }, iso, duration).length) : [];
                        const why = iso ? whyNot(hours, Date.parse(iso), duration) : '';
                        return (
                            <div key={i} className={`askrow${row === i ? ' cur' : ''}`} onFocus={() => setRow(i)} onClick={() => setRow(i)}>
                                <span className="asknum">{i + 1}</span>
                                <input className="input" type="date" value={t.date} min={localParts(Date.now()).date} onChange={(e) => setT(i, { date: e.target.value })} aria-label={`Day ${i + 1}`} />
                                <input className="input" type="time" step={900} value={t.time} onChange={(e) => setT(i, { time: e.target.value })} aria-label={`Time ${i + 1}`} />
                                {times.length > 1 && (
                                    <button type="button" className="btn sm ghost" aria-label="Remove this time" onClick={() => setTimes((l) => l.filter((_, j) => j !== i))}>
                                        <Icon name="x" size={14} />
                                    </button>
                                )}
                                {own.length > 0 && <small className="askwarn">You already have a session then.</small>}
                                {why && <small className={`askwarn${strict ? ' no' : ''}`}>{why === 'Day off' ? `${coach} is away that day.` : why === 'Not a working day' ? `${coach} doesn't train that day.` : `Outside ${coach}'s hours.`}{strict ? '' : ' He may still say yes.'}</small>}
                            </div>
                        );
                    })}
                    {times.length < 3 && (
                        <button
                            type="button"
                            className="btn sm ghost"
                            style={{ alignSelf: 'flex-start' }}
                            onClick={() => {
                                const last = times[times.length - 1];
                                const next = new Date(`${last.date}T${last.time}`);
                                next.setDate(next.getDate() + 1);
                                setTimes((l) => [...l, localParts(next.getTime())]);
                            }}
                        >
                            <Icon name="plus" size={14} /> Add another time
                        </button>
                    )}
                </div>
                <Field label="How long">
                    <select className="input" value={duration} onChange={(e) => setDuration(Number(e.target.value))}>
                        {ASK_DURATIONS.map((d) => (
                            <option key={d} value={d}>
                                {d} min
                            </option>
                        ))}
                    </select>
                </Field>
                {err && <p className="askerr">{err}</p>}
            </div>
        </Modal>
    );
};

/** The client's own requests (waiting, and answered in the last 2 weeks). */
export const MyAsks = ({ clientId }: { clientId: string }) => {
    const { state, update, notify } = useStore();
    const coach = state.trainer.name.split(' ')[0];
    const list = (state.asks ?? [])
        .filter((a) => a.clientId === clientId && a.status !== 'withdrawn' && (a.status === 'pending' || Date.now() - Date.parse(a.decidedAt ?? a.at) < 14 * 864e5))
        .sort((a, b) => b.at.localeCompare(a.at));
    if (!list.length) return null;
    const withdraw = (a: SessionAsk) => {
        update((s) => ({ ...s, asks: (s.asks ?? []).map((x) => (x.id === a.id ? { ...x, status: 'withdrawn', decidedAt: new Date().toISOString() } : x)) }));
        notify('Request taken back');
    };
    return (
        <div className="myasks">
            <b className="myasksh">Your requests</b>
            {list.map((a) => {
                const booked = a.sessionId ? state.sessions.find((s) => s.id === a.sessionId) : undefined;
                return (
                    <div key={a.id} className={`myask s-${a.status}`}>
                        <div style={{ minWidth: 0, flex: 1 }}>
                            <div className="row" style={{ gap: 6 }}>
                                {a.status === 'pending' && <Badge tone="warn">Waiting for {coach}</Badge>}
                                {a.status === 'approved' && <Badge tone="good">Booked</Badge>}
                                {a.status === 'declined' && <Badge tone="neutral">Not this time</Badge>}
                                <small className="muted">asked {fmtDay(a.at)}</small>
                            </div>
                            <div className="myaskr">“{a.reason}”</div>
                            {a.status === 'pending' && <small className="muted">You suggested {a.times.map(askWhen).join(' · ')}</small>}
                            {a.status === 'approved' && booked && (
                                <small>
                                    Booked for <b>{askWhen(booked.start)}</b> · {booked.durationMin} min
                                </small>
                            )}
                            {a.reply && <div className="myaskreply">{coach}: “{a.reply}”</div>}
                        </div>
                        {a.status === 'pending' && (
                            <button className="btn sm ghost" onClick={() => withdraw(a)}>
                                Take back
                            </button>
                        )}
                    </div>
                );
            })}
        </div>
    );
};

// ---------------- Navin's side
/** Book the session for a request: the chosen time (editable), length and workout. */
const ApproveModal = ({ ask, at, onClose }: { ask: SessionAsk; at?: string; onClose: () => void }) => {
    const { state, update, notify } = useStore();
    const client = state.clients.find((c) => c.id === ask.clientId);
    const start = localParts(Date.parse(at ?? ask.times[0] ?? new Date().toISOString()));
    const [date, setDate] = useState(start.date);
    const [time, setTime] = useState(start.time);
    const [duration, setDuration] = useState(ask.durationMin);
    const options = usableFor(state, ask.clientId);
    const [tpl, setTpl] = useState(defaultFor(state, ask.clientId) || options[0]?.id || state.templates[0]?.id || '');
    const [note, setNote] = useState('');
    const iso = toIso(date, time);
    const busy = iso ? busyAt(state, iso, duration) : [];
    const outside = iso ? whyNot(state.hours, Date.parse(iso), duration) : '';
    const name = (id: string) => state.clients.find((c) => c.id === id)?.name ?? 'Client';
    const book = () => {
        if (!iso || !tpl) return;
        const sid = uid('s');
        const sess: Session = { id: sid, trainerId: ask.trainerId || state.trainer.id, clientId: ask.clientId, templateId: tpl, start: iso, durationMin: duration, status: 'scheduled', askId: ask.id };
        const at2 = new Date().toISOString();
        update((s) => ({
            ...s,
            sessions: [...s.sessions, sess],
            asks: (s.asks ?? []).map((x) => (x.id === ask.id ? { ...x, status: 'approved', sessionId: sid, decidedAt: at2, reply: note.trim() || undefined } : x)),
        }));
        notify(`Booked ${client?.name.split(' ')[0] ?? 'the client'} for ${askWhen(iso)}`, () =>
            update((s) => ({ ...s, sessions: s.sessions.filter((x) => x.id !== sid), asks: (s.asks ?? []).map((x) => (x.id === ask.id ? ask : x)) })),
        );
        onClose();
    };
    return (
        <Modal
            title={`Book a session for ${client?.name ?? 'the client'}`}
            onClose={onClose}
            footer={
                <>
                    <button className="btn" onClick={onClose}>
                        Back
                    </button>
                    <button className="btn primary" onClick={book} disabled={!iso || !tpl}>
                        <Icon name="check" size={15} /> Book it
                    </button>
                </>
            }
        >
            <div className="askform">
                <div className="askquote">“{ask.reason}”</div>
                {ask.times.length > 1 && (
                    <div className="askchips">
                        {ask.times.map((t) => {
                            const p = localParts(Date.parse(t));
                            const on = p.date === date && p.time === time;
                            return (
                                <button key={t} type="button" className={`chip${on ? ' on' : ''}`} onClick={() => { setDate(p.date); setTime(p.time); }}>
                                    {askWhen(t)}
                                </button>
                            );
                        })}
                    </div>
                )}
                <div className="grid" style={{ gridTemplateColumns: 'repeat(auto-fit,minmax(140px,1fr))' }}>
                    <Field label="Day">
                        <input className="input" type="date" value={date} onChange={(e) => setDate(e.target.value)} />
                    </Field>
                    <Field label="Time">
                        <input className="input" type="time" step={900} value={time} onChange={(e) => setTime(e.target.value)} />
                    </Field>
                    <Field label="Length">
                        <select className="input" value={duration} onChange={(e) => setDuration(Number(e.target.value))}>
                            {[...new Set([...ASK_DURATIONS, ask.durationMin])].sort((a, b) => a - b).map((d) => (
                                <option key={d} value={d}>
                                    {d} min
                                </option>
                            ))}
                        </select>
                    </Field>
                </div>
                {busy.length > 0 && (
                    <div className="askclash">
                        <Icon name="flame" size={14} /> Overlaps with {busy.map((s) => `${name(s.clientId).split(' ')[0]} at ${fmtTime(s.start)}`).join(', ')}. You can still book it.
                    </div>
                )}
                {outside && (
                    <div className="askclash">
                        <Icon name="clock" size={14} /> {outside}. You can still book it.
                    </div>
                )}
                <Field label="Workout">
                    <select className="input" value={tpl} onChange={(e) => setTpl(e.target.value)}>
                        {(options.length ? options : state.templates).map((t) => (
                            <option key={t.id} value={t.id}>
                                {t.name}
                                {t.visibility !== 'shared' ? ' (their plan)' : ''}
                            </option>
                        ))}
                    </select>
                </Field>
                <Field label="Note to the client (optional)">
                    <input className="input" maxLength={160} value={note} onChange={(e) => setNote(e.target.value)} placeholder="e.g. See you then, bring a band" />
                </Field>
            </div>
        </Modal>
    );
};

/** Waiting session requests, for Navin (Live sessions and Calendar). */
export const AskRequests = () => {
    const { state, update, notify } = useStore();
    const [booking, setBooking] = useState<{ ask: SessionAsk; at?: string } | null>(null);
    const [declining, setDeclining] = useState<string | null>(null);
    const [reply, setReply] = useState('');
    const pending = useMemo(() => (state.asks ?? []).filter((a) => a.status === 'pending').sort((a, b) => a.at.localeCompare(b.at)), [state.asks]);
    if (!pending.length && !booking) return null;
    const name = (id: string) => state.clients.find((c) => c.id === id)?.name ?? 'Client';
    const decline = (a: SessionAsk) => {
        update((s) => ({ ...s, asks: (s.asks ?? []).map((x) => (x.id === a.id ? { ...x, status: 'declined', reply: reply.trim() || undefined, decidedAt: new Date().toISOString() } : x)) }));
        setDeclining(null);
        notify(`Told ${name(a.clientId).split(' ')[0]} it can't happen this time`, () => update((s) => ({ ...s, asks: (s.asks ?? []).map((x) => (x.id === a.id ? a : x)) })));
    };
    return (
        <section className="section">
            {pending.length > 0 && (
                <div className="reqs">
                    <div className="reqhead">
                        <Icon name="plus" size={16} /> {pending.length === 1 ? '1 client wants a session' : `${pending.length} clients want a session`}
                    </div>
                    {pending.map((a) => (
                        <div key={a.id} className="reqrow">
                            <Avatar name={name(a.clientId)} size={36} />
                            <div style={{ minWidth: 0, flex: '1 1 240px' }}>
                                <b>{name(a.clientId)}</b> <Badge tone="acc">Wants a session</Badge>
                                <div className="muted" style={{ fontSize: 12.5 }}>
                                    {a.durationMin} min · asked {fmtDay(a.at)}, {fmtTime(a.at)}
                                </div>
                                <div className="reqreason">“{a.reason}”</div>
                                {declining === a.id && (
                                    <div style={{ marginTop: 8 }}>
                                        <textarea className="input" rows={2} autoFocus aria-label="Reply" value={reply} placeholder="Optional reply, e.g. I'm full this week, how about Monday?" onChange={(e) => setReply(e.target.value)} />
                                        <div className="row" style={{ gap: 6, marginTop: 6 }}>
                                            <button className="btn sm primary" onClick={() => decline(a)}>
                                                Say no
                                            </button>
                                            <button className="btn sm ghost" onClick={() => setDeclining(null)}>
                                                Back
                                            </button>
                                        </div>
                                    </div>
                                )}
                            </div>
                            {declining !== a.id && (
                                <div className="acts">
                                    {a.times.map((t) => {
                                        const clash = busyAt(state, t, a.durationMin).length > 0;
                                        const past = Date.parse(t) < Date.now();
                                        return (
                                            <button key={t} className={`btn sm${clash || past ? '' : ' primary'}`} disabled={past} onClick={() => setBooking({ ask: a, at: t })} title={clash ? 'You have another session then' : undefined}>
                                                <Icon name={clash ? 'flame' : 'check'} size={14} /> {askWhen(t)}
                                                {clash ? ' (busy)' : ''}
                                            </button>
                                        );
                                    })}
                                    <button className="btn sm" onClick={() => setBooking({ ask: a })}>
                                        Other time
                                    </button>
                                    <button
                                        className="btn sm ghost"
                                        onClick={() => {
                                            setDeclining(a.id);
                                            setReply('');
                                        }}
                                    >
                                        Decline
                                    </button>
                                </div>
                            )}
                        </div>
                    ))}
                </div>
            )}
            {booking && <ApproveModal ask={booking.ask} at={booking.at ?? undefined} onClose={() => setBooking(null)} />}
        </section>
    );
};

export const askCss = `
.askform{display:flex;flex-direction:column;gap:12px}
.askchips{display:flex;gap:6px;flex-wrap:wrap}
.asktimes{display:flex;flex-direction:column;gap:8px}
.asktimes>b{font-size:14px}
.askrow{display:flex;align-items:center;gap:8px;flex-wrap:wrap}
.askrow .input{width:auto;flex:1 1 130px}
.asknum{width:22px;height:22px;border-radius:50%;display:grid;place-items:center;background:var(--line2);font-size:12px;font-weight:800;flex:none}
.askwarn{flex-basis:100%;color:#B45309;font-size:12.5px;padding-left:30px}
.askwarn.no{color:var(--bad)}
.askhours{display:flex;align-items:center;gap:6px;font-size:12.5px;color:var(--muted);padding:6px 10px;border-radius:9px;background:var(--line2)}
.askrow.cur .asknum{background:var(--accent);color:#fff}
.hoursnote{display:flex;align-items:center;gap:6px;margin-top:10px;font-size:13px;padding:8px 10px;border-radius:10px;background:color-mix(in srgb,#F59E0B 14%,transparent)}
.askerr{color:var(--bad);margin:0;font-size:13.5px}
.askquote{font-size:14px;padding:10px 12px;border-radius:10px;background:var(--line2);font-style:italic}
.askclash{font-size:13px;padding:8px 10px;border-radius:10px;background:color-mix(in srgb,#F59E0B 14%,transparent);display:flex;gap:6px;align-items:center}
.myasks{display:flex;flex-direction:column;gap:8px;margin-top:12px;padding-top:12px;border-top:1px solid var(--line2)}
.myasksh{font-size:13.5px}
.myask{display:flex;gap:10px;align-items:flex-start;padding:10px 12px;border-radius:12px;border:1px solid var(--line);font-size:13.5px}
.myask.s-pending{border-color:color-mix(in srgb,#F59E0B 45%,var(--line))}
.myask.s-approved{border-color:color-mix(in srgb,var(--good) 45%,var(--line))}
.myaskr{margin:4px 0 2px;font-style:italic}
.myaskreply{margin-top:4px;font-size:13px;color:var(--ink)}
.askcta{display:flex;align-items:center;gap:12px;flex-wrap:wrap;padding:14px;border-radius:14px;background:color-mix(in srgb,var(--accent) 7%,var(--surface));border:1px dashed color-mix(in srgb,var(--accent) 40%,var(--line))}
.askcta>span{flex:1;min-width:180px;display:flex;flex-direction:column}
.askcta small{color:var(--muted);font-size:12.5px}
`;
