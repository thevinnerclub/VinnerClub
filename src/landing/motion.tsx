// Scroll-reveal and count-up animations for the About page. Both show the final state
// straight away when the device asks for reduced motion or the browser lacks IntersectionObserver.
import { useEffect, useRef, useState, type CSSProperties } from 'react';

const reduced = () => {
    try {
        return (document.documentElement.classList.contains('vinner-nomotion') || window.matchMedia('(prefers-reduced-motion: reduce)').matches);
    } catch {
        return false;
    }
};

/** Fades and lifts every [data-reveal] element inside .lp into view as it scrolls in. */
export const useReveal = () => {
    useEffect(() => {
        const els = Array.from(document.querySelectorAll<HTMLElement>('.lp [data-reveal]'));
        if (reduced() || !('IntersectionObserver' in window)) {
            els.forEach((e) => e.classList.add('in'));
            return;
        }
        const io = new IntersectionObserver(
            (entries) =>
                entries.forEach((e) => {
                    if (e.isIntersecting) {
                        e.target.classList.add('in');
                        io.unobserve(e.target);
                    }
                }),
            { threshold: 0.12, rootMargin: '0px 0px -40px 0px' },
        );
        els.forEach((e) => io.observe(e));
        return () => io.disconnect();
    }, []);
};

/** Stagger delay for a revealed element. */
export const delay = (s: number) => ({ '--d': `${s}s` }) as CSSProperties;

/** A number that counts up from 0 when it scrolls into view. */
export const Count = ({ to, suffix = '' }: { to: number; suffix?: string }) => {
    const ref = useRef<HTMLSpanElement>(null);
    const [v, setV] = useState(0);
    useEffect(() => {
        const el = ref.current;
        if (!el) return;
        if (reduced() || !('IntersectionObserver' in window)) {
            setV(to);
            return;
        }
        let raf = 0;
        const io = new IntersectionObserver(
            ([e]) => {
                if (!e?.isIntersecting) return;
                io.disconnect();
                const t0 = performance.now();
                const step = (now: number) => {
                    const p = Math.min(1, (now - t0) / 1400);
                    setV(Math.round(to * (1 - Math.pow(1 - p, 3))));
                    if (p < 1) raf = requestAnimationFrame(step);
                };
                raf = requestAnimationFrame(step);
            },
            { threshold: 0.4 },
        );
        io.observe(el);
        return () => {
            io.disconnect();
            cancelAnimationFrame(raf);
        };
    }, [to]);
    return (
        <span ref={ref} className="num">
            {v.toLocaleString('en-IN')}
            {suffix}
        </span>
    );
};
