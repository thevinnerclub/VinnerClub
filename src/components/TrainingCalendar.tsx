// Compact month calendar of training: sessions (attended, missed, cancelled, booked, live) and logged workouts.
// Laptop: hover a day for a quick preview, click it to open its sessions in the panel beside the month.
// Phone: tap a day to open its sessions in a bottom sheet. Arrow keys move between days.
// Clients see only their own days; Navin sees all clients or the one picked in Analytics.
import { clientById } from '../data';
import { useEffect, useMemo, useRef, useState, type CSSProperties, type KeyboardEvent, type PointerEvent, type ReactNode } from 'react';
import type { Session } from '../data';
import { dayKey } from '../streak';
import { useStore } from '../store';
import { Avatar, Badge, fmtDay, fmtTime, Icon, Modal } from '../ui';
import { fmtVolume, logStats, type WorkoutLog } from '../workouts';
import { CancelModal, RescheduleModal } from './SessionActions';

const WD = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const pad = (n: number) => String(n).padStart(2, '0');
const keyOf = (y: number, m: number, d: number) => `${y}-${pad(m + 1)}-${pad(d)}`;
const parseKey = (k: string) => {
    const [y, m, d] = k.split('-').map(Number);
    return new Date(y, m - 1, d);
};
const addDays = (k: string, n: number) => {
    const d = parseKey(k);
    d.setDate(d.getDate() + n);
    return dayKey(d.getTime());
};
const longDate = (k: string) => parseKey(k).toLocaleDateString('en-IN', { weekday: 'long', day: 'numeric', month: 'long' });

type Tone = 'ok' | 'miss' | 'off' | 'live' | 'plan' | 'log';
type BadgeTone = 'good' | 'bad' | 'neutral' | 'acc' | 'warn';
const TONE: Record<Session['status'], Tone> = { completed: 'ok', missed: 'miss', cancelled: 'off', live: 'live', scheduled: 'plan' };
const LABEL: Record<Session['status'], [string, BadgeTone]> = {
    completed: ['Attended', 'good'],
    missed: ['Missed', 'bad'],
    cancelled: ['Cancelled', 'neutral'],
    live: ['Live', 'acc'],
    scheduled: ['Booked', 'neutral'],
};

interface Day {
    sessions: Session[];
    logs: WorkoutLog[];
}
interface Item {
    key: string;
    at: string;
    tone: Tone;
    title: string;
    sub: string;
    dur: string;
    clientId: string;
    badge: [string, BadgeTone];
    note?: string;
    s?: Session;
}

const PHONE = '(max-width: 760px)';
const usePhone = () => {
    const read = () => (typeof window.matchMedia === 'function' ? window.matchMedia(PHONE).matches : false);
    const [phone, setPhone] = useState(read);
    useEffect(() => {
        const mq = typeof window.matchMedia === 'function' ? window.matchMedia(PHONE) : null;
        if (!mq) return;
        const f = () => setPhone(mq.matches);
        mq.addEventListener('change', f);
        return () => mq.removeEventListener('change', f);
    }, []);
    return phone;
};

export const TrainingCalendar = ({ clientId }: { clientId: string | null }) => {
    const { state, role, openLogger } = useStore();
    const phone = usePhone();
    const now = new Date();
    const todayKey = dayKey(now.getTime());
    const [cur, setCur] = useState({ y: now.getFullYear(), m: now.getMonth() });
    const [dir, setDir] = useState<'next' | 'prev' | ''>('');
    const [sel, setSel] = useState(todayKey);
    const [sheet, setSheet] = useState(false);
    const [tip, setTip] = useState<{ k: string; x: number; y: number; up: boolean } | null>(null);
    const [focusKey, setFocusKey] = useState('');
    const [act, setAct] = useState<{ kind: 'move' | 'cancel'; s: Session } | null>(null);
    const paneRef = useRef<HTMLDivElement>(null);
    const gridRef = useRef<HTMLDivElement>(null);
    const tipTimer = useRef(0);
    const all = !clientId;
    const as = role.kind === 'trainer' ? 'trainer' : 'client';
    const first = (id: string) => name(id).split(' ')[0];
    const name = (id: string) => clientById(state, id)?.name ?? 'Former client';
    const tplName = (id: string) => state.templates.find((t) => t.id === id)?.name ?? 'Workout';
    const group = (s: Session) => (as === 'trainer' && s.groupId ? state.sessions.filter((x) => x.groupId === s.groupId && x.status === s.status) : [s]);

    const byDay = useMemo(() => {
        const m = new Map<string, Day>();
        const get = (k: string) => {
            let v = m.get(k);
            if (!v) {
                v = { sessions: [], logs: [] };
                m.set(k, v);
            }
            return v;
        };
        for (const s of state.sessions) if (!clientId || s.clientId === clientId) get(dayKey(new Date(s.start).getTime())).sessions.push(s);
        for (const l of state.logs) if (!clientId || l.clientId === clientId) get(dayKey(new Date(l.date).getTime())).logs.push(l);
        return m;
    }, [state.sessions, state.logs, clientId]);
    const loggedSessions = useMemo(() => new Set(state.logs.map((l) => l.sessionId).filter(Boolean)), [state.logs]);
    const nextUp = useMemo(
        () =>
            state.sessions
                .filter((s) => (!clientId || s.clientId === clientId) && s.status === 'scheduled' && new Date(s.start).getTime() > Date.now())
                .sort((a, b) => a.start.localeCompare(b.start))[0],
        [state.sessions, clientId],
    );

    useEffect(() => () => window.clearTimeout(tipTimer.current), []);
    useEffect(() => {
        if (!focusKey) return;
        gridRef.current?.querySelector<HTMLButtonElement>(`[data-k="${focusKey}"]`)?.focus();
        setFocusKey('');
    }, [focusKey, cur]);

    const { y, m } = cur;
    const offset = (new Date(y, m, 1).getDay() + 6) % 7;
    const count = new Date(y, m + 1, 0).getDate();
    const cells: Array<number | null> = [...Array(offset).fill(null), ...Array.from({ length: count }, (_, i) => i + 1)];
    while (cells.length % 7) cells.push(null);
    const monthPrefix = `${y}-${pad(m + 1)}-`;

    const itemsFor = (k: string): Item[] => {
        const d = byDay.get(k);
        if (!d) return [];
        const ids = new Set(d.sessions.map((s) => s.id));
        const out: Item[] = d.sessions.map((s): Item => {
            const lg = d.logs.find((l) => l.sessionId === s.id);
            const st = lg ? logStats(lg) : null;
            const parts: string[] = [];
            if (all) parts.push(tplName(s.templateId));
            if (as === 'trainer') parts.push(s.groupName ?? (all ? '' : '1-on-1'));
            if (s.status === 'completed') parts.push(`${(s.calories ?? 0).toLocaleString('en-IN')} kcal`);
            if (st) parts.push(`${st.sets} sets logged${st.volume ? `, ${fmtVolume(st.volume)}` : ''}`);
            if (s.unplanned) parts.push('Unplanned');
            let note: string | undefined;
            if (s.status === 'cancelled') {
                const by = s.cancelledBy === 'client' ? (as === 'client' ? ' by you' : ` by ${first(s.clientId)}`) : s.cancelledBy === 'trainer' ? (as === 'trainer' ? ' by you' : ` by ${state.trainer.name}`) : '';
                note = `Cancelled${by}${s.cancelReason ? `: ${s.cancelReason}` : ''}`;
            } else if (s.status === 'scheduled' && s.request?.status === 'pending') {
                note = `${as === 'client' ? 'You asked' : `${first(s.clientId)} asked`} to move it: “${s.request.reason}”`;
            } else if (s.status === 'scheduled' && s.movedFrom) {
                note = `Moved from ${fmtDay(s.movedFrom)}, ${fmtTime(s.movedFrom)}${s.moveReason ? `: ${s.moveReason}` : ''}`;
            }
            return {
                key: s.id,
                at: s.start,
                tone: TONE[s.status],
                title: all ? name(s.clientId) : tplName(s.templateId),
                sub: parts.filter(Boolean).join(' · '),
                dur: `${s.status === 'completed' ? s.minutesAttended ?? s.durationMin : s.durationMin} min`,
                clientId: s.clientId,
                badge: s.status === 'scheduled' && s.request?.status === 'pending' ? [as === 'trainer' ? 'Wants to move' : 'Request sent', 'warn'] : LABEL[s.status],
                note,
                s,
            };
        });
        for (const l of d.logs) {
            if (l.sessionId && ids.has(l.sessionId)) continue;
            const st = logStats(l);
            const by = l.loggedBy === 'trainer' ? (as === 'trainer' ? 'you' : state.trainer.name) : as === 'client' ? 'you' : first(l.clientId);
            out.push({
                key: l.id,
                at: l.date,
                tone: 'log',
                title: all ? name(l.clientId) : l.title,
                sub: [all ? l.title : '', `${st.sets} sets`, st.volume ? `${fmtVolume(st.volume)} lifted` : '', `logged by ${by}`].filter(Boolean).join(' · '),
                dur: 'Logged',
                clientId: l.clientId,
                badge: ['Workout', 'acc'],
            });
        }
        return out.sort((a, b) => a.at.localeCompare(b.at));
    };

    // Month totals
    let attended = 0, missed = 0, booked = 0, minutes = 0, logs = 0, trainedDays = 0;
    for (let d = 1; d <= count; d++) {
        const day = byDay.get(keyOf(y, m, d));
        if (!day) continue;
        let trained = day.logs.length > 0;
        for (const s of day.sessions) {
            if (s.status === 'completed') {
                attended++;
                minutes += s.minutesAttended ?? 0;
                trained = true;
            } else if (s.status === 'missed') missed++;
            else if (s.status === 'scheduled' || s.status === 'live') booked++;
        }
        logs += day.logs.length;
        if (trained) trainedDays++;
    }
    const coached = minutes >= 60 ? `${Math.floor(minutes / 60)}h ${pad(minutes % 60)}m` : `${minutes}m`;

    const firstBusy = (yy: number, mm: number) => {
        const n = new Date(yy, mm + 1, 0).getDate();
        for (let d = 1; d <= n; d++) if (byDay.has(keyOf(yy, mm, d))) return keyOf(yy, mm, d);
        return '';
    };
    const show = (yy: number, mm: number, k?: string) => {
        const a = yy * 12 + mm;
        const b = y * 12 + m;
        setDir(a > b ? 'next' : a < b ? 'prev' : '');
        setCur({ y: yy, m: mm });
        setSel(k ?? (yy === now.getFullYear() && mm === now.getMonth() ? todayKey : firstBusy(yy, mm)));
        setTip(null);
    };
    const move = (n: number) => {
        const t = new Date(y, m + n, 1);
        show(t.getFullYear(), t.getMonth());
    };
    const jump = (k: string) => {
        const d = parseKey(k);
        show(d.getFullYear(), d.getMonth(), k);
    };
    const pick = (k: string) => {
        window.clearTimeout(tipTimer.current);
        setTip(null);
        setSel(k);
        if (phone) setSheet(true);
    };
    const onKey = (e: KeyboardEvent<HTMLDivElement>) => {
        const step: Record<string, number> = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 };
        const n = step[e.key];
        if (!n) return;
        e.preventDefault();
        const nk = addDays(sel.startsWith(monthPrefix) ? sel : keyOf(y, m, 1), n);
        const d = parseKey(nk);
        if (d.getMonth() !== m || d.getFullYear() !== y) show(d.getFullYear(), d.getMonth(), nk);
        else setSel(nk);
        setFocusKey(nk);
    };
    const enter = (e: PointerEvent<HTMLButtonElement>, k: string, row: number) => {
        if (e.pointerType !== 'mouse' || phone) return;
        const pane = paneRef.current;
        if (!pane) return;
        const r = e.currentTarget.getBoundingClientRect();
        const p = pane.getBoundingClientRect();
        const up = row >= 3;
        const half = Math.min(125, p.width / 2);
        const next = { k, x: Math.min(Math.max(r.left - p.left + r.width / 2, half), p.width - half), y: up ? r.top - p.top - 6 : r.bottom - p.top + 6, up };
        window.clearTimeout(tipTimer.current);
        tipTimer.current = window.setTimeout(() => setTip(next), tip ? 40 : 160);
    };
    const leave = () => {
        window.clearTimeout(tipTimer.current);
        tipTimer.current = window.setTimeout(() => setTip(null), 90);
    };

    const actions = (s: Session, run: (f: () => void) => void): ReactNode => {
        const ahead = new Date(s.start).getTime() > Date.now();
        const canMove = s.status === 'scheduled' && ahead && (as === 'trainer' || s.request?.status !== 'pending');
        const canCancel = s.status === 'scheduled' && ahead;
        const canRebook = as === 'trainer' && s.status === 'cancelled' && ahead;
        const canLog = s.status === 'completed' && !loggedSessions.has(s.id);
        if (!canMove && !canCancel && !canRebook && !canLog) return null;
        return (
            <div className="agacts">
                {canMove && (
                    <button className="btn sm" onClick={() => run(() => setAct({ kind: 'move', s }))}>
                        <Icon name="repeat" size={13} /> {as === 'trainer' ? 'Move' : 'Reschedule'}
                    </button>
                )}
                {canCancel && (
                    <button className="btn sm ghost danger" onClick={() => run(() => setAct({ kind: 'cancel', s }))}>
                        Cancel
                    </button>
                )}
                {canRebook && (
                    <button className="btn sm" onClick={() => run(() => setAct({ kind: 'move', s }))}>
                        Rebook
                    </button>
                )}
                {canLog && (
                    <button className="btn sm primary" onClick={() => run(() => openLogger({ clientId: s.clientId, sessionId: s.id }))}>
                        Log sets
                    </button>
                )}
            </div>
        );
    };

    const detail = (k: string, inSheet: boolean) => {
        if (!k)
            return (
                <div className="agempty">
                    <Icon name="clock" size={22} />
                    <span>Pick a day to see its sessions.</span>
                </div>
            );
        const its = itemsFor(k);
        const run = (f: () => void) => {
            if (inSheet) setSheet(false);
            f();
        };
        const d = parseKey(k);
        return (
            <>
                {!inSheet && (
                    <div className="aghead">
                        <div>
                            <b>{d.toLocaleDateString('en-IN', { weekday: 'long' })}</b>
                            <span>
                                {d.toLocaleDateString('en-IN', { day: 'numeric', month: 'long', year: 'numeric' })}
                                {k === todayKey ? ' · Today' : ''}
                            </span>
                        </div>
                        {its.length > 0 && <span className="agcount">{its.length} {its.length === 1 ? 'item' : 'items'}</span>}
                    </div>
                )}
                {its.length ? (
                    <div className="aglist">
                        {its.map((it, i) => (
                            <div key={it.key} className={`agitem t-${it.tone}`} style={{ '--i': i } as CSSProperties}>
                                <div className="agtime">
                                    <b className="num">{fmtTime(it.at)}</b>
                                    <small>{it.dur}</small>
                                </div>
                                <div className="agmain">
                                    <div className="agtitle">
                                        {all && <Avatar name={name(it.clientId)} size={22} />}
                                        <b>{it.title}</b>
                                        <Badge tone={it.badge[1]}>
                                            {it.tone === 'live' && <span className="livedot" />} {it.badge[0]}
                                        </Badge>
                                    </div>
                                    {it.sub && <div className="agsub">{it.sub}</div>}
                                    {it.note && <div className="agnote">{it.note}</div>}
                                    {it.s && actions(it.s, run)}
                                </div>
                            </div>
                        ))}
                    </div>
                ) : (
                    <div className="agempty">
                        <Icon name={k > todayKey ? 'clock' : 'flame'} size={22} />
                        <span>{k > todayKey ? 'Nothing booked yet.' : k === todayKey ? 'Nothing on today.' : 'Rest day. Nothing logged.'}</span>
                        {nextUp && dayKey(new Date(nextUp.start).getTime()) !== k && (
                            <button className="linkbtn" onClick={() => jump(dayKey(new Date(nextUp.start).getTime()))}>
                                Next booked: {fmtDay(nextUp.start)}, {fmtTime(nextUp.start)}
                            </button>
                        )}
                    </div>
                )}
            </>
        );
    };

    const tipItems = tip && tip.k !== sel ? itemsFor(tip.k) : [];
    const stats: Array<[string, string | number, string]> = [
        ...(all ? [] : ([['', trainedDays, trainedDays === 1 ? 'training day' : 'training days']] as Array<[string, number, string]>)),
        ['ok', attended, 'attended'],
        ['miss', missed, 'missed'],
        ['plan', booked, 'booked'],
        ['', coached, 'coached'],
        ['', logs, logs === 1 ? 'workout logged' : 'workouts logged'],
    ];

    return (
        <section className="section cal2" aria-label="Training calendar">
            <div className="calbar">
                <div style={{ minWidth: 0 }}>
                    <h2>{all ? 'Training calendar' : role.kind === 'client' ? 'Your training calendar' : `${first(clientId ?? '')}'s training calendar`}</h2>
                    <div className="calstats">
                        {stats.map(([t, v, l]) => (
                            <span key={l} className={`cst${t ? ` ${t}` : ''}`}>
                                <b>{v}</b> {l}
                            </span>
                        ))}
                        {all && <span className="cst muted">All clients</span>}
                    </div>
                </div>
                <div className="calnav">
                    <button className="calicon" aria-label="Previous month" onClick={() => move(-1)}>
                        <Icon name="left" size={16} />
                    </button>
                    <b className="calmonth" key={`${y}-${m}`}>
                        {new Date(y, m, 1).toLocaleDateString('en-IN', { month: 'long', year: 'numeric' })}
                    </b>
                    <button className="calicon" aria-label="Next month" onClick={() => move(1)}>
                        <Icon name="right" size={16} />
                    </button>
                    <button className="btn sm" onClick={() => jump(todayKey)}>
                        Today
                    </button>
                </div>
            </div>

            <div className="calbody">
                <div className="calpane" ref={paneRef}>
                    <div className="calwds" aria-hidden>
                        {WD.map((w) => (
                            <span key={w}>{phone ? w[0] : w}</span>
                        ))}
                    </div>
                    <div className={`calgrid2${dir ? ` slide-${dir}` : ''}`} key={`${y}-${m}`} ref={gridRef} onKeyDown={onKey} aria-label="Days of the month">
                        {cells.map((d, i) => {
                            if (d === null) return <span key={`b${i}`} className="cd blank" aria-hidden />;
                            const k = keyOf(y, m, d);
                            const its = itemsFor(k);
                            const tones = all ? Array.from(new Set(its.map((x) => x.tone))) : its.map((x) => x.tone);
                            const trained = its.some((x) => x.tone === 'ok' || x.tone === 'log');
                            const cls = ['cd', trained && 'trained', k === todayKey && 'today', k === sel && 'sel', k < todayKey && !its.length && 'past'].filter(Boolean).join(' ');
                            return (
                                <button
                                    key={k}
                                    data-k={k}
                                    className={cls}
                                    tabIndex={k === sel || (!sel.startsWith(monthPrefix) && d === 1) ? 0 : -1}
                                    aria-pressed={k === sel}
                                    aria-label={`${longDate(k)}${its.length ? `, ${its.length} ${its.length === 1 ? 'item' : 'items'}` : ''}`}
                                    style={{ '--i': i } as CSSProperties}
                                    onPointerEnter={(e) => enter(e, k, Math.floor(i / 7))}
                                    onPointerLeave={leave}
                                    onClick={() => pick(k)}
                                >
                                    <span className="cdn">{d}</span>
                                    <span className="cdd" aria-hidden>
                                        {tones.slice(0, 3).map((t, j) => (
                                            <i key={j} className={`d-${t}`} />
                                        ))}
                                        {tones.length > 3 && <em>+</em>}
                                    </span>
                                    {all && its.length > 1 && <span className="cdc">{its.length}</span>}
                                </button>
                            );
                        })}
                    </div>
                    <div className="callegend" aria-hidden>
                        <span><i className="d-ok" /> Attended</span>
                        <span><i className="d-miss" /> Missed</span>
                        <span><i className="d-plan" /> Booked</span>
                        <span><i className="d-off" /> Cancelled</span>
                        <span><i className="d-log" /> Logged</span>
                    </div>
                    {tip && tipItems.length > 0 && (
                        <div className={`caltip ${tip.up ? 'up' : 'down'}`} style={{ left: tip.x, top: tip.y }} aria-hidden>
                            <div className="caltipin" key={tip.k}>
                                <b className="tiph">{longDate(tip.k)}</b>
                                {tipItems.slice(0, 4).map((it) => (
                                    <div key={it.key} className="tiprow">
                                        <span className="num">{fmtTime(it.at)}</span>
                                        <i className={`d-${it.tone}`} />
                                        <span className="t">{it.title}</span>
                                        <small>{it.badge[0]}</small>
                                    </div>
                                ))}
                                {tipItems.length > 4 && <div className="tipmore">+{tipItems.length - 4} more</div>}
                                <div className="tiphint">Click to open the day</div>
                            </div>
                        </div>
                    )}
                </div>
                {!phone && (
                    <aside className="calagenda" key={sel} aria-live="polite">
                        {detail(sel, false)}
                    </aside>
                )}
            </div>

            {phone && sheet && sel && (
                <Modal
                    title={longDate(sel)}
                    onClose={() => setSheet(false)}
                    footer={
                        <button className="btn" onClick={() => setSheet(false)}>
                            Close
                        </button>
                    }
                >
                    <div className="calsheet">{detail(sel, true)}</div>
                </Modal>
            )}
            {act?.kind === 'move' && <RescheduleModal sessions={group(act.s)} focus={act.s} as={as} onClose={() => setAct(null)} />}
            {act?.kind === 'cancel' && (
                <CancelModal sessions={group(act.s)} focus={act.s} as={as} onClose={() => setAct(null)} onReschedule={() => setAct({ ...act, kind: 'move' })} />
            )}
        </section>
    );
};
