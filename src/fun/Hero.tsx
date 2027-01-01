// Dark sporty banner at the top of the sessions pages, with motion:
// words of the heading rise in one by one, quotes type themselves out and rotate, a live countdown
// to the next session ticks, stat chips count up, a figure pulses in a ring with floating gear, a
// small runner sprints along the track, and the art follows the mouse slightly.
import { useEffect, useMemo, useRef, useState, type CSSProperties, type PointerEvent, type ReactNode } from 'react';
import { Count } from '../landing/motion';
import { useNow } from '../store';
import { Icon } from '../ui';
import { WorkoutReel } from './WorkoutReel';
import { QUOTES } from './quotes';

const reducedMotion = () => {
    try {
        return (document.documentElement.classList.contains('vinner-nomotion') || window.matchMedia('(prefers-reduced-motion: reduce)').matches);
    } catch {
        return false;
    }
};

/** Types each quote out, holds it, then moves on to the next. */
const useTypewriter = (list: string[], hold = 7000) => {
    const reduce = useMemo(reducedMotion, []);
    const [i, setI] = useState(0);
    const [n, setN] = useState(0);
    const text = list.length ? list[i % list.length] : '';
    useEffect(() => {
        if (!text) return;
        if (reduce) {
            setN(text.length);
            return;
        }
        if (n < text.length) {
            const t = window.setTimeout(() => setN((x) => x + 1), 26);
            return () => window.clearTimeout(t);
        }
        if (list.length < 2) return;
        const t = window.setTimeout(() => {
            setI((x) => x + 1);
            setN(0);
        }, hold);
        return () => window.clearTimeout(t);
    }, [n, text, reduce, hold, list.length]);
    return { shown: text.slice(0, n), full: text, typing: n < text.length };
};

const pad = (v: number) => String(v).padStart(2, '0');

const Countdown = ({ to, label }: { to: string; label: string }) => {
    const now = useNow(1000);
    const ms = new Date(to).getTime() - now;
    if (!(ms > 0))
        return (
            <div className="herocd due" role="timer">
                <span className="livedot" /> Any moment now
            </div>
        );
    const s = Math.floor(ms / 1000);
    const d = Math.floor(s / 86400);
    const h = Math.floor((s % 86400) / 3600);
    const m = Math.floor((s % 3600) / 60);
    const sec = s % 60;
    const parts: Array<[string, string]> = d
        ? [
              [String(d), d === 1 ? 'day' : 'days'],
              [pad(h), 'hrs'],
              [pad(m), 'min'],
              [pad(sec), 'sec'],
          ]
        : [
              [pad(h), 'hrs'],
              [pad(m), 'min'],
              [pad(sec), 'sec'],
          ];
    return (
        <div className="herocd" role="timer" aria-label={`${label}: ${d ? `${d} days ` : ''}${h} hours ${m} minutes`}>
            <span className="herocdlabel">{label}</span>
            <span className="herocdtiles" aria-hidden>
                {parts.map(([v, u]) => (
                    <span key={u} className="herotile">
                        <b key={v} className="num">
                            {v}
                        </b>
                        <small>{u}</small>
                    </span>
                ))}
            </span>
        </div>
    );
};

/** Short countdown for the folded banner. */
/** True on phone-sized screens (follows rotation and resizing). */
export const useNarrow = (max = 860) => {
    const q = `(max-width: ${max}px)`;
    const [n, setN] = useState(() => typeof window !== 'undefined' && typeof window.matchMedia === 'function' && window.matchMedia(q).matches);
    useEffect(() => {
        if (typeof window.matchMedia !== 'function') return;
        const m = window.matchMedia(q);
        const f = () => setN(m.matches);
        f();
        m.addEventListener?.('change', f);
        return () => m.removeEventListener?.('change', f);
    }, [q]);
    return n;
};

const MiniCountdown = ({ to, label }: { to: string; label: string }) => {
    const now = useNow(1000);
    const ms = new Date(to).getTime() - now;
    if (!(ms > 0))
        return (
            <span className="heromini-cd due">
                <span className="livedot" /> Any moment now
            </span>
        );
    const s = Math.floor(ms / 1000);
    const d = Math.floor(s / 86400);
    const h = Math.floor((s % 86400) / 3600);
    const m = Math.floor((s % 3600) / 60);
    const txt = d ? `${d}d ${h}h ${pad(m)}m` : h ? `${h}h ${pad(m)}m ${pad(s % 60)}s` : `${m}m ${pad(s % 60)}s`;
    return (
        <span className="heromini-cd" role="timer">
            <small>{label}</small> <b className="num">{txt}</b>
        </span>
    );
};

// The banner shows for a while and then folds into a slim bar: 60 seconds on the first visit to the page,
// 20 seconds on every visit after that. Hovering it pauses the timer; a hidden tab pauses it too.
// Reopening it by hand keeps it open until it is closed again.
const FIRST_MS = 60000;
const LATER_MS = 20000;
const VISITS = 'vinner-banner-visits';
const readVisits = (): Record<string, number> => {
    try {
        const v = JSON.parse(window.localStorage.getItem(VISITS) || '{}');
        return v && typeof v === 'object' ? v : {};
    } catch {
        return {};
    }
};

const useFold = (key?: string, firstMs = FIRST_MS, laterMs = LATER_MS) => {
    const [total] = useState(() => (!key ? 0 : readVisits()[key] ? laterMs : firstMs));
    const [open, setOpen] = useState(true);
    const [mounted, setMounted] = useState(true);
    const [pinned, setPinned] = useState(false);
    const [hover, setHover] = useState(false);
    const [away, setAway] = useState(() => typeof document !== 'undefined' && document.hidden);
    const left = useRef(total);
    useEffect(() => {
        if (!key) return;
        try {
            const v = readVisits();
            v[key] = (v[key] ?? 0) + 1;
            window.localStorage.setItem(VISITS, JSON.stringify(v));
        } catch {
            /* storage off: every visit counts as the first */
        }
    }, [key]);
    useEffect(() => {
        const f = () => setAway(document.hidden);
        document.addEventListener('visibilitychange', f);
        return () => document.removeEventListener('visibilitychange', f);
    }, []);
    const paused = hover || away;
    useEffect(() => {
        if (!key || !open || pinned || paused) return;
        const since = Date.now();
        const t = window.setTimeout(() => setOpen(false), left.current);
        return () => {
            window.clearTimeout(t);
            left.current = Math.max(0, left.current - (Date.now() - since));
        };
    }, [key, open, pinned, paused]);
    return {
        total,
        open,
        mounted,
        pinned,
        paused,
        setHover,
        show: () => {
            setMounted(true);
            setOpen(true);
            setPinned(true);
        },
        hide: () => {
            setOpen(false);
            setPinned(false);
        },
        settle: () => {
            if (!open) setMounted(false);
        },
    };
};

export interface HeroChip {
    icon: string;
    value: number;
    label: string;
}

export const Hero = ({
    kicker,
    title,
    sub,
    quote,
    countdownTo,
    countdownLabel = 'Starts in',
    chips,
    children,
    foldKey,
    foldMs,
    scene,
    phoneBar,
}: {
    /** On phones show only the slim bar: no animation, no exercise card. */
    phoneBar?: boolean;
    kicker: string;
    title: string;
    sub?: string;
    quote?: string;
    art?: 'lifter' | 'runner';
    countdownTo?: string;
    countdownLabel?: string;
    chips?: HeroChip[];
    children?: ReactNode;
    /** Set to fold the banner away after a while; visits are counted per key. */
    foldKey?: string;
    /** How long the banner shows: [first visit, later visits] in ms. Default 60 s, then 20 s. */
    foldMs?: [number, number];
    /** Replaces the default workout reel on the right. */
    scene?: ReactNode | null;
}) => {
    const fold = useFold(foldKey, foldMs?.[0], foldMs?.[1]);
    const ref = useRef<HTMLElement>(null);
    const quotes = useMemo(() => (quote ? [quote, ...QUOTES.day.filter((q) => q !== quote)] : []), [quote]);
    const q = useTypewriter(quotes);
    const words = title.split(' ');
    const narrow = useNarrow();
    if (phoneBar && narrow)
        return (
            <section className="heromini herophone" aria-label={title}>
                <span className="heromini-ico" aria-hidden>
                    <Icon name="flame" size={16} />
                </span>
                <div className="heromini-text">
                    <b>{title}</b>
                    {sub && <span>{sub}</span>}
                </div>
                {countdownTo && <MiniCountdown to={countdownTo} label={countdownLabel} />}
            </section>
        );

    const move = (e: PointerEvent<HTMLElement>) => {
        const el = ref.current;
        if (!el || e.pointerType !== 'mouse') return;
        const r = el.getBoundingClientRect();
        el.style.setProperty('--mx', (((e.clientX - r.left) / r.width - 0.5) * 2).toFixed(3));
        el.style.setProperty('--my', (((e.clientY - r.top) / r.height - 0.5) * 2).toFixed(3));
    };
    const leave = () => {
        ref.current?.style.setProperty('--mx', '0');
        ref.current?.style.setProperty('--my', '0');
    };

    const big = (
        <section className="hero hero2" ref={ref} onPointerMove={move} onPointerLeave={leave}>
            <span className="heroshine" aria-hidden />
            {foldKey && (
                <button className="herohide" aria-label="Hide the banner" title="Hide" onClick={fold.hide}>
                    <Icon name="x" size={15} />
                </button>
            )}
            {foldKey && !fold.pinned && <span className={`herotimer${fold.paused ? ' paused' : ''}`} style={{ '--dur': `${fold.total}ms` } as CSSProperties} aria-hidden />}
            <div className="herotext">
                <div className="kick">{kicker}</div>
                <h2 className="herotitle">
                    {words.map((w, i) => (
                        <span key={`${w}-${i}`} className={i === words.length - 1 ? 'hl' : undefined} style={{ '--i': i } as CSSProperties}>
                            {w}
                        </span>
                    ))}
                </h2>
                {sub && <p className="herosub">{sub}</p>}
                {countdownTo && <Countdown to={countdownTo} label={countdownLabel} />}
                {q.full && (
                    <q className="heroquote" aria-label={q.full}>
                        <span className="herostack" aria-hidden>
                            <span className="ghost">{q.full}</span>
                            <span>
                                {q.shown}
                                <i className={`herocaret${q.typing ? ' on' : ''}`} />
                            </span>
                        </span>
                    </q>
                )}
                {chips && chips.length > 0 && (
                    <div className="herochips">
                        {chips.map((c, i) => (
                            <span key={c.label} className="herochip" style={{ '--i': i } as CSSProperties}>
                                <Icon name={c.icon} size={15} />
                                <b>
                                    <Count to={c.value} />
                                </b>
                                {c.label}
                            </span>
                        ))}
                    </div>
                )}
                {children}
            </div>
            {scene === null ? null : scene ? (
                <div className="heroscene hascard">{scene}</div>
            ) : (
                <div className="heroscene" aria-hidden>
                    <WorkoutReel size={190} />
                </div>
            )}
        </section>
    );
    if (!foldKey) return big;
    return (
        <div className={`herofold${fold.open ? ' open' : ''}`} onMouseEnter={() => fold.setHover(true)} onMouseLeave={() => fold.setHover(false)}>
            <div className="herofold-big" onTransitionEnd={(e) => e.target === e.currentTarget && fold.settle()}>
                <div>{fold.mounted && big}</div>
            </div>
            <div className="herofold-mini" aria-hidden={fold.open}>
                <div>
                    <section className="heromini">
                        <span className="heromini-ico" aria-hidden>
                            <Icon name="flame" size={16} />
                        </span>
                        <div className="heromini-text">
                            <b>{title}</b>
                            {sub && <span>{sub}</span>}
                        </div>
                        {countdownTo && <MiniCountdown to={countdownTo} label={countdownLabel} />}
                        <button className="heromini-btn" tabIndex={fold.open ? -1 : 0} onClick={fold.show} aria-label="Show the banner">
                            <Icon name="eye" size={15} />
                            <span>Show</span>
                        </button>
                    </section>
                </div>
            </div>
        </div>
    );
};

export const heroCss = `
.herophone{margin-bottom:12px}
.herophone .heromini-text b{white-space:normal;line-height:1.25}
.herofold{display:grid}
.herofold-big,.herofold-mini{display:grid;grid-template-rows:0fr;opacity:0;transition:grid-template-rows .6s cubic-bezier(.2,.8,.2,1),opacity .45s ease}
.herofold-big>div,.herofold-mini>div{min-height:0;overflow:hidden}
.herofold.open .herofold-big,.herofold:not(.open) .herofold-mini{grid-template-rows:1fr;opacity:1}
.herofold:not(.open) .herofold-mini{transition-delay:.12s}
.herohide{position:absolute;top:10px;right:10px;z-index:3;width:30px;height:30px;border-radius:50%;border:1px solid rgba(255,255,255,.16);background:rgba(255,255,255,.06);color:#C9D1D9;display:inline-flex;align-items:center;justify-content:center;cursor:pointer;opacity:.65;transition:opacity .2s,background .2s}
.herohide:hover,.herohide:focus-visible{opacity:1;background:rgba(255,255,255,.15)}
.herotimer{position:absolute;left:0;right:0;bottom:0;z-index:2;height:3px;background:linear-gradient(90deg,var(--energy),var(--accent));transform-origin:left;animation:heroTimer var(--dur) linear forwards;opacity:.85;pointer-events:none}
.herotimer.paused{animation-play-state:paused}
@keyframes heroTimer{from{transform:scaleX(1)}to{transform:scaleX(0)}}
.heromini{position:relative;overflow:hidden;display:flex;align-items:center;gap:12px;min-height:52px;padding:8px 10px 8px 12px;margin-bottom:16px;border-radius:14px;background:var(--night);color:#fff}
.heromini::before{content:'';position:absolute;inset:0;pointer-events:none;background:linear-gradient(105deg,transparent 38%,rgba(255,255,255,.07) 50%,transparent 62%);transform:translateX(-110%);animation:heroShine 6s ease-in-out .8s infinite}
.heromini-ico{flex:none;width:32px;height:32px;border-radius:10px;display:inline-flex;align-items:center;justify-content:center;background:rgba(var(--energy-rgb),.16);color:var(--energy)}
.heromini-text{min-width:0;flex:1;display:flex;flex-direction:column}
.heromini-text b{font-size:14.5px;font-style:italic;font-weight:800;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.heromini-text span{font-size:12.5px;color:#AEB7C0;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.heromini-cd{flex:none;display:inline-flex;align-items:baseline;gap:6px;padding:5px 11px;border-radius:999px;background:var(--night3);border:1px solid rgba(255,255,255,.08);font-size:12px;color:#AEB7C0}
.heromini-cd b{color:#fff;font-size:13.5px}
.heromini-cd.due{align-items:center;background:var(--accent);border-color:transparent;color:#fff;font-weight:700}
.heromini-btn{position:relative;flex:none;display:inline-flex;align-items:center;gap:6px;height:32px;padding:0 12px;border-radius:999px;border:1px solid rgba(255,255,255,.18);background:rgba(255,255,255,.06);color:#fff;font:inherit;font-size:13px;font-weight:600;cursor:pointer;transition:background .2s}
.heromini-btn:hover{background:rgba(255,255,255,.15)}
@media (max-width:560px){
 .herohide{top:8px;right:8px;width:26px;height:26px}
 .heromini{gap:8px;padding:7px 8px 7px 12px}
 .heromini-ico,.heromini-text span,.heromini-cd small,.heromini-btn span{display:none}
 .heromini-btn{width:32px;padding:0;justify-content:center}
}
.hero.hero2{isolation:isolate;min-height:210px;align-items:center}
.hero2 .heroshine{position:absolute;inset:0;z-index:0;pointer-events:none;background:linear-gradient(105deg,transparent 38%,rgba(255,255,255,.07) 50%,transparent 62%);transform:translateX(-110%);animation:heroShine 7s ease-in-out 1.2s infinite}
.hero2 .herotext{position:relative;z-index:1;min-width:0;flex:1}
.hero2 .kick{animation:heroIn .5s both}
.herotitle{display:flex;flex-wrap:wrap;column-gap:.26em;margin:6px 0 6px!important}
.herotitle span{display:inline-block;animation:heroWord .75s cubic-bezier(.2,.8,.2,1) both;animation-delay:calc(.1s + var(--i) * .08s)}
.herotitle span.hl{color:var(--energy);text-shadow:0 0 24px rgba(var(--energy-rgb),.45)}
.hero2 .herosub{margin:0;color:#C9D1D9;animation:heroIn .6s .35s both}
.hero2 .heroquote{display:block;margin-top:12px;max-width:560px;color:#E6EDF3;font-style:italic;animation:heroIn .6s .5s both}
.herostack{display:inline-grid}
.herostack>span{grid-area:1/1}
.herostack .ghost{visibility:hidden}
.herocaret{display:inline-block;width:2px;height:1.05em;margin-left:2px;vertical-align:-3px;background:var(--energy);animation:heroBlink 1s steps(1) infinite}
.herocaret.on{animation:none}
.herocd{display:flex;flex-wrap:wrap;align-items:center;gap:10px;margin-top:14px;animation:heroIn .6s .45s both}
.herocdlabel{color:var(--energy-light);font-size:13px;font-weight:650}
.herocdtiles{display:inline-flex;gap:6px}
.herotile{display:flex;flex-direction:column;align-items:center;min-width:48px;padding:6px 8px 5px;border-radius:11px;background:var(--night3);border:1px solid rgba(255,255,255,.08);overflow:hidden}
.herotile b{display:block;font-size:21px;line-height:1.1;color:#fff;animation:heroTick .4s cubic-bezier(.2,.9,.3,1.3)}
.herotile small{font-size:11px;color:#AEB7C0}
.herocd.due{display:inline-flex;padding:7px 12px;border-radius:999px;background:var(--accent);color:#fff;font-weight:700;font-size:13.5px}
.herochips{display:flex;flex-wrap:wrap;gap:8px;margin-top:14px}
.herochip{display:inline-flex;align-items:center;gap:6px;padding:6px 11px;border-radius:999px;background:rgba(255,255,255,.07);border:1px solid rgba(255,255,255,.12);color:#C9D1D9;font-size:13px;animation:heroIn .5s both;animation-delay:calc(.6s + var(--i) * .1s);transition:background .2s,transform .2s}
.herochip:hover{background:rgba(255,255,255,.13);transform:translateY(-2px)}
.herochip svg{color:var(--energy)}
.herochip b{color:#fff;font-size:14px}
.heroscene{position:relative;z-index:1;flex:none;width:210px;height:176px;transform:translate(calc(var(--mx,0) * 12px),calc(var(--my,0) * 9px));transition:transform .3s ease-out}
.herobadge{position:absolute;left:50%;top:50%;width:132px;height:132px;margin:-66px 0 0 -66px;border-radius:50%;background:var(--night3);display:flex;align-items:center;justify-content:center;box-shadow:0 0 0 2px rgba(var(--energy-rgb),.4),0 18px 40px rgba(0,0,0,.35);animation:heroBadge .8s .2s cubic-bezier(.2,.9,.3,1.35) both}
.heropulse{position:absolute;inset:0;border-radius:50%;border:2px solid var(--energy);animation:heroPulse 2.6s ease-out infinite;pointer-events:none}
.heropulse.p2{animation-delay:1.3s}
.herofloat{position:absolute;display:flex;align-items:center;justify-content:center;width:42px;height:42px;border-radius:13px;background:rgba(255,255,255,.08);border:1px solid rgba(255,255,255,.14);color:var(--energy-light);animation:heroFloat 4.6s ease-in-out infinite;transform:translate(calc(var(--mx,0) * -8px),calc(var(--my,0) * -6px))}
.herofloat.a{left:0;top:4px}
.herofloat.b{right:0;top:26px;animation-delay:-1.6s}
.herofloat.c{left:14px;bottom:2px;animation-delay:-3.1s}
.herobars{position:absolute;right:4px;bottom:6px;display:flex;align-items:flex-end;gap:3px;height:34px}
.herobars i{width:5px;height:30%;border-radius:2px;background:var(--energy);opacity:.85;animation:heroBar 1.1s ease-in-out infinite;animation-delay:calc(var(--i) * -.17s)}
.herosprint{position:absolute;bottom:4px;left:-60px;z-index:1;pointer-events:none;opacity:.9;animation:heroSprint 11s linear 1s infinite}
@keyframes heroIn{from{opacity:0;transform:translateY(10px)}to{opacity:1;transform:none}}
@keyframes heroWord{from{opacity:0;transform:translateY(70%) rotate(5deg);filter:blur(4px)}to{opacity:1;transform:none;filter:none}}
@keyframes heroShine{0%{transform:translateX(-110%)}40%,100%{transform:translateX(110%)}}
@keyframes heroBlink{50%{opacity:0}}
@keyframes heroTick{from{transform:translateY(-60%);opacity:0}to{transform:none;opacity:1}}
@keyframes heroBadge{from{opacity:0;transform:scale(.6) rotate(-20deg)}to{opacity:1;transform:none}}
@keyframes heroPulse{0%{transform:scale(1);opacity:.75}100%{transform:scale(1.6);opacity:0}}
@keyframes heroFloat{0%,100%{translate:0 0;rotate:-6deg}50%{translate:0 -11px;rotate:6deg}}
@keyframes heroBar{0%,100%{height:28%}50%{height:100%}}
@keyframes heroSprint{0%{left:-60px}100%{left:calc(100% + 20px)}}
@media (max-width:860px){
 .hero.hero2{min-height:0}
 .heroscene{width:128px;height:128px}
 .herobadge{width:96px;height:96px;margin:-48px 0 0 -48px}
 .herobadge svg{width:70px;height:70px}
 .herofloat{width:32px;height:32px;border-radius:10px}
 .herofloat svg{width:16px;height:16px}
 .herobars{display:none}
 .herotile{min-width:42px;padding:5px 6px 4px}
 .herotile b{font-size:18px}
}
@media (max-width:560px){
 .hero.hero2{align-items:flex-start}
 .heroscene{width:84px;height:84px;margin-top:4px}
 .herofloat{display:none}
 .herobadge{width:80px;height:80px;margin:-40px 0 0 -40px}
 .herobadge svg{width:58px;height:58px}
 .herochip{font-size:12.5px;padding:5px 9px}
}
@media (prefers-reduced-motion:reduce){.heroshine{display:none}.heroscene{transform:none}}
.heroscene{width:200px;height:auto;display:flex;align-items:flex-end;justify-content:center}
@media (max-width:860px){.heroscene{width:150px;height:auto}.heroscene .reel{width:150px!important}}
@media (max-width:560px){.hero.hero2{flex-direction:column;align-items:stretch}.heroscene{width:100%;height:auto;margin:10px 0 0}.heroscene .reel{width:min(250px,72vw)!important;margin:0 auto}}
`;
