import { genderLabel } from '../fun/clientLook';
import { DemoBanner, takeOpenNewClient } from './StartFresh';
import { ScheduleSendModal } from './SendDoc';
import { useEffect, useState } from 'react';
import { invoiceMembers, relationLabel, type Client } from '../data';
import { daysAgo, nextSessionFor, rateTone, statsFor } from '../metrics';
import { useStore } from '../store';
import { Avatar, Badge, fmtDay, fmtTime, Icon, inr } from '../ui';
import { Approvals } from './Approvals';
import { ClientForm } from './ClientForm';
import { ClientProgram } from './ClientProgram';
import { ScheduleModal } from './ScheduleModal';
import { ProgressionSettings } from './ProgressionSettings';
import { ClientLoginModal } from './ClientLogin';
import { ClientLinkModal, linkedTo, unlinkClient } from './ClientLink';
import { StreakMini } from './Streak';
import { groupHouseholds } from '../geo';
import { ClientMap, householdCss } from './ClientMap';
import { clientDetailCss } from './ClientDetail';
import { ClientDrawer, drawerCss } from './ClientDrawer';
import { ClientList, clientListCss, SORTS, type SortKey } from './ClientList';

const NOOP = { edit: () => { }, login: () => { }, link: () => { }, program: () => { }, rules: () => { }, schedulePdf: () => { }, book: () => { }, analytics: () => { }, remove: () => { } };

const FLAG_LABEL: Record<string, string> = {
    overdue: 'Payment overdue',
    attendance: 'Low attendance',
    quiet: 'No logs in 10 days',
    nologin: 'No login',
};
const FILTERS: Array<[string, string]> = [
    ['all', 'All'],
    ['attention', 'Needs attention'],
    ['overdue', 'Payment overdue'],
    ['attendance', 'Low attendance'],
    ['quiet', 'No logs in 10 days'],
    ['nologin', 'No login'],
];

export const Clients = () => {
    const { state, update, notify, setView } = useStore();
    // The client window: a client id, 'new', or closed; showing details or the edit form
    const [dmode, setDmode] = useState<'view' | 'edit'>('view');
    const [sort, setSort] = useState<SortKey>('default');
    const [open, setOpen] = useState<string | null>(() => (takeOpenNewClient() ? 'new' : null));
    const [scheduleFor, setScheduleFor] = useState<string | null>(null);
    const [programFor, setProgramFor] = useState<Client | null>(null);
    const [rulesFor, setRulesFor] = useState<string | null>(null);
    const [loginFor, setLoginFor] = useState<Client | null>(null);
    // A client just added: offer their sign-in straight away
    const [loginNew, setLoginNew] = useState<string | null>(null);
    useEffect(() => {
        if (!loginNew) return;
        const c = state.clients.find((x) => x.id === loginNew);
        if (!c) return;
        setLoginNew(null);
        if (!c.login) setLoginFor(c);
    }, [loginNew, state.clients]);
    const [schedFor, setSchedFor] = useState<string | null>(null);
    const [linkFor, setLinkFor] = useState<Client | null>(null);
    const [q, setQ] = useState('');
    const [filter, setFilter] = useState('all');
    const [mode, setModeRaw] = useState<'list' | 'map'>(() => {
        try {
            return window.localStorage.getItem('vinner-clients-view') === 'map' ? 'map' : 'list';
        } catch {
            return 'list';
        }
    });
    const setMode = (m: 'list' | 'map') => {
        setModeRaw(m);
        try {
            window.localStorage.setItem('vinner-clients-view', m);
        } catch {
            // fine
        }
    };

    const remove = (c: Client) => {
        const snapshot = state;
        update((s) => { const u = unlinkClient(s, c.id); return { ...u, clients: u.clients.filter((x) => x.id !== c.id) }; });
        setOpen(null);
        notify(`${c.name} removed`, () => update(() => snapshot));
    };

    const needle = q.trim().toLowerCase();
    const nowMs = Date.now();
    const flagsOf = (c: Client): string[] => {
        const f: string[] = [];
        if (state.invoices.some((i) => invoiceMembers(i).includes(c.id) && i.status !== 'paid' && (i.status === 'overdue' || new Date(`${i.due}T23:59:59`).getTime() < nowMs)))
            f.push('overdue');
        const st30 = statsFor(state.sessions.filter((s) => s.clientId === c.id), daysAgo(30));
        if (st30.booked >= 3 && st30.rate < 70) f.push('attendance');
        if (!state.logs.some((l) => l.clientId === c.id && nowMs - new Date(l.date).getTime() <= 10 * 864e5)) f.push('quiet');
        if (!c.login) f.push('nologin');
        return f;
    };
    const flags = new Map(state.clients.map((c): [string, string[]] => [c.id, flagsOf(c)]));
    const flagsFor = (id: string) => flags.get(id) ?? [];
    const matches = (c: Client, k: string) => (k === 'all' ? true : k === 'attention' ? flagsFor(c.id).length > 0 : flagsFor(c.id).includes(k));
    const countOf = (k: string) => state.clients.filter((c) => matches(c, k)).length;
    const rates = state.clients.map((c) => statsFor(state.sessions.filter((s) => s.clientId === c.id), daysAgo(30))).filter((x) => x.booked > 0);
    const avgRate = rates.length ? Math.round(rates.reduce((a, x) => a + x.rate, 0) / rates.length) : 0;
    const fees = state.clients.reduce((a, c) => a + (c.monthlyFee || 0), 0);
    const attention = countOf('attention');
    const list = state.clients.filter(
        (c) => matches(c, filter) && (!needle || [c.name, c.phone, c.email, c.address].some((v) => v.toLowerCase().includes(needle))),
    );
    // Linked clients (couples, family, friends) sit together, under one heading
    const groups = groupHouseholds(list);
    const households = groups.filter((g) => g.length > 1);
    // The client window: steps through the list in the order shown (linked clients together)
    const order = (groups.flat().length ? groups.flat() : list).map((c) => c.id);
    const openClient = open && open !== 'new' ? state.clients.find((c) => c.id === open) ?? null : null;
    const openView = (id: string) => {
        setOpen(id);
        setDmode('view');
    };
    const openEdit = (id: string) => {
        setOpen(id);
        setDmode('edit');
    };
    const step = (d: number) => {
        if (!order.length) return;
        const i = Math.max(0, order.indexOf(open ?? ''));
        setOpen(order[(i + d + order.length) % order.length]);
    };

    return (
        <>
            <style>{householdCss}</style>
            <style>{clientDetailCss}</style>
            <style>{drawerCss}</style>
            <style>{clientListCss}</style>
            <DemoBanner />
            <Approvals />
            <div className="kpis clientkpis">
                <div className="kpi"><div className="l">Active clients</div><div className="v">{state.clients.length}</div></div>
                <div className="kpi"><div className="l">Monthly fees</div><div className="v">{inr(fees)}</div></div>
                <div className="kpi"><div className="l">Avg attendance, 30 days</div><div className="v">{rates.length ? `${avgRate}%` : '-'}</div></div>
                <div className="kpi">
                    <div className="l">Need attention</div>
                    <div className="v" style={{ color: attention ? 'var(--warn)' : 'var(--good)' }}>{attention}</div>
                </div>
            </div>
            <div className="cltool">
                <label className="clsearch">
                    <Icon name="search" size={15} />
                    <input className="input" type="search" value={q} placeholder="Search name, mobile, email or city" aria-label="Search clients" onChange={(e) => setQ(e.target.value)} />
                </label>
                <div className="cltoolend">
                    {mode === 'list' && (
                        <select className="input clsort" value={sort} aria-label="Sort clients" onChange={(e) => setSort(e.target.value as SortKey)}>
                            {SORTS.map(([k, l]) => <option key={k} value={k}>{l}</option>)}
                        </select>
                    )}
                    <div className="seg cviewseg" role="group" aria-label="Show clients as">
                        <button aria-pressed={mode === 'list'} onClick={() => setMode('list')}>
                            <Icon name="users" size={14} /> List
                        </button>
                        <button aria-pressed={mode === 'map'} onClick={() => setMode('map')}>
                            <Icon name="pin" size={14} /> Map
                        </button>
                    </div>
                    <button className="btn primary" onClick={() => openEdit('new')}>
                        <Icon name="plus" size={16} /> Add client
                    </button>
                </div>
            </div>
            <div className="chips" role="group" aria-label="Filter clients">
                {FILTERS.map(([k, lab]) => {
                    const n = countOf(k);
                    if (n === 0 && k !== 'all' && k !== 'attention') return null;
                    return (
                        <button key={k} className={`chip${k !== 'all' && n ? ' warn' : ''}`} aria-pressed={filter === k} onClick={() => setFilter(k)}>
                            {lab} <b>{n}</b>
                        </button>
                    );
                })}
            </div>
            <div className="clcount">
                {list.length === state.clients.length ? `${state.clients.length} clients` : `${list.length} of ${state.clients.length} clients`}
                {households.length ? ` · ${households.length} linked ${households.length === 1 ? 'pair' : 'pairs'} grouped` : ''}
                {mode === 'list' ? ' · attendance over the last 30 days' : ` · ${list.filter((c) => c.geo).length} on the map`}
            </div>
            {mode === 'map' ? (
                <ClientMap clients={list} flagsFor={flagsFor} flagLabel={FLAG_LABEL} onEdit={(c) => openEdit(c.id)} onShowInList={(id) => openView(id)} />
            ) : (
                <ClientList
                    groups={groups}
                    flagsFor={flagsFor}
                    flagLabel={FLAG_LABEL}
                    selected={open}
                    onOpen={openView}
                    sort={sort}
                    setSort={setSort}
                    emptyText={state.clients.length ? 'No clients match your search or filter.' : 'No clients yet. Add your first client to start booking sessions.'}
                />
            )}
            {(openClient || open === 'new') && (
                <ClientDrawer
                    c={openClient}
                    mode={open === 'new' ? 'edit' : dmode}
                    setMode={setDmode}
                    flags={openClient ? flagsFor(openClient.id) : []}
                    flagLabel={FLAG_LABEL}
                    index={openClient ? Math.max(0, order.indexOf(openClient.id)) : 0}
                    total={order.length}
                    onPrev={() => step(-1)}
                    onNext={() => step(1)}
                    onClose={() => setOpen(null)}
                    onCreated={(id) => {
                        openView(id);
                        setLoginNew(id);
                    }}
                    act={
                        openClient
                            ? {
                                edit: () => setDmode('edit'),
                                login: () => setLoginFor(openClient),
                                link: () => setLinkFor(openClient),
                                program: () => setProgramFor(openClient),
                                rules: () => setRulesFor(openClient.id),
                                schedulePdf: () => setSchedFor(openClient.id),
                                book: () => setScheduleFor(openClient.id),
                                analytics: () => (setOpen(null), setView('analytics')),
                                remove: () => remove(openClient),
                            }
                            : NOOP
                    }
                />
            )}
            {scheduleFor && <ScheduleModal presetClientId={scheduleFor} onClose={() => setScheduleFor(null)} />}
            {programFor && <ClientProgram client={programFor} onClose={() => setProgramFor(null)} />}
            {rulesFor && <ProgressionSettings clientId={rulesFor} onClose={() => setRulesFor(null)} />}
            {loginFor && <ClientLoginModal client={loginFor} onClose={() => setLoginFor(null)} />}
            {linkFor && <ClientLinkModal client={linkFor} onClose={() => setLinkFor(null)} />}
            {schedFor && <ScheduleSendModal clientId={schedFor} onClose={() => setSchedFor(null)} />}
        </>
    );
};
