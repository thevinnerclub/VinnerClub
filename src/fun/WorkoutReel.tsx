// Workout reel: real exercise animations (public/exercises) shown one after another like stories,
// with a crossfade, progress bars and a label. Only the current and next animation are loaded, it pauses
// when scrolled out of view, and it shows a still picture when the device asks for reduced motion.
import { useEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import { ExerciseAnim, preloadAnim, thumbUrl } from '../exerciseMedia';

export interface ReelClip {
    gif: string;
    label: string;
    note?: string;
}

/** Run, jump, floor work, push-ups, stand up, pull-ups, then a power move. */
export const ROUTINE: ReelClip[] = [
    { gif: '39_high_knees', label: 'Run', note: 'High knees' },
    { gif: '23_jump_squat', label: 'Jump', note: 'Jump squats' },
    { gif: '17_mountain_climber', label: 'Mountain climbers' },
    { gif: '09_push_up', label: 'Push-ups' },
    { gif: '12_lunge', label: 'Stand and lunge' },
    { gif: '10_pull_up', label: 'Pull-ups' },
    { gif: '13_kettlebell_swing', label: 'Kettlebell swings' },
];

const reducedMotion = () => {
    try {
        return (document.documentElement.classList.contains('vinner-nomotion') || window.matchMedia('(prefers-reduced-motion: reduce)').matches);
    } catch {
        return false;
    }
};

export const WorkoutReel = ({
    size = 220,
    clips = ROUTINE,
    interval = 3400,
    className = '',
}: {
    size?: number | string;
    clips?: ReelClip[];
    interval?: number;
    className?: string;
}) => {
    const reduce = useMemo(reducedMotion, []);
    const n = clips.length;
    const [i, setI] = useState(0);
    const [prev, setPrev] = useState<number | null>(null);
    const [visible, setVisible] = useState(true);
    const ref = useRef<HTMLDivElement>(null);

    useEffect(() => {
        const el = ref.current;
        if (!el || !('IntersectionObserver' in window)) return;
        const io = new IntersectionObserver(([e]) => setVisible(!!e?.isIntersecting));
        io.observe(el);
        return () => io.disconnect();
    }, []);

    // Next clip
    useEffect(() => {
        if (reduce || !visible || n < 2) return;
        const t = window.setTimeout(() => {
            setPrev(i);
            setI((x) => (x + 1) % n);
        }, interval);
        return () => window.clearTimeout(t);
    }, [i, visible, reduce, n, interval]);

    // Drop the outgoing clip after the crossfade; warm up the one after
    useEffect(() => {
        if (prev === null) return;
        const t = window.setTimeout(() => setPrev(null), 600);
        return () => window.clearTimeout(t);
    }, [prev]);
    useEffect(() => {
        if (reduce || n < 2) return;
        preloadAnim(clips[(i + 1) % n].gif);
    }, [i, reduce, n, clips]);

    if (!n) return null;
    const cur = clips[i];
    return (
        <div
            ref={ref}
            className={`reel${visible ? '' : ' paused'} ${className}`}
            style={{ width: size, '--dur': `${interval}ms` } as CSSProperties}
            aria-hidden
        >
            <div className="reelframe">
                <img className="reelthumb" src={thumbUrl(cur.gif)} alt="" />
                {prev !== null && <ExerciseAnim key={`p${prev}`} className="reelimg out" file={clips[prev].gif} />}
                <ExerciseAnim key={`c${i}`} className="reelimg in" file={cur.gif} still={reduce} />
                {n > 1 && !reduce && (
                    <span className="reelbars">
                        {clips.map((c, k) => (
                            <i key={c.gif} className={k < i ? 'done' : k === i ? 'on' : ''} />
                        ))}
                    </span>
                )}
                <span className="reellabel" key={`l${i}`}>
                    {cur.label}
                    {cur.note && <small>{cur.note}</small>}
                </span>
            </div>
        </div>
    );
};

export const reelCss = `
.reel{position:relative;max-width:100%;flex:none}
.reelframe{position:relative;aspect-ratio:1;border-radius:22px;overflow:hidden;background:#E8ECEF;box-shadow:0 0 0 3px rgba(var(--energy-rgb),.55),0 18px 40px rgba(0,0,0,.35)}
.reelframe img,.reelframe video{position:absolute;inset:0;width:100%;height:100%;object-fit:cover;transform:scale(1.28) translateY(1%)}
.reelimg.in{animation:reelIn .55s cubic-bezier(.2,.8,.2,1) both}
.reelimg.out{animation:reelOut .55s ease both}
.reelbars{position:absolute;top:9px;left:10px;right:10px;z-index:2;display:flex;gap:4px}
.reelbars i{position:relative;flex:1;height:3px;border-radius:2px;background:rgba(20,24,28,.2);overflow:hidden}
.reelbars i.done{background:var(--accent)}
.reelbars i.on::after{content:'';position:absolute;inset:0;background:var(--accent);transform-origin:left;animation:reelFill var(--dur) linear forwards}
.reel.paused .reelbars i.on::after{animation-play-state:paused}
.reellabel{position:absolute;left:10px;bottom:10px;z-index:2;display:inline-flex;align-items:baseline;gap:6px;max-width:calc(100% - 20px);padding:5px 12px;border-radius:999px;background:var(--night);color:#fff;font-weight:800;font-size:13px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;box-shadow:0 6px 16px rgba(0,0,0,.25);animation:pop .35s cubic-bezier(.2,.9,.3,1.4)}
.reellabel small{color:var(--energy-light);font-weight:600;font-size:12px}
@keyframes reelIn{from{opacity:0;transform:scale(1.42) translateY(1%)}to{opacity:1;transform:scale(1.28) translateY(1%)}}
@keyframes reelOut{from{opacity:1}to{opacity:0}}
@keyframes reelFill{from{transform:scaleX(0)}to{transform:scaleX(1)}}
`;
