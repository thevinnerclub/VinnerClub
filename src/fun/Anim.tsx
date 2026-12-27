// Animated sport figures (pure SVG + CSS, styles in fun/theme.ts).
import { useMemo, type CSSProperties } from 'react';

interface FigureProps {
    size?: number;
    tone?: string;
    accent?: string;
}

/** A runner with swinging arms and legs, speed lines and a moving track. */
export const Runner = ({ size = 72, tone = 'currentColor', accent = 'var(--energy)' }: FigureProps) => (
    <svg className="anim-runner" width={size} height={size} viewBox="0 0 64 64" fill="none" stroke={tone} strokeWidth={4} strokeLinecap="round" strokeLinejoin="round" aria-hidden>
        <g className="ar-speed" style={{ stroke: accent }} strokeWidth={2.5}>
            <path d="M3 22h8M1 30h7M5 38h6" />
        </g>
        <path className="ar-ground" d="M6 61h52" style={{ stroke: accent }} strokeWidth={2.5} />
        <g className="ar-body">
            <g className="ar-leg b">
                <path d="M31 36l-1 11-6 7" />
            </g>
            <g className="ar-arm b">
                <path d="M35 21l-2 9 6 3" />
            </g>
            <path d="M36 19l-5 17" />
            <circle cx="39" cy="11" r="5.5" fill={tone} stroke="none" />
            <g className="ar-leg a">
                <path d="M31 36l3 11-2 9" />
            </g>
            <g className="ar-arm a">
                <path d="M35 21l-2 9 6 3" />
            </g>
        </g>
    </svg>
);

/** A lifter pressing a dumbbell bar overhead. */
export const Lifter = ({ size = 96, tone = 'currentColor', accent = 'var(--energy)' }: FigureProps) => (
    <svg className="anim-lifter" width={size} height={size} viewBox="0 0 64 64" fill="none" stroke={tone} strokeWidth={3.5} strokeLinecap="round" strokeLinejoin="round" aria-hidden>
        <ellipse cx="32" cy="61" rx="13" ry="1.8" fill={tone} opacity={0.22} stroke="none" />
        <circle cx="32" cy="14" r="5" fill={tone} stroke="none" />
        <path d="M32 20v20M22 26h20M32 40l-6 9 1 9M32 40l6 9-1 9" />
        <g className="al-arms">
            <path d="M22 26V16M42 26V16" vectorEffect="non-scaling-stroke" />
        </g>
        <g className="al-bar">
            <path d="M15 16h34" />
            <rect x="9" y="10" width="7" height="12" rx="2" style={{ fill: accent }} stroke="none" />
            <rect x="48" y="10" width="7" height="12" rx="2" style={{ fill: accent }} stroke="none" />
        </g>
        <g className="al-spark" style={{ stroke: accent }} strokeWidth={2}>
            <path d="M4 4l3 3M60 4l-3 3M24 6l-2-3M40 6l2-3" />
        </g>
    </svg>
);

/** A dumbbell that flips while loading. */
export const DumbbellSpin = ({ size = 28, tone = 'currentColor' }: { size?: number; tone?: string }) => (
    <svg className="anim-dbspin" width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={tone} strokeWidth={2.2} strokeLinecap="round" aria-hidden>
        <path d="M6.5 6.5v11M17.5 6.5v11M3.5 9v6M20.5 9v6M6.5 12h11" />
    </svg>
);

const COLORS = ['var(--energy)', 'var(--accent)', '#FACC15', '#22C55E', '#3B82F6', '#14181C', 'var(--energy-light)'];

/** Falling confetti over the whole screen. */
export const Confetti = ({ count = 42 }: { count?: number }) => {
    const pieces = useMemo(
        () =>
            Array.from({ length: count }, (_, i) => ({
                left: (i * 37 + (i % 7) * 3) % 100,
                delay: (i % 14) * 0.07,
                dur: 2.2 + (i % 5) * 0.4,
                color: COLORS[i % COLORS.length],
                rot: (i * 47) % 360,
                w: 6 + (i % 3) * 2,
            })),
        [count],
    );
    return (
        <div className="confetti" aria-hidden>
            {pieces.map((p, i) => (
                <span
                    key={i}
                    style={
                        {
                            left: `${p.left}%`,
                            background: p.color,
                            width: p.w,
                            height: p.w * 1.6,
                            animationDelay: `${p.delay}s`,
                            animationDuration: `${p.dur}s`,
                            '--r': `${p.rot}deg`,
                        } as CSSProperties
                    }
                />
            ))}
        </div>
    );
};
