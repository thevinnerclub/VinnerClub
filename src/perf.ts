// Website performance, measured in each visitor's browser (Settings > Performance). One small report per visit:
// how long the page took to load and to be usable, the biggest paint (LCP), how fast taps respond (INP),
// layout shifts (CLS), and any errors. Sent 30 s after opening or when the tab is hidden, whichever comes first;
// later reports only carry new errors. No names, messages or data from the app are sent.
import { API_URL, DATA_MODE } from './cloud/config';
import { getCloudSession } from './cloud/api';

interface Err { msg: string; src: string }
let started = false;
let sentFirst = false;
let lcp = 0;
let cls = 0;
let inp = 0;
let readyAt = 0;
let apiFails = 0;
let page = 'app';
let errs: Err[] = [];
let errTotal = 0;

const vid = () => {
    try {
        let v = window.localStorage.getItem('vinner-vid');
        if (!v) {
            v = Math.random().toString(36).slice(2, 12);
            window.localStorage.setItem('vinner-vid', v);
        }
        return v;
    } catch {
        return '';
    }
};
const device = () => {
    const w = Math.min(window.screen?.width || window.innerWidth, window.innerWidth || 9999);
    const coarse = window.matchMedia?.('(pointer: coarse)').matches;
    return coarse && w < 700 ? 'phone' : coarse && w < 1200 ? 'tablet' : 'desktop';
};

/** Which page the visitor is on (used to group errors). */
export const setPerfPage = (p: string) => {
    page = p.slice(0, 40);
};
/** The app is ready to use (first signed-in or landing screen drawn). Only the first call counts. */
export const markReady = () => {
    if (!readyAt) readyAt = Math.round(performance.now());
};
/** An API call failed (no answer, or a server error). */
export const noteApiFail = () => {
    apiFails += 1;
};

const send = () => {
    const first = !sentFirst;
    if (!first && !errs.length && !apiFails) return;
    const nav = performance.getEntriesByType?.('navigation')[0] as PerformanceNavigationTiming | undefined;
    const body: Record<string, unknown> = {
        first,
        vid: vid(),
        kind: getCloudSession()?.kind ?? 'guest',
        device: device(),
        page,
        ua: /iPhone|iPad/.test(navigator.userAgent) ? 'iOS' : /Android/.test(navigator.userAgent) ? 'Android' : /Mac/.test(navigator.userAgent) ? 'Mac' : /Windows/.test(navigator.userAgent) ? 'Windows' : 'Other',
        apiFails,
        errors: errs,
    };
    if (first) {
        Object.assign(body, {
            ttfb: nav ? Math.round(nav.responseStart) : undefined,
            load: nav && nav.loadEventEnd > 0 ? Math.round(nav.loadEventEnd) : undefined,
            ready: readyAt || undefined,
            lcp: lcp ? Math.round(lcp) : undefined,
            cls: Math.round(cls * 1000) / 1000,
            inp: inp ? Math.round(inp) : undefined,
        });
    }
    sentFirst = true;
    errs = [];
    apiFails = 0;
    const text = JSON.stringify(body);
    const url = `${API_URL}/api/perf/report`;
    try {
        // text/plain keeps it a simple request (no CORS preflight when the API is on another host)
        if (navigator.sendBeacon?.(url, new Blob([text], { type: 'text/plain' }))) return;
    } catch {
        // fall through
    }
    void fetch(url, { method: 'POST', body: text, headers: { 'content-type': 'text/plain' }, keepalive: true }).catch(() => undefined);
};

const observe = (type: string, cb: (e: PerformanceEntry) => void, extra: Record<string, unknown> = {}) => {
    try {
        new PerformanceObserver((l) => l.getEntries().forEach(cb)).observe({ type, buffered: true, ...extra } as PerformanceObserverInit);
    } catch {
        // not supported in this browser
    }
};

export const startPerf = () => {
    if (started || typeof window === 'undefined' || DATA_MODE === 'local') return;
    started = true;
    observe('largest-contentful-paint', (e) => (lcp = e.startTime));
    observe('layout-shift', (e) => {
        const x = e as PerformanceEntry & { value: number; hadRecentInput: boolean };
        if (!x.hadRecentInput) cls += x.value;
    });
    observe('event', (e) => {
        const x = e as PerformanceEntry & { interactionId?: number };
        if (x.interactionId && e.duration > inp) inp = e.duration;
    }, { durationThreshold: 40 });
    const onErr = (msg: string, src: string) => {
        errTotal += 1;
        if (errTotal > 10) return; // at most 10 per visit
        errs.push({ msg: msg.slice(0, 300), src: src.slice(0, 160) });
    };
    window.addEventListener('error', (e) => {
        if (e.target && e.target !== window) return; // a missing picture etc.
        onErr(String(e.message || 'Error'), `${String(e.filename || '').split('/').pop()}:${e.lineno || 0}`);
    });
    window.addEventListener('unhandledrejection', (e) => {
        const r = e.reason as { message?: string; name?: string } | undefined;
        if (r?.name === 'AbortError') return;
        onErr(`Unhandled: ${String(r?.message ?? r ?? 'promise rejected')}`, '');
    });
    document.addEventListener('visibilitychange', () => document.visibilityState === 'hidden' && send());
    window.addEventListener('pagehide', send);
    window.setTimeout(send, 30000);
    // after the first report, send new errors every 5 minutes
    window.setInterval(() => sentFirst && send(), 5 * 60000);
};
