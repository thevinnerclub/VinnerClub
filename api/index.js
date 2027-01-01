// Vercel serverless function: the whole Vinner API. vercel.json sends /api/* here as ?__path=*.
// Needs DATABASE_URL (Neon) and VINNER_ADMIN_PASSWORD / VINNER_TOKEN_SECRET in the Vercel project settings.
import { backend } from '../server/backend.js';
import { defaultPasswordsInUse, isProduction } from '../server/auth.js';

let api = null;

export default async function handler(req, res) {
    const url = new URL(req.url ?? '/', 'http://localhost');
    const sub = url.searchParams.get('__path');
    if (sub !== null) {
        url.searchParams.delete('__path');
        const q = url.searchParams.toString();
        req.url = `/api/${sub}${q ? `?${q}` : ''}`;
    }
    if (!process.env.DATABASE_URL) {
        res.statusCode = 503;
        res.setHeader('content-type', 'application/json');
        res.end(JSON.stringify({ error: 'DATABASE_URL is not set in the Vercel project.' }));
        return;
    }
    const defaults = isProduction(process.env) ? defaultPasswordsInUse(process.env) : [];
    if (defaults.length) {
        res.statusCode = 503;
        res.setHeader('content-type', 'application/json');
        res.end(JSON.stringify({ error: `Set ${defaults.join(' and ')} in the Vercel project: production does not run with the default passwords.` }));
        return;
    }
    api ??= backend(process.env);
    await api(req, res);
}
