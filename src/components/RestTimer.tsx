// Floating rest countdown between sets, with a ring, +/-15 seconds and Skip.
import { useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { useNow } from '../store';
import { clock } from '../ui';

export const RestBar = ({
    until,
    total,
    next,
    onAdd,
    onSkip,
    onDone,
}: {
    until: number;
    total: number;
    next?: string;
    onAdd: (seconds: number) => void;
    onSkip: () => void;
    onDone: () => void;
}) => {
    const now = useNow(250);
    const left = Math.max(0, until - now);
    const fired = useRef(false);
    useEffect(() => {
        fired.current = false;
    }, [until]);
    useEffect(() => {
        if (left <= 0 && !fired.current) {
            fired.current = true;
            onDone();
        }
    }, [left, onDone]);
    const R = 19;
    const C = 2 * Math.PI * R;
    const frac = total > 0 ? Math.min(1, left / total) : 0;
    return createPortal(
        <div className="restbar" role="timer" aria-label={`Rest, ${Math.ceil(left / 1000)} seconds left`}>
            <span className="restring">
                <svg width="46" height="46" viewBox="0 0 46 46" aria-hidden>
                    <circle cx="23" cy="23" r={R} fill="none" stroke="rgba(255,255,255,.15)" strokeWidth="4" />
                    <circle
                        cx="23"
                        cy="23"
                        r={R}
                        fill="none"
                        style={{ stroke: 'var(--energy)' }}
                        strokeWidth="4"
                        strokeLinecap="round"
                        strokeDasharray={C}
                        strokeDashoffset={C * (1 - frac)}
                    />
                </svg>
                <b className="num">{clock(left + 999)}</b>
            </span>
            <span className="restinfo">
                <small>Rest</small>
                {next && <span>Next: {next}</span>}
            </span>
            <button className="restbtn" aria-label="15 seconds less" onClick={() => onAdd(-15)}>
                −15
            </button>
            <button className="restbtn" aria-label="15 seconds more" onClick={() => onAdd(15)}>
                +15
            </button>
            <button className="restbtn skip" onClick={onSkip}>
                Skip
            </button>
        </div>,
        document.body,
    );
};
