// Welcome on the first open of a tab: the Vinner mark builds itself (plate, H, bolt, shine), the name
// rises in, then a loading ring runs around the plate. If the boot screen already played the intro (slow
// load), it just keeps the ring going so nothing restarts. Tap to skip.
import { useEffect, useRef, useState } from 'react';
import { BrandIntro } from '../brand';
import { QUOTES, useQuote } from './quotes';

export const Splash = ({ onDone }: { onDone: () => void }) => {
    const quote = useQuote(QUOTES.loading);
    const [out, setOut] = useState(false);
    const done = useRef(onDone);
    done.current = onDone;
    // The page has been up long enough that the boot screen showed the intro already
    const [replay] = useState(() => typeof performance === 'undefined' || performance.now() < 900);

    useEffect(() => {
        const reduce = document.documentElement.classList.contains('vinner-nomotion') || window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
        const show = reduce ? 150 : replay ? 1750 : 700;
        const t1 = window.setTimeout(() => setOut(true), show);
        const t2 = window.setTimeout(() => done.current(), show + 350);
        return () => {
            window.clearTimeout(t1);
            window.clearTimeout(t2);
        };
    }, [replay]);

    const skip = () => {
        setOut(true);
        window.setTimeout(() => done.current(), 300);
    };

    return (
        <div className={`splash vinnersplash${out ? ' out' : ''}`} role="status" aria-label="Loading Vinner" onClick={skip}>
            <style>{splashCss}</style>
            <BrandIntro size={96} replay={replay} />
            <p className={replay ? 'play' : ''}>{quote}</p>
        </div>
    );
};

const splashCss = `
.vinnersplash{background:radial-gradient(120% 80% at 50% 38%,#18244A 0%,#0B1122 62%)!important;gap:22px}
.vinnersplash p{color:#AFBAD0;font-size:14px;max-width:320px}
.vinnersplash p.play{animation:vinnertIn .6s 1.3s ease-out both}
.vinnersplash.out{transition:opacity .35s ease,transform .35s ease;transform:scale(1.04)}
.vinner-nomotion .vinnersplash p{animation:none}
`;
