// Vinner service worker: lets phones install the app, and shows a friendly page when offline.
// Updates still show straight away: the page is always fetched fresh, and built files change name on every update.
const OFFLINE = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Vinner</title><style>body{margin:0;min-height:100vh;display:flex;align-items:center;justify-content:center;background:#14181C;color:#fff;
font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,sans-serif;text-align:center;padding:24px}h1{font-style:italic;font-size:30px;margin:0 0 8px}
p{color:#C9D1D9;max-width:320px;margin:0 auto 20px}button{background:#C2410C;color:#fff;border:0;border-radius:12px;padding:12px 22px;font:inherit;font-weight:700}</style></head>
<body><div><h1>You're offline</h1><p>Vinner needs the internet for live sessions and your plan. Check your connection and try again.</p>
<button onclick="location.reload()">Try again</button></div></body></html>`;

// Caches, so a repeat launch doesn't download the app again:
// - built files (/assets/, names change with every update): from the cache first
// - exercise pictures and icons: from the cache, refreshed in the background
// - exercise animations: videos use the browser's own cache (they are fetched in parts, which a service
//   worker cache can't serve). The old GIF cache is removed on update.
// - the page itself: always from the network, with the last copy (or an offline page) when there is none
// Data (/api) and calls (/signal) are never cached.
const VERSION = 'vinner-v5';
const SHELL = `${VERSION}-shell`;
const MEDIA = `${VERSION}-media`;
const KEEP = [SHELL, MEDIA];

self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (e) =>
    e.waitUntil(
        (async () => {
            for (const k of await caches.keys()) if (!KEEP.includes(k)) await caches.delete(k);
            await self.clients.claim();
        })(),
    ),
);

const offline = () => new Response(OFFLINE, { headers: { 'content-type': 'text/html; charset=utf-8' } });
const ok = (res) => res && res.ok && res.type === 'basic';

const cacheFirst = async (req, name, max) => {
    const c = await caches.open(name);
    const hit = await c.match(req);
    if (hit) return hit;
    const res = await fetch(req);
    if (ok(res)) {
        await c.put(req, res.clone());
        if (max) {
            const keys = await c.keys();
            for (const k of keys.slice(0, Math.max(0, keys.length - max))) await c.delete(k);
        }
    }
    return res;
};
const staleWhileRevalidate = async (e, name) => {
    const c = await caches.open(name);
    const hit = await c.match(e.request);
    const fresh = fetch(e.request)
        .then((res) => {
            if (ok(res)) void c.put(e.request, res.clone());
            return res;
        })
        .catch(() => hit);
    if (hit) {
        e.waitUntil(fresh.then(() => undefined));
        return hit;
    }
    return fresh;
};

self.addEventListener('fetch', (e) => {
    const r = e.request;
    if (r.method !== 'GET') return;
    const url = new URL(r.url);
    if (url.origin !== self.location.origin) return;
    const p = url.pathname;
    if (r.mode === 'navigate') {
        e.respondWith(
            (async () => {
                try {
                    const res = await fetch(r);
                    if (ok(res)) void caches.open(SHELL).then((c) => c.put('/__page', res.clone()));
                    return res;
                } catch {
                    return (await caches.match('/__page')) || offline();
                }
            })(),
        );
        return;
    }
    if (p.startsWith('/api/') || p.startsWith('/signal') || p.startsWith('/src/') || p.startsWith('/@') || p.startsWith('/node_modules/')) return;
    if (p.startsWith('/assets/')) return e.respondWith(cacheFirst(r, SHELL, 0));
    if (p.startsWith('/exercises/thumbs/') || p.startsWith('/icons/')) return e.respondWith(staleWhileRevalidate(e, MEDIA));
});

// Call alerts from the server (Web Push). Shown even when Vinner is closed or the phone is locked.
const IOS = /iPhone|iPad|iPod/.test(self.navigator.userAgent);
self.addEventListener('push', (e) => {
    let d = {};
    try {
        d = e.data ? e.data.json() : {};
    } catch {
        d = { title: 'Vinner', body: e.data ? e.data.text() : '' };
    }
    e.waitUntil(
        (async () => {
            const wins = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
            const open = wins.find((w) => w.visibilityState === 'visible');
            // Vinner is on screen: it rings by itself. (iPhone must always show the alert, or it stops sending them.)
            if (d.type === 'call' && open && !IOS) {
                open.postMessage({ vinner: 'call' });
                return;
            }
            // A session reminder while Vinner is on screen: the app shows its own card
            if (d.type === 'reminder' && open && !IOS) {
                open.postMessage({ vinner: 'reminder', key: d.key || '' });
                return;
            }
            const call = d.type === 'call';
            await self.registration.showNotification(d.title || 'Vinner', {
                body: d.body || '',
                tag: d.tag || 'vinner-call',
                renotify: true,
                requireInteraction: call || d.type === 'security',
                silent: false,
                vibrate: call ? [700, 300, 700, 300, 700, 300, 700, 300, 700] : [200],
                icon: '/icons/icon-192.png',
                badge: '/icons/icon-192.png',
                timestamp: Date.now(),
                data: { url: d.url || '/', call, reminder: d.type === 'reminder' ? d.key || 'x' : '' },
                actions: call ? [{ action: 'join', title: 'Join' }, { action: 'later', title: 'Not now' }] : [],
            });
        })(),
    );
});

// Tapping an alert (or its Join button) brings Vinner to the front, or opens it, ready to join
self.addEventListener('notificationclick', (e) => {
    e.notification.close();
    if (e.action === 'later') return;
    const call = !!(e.notification.data && e.notification.data.call) || e.notification.tag === 'vinner-call';
    const url = (e.notification.data && e.notification.data.url) || (call ? '/?answer=1' : '/');
    e.waitUntil(
        self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((list) => {
            const rem = e.notification.data && e.notification.data.reminder;
            for (const c of list) {
                if ('focus' in c) {
                    if (call) c.postMessage({ vinner: 'answer' });
                    if (rem) c.postMessage({ vinner: 'reminder-open', key: rem });
                    return c.focus();
                }
            }
            return self.clients.openWindow(url);
        }),
    );
});
