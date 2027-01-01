// Settings > Activity log (technical admin only): the whole audit log, newest first, with filters, a search box,
// details that open on click, and a CSV of what the filters show. Only what the server already records.
import { useCallback, useEffect, useRef, useState } from 'react';
import { ApiError, request } from '../cloud/api';
import { Icon } from '../ui';
import { BusyButton } from './Busy';
import { Callout } from './setCard';

interface Entry {
    id: number;
    at: string;
    action: string;
    label: string;
    tone?: string;
    user: string;
    who: { name: string; role: string; kind: string };
    text: string;
    ip: string | null;
    detail: Record<string, unknown>;
}
interface TypeOpt {
    id: string;
    label: string;
    group?: boolean;
}
interface Page {
    items: Entry[];
    more: boolean;
    next: number;
    types: TypeOpt[];
    people: Array<{ id: string; name: string }>;
}
interface Filters {
    user: string;
    type: string;
    from: string;
    to: string;
    q: string;
}
const NONE: Filters = { user: '', type: '', from: '', to: '', q: '' };
const PAGE = 50;

const msg = (e: unknown) => (e instanceof ApiError ? e.message : 'Something went wrong. Please try again.');
const when = (t: string) => new Date(t).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });
const qs = (f: Filters, extra: Record<string, string | number> = {}) => {
    const p = new URLSearchParams();
    for (const [k, v] of Object.entries({ ...f, ...extra })) if (v !== '' && v != null) p.set(k, String(v));
    return p.toString();
};

// "Open this person's entries": set before the tab opens, or told to an open tab
let pendingUser = '';
export const openActivityFor = (identity: string) => {
    pendingUser = identity;
    try {
        window.localStorage.setItem('vinner-settings-tab', 'activity');
    } catch {
        // fine
    }
    window.dispatchEvent(new CustomEvent('vinner-settings-tab', { detail: 'activity' }));
    window.dispatchEvent(new CustomEvent('vinner-activity-user', { detail: identity }));
};

/** mine: Navin's Activity tab (his own actions and his clients' events, from /api/activity/mine). Without it: Amit's full log. */
export const ActivityLogTab = ({ mine = false }: { mine?: boolean }) => {
    const base = mine ? '/api/activity/mine' : '/api/access/activity';
    const [f, setF] = useState<Filters>(() => {
        const user = pendingUser;
        pendingUser = '';
        return { ...NONE, user };
    });
    const [q, setQ] = useState(f.q); // typed text, applied after a short pause
    const [items, setItems] = useState<Entry[]>([]);
    const [more, setMore] = useState(false);
    const [next, setNext] = useState(0);
    const [meta, setMeta] = useState<{ types: TypeOpt[]; people: Array<{ id: string; name: string }> }>({ types: [], people: [] });
    const [loading, setLoading] = useState(true);
    const [err, setErr] = useState('');
    const [open, setOpen] = useState<number | null>(null);
    const [busy, setBusy] = useState(false);
    const [note, setNote] = useState('');
    const run = useRef(0);

    const load = useCallback(
        async (after: number) => {
            const id = ++run.current;
            setLoading(true);
            setErr('');
            try {
                const r = await request<Page>(`${base}?${qs(f, { limit: PAGE, ...(after ? { before: after } : {}) })}`);
                if (id !== run.current) return;
                setItems((old) => (after ? [...old, ...r.items] : r.items));
                setMore(r.more);
                setNext(r.next);
                setMeta({ types: r.types, people: r.people });
            } catch (e) {
                if (id === run.current) setErr(msg(e));
            } finally {
                if (id === run.current) setLoading(false);
            }
        },
        [f, base],
    );
    useEffect(() => {
        setOpen(null);
        void load(0);
    }, [load]);
    useEffect(() => {
        const t = window.setTimeout(() => setF((x) => (x.q === q ? x : { ...x, q })), 350);
        return () => window.clearTimeout(t);
    }, [q]);
    useEffect(() => {
        const h = (e: Event) => {
            pendingUser = '';
            setF({ ...NONE, user: (e as CustomEvent<string>).detail });
            setQ('');
        };
        window.addEventListener('vinner-activity-user', h);
        return () => window.removeEventListener('vinner-activity-user', h);
    }, []);

    // Load more when the end of the list comes into view
    const end = useRef<HTMLDivElement>(null);
    useEffect(() => {
        const el = end.current;
        if (!el || !more || loading || typeof IntersectionObserver === 'undefined') return;
        const io = new IntersectionObserver((es) => es.some((x) => x.isIntersecting) && void load(next), { rootMargin: '200px' });
        io.observe(el);
        return () => io.disconnect();
    }, [more, loading, next, load]);

    const exportCsv = async () => {
        setBusy(true);
        setNote('');
        try {
            const r = await request<{ name: string; csv: string; rows: number; more: boolean }>(`${base}?${qs(f, { format: 'csv' })}`, { timeout: 60000 });
            const url = URL.createObjectURL(new Blob([r.csv], { type: 'text/csv;charset=utf-8' }));
            const a = document.createElement('a');
            a.href = url;
            a.download = r.name;
            document.body.appendChild(a);
            a.click();
            a.remove();
            URL.revokeObjectURL(url);
            setNote(`${r.rows} entries saved${r.more ? ' (the first ones; narrow the dates for the rest)' : ''}.`);
        } catch (e) {
            setNote(msg(e));
        } finally {
            setBusy(false);
        }
    };
    const set = (patch: Partial<Filters>) => setF((x) => ({ ...x, ...patch }));
    const active = !!(f.user || f.type || f.from || f.to || f.q);
    const groups = meta.types.filter((t) => t.group);
    const events = meta.types.filter((t) => !t.group);
    const shownType = (t: string) => meta.types.find((x) => x.id === t)?.label ?? t;

    return (
        <div className="settings acc">
            <section className="section setsec accard" id="set-activity-log">
                <h2>
                    <Icon name="clipboard" size={17} /> {mine ? 'Activity' : 'Activity log'}
                </h2>
                <p className="muted setsub">{mine ? 'Your own actions and what happened with your clients, newest first.' : 'Everything the system recorded, newest first.'} Open an entry to see its details. Passwords, codes and tokens are never shown.</p>
                <div className="alfilters">
                    <label className="alsearch">
                        Search
                        <input className="input" type="search" placeholder="Name, event, address or detail" value={q} onChange={(e) => setQ(e.target.value)} />
                    </label>
                    <label>
                        Person
                        <select className="input" value={f.user} onChange={(e) => set({ user: e.target.value })}>
                            <option value="">Everyone</option>
                            {meta.people.map((p) => (
                                <option key={p.id} value={p.id}>
                                    {p.name}
                                </option>
                            ))}
                            {f.user && !meta.people.some((p) => p.id === f.user) && <option value={f.user}>{f.user}</option>}
                        </select>
                    </label>
                    <label>
                        Event type
                        <select className="input" value={f.type} onChange={(e) => set({ type: e.target.value })}>
                            <option value="">All events</option>
                            <optgroup label="Groups">
                                {groups.map((t) => (
                                    <option key={t.id} value={t.id}>
                                        {t.label}
                                    </option>
                                ))}
                            </optgroup>
                            <optgroup label="Single events">
                                {events.map((t) => (
                                    <option key={t.id} value={t.id}>
                                        {t.label}
                                    </option>
                                ))}
                            </optgroup>
                        </select>
                    </label>
                    <label>
                        From
                        <input className="input" type="date" value={f.from} max={f.to || undefined} onChange={(e) => set({ from: e.target.value })} />
                    </label>
                    <label>
                        To
                        <input className="input" type="date" value={f.to} min={f.from || undefined} onChange={(e) => set({ to: e.target.value })} />
                    </label>
                </div>
                <div className="albar">
                    <span className="muted">
                        {loading && !items.length ? 'Loading…' : `${items.length}${more ? '+' : ''} ${items.length === 1 ? 'entry' : 'entries'}`}
                        {f.user && ` for ${meta.people.find((p) => p.id === f.user)?.name ?? f.user}`}
                        {f.type && ` · ${shownType(f.type)}`}
                    </span>
                    <span className="row" style={{ gap: 6 }}>
                        {active && (
                            <button
                                className="btn sm ghost"
                                onClick={() => {
                                    setF(NONE);
                                    setQ('');
                                }}
                            >
                                Clear filters
                            </button>
                        )}
                        <BusyButton className="btn sm" busy={busy} busyLabel="Preparing…" onClick={() => void exportCsv()}>
                            <Icon name="download" size={14} /> Export CSV
                        </BusyButton>
                    </span>
                </div>
                {note && (
                    <p className="accnote" role="status">
                        {note}
                    </p>
                )}
                {err && (
                    <Callout tone="bad" icon="flame">
                        {err}{' '}
                        <button className="btn sm ghost" onClick={() => void load(0)}>
                            Try again
                        </button>
                    </Callout>
                )}
                {!err && !loading && items.length === 0 && <p className="muted accempty">{active ? 'Nothing matches these filters.' : 'Nothing has been recorded yet.'}</p>}
                <ul className="allist">
                    {items.map((x) => (
                        <li key={x.id} className={open === x.id ? 'open' : ''}>
                            <div className="alrow">
                                <span className={`aldot ${x.tone ?? ''}`} aria-hidden />
                                <span className="altext">
                                    <b>{x.text}</b>
                                    <small>
                                        {x.label}
                                        {x.ip ? ` · ${x.ip}` : ''}
                                    </small>
                                </span>
                                <span className="alwhen">{when(x.at)}</span>
                                <button className="btn sm ghost" aria-expanded={open === x.id} onClick={() => setOpen(open === x.id ? null : x.id)}>
                                    {open === x.id ? 'Hide' : 'Details'}
                                </button>
                            </div>
                            {open === x.id && <pre className="alraw">{JSON.stringify({ id: x.id, at: x.at, event: x.action, person: x.user || x.who.name, details: x.detail }, null, 2)}</pre>}
                        </li>
                    ))}
                </ul>
                {more && (
                    <div className="row" style={{ justifyContent: 'center', marginTop: 10 }}>
                        <BusyButton className="btn ghost" busy={loading} busyLabel="Loading…" onClick={() => void load(next)}>
                            Load more
                        </BusyButton>
                    </div>
                )}
                <div ref={end} className="alsentinel" />
                <p className="muted accfine">The log keeps a year of entries. Times are India time.</p>
            </section>
        </div>
    );
};
