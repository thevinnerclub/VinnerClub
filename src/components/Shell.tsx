import { lazy, Suspense, useCallback, useEffect, useRef, useState, type CSSProperties } from 'react';
import { MyColoursHost, openMyColours, useCanPickColours } from './MyColours';
import { AchievementGate } from './AchievementShare';
import { ProfileSetupGate } from './ProfileSetup';
import { ClientBell, ClientEvents } from './ClientBell';
import { useGoogleReturn } from './GoogleCalendar';
import { flushSync } from 'react-dom';
import { plusCss } from '../fun/plusCss';
import { themeVarsCss } from '../fun/appTheme';
import { heroCss } from '../fun/Hero';
import { Celebrate } from '../fun/Celebrate';
import { greeting } from '../fun/quotes';
import { Splash } from '../fun/Splash';
import { themeCss } from '../fun/theme';
import { useStore, type View } from '../store';
import { useVisitBeacon } from '../visits';
import { Avatar, css, fmtDay, fmtTime, Icon, Logo } from '../ui';
import { FullLoader, VLoader } from './Busy';
import { mobileCss } from '../fun/mobileCss';
import { reelCss } from '../fun/WorkoutReel';
import { reelCardCss } from '../fun/ReelCard';
import { phoneCss } from '../fun/phoneCss';
import { buzz, InstallPrompt, useTableLabels } from '../mobile';
import { useCalls } from '../video/CallProvider';
import { CallRoom } from '../video/CallRoom';
import { IncomingCall, incomingCss } from '../video/IncomingCall';
import { Sessions } from './Sessions';
import { dbSetupCss } from './dbSetupCss';
import { settingsCss } from './settingsCss';
import { clientLinkCss } from './ClientLink';
import { annCss, Announcements } from './Announcements';
import { photoCss } from './PhotoPicker';
import { MaintenanceGate, systemCss } from './maintenance';
import { usageCss } from './UsagePage';
import { teamCss } from './TeamRoles';
import { perfCss } from './PerformancePage';
import { markReady, setPerfPage } from '../perf';
import { CoachEvents, NotifBell, reminderCss, SessionReminders } from './Reminders';
import { useMe } from '../roles';
import { workoutPickCss } from './workoutPick';
import { landingCss } from '../landing/landingCss';
import { SideNav, sideNavCss, useNavMini, useNavStatus } from './SideNav';
import { ForcePassword } from './ForcePassword';
import { VerifyGate } from './VerifyGate';
import { chatCss } from '../video/ChatPanel';
import { docCss, ReportPrompt } from './SendDoc';
import { wflowCss } from '../video/WorkoutFlow';
import { adminAnalyticsCss } from './adminAnalyticsCss';
import { arrangeCss } from './Arrange';


// Pages load the first time they're opened (and quietly in the background once the app is up),
// so the first screen downloads only what it needs.
const named = <K extends string>(load: () => Promise<Record<K, React.ComponentType<any>>>, k: K) => () => load().then((m) => ({ default: m[k] }));
const LOADERS = {
    analytics: () => import('./Analytics'),
    calendar: () => import('./CalendarPage'),
    clients: () => import('./Clients'),
    exercises: () => import('./ExerciseLibrary'),
    finance: () => import('./Finance'),
    profile: () => import('./Profile'),
    clientProfile: () => import('./ClientProfile'),
    templates: () => import('./Templates'),
    theme: () => import('./ThemeSettings'),
    login: () => import('./LoginScreen'),
    dbSetup: () => import('./DbSetup'),
    settings: () => import('./Settings'),
    landing: () => import('../landing/Landing'),
    logger: () => import('./WorkoutLogger'),
    plans: () => import('./Plans'),
    promote: () => import('./Promote'),
};
const Promote = lazy(named(LOADERS.promote, 'Promote'));
// Navin's Activity tab (not preloaded: clients never open it)
const TrainerActivity = lazy(() => import('./ActivityLogTab').then((m) => ({ default: () => <m.ActivityLogTab mine /> })));
const Plans = lazy(named(LOADERS.plans, 'Plans'));
const Analytics = lazy(named(LOADERS.analytics, 'Analytics'));
const CalendarPage = lazy(named(LOADERS.calendar, 'CalendarPage'));
const Clients = lazy(named(LOADERS.clients, 'Clients'));
const ExerciseLibrary = lazy(named(LOADERS.exercises, 'ExerciseLibrary'));
const Finance = lazy(named(LOADERS.finance, 'Finance'));
const Profile = lazy(named(LOADERS.profile, 'Profile'));
const ClientProfile = lazy(named(LOADERS.clientProfile, 'ClientProfile'));
const Templates = lazy(named(LOADERS.templates, 'Templates'));
const ThemeSettings = lazy(named(LOADERS.theme, 'ThemeSettings'));
const LoginScreen = lazy(named(LOADERS.login, 'LoginScreen'));
const DbSetup = lazy(named(LOADERS.dbSetup, 'DbSetup'));
const Settings = lazy(named(LOADERS.settings, 'Settings'));
const Landing = lazy(named(LOADERS.landing, 'Landing'));
const WorkoutLogger = lazy(named(LOADERS.logger, 'WorkoutLogger'));

/** After the first screen is up, fetch the other pages while the phone is idle (skipped on data saver). */
const usePrefetchPages = (on: boolean) => {
    useEffect(() => {
        if (!on) return;
        const conn = (navigator as unknown as { connection?: { saveData?: boolean; effectiveType?: string } }).connection;
        if (conn?.saveData || /2g/.test(conn?.effectiveType ?? '')) return;
        const idle = (window as unknown as { requestIdleCallback?: (f: () => void, o?: { timeout: number }) => number }).requestIdleCallback ?? ((f: () => void) => window.setTimeout(f, 1500));
        let stop = false;
        const queue = Object.values(LOADERS);
        const next = () => {
            if (stop || !queue.length) return;
            const load = queue.shift()!;
            load()
                .catch(() => undefined)
                .finally(() => idle(next, { timeout: 4000 }));
        };
        const t = window.setTimeout(() => idle(next, { timeout: 4000 }), 2500);
        return () => {
            stop = true;
            window.clearTimeout(t);
        };
    }, [on]);
};

/** Shown for the moment a page is loading. */
const PageLoading = () => (
    <div className="pageload" role="status" aria-label="Loading" aria-busy="true">
        <span style={{ display: 'flex', justifyContent: 'center', padding: '6px 0' }}>
            <VLoader size={28} />
        </span>
        <i />
        <i />
        <i />
    </div>
);

interface NavItem {
    id: View;
    label: string;
    clientLabel: string;
    short: string;
    clientShort: string;
    icon: string;
    trainerOnly?: boolean;
}

const NAV: NavItem[] = [
    { id: 'sessions', label: 'Live sessions', clientLabel: 'My sessions', short: 'Live', clientShort: 'Sessions', icon: 'video' },
    { id: 'calendar', label: 'Calendar', clientLabel: 'Calendar', short: 'Calendar', clientShort: 'Calendar', icon: 'calendar', trainerOnly: true },
    { id: 'clients', label: 'Clients', clientLabel: 'Clients', short: 'Clients', clientShort: 'Clients', icon: 'users', trainerOnly: true },
    { id: 'templates', label: 'Templates', clientLabel: 'My program', short: 'Templates', clientShort: 'Program', icon: 'clipboard' },
    { id: 'exercises', label: 'Exercises', clientLabel: 'Exercises', short: 'Exercises', clientShort: 'Exercises', icon: 'dumbbell', trainerOnly: true },
    { id: 'news', label: 'Announcements', clientLabel: 'Announcements', short: 'News', clientShort: 'News', icon: 'broadcast', trainerOnly: true },
    { id: 'analytics', label: 'Analytics', clientLabel: 'My progress', short: 'Stats', clientShort: 'Progress', icon: 'chart' },
    { id: 'finance', label: 'Finance', clientLabel: 'Payments', short: 'Finance', clientShort: 'Payments', icon: 'wallet' },
    { id: 'plans', label: 'Plans', clientLabel: 'Plans', short: 'Plans', clientShort: 'Plans', icon: 'award', trainerOnly: true },
    { id: 'promote', label: 'Promote', clientLabel: 'Promote', short: 'Promote', clientShort: 'Promote', icon: 'megaphone', trainerOnly: true },
    { id: 'activity', label: 'Activity', clientLabel: 'Activity', short: 'Activity', clientShort: 'Activity', icon: 'clock', trainerOnly: true },
    { id: 'profile', label: 'My profile', clientLabel: 'My profile', short: 'Profile', clientShort: 'Profile', icon: 'user' },
    { id: 'settings', label: 'Settings', clientLabel: 'Settings', short: 'Settings', clientShort: 'Settings', icon: 'palette', trainerOnly: true },
];

// Simple hash routes: '' = portal (or the About page for guests), #about = About page, #login = sign in
const readHash = () => window.location.hash.toLowerCase();
const useHashRoute = () => {
    const [hash, setHashState] = useState(readHash);
    useEffect(() => {
        const f = () => setHashState(readHash());
        window.addEventListener('hashchange', f);
        window.addEventListener('popstate', f);
        return () => {
            window.removeEventListener('hashchange', f);
            window.removeEventListener('popstate', f);
        };
    }, []);
    const go = useCallback((h: string) => {
        if (h) {
            if (window.location.hash !== `#${h}`) window.location.hash = h;
        } else if (window.location.hash) window.history.pushState(null, '', window.location.pathname + window.location.search);
        setHashState(h ? `#${h}` : '');
        window.scrollTo({ top: 0 });
    }, []);
    return [hash, go] as const;
};

// Phone tab bar for the admin: the four most used pages, the rest under More
const TRAINER_TABS: View[] = ['sessions', 'calendar', 'clients', 'finance'];
// Amit's phone tab bar (no live sessions)
const OWNER_TABS: View[] = ['analytics', 'clients', 'settings'];
// Coaching pages Amit doesn't see (Navin keeps them all)
const OWNER_HIDDEN: View[] = ['sessions', 'calendar', 'templates', 'exercises', 'news', 'profile', 'finance', 'plans', 'promote', 'activity'];

export const Shell = () => {
    const { state, role, view, setView, toast, dismissToast, saveLabel, setupNeeded, verifyGate, celebration, celebrate, logger, closeLogger, colors, themeEditorOpen, openThemeEditor, auth, signOut, tabsOff, dataMode, forcePassword } = useStore();
    const canColours = useCanPickColours();
    const calls = useCalls();
    useTableLabels();
    const [hash, setHash] = useHashRoute();
    useGoogleReturn();
    useVisitBeacon(!auth && dataMode === 'cloud');
    // Once signed in, leave the login address. A session link from a calendar invite (#session/<id>) opens the sessions page.
    useEffect(() => {
        if (auth && hash === '#login') setHash('');
        if (auth && hash.startsWith('#session/')) {
            setView('sessions');
            setHash('');
        }
    }, [auth, hash, setHash, setView]);
    const [booted, setBooted] = useState(() => {
        try {
            return window.sessionStorage.getItem('vinner-booted') === '1';
        } catch {
            return false;
        }
    });
    const [more, setMore] = useState(false);
    const [navMini, setNavMini] = useNavMini();
    const nav2 = useNavStatus();
    const scrollMem = useRef<Record<string, number>>({});
    const vt = useRef<{ skipTransition?: () => void } | null>(null);
    const [scrolled, setScrolled] = useState(0);
    useEffect(() => {
        const f = () => setScrolled(window.scrollY > 56 ? 2 : window.scrollY > 4 ? 1 : 0);
        f();
        window.addEventListener('scroll', f, { passive: true });
        return () => window.removeEventListener('scroll', f);
    }, []);
    const finishBoot = useCallback(() => {
        setBooted(true);
        try {
            window.sessionStorage.setItem('vinner-booted', '1');
        } catch {
            // private mode: show the splash next time too
        }
    }, []);

    const isTrainer = role.kind === 'trainer';
    const isAdmin = auth?.kind === 'admin' || auth?.kind === 'tech';
    const isOwner = auth?.kind === 'tech';
    const meInfo = useMe();
    // Navin's own screens (not Amit): session reminders and the bell
    const coachHere = auth?.kind === 'admin' && isTrainer;
    useEffect(() => setPerfPage(auth ? String(view) : hash === '#login' ? 'login' : 'about'), [auth, view, hash]);
    useEffect(() => markReady(), []);
    usePrefetchPages(!!auth);
    const doSignOut = () => {
        calls.closeClientCall();
        calls.stop();
        setMore(false);
        signOut();
    };
    const me = role.kind === 'client' ? state.clients.find((c) => c.id === role.clientId) : undefined;
    const first = me?.name.split(' ')[0] ?? '';
    // Amit doesn't coach: no live sessions, exercises, templates, announcements, coach profile or finance.
    // He starts on Analytics.
    const ownerView = isOwner && isTrainer;
    // Navin only: the tabs Amit switched off are hidden (Settings is never hidden)
    const hidden = (id: View) => auth?.kind === 'admin' && id !== 'settings' && tabsOff.includes(id);
    const nav = NAV.filter((n) => (isTrainer || !n.trainerOnly) && !(ownerView && OWNER_HIDDEN.includes(n.id)) && !hidden(n.id));
    const current = nav.find((n) => n.id === view) ?? (ownerView ? nav.find((n) => n.id === 'analytics') : undefined) ?? nav[0];
    const liveCount = state.sessions.filter((s) => s.status === 'live').length;
    // Amit's "profile" page is Navin's coach profile, so it gets that name
    const label = (n: NavItem) => (isOwner && isTrainer && n.id === 'profile' ? 'Coach profile' : isTrainer ? n.label : n.clientLabel);
    const short = (n: NavItem) => (isOwner && isTrainer && n.id === 'profile' ? 'Coach' : isTrainer ? n.short : n.clientShort);
    const tabIds = ownerView ? OWNER_TABS : TRAINER_TABS;
    const tabs = isTrainer ? tabIds.map((id) => nav.find((n) => n.id === id)).filter((n): n is NavItem => !!n) : nav;
    const overflow = isTrainer ? nav.filter((n) => !tabIds.includes(n.id)) : [];
    const tabCount = tabs.length + (overflow.length ? 1 : 0);
    const tabAt = tabs.findIndex((n) => n.id === current.id);
    const tabIndex = tabAt >= 0 ? tabAt : tabs.length;

    // Phone browser bar matches the chrome colour
    useEffect(() => {
        let m = document.querySelector('meta[name="theme-color"]');
        if (!m) {
            m = document.createElement('meta');
            m.setAttribute('name', 'theme-color');
            document.head.appendChild(m);
        }
        m.setAttribute('content', colors.night);
    }, [colors.night]);

    // Slide between pages (left or right by tab order), keep each page's scroll position,
    // and tapping the page you are on scrolls it back to the top
    const go = (v: View) => {
        setMore(false);
        if (v === current.id) {
            window.scrollTo({ top: 0, behavior: 'smooth' });
            return;
        }
        scrollMem.current[current.id] = window.scrollY;
        const from = nav.findIndex((n) => n.id === current.id);
        const to = nav.findIndex((n) => n.id === v);
        document.documentElement.dataset.navdir = to >= from ? 'fwd' : 'back';
        const apply = () => {
            flushSync(() => setView(v));
            window.scrollTo({ top: scrollMem.current[v] ?? 0 });
        };
        let reduce = false;
        try {
            reduce = (document.documentElement.classList.contains('vinner-nomotion') || window.matchMedia('(prefers-reduced-motion: reduce)').matches);
        } catch {
            // ignore
        }
        // A quick second tap finishes the running slide at once instead of queueing behind it
        vt.current?.skipTransition?.();
        const d = document as Document & { startViewTransition?: (cb: () => void) => { skipTransition?: () => void; finished?: Promise<unknown> } };
        if (d.startViewTransition && !reduce) {
            const tr = d.startViewTransition(apply);
            vt.current = tr;
            tr.finished?.finally(() => {
                if (vt.current === tr) vt.current = null;
            });
        } else apply();
    };

    const tabBadge = (id: View) => {
        const t = nav2.top(id);
        if (t) {
            const total = nav2.counts(id).reduce((x, c) => x + c.n, 0);
            return (
                <span className={`tabdot t-${t.tone}`} aria-hidden>
                    {total > 9 ? '9+' : total}
                </span>
            );
        }
        return nav2.liveDot(id) ? <i className="tablive" aria-hidden /> : null;
    };

    if (!auth)
        return (
            <>
                <style>{css}</style>
                <style>{themeCss}</style>
                <style>{reelCss}</style>
                <style>{reelCardCss}</style>
                <style>{themeVarsCss(colors)}</style>
                <style>{mobileCss}</style>
                <style>{plusCss}</style>
                <style>{landingCss}</style>
                <Suspense fallback={<FullLoader />}>
                    {hash === '#login' || hash.startsWith('#session/') || hash.startsWith('#reset=') || hash.startsWith('#invite=') ? (
                        <LoginScreen onBack={() => setHash('')} />
                    ) : (
                        <Landing signedIn={false} onSignIn={() => setHash('login')} onOpenPortal={() => setHash('login')} />
                    )}
                </Suspense>
                {!booted && <Splash onDone={finishBoot} />}
            </>
        );

    if (forcePassword)
        return (
            <>
                <style>{css}</style>
                <style>{themeCss}</style>
                <style>{themeVarsCss(colors)}</style>
                <style>{mobileCss}</style>
                <ForcePassword />
            </>
        );

    if (verifyGate && auth.kind === 'client')
        return (
            <>
                <style>{css}</style>
                <style>{themeCss}</style>
                <style>{themeVarsCss(colors)}</style>
                <style>{mobileCss}</style>
                <VerifyGate />
            </>
        );

    if (hash === '#about' || hash === '#plans')
        return (
            <>
                <style>{css}</style>
                <style>{themeCss}</style>
                <style>{reelCss}</style>
                <style>{reelCardCss}</style>
                <style>{themeVarsCss(colors)}</style>
                <style>{mobileCss}</style>
                <style>{plusCss}</style>
                <style>{landingCss}</style>
                <Suspense fallback={<FullLoader />}>
                    <Landing signedIn onSignIn={() => setHash('')} onOpenPortal={() => setHash('')} />
                </Suspense>
            </>
        );

    return (
        <>
            <style>{css}</style>
            <style>{themeCss}</style>
            <style>{reelCss}</style>
            <style>{reelCardCss}</style>
            <style>{themeVarsCss(colors)}</style>
            <style>{mobileCss}</style>
            <style>{plusCss}</style>
            <style>{sideNavCss}</style>
            <style>{chatCss}</style>
            <style>{dbSetupCss}</style>
            <style>{docCss}</style>
            <style>{wflowCss}</style>
            <style>{adminAnalyticsCss}</style>
            <style>{arrangeCss}</style>
            <style>{heroCss}</style>
            <style>{phoneCss}</style>
            <style>{incomingCss}</style>
            <style>{workoutPickCss}</style>
            <style>{settingsCss}</style>
            <style>{clientLinkCss}</style>
            <style>{annCss}</style>
            <style>{photoCss}</style>
            <style>{systemCss}</style>
            <style>{usageCss}</style>
            <style>{reminderCss}</style>
            <style>{teamCss}</style>
            <style>{perfCss}</style>
            <div className={`layout${navMini ? ' navmini' : ''}`}>
                <header className={`mhead${scrolled ? ' scrolled' : ''}${scrolled > 1 ? ' titled' : ''}`}>
                    <button className="mbrand" onClick={() => setHash('about')} aria-label="About Vinner">
                        <Logo />
                        <b>Vinner</b>
                    </button>
                    <span className="mtitle" aria-hidden={scrolled < 2}>
                        {label(current)}
                    </span>
                    <div className="mright">
                        {coachHere && <NotifBell compact />}
                        {role.kind === 'client' && <ClientBell clientId={role.clientId} compact />}
                        {isTrainer && !isOwner && liveCount > 0 && (
                            <button className="mlive" onClick={() => go('sessions')}>
                                <span className="livedot" /> {liveCount} live
                            </button>
                        )}
                        <button className="maccount" onClick={() => setMore(true)} aria-label="Account and more">
                            <Avatar name={isAdmin ? meInfo.name : me?.name ?? 'You'} size={32} tone="var(--accent)" />
                        </button>
                    </div>
                </header>
                <SideNav
                    items={nav.map((n) => ({ id: n.id, label: label(n), icon: n.icon }))}
                    current={current.id}
                    onGo={go}
                    mini={navMini}
                    setMini={setNavMini}
                    onAbout={() => setHash('about')}
                    onSignOut={doSignOut}
                />
                <main className="main">
                    <div className="topbar">
                        <div>
                            <div className="muted greet" style={{ fontSize: 13 }}>
                                {isTrainer ? `${greeting()}, ${meInfo.first} · ${meInfo.title}` : `${greeting()}, ${first} · coached by ${state.trainer.name}`}
                            </div>
                            <h1 style={{ marginTop: 2 }}>{label(current)}</h1>
                        </div>
                        <div className="row topright">
                            {coachHere && <NotifBell />}
                            {role.kind === 'client' && <ClientBell clientId={role.clientId} />}
                            <button className="btn ghost sm" onClick={doSignOut}>
                                <Icon name="logout" size={15} /> Sign out
                            </button>
                        </div>
                    </div>
                    <InstallPrompt />
                    <div className="page" key={`${current.id}-${role.kind === 'client' ? role.clientId : 'admin'}`}>
                        <Suspense fallback={<PageLoading />}>
                            {current.id === 'sessions' && <Sessions />}
                            {current.id === 'calendar' && isTrainer && <CalendarPage />}
                            {current.id === 'clients' && isTrainer && <Clients />}
                            {current.id === 'templates' && <Templates />}
                            {current.id === 'exercises' && isTrainer && <ExerciseLibrary />}
                            {current.id === 'analytics' && <Analytics />}
                            {current.id === 'finance' && <Finance />}
                            {current.id === 'profile' && (role.kind === 'client' ? <ClientProfile clientId={role.clientId} /> : <Profile />)}
                            {current.id === 'settings' && isTrainer && <Settings />}
                            {current.id === 'news' && isTrainer && <Announcements />}
                            {current.id === 'plans' && isTrainer && <Plans />}
                            {current.id === 'promote' && isTrainer && <Promote />}
                            {current.id === 'activity' && isTrainer && <TrainerActivity />}
                        </Suspense>
                    </div>
                </main>
            </div>

            <nav className="tabbar dock" aria-label="Main">
                <span className="tabpill" aria-hidden style={{ '--i': tabIndex, '--n': tabCount } as CSSProperties} />
                {tabs.map((n) => {
                    const desc = nav2.describe(n.id);
                    return (
                        <button
                            key={n.id}
                            className="tab"
                            aria-current={current.id === n.id ? 'page' : undefined}
                            aria-label={desc ? `${short(n)}, ${desc}` : undefined}
                            onClick={() => {
                                if (current.id !== n.id) buzz(8);
                                go(n.id);
                            }}
                        >
                            <span className="tabicon">
                                <Icon name={n.icon} size={21} />
                                {tabBadge(n.id)}
                            </span>
                            <span className="tablabel">{short(n)}</span>
                        </button>
                    );
                })}
                {overflow.length > 0 && (
                    <button
                        className="tab"
                        aria-current={overflow.some((n) => n.id === current.id) ? 'page' : undefined}
                        aria-expanded={more}
                        aria-haspopup="dialog"
                        onClick={() => {
                            buzz(8);
                            setMore((m) => !m);
                        }}
                    >
                        <span className="tabicon">
                            <Icon name={more ? 'x' : 'more'} size={21} />
                            {overflow.some((n) => nav2.top(n.id)) && <i className="tabmini t-warn" />}
                        </span>
                        <span className="tablabel">More</span>
                    </button>
                )}
            </nav>
            {more && (
                <div className="sheetback" onMouseDown={(e) => e.target === e.currentTarget && setMore(false)}>
                    <div className="sheet msheet" role="dialog" aria-label="Account and more">
                        <div className="sheetgrab" />
                        <div className="sheethead">
                            <Avatar name={isAdmin ? meInfo.name : me?.name ?? 'You'} size={44} tone="var(--accent)" />
                            <div style={{ minWidth: 0, flex: 1 }}>
                                <b>{isAdmin ? meInfo.name : me?.name}</b>
                                <small>{isOwner ? meInfo.title : isAdmin ? `${meInfo.title} · ${state.trainer.email}` : `Coached by ${state.trainer.name}`}</small>
                            </div>
                            <button className="msclose" aria-label="Close" onClick={() => setMore(false)}>
                                <Icon name="x" size={18} />
                            </button>
                        </div>

                        {ownerView ? null : isTrainer && nav2.live.length > 0 ? (
                            <button className="mscard live" onClick={() => go('sessions')}>
                                <span className="sncardk">
                                    <span className="livedot" /> Live now
                                </span>
                                <b>
                                    {nav2.live.length} {nav2.live.length === 1 ? 'client' : 'clients'} in session
                                </b>
                                <span className="sncards">Open the control room →</span>
                            </button>
                        ) : !isTrainer && nav2.open ? (
                            <button
                                className="mscard live"
                                onClick={() => {
                                    setMore(false);
                                    void calls.openClientCall();
                                }}
                            >
                                <span className="sncardk">
                                    <span className="livedot" /> {state.trainer.name} is live
                                </span>
                                <b>Your session has started</b>
                                <span className="sncards">Tap to join →</span>
                            </button>
                        ) : nav2.next ? (
                            <button className="mscard" onClick={() => go('sessions')}>
                                <span className="sncardk">
                                    <Icon name="clock" size={13} /> Next up{nav2.nextIn ? ` · ${nav2.nextIn}` : ''}
                                </span>
                                <b>{nav2.nextWho}</b>
                                <span className="sncards num">
                                    {fmtDay(nav2.next.start)}, {fmtTime(nav2.next.start)} · {nav2.next.durationMin} min
                                </span>
                            </button>
                        ) : null}

                        {overflow.length > 0 && (
                            <>
                                <div className="msgroup">More pages</div>
                                <div className="mstiles">
                                    {overflow.map((n, i) => {
                                        const t = nav2.top(n.id);
                                        return (
                                            <button
                                                key={n.id}
                                                className="mstile"
                                                style={{ '--i': i } as CSSProperties}
                                                aria-current={current.id === n.id ? 'page' : undefined}
                                                onClick={() => go(n.id)}
                                            >
                                                <span className="mstileic">
                                                    <Icon name={n.icon} size={20} />
                                                </span>
                                                <span>{label(n)}</span>
                                                {t && <span className={`sncount t-${t.tone}`}>{t.n}</span>}
                                            </button>
                                        );
                                    })}
                                </div>
                            </>
                        )}

                        <div className="msgroup">Account</div>
                        {!isTrainer && (
                            <button className="sheetitem" aria-current={current.id === 'profile' ? 'page' : undefined} onClick={() => go('profile')}>
                                <span className="msic"><Icon name="user" size={18} /></span> My profile
                            </button>
                        )}
                        {canColours && (
                            <button
                                className="sheetitem"
                                onClick={() => {
                                    setMore(false);
                                    openMyColours();
                                }}
                            >
                                <span className="msic"><Icon name="palette" size={18} /></span> App colours
                            </button>
                        )}
                        {isAdmin && (
                            <button
                                className="sheetitem"
                                onClick={() => {
                                    setMore(false);
                                    openThemeEditor(true);
                                }}
                            >
                                <span className="msic"><Icon name="palette" size={18} /></span> Theme colours
                            </button>
                        )}
                        <button
                            className="sheetitem"
                            onClick={() => {
                                setMore(false);
                                setHash('about');
                            }}
                        >
                            <span className="msic"><Icon name="eye" size={18} /></span> About Vinner
                        </button>
                        <button className="sheetitem danger" onClick={doSignOut}>
                            <span className="msic"><Icon name="logout" size={18} /></span> Sign out
                        </button>
                        <div className="sheetfoot">
                            <span className="muted">{saveLabel}</span>
                        </div>
                    </div>
                </div>
            )}

            <CallRoom />
            <IncomingCall />
            <MaintenanceGate />
            {coachHere && <SessionReminders />}
            {coachHere && <CoachEvents />}
            {role.kind === 'client' && <ClientEvents key={role.clientId} clientId={role.clientId} />}
            {role.kind === 'client' && <ProfileSetupGate key={`ps-${role.clientId}`} clientId={role.clientId} />}
            {role.kind === 'client' && <AchievementGate key={`ach-${role.clientId}`} clientId={role.clientId} />}
            {role.kind === 'client' && <MyColoursHost clientId={role.clientId} />}
            <ReportPrompt />
            {setupNeeded && isAdmin && (
                <Suspense fallback={<FullLoader delay={300} />}>
                    <DbSetup />
                </Suspense>
            )}
            {toast && (
                <div className="toast" role="status" key={toast.id}>
                    <span>{toast.message}</span>
                    {toast.undo && (
                        <button
                            onClick={() => {
                                toast.undo?.();
                                dismissToast();
                            }}
                        >
                            Undo
                        </button>
                    )}
                    <button onClick={dismissToast} aria-label="Dismiss" style={{ color: '#fff' }}>
                        <Icon name="x" size={16} />
                    </button>
                </div>
            )}
            <Suspense fallback={<FullLoader delay={300} />}>
                {themeEditorOpen && isTrainer && <ThemeSettings onClose={() => openThemeEditor(false)} />}
                {logger && <WorkoutLogger key={`${logger.clientId}-${logger.sessionId ?? ''}-${logger.templateId ?? ''}`} req={logger} onClose={closeLogger} />}
            </Suspense>
            {celebration && <Celebrate key={celebration.id} c={celebration} onClose={() => celebrate(null)} />}
            {!booted && <Splash onDone={finishBoot} />}
        </>
    );
};
