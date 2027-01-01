// Inside the Vinner phone apps (Android / iPhone web view). The apps load this same website; Capacitor adds
// window.Capacitor and "VinnerApp/x.y" to the user agent. Web downloads don't work in a web view, so files
// (PDFs, logos, posts, backups) are handed to the phone's share sheet instead: save, WhatsApp, email…
interface CapPlugins {
    Filesystem?: { writeFile: (o: { path: string; data: string; directory: string; recursive?: boolean }) => Promise<{ uri: string }> };
    Share?: { share: (o: { title?: string; text?: string; files?: string[]; dialogTitle?: string }) => Promise<unknown> };
}
interface CapWindow {
    Capacitor?: { isNativePlatform?: () => boolean; getPlatform?: () => string; Plugins?: CapPlugins };
    vinnerNative?: { saveFile: (blob: Blob, name: string, text?: string) => Promise<boolean> };
}
const w = () => (typeof window === 'undefined' ? ({} as CapWindow) : (window as unknown as CapWindow));

export const isNativeApp = () => !!w().Capacitor?.isNativePlatform?.() || (typeof navigator !== 'undefined' && /(?:Vinner|Hybrix)App\//.test(navigator.userAgent));
export const appPlatform = (): 'android' | 'ios' | 'web' => {
    const p = w().Capacitor?.getPlatform?.();
    if (p === 'android' || p === 'ios') return p;
    if (typeof navigator !== 'undefined' && /(?:Vinner|Hybrix)App\/[^(]*\((android|ios)\)/.test(navigator.userAgent)) return /\(ios\)/.test(navigator.userAgent) ? 'ios' : 'android';
    return 'web';
};

const toBase64 = (blob: Blob) =>
    new Promise<string>((res, rej) => {
        const r = new FileReader();
        r.onload = () => res(String(r.result).split(',')[1] ?? '');
        r.onerror = () => rej(r.error);
        r.readAsDataURL(blob);
    });

/** Save a file in the app: write it to the app's cache and open the share sheet. False if not possible. */
export const nativeSaveFile = async (blob: Blob, name: string, text?: string) => {
    const P = w().Capacitor?.Plugins;
    if (!P?.Filesystem || !P.Share) return false;
    const safe = name.replace(/[^\w.-]+/g, '-');
    const { uri } = await P.Filesystem.writeFile({ path: safe, data: await toBase64(blob), directory: 'CACHE', recursive: true });
    await P.Share.share({ title: safe, text, files: [uri], dialogTitle: 'Save or send' });
    return true;
};

/** Called once at start: marks the page and lets downloads go through the share sheet. */
export const installNativeHooks = () => {
    if (!isNativeApp()) return;
    document.documentElement.classList.add('hx-app', `hx-app-${appPlatform()}`);
    w().vinnerNative = { saveFile: nativeSaveFile };
};

/** For download code: true when the app handled it. */
export const saveInApp = async (blob: Blob, name: string, text?: string) => {
    const h = w().vinnerNative;
    if (!h) return false;
    try {
        return await h.saveFile(blob, name, text);
    } catch {
        return false;
    }
};
