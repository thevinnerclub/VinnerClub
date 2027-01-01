// Guest visit beacon: tells the server which public page a signed-out visitor opened.
// Sent once per route change, only when signed out, skipped when the browser says Do Not Track. Errors are ignored.
import { useEffect, useRef } from 'react';
import { request } from './cloud/api';

/** Maps the address to a fixed set of pages. Never includes a join code or token. */
export const visitPage = (hash: string): 'about' | 'plans' | 'login' | 'join' | 'other' => {
    const h = hash.toLowerCase();
    if (h === '' || h === '#' || h === '#about') return 'about';
    if (h === '#plans') return 'plans';
    if (h === '#login' || h.startsWith('#reset=') || h.startsWith('#session/')) return 'login';
    if (/^#join(\/|$)/.test(h)) return 'join';
    return 'other';
};

/** Call in a component that is shown to signed-out visitors. `active` is false when signed in or not in cloud mode. */
export const useVisitBeacon = (active: boolean) => {
    const last = useRef('');
    useEffect(() => {
        if (!active) {
            last.current = '';
            return;
        }
        if (navigator.doNotTrack === '1') return;
        const send = () => {
            const page = visitPage(window.location.hash);
            if (page === last.current) return;
            last.current = page;
            void request('/api/visit', { method: 'POST', body: { page }, auth: false, timeout: 5000 }).catch(() => undefined);
        };
        send();
        window.addEventListener('hashchange', send);
        window.addEventListener('popstate', send);
        return () => {
            window.removeEventListener('hashchange', send);
            window.removeEventListener('popstate', send);
        };
    }, [active]);
};
