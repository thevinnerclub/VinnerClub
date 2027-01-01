// Database helper.
//   npm run db:setup    create the tables (also done automatically when the server starts)
//   npm run db:check    connect and show what is stored
//   npm run db:backup   save everything to backups/vinner-<date>.json (same format as the app's import)
//   npm run db:access   mark existing clients without an `access` field as verified (idempotent)
//   npm run db:reset-password -- <admin|tech>   remove a password changed in the app, so the env password works again
// Reads DATABASE_URL from .env.local / .env. Without it, uses the local file data/Vinner-db.json.
import fs from 'node:fs';
import path from 'node:path';
import { loadEnvFiles } from '../server/env.js';
import { COLLECTIONS, SETTINGS } from '../server/records.js';
import { openStore } from '../server/store.js';

loadEnvFiles();
const cmd = process.argv[2] ?? 'check';
const where = process.env.DATABASE_URL ? new URL(process.env.DATABASE_URL).hostname : 'data/Vinner-db.json (no DATABASE_URL set)';
console.log(`Database: ${where}`);
const store = await openStore(process.env);
try {
    if (cmd === 'setup') console.log('Tables and indexes are ready: hx_records, hx_meta, hx_audit and the call tables.');
    if (cmd === 'reset-password') {
        const who = process.argv[3];
        if (who !== 'admin' && who !== 'tech') throw new Error('Usage: npm run db:reset-password -- <admin|tech>');
        await store.setMeta(`pw_${who}`, ''); // an empty value means no override: the env password applies again
        await store.audit('cli', 'password_override_removed', { role: who });
        console.log(`The ${who} password saved in the app is removed. The ${who === 'admin' ? 'VINNER_ADMIN_PASSWORD' : 'VINNER_TECH_PASSWORD'} value works again.`);
    }
    if (cmd === 'access') {
        // Existing clients keep working: stamp the ones without `access` as verified. Safe to run again.
        const live = (await store.listKind('clients')).filter((r) => !r.deleted && r.data);
        const todo = live.filter((r) => !r.data.access);
        const at = new Date().toISOString();
        if (todo.length) await store.putMany(todo.map((r) => ({ kind: 'clients', id: r.id, data: { ...r.data, access: { status: 'verified', how: 'existing', at, by: 'migration' } }, deleted: false })), 'migration');
        console.log(`Clients: ${live.length}  stamped verified: ${todo.length}  already had access: ${live.length - todo.length}`);
    }
    const all = await store.all();
    const byKind = {};
    for (const r of all) byKind[r.kind] = (byKind[r.kind] ?? 0) + 1;
    console.log(`Records: ${all.length}  revision: ${await store.rev()}`);
    for (const [k, n] of Object.entries(byKind)) console.log(`  ${k.padEnd(10)} ${n}`);
    if (!all.length) console.log('Empty. Sign in to the app as the admin to choose what to start with.');
    if (cmd === 'check' && typeof store.query === 'function') {
        const rows = async (text) => (await store.query(text)).rows;
        console.log('Rows per table:');
        for (const t of ['hx_records', 'hx_meta', 'hx_audit', 'hx_sig_members', 'hx_sig_peers', 'hx_sig_state', 'hx_sig_inbox', 'hx_sig_invites']) {
            console.log(`  ${t.padEnd(16)} ${(await rows(`select count(*)::int as n from ${t}`))[0].n}`);
        }
        console.log('Indexes:');
        for (const x of await rows("select indexname from pg_indexes where schemaname = current_schema() and tablename like 'VINNER\_%' order by tablename, indexname")) console.log(`  ${x.indexname}`);
        console.log('Activity log rows by action (last 30 days):');
        const acts = await rows("select action, count(*)::int as n from hx_audit where at >= now() - interval '30 days' group by action order by n desc, action");
        if (!acts.length) console.log('  none');
        for (const x of acts) console.log(`  ${x.action.padEnd(24)} ${x.n}`);
    }
    if (cmd === 'backup') {
        const state = Object.fromEntries(COLLECTIONS.map((k) => [k, []]));
        for (const r of all) {
            if (r.kind === 'settings') {
                if (r.id === 'version') state.version = r.data?.value;
                else if (SETTINGS.includes(r.id)) state[r.id] = r.data;
            } else state[r.kind]?.push(r.data);
        }
        fs.mkdirSync('backups', { recursive: true });
        const file = path.join('backups', `vinner-${new Date().toISOString().slice(0, 19).replace(/[:T]/g, '-')}.json`);
        fs.writeFileSync(file, JSON.stringify({ exportedAt: new Date().toISOString(), state }, null, 1));
        console.log(`Backup saved to ${file}`);
    }
} catch (e) {
    console.error('Failed:', e.message);
    process.exitCode = 1;
} finally {
    await store.close();
}
