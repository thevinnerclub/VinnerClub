// Shared loading pieces: the animated V-logo loader, a button that shows it while busy, and a block for pages
// that fetch on load. Styles live in ui.tsx (.vload, .btn.isbusy, .busyhint, .busyblock, .busyrows).
// Busy buttons stay disabled (no double submit), set aria-busy, and after a few seconds say the server may be waking up.
import { useEffect, useState, useSyncExternalStore, type ButtonHTMLAttributes, type ReactNode } from 'react';
import { getPending, subscribePending } from '../cloud/api';
import { Logo } from '../brand';
import { loadSession } from '../auth';
/** How long before we say the server may be waking up (Neon's free tier sleeps when idle). */
export const SLOW_MS = 4000;
const STAFF_HINT = 'Still working. The server may be waking up, this can take up to 30 seconds.';
const CLIENT_HINT = 'Still loading. Thanks for waiting.';
/** Server talk (waking up) only for Amit and Navin; clients and signed-out visitors get a plain line. */
export const slowHint = () => {
    const k = loadSession()?.kind;
    return k === 'tech' || k === 'admin' ? STAFF_HINT : CLIENT_HINT;
};
/** True once `active` has lasted `ms`. */
export const useSlow = (active: boolean, ms = SLOW_MS) => {
    const [slow, setSlow] = useState(false);
    useEffect(() => {
        if (!active) return setSlow(false);
        const t = window.setTimeout(() => setSlow(true), ms);
        return () => window.clearTimeout(t);
    }, [active, ms]);
    return slow;
};
/** The Vinner V mark with its loading ring. Still (no ring) when the person prefers reduced motion. */
export const VLoader = ({ size = 18, label }: { size?: number; label?: string }) => (
    <span className="vload" style={{ display: 'inline-flex', flex: 'none', lineHeight: 0 }} role={label ? 'status' : undefined} aria-label={label} aria-hidden={label ? undefined : true}>
        <Logo size={size} motion="loop" />
    </span>
);
/** The "still working" line. Renders nothing until `show`. */
export const SlowHint = ({ show }: { show: boolean }) =>
    show ? (
        <span className="busyhint" role="status" style={{ fontSize: 12.5, opacity: 0.8, flexBasis: '100%' }}>
            {slowHint()}
        </span>
    ) : null;
type BusyButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & {
    busy?: boolean;
    /** Replaces the children while busy (leave out icons: the loader takes their place). */
    busyLabel?: ReactNode;
};
/** A button for anything that calls the server. */
export const BusyButton = ({ busy = false, busyLabel, children, disabled, className, onClick, ...rest }: BusyButtonProps) => {
    const slow = useSlow(busy);
    return (
        <>
            <button {...rest} className={`${className ?? ''}${busy ? ' isbusy' : ''}`.trim()} disabled={busy || disabled} aria-busy={busy || undefined} onClick={busy ? undefined : onClick}>
                {busy && <VLoader size={16} />}
                {busy && busyLabel !== undefined ? busyLabel : children}
            </button>
            <SlowHint show={slow} />
        </>
    );
};
/** What a page shows while its first data request is out: the loader, a few grey rows, and the slow hint. */
export const LoadingBlock = ({ label = 'Loading', rows = 3 }: { label?: string; rows?: number }) => {
    const slow = useSlow(true);
    return (
        <div className="busyblock" role="status" aria-busy="true" aria-live="polite">
            <div className="busytop">
                <VLoader size={22} />
                <span>{label}</span>
            </div>
            <div className="busyrows" aria-hidden>
                {Array.from({ length: rows }, (_, i) => (
                    <i key={i} />
                ))}
            </div>
            {slow && <p className="busyhint">{slowHint()}</p>}
        </div>
    );
};
/** The same loader and hint for a small spot (a card head, a list). */
export const InlineLoading = ({ label = 'Loading' }: { label?: string }) => {
    const slow = useSlow(true);
    return (
        <span className="busyinline" role="status" aria-busy="true">
            <VLoader size={16} /> {label}
            {slow && <span className="busyhint"> {slowHint()}</span>}
        </span>
    );
};
/** True once `active` has lasted `delay` ms, then stays true for at least `minShow` ms (no flicker for fast calls). */
const useHeld = (active: boolean, delay: number, minShow: number) => {
    const [on, setOn] = useState(false);
    const [since, setSince] = useState(0);
    useEffect(() => {
        if (active && !on) {
            const t = window.setTimeout(() => (setOn(true), setSince(Date.now())), delay);
            return () => window.clearTimeout(t);
        }
        if (!active && on) {
            const t = window.setTimeout(() => setOn(false), Math.max(0, minShow - (Date.now() - since)));
            return () => window.clearTimeout(t);
        }
    }, [active, on, delay, minShow, since]);
    return on;
};
/** Mounted once. A thin bar across the top for any request in flight, and a small V-loader chip for ones a person is waiting on. */
export const GlobalBusy = () => {
    const p = useSyncExternalStore(subscribePending, getPending);
    const bar = useHeld(p.all > 0, 300, 600);
    const chip = useHeld(p.fg > 0, 300, 700);
    const slow = useSlow(p.fg > 0);
    const [timedOut, setTimedOut] = useState(false);
    useEffect(() => {
        let t = 0;
        const f = () => {
            setTimedOut(true);
            window.clearTimeout(t);
            t = window.setTimeout(() => setTimedOut(false), 8000);
        };
        window.addEventListener('vinner-api-timeout', f);
        return () => (window.removeEventListener('vinner-api-timeout', f), window.clearTimeout(t));
    }, []);
    useEffect(() => {
        if (p.fg > 0) setTimedOut(false);
    }, [p.fg]);
    return (
        <>
            <style>{globalBusyCss}</style>
            {bar && <div className="gbar" role="progressbar" aria-label="Loading" aria-busy="true"><i /></div>}
            {(chip || timedOut) && (
                <div className={`gchip${timedOut && !chip ? ' bad' : ''}`} role="status" aria-live="polite">
                    {timedOut && !chip ? (
                        <span>The server took too long to answer. Please try again in a moment.</span>
                    ) : (
                        <>
                            <VLoader size={22} />
                            <span>{slow ? slowHint() : 'Working…'}</span>
                        </>
                    )}
                </div>
            )}
        </>
    );
};const globalBusyCss = `
.gbar{position:fixed;left:0;right:0;top:0;height:3px;z-index:9999;overflow:hidden;background:color-mix(in srgb,var(--accent,#F97316) 18%,transparent);pointer-events:none}
.gbar i{display:block;height:100%;width:40%;background:linear-gradient(90deg,#FF4A1C,#FFB224);border-radius:0 3px 3px 0;animation:gbarRun 1.3s ease-in-out infinite}
@keyframes gbarRun{0%{transform:translateX(-100%)}100%{transform:translateX(260%)}}
.gchip{position:fixed;left:50%;bottom:calc(16px + env(safe-area-inset-bottom,0px));transform:translateX(-50%);z-index:9999;display:flex;align-items:center;gap:10px;max-width:min(92vw,420px);padding:8px 14px 8px 10px;border-radius:99px;background:#0B1122;color:#E8EDF3;font:13px/1.35 system-ui,sans-serif;box-shadow:0 6px 24px rgba(0,0,0,.35);pointer-events:none}
.gchip.bad{background:#7F1D1D;border-radius:14px;padding:10px 14px}
@media (prefers-reduced-motion:reduce){.gbar i{animation:none;width:100%;opacity:.7}}
.vinner-nomotion .gbar i{animation:none;width:100%;opacity:.7}
`;
/** Full-screen loader for lazy-loaded screens (Suspense fallback). */
export const FullLoader = ({ label = 'Loading', delay = 0 }: { label?: string; delay?: number }) => {
    const slow = useSlow(true);
    const shown = useHeld(true, delay, 0);
    if (delay && !shown) return null;
    return (
        <div role="status" aria-busy="true" aria-live="polite" style={{ position: 'fixed', inset: 0, display: 'grid', placeItems: 'center', background: 'radial-gradient(120% 80% at 50% 38%, #18244A 0%, #0B1122 62%)', color: '#E8EDF3', font: '15px system-ui, sans-serif', textAlign: 'center', padding: 24 }}>
            <div>
                <Logo size={72} motion="loop" title="Vinner" />
                <p style={{ margin: '14px 0 0' }}>{label}</p>
                {slow && <p style={{ margin: '6px auto 0', fontSize: 13.5, maxWidth: 340, color: '#AFBAD0' }}>{slowHint()}</p>}
            </div>
        </div>
    );
};