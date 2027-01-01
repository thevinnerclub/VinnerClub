import './legacyStorage';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App';
import { installNativeHooks } from './native';

// Inside the Vinner phone apps: mark the page and send downloads to the share sheet
installNativeHooks();

// Keep the browser's "install app" offer so the app can show its own Add to home screen button
window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    (window as unknown as { __vinnerInstall?: Event }).__vinnerInstall = e;
    window.dispatchEvent(new Event('vinner-installable'));
});

// Lets phones install Vinner as an app, and receive call alerts (https or localhost only)
if ('serviceWorker' in navigator && window.isSecureContext) {
    window.addEventListener('load', () => {
        navigator.serviceWorker.register(`${import.meta.env.BASE_URL}sw.js`).catch(() => undefined);
    });
}

createRoot(document.getElementById('root')!).render(
    <StrictMode>
        <App />
    </StrictMode>,
);
