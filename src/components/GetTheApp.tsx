// "Get the app" buttons for the published Android app and the iPhone (TestFlight / App Store) link.
// Shown on the About page and in a client's profile; hidden inside the apps themselves.
import { useEffect, useState } from 'react';
import { API_URL } from '../cloud/config';
import { request } from '../cloud/api';
import { appPlatform, isNativeApp } from '../native';
import { Icon } from '../ui';

interface PublicApps {
    android: { version: string; build: number; size: number; url: string } | null;
    ios: { url: string } | null;
}
let cached: Promise<PublicApps | null> | null = null;
const loadApps = () =>
    (cached ??= request<{ apps?: PublicApps | null }>('/api/public', { auth: false, timeout: 8000 })
        .then((r) => r.apps ?? null)
        .catch(() => null));

export const usePublicApps = () => {
    const [a, setA] = useState<PublicApps | null>(null);
    useEffect(() => {
        let on = true;
        void loadApps().then((x) => on && setA(x));
        return () => {
            on = false;
        };
    }, []);
    return a;
};

const isIOS = () => typeof navigator !== 'undefined' && /iPhone|iPad|iPod/.test(navigator.userAgent);
const isAndroid = () => typeof navigator !== 'undefined' && /Android/.test(navigator.userAgent);

export const GetTheApp = ({ compact, title = true }: { compact?: boolean; title?: boolean }) => {
    const apps = usePublicApps();
    if (isNativeApp() || appPlatform() !== 'web' || !apps || (!apps.android && !apps.ios)) return null;
    const showAndroid = !!apps.android && !isIOS();
    const showIos = !!apps.ios && !isAndroid();
    if (!showAndroid && !showIos) return null;
    return (
        <div className={`vinnergetapp${compact ? ' compact' : ''}`}>
            <style>{getAppCss}</style>
            {title && <b>Get the Vinner app</b>}
            <div className="vinnergetbtns">
                {showAndroid && apps.android && (
                    <a className="btn primary" href={`${API_URL || window.location.origin}${apps.android.url}`} rel="noopener">
                        <Icon name="download" size={15} /> Android app
                        <small>
                            {apps.android.version} · {Math.max(1, Math.round(apps.android.size / 1e6))} MB
                        </small>
                    </a>
                )}
                {showIos && apps.ios && (
                    <a className="btn" href={apps.ios.url} target="_blank" rel="noopener noreferrer">
                        <Icon name="external" size={15} /> iPhone app
                    </a>
                )}
            </div>
            {showAndroid && !compact && <small className="vinnergetnote">On Android, allow your browser to install apps when it asks. It opens Vinner full screen, with the same sign-in.</small>}
        </div>
    );
};

const getAppCss = `
.vinnergetapp{display:flex;flex-direction:column;gap:8px;align-items:center;text-align:center}
.vinnergetapp.compact{align-items:flex-start;text-align:left}
.vinnergetapp>b{font-size:14px}
.vinnergetbtns{display:flex;gap:8px;flex-wrap:wrap;justify-content:center}
.vinnergetbtns .btn{gap:6px}
.vinnergetbtns small{font-weight:500;opacity:.75;font-size:11.5px}
.vinnergetnote{font-size:12px;opacity:.75;max-width:360px}
`;
