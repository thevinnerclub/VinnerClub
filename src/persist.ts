// Remember small UI choices (current page, tabs) across a page refresh, per browser tab.
import { useState } from 'react';

export const readSession = <T extends string>(key: string, ok: readonly T[], fallback: T): T => {
    try {
        const v = window.sessionStorage.getItem(key) as T | null;
        if (v && ok.includes(v)) return v;
    } catch {
        /* storage off */
    }
    return fallback;
};
export const writeSession = (key: string, v: string) => {
    try {
        window.sessionStorage.setItem(key, v);
    } catch {
        /* storage off */
    }
};

/** useState that survives a refresh of this tab. */
export const useSessionState = <T extends string>(key: string, ok: readonly T[], init: T | (() => T)) => {
    const [v, setV] = useState<T>(() => readSession(key, ok, typeof init === 'function' ? (init as () => T)() : init));
    const set = (x: T) => {
        setV(x);
        writeSession(key, x);
    };
    return [v, set] as const;
};
