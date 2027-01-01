// The animation card in the banners and on the sign-in page: the exercises of a workout one after another,
// each with a timer ring holding its sets and reps, the muscles it works and a coaching cue.
// No pictures: type, colour and motion only, in the viewer's theme colours.
// Auto-advances; hover or tap pauses; arrows, the progress bars and swipes move between exercises.
// It stops when scrolled away and holds still when the device asks for reduced motion.
import { useEffect, useMemo, useRef, useState, type CSSProperties, type TouchEvent } from 'react';
import { Icon } from '../ui';

export interface CardClip {
    id: string;
    name: string;
    /** Strength, Conditioning... */
    kind?: string;
    muscles?: string;
    /** "3 × 10 · 16 kg" */
    dose?: string;
    cue?: string;
}

const reducedMotion = () => {
    try {
        return (document.documentElement.classList.contains('vinner-nomotion') || window.matchMedia('(prefers-reduced-motion: reduce)').matches);
    } catch {
        return false;
    }
};

const PauseIcon = () => (
    <svg width="14" height="14" viewBox="0 0 24 24" aria-hidden>
        <rect x="6" y="5" width="4" height="14" rx="1.2" fill="currentColor" />
        <rect x="14" y="5" width="4" height="14" rx="1.2" fill="currentColor" />
    </svg>
);
const PlayIcon = ({ size = 14 }: { size?: number }) => (
    <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden>
        <path d="M8 5.2v13.6a1 1 0 0 0 1.5.86l11-6.8a1 1 0 0 0 0-1.72l-11-6.8A1 1 0 0 0 8 5.2z" fill="currentColor" />
    </svg>
);

export const ReelCard = ({
    title,
    subtitle,
    clips,
    interval = 5200,
    className = '',
}: {
    title: string;
    subtitle?: string;
    clips: CardClip[];
    interval?: number;
    className?: string;
}) => {
    const reduce = useMemo(reducedMotion, []);
    const n = clips.length;
    const [i, setI] = useState(0);
    const [dir, setDir] = useState(1);
    const [playing, setPlaying] = useState(!reduce);
    const [hover, setHover] = useState(false);
    const [visible, setVisible] = useState(true);
    const [flash, setFlash] = useState(0);
    const ref = useRef<HTMLDivElement>(null);
    const left = useRef(interval);
    const fresh = useRef(true);
    const touch = useRef<{ x: number; y: number } | null>(null);
    const running = playing && !hover && visible && !reduce && n > 1;

    useEffect(() => {
        const el = ref.current;
        if (!el || !('IntersectionObserver' in window)) return;
        const io = new IntersectionObserver(([e]) => setVisible(!!e?.isIntersecting));
        io.observe(el);
        return () => io.disconnect();
    }, []);

    // A different list (a new session booked): start again from the first exercise
    const sig = clips.map((c) => c.id).join('|');
    useEffect(() => {
        setI(0);
        fresh.current = true;
    }, [sig]);

    const go = (step: number) => {
        if (n < 2) return;
        setDir(step >= 0 ? 1 : -1);
        setI((x) => (x + step + n) % n);
        fresh.current = true;
    };
    const jump = (k: number) => {
        if (k !== i) go(k - i);
    };

    // Auto-advance; a pause keeps the time already spent on the exercise
    useEffect(() => {
        if (fresh.current) {
            left.current = interval;
            fresh.current = false;
        }
        if (!running) return;
        const at = performance.now();
        const t = window.setTimeout(() => go(1), left.current);
        return () => {
            window.clearTimeout(t);
            left.current = Math.max(200, left.current - (performance.now() - at));
        };
    }, [running, i, interval]);

    const toggle = () => {
        if (reduce) return;
        setPlaying((p) => !p);
        setFlash((f) => f + 1);
    };
    const onTouchStart = (e: TouchEvent) => {
        const t = e.touches[0];
        touch.current = t ? { x: t.clientX, y: t.clientY } : null;
    };
    const onTouchEnd = (e: TouchEvent) => {
        const s = touch.current;
        const t = e.changedTouches[0];
        touch.current = null;
        if (!s || !t) return;
        const dx = t.clientX - s.x;
        if (Math.abs(dx) > 40 && Math.abs(dx) > Math.abs(t.clientY - s.y)) {
            e.preventDefault(); // no pause after a swipe
            go(dx < 0 ? 1 : -1);
        }
    };

    if (!n) return null;
    const cur = clips[i % n];
    const next = clips[(i + 1) % n];
    const [sets, load] = (cur.dose ?? '').split(' · ');

    return (
        <div
            ref={ref}
            className={`rcard${running ? '' : ' held'}${className ? ` ${className}` : ''}`}
            style={{ '--dur': `${interval}ms` } as CSSProperties}
            role="group"
            aria-roledescription="carousel"
            aria-label={title}
            onMouseEnter={() => setHover(true)}
            onMouseLeave={() => setHover(false)}
        >
            <div className="rchead">
                <span className="rctitle">
                    <span className={`rcdot${running ? '' : ' off'}`} aria-hidden />
                    <span>
                        <b>{title}</b>
                        {subtitle && <small>{subtitle}</small>}
                    </span>
                </span>
                <span className="rccount" aria-live="polite">
                    {i + 1}
                    <em>/{n}</em>
                </span>
            </div>

            <div className="rcstage" onClick={toggle} onTouchStart={onTouchStart} onTouchEnd={onTouchEnd}>
                <span className="rcglow" aria-hidden />
                {n > 1 && (
                    <span className="rcbars">
                        {clips.map((c, k) => (
                            <button
                                key={`${c.id}-${k}`}
                                className={k < i ? 'done' : k === i ? 'on' : ''}
                                aria-label={`${k + 1}. ${c.name}`}
                                aria-current={k === i || undefined}
                                onClick={(e) => {
                                    e.stopPropagation();
                                    jump(k);
                                }}
                            >
                                <i key={k === i ? `on${i}` : undefined} />
                            </button>
                        ))}
                    </span>
                )}
                {cur.kind && (
                    <span className="rckind" key={`k${i}`}>
                        {cur.kind}
                    </span>
                )}
                <div className="rcfocus" key={`s${i}`} style={{ '--d': dir } as CSSProperties}>
                    <span className="rcdial">
                        <svg viewBox="0 0 100 100" aria-hidden>
                            <circle className="rctrack" cx="50" cy="50" r="44" />
                            <circle className={`rcprog${reduce || n < 2 ? ' full' : ''}`} cx="50" cy="50" r="44" pathLength={100} />
                        </svg>
                        <span className="rccore">
                            {sets ? (
                                <>
                                    <b>{sets}</b>
                                    {load && <small>{load}</small>}
                                </>
                            ) : (
                                <Icon name="dumbbell" size={30} />
                            )}
                        </span>
                    </span>
                </div>
                {running && (
                    <span className="rctempo" aria-hidden>
                        <i />
                        <i />
                        <i />
                        <i />
                    </span>
                )}
                {flash > 0 && (
                    <span className="rcflash" key={`f${flash}`} aria-hidden>
                        {playing ? <PlayIcon size={22} /> : <PauseIcon />}
                    </span>
                )}
            </div>

            <div className="rcinfo" key={`t${i}`}>
                <div className="rcname">{cur.name}</div>
                {cur.muscles && <div className="rcmus">{cur.muscles.split(/\s*,\s*/).filter(Boolean).slice(0, 4).join(' · ')}</div>}
                {cur.cue && <div className="rccue">{cur.cue}</div>}
            </div>

            {n > 1 && (
                <div className="rcctrl">
                    <button className="rcbtn" onClick={() => go(-1)} aria-label="Previous exercise">
                        <Icon name="left" size={15} />
                    </button>
                    {!reduce && (
                        <button className="rcbtn rcplay" onClick={toggle} aria-label={playing ? 'Pause' : 'Play'}>
                            {playing ? <PauseIcon /> : <PlayIcon />}
                        </button>
                    )}
                    <button className="rcbtn" onClick={() => go(1)} aria-label="Next exercise">
                        <Icon name="right" size={15} />
                    </button>
                    <button className="rcnext" onClick={() => go(1)} aria-label={`Next: ${next.name}`}>
                        <span>
                            <small>Next</small>
                            {next.name}
                        </span>
                    </button>
                </div>
            )}
        </div>
    );
};

export const reelCardCss = `
.heroscene.hascard{width:auto;height:auto;display:block;align-self:center;margin:8px 34px 0 0}
.rcard{position:relative;width:272px;padding:12px;border-radius:22px;color:#fff;text-align:left;
 background:linear-gradient(165deg,rgba(255,255,255,.11),rgba(255,255,255,.035) 60%);
 border:1px solid rgba(255,255,255,.14);box-shadow:0 22px 48px rgba(0,0,0,.38),inset 0 1px 0 rgba(255,255,255,.08);
 -webkit-backdrop-filter:blur(10px);backdrop-filter:blur(10px);animation:rcIn .7s cubic-bezier(.2,.8,.2,1) .25s both}
.rcard::before{content:'';position:absolute;inset:-1px;border-radius:inherit;padding:1px;pointer-events:none;
 background:linear-gradient(140deg,rgba(var(--energy-rgb),.85),transparent 40%,transparent 70%,rgba(var(--energy-rgb),.45));
 -webkit-mask:linear-gradient(#000 0 0) content-box,linear-gradient(#000 0 0);-webkit-mask-composite:xor;mask-composite:exclude}
.rchead{display:flex;align-items:center;justify-content:space-between;gap:10px;padding:0 2px 9px}
.rctitle{display:flex;align-items:center;gap:8px;min-width:0}
.rctitle b{display:block;font-size:13px;font-weight:800;line-height:1.2}
.rctitle small{display:block;font-size:11.5px;color:rgba(255,255,255,.72);white-space:nowrap;overflow:hidden;text-overflow:ellipsis;max-width:180px}
.rcdot{flex:none;width:8px;height:8px;border-radius:50%;background:var(--energy);animation:rcPulse 1.6s ease-out infinite}
.rcdot.off{animation:none;background:rgba(255,255,255,.45)}
.rccount{flex:none;font-weight:800;font-size:15px;font-variant-numeric:tabular-nums}
.rccount em{font-style:normal;font-weight:600;font-size:12px;color:rgba(255,255,255,.6)}
.rcstage{position:relative;aspect-ratio:16/11;border-radius:16px;overflow:hidden;isolation:isolate;cursor:pointer;touch-action:pan-y;
 background:radial-gradient(90% 85% at 20% 10%,rgba(var(--energy-rgb),.5),transparent 62%),radial-gradient(80% 80% at 100% 100%,rgba(var(--energy-rgb),.28),transparent 60%),#16111d;
 box-shadow:inset 0 0 0 1px rgba(255,255,255,.08)}
.rcstage::before{content:'';position:absolute;inset:-40px;z-index:0;pointer-events:none;
 background:repeating-linear-gradient(115deg,transparent 0 16px,rgba(255,255,255,.04) 16px 32px);animation:rcDrift 9s linear infinite}
.rcard.held .rcstage::before{animation-play-state:paused}
.rcglow{position:absolute;left:50%;top:55%;z-index:0;width:62%;aspect-ratio:1;border-radius:50%;transform:translate(-50%,-50%);
 background:radial-gradient(closest-side,rgba(var(--energy-rgb),.45),transparent);animation:rcBreathe 3.2s ease-in-out infinite}
.rcard.held .rcglow{animation-play-state:paused}
.rcbars{position:absolute;top:8px;left:9px;right:9px;z-index:3;display:flex;gap:4px}
.rcbars button{flex:1;padding:6px 0;margin:-6px 0;border:0;background:none;cursor:pointer}
.rcbars i{position:relative;display:block;height:3.5px;border-radius:2px;background:rgba(255,255,255,.2);overflow:hidden;transition:background .2s}
.rcbars button:hover i{background:rgba(255,255,255,.36)}
.rcbars .done i{background:var(--energy)}
.rcbars .on i::after{content:'';position:absolute;inset:0;background:var(--energy);transform-origin:left;animation:rcFill var(--dur) linear forwards}
.rcard.held .rcbars .on i::after{animation-play-state:paused}
.rckind{position:absolute;top:20px;left:10px;z-index:3;padding:3px 9px;border-radius:999px;background:rgba(255,255,255,.12);color:#fff;font-size:11.5px;font-weight:700;animation:rcRise .45s cubic-bezier(.2,.8,.2,1) both}
.rcfocus{position:absolute;inset:16px 0 0;z-index:1;display:grid;place-items:center;animation:rcSwap .5s cubic-bezier(.2,.8,.2,1) both}
.rcdial{position:relative;width:min(122px,64%);aspect-ratio:1}
.rcdial svg{position:absolute;inset:0;width:100%;height:100%;transform:rotate(-90deg)}
.rcdial circle{fill:none;stroke-width:6}
.rctrack{stroke:rgba(255,255,255,.13)}
.rcprog{stroke:var(--energy);stroke-linecap:round;stroke-dasharray:100;stroke-dashoffset:100;filter:drop-shadow(0 0 6px rgba(var(--energy-rgb),.7));animation:rcRing var(--dur) linear forwards}
.rcprog.full{animation:none;stroke-dashoffset:0}
.rcard.held .rcprog{animation-play-state:paused}
.rccore{position:absolute;inset:0;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:2px;text-align:center;color:#fff}
.rccore b{font-size:25px;font-weight:850;line-height:1;letter-spacing:-.02em;font-variant-numeric:tabular-nums;white-space:nowrap}
.rccore small{max-width:86%;font-size:11.5px;font-weight:700;color:var(--energy-light);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.rccore svg{color:var(--energy-light)}
.rctempo{position:absolute;right:11px;bottom:10px;z-index:2;display:flex;align-items:flex-end;gap:3px;height:16px}
.rctempo i{width:3px;height:100%;border-radius:2px;background:var(--energy-light);transform-origin:bottom;animation:rcBeat .9s ease-in-out infinite}
.rctempo i:nth-child(2){animation-delay:.15s}.rctempo i:nth-child(3){animation-delay:.3s}.rctempo i:nth-child(4){animation-delay:.45s}
.rcflash{position:absolute;left:50%;top:50%;z-index:4;width:54px;height:54px;margin:-27px 0 0 -27px;border-radius:50%;display:grid;place-items:center;background:rgba(15,12,22,.7);color:#fff;pointer-events:none;animation:rcFlash .7s ease both}
.rcinfo{padding:10px 2px 0;animation:rcRise .5s cubic-bezier(.2,.8,.2,1) both}
.rcname{font-size:17px;font-weight:800;line-height:1.2;letter-spacing:-.01em;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.rcmus{margin-top:2px;font-size:12.5px;font-weight:650;color:var(--energy-light)}
.rccue{margin-top:5px;font-size:12.5px;line-height:1.4;color:rgba(255,255,255,.78);display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden;min-height:2.8em}
.rcctrl{display:flex;align-items:center;gap:6px;margin-top:10px}
.rcbtn{flex:none;width:32px;height:32px;padding:0;margin:0;border-radius:50%;display:grid;place-items:center;border:1px solid rgba(255,255,255,.18);background:rgba(255,255,255,.07);color:#fff;cursor:pointer;transition:background .15s,transform .15s}
.rcbtn:hover{background:rgba(255,255,255,.16)}
.rcbtn:active{transform:scale(.92)}
.rcbtn.rcplay{width:36px;height:36px;border:0;background:var(--energy);color:#fff;box-shadow:0 6px 16px rgba(var(--energy-rgb),.45)}
.rcbtn:focus-visible,.rcnext:focus-visible,.rcbars button:focus-visible{outline:2px solid #fff;outline-offset:2px}
.rcnext{margin-left:auto;min-width:0;display:flex;align-items:center;padding:5px 10px;border-radius:12px;border:0;background:rgba(255,255,255,.07);color:#fff;font:inherit;font-size:12.5px;font-weight:700;cursor:pointer;text-align:left}
.rcnext:hover{background:rgba(255,255,255,.14)}
.rcnext span{min-width:0;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;max-width:110px}
.rcnext small{display:block;font-size:10.5px;font-weight:600;color:rgba(255,255,255,.65);line-height:1.1}
.rcard.rclogin{width:min(360px,100%)}
.rclogin .rctitle small{max-width:240px}
.rclogin .rcnext span{max-width:150px}
@keyframes rcIn{from{opacity:0;transform:translateY(14px) scale(.97)}to{opacity:1;transform:none}}
@keyframes rcSwap{from{opacity:0;transform:translateX(calc(var(--d,1) * 18px)) scale(.92)}to{opacity:1;transform:none}}
@keyframes rcRing{from{stroke-dashoffset:100}to{stroke-dashoffset:0}}
@keyframes rcFill{from{transform:scaleX(0)}to{transform:scaleX(1)}}
@keyframes rcRise{from{opacity:0;transform:translateY(8px)}to{opacity:1;transform:none}}
@keyframes rcBreathe{0%,100%{opacity:.55;transform:translate(-50%,-50%) scale(.9)}50%{opacity:1;transform:translate(-50%,-50%) scale(1.06)}}
@keyframes rcDrift{from{transform:translateX(0)}to{transform:translateX(35px)}}
@keyframes rcBeat{0%,100%{transform:scaleY(.3)}50%{transform:scaleY(1)}}
@keyframes rcFlash{0%{opacity:0;transform:scale(.7)}25%{opacity:1;transform:scale(1)}100%{opacity:0;transform:scale(1.15)}}
@keyframes rcPulse{0%{box-shadow:0 0 0 0 rgba(var(--energy-rgb),.6)}100%{box-shadow:0 0 0 9px rgba(var(--energy-rgb),0)}}
@media (max-width:1100px){.rcard{width:240px}.rccue{-webkit-line-clamp:1;min-height:1.4em}}
@media (max-width:860px){.rcard{width:214px;padding:10px}.rcnext{display:none}.rccue{display:none}.rcname{font-size:15.5px}
 .rcard.rclogin{width:min(420px,100%);margin:0 auto}.rclogin .rcnext{display:flex}.rclogin .rccue{display:-webkit-box}}
@media (max-width:560px){
 .heroscene.hascard{width:100%;margin:12px 0 0}
 .rcard{width:100%;display:grid;grid-template-columns:44% 1fr;grid-template-rows:auto 1fr auto;column-gap:12px;padding:10px}
 .rchead{grid-column:1 / -1}
 .rcstage{grid-row:2 / 4;align-self:start;aspect-ratio:1}
 .rcinfo{padding-top:0}
 .rccue{display:-webkit-box;-webkit-line-clamp:2;min-height:0}
 .rcctrl{margin-top:6px}
 .rcbtn{width:30px;height:30px}.rcbtn.rcplay{width:34px;height:34px}
 .rccore b{font-size:21px}
}
@media (prefers-reduced-motion:reduce){.rcard,.rcfocus,.rcinfo,.rckind,.rcflash,.rcglow,.rcstage::before{animation:none!important}.rcdot{animation:none}}
`;
