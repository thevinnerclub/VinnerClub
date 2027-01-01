// Put the app's starting data (coach profile, exercise library, workout templates, membership plans, settings) into the database.
//   npm run db:seed            only when the database is empty (safe to run again)
//   npm run db:seed -- --force  add any starting record that is missing; never overwrites or deletes existing ones
// Reads DATABASE_URL from .env.local / .env (or the environment).
import os from 'node:os';
import path from 'node:path';
import fs from 'node:fs';
import { pathToFileURL } from 'node:url';
import { build } from 'esbuild';
import { loadEnvFiles } from '../server/env.js';
import { stateToRecords } from '../server/records.js';
import { openStore } from '../server/store.js';

loadEnvFiles();
const force = process.argv.includes('--force');
const out = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'vinner-seed-')), 'seed.mjs');
await build({
    stdin: { contents: "export { buildSeed } from './src/data.ts';", resolveDir: process.cwd(), loader: 'ts' },
    bundle: true,
    format: 'esm',
    platform: 'node',
    outfile: out,
    logLevel: 'error',
    define: { 'import.meta.env': '{}' },
});
const { buildSeed } = await import(pathToFileURL(out).href);
const records = stateToRecords(buildSeed());
console.log(`Database: ${process.env.DATABASE_URL ? new URL(process.env.DATABASE_URL).hostname : 'data/Vinner-db.json (no DATABASE_URL set)'}`);
const store = await openStore(process.env);
try {
    const have = await store.all();
    const known = new Set(have.map((r) => `${r.kind}/${r.id}`));
    const todo = records.filter((r) => !known.has(`${r.kind}/${r.id}`));
    if (have.length && !force) console.log(`Already has ${have.length} records. Nothing to do (use --force to add missing starting records).`);
    else if (!todo.length) console.log('All starting records are already there.');
    else {
        const rev = await store.putMany(todo, 'seed');
        await store.audit('seed', 'seed', { records: todo.length });
        console.log(`Added ${todo.length} starting records (revision ${rev}).`);
    }
    const kinds = {};
    for (const r of await store.all()) kinds[r.kind] = (kinds[r.kind] ?? 0) + 1;
    console.log(kinds);
} catch (e) {
    console.error('Failed:', e.message);
    process.exitCode = 1;
} finally {
    await store.close();
    fs.rmSync(path.dirname(out), { recursive: true, force: true });
}
