// The Vinner mark: a slanted V on a hexagon plate (like a hex dumbbell). Its right arm is a rising orange
// stroke, a tick for every win. Original artwork, drawn from simple shapes; no fonts or third-party art.
// The same shapes are in index.html (boot screen), the logo kit (src/brandKit.js), the PDFs and the app icons.
import { useId } from 'react';

export const BRAND = {
    night: '#0B1122',
    plateTop: '#22325F',
    plateBottom: '#0A0F1F',
    boltFrom: '#FF4A1C',
    boltTo: '#FFB224',
} as const;

const HEX = 'M59 32 45.5 55.38H18.5L5 32 18.5 8.62H45.5Z';
const RING = 'M63.5 32 47.75 59.28H16.25L0.5 32 16.25 4.72H47.75Z';
const LEFT = 'M14 17H23.5L36.6 47H27.4Z';
const BOLT = 'M41.5 15H51L36.6 47H27.4Z';
const SKEW = 'matrix(1 0 -0.176 1 5.632 0)';

type Motion = 'intro' | 'loop' | 'both';

/** The mark. `motion`: 'intro' builds it once, 'loop' runs the loading ring, 'both' builds then loops. */
export const Logo = ({ size = 28, motion, title }: { size?: number; motion?: Motion; title?: string }) => {
    const id = useId().replace(/[^a-zA-Z0-9]/g, '');
    const cls = `hxl${motion === 'intro' || motion === 'both' ? ' intro' : ''}${motion === 'loop' || motion === 'both' ? ' loop' : ''}`;
    return (
        <svg className={cls} width={size} height={size} viewBox="0 0 64 64" role={title ? 'img' : undefined} aria-label={title} aria-hidden={title ? undefined : true}>
            {motion && <style>{logoMotionCss}</style>}
            <defs>
                <linearGradient id={`p${id}`} x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0" stopColor={BRAND.plateTop} />
                    <stop offset="1" stopColor={BRAND.plateBottom} />
                </linearGradient>
                <linearGradient id={`b${id}`} x1="28" y1="48" x2="50" y2="12" gradientUnits="userSpaceOnUse">
                    <stop offset="0" stopColor={BRAND.boltFrom} />
                    <stop offset="1" stopColor={BRAND.boltTo} />
                </linearGradient>
                <linearGradient id={`w${id}`} x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0" stopColor="#FFFFFF" />
                    <stop offset="1" stopColor="#D3DCEE" />
                </linearGradient>
                <clipPath id={`c${id}`}>
                    <path d={BOLT} />
                </clipPath>
            </defs>
            {motion && <path className="hx-ring" d={RING} pathLength={100} fill="none" stroke={`url(#b${id})`} strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" />}
            <g className="hx-plate">
                <path d={HEX} fill={`url(#p${id})`} stroke={`url(#p${id})`} strokeWidth="5" strokeLinejoin="round" />
                <path className="hx-edge" d={HEX} pathLength={100} fill="none" stroke="#FFFFFF" strokeOpacity=".1" strokeWidth="1.1" strokeLinejoin="round" />
            </g>
            <g transform={SKEW}>
                <path className="hx-bar hx-b1" d={LEFT} fill={`url(#w${id})`} stroke={`url(#w${id})`} strokeWidth="1.4" strokeLinejoin="round" />
                <g className="hx-bolt">
                    <path d={BOLT} fill="none" stroke={BRAND.night} strokeWidth="3.2" strokeLinejoin="round" />
                    <path d={BOLT} fill={`url(#b${id})`} stroke={`url(#b${id})`} strokeWidth="1.2" strokeLinejoin="round" />
                    {motion && (
                        <g clipPath={`url(#c${id})`}>
                            <path className="hx-shine" d="M14 50 26 12H31L19 50Z" fill="#FFFFFF" />
                        </g>
                    )}
                </g>
            </g>
        </svg>
    );
};

/** Big animated logo with the word "Vinner" rising in letter by letter. */
export const BrandIntro = ({ size = 92, replay = true, tag = 'Strength · Conditioning · Hybrid' }: { size?: number; replay?: boolean; tag?: string }) => (
    <div className={`hxbrand${replay ? ' play' : ''}`}>
        <style>{brandIntroCss}</style>
        <Logo size={size} motion={replay ? 'both' : 'loop'} />
        <div className="hxword" aria-label="Vinner">
            {'Vinner'.split('').map((ch, i) => (
                <span key={i} aria-hidden style={{ animationDelay: `${0.78 + i * 0.05}s` }}>
                    {ch}
                </span>
            ))}
        </div>
        {tag && <div className="hxtag">{tag}</div>}
    </div>
);

// Builds in about 1.2 s: plate pops in, the edge draws, the white arm rises, the orange arm shoots up and shines.
// Then the loading ring runs around the plate. Everything ends in the normal logo, so "no motion" just shows it.
export const logoMotionCss = `
.hxl{overflow:visible}
.hxl .hx-plate{transform-box:view-box;transform-origin:32px 32px}
.hxl .hx-bar{transform-box:fill-box;transform-origin:50% 100%}
.hxl .hx-bolt{transform-box:fill-box;transform-origin:20% 100%}
.hxl .hx-shine{opacity:0}
.hxl .hx-ring{opacity:0;stroke-dasharray:15 85}
.hxl.intro .hx-plate{animation:hxlPop .55s cubic-bezier(.3,1.45,.5,1) both}
.hxl.intro .hx-edge{stroke-dasharray:100;animation:hxlDraw .9s .1s ease-out both}
.hxl.intro .hx-b1{animation:hxlRise .45s .3s cubic-bezier(.2,1.35,.4,1) both}
.hxl.intro .hx-bolt{animation:hxlSwipe .38s .68s cubic-bezier(.7,0,.2,1) both}
.hxl.intro .hx-shine{animation:hxlShine .7s 1.02s ease-in-out both}
.hxl.loop .hx-ring{animation:hxlRingIn .35s both,hxlOrbit 1.25s linear infinite}
.hxl.loop .hx-shine{animation:hxlShineLoop 2.6s 1s ease-in-out infinite}
.hxl.intro.loop .hx-ring{animation:hxlRingIn .35s 1.15s both,hxlOrbit 1.25s 1.15s linear infinite}
.hxl.intro.loop .hx-shine{animation:hxlShine .7s 1.02s ease-in-out both,hxlShineLoop 2.6s 2.4s ease-in-out infinite}
@keyframes hxlPop{from{transform:scale(.35) rotate(-40deg);opacity:0}}
@keyframes hxlDraw{from{stroke-dashoffset:100;stroke-opacity:.6}}
@keyframes hxlRise{from{transform:scaleY(0)}}
@keyframes hxlSwipe{from{transform:scale(.1);opacity:0}}
@keyframes hxlShine{0%{transform:translateX(0);opacity:0}25%{opacity:.85}100%{transform:translateX(36px);opacity:0}}
@keyframes hxlShineLoop{0%{transform:translateX(0);opacity:0}8%{opacity:.75}28%{transform:translateX(36px);opacity:0}100%{transform:translateX(36px);opacity:0}}
@keyframes hxlRingIn{from{opacity:0}to{opacity:1}}
@keyframes hxlOrbit{from{stroke-dashoffset:0}to{stroke-dashoffset:-100}}
.hx-nomotion .hxl *{animation:none!important}
.hx-nomotion .hxl .hx-ring{opacity:0}
@media (prefers-reduced-motion:reduce){.hxl *{animation:none!important}.hxl .hx-ring{opacity:0}}
`;

export const brandIntroCss = `
.hxbrand{display:flex;flex-direction:column;align-items:center;gap:12px}
.hxword{display:flex;font-size:42px;font-weight:850;font-style:italic;letter-spacing:-.035em;line-height:1;color:#fff}
.hxword span{display:inline-block}
.hxword span:last-child{background:linear-gradient(90deg,${BRAND.boltFrom},${BRAND.boltTo});-webkit-background-clip:text;background-clip:text;color:transparent;padding-right:.08em}
.hxbrand.play .hxword span{animation:hxwIn .55s cubic-bezier(.2,1.25,.4,1) both}
.hxtag{font-size:11px;font-weight:700;letter-spacing:.3em;text-transform:uppercase;color:#8FA0C4}
.hxbrand.play .hxtag{animation:hxtIn .6s 1.15s ease-out both}
@keyframes hxwIn{from{transform:translateY(70%) skewX(-8deg);opacity:0;filter:blur(5px)}}
@keyframes hxtIn{from{opacity:0;letter-spacing:.6em}}
.hx-nomotion .hxbrand *{animation:none!important}
@media (prefers-reduced-motion:reduce){.hxbrand *{animation:none!important}}
`;
