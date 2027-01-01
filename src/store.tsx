import { withUniqueSessions } from './data';
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { readSession, writeSession } from './persist';
import { DEFAULT_THEME, deriveTheme, type AppTheme, type ThemeColors } from './fun/appTheme';
import { themeFor } from './fun/clientLook';
import { isAdminAuth, AUTH_STORAGE_KEY, checkLogin, clearSession, loadSession, renewSession, saveSession, validSession, type AuthSession } from './auth';
import { ApiError, checkHealth, clearToken, getToken, hasSessionHint, request, restoreSession, saveToken, TOKEN_STORAGE_KEY, type CloudSession, type Health } from './cloud/api';
import { browserState, cloudBoot, fetchPublic, guestState } from './cloud/boot';
import { DATA_MODE } from './cloud/config';
import { clearCache, CloudSync, type SyncInfo } from './cloud/sync';
import { disablePush } from './cloud/push';
import { Logo } from './ui';
import { slowHint, useSlow } from './components/Busy';
import { PhotoCtx } from './photos';
import { buildSeed, migrateState, tidySessions, type AppState, type Client, type Template } from './data';

// Roles: the admins always see the coach view; each client signs in with
// their registered email or mobile number and the server decides the role.
export type Role = { kind: 'trainer' } | { kind: 'client'; clientId: string };
export type View = 'sessions' | 'calendar' | 'clients' | 'templates' | 'exercises' | 'analytics' | 'finance' | 'profile' | 'settings' | 'news' | 'system' | 'plans' | 'promote' | 'activity';
const VIEWS: View[] = ['sessions', 'calendar', 'clients', 'templates', 'exercises', 'analytics', 'finance', 'profile', 'settings', 'news', 'system', 'plans', 'promote', 'activity'];

interface Toast {
    id: number;
    message: string;
    undo?: () => void;
}

export interface Celebration {
    id: number;
    title: string;
    subtitle?: string;
    stats: Array<{ label: string; value: string }>;
}

/** Open the workout logger for a client, optionally for one session or template. */
export interface LoggerRequest {
    clientId: string;
    sessionId?: string;
    templateId?: string;
}

interface Store {
    state: AppState;
    update: (fn: (s: AppState) => AppState) => void;
    role: Role;
    setRole: (r: Role) => void;
    view: View;
    setView: (v: View) => void;
    persisted: boolean;
    /** 'local': this browser only (demo). 'cloud': the Vinner API and its database. */
    dataMode: 'local' | 'cloud';
    sync: SyncInfo | null;
    /** Short line for the menu: where changes are saved right now. */
    saveLabel: string;
    syncNow: () => void;
    /** Admin signed in to an empty database: pick what to start with. */
    setupNeeded: boolean;
    setupDatabase: (s: AppState) => Promise<string | null>;
    /** The server wants this client to confirm their email (or wait for approval) before the app opens. */
    verifyGate: boolean;
    /** Email confirmed: open the app and load the data. */
    verifyDone: () => void;
    /** Data kept in this browser from before the backend, offered when setting up the database. */
    browserData: () => AppState | null;
    toast: Toast | null;
    notify: (message: string, undo?: () => void) => void;
    dismissToast: () => void;
    celebration: Celebration | null;
    celebrate: (c: Omit<Celebration, 'id'> | null) => void;
    logger: LoggerRequest | null;
    openLogger: (r: LoggerRequest) => void;
    closeLogger: () => void;
    /** Colours in use right now (a live preview while the admin is choosing, else the saved theme). */
    colors: ThemeColors;
    previewTheme: (t: AppTheme | null) => void;
    themeEditorOpen: boolean;
    openThemeEditor: (open: boolean) => void;
    resetDemo: () => void;
    /** Who is signed in on this device, or null. */
    auth: AuthSession | null;
    /** Returns an error message, null when signed in, or { otp } when a code was emailed (the technical admin) and must be entered next. */
    signIn: (username: string, password: string, remember?: boolean) => Promise<string | OtpStep | null>;
    /** The emailed code for the technical admin. Returns an error message, or null when signed in. */
    signInOtp: (challenge: string, code: string, remember?: boolean) => Promise<string | null>;
    signOut: () => void;
    /** Tab ids Amit switched off for Navin (empty for everyone else). Applies from the next page load. */
    tabsOff: string[];
    /** The server wants a new password before anything else (a client invite, or a first password Amit set for Navin). */
    forcePassword: boolean;
    /** The new password is saved: open the app and load the data. */
    forceDone: () => void;
    /** Open the session an invite link gave. The person still has to choose a new password. */
    acceptSession: (r: { token: string; session: CloudSession; tabsOff?: string[] }) => void;
    // scoped helpers enforcing access rules
    visibleClients: Client[];
    visibleTemplates: Template[];
}

/** The technical admin's second sign-in step: a code was emailed; `hint` is the masked address. */
export interface OtpStep {
    otp: { challenge: string; hint: string; minutes: number };
}
const KEY = 'vinner-state-v1';
const Ctx = createContext<Store | null>(null);

const load = (): { state: AppState; persisted: boolean } => {
    try {
        const raw = window.localStorage.getItem(KEY);
        if (raw) {
            const migrated = migrateState(JSON.parse(raw));
            if (migrated) return { state: tidySessions(migrated), persisted: true };
        }
        window.localStorage.setItem('vinner-probe', '1');
        return { state: buildSeed(), persisted: true };
    } catch {
        return { state: buildSeed(), persisted: false };
    }
};

const toAuth = (s: CloudSession): AuthSession => ({ kind: s.kind, clientId: s.clientId, ver: 'cloud', issuedAt: 0, expiresAt: s.expiresAt });

const boxStyle = { minHeight: '100dvh', display: 'grid', placeItems: 'center', background: 'radial-gradient(120% 80% at 50% 38%, #18244A 0%, #0B1122 62%)', color: '#e8edf3', fontFamily: 'system-ui, sans-serif', padding: 24, textAlign: 'center' } as const;
const btnStyle = { marginTop: 14, marginInline: 6, padding: '10px 16px', borderRadius: 10, border: '1px solid #334155', background: '#1e293b', color: '#fff', font: 'inherit', cursor: 'pointer' } as const;

/** Shown while connecting or loading, before the app's own styles exist. */
const BootScreen = ({ message, error, onRetry, onSignOut }: { message: string; error?: string; onRetry?: () => void; onSignOut?: () => void }) => {
    const slow = useSlow(!error);
    return (
        <div style={boxStyle} role="status" aria-live="polite" aria-busy={!error}>
            <div>
                <div style={{ display: 'inline-block' }}>
                    <Logo size={72} motion={error ? undefined : 'loop'} title="Vinner" />
                </div>
                <p style={{ marginTop: 14, fontSize: 15 }}>{message}</p>
                {slow && <p style={{ color: '#AFBAD0', fontSize: 13.5, maxWidth: 360, margin: '6px auto 0' }}>{slowHint()}</p>}
                {error && <p style={{ color: '#fca5a5', fontSize: 13.5, maxWidth: 360, margin: '6px auto 0' }}>{error}</p>}
                {onRetry && (
                    <button style={btnStyle} onClick={onRetry}>
                        Try again
                    </button>
                )}
                {onSignOut && (
                    <button style={btnStyle} onClick={onSignOut}>
                        Sign out
                    </button>
                )}
            </div>
        </div>
    );
};

const API_KEY = 'vinner-has-api';
const rememberedApi = () => {
    try {
        return window.localStorage.getItem(API_KEY);
    } catch {
        return null;
    }
};
const rememberApi = (yes: boolean) => {
    try {
        window.localStorage.setItem(API_KEY, yes ? '1' : '0');
    } catch {
        // fine
    }
};

/** Decides where data lives: the API when it answers (or VITE_DATA_MODE=cloud), else this browser. */
export const StoreProvider = ({ children }: { children: ReactNode }) => {
    // Signed in by cookie but this browser lost its saved token: get a fresh one before showing anything, so the sign-in form never flashes
    const [restoring, setRestoring] = useState(() => DATA_MODE !== 'local' && !getToken() && hasSessionHint());
    useEffect(() => {
        if (!restoring) return;
        let on = true;
        void restoreSession().finally(() => on && setRestoring(false));
        return () => {
            on = false;
        };
    }, []);
    if (restoring) return <BootScreen message="Signing you in" />;
    return <StoreModes>{children}</StoreModes>;
};

const StoreModes = ({ children }: { children: ReactNode }) => {
    const [mode, setMode] = useState<'checking' | 'local' | 'cloud'>(() => {
        if (DATA_MODE === 'local') return 'local';
        if (DATA_MODE === 'cloud' || getToken()) return 'cloud';
        // Last time we checked: start straight away, then check again quietly
        const known = rememberedApi();
        return known === '1' ? 'cloud' : known === '0' ? 'local' : 'checking';
    });
    const [db, setDb] = useState<Health['db']>();
    useEffect(() => {
        if (DATA_MODE === 'local') return;
        let on = true;
        // First visit: wait long enough for a sleeping database to wake (Neon free tier), or a real sign-in would hit the browser-only demo data
        void checkHealth(mode === 'checking' ? 10000 : 8000).then((h) => {
            if (!on) return;
            rememberApi(!!h);
            if (h) setDb(h.db);
            // A browser that fell back to its own storage earlier moves to the API once it answers
            setMode((m) => (m === 'checking' ? (h ? 'cloud' : 'local') : m === 'local' && h ? 'cloud' : m));
        });
        return () => {
            on = false;
        };
    }, []);
    if (mode === 'checking') return <BootScreen message="Connecting to Vinner" />;
    return (
        <StoreCore key={mode} cloud={mode === 'cloud'} db={db}>
            {children}
        </StoreCore>
    );
};

const StoreCore = ({ children, cloud, db }: { children: ReactNode; cloud: boolean; db?: Health['db'] }) => {
    const initial = useMemo(() => (cloud ? { ...cloudBoot(), persisted: true } : { ...load(), session: null, cached: false }), []);
    const [state, setState] = useState<AppState>(initial.state);
    const [persisted, setPersisted] = useState(initial.persisted);
    const initialAuth = useMemo(
        () => (cloud ? (initial.session ? toAuth(initial.session) : null) : validSession(loadSession(), initial.state)),
        [initial],
    );
    const stateRef = useRef(state);
    stateRef.current = state;
    const engineRef = useRef<CloudSync | null>(null);
    const readyRef = useRef(false);
    const [loaded, setLoaded] = useState(!cloud || !initial.session || initial.cached);
    const [loadError, setLoadError] = useState('');
    const [attempt, setAttempt] = useState(0);
    const [setupNeeded, setSetupNeeded] = useState(false);
    const [verifyGate, setVerifyGate] = useState(false); // the server asked this client to confirm their email first
    const [sync, setSync] = useState<SyncInfo | null>(cloud ? { status: 'loading' } : null);
    const [auth, setAuth] = useState<AuthSession | null>(initialAuth);
    const [tabsOff, setTabsOff] = useState<string[]>([]);
    const [forcePassword, setForcePassword] = useState(false); // the server wants a new password first
    const [role, setRoleRaw] = useState<Role>(() =>
        initialAuth?.kind === 'client' && initialAuth.clientId ? { kind: 'client', clientId: initialAuth.clientId } : { kind: 'trainer' },
    );
    // The page survives a refresh of this browser tab
    const [view, setViewRaw] = useState<View>(() => readSession<View>('vinner-view', VIEWS, 'sessions'));
    const setView = useCallback((v: View | ((p: View) => View)) => {
        setViewRaw((p) => {
            const n = typeof v === 'function' ? v(p) : v;
            writeSession('vinner-view', n);
            return n;
        });
    }, []);
    const [toast, setToast] = useState<Toast | null>(null);
    const [celebration, setCelebration] = useState<Celebration | null>(null);
    const [logger, setLogger] = useState<LoggerRequest | null>(null);
    const [preview, setPreview] = useState<AppTheme | null>(null);
    const [themeEditorOpen, openThemeEditor] = useState(false);
    const me = role.kind === 'client' ? state.clients.find((c) => c.id === role.clientId) : undefined;
    const coachTheme = state.theme ?? DEFAULT_THEME;
    // A signed-in client sees their own colours; the admin's live preview always wins while choosing
    const activeTheme = useMemo(() => preview ?? (me ? themeFor(me, coachTheme, state.clientLook) : coachTheme), [preview, me?.gender, me?.look, coachTheme, state.clientLook]);
    const colors = useMemo(() => deriveTheme(activeTheme), [activeTheme]);
    const toastTimer = useRef<number | undefined>(undefined);

    useEffect(() => {
        if (!persisted || cloud) return;
        const t = window.setTimeout(() => {
            try {
                window.localStorage.setItem(KEY, JSON.stringify(state));
            } catch {
                setPersisted(false);
            }
        }, 400);
        return () => window.clearTimeout(t);
    }, [state, persisted]);
    // Save right away when the store unmounts (e.g. moving from this browser's storage to the API),
    // so an edit still inside the 400 ms wait above is not lost
    const unsaved = useRef<AppState | null>(null);
    unsaved.current = persisted && !cloud ? state : null;
    useEffect(
        () => () => {
            if (!unsaved.current) return;
            try {
                window.localStorage.setItem(KEY, JSON.stringify(unsaved.current));
            } catch {
                // nothing more to do while unmounting
            }
        },
        [],
    );

    // Keep tabs of the same browser in sync (handy for testing trainer and client side by side)
    useEffect(() => {
        const onStorage = (e: StorageEvent) => {
            if (cloud || e.key !== KEY || !e.newValue) return;
            try {
                const next = migrateState(JSON.parse(e.newValue));
                if (next) setState(next);
            } catch {
                // ignore malformed data from another tab
            }
        };
        window.addEventListener('storage', onStorage);
        return () => window.removeEventListener('storage', onStorage);
    }, []);

    useEffect(() => () => window.clearTimeout(toastTimer.current), []);

    // Re-check the schedule every minute (missed starts, sessions left open)
    useEffect(() => {
        const t = window.setInterval(() => setState((s) => tidySessions(s)), 60000);
        return () => window.clearInterval(t);
    }, []);

    const update = useCallback((fn: (s: AppState) => AppState) => setState((s) => withUniqueSessions(fn(s))), []);

    const notify = useCallback((message: string, undo?: () => void) => {
        window.clearTimeout(toastTimer.current);
        setToast({ id: Date.now(), message, undo });
        toastTimer.current = window.setTimeout(() => setToast(null), 6000);
    }, []);
    const notifyRef = useRef(notify);
    notifyRef.current = notify;

    // Only the admin can switch who they are viewing as (testing); a client is always themselves
    const setRole = useCallback(
        (r: Role) => {
            if (!isAdminAuth(auth)) return;
            setRoleRaw(r);
            if (r.kind === 'client') setView((v) => (v === 'clients' || v === 'exercises' || v === 'settings' || v === 'news' || v === 'system' ? 'sessions' : v));
        },
        [auth],
    );

    const resetDemo = useCallback(() => {
        if (!window.confirm('Reset to a clean start? Every client, session and invoice is removed for everyone.')) return;
        setState((s) => ({ ...buildSeed(), theme: s.theme ?? DEFAULT_THEME })); // keep the admin's colours
        notify('Reset to a clean start');
    }, [notify]);

    /** A cloud sign-in succeeded (password, or the emailed code for the technical admin): keep the token and open the app. */
    const finishSignIn = useCallback(
        (r: { token: string; session: CloudSession; mustChange?: boolean; force?: boolean; tabsOff?: string[] }, remember: boolean) => {
            saveToken(r.token, r.session, remember);
            setTabsOff(Array.isArray(r.tabsOff) ? r.tabsOff : []);
            setForcePassword(!!r.force);
            if (r.mustChange && !r.force) window.setTimeout(() => notify('Your coach set a temporary password. Choose your own in My profile > Change password.'), 800);
            clearCache();
            setLoaded(false);
            setAuth(toAuth(r.session));
            setRoleRaw(r.session.kind === 'client' && r.session.clientId ? { kind: 'client', clientId: r.session.clientId } : { kind: 'trainer' });
            setView('sessions');
        },
        [notify],
    );
    const signInOtp = useCallback(
        async (challenge: string, code: string, remember = true): Promise<string | null> => {
            try {
                const r = await request<{ token: string; session: CloudSession; tabsOff?: string[] }>('/api/auth/login/otp', { method: 'POST', body: { challenge, code, remember }, auth: false });
                finishSignIn(r, remember);
                return null;
            } catch (e) {
                return e instanceof ApiError ? e.message : 'Sign-in failed. Please try again.';
            }
        },
        [finishSignIn],
    );

    const acceptSession = useCallback((r: { token: string; session: CloudSession; tabsOff?: string[] }) => finishSignIn({ ...r, mustChange: true, force: true }, true), [finishSignIn]);

    const signIn = useCallback(
        async (username: string, password: string, remember = true): Promise<string | OtpStep | null> => {
            if (cloud) {
                try {
                    const r = await request<{ token?: string; session?: CloudSession; mustChange?: boolean; force?: boolean; tabsOff?: string[]; otpRequired?: boolean; challenge?: string; hint?: string; minutes?: number }>('/api/auth/login', { method: 'POST', body: { username, password, remember }, auth: false });
                    if (r.otpRequired && r.challenge) return { otp: { challenge: r.challenge, hint: r.hint ?? '', minutes: r.minutes ?? 10 } };
                    if (!r.token || !r.session) return 'Sign-in failed. Please try again.';
                    finishSignIn({ token: r.token, session: r.session, mustChange: r.mustChange, force: r.force, tabsOff: r.tabsOff }, remember);
                    return null;
                } catch (e) {
                    return e instanceof ApiError ? e.message : 'Sign-in failed. Please try again.';
                }
            }
            const r = checkLogin(state, username, password);
            if ('error' in r) return r.error;
            saveSession(r.session);
            setAuth(r.session);
            setRoleRaw(r.session.kind === 'client' && r.session.clientId ? { kind: 'client', clientId: r.session.clientId } : { kind: 'trainer' });
            setView('sessions');
            return null;
        },
        [state, finishSignIn],
    );

    const signOut = useCallback(() => {
        const done = () => {
            if (cloud) {
                engineRef.current?.stop();
                engineRef.current = null;
                readyRef.current = false;
                clearToken();
                clearCache();
                const g = guestState();
                stateRef.current = g;
                setState(g);
                setSetupNeeded(false);
                setLoaded(true);
                setLoadError('');
            } else clearSession();
            setAuth(null);
            setTabsOff([]);
            setForcePassword(false);
            setVerifyGate(false);
            setRoleRaw({ kind: 'trainer' });
            setView('sessions');
        };
        if (cloud) {
            void disablePush();
            if (getToken()) void request('/api/auth/logout', { method: 'POST', body: {}, timeout: 3000 }).catch(() => undefined); // best effort: only the activity log learns of it
        }
        const eng = engineRef.current;
        if (cloud && eng && readyRef.current) void Promise.race([eng.flush(), new Promise((r) => window.setTimeout(r, 3000))]).finally(done);
        else done();
    }, [cloud]);
    const signOutRef = useRef(signOut);
    signOutRef.current = signOut;

    // Stay signed in: every time the app opens, the 30 days start again
    useEffect(() => {
        if (initialAuth && !cloud) saveSession(renewSession(initialAuth));
    }, [initialAuth]);

    // A removed client, a removed login or a changed password ends the sign-in (the server checks this in cloud mode)
    useEffect(() => {
        if (!cloud && auth && !validSession(auth, state)) signOut();
    }, [auth, state, signOut]);

    // Cloud: load the data and keep it in sync while signed in
    const authKey = auth ? `${auth.kind}:${auth.clientId ?? ''}` : '';
    useEffect(() => {
        if (!cloud || !auth) return;
        const eng = new CloudSync({
            session: { kind: auth.kind, clientId: auth.clientId, expiresAt: auth.expiresAt },
            get: () => stateRef.current,
            set: (fn) => {
                stateRef.current = fn(stateRef.current);
                setState(fn);
            },
            onStatus: (i) => setSync((p) => ({ ...(p ?? { status: 'synced' }), ...i })),
            onForce: () => setForcePassword(true),
            onAuthLost: () => {
                readyRef.current = false;
                signOutRef.current();
                notifyRef.current('Your sign-in has ended. Please sign in again.');
            },
        });
        engineRef.current = eng;
        let alive = true;
        const begin = () => {
            readyRef.current = true;
            eng.start();
        };
        if (eng.fromCache()) begin();
        else {
            setLoaded(false);
            setLoadError('');
            eng.loadAll()
                .then((s) => {
                    if (!alive) return;
                    if (s) {
                        stateRef.current = s;
                        setState(s);
                        setSetupNeeded(false);
                        begin();
                    } else if (isAdminAuth(auth)) setSetupNeeded(true);
                    setLoaded(true);
                })
                .catch((e: unknown) => {
                    if (!alive) return;
                    if (e instanceof ApiError && e.status === 401) {
                        signOutRef.current();
                        return;
                    }
                    if (e instanceof ApiError && e.code === 'password_change_required') {
                        setForcePassword(true);
                        setLoaded(true);
                        return;
                    }
                    if (e instanceof ApiError && (e.code === 'verification_required' || e.code === 'pending_approval')) {
                        setVerifyGate(true);
                        setLoaded(true);
                        return;
                    }
                    setLoadError(e instanceof Error ? e.message : String(e));
                });
        }
        // Renew the 30 days on every open
        request<{ token: string; session: CloudSession; verifyRequired?: boolean; force?: boolean; tabsOff?: string[] }>('/api/auth/me')
            .then((r) => {
                saveToken(r.token, r.session);
                setTabsOff(Array.isArray(r.tabsOff) ? r.tabsOff : []);
                if (r.verifyRequired) setVerifyGate(true);
                if (r.force) setForcePassword(true);
            })
            .catch((e: unknown) => {
                if (alive && e instanceof ApiError && e.status === 401) signOutRef.current();
            });
        return () => {
            alive = false;
            readyRef.current = false;
            eng.stop();
            if (engineRef.current === eng) engineRef.current = null;
        };
    }, [cloud, authKey, attempt]);

    // Every change is sent shortly after it is made
    useEffect(() => {
        if (cloud && readyRef.current) engineRef.current?.changed();
    }, [state, cloud]);

    // Signed out: show the coach's latest public profile on the About and sign-in pages
    useEffect(() => {
        if (!cloud) return;
        void fetchPublic()
            .then((p) => {
                if (p.trainer && !engineRef.current && !readyRef.current) setState((s) => ({ ...s, trainer: p.trainer!, theme: p.theme ?? s.theme, plans: p.plans ?? undefined }));
            })
            .catch(() => undefined);
    }, [cloud, authKey]);

    const forceDone = useCallback(() => {
        setForcePassword(false);
        setAttempt((a) => a + 1); // load the data now that the server allows it
    }, []);

    const verifyDone = useCallback(() => {
        setVerifyGate(false);
        setAttempt((a) => a + 1); // load the data now that the server allows it
    }, []);

    const setupDatabase = useCallback(
        async (start: AppState): Promise<string | null> => {
            try {
                await request('/api/import', { method: 'POST', body: { state: start }, timeout: 60000 });
            } catch (e) {
                if (!(e instanceof ApiError && e.status === 409)) return e instanceof Error ? e.message : String(e);
            }
            setAttempt((a) => a + 1); // reload from the database and start syncing
            setSetupNeeded(false);
            return null;
        },
        [],
    );

    // Signing out in one tab signs out the others
    useEffect(() => {
        const onStorage = (e: StorageEvent) => {
            if (cloud) {
                if (e.key === TOKEN_STORAGE_KEY && !e.newValue) signOut();
                return;
            }
            if (e.key !== AUTH_STORAGE_KEY) return;
            const s = loadSession();
            if (!s) signOut();
        };
        window.addEventListener('storage', onStorage);
        return () => window.removeEventListener('storage', onStorage);
    }, [signOut]);

    const visibleClients = useMemo(
        () => (role.kind === 'trainer' ? state.clients : state.clients.filter((c) => c.id === role.clientId)),
        [state.clients, role],
    );
    const visibleTemplates = useMemo(
        () =>
            role.kind === 'trainer'
                ? state.templates
                : state.templates.filter((t) => t.visibility === 'shared' || t.clientIds.includes(role.clientId)),
        [state.templates, role],
    );

    const saveLabel =
        cloud && role.kind === 'client'
            ? // Clients get plain wording, no database or server names
            !sync || sync.status === 'loading'
                ? 'Loading'
                : sync.status === 'saving'
                    ? 'Saving'
                    : sync.status === 'offline'
                        ? 'Offline, changes will sync'
                        : sync.status === 'error'
                            ? 'Reconnecting'
                            : 'Saved'
            : !cloud
                ? persisted
                    ? 'Saved in this browser'
                    : 'Changes kept for this visit'
                : !sync || sync.status === 'loading'
                    ? 'Connecting to the database'
                    : sync.status === 'saving'
                        ? 'Saving'
                        : sync.status === 'offline'
                            ? 'Offline, changes will sync'
                            : sync.status === 'error'
                                ? 'Sync problem, retrying'
                                : db === 'neon'
                                    ? 'Synced to Neon'
                                    : db === 'file'
                                        ? 'Saved on the server'
                                        : 'Synced to the database';

    const value: Store = {
        state,
        update,
        role,
        setRole,
        view,
        setView,
        persisted,
        dataMode: cloud ? 'cloud' : 'local',
        sync,
        saveLabel,
        syncNow: () => void engineRef.current?.sync(),
        setupNeeded,
        setupDatabase,
        verifyGate,
        verifyDone,
        browserData: browserState,
        toast,
        notify,
        dismissToast: () => setToast(null),
        celebration,
        // Navin can turn celebrations off for clients in Settings
        celebrate: (c) => setCelebration(c && !(role.kind === 'client' && (state.clientLook?.celebrations === false || state.clientLook?.animations === false)) ? { ...c, id: Date.now() } : null),
        logger,
        openLogger: (r) => setLogger(r),
        closeLogger: () => setLogger(null),
        colors,
        previewTheme: setPreview,
        themeEditorOpen,
        openThemeEditor,
        resetDemo,
        auth,
        signIn,
        signInOtp,
        signOut,
        tabsOff,
        forcePassword,
        forceDone,
        acceptSession,
        visibleClients,
        visibleTemplates,
    };
    // Navin's "Animations" setting, for clients (and Navin previewing as a client)
    const noMotion = role.kind === 'client' && state.clientLook?.animations === false;
    if (typeof document !== 'undefined') document.documentElement.classList.toggle('vinner-nomotion', noMotion);

    const photoMap = useMemo(() => {
        const m: Record<string, string> = {};
        for (const c of state.clients) if (c.photo) m[c.name] = c.photo;
        if (state.trainer?.photo) m[state.trainer.name] = state.trainer.photo;
        return m;
    }, [state.clients, state.trainer]);

    if (cloud && auth && !loaded)
        return (
            <BootScreen
                message={loadError ? "Couldn't load your data" : 'Loading your data'}
                error={loadError || undefined}
                onRetry={loadError ? () => setAttempt((a) => a + 1) : undefined}
                onSignOut={loadError ? signOut : undefined}
            />
        );
    return (
        <Ctx.Provider value={value}>
            <PhotoCtx.Provider value={photoMap}>{children}</PhotoCtx.Provider>
        </Ctx.Provider>
    );
};

export const useStore = () => {
    const s = useContext(Ctx);
    if (!s) throw new Error('Store missing');
    return s;
};

export const useNow = (ms = 1000) => {
    const [now, setNow] = useState(() => Date.now());
    useEffect(() => {
        const t = window.setInterval(() => setNow(Date.now()), ms);
        return () => window.clearInterval(t);
    }, [ms]);
    return now;
};
