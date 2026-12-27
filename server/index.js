// Production server: serves the built app from dist/, the API on /api and call signaling on /signal.
// Usage: npm run build && npm start   (PORT defaults to 8080). Set DATABASE_URL for Neon.
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import zlib from 'node:zlib';
import { attachSignaling } from './signaling.js';
import { backend } from './backend.js';
import { loadEnvFiles } from './env.js';
import { defaultPasswordsInUse, isProduction } from './auth.js';

loadEnvFiles();
const defaults = isProduction(process.env) ? defaultPasswordsInUse(process.env) : [];
if (defaults.length) {
    console.error(`Set ${defaults.join(' and ')}: production does not start with the default passwords.`);
    process.exit(1);
}
const api = backend(process.env);

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', 'dist');
const port = Number(process.env.PORT) || 8080;
const TYPES = {
    '.html': 'text/html; charset=utf-8',
    '.js': 'text/javascript; charset=utf-8',
    '.css': 'text/css; charset=utf-8',
    '.svg': 'image/svg+xml',
    '.png': 'image/png',
    '.jpg': 'image/jpeg',
    '.ico': 'image/x-icon',
    '.json': 'application/json',
    '.webmanifest': 'application/manifest+json',
    '.woff2': 'font/woff2',
    '.gif': 'image/gif',
    '.mp4': 'video/mp4',
    '.webm': 'video/webm',
};

if (!fs.existsSync(path.join(root, 'index.html'))) {
    console.error('dist/ not found. Run "npm run build" first.');
    process.exit(1);
}

// Text files are sent compressed (brotli or gzip), made once per file and kept in memory.
const COMPRESS = new Set(['.html', '.js', '.css', '.svg', '.json', '.webmanifest', '.txt']);
const packs = new Map();
const compressed = (file, st, accept) => {
    const enc = /\bbr\b/.test(accept) ? 'br' : /\bgzip\b/.test(accept) ? 'gzip' : null;
    if (!enc) return null;
    const key = `${file}:${st.mtimeMs}:${enc}`;
    let buf = packs.get(key);
    if (!buf) {
        const raw = fs.readFileSync(file);
        buf =
            enc === 'br'
                ? zlib.brotliCompressSync(raw, { params: { [zlib.constants.BROTLI_PARAM_QUALITY]: 9, [zlib.constants.BROTLI_PARAM_SIZE_HINT]: raw.length } })
                : zlib.gzipSync(raw, { level: 9 });
        packs.set(key, buf);
    }
    return { enc, buf };
};
// Built files have a hash in their name and never change; exercise pictures change rarely; pages always revalidate
const cacheFor = (rel, ext) =>
    ext === '.html' || ext === '.webmanifest' || rel === '/sw.js'
        ? 'no-cache'
        : rel.startsWith('/assets/')
            ? 'public, max-age=31536000, immutable'
            : 'public, max-age=604800, stale-while-revalidate=2592000';

const server = http.createServer((req, res) => {
    if (req.url?.startsWith('/api/')) {
        void api(req, res);
        return;
    }
    // Count what the app's files send (Settings > Usage); video data from calls never passes through here
    res.on('finish', () => {
        const n = Number(res.getHeader('content-length')) || 0;
        if (n && req.method !== 'HEAD') api.usage?.addFiles(n);
    });
    let pathname = '/';
    try {
        pathname = decodeURIComponent(new URL(req.url ?? '/', 'http://localhost').pathname);
    } catch {
        res.writeHead(400).end();
        return;
    }
    if (pathname === '/health') {
        res.writeHead(200, { 'content-type': 'text/plain' }).end('ok');
        return;
    }
    let file = path.join(root, pathname);
    if (file !== root && !file.startsWith(root + path.sep)) {
        res.writeHead(403).end();
        return;
    }
    fs.stat(file, (err, st) => {
        if (err || !st.isFile()) {
            file = path.join(root, 'index.html'); // single-page app fallback
            try {
                st = fs.statSync(file);
            } catch {
                res.writeHead(404).end();
                return;
            }
        }
        const ext = path.extname(file);
        const rel = file.slice(root.length);
        const headers = {
            'content-type': TYPES[ext] ?? 'application/octet-stream',
            'cache-control': cacheFor(rel, ext),
            vary: 'Accept-Encoding',
        };
        const packed = COMPRESS.has(ext) && st.size > 1024 && st.size < 8e6 ? compressed(file, st, String(req.headers['accept-encoding'] ?? '')) : null;
        if (packed) {
            res.writeHead(200, { ...headers, 'content-encoding': packed.enc, 'content-length': packed.buf.length });
            res.end(req.method === 'HEAD' ? undefined : packed.buf);
            return;
        }
        // Videos (and anything else) can be fetched in parts: iPhones won't play a video without this
        const range = /^bytes=(\d*)-(\d*)$/.exec(String(req.headers.range ?? ''));
        if (range && (range[1] || range[2])) {
            let start = range[1] ? Number(range[1]) : Math.max(0, st.size - Number(range[2]));
            let end = range[1] && range[2] ? Math.min(Number(range[2]), st.size - 1) : st.size - 1;
            if (start >= st.size || start > end) {
                res.writeHead(416, { 'content-range': `bytes */${st.size}` }).end();
                return;
            }
            res.writeHead(206, { ...headers, 'accept-ranges': 'bytes', 'content-range': `bytes ${start}-${end}/${st.size}`, 'content-length': end - start + 1 });
            if (req.method === 'HEAD') res.end();
            else fs.createReadStream(file, { start, end }).pipe(res);
            return;
        }
        res.writeHead(200, { ...headers, 'accept-ranges': 'bytes', 'content-length': st.size });
        if (req.method === 'HEAD') res.end();
        else fs.createReadStream(file).pipe(res);
    });
});

attachSignaling(server);
server.listen(port, () => console.log(`Vinner running on http://localhost:${port} (API on /api, video call signaling on /signal)`));
