// Client's workout card on the call screen: every exercise of today's workout (done, now, next), the current
// one with its sets, a big "Set done" button, rest timers, and "Next exercise". Taps go privately to the coach,
// whose screen updates and sends the new state back, so both always see the same thing.
import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { ANIMATION_FILES, ExerciseAnim } from '../exerciseMedia';
import { REST_CHOICES, restLabel, type LiveAction } from '../liveFlow';
import { buzz } from '../mobile';
import { useNow } from '../store';
import { clock, Icon } from '../ui';
import type { CallMeta } from './SignalClient';
import { chime } from './useSpeaking';

const INTRO_MS = 7000;

export const WorkoutFlow = ({
    meta,
    metaAt,
    canAct,
    coach,
    onAct,
    dock = false,
    intro: introOn = true,
}: {
    meta: CallMeta;
    metaAt: number;
    canAct: boolean;
    coach: string;
    onAct: (a: LiveAction) => boolean;
    /** Phone layout: docked under the video instead of floating over it. */
    dock?: boolean;
    /** Pop up each exercise's animation when it starts (Navin's Settings). */
    intro?: boolean;
}) => {
    const now = useNow(250);
    const [open, setOpen] = useState(() => (dock ? false : typeof window.matchMedia === 'function' ? !window.matchMedia('(max-width: 640px)').matches : true));
    const [busyUntil, setBusyUntil] = useState(0);
    const [note, setNote] = useState('');
    const ex = meta.exercise;
    const prog = meta.progress;
    const plan = meta.plan ?? [];
    const restLeft = prog?.restLeft ? Math.max(0, prog.restLeft * 1000 - (now - metaAt)) : 0;
    const restFor = Math.max(meta.restFor ?? 0, Math.ceil((prog?.restLeft ?? 0) || 0)) * 1000 || restLeft;
    const resting = restLeft > 0;
    const done = prog?.done ?? 0;
    const total = prog?.total ?? ex?.sets ?? 0;
    const allSets = total > 0 && done >= total;
    const last = meta.index >= meta.total - 1;
    const busy = now < busyUntil;
    const gif = ex?.gif && ANIMATION_FILES.includes(ex.gif) ? ex.gif : undefined;

    // A buzz and a chime when the rest ends
    const was = useRef(false);
    useEffect(() => {
        if (was.current && !resting) {
            buzz([80, 60, 80]);
            chime();
        }
        was.current = resting;
    }, [resting]);
    useEffect(() => setBusyUntil(0), [metaAt]);
    // A tap on the wrist for the last 3 seconds of a rest
    const secLeft = Math.ceil(restLeft / 1000);
    const tick = useRef(0);
    useEffect(() => {
        if (!resting) {
            tick.current = 0;
            return;
        }
        if (secLeft >= 1 && secLeft <= 3 && secLeft !== tick.current) {
            tick.current = secLeft;
            buzz(25);
        }
    }, [secLeft, resting]);
    const upNext = plan[meta.index + 1]?.name;

    // A new exercise starts: show its animation big for a few seconds (when there is one)
    const introKey = gif && !meta.finished ? `${meta.workout}|${meta.index}|${gif}` : '';
    const autoIntro = useRef(introOn);
    autoIntro.current = introOn;
    const [intro, setIntro] = useState('');
    const shown = useRef('');
    useEffect(() => {
        if (!introKey || shown.current === introKey) return;
        shown.current = introKey;
        if (!autoIntro.current) return;
        setIntro(introKey);
        buzz(20);
    }, [introKey]);
    useEffect(() => {
        if (!intro) return;
        const t = window.setTimeout(() => setIntro(''), INTRO_MS);
        return () => window.clearTimeout(t);
    }, [intro]);
    const showIntro = !!intro && !!introKey && intro.startsWith(introKey);
    const replay = () => setIntro(`${introKey}#${Date.now()}`);

    const act = (a: LiveAction, label: string) => {
        if (!canAct || busy) return;
        buzz(15);
        if (onAct(a)) {
            setBusyUntil(Date.now() + 2500);
            setNote(label);
            window.setTimeout(() => setNote(''), 1800);
        } else setNote(`Can't reach ${coach} right now`);
    };

    if (meta.finished)
        return (
            <section className={`wflow finished${dock ? ' dock' : ''}`} aria-label="Workout">
                <div className="wfdone">
                    <span className="wfdoneic">
                        <Icon name="award" size={26} />
                    </span>
                    <b>All {meta.total} exercises done!</b>
                    <span>Brilliant work. {coach} will wrap up the session.</span>
                </div>
            </section>
        );
    if (!ex) return null;

    return (
        <section className={`wflow${open ? ' open' : ''}${dock ? ' dock' : ''}${resting ? ' resting' : ''}`} aria-label="Your workout">
            <button className="wfhead" onClick={() => setOpen((o) => !o)} aria-expanded={open}>
                <span className="wfk">{meta.workout}</span>
                <span className="wfstep num">
                    Exercise {meta.index + 1} of {meta.total}
                </span>
                <Icon name={open ? 'shrink' : 'expand'} size={14} />
            </button>

            {open && plan.length > 1 && (
                <ol className="wfplan">
                    {plan.map((p, i) => {
                        const st = i < meta.index || (p.sets > 0 && p.done >= p.sets && i !== meta.index) ? 'done' : i === meta.index ? 'now' : 'next';
                        return (
                            <li key={`${p.name}-${i}`} className={st} aria-current={st === 'now' ? 'step' : undefined}>
                                <span className="wfdot">{st === 'done' ? <Icon name="check" size={12} /> : i + 1}</span>
                                <span className="wfname">{p.name}</span>
                                <span className="wfsets num">
                                    {p.done}/{p.sets}
                                </span>
                            </li>
                        );
                    })}
                </ol>
            )}

            <div className="wfnow">
                {gif && (open || dock) && (
                    <button className="wfgif" onClick={replay} aria-label={`Watch how to do ${ex.name}`}>
                        <ExerciseAnim file={gif} />
                        <span className="wfgifplay" aria-hidden>
                            <Icon name="play" size={11} />
                        </span>
                    </button>
                )}
                <div style={{ minWidth: 0, flex: 1 }}>
                    <b className="wfex">{ex.name}</b>
                    <span className="wfplanline num">
                        {ex.sets} × {ex.reps}
                        {ex.load ? ` · ${ex.load}` : ''}
                        {ex.rest ? ` · rest ${ex.rest}` : ''}
                    </span>
                    {ex.today && !allSets && (
                        <span className="wftoday">
                            Next set: <b>{ex.today}</b>
                        </span>
                    )}
                    {total > 0 && total <= 12 && (
                        <span className="wfbars" aria-label={`${done} of ${total} sets done`}>
                            {Array.from({ length: total }, (_, i) => (
                                <i key={i} className={i < done ? 'on' : i === done ? 'cur' : ''} />
                            ))}
                            <em className="num">
                                {done}/{total} sets
                            </em>
                        </span>
                    )}
                </div>
            </div>

            {resting ? (
                <div className="wfrest" role="timer" aria-label={`Rest, ${Math.ceil(restLeft / 1000)} seconds left`}>
                    <svg viewBox="0 0 44 44" className="wfring" aria-hidden>
                        <circle cx="22" cy="22" r="19" className="bg" />
                        <circle cx="22" cy="22" r="19" className="fg" style={{ strokeDashoffset: `${119.4 * (1 - Math.min(1, restLeft / Math.max(restLeft, restFor)))}` }} />
                    </svg>
                    <div className="wfrestt">
                        <span>Rest</span>
                        <b className="num">{clock(restLeft + 999)}</b>
                    </div>
                    <div className="wfrestbtns">
                        <button className="wfbtn ghost" disabled={!canAct || busy} onClick={() => act({ a: 'restAdd', sec: 15 }, '+15 s added')}>
                            +15 s
                        </button>
                        <button className="wfbtn ghost" disabled={!canAct || busy} onClick={() => act({ a: 'restStop' }, 'Rest skipped')}>
                            Skip
                        </button>
                    </div>
                </div>
            ) : (
                <div className="wfacts">
                    {!allSets ? (
                        <button className="wfbtn main" disabled={!canAct || busy} onClick={() => act({ a: 'set' }, `Set ${done + 1} done`)}>
                            <Icon name="check" size={18} /> Set {done + 1} done
                        </button>
                    ) : (
                        <button className="wfbtn main" disabled={!canAct || busy} onClick={() => act({ a: 'next' }, last ? 'Workout finished' : 'Next exercise')}>
                            {last ? (
                                <>
                                    <Icon name="award" size={18} /> Finish workout
                                </>
                            ) : (
                                <>
                                    Next exercise <Icon name="right" size={18} />
                                </>
                            )}
                        </button>
                    )}
                    {open && (
                        <div className="wfrestpick" role="group" aria-label="Start a rest timer">
                            <span>Rest</span>
                            {REST_CHOICES.map((sec) => (
                                <button key={sec} className="wfchip" disabled={!canAct || busy} onClick={() => act({ a: 'rest', sec }, `Rest ${restLabel(sec)}`)}>
                                    {restLabel(sec)}
                                </button>
                            ))}
                        </div>
                    )}
                    {!allSets && open && (
                        <button className="wfskip" disabled={!canAct || busy} onClick={() => act({ a: 'next' }, last ? 'Workout finished' : 'Next exercise')}>
                            {last ? 'Finish workout' : 'Skip to next exercise'} →
                        </button>
                    )}
                </div>
            )}
            {dock && !open && upNext && !resting && (
                <div className="wfupnext">
                    Up next <b>{upNext}</b>
                </div>
            )}
            {showIntro &&
                gif &&
                createPortal(
                    <div className="exintro" role="dialog" aria-label={`Exercise ${meta.index + 1}: ${ex.name}`} onClick={() => setIntro('')}>
                        <div className="exicard" key={intro} onClick={(e) => e.stopPropagation()}>
                            <div className="exitop">
                                <span className="exik">
                                    {meta.index === 0 ? 'First up' : 'Next exercise'} · {meta.index + 1} of {meta.total}
                                </span>
                                <button className="exix" onClick={() => setIntro('')} aria-label="Close">
                                    <Icon name="x" size={16} />
                                </button>
                            </div>
                            <div className="exipic">
                                <ExerciseAnim file={gif} alt={`${ex.name} demonstration`} />
                            </div>
                            <b className="exiname">{ex.name}</b>
                            <span className="exidose num">
                                {ex.sets} × {ex.reps}
                                {ex.load && !/bodyweight/i.test(ex.load) ? ` · ${ex.load}` : ''}
                                {ex.rest ? ` · rest ${ex.rest}` : ''}
                            </span>
                            <button className="exigo" onClick={() => setIntro('')}>
                                Let's go
                            </button>
                            <span className="exibar" aria-hidden>
                                <i style={{ animationDuration: `${INTRO_MS}ms` }} />
                            </span>
                        </div>
                    </div>,
                    document.body,
                )}
            <div className="wfnote" aria-live="polite">
                {note || (!canAct ? `You can log sets once you're connected with ${coach}.` : '')}
            </div>
        </section>
    );
};

export const wflowCss = `
.wflow{position:absolute;z-index:4;left:14px;top:10px;width:min(360px,calc(100% - 28px));max-height:calc(100% - 20px);overflow-y:auto;overscroll-behavior:contain;
 display:flex;flex-direction:column;gap:10px;padding:12px;border-radius:18px;background:rgba(18,22,26,.9);backdrop-filter:blur(10px);-webkit-backdrop-filter:blur(10px);
 border:1px solid rgba(255,255,255,.1);color:#E6EDF3;box-shadow:0 18px 40px -14px rgba(0,0,0,.7);animation:rise .3s both}
.wfhead{display:flex;align-items:center;gap:8px;border:0;background:none;color:inherit;font:inherit;padding:0;cursor:pointer;text-align:left}
.wfk{flex:1;min-width:0;font-size:11px;font-weight:750;letter-spacing:.08em;text-transform:uppercase;color:var(--energy-light);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.wfstep{font-size:12px;color:#AEB7C0}
.wfhead svg{color:#8C959F}
.wfplan{list-style:none;margin:0;padding:0;display:flex;flex-direction:column;gap:3px}
.wfplan li{display:flex;align-items:center;gap:9px;padding:6px 8px;border-radius:10px;font-size:13px;color:#8C959F;transition:background .2s}
.wfplan li.now{background:rgba(var(--accent-rgb),.22);color:#fff;font-weight:650}
.wfplan li.done{color:#C9D1D9}
.wfplan li.done .wfname{text-decoration:line-through;text-decoration-color:rgba(255,255,255,.35)}
.wfdot{flex:none;width:20px;height:20px;border-radius:50%;display:inline-flex;align-items:center;justify-content:center;font-size:11px;font-weight:800;background:#2F363D;color:#AEB7C0}
.wfplan li.now .wfdot{background:var(--accent);color:#fff;box-shadow:0 0 0 0 rgba(var(--accent-rgb),.6);animation:wfPulse 1.8s infinite}
.wfplan li.done .wfdot{background:#3FB950;color:#0D1117}
@keyframes wfPulse{0%{box-shadow:0 0 0 0 rgba(var(--accent-rgb),.6)}70%{box-shadow:0 0 0 7px rgba(var(--accent-rgb),0)}100%{box-shadow:0 0 0 0 rgba(var(--accent-rgb),0)}}
.wfname{flex:1;min-width:0;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.wfsets{font-size:11.5px}
.wfnow{display:flex;gap:10px;align-items:flex-start}
.wfgif{position:relative;flex:none;width:76px;height:76px;padding:0;border:0;border-radius:12px;overflow:hidden;background:#E8ECEF;cursor:pointer}
.wfgif img,.wfgif video{width:100%;height:100%;object-fit:cover;display:block;transform:scale(1.34)}
.wfgifplay{position:absolute;right:4px;bottom:4px;width:20px;height:20px;border-radius:50%;display:grid;place-items:center;background:rgba(15,18,22,.75);color:#fff}
.wfgif:focus-visible{outline:2px solid var(--energy-light);outline-offset:2px}
.exintro{position:fixed;inset:0;z-index:80;display:grid;place-items:center;padding:16px;background:rgba(8,10,12,.55);-webkit-backdrop-filter:blur(4px);backdrop-filter:blur(4px);animation:fade .2s both}
.exicard{position:relative;width:min(360px,100%);display:flex;flex-direction:column;align-items:center;gap:6px;padding:14px 14px 18px;border-radius:22px;overflow:hidden;text-align:center;color:#fff;
 background:linear-gradient(180deg,#1E242A,#14181C);border:1px solid rgba(255,255,255,.1);box-shadow:0 24px 60px rgba(0,0,0,.6);animation:exPop .45s cubic-bezier(.2,.9,.3,1.25) both}
.exitop{display:flex;align-items:center;justify-content:space-between;width:100%;gap:8px}
.exik{font-size:12px;font-weight:750;color:var(--energy-light,#FFB27A)}
.exix{width:30px;height:30px;padding:0;border-radius:50%;border:0;display:grid;place-items:center;background:rgba(255,255,255,.08);color:#fff;cursor:pointer}
.exipic{position:relative;width:100%;aspect-ratio:4/3;margin-top:4px;border-radius:16px;overflow:hidden;background:#E8ECEF}
.exipic img,.exipic video{position:absolute;left:0;top:-17.5%;width:100%;height:auto;aspect-ratio:1;display:block;object-fit:cover}
.exiname{margin-top:8px;font-size:22px;font-weight:850;letter-spacing:-.01em;line-height:1.2}
.exidose{font-size:14px;color:#C9D1D9}
.exigo{margin-top:8px;width:100%;height:48px;border:0;border-radius:14px;background:var(--accent,#C2410C);color:#fff;font:inherit;font-size:16px;font-weight:750;cursor:pointer}
.exibar{position:absolute;left:0;right:0;bottom:0;height:4px;background:rgba(255,255,255,.08)}
.exibar i{position:absolute;inset:0;background:var(--energy,#F97316);transform-origin:left;animation:exBar linear forwards}
@keyframes exPop{from{opacity:0;transform:translateY(18px) scale(.94)}to{opacity:1;transform:none}}
@keyframes exBar{from{transform:scaleX(1)}to{transform:scaleX(0)}}
.wfex{display:block;font-size:18px;color:#fff;line-height:1.2}
.wfplanline{display:block;font-size:12.5px;color:#AEB7C0;margin-top:2px}
.wftoday{display:block;font-size:12.5px;margin-top:3px}
.wftoday b{color:#3FB950}
.wfbars{display:flex;align-items:center;gap:4px;margin-top:7px}
.wfbars i{flex:1;max-width:26px;height:7px;border-radius:4px;background:#3D454D;transition:background .3s}
.wfbars i.on{background:#3FB950}
.wfbars i.cur{background:rgba(var(--energy-rgb),.55);animation:pulse 1.6s infinite}
.wfbars em{font-style:normal;margin-left:6px;font-size:12px;color:#C9D1D9;white-space:nowrap}
.wfacts{display:flex;flex-direction:column;gap:8px}
.wfbtn{display:inline-flex;align-items:center;justify-content:center;gap:8px;height:46px;padding:0 16px;border-radius:14px;border:0;font:inherit;font-size:15.5px;font-weight:750;cursor:pointer;transition:transform .1s,opacity .2s,background .2s}
.wfbtn.main{width:100%;background:var(--accent);color:#fff;box-shadow:0 8px 20px -8px rgba(var(--accent-rgb),.8)}
.wfbtn.ghost{height:36px;font-size:13.5px;background:#2F363D;color:#fff}
.wfbtn:not(:disabled):active{transform:scale(.97)}
.wfbtn:disabled,.wfchip:disabled,.wfskip:disabled{opacity:.45;cursor:default}
.wfrestpick{display:flex;align-items:center;gap:6px;flex-wrap:wrap;font-size:12px;color:#AEB7C0}
.wfchip{height:30px;padding:0 11px;border-radius:999px;border:1px solid rgba(255,255,255,.16);background:transparent;color:#fff;font:inherit;font-size:12.5px;font-weight:650;cursor:pointer}
.wfchip:not(:disabled):hover{border-color:var(--energy);color:var(--energy-light)}
.wfskip{align-self:flex-start;border:0;background:none;padding:0;color:#AEB7C0;font:inherit;font-size:12.5px;cursor:pointer;text-decoration:underline}
.wfrest{display:flex;align-items:center;gap:12px;padding:10px 12px;border-radius:14px;background:rgba(var(--accent-rgb),.2);border:1px solid rgba(var(--energy-rgb),.35);animation:pop .3s}
.wfring{flex:none;width:58px;height:58px;transform:rotate(-90deg)}
.wfring circle{fill:none;stroke-width:4.5}
.wfring .bg{stroke:rgba(255,255,255,.14)}
.wfring .fg{stroke:var(--energy);stroke-linecap:round;stroke-dasharray:119.4;transition:stroke-dashoffset .25s linear}
.wfrestt{flex:1;display:flex;flex-direction:column}
.wfrestt span{font-size:11px;font-weight:750;letter-spacing:.08em;text-transform:uppercase;color:var(--energy-light)}
.wfrestt b{font-size:28px;line-height:1.1;color:#fff}
.wfrestbtns{display:flex;flex-direction:column;gap:6px}
.wfnote{min-height:15px;font-size:12px;color:#AEB7C0}
.wflow.finished{align-items:center;text-align:center}
.wfdone{display:flex;flex-direction:column;align-items:center;gap:6px;padding:8px 4px}
.wfdone b{font-size:18px;color:#fff}
.wfdone span{font-size:13px;color:#C9D1D9}
.wfdoneic{width:52px;height:52px;border-radius:50%;display:inline-flex;align-items:center;justify-content:center;background:#3FB950;color:#0D1117;animation:pop .5s cubic-bezier(.2,.9,.3,1.4)}
@media (max-width:640px){
 .wflow{left:8px;right:8px;top:6px;width:auto;max-height:62%;padding:10px;gap:8px;border-radius:16px}
 .wfex{font-size:16px}
 .wfbtn{height:48px}
 .wfrest{padding:8px 10px}
 .wfring{width:50px;height:50px}
 .wfrestt b{font-size:24px}
}
`;
