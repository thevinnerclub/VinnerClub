// "Session crushed" celebration shown to the trainer when a session or class ends.
import { useEffect, useRef } from 'react';
import type { Celebration } from '../store';
import { Confetti, Lifter } from './Anim';
import { QUOTES, useQuote } from './quotes';

export const Celebrate = ({ c, onClose }: { c: Celebration; onClose: () => void }) => {
    const quote = useQuote(QUOTES.done);
    const close = useRef(onClose);
    close.current = onClose;

    useEffect(() => {
        const t = window.setTimeout(() => close.current(), 10000);
        const onKey = (e: KeyboardEvent) => {
            if (e.key === 'Escape') close.current();
        };
        window.addEventListener('keydown', onKey);
        return () => {
            window.clearTimeout(t);
            window.removeEventListener('keydown', onKey);
        };
    }, []);

    return (
        <div className="celeb" role="dialog" aria-label={c.title} onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
            <Confetti />
            <div className="celebcard">
                <div className="celebart">
                    <Lifter size={86} tone="#fff" />
                </div>
                <h2>{c.title}</h2>
                {c.subtitle && <p className="muted" style={{ margin: '4px 0 0' }}>{c.subtitle}</p>}
                <div className="celebstats">
                    {c.stats.map((s) => (
                        <div key={s.label}>
                            <b>{s.value}</b>
                            <span>{s.label}</span>
                        </div>
                    ))}
                </div>
                <p className="celebquote">"{quote}"</p>
                <button className="btn primary" onClick={onClose} autoFocus>
                    Back to work
                </button>
            </div>
        </div>
    );
};
