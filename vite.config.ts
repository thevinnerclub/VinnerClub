import { defineConfig, loadEnv, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import basicSsl from '@vitejs/plugin-basic-ssl';
import { attachSignaling } from './server/signaling.js';
import { backend } from './server/backend.js';

// In-app video calls: the WebRTC signaling socket runs inside the dev and preview servers at /signal,
// and the API (/api) runs there too, so `npm run dev` is all you need locally.
const server = (env: Record<string, string>): Plugin => {
    let api: ReturnType<typeof backend> | null = null;
    const getApi = () => (api ??= backend(env));
    return {
        name: 'hybrix-server',
        configureServer(s) {
            if (s.httpServer) attachSignaling(s.httpServer);
            s.middlewares.use((req, res, next) => (req.url?.startsWith('/api/') ? void getApi()(req, res, next) : next()));
        },
        configurePreviewServer(s) {
            if (s.httpServer) attachSignaling(s.httpServer);
            s.middlewares.use((req, res, next) => (req.url?.startsWith('/api/') ? void getApi()(req, res, next) : next()));
        },
    };
};

// HTTPS=1 (npm run dev:lan) serves over https on your network, because phones only allow
// camera and microphone on secure pages.
const https = process.env.HTTPS === '1';

export default defineConfig(({ mode }) => {
    // .env / .env.local values (DATABASE_URL, HYBRIX_*) for the API, without exposing them to the browser
    const env = { ...loadEnv(mode, process.cwd(), ''), ...process.env } as Record<string, string>;
    return {
        plugins: [react(), server(env), ...(https ? [basicSsl()] : [])],
        // Shown on the admin's System page
        define: {
            __HYBRIX_VERSION__: JSON.stringify(process.env.npm_package_version || 'dev'),
            __HYBRIX_BUILT__: JSON.stringify(new Date().toISOString()),
        },
        // allowedHosts: a free Cloudflare test link (npm run dev:tunnel) gives phones a real certificate,
        // which call alerts need (the Wi-Fi address's test certificate isn't accepted for them)
        server: { port: 5173, host: https ? true : undefined, allowedHosts: ['.trycloudflare.com'] },
        build: {
            target: 'es2020',
            chunkSizeWarningLimit: 700,
            rollupOptions: {
                output: {
                    // Libraries in their own files: they rarely change, so browsers keep them between updates
                    manualChunks(id: string) {
                        if (!id.includes('node_modules')) return undefined;
                        if (/recharts|react-smooth|react-transition-group|victory-vendor|d3-|decimal\.js|lodash|eventemitter3|fast-equals|tiny-invariant/.test(id)) return 'charts';
                        if (/node_modules\/(react|react-dom|scheduler)\//.test(id)) return 'react';
                        return undefined;
                    },
                },
            },
        },
    };
});
