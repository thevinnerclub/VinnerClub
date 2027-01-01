// Technical admin tabs (Users, Guest visits, Login and sessions, Tab permissions, Passwords, Invites, Email):
// who can sign in, last active, last device, guest visits, session length, which tabs Navin sees, initial passwords,
// client invites and email status. Each is its own tab in Settings.
import { useCallback, useEffect, useState, type ReactNode } from 'react';
import { ApiError, request, saveToken, type CloudSession } from '../cloud/api';
import { Avatar, fmtDate, Icon } from '../ui';
import { BusyButton } from './Busy';
import { Callout, Code, Switch } from './setCard';
import { openActivityFor } from './ActivityLogTab';

interface Device {
    at: number;
    browser?: string;
    os?: string;
    kind?: string;
}
interface AccUser {
    identity: string;
    role: 'tech' | 'admin' | 'client';
    name: string;
    username?: string;
    status: string;
    passwordSource?: string;
    force?: boolean;
    lastActive?: number | null;
    lastLogin?: Device | null;
    recent?: Device[];
    revokedAt?: number | null;
}
interface TabDefX {
    id: string;
    label: string;
    group: string;
    locked?: boolean;
    off: boolean;
}
interface Overview {
    users: AccUser[];
    policy: { trainerHours: number; clientHours: number; techHours: number; minHours: number; maxHours: number };
    tabs: { defs: TabDefX[]; off: string[]; updatedAt?: string; by?: string };
    retentionDays: number;
}
interface Entry {
    at: number | string;
    action: string;
    text?: string;
    tone?: string;
}
interface Detail extends AccUser {
    logins: Entry[];
    logouts: Entry[];
    failed: Array<{ at: number | string }>;
    actions: Entry[];
}
interface Count {
    k: string;
    n: number;
}
interface Guests {
    days: number;
    retentionDays: number;
    total: number;
    uniques: number;
    perDay: Array<{ day: string; visits: number; uniques: number }>;
    pages: Count[];
    browsers: Count[];
    systems: Count[];
    kinds: Count[];
    recent: Array<{ at: number | string; page: string; browser?: string; os?: string; kind?: string }>;
}

const msg = (e: unknown) => (e instanceof ApiError ? e.message : 'Something went wrong. Please try again.');
const ROLE: Record<AccUser['role'], string> = { tech: 'Technical admin', admin: 'Trainer', client: 'Client' };
const PAGE_LABEL: Record<string, string> = { about: 'About', plans: 'Plans', login: 'Sign-in', join: 'Guest join', other: 'Other' };

/** "5 min ago", "yesterday", or a date. */
const ago = (t?: number | string | null) => {
    if (!t) return 'Never';
    const ms = typeof t === 'number' ? t : Date.parse(t);
    if (!Number.isFinite(ms)) return 'Never';
    const s = Math.max(0, (Date.now() - ms) / 1000);
    if (s < 60) return 'Just now';
    if (s < 3600) return `${Math.floor(s / 60)} min ago`;
    if (s < 86400) return `${Math.floor(s / 3600)} h ago`;
    if (s < 172800) return 'Yesterday';
    if (s < 86400 * 30) return `${Math.floor(s / 86400)} days ago`;
    return fmtDate(new Date(ms).toISOString());
};
const when = (t: number | string) => new Date(t).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });
const deviceText = (d?: Device | null) => (d ? [d.browser, d.os, d.kind].filter((x) => x && x !== 'other').join(' · ') || 'Unknown device' : 'No sign-in seen yet');

/** Hours to the largest whole unit that divides them. */
const toUnit = (h: number): { n: number; unit: 'hours' | 'days' } => (h % 24 === 0 ? { n: h / 24, unit: 'days' } : { n: h, unit: 'hours' });
const hoursOf = (n: number, unit: 'hours' | 'days') => Math.round(n * (unit === 'days' ? 24 : 1));

const Card = ({ icon, title, sub, children }: { icon: string; title: string; sub?: string; children: ReactNode }) => (
    <section className="section setsec accard" id={`set-${title.toLowerCase().replace(/[^a-z]+/g, '-')}`}>
        <h2>
            <Icon name={icon} size={17} /> {title}
        </h2>
        {sub && <p className="muted setsub">{sub}</p>}
        {children}
    </section>
);

const Loading = () => <p className="muted accempty">Loading…</p>;
const Failed = ({ text, retry }: { text: string; retry: () => void }) => (
    <Callout tone="bad" icon="flame">
        {text}{' '}
        <button className="btn sm ghost" onClick={retry}>
            Try again
        </button>
    </Callout>
);

// ---- People ----
const PeopleCard = ({ data, reload }: { data: Overview; reload: () => void }) => {
    const [open, setOpen] = useState<string | null>(null);
    const [busy, setBusy] = useState('');
    const [note, setNote] = useState('');
    const signOut = async (u: AccUser) => {
        if (!window.confirm(`Sign ${u.name} out of every device? They will need to sign in again.`)) return;
        setBusy(u.identity);
        setNote('');
        try {
            await request('/api/access/signout', { method: 'POST', body: { identity: u.identity } });
            setNote(`${u.name} is signed out everywhere.`);
            reload();
        } catch (e) {
            setNote(msg(e));
        } finally {
            setBusy('');
        }
    };
    return (
        <Card icon="users" title="People" sub="Everyone who can sign in, when they were last active, and the device of their latest sign-in.">
            {note && <p className="accnote" role="status">{note}</p>}
            <ul className="acclist">
                {data.users.map((u) => (
                    <li key={u.identity} className={open === u.identity ? 'open' : ''}>
                        <div className="accrow">
                            <Avatar name={u.name} size={36} />
                            <div className="accwho">
                                <b>{u.name}</b>
                                <small>
                                    {ROLE[u.role]}
                                    {u.username ? ` · ${u.username}` : ''}
                                </small>
                            </div>
                            <span className={`accpill ${u.status === 'active' ? 'good' : 'muted'}`}>{u.status}</span>
                            <div className="accmeta">
                                <span>
                                    <small>Last active</small>
                                    {ago(u.lastActive)}
                                </span>
                                <span>
                                    <small>Last sign-in</small>
                                    {u.lastLogin ? ago(u.lastLogin.at) : 'Never'}
                                </span>
                                <span>
                                    <small>Device</small>
                                    {deviceText(u.lastLogin)}
                                </span>
                            </div>
                            <div className="accacts">
                                <button className="btn sm ghost" aria-expanded={open === u.identity} onClick={() => setOpen(open === u.identity ? null : u.identity)}>
                                    {open === u.identity ? 'Hide' : 'Activity'}
                                </button>
                                <button className="btn sm ghost" onClick={() => openActivityFor(u.identity)}>
                                    Full log
                                </button>
                                {u.role !== 'tech' && (
                                    <BusyButton className="btn sm ghost" busy={busy === u.identity} busyLabel="Signing out…" onClick={() => void signOut(u)}>
                                        Sign out everywhere
                                    </BusyButton>
                                )}
                            </div>
                        </div>
                        {open === u.identity && <UserDetail id={u.identity} />}
                    </li>
                ))}
            </ul>
            {data.users.length === 1 && <p className="muted accempty">No client has a login yet.</p>}
        </Card>
    );
};

const EntryList = ({ title, items, empty }: { title: string; items: Array<{ at: number | string; text?: string }>; empty: string }) => (
    <div className="accbox">
        <h4>{title}</h4>
        {items.length === 0 ? (
            <p className="muted">{empty}</p>
        ) : (
            <ul>
                {items.map((x, i) => (
                    <li key={i}>
                        <span>{x.text ?? 'Event'}</span>
                        <small>{when(x.at)}</small>
                    </li>
                ))}
            </ul>
        )}
    </div>
);

const UserDetail = ({ id }: { id: string }) => {
    const [d, setD] = useState<Detail | null>(null);
    const [err, setErr] = useState('');
    const load = useCallback(() => {
        setErr('');
        request<Detail>(`/api/access/user?id=${encodeURIComponent(id)}`)
            .then(setD)
            .catch((e: unknown) => setErr(msg(e)));
    }, [id]);
    useEffect(load, [load]);
    if (err) return <Failed text={err} retry={load} />;
    if (!d) return <Loading />;
    return (
        <div className="accdetail">
            <EntryList title="Recent sign-ins" items={d.logins} empty="No sign-ins recorded." />
            <EntryList title="Sign-outs" items={d.logouts} empty="No sign-outs recorded." />
            <EntryList title="Failed sign-ins" items={d.failed.map((f) => ({ at: f.at, text: 'Wrong password or code' }))} empty="None." />
            <EntryList title="Key actions" items={d.actions} empty="Nothing recorded." />
        </div>
    );
};

// ---- Guest visits ----
const GuestsCard = ({ retention }: { retention: number }) => {
    const [days, setDays] = useState(30);
    const [g, setG] = useState<Guests | null>(null);
    const [err, setErr] = useState('');
    const load = useCallback(() => {
        setErr('');
        setG(null);
        request<Guests>(`/api/access/guests?days=${days}`)
            .then(setG)
            .catch((e: unknown) => setErr(msg(e)));
    }, [days]);
    useEffect(load, [load]);
    const max = Math.max(1, ...(g?.perDay.map((d) => d.visits) ?? [1]));
    const list = (title: string, items: Count[]) => (
        <div className="accbox">
            <h4>{title}</h4>
            {items.length ? (
                <ul>
                    {items.slice(0, 6).map((x) => (
                        <li key={x.k}>
                            <span>{PAGE_LABEL[x.k] ?? x.k}</span>
                            <small>{x.n}</small>
                        </li>
                    ))}
                </ul>
            ) : (
                <p className="muted">No data.</p>
            )}
        </div>
    );
    return (
        <Card icon="eye" title="Guest visits" sub="People who opened Vinner without signing in.">
            <div className="seg" role="group" aria-label="Period">
                {[7, 30, 90].map((n) => (
                    <button key={n} aria-pressed={days === n} onClick={() => setDays(n)}>
                        {n} days
                    </button>
                ))}
            </div>
            {err ? (
                <Failed text={err} retry={load} />
            ) : !g ? (
                <Loading />
            ) : g.total === 0 ? (
                <p className="muted accempty">No guest visits in the last {days} days.</p>
            ) : (
                <>
                    <div className="accstats">
                        <span>
                            <b>{g.total}</b>
                            <small>Visits</small>
                        </span>
                        <span>
                            <b>{g.uniques}</b>
                            <small>Visitors</small>
                        </span>
                    </div>
                    <div className="accbars" role="img" aria-label={`Visits per day, last ${g.days} days`}>
                        {g.perDay.map((d) => (
                            <i key={d.day} title={`${d.day}: ${d.visits} visits`} style={{ height: `${Math.max(4, (d.visits / max) * 100)}%` }} />
                        ))}
                    </div>
                    <div className="accgrid">
                        {list('Pages', g.pages)}
                        {list('Browsers', g.browsers)}
                        {list('Systems', g.systems)}
                        {list('Devices', g.kinds)}
                    </div>
                </>
            )}
            <p className="muted accfine">Kept for {g?.retentionDays ?? retention} days. Only page, time, browser and OS, and a scrambled form of the IP address are stored, never the address.</p>
        </Card>
    );
};

// ---- Session length ----
const Length = ({ label, hours, min, max, onChange }: { label: string; hours: number; min: number; max: number; onChange: (h: number) => void }) => {
    const [n, setN] = useState(() => toUnit(hours).n);
    const [unit, setUnit] = useState<'hours' | 'days'>(() => toUnit(hours).unit);
    useEffect(() => {
        const u = toUnit(hours);
        setN(u.n);
        setUnit(u.unit);
    }, [hours]);
    const push = (nn: number, uu: 'hours' | 'days') => {
        setN(nn);
        setUnit(uu);
        onChange(hoursOf(nn, uu));
    };
    const h = hoursOf(n, unit);
    const bad = !Number.isFinite(n) || h < min || h > max;
    return (
        <div className="accfield">
            <label>
                <b>{label}</b>
                <span className="accinline">
                    <input className="input" type="number" min={1} step={1} value={Number.isFinite(n) ? n : ''} aria-invalid={bad} onChange={(e) => push(Number(e.target.value), unit)} />
                    <select className="input" value={unit} aria-label={`${label} unit`} onChange={(e) => push(n, e.target.value as 'hours' | 'days')}>
                        <option value="hours">hours</option>
                        <option value="days">days</option>
                    </select>
                </span>
            </label>
            {bad && <small className="accbad">From 1 hour to 90 days.</small>}
        </div>
    );
};

const SessionCard = ({ policy, reload }: { policy: Overview['policy']; reload: () => void }) => {
    const [tr, setTr] = useState(policy.trainerHours);
    const [cl, setCl] = useState(policy.clientHours);
    const [busy, setBusy] = useState(false);
    const [note, setNote] = useState('');
    useEffect(() => {
        setTr(policy.trainerHours);
        setCl(policy.clientHours);
    }, [policy.trainerHours, policy.clientHours]);
    const ok = (h: number) => Number.isInteger(h) && h >= policy.minHours && h <= policy.maxHours;
    const same = tr === policy.trainerHours && cl === policy.clientHours;
    const save = async () => {
        setBusy(true);
        setNote('');
        try {
            await request('/api/access/policy', { method: 'POST', body: { trainerHours: tr, clientHours: cl } });
            setNote('Saved. It applies to sign-ins and renewals from now on.');
            reload();
        } catch (e) {
            setNote(msg(e));
        } finally {
            setBusy(false);
        }
    };
    return (
        <Card icon="clock" title="Session length" sub="How long someone stays signed in on a device. Default is 30 days.">
            <div className="accforms">
                <Length label="Trainer (Navin)" hours={policy.trainerHours} min={policy.minHours} max={policy.maxHours} onChange={setTr} />
                <Length label="Clients" hours={policy.clientHours} min={policy.minHours} max={policy.maxHours} onChange={setCl} />
                <div className="accfield">
                    <b>Technical admin (you)</b>
                    <span className="accfixed">1 day, fixed</span>
                    <small className="muted">Every sign-in needs a code emailed to you.</small>
                </div>
            </div>
            <div className="row accsave">
                <BusyButton className="btn" busy={busy} busyLabel="Saving…" disabled={same || !ok(tr) || !ok(cl)} onClick={() => void save()}>
                    Save session length
                </BusyButton>
                {note && <span className="muted" role="status">{note}</span>}
            </div>
        </Card>
    );
};

// ---- Navin's tabs ----
const TabsCard = ({ tabs, reload }: { tabs: Overview['tabs']; reload: () => void }) => {
    const [off, setOff] = useState<string[]>(tabs.off);
    const [busy, setBusy] = useState(false);
    const [note, setNote] = useState('');
    useEffect(() => setOff(tabs.off), [tabs.off.join()]);
    const dirty = off.slice().sort().join() !== tabs.off.slice().sort().join();
    const flip = (id: string, on: boolean) => setOff((o) => (on ? o.filter((x) => x !== id) : o.includes(id) ? o : [...o, id]));
    const save = async () => {
        setBusy(true);
        setNote('');
        try {
            await request('/api/access/tabs', { method: 'POST', body: { off } });
            setNote('Saved.');
            reload();
        } catch (e) {
            setNote(msg(e));
        } finally {
            setBusy(false);
        }
    };
    const groups: Array<[string, string]> = [
        ['coach', 'Coaching'],
        ['tech', 'Technical'],
    ];
    return (
        <Card icon="lock" title="Navin's tabs" sub="Choose which tabs Navin can open. A switched-off tab is hidden for him and its data actions are refused.">
            <p className="muted accfine">Changes apply at his next page load.</p>
            {groups.map(([g, label]) => {
                const defs = tabs.defs.filter((d) => d.group === g);
                if (!defs.length) return null;
                return (
                    <div key={g} className="accsw">
                        <small>{label}</small>
                        {defs.map((d) => (
                            <div key={d.id} className={`accswrow${d.locked ? ' locked' : ''}`}>
                                <span className="accswname">
                                    {d.locked && <Icon name="lock" size={13} />}
                                    <b>{d.label}</b>
                                    {d.locked && <small>Always on</small>}
                                </span>
                                <Switch on={!off.includes(d.id)} disabled={d.locked} onChange={(v) => flip(d.id, v)} label={`${d.label} for Navin`} />
                            </div>
                        ))}
                    </div>
                );
            })}
            <div className="row accsave">
                <BusyButton className="btn" busy={busy} busyLabel="Saving…" disabled={!dirty} onClick={() => void save()}>
                    Save tabs
                </BusyButton>
                {note && <span className="muted" role="status">{note}</span>}
                {tabs.updatedAt && !note && (
                    <span className="muted">
                        Last changed {ago(tabs.updatedAt)}
                    </span>
                )}
            </div>
        </Card>
    );
};

// ---- Initial passwords ----
/** A quick hint only; the server decides. */
const strength = (pw: string) => {
    if (!pw) return '';
    const classes = [/[a-z]/, /[A-Z]/, /\d/, /[^A-Za-z0-9]/].filter((r) => r.test(pw)).length;
    if (pw.length < 10) return 'Use at least 10 characters.';
    if (classes < 3) return 'Mix at least three of: lower case, upper case, digits, symbols.';
    return 'Looks good.';
};

const PasswordsCard = () => {
    const [cur, setCur] = useState('');
    const [next, setNext] = useState('');
    const [busyA, setBusyA] = useState(false);
    const [noteA, setNoteA] = useState('');
    const [nav, setNav] = useState('');
    const [busyN, setBusyN] = useState(false);
    const [noteN, setNoteN] = useState('');
    const [made, setMade] = useState('');
    const [copied, setCopied] = useState(false);
    const [seeA, setSeeA] = useState(false);

    const saveOwn = async () => {
        setBusyA(true);
        setNoteA('');
        try {
            const r = await request<{ token?: string; session?: CloudSession }>('/api/access/password', { method: 'POST', body: { target: 'tech', currentPassword: cur, newPassword: next } });
            if (r.token && r.session) saveToken(r.token, r.session);
            setCur('');
            setNext('');
            setNoteA('Your password is changed.');
        } catch (e) {
            setNoteA(msg(e));
        } finally {
            setBusyA(false);
        }
    };
    const setNavin = async (generate: boolean) => {
        setBusyN(true);
        setNoteN('');
        setMade('');
        setCopied(false);
        try {
            const r = await request<{ password?: string }>('/api/access/password', { method: 'POST', body: generate ? { target: 'admin' } : { target: 'admin', newPassword: nav } });
            setNav('');
            if (r.password) setMade(r.password);
            setNoteN(r.password ? 'Password created. It is shown only now.' : "Navin's password is set.");
        } catch (e) {
            setNoteN(msg(e));
        } finally {
            setBusyN(false);
        }
    };
    return (
        <Card icon="lock" title="Initial passwords" sub="Set your own password, and the first password for Navin.">
            <div className="accforms">
                <div className="accpw">
                    <h3>Your password</h3>
                    <input className="input" type={seeA ? 'text' : 'password'} autoComplete="current-password" placeholder="Current password" value={cur} onChange={(e) => setCur(e.target.value)} />
                    <input className="input" type={seeA ? 'text' : 'password'} autoComplete="new-password" placeholder="New password" value={next} onChange={(e) => setNext(e.target.value)} />
                    <small className={strength(next) === 'Looks good.' ? 'accgood' : 'muted'}>{strength(next) || '10 or more characters, with a mix of letters, digits and symbols.'}</small>
                    <label className="accshow">
                        <input type="checkbox" checked={seeA} onChange={(e) => setSeeA(e.target.checked)} /> Show passwords
                    </label>
                    <div className="row accsave">
                        <BusyButton className="btn" busy={busyA} busyLabel="Saving…" disabled={!cur || !next} onClick={() => void saveOwn()}>
                            Change my password
                        </BusyButton>
                    </div>
                    {noteA && <span className="muted" role="status">{noteA}</span>}
                </div>
                <div className="accpw">
                    <h3>Navin's password</h3>
                    <input className="input" type="text" autoComplete="off" placeholder="Type a password, or generate one" value={nav} onChange={(e) => setNav(e.target.value)} />
                    <small className={strength(nav) === 'Looks good.' ? 'accgood' : 'muted'}>{strength(nav)}</small>
                    <div className="row accsave">
                        <BusyButton className="btn" busy={busyN} busyLabel="Saving…" disabled={!nav} onClick={() => void setNavin(false)}>
                            Set this password
                        </BusyButton>
                        <BusyButton className="btn ghost" busy={busyN} busyLabel="Creating…" onClick={() => void setNavin(true)}>
                            Generate one
                        </BusyButton>
                    </div>
                    {made && (
                        <div className="accmade">
                            <Code text={made} onCopied={() => setCopied(true)} />
                            {copied && <small className="accgood">Copied</small>}

                            <small className="muted">Shown once. Share it with Navin privately.</small>
                        </div>
                    )}
                    {noteN && <span className="muted" role="status">{noteN}</span>}
                    <small className="muted">Navin must choose his own password at his first sign-in.</small>
                </div>
            </div>
        </Card>
    );
};


// ---- Client invites ----
interface InviteRow {
    id: string;
    name: string;
    createdAt: string;
    emailedAt: string | null;
    usedAt: string | null;
    expiresAt: string;
    status: 'pending' | 'used' | 'expired';
}
const InvitesCard = () => {
    const [d, setD] = useState<{ invites: InviteRow[]; hours: number; canEmail: boolean } | null>(null);
    const [err, setErr] = useState('');
    const load = useCallback(() => {
        setErr('');
        request<{ invites: InviteRow[]; hours: number; canEmail: boolean }>('/api/access/invites')
            .then(setD)
            .catch((e: unknown) => setErr(msg(e)));
    }, []);
    useEffect(load, [load]);
    return (
        <Card icon="mail" title="Client invites" sub="Sign-in invites Navin made for clients: waiting, opened, or run out. Links and temporary passwords are never stored, so they cannot be shown here.">
            {err ? (
                <Failed text={err} retry={load} />
            ) : !d ? (
                <Loading />
            ) : d.invites.length === 0 ? (
                <p className="muted accempty">No invites have been made yet.</p>
            ) : (
                <ul className="acclist">
                    {d.invites.map((i) => (
                        <li key={i.id}>
                            <div className="accrow">
                                <Avatar name={i.name} size={36} />
                                <div className="accwho">
                                    <b>{i.name}</b>
                                    <small>Made {ago(i.createdAt)}{i.emailedAt ? ` � emailed ${ago(i.emailedAt)}` : ''}</small>
                                </div>
                                <span className={`accpill ${i.status === 'used' ? 'good' : 'muted'}`}>{i.status === 'pending' ? 'Waiting' : i.status === 'used' ? 'Opened' : 'Expired'}</span>
                                <div className="accmeta">
                                    <span>
                                        <small>{i.status === 'used' ? 'Opened' : i.status === 'pending' ? 'Runs out' : 'Ran out'}</small>
                                        {i.status === 'used' && i.usedAt ? when(i.usedAt) : when(i.expiresAt)}
                                    </span>
                                </div>
                                <div className="accacts" />
                            </div>
                        </li>
                    ))}
                </ul>
            )}
            <p className="muted accfine">An invite is valid for {d?.hours ?? 72} hours and works once. A newer invite replaces the older one.</p>
        </Card>
    );
};

// ---- Email status ----
interface EmailInfo {
    canSend: boolean;
    google: boolean;
    smtp: boolean;
    smtpFrom: string;
    serverless: boolean;
}
interface MailEvent {
    id: number;
    at: string;
    text: string;
}
const EmailCard = () => {
    const [d, setD] = useState<EmailInfo | null>(null);
    const [sent, setSent] = useState<MailEvent[]>([]);
    const [failed, setFailed] = useState<MailEvent[]>([]);
    const [err, setErr] = useState('');
    const load = useCallback(() => {
        setErr('');
        request<EmailInfo>('/api/emails', { timeout: 10000 })
            .then(setD)
            .catch((e: unknown) => setErr(msg(e)));
        request<{ items: MailEvent[] }>('/api/access/activity?type=email_sent&limit=5').then((r) => setSent(r.items)).catch(() => undefined);
        request<{ items: MailEvent[] }>('/api/access/activity?type=email_failed&limit=5').then((r) => setFailed(r.items)).catch(() => undefined);
    }, []);
    useEffect(load, [load]);
    const list = (title: string, items: MailEvent[], empty: string) => (
        <div className="accbox">
            <h4>{title}</h4>
            {items.length === 0 ? (
                <p className="muted">{empty}</p>
            ) : (
                <ul>
                    {items.map((x) => (
                        <li key={x.id}>
                            <span>{x.text}</span>
                            <small>{when(x.at)}</small>
                        </li>
                    ))}
                </ul>
            )}
        </div>
    );
    return (
        <Card icon="mail" title="Email" sub="Whether Vinner can send email, and the latest emails it sent or failed to send.">
            {err ? (
                <Failed text={err} retry={load} />
            ) : !d ? (
                <Loading />
            ) : (
                <>
                    <div className="accstats">
                        <span>
                            <b>{d.smtp ? 'On' : 'Off'}</b>
                            <small>Official mail (SMTP)</small>
                        </span>
                        <span>
                            <b>{d.canSend ? 'Ready' : 'Not ready'}</b>
                            <small>Sending to clients</small>
                        </span>
                    </div>
                    <p className="muted accfine">{d.smtp ? `Sent from ${d.smtpFrom || 'the official address'}.` : 'No official mail address is set up, so mail goes out from Navin\'s Gmail when it is connected.'} Sign-in codes for you always use the official mail.</p>
                </>
            )}
            <div className="accgrid">
                {list('Recently sent', sent, 'None recorded.')}
                {list('Recently failed', failed, 'None recorded.')}
            </div>
            <p className="muted accfine">Sample emails to clients are sent by Navin from his Emails tab. Nothing is sent from here.</p>
        </Card>
    );
};

// ---- The tabs ----
/** The shared overview (people, session length, tab permissions), loaded when a tab opens. */
const useOverview = () => {
    const [data, setData] = useState<Overview | null>(null);
    const [err, setErr] = useState('');
    const load = useCallback(() => {
        request<Overview>('/api/access/overview')
            .then((d) => {
                setErr('');
                setData(d);
            })
            .catch((e: unknown) => setErr(msg(e)));
    }, []);
    useEffect(load, [load]);
    return { data, err, load };
};
const Shell = ({ data, err, load, children }: { data: Overview | null; err: string; load: () => void; children: (d: Overview) => ReactNode }) => (
    <div className="settings acc">
        {err && <Failed text={err} retry={load} />}
        {!data && !err && <Loading />}
        {data && children(data)}
    </div>
);
export const UsersTab = () => {
    const o = useOverview();
    return <Shell {...o}>{(d) => <PeopleCard data={d} reload={o.load} />}</Shell>;
};
export const GuestsTab = () => (
    <div className="settings acc">
        <GuestsCard retention={90} />
    </div>
);
export const SessionsTab = () => {
    const o = useOverview();
    return <Shell {...o}>{(d) => <SessionCard policy={d.policy} reload={o.load} />}</Shell>;
};
export const TabPermsTab = () => {
    const o = useOverview();
    return <Shell {...o}>{(d) => <TabsCard tabs={d.tabs} reload={o.load} />}</Shell>;
};
export const PasswordsTab = () => (
    <div className="settings acc">
        <PasswordsCard />
    </div>
);
export const InvitesTab = () => (
    <div className="settings acc">
        <InvitesCard />
    </div>
);
export const EmailTab = () => (
    <div className="settings acc">
        <EmailCard />
    </div>
);