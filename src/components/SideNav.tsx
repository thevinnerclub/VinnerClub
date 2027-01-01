// Laptop side menu: grouped pages with a sliding highlight, live counts, a "live now / next up" card,
// an account menu, and a slim icon-only mode (remembered on this device). Alt+1…7 jumps to a page.
import { sessionPlan } from '../data';
import { openMyColours, useCanPickColours } from './MyColours';
import { upcomingClashCount } from '../calendarUtils';
import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties } from 'react';
import { createPortal } from 'react-dom';
import { useNow, useStore, type View } from '../store';
import { useMe } from '../roles';
import { Avatar, fmtDay, fmtTime, Icon, Logo } from '../ui';
import { useCalls } from '../video/CallProvider';

export interface SideItem {
    id: View;
    label: string;
    icon: string;
}

const MINI_KEY = 'vinner-nav-mini';
/** Slim mode, saved per device. Narrow laptops start slim until the person chooses. */
export const useNavMini = () => {
    const [mini, setMini] = useState(() => {
        try {
            const v = window.localStorage.getItem(MINI_KEY);
            if (v !== null) return v === '1';
        } catch {
            /* storage off */
        }
        return typeof window !== 'undefined' && window.innerWidth > 860 && window.innerWidth < 1100;
    });
    const set = (v: boolean) => {
        setMini(v);
        try {
            window.localStorage.setItem(MINI_KEY, v ? '1' : '0');
        } catch {
            /* storage off */
        }
    };
    return [mini, set] as const;
};

const GROUPS: Record<'trainer' | 'client', Array<[string, View[]]>> = {
    trainer: [
        ['Coaching', ['sessions', 'calendar', 'clients', 'templates', 'exercises', 'news']],
        ['Business', ['analytics', 'finance', 'plans', 'promote']],
        ['Account', ['activity', 'profile', 'settings']],
    ],
    client: [
        ['Training', ['sessions', 'templates', 'analytics']],
        ['Account', ['finance', 'profile']],
    ],
};

type Tone = 'acc' | 'warn' | 'bad';
export interface Count {
    n: number;
    tone: Tone;
    icon?: string;
    label: string;
}

const isMac = typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.platform);
const altKey = isMac ? '⌥' : 'Alt+';

const until = (ms: number) => {
    const m = Math.round(ms / 60000);
    if (m < 1) return 'now';
    if (m < 60) return `in ${m} min`;
    const h = Math.floor(m / 60);
    return h < 24 ? `in ${h} h ${m % 60 ? `${m % 60} min` : ''}`.trim() : '';
};

/** Badges, the live dot and the next session, shared by the side menu, the phone tab bar and the More sheet. */
export const useNavStatus = () => {
    const { state, role } = useStore();
    const calls = useCalls();
    const now = useNow(30000);
    const trainer = role.kind === 'trainer';
    const me = role.kind === 'client' ? state.clients.find((c) => c.id === role.clientId) : undefined;
    const coach = state.trainer.name;
    const live = state.sessions.filter((s) => s.status === 'live');
    const asks = trainer
        ? state.sessions.filter((s) => (s.status === 'scheduled' && s.request?.status === 'pending') || (s.status === 'cancelled' && s.cancelledBy === 'client' && !s.seenByTrainer)).length +
          (state.asks ?? []).filter((a) => a.status === 'pending').length
        : 0;
    const overdue = state.invoices.filter((i) => i.status === 'overdue').length;
    const myDue = me ? state.invoices.filter((i) => i.clientId === me.id && i.status !== 'paid').length : 0;
    const open = calls.joinState === 'open';
    const counts = (id: View): Count[] => {
        const out: Count[] = [];
        if (id === 'calendar' && trainer) {
            const n = upcomingClashCount(state, now);
            if (n) out.push({ n, tone: 'bad', icon: 'flame', label: `${n} ${n === 1 ? 'session overlaps' : 'sessions overlap'}` });
        }
        if (id === 'sessions' && trainer) {
            if (asks) out.push({ n: asks, tone: 'warn', icon: 'repeat', label: `${asks} client ${asks === 1 ? 'request' : 'requests'}` });
            if (calls.raised.length) out.push({ n: calls.raised.length, tone: 'warn', icon: 'hand', label: `${calls.raised.length} hands raised` });
            const on = calls.calls.filter((c) => c.status === 'connected').length;
            if (on) out.push({ n: on, tone: 'acc', label: `${on} on the call` });
        }
        if (id === 'finance' && trainer && overdue) out.push({ n: overdue, tone: 'bad', label: `${overdue} overdue ${overdue === 1 ? 'invoice' : 'invoices'}` });
        if (id === 'plans' && trainer) {
            const n = (state.joins ?? []).filter((j) => j.status === 'new').length;
            if (n) out.push({ n, tone: 'warn', icon: 'users', label: `${n} new join ${n === 1 ? 'request' : 'requests'}` });
        }
        if (id === 'finance' && !trainer && myDue) out.push({ n: myDue, tone: 'warn', label: `${myDue} to pay` });
        return out;
    };
    const liveDot = (id: View) => id === 'sessions' && (trainer ? live.length > 0 : open);
    /** The most urgent badge for a page, for places with room for only one. */
    const top = (id: View) => {
        const cs = counts(id);
        return cs.find((c) => c.tone === 'bad') ?? cs.find((c) => c.tone === 'warn') ?? cs[0];
    };
    const describe = (id: View) =>
        [liveDot(id) ? (trainer ? `${live.length} live now` : `${coach} is live`) : '', ...counts(id).map((c) => c.label)].filter(Boolean).join(', ');
    const mine = trainer ? state.sessions : state.sessions.filter((s) => s.clientId === me?.id);
    const next = mine.filter((s) => s.status === 'scheduled' && new Date(s.start).getTime() > now - 5 * 60000).sort((a, b) => a.start.localeCompare(b.start))[0];
    const nextWho = next
        ? trainer
            ? next.groupName ?? state.clients.find((c) => c.id === next.clientId)?.name ?? 'Client'
            : sessionPlan(state, next)?.name ?? `Session with ${coach}`
        : '';
    const nextIn = next ? until(new Date(next.start).getTime() - now) : '';
    return { counts, liveDot, top, describe, live, open, next, nextWho, nextIn, coach, trainer };
};

export const SideNav = ({
    items,
    current,
    onGo,
    mini,
    setMini,
    onAbout,
    onSignOut,
}: {
    items: SideItem[];
    current: View;
    onGo: (v: View) => void;
    mini: boolean;
    setMini: (v: boolean) => void;
    onAbout: () => void;
    onSignOut: () => void;
}) => {
    const { state, role, auth, saveLabel, openThemeEditor } = useStore();
    const canColours = useCanPickColours();
    const calls = useCalls();
    const trainer = role.kind === 'trainer';
    const isAdmin = auth?.kind === 'admin' || auth?.kind === 'tech';
    const ownerView = auth?.kind === 'tech' && role.kind === 'trainer'; // Amit: no live or next-up session card
    const me = role.kind === 'client' ? state.clients.find((c) => c.id === role.clientId) : undefined;
    const coach = state.trainer.name;
    const listRef = useRef<HTMLDivElement>(null);
    const btns = useRef<Partial<Record<View, HTMLButtonElement | null>>>({});
    const userRef = useRef<HTMLButtonElement>(null);
    const menuRef = useRef<HTMLDivElement>(null);
    const [ind, setInd] = useState<{ top: number; height: number } | null>(null);
    const [tip, setTip] = useState<{ text: string; sub?: string; top: number; left: number } | null>(null);
    const [menu, setMenu] = useState<{ left: number; bottom: number } | null>(null);

    const { counts, liveDot, live, open, next, nextWho, nextIn } = useNavStatus();

    // ---- sliding highlight behind the current page
    useLayoutEffect(() => {
        const place = () => {
            const b = btns.current[current];
            setInd(b ? { top: b.offsetTop, height: b.offsetHeight } : null);
        };
        place();
        const ro = typeof ResizeObserver !== 'undefined' && listRef.current ? new ResizeObserver(place) : null;
        if (ro && listRef.current) ro.observe(listRef.current);
        return () => ro?.disconnect();
    }, [current, mini, items.length]);

    // ---- Alt+number jumps to a page
    useEffect(() => {
        const f = (e: KeyboardEvent) => {
            if (!e.altKey || e.ctrlKey || e.metaKey) return;
            const m = /^Digit([1-9])$/.exec(e.code);
            if (!m) return;
            const t = e.target as HTMLElement | null;
            if (t && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName))) return;
            const it = items[Number(m[1]) - 1];
            if (!it) return;
            e.preventDefault();
            onGo(it.id);
        };
        window.addEventListener('keydown', f);
        return () => window.removeEventListener('keydown', f);
    }, [items, onGo]);

    // ---- account menu: close on outside click or Escape
    useEffect(() => {
        if (!menu) return;
        const down = (e: MouseEvent) => {
            const t = e.target as Node;
            if (!menuRef.current?.contains(t) && !userRef.current?.contains(t)) setMenu(null);
        };
        const key = (e: KeyboardEvent) => {
            if (e.key === 'Escape') {
                setMenu(null);
                userRef.current?.focus();
            }
        };
        document.addEventListener('mousedown', down);
        document.addEventListener('keydown', key);
        menuRef.current?.querySelector<HTMLButtonElement>('button')?.focus();
        return () => {
            document.removeEventListener('mousedown', down);
            document.removeEventListener('keydown', key);
        };
    }, [menu]);
    useEffect(() => {
        setTip(null);
        setMenu(null);
    }, [mini]);
    useEffect(() => {
        if (!menu) return;
        const f = () => setMenu(null);
        window.addEventListener('resize', f);
        return () => window.removeEventListener('resize', f);
    }, [menu]);

    const showTip = (el: HTMLElement, text: string, sub?: string) => {
        if (!mini) return;
        const r = el.getBoundingClientRect();
        setTip({ text, sub, top: r.top + r.height / 2, left: r.right + 10 });
    };
    const toggleMenu = () => {
        if (menu) return setMenu(null);
        const r = userRef.current?.getBoundingClientRect();
        if (!r) return;
        // Collapsed menu: open beside the bar, lined up with the account button. Wide menu: open above it.
        if (mini) setMenu({ left: r.right + 10, bottom: Math.max(8, window.innerHeight - r.bottom) });
        else setMenu({ left: Math.max(8, Math.min(r.left, window.innerWidth - 244)), bottom: window.innerHeight - r.top + 8 });
    };
    const act = (f: () => void) => {
        setMenu(null);
        f();
    };

    const meInfo = useMe();
    const name = trainer && isAdmin ? meInfo.name : me?.name ?? state.trainer.name;
    const sub = !trainer ? `Coached by ${coach}` : isAdmin ? meInfo.title : 'Coach';
    const groups = GROUPS[trainer ? 'trainer' : 'client'];
    const byId = new Map(items.map((it, i) => [it.id, { ...it, i }]));
    const tipProps = (text: string, sub2?: string) => ({
        onPointerEnter: (e: React.PointerEvent<HTMLElement>) => showTip(e.currentTarget, text, sub2),
        onPointerLeave: () => setTip(null),
        onFocus: (e: React.FocusEvent<HTMLElement>) => showTip(e.currentTarget, text, sub2),
        onBlur: () => setTip(null),
    });

    return (
        <nav className={`side sn${mini ? ' mini' : ''}`} aria-label="Main">
            <div className="snhead">
                <button className="snbrand" onClick={onAbout} aria-label="About Vinner" {...tipProps('About Vinner')}>
                    <span className="snlogo">
                        <Logo size={34} />
                    </span>
                    <span className="snbrandt">
                        <b>Vinner</b>
                        <small>{trainer ? 'Coach portal' : 'Training portal'}</small>
                    </span>
                </button>
                <button
                    className="sncollapse"
                    aria-label={mini ? 'Expand the menu' : 'Collapse the menu'}
                    aria-expanded={!mini}
                    onClick={() => setMini(!mini)}
                    {...tipProps('Expand the menu')}
                >
                    <Icon name={mini ? 'right' : 'left'} size={15} />
                </button>
            </div>

            <div className="snlist" ref={listRef}>
                {ind && <span className="snind" style={{ top: ind.top, height: ind.height } as CSSProperties} aria-hidden />}
                {groups.map(([g, ids]) => {
                    const its = ids.map((id) => byId.get(id)).filter((x): x is SideItem & { i: number } => !!x);
                    if (!its.length) return null;
                    return (
                        <div key={g} className="sngroup" role="group" aria-label={g}>
                            <div className="sngroupname" aria-hidden>
                                {g}
                            </div>
                            {its.map((it) => {
                                const cs = counts(it.id);
                                const dot = liveDot(it.id);
                                const worst = cs.find((c) => c.tone === 'bad') ?? cs.find((c) => c.tone === 'warn') ?? cs[0];
                                const desc = [dot ? (trainer ? `${live.length} live now` : `${coach} is live`) : '', ...cs.map((c) => c.label)].filter(Boolean).join(', ');
                                return (
                                    <button
                                        key={it.id}
                                        ref={(el) => {
                                            btns.current[it.id] = el;
                                        }}
                                        className="navbtn snbtn"
                                        aria-current={current === it.id ? 'page' : undefined}
                                        aria-label={desc ? `${it.label}, ${desc}` : undefined}
                                        onClick={() => onGo(it.id)}
                                        {...tipProps(it.label, [desc, it.i < 9 ? `${altKey}${it.i + 1}` : ''].filter(Boolean).join(' · '))}
                                    >
                                        <span className="snicon">
                                            <Icon name={it.icon} size={19} />
                                            {mini && (worst || dot) && <i className={`sndot t-${worst?.tone ?? 'live'}${dot && !worst ? ' pulse' : ''}`} />}
                                        </span>
                                        <span className="snlabel">{it.label}</span>
                                        <span className="snmeta">
                                            {dot && <span className="snlive-dot" aria-hidden />}
                                            {cs.map((c) => (
                                                <span key={c.label} className={`sncount t-${c.tone}`} aria-hidden>
                                                    {c.icon && <Icon name={c.icon} size={11} />}
                                                    {c.n}
                                                </span>
                                            ))}
                                            {!cs.length && !dot && it.i < 9 && <kbd className="snkbd">{`${altKey}${it.i + 1}`}</kbd>}
                                        </span>
                                    </button>
                                );
                            })}
                        </div>
                    );
                })}
            </div>

            <div className="snfoot">
                {ownerView ? null : trainer && live.length > 0 ? (
                    mini ? (
                        <button className="sncardmini live" aria-label={`${live.length} live now. Open the control room`} onClick={() => onGo('sessions')} {...tipProps(`${live.length} live now`, 'Open the control room')}>
                            <span className="livedot" />
                        </button>
                    ) : (
                        <button className="sncard live" onClick={() => onGo('sessions')}>
                            <span className="sncardk">
                                <span className="livedot" /> Live now
                            </span>
                            <b>
                                {live.length} {live.length === 1 ? 'client' : 'clients'} in session
                            </b>
                            <span className="sncards">
                                {calls.raised.length ? `${calls.raised.length} ${calls.raised.length === 1 ? 'hand' : 'hands'} raised · ` : ''}Open the control room →
                            </span>
                        </button>
                    )
                ) : !trainer && open ? (
                    mini ? (
                        <button className="sncardmini live" aria-label={`${coach} is live. Join`} onClick={() => void calls.openClientCall()} {...tipProps(`${coach} is live`, 'Join the call')}>
                            <Icon name="video" size={18} />
                        </button>
                    ) : (
                        <div className="sncard live">
                            <span className="sncardk">
                                <span className="livedot" /> {coach} is live
                            </span>
                            <b>Your session has started</b>
                            <button className="btn primary sm sncardbtn" onClick={() => void calls.openClientCall()}>
                                <Icon name="video" size={14} /> Join now
                            </button>
                        </div>
                    )
                ) : next ? (
                    mini ? (
                        <button
                            className="sncardmini"
                            aria-label={`Next up: ${nextWho}, ${fmtDay(next.start)} ${fmtTime(next.start)}`}
                            onClick={() => onGo('sessions')}
                            {...tipProps(`Next up: ${nextWho}`, `${fmtDay(next.start)}, ${fmtTime(next.start)}${nextIn ? ` · ${nextIn}` : ''}`)}
                        >
                            <Icon name="clock" size={18} />
                        </button>
                    ) : (
                        <button className="sncard" onClick={() => onGo('sessions')}>
                            <span className="sncardk">
                                <Icon name="clock" size={13} /> Next up{nextIn ? ` · ${nextIn}` : ''}
                            </span>
                            <b>{nextWho}</b>
                            <span className="sncards num">
                                {fmtDay(next.start)}, {fmtTime(next.start)} · {next.durationMin} min
                            </span>
                        </button>
                    )
                ) : null}

                <button ref={userRef} className="snuser" aria-haspopup="menu" aria-expanded={!!menu} onClick={toggleMenu} {...tipProps(name, sub)}>
                    <Avatar name={name} size={34} tone="var(--accent)" />
                    <span className="snuserw">
                        <b>{name}</b>
                        <small>{sub}</small>
                    </span>
                    <Icon name="more" size={16} />
                </button>
                {!mini && <div className="snsaved">{saveLabel}</div>}
            </div>

            {menu &&
                createPortal(
                <div className="snmenu" ref={menuRef} role="menu" style={{ left: menu.left, bottom: menu.bottom }}>
                    <div className="snmenuhead">
                        <Avatar name={name} size={36} tone="var(--accent)" />
                        <div style={{ minWidth: 0 }}>
                            <b>{name}</b>
                            <small>{auth?.kind === 'tech' ? meInfo.title : trainer && isAdmin ? state.trainer.email : me?.email ?? sub}</small>
                        </div>
                    </div>
                    {!ownerView && (
                        <button role="menuitem" onClick={() => act(() => onGo('profile'))}>
                            <Icon name="user" size={16} /> My profile
                        </button>
                    )}
                    {trainer && (
                        <button role="menuitem" onClick={() => act(() => openThemeEditor(true))}>
                            <Icon name="palette" size={16} /> Theme colours
                        </button>
                    )}
                    {canColours && (
                        <button role="menuitem" onClick={() => act(openMyColours)}>
                            <Icon name="palette" size={16} /> App colours
                        </button>
                    )}
                    <button role="menuitem" onClick={() => act(onAbout)}>
                        <Icon name="eye" size={16} /> About Vinner
                    </button>
                    <span className="snmenusep" />
                    <button role="menuitem" className="danger" onClick={() => act(onSignOut)}>
                        <Icon name="logout" size={16} /> Sign out
                    </button>
                </div>,
                    document.body,
                )}

            {tip &&
                createPortal(
                    <div className="sntip" style={{ top: tip.top, left: tip.left }} role="tooltip">
                        <b>{tip.text}</b>
                        {tip.sub && <small>{tip.sub}</small>}
                    </div>,
                    document.body,
                )}
        </nav>
    );
};

export const sideNavCss = `
@media (min-width:861px){
 .layout{grid-template-columns:252px minmax(0,1fr);transition:grid-template-columns .3s cubic-bezier(.2,.8,.2,1)}
 .layout.navmini{grid-template-columns:76px minmax(0,1fr)}
}
.side.sn{padding:14px 12px 12px;gap:0;overflow-x:hidden;scrollbar-width:thin;scrollbar-color:rgba(255,255,255,.15) transparent;border-right:1px solid rgba(255,255,255,.06);background:linear-gradient(180deg,var(--night) 0%,var(--night) 70%,var(--night2) 100%)}
.snhead{display:flex;align-items:center;justify-content:space-between;gap:6px;padding:4px 0 16px;margin-bottom:4px;border-bottom:1px solid rgba(255,255,255,.07)}
.snbrand{display:flex;align-items:center;gap:11px;min-width:0;flex:1;padding:6px 8px 6px 6px;margin:0;border:0;border-radius:12px;background:transparent;color:#fff;font:inherit;text-align:left;cursor:pointer;appearance:none;-webkit-appearance:none;transition:background .15s}
.snbrand:hover{background:rgba(255,255,255,.05)}
.snbrand:focus-visible{outline:2px solid var(--energy);outline-offset:2px}
.snlogo{flex:none;display:inline-flex;border-radius:10px;box-shadow:0 0 0 1px rgba(255,255,255,.1),0 6px 16px -6px rgba(var(--energy-rgb),.55)}
.snlogo svg{display:block}
.snbrandt{display:flex;flex-direction:column;min-width:0;line-height:1.1}
.snbrandt b{font-size:20px;font-weight:850;font-style:italic;letter-spacing:-.025em;color:#fff;background:linear-gradient(90deg,#fff 55%,var(--energy-light));-webkit-background-clip:text;background-clip:text;-webkit-text-fill-color:transparent}
.snbrandt small{margin-top:3px;font-size:10.5px;font-weight:700;letter-spacing:.09em;text-transform:uppercase;color:#7D8590;white-space:nowrap}
.sncollapse{flex:none;width:28px;height:28px;border-radius:8px;border:1px solid rgba(255,255,255,.12);background:transparent;color:#AEB7C0;display:inline-flex;align-items:center;justify-content:center;cursor:pointer;transition:background .15s,color .15s,border-color .15s}
.sncollapse:hover{background:var(--night2);color:#fff;border-color:rgba(255,255,255,.22)}
.side .navbtn.snbtn:focus{outline:none}
.side .navbtn.snbtn:focus-visible{outline:none;box-shadow:inset 0 0 0 2px rgba(var(--energy-rgb),.7)!important}
.sncollapse:focus-visible,.snuser:focus-visible,.sncard:focus-visible,.sncardmini:focus-visible,.snmenu button:focus-visible{outline:2px solid var(--energy);outline-offset:2px}
.snlist{position:relative;display:flex;flex-direction:column}
.snind{position:absolute;left:0;right:0;border-radius:11px;background:var(--night3);box-shadow:inset 3px 0 0 var(--energy),0 6px 16px -8px rgba(0,0,0,.5);transition:top .32s cubic-bezier(.2,.8,.2,1),height .32s cubic-bezier(.2,.8,.2,1);pointer-events:none}
.sngroup{display:flex;flex-direction:column;gap:2px}
.sngroupname{font-size:10.5px;font-weight:750;letter-spacing:.1em;text-transform:uppercase;color:#7D8590;padding:14px 12px 6px;white-space:nowrap}
.side .navbtn.snbtn{position:relative;z-index:1;display:flex;align-items:center;gap:11px;height:42px;padding:0 10px 0 12px;background:transparent!important;box-shadow:none!important;color:#AEB7C0;font-size:14px}
.side .navbtn.snbtn:hover{color:#fff;background:rgba(255,255,255,.05)!important}
.side .navbtn.snbtn[aria-current=page]{color:#fff;font-weight:650}
.side .navbtn.snbtn[aria-current=page] .snicon{color:var(--energy)}
.side .navbtn.snbtn:hover svg{transform:none}
.snicon{position:relative;flex:none;display:inline-flex;align-items:center;justify-content:center;width:22px;height:22px;transition:color .2s,transform .2s}
.snbtn:hover .snicon{transform:scale(1.08)}
.snbtn:active .snicon{transform:scale(.92)}
.snlabel{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.snmeta{flex:none;display:inline-flex;align-items:center;gap:4px}
.sncount{display:inline-flex;align-items:center;gap:3px;height:19px;min-width:19px;padding:0 6px;border-radius:999px;font-size:11px;font-weight:750;line-height:1;justify-content:center}
.sncount.t-acc{background:var(--accent);color:#fff}
.sncount.t-warn{background:#F5B83D;color:#2A1F05}
.sncount.t-bad{background:#E5534B;color:#fff}
.snlive-dot{width:8px;height:8px;border-radius:50%;background:#3FB950;box-shadow:0 0 0 0 rgba(63,185,80,.6);animation:snPulse 1.8s infinite}
@keyframes snPulse{0%{box-shadow:0 0 0 0 rgba(63,185,80,.55)}70%{box-shadow:0 0 0 7px rgba(63,185,80,0)}100%{box-shadow:0 0 0 0 rgba(63,185,80,0)}}
.snkbd{min-width:0;font-family:inherit;font-size:10.5px;font-weight:650;line-height:16px;color:#8C959F;padding:0 6px;border:1px solid rgba(255,255,255,.12);border-bottom-width:1px;border-radius:6px;background:rgba(255,255,255,.04);opacity:0;transition:opacity .15s}
.snbtn:hover .snkbd,.snbtn:focus-visible .snkbd{opacity:1}
.sndot{position:absolute;top:-3px;right:-5px;width:9px;height:9px;border-radius:50%;border:2px solid var(--night)}
.sndot.t-acc{background:var(--accent)}.sndot.t-warn{background:#F5B83D}.sndot.t-bad{background:#E5534B}.sndot.t-live{background:#3FB950}
.sndot.pulse{animation:snPulse 1.8s infinite}
.snfoot{margin-top:auto;padding-top:16px;display:flex;flex-direction:column;gap:8px}
.sncard{display:flex;flex-direction:column;align-items:flex-start;gap:3px;width:100%;padding:12px 13px;border-radius:14px;border:1px solid rgba(255,255,255,.08);background:var(--night2);color:#fff;font:inherit;text-align:left;cursor:pointer;transition:transform .15s,border-color .15s,background .15s;animation:fade .3s}
button.sncard:hover{transform:translateY(-1px);border-color:rgba(255,255,255,.18)}
.sncard.live{background:linear-gradient(135deg,rgba(var(--accent-rgb),.42),rgba(var(--energy-rgb),.16));border-color:rgba(var(--energy-rgb),.35)}
.sncardk{display:inline-flex;align-items:center;gap:6px;font-size:11px;font-weight:750;letter-spacing:.06em;text-transform:uppercase;color:var(--energy-light)}
.sncard b{font-size:14px;line-height:1.3;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;max-width:100%}
.sncards{font-size:12px;color:#AEB7C0;font-family:inherit!important;font-variant-numeric:tabular-nums}
.sncard.live .sncards{color:#E6EDF3}
.sncardbtn{margin-top:6px}
.sncardmini{align-self:center;width:44px;height:44px;border-radius:14px;border:1px solid rgba(255,255,255,.1);background:var(--night2);color:#C9D1D9;display:inline-flex;align-items:center;justify-content:center;cursor:pointer}
.sncardmini.live{background:rgba(var(--accent-rgb),.35);border-color:rgba(var(--energy-rgb),.4);color:#fff}
.snuser{display:flex;align-items:center;gap:10px;width:100%;padding:8px;border-radius:12px;border:1px solid transparent;background:transparent;color:#AEB7C0;font:inherit;text-align:left;cursor:pointer;transition:background .15s,border-color .15s}
.snuser:hover,.snuser[aria-expanded=true]{background:var(--night2);border-color:rgba(255,255,255,.08);color:#fff}
.snuserw{flex:1;min-width:0;display:flex;flex-direction:column}
.snuserw b{color:#fff;font-size:13.5px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.snuserw small{font-size:11.5px;color:#8C959F;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.snsaved{font-size:11px;color:#6E7681;padding:0 10px}
.snmenu{position:fixed;z-index:90;max-height:calc(100dvh - 16px);overflow-y:auto;width:236px;padding:6px;border-radius:14px;background:var(--surface);color:var(--ink);border:1px solid var(--line);box-shadow:0 18px 44px -12px rgba(0,0,0,.45);animation:snMenu .16s ease-out;transform-origin:bottom left}
@keyframes snMenu{from{opacity:0;transform:translateY(6px) scale(.97)}to{opacity:1;transform:none}}
.snmenuhead{display:flex;align-items:center;gap:10px;padding:8px 8px 10px;margin-bottom:4px;border-bottom:1px solid var(--line2)}
.snmenuhead b{display:block;font-size:14px}
.snmenuhead small{display:block;font-size:12px;color:var(--muted);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.snmenu button{display:flex;align-items:center;gap:10px;width:100%;height:38px;padding:0 10px;border:0;border-radius:9px;background:transparent;color:var(--ink);font:inherit;font-size:14px;cursor:pointer;text-align:left}
.snmenu button:hover{background:var(--line2)}
.snmenu button svg{color:var(--muted)}
.snmenu button.danger{color:var(--bad)}
.snmenu button.danger svg{color:var(--bad)}
.snmenusep{display:block;height:1px;background:var(--line2);margin:4px 6px}
.sntip{position:fixed;z-index:90;transform:translateY(-50%);display:flex;flex-direction:column;gap:1px;padding:7px 11px;border-radius:9px;background:#0D1117;color:#fff;font-size:13px;white-space:nowrap;pointer-events:none;box-shadow:0 10px 24px -8px rgba(0,0,0,.5);animation:fade .12s}
.sntip::before{content:'';position:absolute;left:-4px;top:50%;width:8px;height:8px;background:#0D1117;transform:translateY(-50%) rotate(45deg)}
.sntip small{font-size:11.5px;color:#AEB7C0}
/* Slim, icon-only */
.side.sn.mini{padding:14px 10px 12px}
.sn.mini .snhead{flex-direction:column;gap:10px}
.sn.mini .snbrand{flex:none;padding:4px;justify-content:center}
.sn.mini .snbrandt,.sn.mini .snlabel,.sn.mini .snmeta,.sn.mini .snuserw,.sn.mini .snuser>svg{display:none}
.sn.mini .sngroupname{font-size:0;height:1px;padding:0;margin:10px 12px;background:rgba(255,255,255,.08)}
.sn.mini .sngroup:first-child .sngroupname{margin-top:6px}
.side.sn.mini .navbtn.snbtn{justify-content:center;padding:0;height:44px}
.sn.mini .snuser{justify-content:center;padding:6px}
.sn.mini .snind{box-shadow:inset 0 -3px 0 var(--energy),0 6px 16px -8px rgba(0,0,0,.5)}
@media (prefers-reduced-motion:reduce){.snind,.dock .tabpill{transition:none}}
/* Phone tab bar and More sheet, matching the side menu */
@media (max-width:860px){
 .tabbar.dock{left:10px;right:10px;bottom:calc(8px + env(safe-area-inset-bottom));height:64px;padding:6px;border-radius:22px;align-items:stretch;
  background:linear-gradient(180deg,var(--night2),var(--night));border:1px solid rgba(255,255,255,.07);
  box-shadow:0 14px 34px -8px rgba(0,0,0,.55),0 2px 6px rgba(0,0,0,.2);backdrop-filter:none}
 .dock .tabpill{display:block;top:6px;bottom:6px;height:auto;left:calc(6px + (100% - 12px) / var(--n) * var(--i));width:calc((100% - 12px) / var(--n));transition:left .42s cubic-bezier(.3,1.3,.5,1)}
 .dock .tabpill::before{content:'';position:absolute;inset:0 3px;width:auto;height:auto;border-radius:16px;background:var(--night3);box-shadow:inset 0 0 0 1px rgba(255,255,255,.05),0 6px 16px -8px rgba(0,0,0,.6)}
 .dock .tabpill::after{content:'';position:absolute;top:0;left:50%;width:22px;height:3px;margin-left:-11px;border-radius:0 0 3px 3px;background:var(--energy);box-shadow:0 0 10px rgba(var(--energy-rgb),.7)}
 .dock .tab{position:relative;z-index:1;justify-content:center;gap:3px;padding:0 2px;color:#8C959F;border-radius:16px;-webkit-tap-highlight-color:transparent}
 .dock .tab .tabicon{width:auto;height:26px;background:none!important;border-radius:0}
 .dock .tab[aria-current=page]{color:#fff}
 .dock .tab[aria-current=page] .tabicon{color:var(--energy)}
 .dock .tablabel{font-size:11px;font-weight:650;max-width:100%;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;letter-spacing:.01em}
 .dock .tab[aria-current=page] .tablabel{font-weight:750}
 .dock .tabdot{top:-4px;right:-9px;min-width:17px;height:17px;padding:0 4px;border-radius:9px;border:2px solid var(--night2);font-size:10px;font-weight:800;line-height:1;box-sizing:content-box;animation:pop .3s cubic-bezier(.2,.9,.3,1.4)}
 .dock .tabdot.t-acc{background:var(--accent);color:#fff}
 .dock .tabdot.t-warn{background:#F5B83D;color:#2A1F05}
 .dock .tabdot.t-bad{background:#E5534B;color:#fff}
 .tablive,.tabmini{position:absolute;top:-1px;right:-5px;width:9px;height:9px;border-radius:50%;border:2px solid var(--night2)}
 .tablive{background:#3FB950;animation:snPulse 1.8s infinite}
 .tabmini.t-warn{background:#F5B83D}
 .joinbar{bottom:calc(82px + env(safe-area-inset-bottom))}
 .toast{bottom:calc(86px + env(safe-area-inset-bottom))!important}
 .msheet{padding:8px 14px calc(92px + env(safe-area-inset-bottom))}
 .msheet .sheethead{padding:4px 4px 12px}
 .msclose{flex:none;width:36px;height:36px;border-radius:50%;border:0;background:var(--line2);color:var(--ink);display:inline-flex;align-items:center;justify-content:center;cursor:pointer}
 .mscard{display:flex;flex-direction:column;align-items:flex-start;gap:3px;width:100%;margin:4px 0 6px;padding:13px 14px;border:0;border-radius:16px;background:var(--night);color:#fff;font:inherit;text-align:left;cursor:pointer;animation:rise .3s both}
 .mscard.live{background:linear-gradient(135deg,var(--accent),var(--night) 85%)}
 .mscard b{font-size:15px;max-width:100%;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
 .mscard:active{transform:scale(.98)}
 .msgroup{font-size:11px;font-weight:750;letter-spacing:.1em;text-transform:uppercase;color:var(--muted);padding:14px 6px 8px}
 .mstiles{display:grid;grid-template-columns:repeat(auto-fill,minmax(96px,1fr));gap:8px}
 .mstile{position:relative;display:flex;flex-direction:column;align-items:center;gap:7px;padding:14px 6px 12px;border:1px solid var(--line2);border-radius:16px;background:var(--surface);color:var(--ink);font:inherit;font-size:13px;font-weight:650;cursor:pointer;text-align:center;animation:rise .3s both;animation-delay:calc(var(--i) * 40ms);transition:transform .12s,border-color .15s}
 .mstile:active{transform:scale(.96)}
 .mstile[aria-current=page]{border-color:var(--accent);background:var(--accent-tint)}
 .mstileic{width:42px;height:42px;border-radius:13px;display:inline-flex;align-items:center;justify-content:center;background:var(--night);color:var(--energy)}
 .mstile .sncount{position:absolute;top:8px;right:8px}
 .msheet .sheetitem{padding:11px 8px;font-size:15px}
 .msic{width:34px;height:34px;flex:none;border-radius:10px;display:inline-flex;align-items:center;justify-content:center;background:var(--line2);color:var(--ink)}
 .msheet .sheetitem[aria-current=page] .msic{background:var(--accent);color:#fff}
 .msheet .sheetitem.danger{color:var(--bad)}
 .msheet .sheetitem.danger .msic{background:var(--bad-soft);color:var(--bad)}
 .msheet .sheetfoot{justify-content:center;padding-top:10px;font-size:12px}
}
@media (max-width:380px){.dock .tablabel{font-size:10px}.tabbar.dock{left:6px;right:6px}}

`;
