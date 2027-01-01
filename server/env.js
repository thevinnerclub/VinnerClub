// Loads .env and .env.local into process.env for `npm start` (Vite does this itself in development).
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
}
