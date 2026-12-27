// Announcements: Navin posts messages to all clients or to chosen ones. Clients see them at the top of
// My sessions (new ones highlighted) and can get a phone alert. Navin sees how many have read each one.
import { useState } from 'react';
import { annActive, announcementFor, uid, type Announcement, type AppState } from '../data';
import { useNow, useStore } from '../store';
import { Avatar, Field, Icon } from '../ui';

const QUICK = ['Schedule change', 'Holiday notice', 'New class', 'Payment reminder', 'Tip of the week'];

export const annStamp = (a: Announcement) => a.updatedAt ?? a.createdAt;

const ago = (iso: string) => {
    const m = Math.round((Date.now() - new Date(iso).getTime()) / 60000);
    if (m < 1) return 'just now';
    if (m < 60) return `${m} min ago`;
    const h = Math.round(m / 60);
    if (h < 24) return `${h} h ago`;
    const d = Math.round(h / 24);
    if (d < 7) return `${d} ${d === 1 ? 'day' : 'days'} ago`;
    return new Date(iso).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' });
};

/** "ends in 25 min", "until 23 Dec, 9:00 pm", or "ended 2 h ago". */
export const endsLabel = (iso: string, now = Date.now()) => {
    const ms = new Date(iso).getTime() - now;
    if (ms <= 0) return `ended ${ago(iso)}`;
    const m = Math.ceil(ms / 60000);
    if (m < 60) return `ends in ${m} min`;
    const h = Math.round(m / 60);
    if (h < 24) return `ends in ${h} h`;
    return `until ${new Date(iso).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })}`;
};

const DURS: Array<[string, string, number]> = [
    ['30m', '30 min', 30],
    ['1h', '1 hour', 60],
    ['3h', '3 hours', 180],
    ['1d', '1 day', 1440],
    ['3d', '3 days', 4320],
    ['1w', '1 week', 10080],
    ['none', 'Until I remove it', 0],
    ['custom', 'Until a date', -1],
];
const pad = (n: number) => String(n).padStart(2, '0');
const toLocalInput = (iso: string) => {
    const d = new Date(iso);
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
};
const fmtWhen = (iso: string) => new Date(iso).toLocaleString('en-IN', { weekday: 'short', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });

const sortAnn = (list: Announcement[]) => [...list].sort((a, b) => Number(!!b.pinned) - Number(!!a.pinned) || annStamp(b).localeCompare(annStamp(a)));
const audienceOf = (s: AppState, a: Announcement) => (a.to === 'all' ? s.clients : s.clients.filter((c) => a.to.includes(c.id)));

export const AnnCard = ({ a, from, isNew, now }: { a: Announcement; from: string; isNew?: boolean; now?: number }) => (
    <article className={`anncard${a.important ? ' important' : ''}${isNew ? ' new' : ''}`}>
        <div className="annhead">
            <span className="annic">
                <Icon name={a.important ? 'broadcast' : 'chat'} size={15} />
            </span>
            <span className="annmeta">
                <b>{a.title || `Message from ${from}`}</b>
                <small>
                    {from} · {ago(annStamp(a))}
                    {a.updatedAt ? ' · edited' : ''}
                    {a.expiresAt ? ` · ${endsLabel(a.expiresAt, now ?? Date.now())}` : ''}
                </small>
            </span>
            {a.important && <span className="anntag imp">Important</span>}
            {a.pinned && (
                <span className="anntag">
                    <Icon name="pin" size={11} /> Pinned
                </span>
            )}
            {isNew && <span className="anntag new">New</span>}
        </div>
        <p className="annbody">{a.body}</p>
    </article>
);

/** On the client's My sessions: Navin's messages for them. */
export const ClientAnnouncements = ({ clientId }: { clientId: string }) => {
    const { state, update, auth } = useStore();
    const [all, setAll] = useState(false);
    const now = useNow(30000); // messages disappear on their own when their time is up
    const me = state.clients.find((c) => c.id === clientId);
    const mine = sortAnn((state.announcements ?? []).filter((a) => announcementFor(a, clientId) && annActive(a, now)));
    if (!mine.length) return null;
    const seen = me?.annSeenAt ?? '';
    const isNew = (a: Announcement) => annStamp(a) > seen;
    const unread = mine.filter(isNew).length;
    const top = mine.filter((a) => a.pinned || isNew(a));
    const shown = all ? mine : top.length ? top.slice(0, 3) : mine.slice(0, 1);
    const coach = state.trainer.name.split(' ')[0];
    const canMark = auth?.kind === 'client';
    const markRead = () => {
        if (!canMark) return;
        const now = new Date().toISOString();
        update((s) => ({ ...s, clients: s.clients.map((c) => (c.id === clientId ? { ...c, annSeenAt: now } : c)) }));
    };
    return (
        <section className="annlist" aria-label={`Messages from ${coach}`}>
            <div className="annlisthead">
                <h3>
                    Messages from {coach}
                    {unread > 0 && <span className="annbadge">{unread} new</span>}
                </h3>
                <span className="row" style={{ gap: 4 }}>
                    {unread > 0 && (
                        <button className="btn sm ghost" onClick={markRead} disabled={!canMark} title={canMark ? undefined : 'Only the client can mark messages as read'}>
                            <Icon name="check" size={14} /> Mark as read
                        </button>
                    )}
                    {(all || mine.length > shown.length) && (
                        <button className="btn sm ghost" onClick={() => setAll((v) => !v)}>
                            {all ? 'Show less' : `See all (${mine.length})`}
                        </button>
                    )}
                </span>
            </div>
            {shown.map((a) => (
                <AnnCard key={a.id} a={a} from={coach} isNew={isNew(a)} now={now} />
            ))}
        </section>
    );
};

/** Navin's Announcements page: write, target, post, and see who has read each message. */
export const Announcements = () => {
    const { state, update, notify } = useStore();
    const [title, setTitle] = useState('');
    const [body, setBody] = useState('');
    const [mode, setMode] = useState<'all' | 'some'>('all');
    const [ids, setIds] = useState<string[]>([]);
    const [important, setImportant] = useState(false);
    const [pinned, setPinned] = useState(false);
    const [alert, setAlert] = useState(true);
    const [editing, setEditing] = useState<string | null>(null);
    const [err, setErr] = useState('');
    const [dur, setDur] = useState('none');
    const [until, setUntil] = useState('');
    const [show, setShow] = useState<'all' | 'live' | 'ended'>('all');
    const now = useNow(30000);
    /** When it stops showing, from the "Show for" choice. */
    const expiry = (): { iso?: string; error?: string } => {
        if (dur === 'none') return {};
        if (dur === 'custom') {
            if (!until) return { error: 'Pick the date and time it should stop showing.' };
            const t = new Date(until).getTime();
            if (Number.isNaN(t)) return { error: 'Pick a valid date and time.' };
            if (t <= Date.now() + 60000) return { error: 'Pick a time in the future.' };
            if (t > Date.now() + 366 * 864e5) return { error: 'Pick a time within the next year.' };
            return { iso: new Date(t).toISOString() };
        }
        const mins = DURS.find(([id]) => id === dur)?.[2] ?? 0;
        return { iso: new Date(Date.now() + mins * 60000).toISOString() };
    };
    const exp = expiry();
    const coach = state.trainer.name.split(' ')[0];
    const all = sortAnn(state.announcements ?? []);
    const live = all.filter((a) => annActive(a, now));
    const ended = all.filter((a) => !annActive(a, now));
    const list = show === 'live' ? live : show === 'ended' ? ended : [...live, ...ended];
    const first = (id: string) => state.clients.find((c) => c.id === id)?.name.split(' ')[0] ?? 'Former client';

    const reset = () => {
        setTitle('');
        setBody('');
        setMode('all');
        setIds([]);
        setImportant(false);
        setPinned(false);
        setAlert(true);
        setEditing(null);
        setErr('');
        setDur('none');
        setUntil('');
    };
    const toggle = (id: string) => setIds((x) => (x.includes(id) ? x.filter((y) => y !== id) : [...x, id]));
    const post = () => {
        const text = body.trim();
        if (!text) return setErr('Write a message first.');
        if (mode === 'some' && !ids.length) return setErr('Pick at least one client.');
        if (exp.error) return setErr(exp.error);
        const to: Announcement['to'] = mode === 'all' ? 'all' : ids;
        const stamp = new Date().toISOString();
        if (editing) {
            const id = editing;
            const before = state.announcements.find((a) => a.id === id);
            update((s) => ({ ...s, announcements: s.announcements.map((a) => (a.id === id ? { ...a, title: title.trim(), body: text, to, important, pinned, expiresAt: exp.iso, updatedAt: stamp } : a)) }));
            notify('Message updated', before ? () => update((s) => ({ ...s, announcements: s.announcements.map((a) => (a.id === id ? before : a)) })) : undefined);
        } else {
            const a: Announcement = { id: uid('an'), title: title.trim(), body: text, to, important, pinned, alert, createdAt: stamp, ...(exp.iso ? { expiresAt: exp.iso } : {}) };
            update((s) => ({ ...s, announcements: [a, ...(s.announcements ?? [])] }));
            const n = mode === 'all' ? state.clients.length : ids.length;
            notify(`Posted to ${mode === 'all' ? 'all' : n} ${n === 1 ? 'client' : 'clients'}${exp.iso ? `, showing ${endsLabel(exp.iso)}` : ''}${alert ? ', with a phone alert' : ''}`, () =>
                update((s) => ({ ...s, announcements: s.announcements.filter((x) => x.id !== a.id) })),
            );
        }
        reset();
    };
    const edit = (a: Announcement) => {
        setEditing(a.id);
        setTitle(a.title);
        setBody(a.body);
        setMode(a.to === 'all' ? 'all' : 'some');
        setIds(a.to === 'all' ? [] : a.to);
        setImportant(!!a.important);
        setPinned(!!a.pinned);
        setDur(a.expiresAt ? 'custom' : 'none');
        setUntil(a.expiresAt ? toLocalInput(a.expiresAt) : '');
        setErr('');
        window.scrollTo({ top: 0, behavior: 'smooth' });
    };
    const remove = (a: Announcement) => {
        update((s) => ({ ...s, announcements: s.announcements.filter((x) => x.id !== a.id) }));
        if (editing === a.id) reset();
        notify('Message deleted', () => update((s) => ({ ...s, announcements: [a, ...s.announcements] })));
    };
    const extend = (a: Announcement) => {
        const before = a;
        const to = new Date(Math.max(Date.now(), a.expiresAt ? new Date(a.expiresAt).getTime() : 0) + 864e5).toISOString();
        update((s) => ({ ...s, announcements: s.announcements.map((x) => (x.id === a.id ? { ...x, expiresAt: to } : x)) }));
        notify(`Showing again, ${endsLabel(to)}`, () => update((s) => ({ ...s, announcements: s.announcements.map((x) => (x.id === a.id ? before : x)) })));
    };
    const pin = (a: Announcement) => update((s) => ({ ...s, announcements: s.announcements.map((x) => (x.id === a.id ? { ...x, pinned: !x.pinned } : x)) }));
    const audienceLabel = (a: Announcement) => {
        if (a.to === 'all') return `All clients (${state.clients.length})`;
        const names = a.to.map(first);
        return names.length <= 3 ? names.join(', ') : `${names.slice(0, 3).join(', ')} +${names.length - 3}`;
    };
    const preview: Announcement | null = body.trim()
        ? { id: 'preview', title: title.trim(), body: body.trim(), to: 'all', createdAt: new Date().toISOString(), important, pinned, ...(exp.iso ? { expiresAt: exp.iso } : {}) }
        : null;

    return (
        <div className="annpage">
            <section className="section anncompose">
                <h2>{editing ? 'Edit message' : 'New message'}</h2>
                <p className="muted" style={{ fontSize: 13, margin: '2px 0 10px' }}>
                    Clients see it at the top of My sessions. Each client only sees messages meant for them.
                </p>
                {!editing && (
                    <div className="annquick" aria-label="Start from">
                        {QUICK.map((q) => (
                            <button key={q} className="annchip" onClick={() => setTitle(q)}>
                                {q}
                            </button>
                        ))}
                    </div>
                )}
                <Field label="Title (optional)">
                    <input className="input" maxLength={80} value={title} onChange={(e) => setTitle(e.target.value)} />
                </Field>
                <Field label="Message">
                    <textarea className="input" rows={4} maxLength={1000} value={body} onChange={(e) => setBody(e.target.value)} placeholder={`Hi everyone, ...`} />
                </Field>
                <div className="annto">
                    <span className="muted" style={{ fontSize: 13 }}>Send to</span>
                    <div className="seg" role="group" aria-label="Send to">
                        <button aria-pressed={mode === 'all'} onClick={() => setMode('all')}>
                            All clients ({state.clients.length})
                        </button>
                        <button aria-pressed={mode === 'some'} onClick={() => setMode('some')}>
                            Choose clients{mode === 'some' && ids.length ? ` (${ids.length})` : ''}
                        </button>
                    </div>
                </div>
                {mode === 'some' && (
                    <div className="pickclients" style={{ marginTop: 8 }}>
                        {state.clients.map((c) => (
                            <button key={c.id} className="pickclient" aria-pressed={ids.includes(c.id)} onClick={() => toggle(c.id)}>
                                <Avatar name={c.name} size={28} />
                                <span>{c.name}</span>
                            </button>
                        ))}
                    </div>
                )}
                <div className="annto">
                    <span className="muted" style={{ fontSize: 13 }}>Show for</span>
                    <div className="annchips" role="radiogroup" aria-label="Show for">
                        {DURS.map(([id, label]) => (
                            <button key={id} role="radio" aria-checked={dur === id} className={`annchip${dur === id ? ' on' : ''}`} onClick={() => setDur(id)}>
                                {label}
                            </button>
                        ))}
                    </div>
                </div>
                {dur === 'custom' && (
                    <Field label="Show until">
                        <input type="datetime-local" className="input" value={until} min={toLocalInput(new Date(Date.now() + 5 * 60000).toISOString())} onChange={(e) => setUntil(e.target.value)} />
                    </Field>
                )}
                <p className={`annwhen${exp.error && dur === 'custom' && until ? ' bad' : ''}`}>
                    <Icon name="clock" size={13} />{' '}
                    {exp.iso ? `Clients stop seeing it ${fmtWhen(exp.iso)}. You can still see it here.` : exp.error && until ? exp.error : dur === 'custom' ? 'Pick the date and time it should stop showing.' : 'Clients see it until you delete it.'}
                </p>
                <div className="annopts">
                    <label>
                        <input type="checkbox" checked={important} onChange={(e) => setImportant(e.target.checked)} /> Mark as important
                    </label>
                    <label>
                        <input type="checkbox" checked={pinned} onChange={(e) => setPinned(e.target.checked)} /> Pin to the top
                    </label>
                    {!editing && (
                        <label>
                            <input type="checkbox" checked={alert} onChange={(e) => setAlert(e.target.checked)} /> Send a phone alert too
                        </label>
                    )}
                </div>
                {preview && (
                    <div className="annpreview">
                        <span className="muted" style={{ fontSize: 12.5 }}>How clients will see it</span>
                        <AnnCard a={preview} from={coach} isNew />
                    </div>
                )}
                {err && <div style={{ color: 'var(--bad)', marginTop: 10 }}>{err}</div>}
                <div className="row" style={{ justifyContent: 'flex-end', gap: 8, marginTop: 12 }}>
                    {editing && (
                        <button className="btn" onClick={reset}>
                            Cancel
                        </button>
                    )}
                    <button className="btn primary" onClick={post}>
                        <Icon name="send" size={15} /> {editing ? 'Save changes' : 'Post message'}
                    </button>
                </div>
            </section>

            <section className="section">
                <div className="row" style={{ justifyContent: 'space-between', marginBottom: 10 }}>
                    <h2>Posted ({all.length})</h2>
                    {ended.length > 0 && (
                        <div className="seg" role="group" aria-label="Show">
                            <button aria-pressed={show === 'all'} onClick={() => setShow('all')}>All</button>
                            <button aria-pressed={show === 'live'} onClick={() => setShow('live')}>Showing ({live.length})</button>
                            <button aria-pressed={show === 'ended'} onClick={() => setShow('ended')}>Ended ({ended.length})</button>
                        </div>
                    )}
                </div>
                {!list.length && <div className="empty">{all.length ? 'Nothing here.' : 'No messages yet. Your first one shows up here.'}</div>}
                <div className="annposted">
                    {list.map((a) => {
                        const targets = audienceOf(state, a);
                        const seen = targets.filter((c) => (c.annSeenAt ?? '') >= annStamp(a)).length;
                        const over = !annActive(a, now);
                        return (
                            <div key={a.id} className={`annitem${editing === a.id ? ' editing' : ''}${over ? ' ended' : ''}`}>
                                <AnnCard a={a} from={coach} now={now} />
                                <div className="annfoot">
                                    <span className="muted">
                                        <Icon name="users" size={13} /> {audienceLabel(a)}
                                    </span>
                                    <span className={`annseen${targets.length && seen === targets.length ? ' all' : ''}`}>
                                        <Icon name="eye" size={13} /> Read by {seen} of {targets.length}
                                    </span>
                                    {a.expiresAt && (
                                        <span className={`annstate${over ? ' ended' : ''}`}>
                                            <Icon name="clock" size={13} /> {over ? `Hidden from clients, ${endsLabel(a.expiresAt, now)}` : `Showing, ${endsLabel(a.expiresAt, now)}`}
                                        </span>
                                    )}
                                    <span className="row" style={{ gap: 4, marginLeft: 'auto' }}>
                                        {over && (
                                            <button className="btn sm" onClick={() => extend(a)}>
                                                <Icon name="repeat" size={13} /> Show 1 more day
                                            </button>
                                        )}
                                        <button className="btn sm ghost" onClick={() => pin(a)}>
                                            <Icon name="pin" size={13} /> {a.pinned ? 'Unpin' : 'Pin'}
                                        </button>
                                        <button className="btn sm ghost" onClick={() => edit(a)}>
                                            <Icon name="edit" size={13} /> Edit
                                        </button>
                                        <button className="btn sm ghost danger" onClick={() => remove(a)}>
                                            <Icon name="trash" size={13} /> Delete
                                        </button>
                                    </span>
                                </div>
                            </div>
                        );
                    })}
                </div>
            </section>
        </div>
    );
};

export const annCss = `
.annpage{max-width:880px}
.anncompose .field{margin-top:8px}
.anncompose textarea{resize:vertical;min-height:96px;font:inherit}
.annquick{display:flex;gap:6px;overflow-x:auto;scrollbar-width:none;padding-bottom:2px}
.annquick::-webkit-scrollbar{display:none}
.annchip{flex:none;height:30px;padding:0 12px;border-radius:999px;border:1px solid var(--line);background:var(--surface);color:var(--ink);font:inherit;font-size:12.5px;font-weight:600;cursor:pointer}
.annchip:hover{border-color:var(--accent);color:var(--accent)}
.annchip.on{background:var(--accent);border-color:var(--accent);color:#fff}
.annchips{display:flex;flex-wrap:wrap;gap:6px}
.annwhen{display:flex;align-items:center;gap:6px;margin:8px 0 0;font-size:12.5px;color:var(--muted)}
.annwhen.bad{color:var(--bad)}
.annstate{color:var(--muted)}
.annstate.ended{color:var(--warn)}
.annitem.ended .anncard{opacity:.62}
.annto{display:flex;align-items:center;gap:10px;flex-wrap:wrap;margin-top:12px}
.annopts{display:flex;flex-wrap:wrap;gap:8px 18px;margin-top:12px;font-size:13.5px}
.annopts label{display:inline-flex;align-items:center;gap:6px;cursor:pointer}
.annopts input{accent-color:var(--accent)}
.annpreview{display:flex;flex-direction:column;gap:6px;margin-top:14px;padding:12px;border-radius:14px;background:var(--line2)}
.anncard{padding:12px 14px;border-radius:14px;background:var(--surface);border:1px solid var(--line2)}
.anncard.new{border-color:color-mix(in srgb,var(--accent) 40%,transparent);box-shadow:0 0 0 3px color-mix(in srgb,var(--accent) 10%,transparent)}
.anncard.important{border-left:4px solid var(--accent)}
.annhead{display:flex;align-items:flex-start;gap:10px;flex-wrap:wrap}
.annic{flex:none;width:30px;height:30px;border-radius:50%;display:grid;place-items:center;background:var(--accent-soft);color:var(--accent)}
.anncard.important .annic{background:var(--accent);color:#fff}
.annmeta{flex:1;min-width:140px;display:flex;flex-direction:column}
.annmeta b{font-size:14.5px;line-height:1.3}
.annmeta small{font-size:12px;color:var(--muted)}
.anntag{display:inline-flex;align-items:center;gap:3px;height:22px;padding:0 8px;border-radius:999px;background:var(--line2);color:var(--muted);font-size:11.5px;font-weight:700}
.anntag.new{background:var(--accent);color:#fff}
.anntag.imp{background:var(--bad-soft);color:var(--bad)}
.annbody{margin:8px 0 0;font-size:14px;line-height:1.5;white-space:pre-wrap;overflow-wrap:anywhere}
.annlist{display:flex;flex-direction:column;gap:8px;margin:0 0 14px}
.annlisthead{display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap}
.annlisthead h3{display:flex;align-items:center;gap:8px;margin:0;font-size:16px}
.annbadge{padding:1px 8px;border-radius:999px;background:var(--accent);color:#fff;font-size:11.5px;font-weight:700}
.annposted{display:flex;flex-direction:column;gap:10px}
.annitem.editing .anncard{outline:2px dashed var(--accent);outline-offset:2px}
.annfoot{display:flex;align-items:center;gap:6px 14px;flex-wrap:wrap;padding:6px 4px 0;font-size:12.5px}
.annfoot>span{display:inline-flex;align-items:center;gap:5px}
.annseen{color:var(--muted)}
.annseen.all{color:var(--good)}
@media (max-width:560px){.annfoot .row{margin-left:0!important;width:100%}.annfoot .row .btn{flex:1}}
`;
