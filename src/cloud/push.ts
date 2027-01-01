// Call alerts (Web Push): this browser asks the server to send it a notification when Navin starts a session.
import { API_URL } from './config';
import { getToken, request } from './api';

const FLAG = 'vinner-push';

export const pushSupported = () =>
    typeof window !== 'undefined' && window.isSecureContext && 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;

/** iPhone and iPad only allow alerts once Vinner is on the Home Screen. */
export const needsHomeScreen = () => {
    if (typeof navigator === 'undefined') return false;
    const ios = /iPhone|iPad|iPod/.test(navigator.userAgent);
    const standalone = (navigator as unknown as { standalone?: boolean }).standalone === true || window.matchMedia?.('(display-mode: standalone)').matches;
    return ios && !standalone;
};

export const pushIsOn = () => {
    try {
        return window.localStorage.getItem(FLAG) === 'on' && typeof Notification !== 'undefined' && Notification.permission === 'granted';
    } catch {
        return false;
    }
};
const setFlag = (on: boolean) => {
    try {
        if (on) window.localStorage.setItem(FLAG, 'on');
        else window.localStorage.removeItem(FLAG);
    } catch {
        // fine
    }
};

const keyBytes = (b64: string): ArrayBuffer => {
    const pad = '='.repeat((4 - (b64.length % 4)) % 4);
    const raw = atob((b64 + pad).replace(/-/g, '+').replace(/_/g, '/'));
    const out = new Uint8Array(new ArrayBuffer(raw.length));
    for (let i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i);
    return out.buffer;
};
const sameKey = (a: ArrayBuffer | null | undefined, b: ArrayBuffer) => {
    if (!a || a.byteLength !== b.byteLength) return false;
    const x = new Uint8Array(a);
    const y = new Uint8Array(b);
    return x.every((v, i) => v === y[i]);
};

const worker = async () => {
    const reg = (await navigator.serviceWorker.getRegistration()) ?? (await navigator.serviceWorker.register(`${import.meta.env.BASE_URL}sw.js`));
    await navigator.serviceWorker.ready;
    return reg;
};

export type PushResult = 'on' | 'unsupported' | 'homescreen' | 'denied' | 'noserver' | 'error';

/** Turn on call alerts. Asks for permission only when `ask` is set (it must come from a tap). */
export async function enablePush(ask = true): Promise<PushResult> {
    if (needsHomeScreen()) return 'homescreen';
    if (!pushSupported()) return 'unsupported';
    let perm = Notification.permission;
    if (perm === 'default' && ask) perm = await Notification.requestPermission();
    if (perm !== 'granted') return 'denied';
    try {
        const { publicKey } = await request<{ publicKey: string | null }>('/api/push/key', { auth: false, timeout: 8000 });
        if (!publicKey) return 'noserver';
        const key = keyBytes(publicKey);
        const reg = await worker();
        let sub = await reg.pushManager.getSubscription();
        if (sub && !sameKey(sub.options.applicationServerKey, key)) {
            await sub.unsubscribe().catch(() => undefined);
            sub = null;
        }
        if (!sub) sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: key });
        await request('/api/push/subscribe', { method: 'POST', body: { subscription: sub.toJSON() } });
        setFlag(true);
        return 'on';
    } catch {
        return 'error';
    }
}

/** Ask the server for a test alert to this person's devices. */
export const testPush = () => request<{ sent: number }>('/api/push/test', { method: 'POST', body: {} });

/** Signing out: this browser stops getting this person's alerts. */
export async function disablePush() {
    const token = getToken(); // read now: signing out clears it
    setFlag(false);
    if (!pushSupported()) return;
    try {
        const reg = await navigator.serviceWorker.getRegistration();
        const sub = await reg?.pushManager.getSubscription();
        if (!sub) return;
        await fetch(`${API_URL}/api/push/unsubscribe`, {
            method: 'POST',
            headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}) },
            body: JSON.stringify({ endpoint: sub.endpoint }),
        }).catch(() => undefined);
        await sub.unsubscribe().catch(() => undefined);
    } catch {
        // nothing to undo
    }
}
