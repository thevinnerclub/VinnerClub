// Loads .env and .env.local into process.env for `npm start` (Vite does this itself in development).
// Vinner used to be called Hybrix. Settings are read as VINNER_*; a deployment that still has the old HYBRIX_* name set
// keeps working because this copies it to the VINNER_* name when that one is not set. The only place that knows the old prefix.
export function aliasLegacyEnv(env = process.env) {
    for (const key of Object.keys(env)) {
        if (!key.startsWith('HYBRIX_')) continue;
        const next = 'VINNER_' + key.slice('HYBRIX_'.length);
        if (env[next] === undefined || env[next] === '') env[next] = env[key];
    }
    return env;
}
aliasLegacyEnv(process.env);
import fs from 'node:fs';
import path from 'node:path';

export function loadEnvFiles(dir = process.cwd()) {
    for (const name of ['.env', '.env.local']) {
        const file = path.join(dir, name);
        if (!fs.existsSync(file)) continue;
        for (const line of fs.readFileSync(file, 'utf8').split(/\r?\n/)) {
            const m = /^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)\s*$/.exec(line);
            if (!m || line.trim().startsWith('#')) continue;
            let v = m[2];
            if ((v.startsWith('"') && v.endsWith('"')) || (v.startsWith("'") && v.endsWith("'"))) v = v.slice(1, -1);
            if (process.env[m[1]] === undefined) process.env[m[1]] = v;
        }
    }
    aliasLegacyEnv(process.env);
}
