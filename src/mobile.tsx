// Phone helpers: table cell labels (so tables can turn into cards), an "Add to home screen"
// prompt, and a light vibration for taps that matter.
import { useEffect, useState } from 'react';
import { Icon, Logo } from './ui';

/** Short vibration on phones that support it. */
export const buzz = (ms: number | number[] = 12) => {
    try {
        navigator.vibrate?.(ms);
    } catch {
        // not supported
    }
};

/**
 * Copies each table's column headings onto its cells as data-label, so on phones the
 * stylesheet can show every row as a card ("Client: Priya", "Due: 7 Jan").
 */
export const useTableLabels = () => {
    useEffect(() => {
        let raf = 0;
        const label = () => {
            raf = 0;
            document.querySelectorAll('table').forEach((t) => {
                const heads = Array.from(t.querySelectorAll('thead th')).map((th) => (th.textContent ?? '').trim());
                if (!heads.length) return;
                t.querySelectorAll('tbody tr').forEach((tr) => {
                    Array.from(tr.children).forEach((cell, i) => {
                        if (!(cell instanceof HTMLTableCellElement)) return;
                        const want = cell.colSpan > 1 ? '' : heads[i] ?? '';
                        if (want) {
                            if (cell.getAttribute('data-label') !== want) cell.setAttribute('data-label', want);
                        } else if (cell.hasAttribute('data-label')) cell.removeAttribute('data-label');
                    });
                });
            });
        };
        const mo = new MutationObserver(() => {
            if (!raf) raf = requestAnimationFrame(label);
        });
        mo.observe(document.body, { childList: true, subtree: true });
        label();
        return () => {
            mo.disconnect();
            cancelAnimationFrame(raf);
        };
    }, []);
};

interface InstallEvent extends Event {
    prompt: () => Promise<void>;
    userChoice?: Promise<{ outcome: string }>;
}
const DISMISS_KEY = 'vinner-install-dismissed';
const installEvent = () => (window as unknown as { __vinnerInstall?: InstallEvent }).__vinnerInstall ?? null;

/** On phones: offer to add Vinner to the home screen, where it opens full screen like an app. */
export const InstallPrompt = () => {
    const [evt, setEvt] = useState<InstallEvent | null>(installEvent);
    const [hidden, setHidden] = useState(() => {
        try {
            return window.localStorage.getItem(DISMISS_KEY) === '1';
        } catch {
            return false;
        }
    });
    useEffect(() => {
        const f = () => setEvt(installEvent());
        window.addEventListener('vinner-installable', f);
        return () => window.removeEventListener('vinner-installable', f);
    }, []);

    const mq = (q: string) => {
        try {
            return window.matchMedia(q).matches;
        } catch {
            return false;
        }
    };
    const standalone = mq('(display-mode: standalone)') || (navigator as unknown as { standalone?: boolean }).standalone === true;
    const ios = /iphone|ipad|ipod/i.test(navigator.userAgent);
    if (hidden || standalone || !mq('(max-width: 860px)') || (!evt && !ios)) return null;

    const dismiss = () => {
        setHidden(true);
        try {
            window.localStorage.setItem(DISMISS_KEY, '1');
        } catch {
            // private mode
        }
    };
    const install = () => {
        if (!evt) return;
        void evt.prompt();
        void evt.userChoice?.then(() => {
            setEvt(null);
            dismiss();
        });
    };

    return (
        <div className="install" role="note">
            <span className="installicon">
                <Logo size={34} />
            </span>
            <div style={{ minWidth: 0, flex: 1 }}>
                <b>Get the Vinner app</b>
                <small>
                    {evt ? (
                        'Add it to your home screen. It opens full screen, like an app.'
                    ) : (
                        <>
                            Tap <Icon name="share" size={13} /> Share, then <b>Add to Home Screen</b>.
                        </>
                    )}
                </small>
            </div>
            {evt && (
                <button className="btn sm primary" onClick={install}>
                    Install
                </button>
            )}
            <button className="btn sm ghost" aria-label="Dismiss" onClick={dismiss}>
                <Icon name="x" size={16} />
            </button>
        </div>
    );
};
