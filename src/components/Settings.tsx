// Navin's Settings: how the portal looks and behaves for clients, plus his own portal colours and PDFs.
// Changes apply straight away for every client (with Undo).
import { AppBuilds } from './AppBuilds';
import { EmailSettingsCard } from './Emails';
import { useEffect, useState, type ReactNode } from 'react';
import { CLIENT_PAGES } from '../clientPages';
import { DEFAULT_CLIENT_LOOK, lookOf, type ClientLookSettings, type PageLayout } from '../data';
import { ACCENTS, DEFAULT_THEME, type AppTheme } from '../fun/appTheme';
import { defaultLookFor, paletteOrCoach, type Gender } from '../fun/clientLook';
import { useStore } from '../store';
import { Icon } from '../ui';
import { ReportSettingsCard } from './SendDoc';
import { checkIce, type IceCheck } from '../video/iceCheck';
import { SystemPage } from './SystemPage';
import { BusyButton } from './Busy';
import { SystemDesign } from './SystemDesign';
import { UsagePage } from './UsagePage';
import { MetricsPage } from './MetricsPage';
import { VideoQuality } from './VideoQuality';
import { DataPage } from './DataPage';
import { TeamRoles } from './TeamRoles';
import { EmailTab, GuestsTab, InvitesTab, PasswordsTab, SessionsTab, TabPermsTab, UsersTab } from './AccessTab';
import { ActivityLogTab } from './ActivityLogTab';
import { ReminderSettings } from './Reminders';
import { GoogleCalendarCard, googleCalendarCss } from './GoogleCalendar';
import { setCardCss } from './setCard';
import { PerformancePage } from './PerformancePage';
import { isTechAuth } from '../auth';
import { useMemo, useRef } from 'react';
import { SettingsResults, SettingsSearchBox, searchSettings, settingsSearchCss, tokensOf, useSettingFocus } from './SettingsSearch';

const PALETTES = [{ id: 'coach', name: 'Your colours' }, ...ACCENTS.map((a) => ({ id: a.name, name: a.name }))];
const BANNER_TIMES: Array<[number, string]> = [
    [10, '10 s'],
    [20, '20 s'],
    [60, '1 min'],
    [0, 'Keep open'],
];

const Toggle = ({ on, onChange, label, sub }: { on: boolean; onChange: (v: boolean) => void; label: string; sub?: string }) => (
    <label className="setrow">
        <span className="settext">
            <b>{label}</b>
            {sub && <small>{sub}</small>}
        </span>
        <span className={`setswitch${on ? ' on' : ''}`}>
            <input type="checkbox" role="switch" checked={on} onChange={(e) => onChange(e.target.checked)} />
            <i aria-hidden />
        </span>
    </label>
);

const secId = (t: string) => `set-${t.toLowerCase().replace(/[^a-z]+/g, '-')}`;
const Section = ({ title, sub, children }: { title: string; sub?: string; children: ReactNode }) => (
    <section className="section setsec" id={secId(title)}>
        <h2>{title}</h2>
        {sub && <p className="muted setsub">{sub}</p>}
        {children}
    </section>
);

/** A small phone showing the client's banner in these colours. */
const Mock = ({ theme, label, name }: { theme: AppTheme; label: string; name: string }) => (
    <figure className="setmock">
        <div className="setphone" style={{ background: '#F7F5F0' }}>
            <div className="setbar" style={{ background: theme.chrome }}>
                <b>Vinner</b>
                <i style={{ background: theme.accent }} />
            </div>
            <div className="sethero" style={{ background: theme.chrome }}>
                <small style={{ color: theme.energy }}>Today</small>
                <b>
                    Ready, <span style={{ color: theme.energy }}>{name}?</span>
                </b>
                <span className="setjoin" style={{ background: theme.accent }}>
                    Join session
                </span>
            </div>
            <div className="setcard">
                <span style={{ background: theme.accent }} />
                <span />
                <span />
            </div>
        </div>
        <figcaption>{label}</figcaption>
    </figure>
);

/** Checks from this device that the TURN server answers. */
const CallCheck = () => {
    const [busy, setBusy] = useState(false);
    const [r, setR] = useState<IceCheck | null>(null);
    const run = async () => {
        setBusy(true);
        setR(await checkIce());
        setBusy(false);
    };
    const row = (ok: boolean, label: string, sub: string) => (
        <li className={ok ? 'ok' : 'no'}>
            <Icon name={ok ? 'check' : 'x'} size={14} />
            <span>
                <b>{label}</b>
                <small>{sub}</small>
            </span>
        </li>
    );
    return (
        <div className="callcheck">
            <div className="row" style={{ justifyContent: 'space-between', gap: 10 }}>
                <span className="muted" style={{ fontSize: 13 }}>
                    {r ? `Checked in ${(r.ms / 1000).toFixed(1)} s from this device.` : 'Takes a few seconds. Try it once on Wi-Fi and once on mobile data.'}
                </span>
                <BusyButton className="btn sm" onClick={() => void run()} busy={busy} busyLabel="Checking…">
                    <Icon name="video" size={14} /> {r ? 'Check again' : 'Check call connection'}
                </BusyButton>
            </div>
            {r && (
                <ul className="cclist">
                    {row(r.stun, 'Direct connection', r.stun ? 'This device can reach the internet for calls.' : "Couldn't reach the public STUN server.")}
                    {!r.turnConfigured
                        ? row(false, 'TURN server', 'Not set up yet. Calls may fail on mobile data and office Wi-Fi. See deploy/coturn/SETUP.md.')
                        : row(r.turn, 'TURN server', r.turn ? `Answering${r.turnTcp ? ', including over TCP/TLS for strict networks' : ''}. Calls that can't connect directly will go through it.` : "Set up but not answering: check its address, ports and that VINNER_TURN_SECRET matches static-auth-secret.")}
                </ul>
            )}
            {r?.error && <p style={{ color: 'var(--bad)', fontSize: 13 }}>{r.error}</p>}
        </div>
    );
};

/** Order and visibility of the sections of one client page. */
const LayoutEditor = ({ layouts, onChange }: { layouts: Record<string, PageLayout>; onChange: (page: string, l: PageLayout | null, msg?: string) => void }) => {
    const [page, setPage] = useState(CLIENT_PAGES[0].key);
    const pg = CLIENT_PAGES.find((p) => p.key === page) ?? CLIENT_PAGES[0];
    const def = pg.blocks.map((b) => b.id);
    const cur = layouts[pg.key];
    const order = cur ? [...cur.order.filter((id) => def.includes(id)), ...def.filter((id) => !cur.order.includes(id))] : def;
    const hidden = cur?.hidden ?? [];
    const save = (o: string[], h: string[]) => onChange(pg.key, { order: o, hidden: h, at: Date.now() });
    const move = (i: number, d: number) => {
        const o = [...order];
        const [x] = o.splice(i, 1);
        o.splice(i + d, 0, x);
        save(o, hidden);
    };
    const toggle = (id: string) => save(order, hidden.includes(id) ? hidden.filter((x) => x !== id) : [...hidden, id]);
    const label = (id: string) => pg.blocks.find((b) => b.id === id)?.label ?? id;
    return (
        <div className="laybox">
            <div className="seg layseg" role="tablist" aria-label="Client page">
                {CLIENT_PAGES.map((p) => (
                    <button key={p.key} role="tab" aria-pressed={p.key === page} aria-selected={p.key === page} onClick={() => setPage(p.key)}>
                        {p.label}
                        {layouts[p.key] ? ' •' : ''}
                    </button>
                ))}
            </div>
            <ol className="laylist">
                {order.map((id, i) => {
                    const off = hidden.includes(id);
                    return (
                        <li key={id} className={off ? 'off' : ''}>
                            <span className="laynum">{i + 1}</span>
                            <b>{label(id)}</b>
                            {off && <span className="laytag">Hidden</span>}
                            <span className="layacts">
                                <button className="btn sm ghost" aria-label={`Move ${label(id)} up`} disabled={i === 0} onClick={() => move(i, -1)}>
                                    ↑
                                </button>
                                <button className="btn sm ghost" aria-label={`Move ${label(id)} down`} disabled={i === order.length - 1} onClick={() => move(i, 1)}>
                                    ↓
                                </button>
                                <button className="btn sm ghost" onClick={() => toggle(id)}>
                                    <Icon name={off ? 'eye' : 'eyeoff'} size={14} /> {off ? 'Show' : 'Hide'}
                                </button>
                            </span>
                        </li>
                    );
                })}
            </ol>
            <div className="row" style={{ justifyContent: 'space-between', gap: 8 }}>
                <span className="muted" style={{ fontSize: 12.5 }}>
                    {pg.key === 'mysessions' ? 'The welcome banner stays at the top. ' : ''}
                    {cur ? 'Your layout is in use for every client.' : 'Using the standard layout.'}
                </span>
                <button className="btn sm ghost" disabled={!cur} onClick={() => onChange(pg.key, null, `${pg.label} is back to the standard layout`)}>
                    <Icon name="repeat" size={14} /> Standard layout
                </button>
            </div>
        </div>
    );
};

type GeneralPart = 'clientapp' | 'sessions' | 'notify' | 'emails' | 'calendar';
const GeneralSettings = ({ part }: { part: GeneralPart }) => {
    const { state, update, notify, openThemeEditor, auth } = useStore();
    const look = lookOf(state);
    const coach = state.theme ?? DEFAULT_THEME;
    const set = (patch: Partial<ClientLookSettings>, msg?: string) => {
        const before = state.clientLook;
        update((s) => ({ ...s, clientLook: { ...lookOf(s), ...patch } }));
        if (msg) notify(msg, () => update((s) => ({ ...s, clientLook: before })));
    };
    const groups: Array<{ g: Gender; key: 'femaleLook' | 'maleLook' | 'otherLook'; label: string; name: string }> = [
        { g: 'female', key: 'femaleLook', label: 'Women', name: 'champ' },
        { g: 'male', key: 'maleLook', label: 'Men', name: 'champ' },
        { g: 'unspecified', key: 'otherLook', label: 'Gender not set', name: 'champ' },
    ];
    const changed = JSON.stringify(look) !== JSON.stringify(DEFAULT_CLIENT_LOOK);

    const show = (x: GeneralPart) => part === x;
    return (
        <div className="settings">
            {show('clientapp') && (
                <Section title="Client colours" sub="The colours each client sees by default. Set a client's gender on the Clients page.">
                    <div className="setlooks">
                        {groups.map(({ g, key, label, name }) => (
                            <div key={key} className="setlook">
                                <Mock theme={paletteOrCoach(defaultLookFor(g, look), coach)} label={label} name={name} />
                                <select
                                    className="input"
                                    aria-label={`Colours for ${label.toLowerCase()}`}
                                    value={look[key]}
                                    onChange={(e) => set({ [key]: e.target.value }, `${label}: ${PALETTES.find((p) => p.id === e.target.value)?.name}`)}
                                >
                                    {PALETTES.map((p) => (
                                        <option key={p.id} value={p.id}>
                                            {p.name}
                                        </option>
                                    ))}
                                </select>
                            </div>
                        ))}
                    </div>
                    <Toggle
                        on={look.allowOwnColours}
                        onChange={(v) => set({ allowOwnColours: v }, v ? 'Clients can pick their own colours' : 'Everyone sees the colours set here')}
                        label="Let clients pick their own colours"
                        sub="Shows the My colours picker in their profile. Off: everyone sees the colours above."
                    />
                    <div className="setrow">
                        <span className="settext">
                            <b>Your own portal colours</b>
                            <small>What you see, and what clients set to "Your colours" see.</small>
                        </span>
                        <button className="btn sm" onClick={() => openThemeEditor(true)}>
                            <Icon name="palette" size={14} /> Change
                        </button>
                    </div>
                </Section>
            )}

            {show('clientapp') && (
                <Section title="Home screen" sub="What clients see when they open Vinner.">
                    <Toggle on={look.showBanner} onChange={(v) => set({ showBanner: v })} label="Welcome banner" sub="Greeting, countdown to the next session and their stats." />
                    {look.showBanner && (
                        <>
                            <div className="setrow">
                                <span className="settext">
                                    <b>Fold the banner away after</b>
                                    <small>It stays a bit longer on a client's first visit.</small>
                                </span>
                                <span className="seg" role="group" aria-label="Fold the banner after">
                                    {BANNER_TIMES.map(([v, l]) => (
                                        <button key={v} aria-pressed={look.bannerSeconds === v} onClick={() => set({ bannerSeconds: v })}>
                                            {l}
                                        </button>
                                    ))}
                                </span>
                            </div>
                            <Toggle on={look.workoutCard} onChange={(v) => set({ workoutCard: v })} label="Workout card in the banner" sub="Shows the exercises of their next session one after another." />
                        </>
                    )}
                    <Toggle
                        on={look.funCopy}
                        onChange={(v) => set({ funCopy: v })}
                        label="Playful greetings and quotes"
                        sub="Fun lines written for women and men. Off: calm, neutral greetings for everyone."
                    />
                    <div className="setrow col">
                        <span className="settext">
                            <b>Note to all clients</b>
                            <small>A standing note at the top of every client's My sessions. For news and targeted messages, use Announcements.</small>
                        </span>
                        <textarea
                            className="input"
                            rows={2}
                            maxLength={240}
                            placeholder="For example: New Saturday class at 8 am from next week!"
                            value={look.welcomeNote}
                            onChange={(e) => set({ welcomeNote: e.target.value })}
                        />
                    </div>
                </Section>
            )}

            {show('sessions') && (
                <Section title="During sessions">
                    <Toggle on={look.exerciseIntro} onChange={(v) => set({ exerciseIntro: v })} label="Show each exercise's animation when it starts" sub="A pop-up for a few seconds. The thumbnail in the workout panel stays either way." />
                    <Toggle on={look.celebrations} onChange={(v) => set({ celebrations: v })} label="Celebrations" sub="Confetti when a session ends, and the personal best and streak screens." />
                    <Toggle
                        on={look.shareCards !== false}
                        onChange={(v) => set({ shareCards: v }, v ? 'Clients get achievement cards to share' : 'Achievement pop-ups are off (badges stay on My progress)')}
                        label="Achievement cards to share"
                        sub="When a client reaches a milestone (first workout, 4-week streak, 1,000 calories…), they get a story card with your name and link to post on Instagram or WhatsApp."
                    />
                </Section>
            )}

            {show('clientapp') && (
                <Section title="Motion" sub="For clients who find moving screens distracting, or have older phones.">
                    <Toggle
                        on={look.animations}
                        onChange={(v) => set({ animations: v }, v ? 'Animations are on for clients' : 'Animations are off for all clients')}
                        label="Animations"
                        sub="Off: nothing moves on clients' screens. No sliding pages or moving banners, exercise animations show as still pictures, no pop-ups or confetti."
                    />
                </Section>
            )}

            {show('clientapp') && (
                <Section title="Page layout for clients" sub="Choose the order of the sections on each client page, and hide the ones you don't want them to see.">
                    <Toggle
                        on={look.clientsArrange}
                        onChange={(v) => set({ clientsArrange: v }, v ? 'Clients can rearrange their pages' : 'Clients see your layout and cannot change it')}
                        label="Let clients rearrange their own pages"
                        sub="Shows the Arrange page button to clients. When you change a layout here, it replaces what they arranged."
                    />
                    <LayoutEditor layouts={look.layouts} onChange={(page, l, msg) => set({ layouts: { ...look.layouts, ...(l ? { [page]: l } : {}) }, ...(l ? {} : { layouts: Object.fromEntries(Object.entries(look.layouts).filter(([k]) => k !== page)) }) }, msg)} />
                </Section>
            )}

            {show('notify') && (auth?.kind === 'admin' ? <ReminderSettings /> : <p className="muted">Session reminders are set by the coach.</p>)}
            {show('emails') && auth?.kind === 'admin' && (
                <Section title="Emails" sub="Automatic emails from your Gmail to clients.">
                    <style>{setCardCss}</style>
                    <EmailSettingsCard />
                </Section>
            )}
            {show('calendar') && auth?.kind === 'admin' && (
                <Section title="Calendar" sub="Booked sessions in Google Calendar.">
                    <style>{googleCalendarCss + setCardCss}</style>
                    <GoogleCalendarCard />
                </Section>
            )}

            {show('sessions') && (
                <Section title="Video calls" sub="Calls connect directly when they can. On mobile data and office Wi-Fi they often can't, and go through your TURN server instead.">
                    <CallCheck />
                </Section>
            )}

            {show('sessions') && <ReportSettingsCard />}

            {show('clientapp') && <div className="row" style={{ justifyContent: 'flex-end', marginTop: 4 }}>
                <button className="btn ghost sm" disabled={!changed} onClick={() => set({ ...DEFAULT_CLIENT_LOOK }, 'Client settings reset to the defaults')}>
                    <Icon name="repeat" size={14} /> Reset client settings
                </button>
            </div>}
        </div>
    );
};

// ---- Tabs, in two groups: coaching (Navin) and technical (Amit; Navin can open them too). ----
export type SettingsTab = 'clientapp' | 'sessions' | 'notify' | 'emails' | 'calendar' | 'team' | 'users' | 'activity' | 'guests' | 'logins' | 'tabperms' | 'passwords' | 'invites' | 'mail' | 'performance' | 'usage' | 'video' | 'system' | 'data' | 'apps' | 'metrics' | 'design';
const TAB_KEY = 'vinner-settings-tab';
interface TabDef {
    id: SettingsTab;
    label: string;
    icon: string;
    sub: string;
    group: 'coach' | 'tech';
    section?: TechSection;
    techOnly?: boolean;
    coachOnly?: boolean;
}
// Tech-admin (Amit) sections, in the order they are shown. Navin sees Coaching, then the same Technical tabs minus the tech-only ones.
type TechSection = 'monitor' | 'people' | 'security' | 'build';
const TECH_SECTIONS: Array<[TechSection, string]> = [
    ['monitor', 'Monitor'],
    ['people', 'People'],
    ['security', 'Login and security'],
    ['build', 'Infrastructure'],
];
// Order matters: most used first inside each group.
const TABS: TabDef[] = [
    { id: 'clientapp', label: 'Client app', icon: 'palette', group: 'coach', coachOnly: true, sub: 'Colours, home screen, page layout and motion: how Vinner looks for your clients.' },
    { id: 'sessions', label: 'Sessions and calls', icon: 'video', group: 'coach', coachOnly: true, sub: 'What clients see during live sessions, call connection, and the report after each session.' },
    { id: 'notify', label: 'Reminders and alerts', icon: 'bell', group: 'coach', coachOnly: true, sub: 'Session reminders, client requests and payment alerts on your phone and laptop.' },
    { id: 'emails', label: 'Emails', icon: 'mail', group: 'coach', coachOnly: true, sub: 'Automatic emails from your Gmail to clients.' },
    { id: 'calendar', label: 'Calendar', icon: 'calendar', group: 'coach', coachOnly: true, sub: 'Booked sessions in Google Calendar, with clients invited.' },
    { id: 'team', label: 'Team', icon: 'users', group: 'coach', section: 'people', sub: 'Who runs Vinner and their titles.' },
    { id: 'users', label: 'Users', icon: 'user', group: 'coach', section: 'people', techOnly: true, sub: 'Who can sign in, their role and status, when they were last active, on which device, and sign out everywhere.' },
    { id: 'guests', label: 'Guest visits', icon: 'eye', group: 'coach', section: 'people', techOnly: true, sub: 'People who opened Vinner without signing in.' },
    { id: 'invites', label: 'Invites', icon: 'send', group: 'coach', section: 'people', techOnly: true, sub: 'Client sign-in invites that are waiting, opened or expired.' },
    { id: 'logins', label: 'Login and sessions', icon: 'repeat', group: 'coach', section: 'security', techOnly: true, sub: 'How long each role stays signed in, and how your own sign-in works.' },
    { id: 'tabperms', label: 'Tab permissions', icon: 'eyeoff', group: 'coach', section: 'security', techOnly: true, sub: 'Choose which tabs Navin can open.' },
    { id: 'passwords', label: 'Passwords', icon: 'lock', group: 'coach', section: 'security', techOnly: true, sub: 'Your own password and the first password for Navin.' },
    { id: 'system', label: 'System health', icon: 'grid', group: 'tech', section: 'monitor', sub: 'Server, database, maintenance mode, activity log and security.' },
    { id: 'activity', label: 'Activity log', icon: 'clock', group: 'coach', section: 'monitor', techOnly: true, sub: 'Everything that was recorded: sign-ins, invites, password and permission changes, emails and data edits.' },
    { id: 'metrics', label: 'Metrics', icon: 'chart', group: 'tech', section: 'monitor', techOnly: true, sub: 'Usage across logins, clients, calls, emails and errors.' },
    { id: 'performance', label: 'Performance', icon: 'trendup', group: 'tech', section: 'monitor', sub: 'How fast Vinner loads for people.' },
    { id: 'usage', label: 'Data usage', icon: 'download', group: 'tech', section: 'monitor', sub: 'Data used by calls and the app this month.' },
    { id: 'design', label: 'System design', icon: 'share', group: 'tech', section: 'build', techOnly: true, sub: 'How Vinner is built: Vercel, Neon, GitHub, email and calls, with live status.' },
    { id: 'mail', label: 'Email', icon: 'mail', group: 'coach', section: 'build', techOnly: true, sub: 'Whether Vinner can send email, and the latest emails sent or failed.' },
    { id: 'video', label: 'Video quality', icon: 'video', group: 'tech', section: 'build', sub: 'Call quality rules and the relay budget.' },
    { id: 'data', label: 'Data and backups', icon: 'clipboard', group: 'tech', section: 'build', sub: 'Backups, restore, and starting fresh.' },
    { id: 'apps', label: 'Phone apps', icon: 'phone', group: 'tech', section: 'build', techOnly: true, sub: 'Build and publish the Android and iPhone apps.' },
]; const OLD: Record<string, SettingsTab> = { general: 'clientapp', connect: 'emails', access: 'users' };
/** Open Settings on a tab (used by the maintenance bar and the reminders link). */
export const openSettingsTab = (t: SettingsTab | 'general') => {
    const v = OLD[t] ?? (t as SettingsTab);
    try {
        window.localStorage.setItem(TAB_KEY, v);
    } catch {
        // fine
    }
    window.dispatchEvent(new CustomEvent('vinner-settings-tab', { detail: v }));
};
const readTab = (): SettingsTab | null => {
    try {
        const raw = window.localStorage.getItem(TAB_KEY) ?? '';
        const t = (OLD[raw] ?? raw) as SettingsTab;
        return TABS.some((x) => x.id === t) ? t : null;
    } catch {
        return null;
    }
};

export const Settings = () => {
    const { auth, tabsOff } = useStore();
    const tech = isTechAuth(auth);
    // Navin: coaching tabs first, then the technical ones, minus the ones Amit switched off (never Team). Amit: Team and the technical tabs (and Phone apps).
    const tabs = TABS.filter((t) => (tech ? !t.coachOnly : !t.techOnly && (t.id === 'team' || !tabsOff.includes(`settings.${t.id}`))));
    const [want, setWant] = useState<SettingsTab>(() => readTab() ?? (tech ? 'system' : 'clientapp'));
    const tab = tabs.some((x) => x.id === want) ? want : tabs[0].id;
    const cur = tabs.find((t) => t.id === tab)!;
    useEffect(() => {
        const f = (e: Event) => {
            const d = (e as CustomEvent<string>).detail;
            setWant(OLD[d] ?? (d as SettingsTab));
        };
        window.addEventListener('vinner-settings-tab', f);
        return () => window.removeEventListener('vinner-settings-tab', f);
    }, []);
    const pick = (t: SettingsTab) => {
        setWant(t);
        try {
            window.localStorage.setItem(TAB_KEY, t);
        } catch {
            // fine
        }
        window.scrollTo({ top: 0, behavior: 'smooth' });
    };
    // Amit: Monitor, Infrastructure, People. Navin: Coaching, then Technical.
    const groups: Array<[string, string, TabDef[]]> = tech
        ? TECH_SECTIONS.map(([id, label]) => [id, label, tabs.filter((t) => t.section === id)] as [string, string, TabDef[]])
        : [
            ['coach', 'Coaching', tabs.filter((t) => t.group === 'coach')],
            ['tech', 'Technical', tabs.filter((t) => t.group === 'tech')],
        ];
    // Search across all tabs: results while typing; opening one shows its tab with the words marked
    const [q, setQRaw] = useState('');
    const [opened, setOpened] = useState(false);
    const [target, setTarget] = useState<string | null>(null);
    const setQ = (v: string) => {
        setQRaw(v);
        setOpened(false);
        setTarget(null);
    };
    const hits = useMemo(() => searchSettings(q, tabs), [q, tabs.map((t) => t.id).join()]);
    const perTab = useMemo(() => {
        const m = new Map<SettingsTab, number>();
        hits.forEach((h) => m.set(h.e.tab, (m.get(h.e.tab) ?? 0) + 1));
        return m;
    }, [hits]);
    const searching = tokensOf(q).length > 0;
    const showResults = searching && !opened;
    const openHit = (t: SettingsTab, title?: string) => {
        pick(t);
        setOpened(true);
        setTarget(title ?? null);
    };
    const mainRef = useRef<HTMLDivElement>(null);
    // On phones the tab bar scrolls sideways: keep the open tab in view
    useEffect(() => {
        document.querySelector<HTMLElement>('.setnav button.on')?.scrollIntoView({ block: 'nearest', inline: 'center' });
    }, [tab, showResults]);
    const here = useSettingFocus(mainRef, searching && opened ? q : '', target, `${tab}|${opened}`);
    return (
        <>
            <style>{settingsSearchCss}</style>
            <SettingsSearchBox q={q} setQ={setQ} count={hits.length} onEnter={() => hits[0] && openHit(hits[0].e.tab, hits[0].e.title)} />
            <div className="setshell">
                <nav className={`setnav${searching ? ' searching' : ''}`} aria-label="Settings">
                    {groups.map(([g, label, list]) => {
                        if (!list.length) return null;
                        return (
                            <div key={g} className="setnavg">
                                <small>{label}</small>
                                {list.map((t) => (
                                    <button
                                        key={t.id}
                                        role="tab"
                                        aria-selected={!showResults && tab === t.id}
                                        className={`${!showResults && tab === t.id ? 'on' : ''}${searching && !perTab.get(t.id) ? ' none' : ''}`}
                                        onClick={() => (searching ? openHit(t.id) : pick(t.id))}
                                    >
                                        <Icon name={t.icon} size={16} />
                                        <span>{t.label}</span>
                                        {searching && !!perTab.get(t.id) && <i className="setnavn num">{perTab.get(t.id)}</i>}
                                    </button>
                                ))}
                            </div>
                        );
                    })}
                </nav>
                <div className="setmain" role="tabpanel" ref={mainRef}>
                    {showResults ? (
                        <SettingsResults q={q} hits={hits} tabs={tabs} onOpen={openHit} />
                    ) : (
                        <>
                            {searching && (
                                <div className="setfocusbar">
                                    <Icon name="search" size={15} />
                                    <span>
                                        “{q.trim()}” in <b>{cur.label}</b>
                                        {here ? ` · ${here} ${here === 1 ? 'match' : 'matches'} marked on this tab` : ' · not on this tab'}
                                    </span>
                                    <button className="btn sm" onClick={() => setOpened(false)}>
                                        <Icon name="left" size={13} /> All results
                                    </button>
                                    <button className="btn sm ghost" onClick={() => setQ('')}>
                                        Clear
                                    </button>
                                </div>
                            )}
                            <header className="sethead">
                                <span className="setheadic">
                                    <Icon name={cur.icon} size={18} />
                                </span>
                                <div>
                                    <h2>{cur.label}</h2>
                                    <p>{cur.sub}</p>
                                </div>
                            </header>
                            {(tab === 'clientapp' || tab === 'sessions' || tab === 'notify' || tab === 'emails' || tab === 'calendar') && <GeneralSettings part={tab} />}
                            {tab === 'team' && <TeamRoles />}
                            {tab === 'users' && <UsersTab />}
                            {tab === 'activity' && <ActivityLogTab />}
                            {tab === 'guests' && <GuestsTab />}
                            {tab === 'invites' && <InvitesTab />}
                            {tab === 'logins' && <SessionsTab />}
                            {tab === 'tabperms' && <TabPermsTab />}
                            {tab === 'passwords' && <PasswordsTab />}
                            {tab === 'mail' && <EmailTab />}
                            {tab === 'performance' && <PerformancePage />}
                            {tab === 'usage' && <UsagePage />}
                            {tab === 'metrics' && <MetricsPage />}
                            {tab === 'video' && <VideoQuality />}
                            {tab === 'system' && <SystemPage />}
                            {tab === 'design' && <SystemDesign />}
                            {tab === 'data' && <DataPage />}
                            {tab === 'apps' && <AppBuilds />}
                        </>
                    )}
                </div>
            </div>
        </>
    );
};
