// Storage for the API. With DATABASE_URL set it uses Postgres (Neon); otherwise a JSON file in data/, so
// the backend works on a laptop before any database exists.
import fs from 'node:fs';
import path from 'node:path';
import { clientOf } from './records.js';

export const SCHEMA = `
create sequence if not exists hx_rev_seq;
create table if not exists hx_records (
    kind        text        not null,
    id          text        not null,
    client_id   text,
    data        jsonb,
    deleted     boolean     not null default false,
    rev         bigint      not null,
    created_rev bigint      not null,
    updated_at  timestamptz not null default now(),
    updated_by  text,
    primary key (kind, id)
);
create index if not exists hx_records_rev_idx on hx_records (rev);
create index if not exists hx_records_client_idx on hx_records (client_id);
create index if not exists hx_records_kind_live_idx on hx_records (kind) where not deleted;
create index if not exists hx_records_updated_idx on hx_records (updated_at);
create index if not exists hx_records_by_idx on hx_records (updated_by, updated_at);
create table if not exists hx_meta (
    key   text primary key,
    value text not null
);
create table if not exists hx_audit (
    id     bigserial   primary key,
    at     timestamptz not null default now(),
    actor  text,
    action text        not null,
    detail jsonb
);
create index if not exists hx_audit_at_idx on hx_audit (at desc);
create index if not exists hx_audit_action_at_idx on hx_audit (action, at desc);
create index if not exists hx_audit_actor_at_idx on hx_audit (actor, at desc);
create table if not exists hx_visits (
    id      bigserial   primary key,
    at      timestamptz not null default now(),
    page    text,
    browser text,
    os      text,
    kind    text,
    iph     text
);
create index if not exists hx_visits_at_idx on hx_visits (at);
create table if not exists hx_sig_members (
    room    text        not null,
    peer_id text        not null,
    role    text        not null,
    name    text,
    seen_at timestamptz not null default now(),
    primary key (room, peer_id)
);
create table if not exists hx_sig_peers (
    peer_id text primary key,
    who     text,
    seen_at timestamptz not null default now()
);
alter table hx_sig_peers add column if not exists key_hash text;
create table if not exists hx_sig_state (
    room       text primary key,
    live       boolean     not null,
    started_at bigint,
    ends_at    bigint,
    ended_at   bigint,
    updated_at timestamptz not null default now()
);
create table if not exists hx_sig_watch (
    room    text not null,
    peer_id text not null,
    primary key (room, peer_id)
);
create table if not exists hx_sig_admitted (
    room    text not null,
    peer_id text not null,
    primary key (room, peer_id)
);
create table if not exists hx_sig_inbox (
    id      bigserial   primary key,
    peer_id text        not null,
    msg     jsonb       not null,
    at      timestamptz not null default now()
);
create index if not exists hx_sig_inbox_peer_idx on hx_sig_inbox (peer_id, id);
create index if not exists hx_sig_inbox_at_idx on hx_sig_inbox (at);
create table if not exists hx_sig_invites (
    code       text primary key,
    doc        jsonb       not null,
    updated_at timestamptz not null default now()
);
`;

const num = (v) => Number(v) || 0;

/** Neon connection strings may carry options node-postgres doesn't take; ssl is set below instead. */
export const cleanUrl = (url) => {
    try {
        const u = new URL(url);
        u.searchParams.delete('channel_binding');
        u.searchParams.delete('sslmode');
        return u.toString();
    } catch {
        return url;
    }
};

export async function pgStore(url) {
    let pg;
    try {
        pg = (await import('pg')).default;
    } catch {
        throw new Error('The "pg" package is missing. Run npm install.');
    }
    const local = /@(localhost|127\.0\.0\.1)(:|\/)/.test(url);
    const pool = new pg.Pool({ connectionString: cleanUrl(url), ssl: local ? false : { rejectUnauthorized: true }, max: Number(process.env.PG_POOL_MAX) || 5, idleTimeoutMillis: 30000 });
    pool.on('error', (e) => console.error('[vinner] database connection error:', e.message));
    await pool.query(SCHEMA);
    const host = (() => {
        try {
            return new URL(url).hostname;
        } catch {
            return '';
        }
    })();
    let lastPurge = 0; // the year-old audit purge runs at most once an hour per instance
    let lastVisitPurge = 0;
    const row = (r) => ({ kind: r.kind, id: r.id, client_id: r.client_id, data: r.data, deleted: r.deleted, rev: num(r.rev) });
    return {
        kind: host.includes('neon.tech') ? 'neon' : 'postgres',
        async rev() {
            const r = await pool.query('select coalesce(max(rev), 0) as rev from hx_records');
            return num(r.rows[0].rev);
        },
        async count() {
            const r = await pool.query('select count(*)::int as n from hx_records where not deleted');
            return r.rows[0].n;
        },
        async all() {
            const r = await pool.query('select kind, id, client_id, data, deleted, rev from hx_records where not deleted order by created_rev');
            return r.rows.map(row);
        },
        async since(rev, limit = 5000) {
            // Also re-send rows touched in the last 15 s: a slow transaction can commit a lower rev after a faster one.
            const r = await pool.query(
                "select kind, id, client_id, data, deleted, rev from hx_records where rev > $1 or (rev > $1 - 500 and updated_at > now() - interval '15 seconds') order by rev limit $2",
                [rev, limit],
            );
            return r.rows.map(row);
        },
        async listKind(kind) {
            const r = await pool.query('select kind, id, client_id, data, deleted, rev from hx_records where kind = $1 and not deleted order by created_rev', [kind]);
            return r.rows.map(row);
        },
        async get(kind, id) {
            const r = await pool.query('select kind, id, client_id, data, deleted, rev from hx_records where kind = $1 and id = $2', [kind, id]);
            return r.rows[0] ? row(r.rows[0]) : null;
        },
        /** Insert or update many records in one transaction. Each gets a new rev. */
        async putMany(list, by) {
            const seen = new Map();
            for (const r of list) seen.set(`${r.kind}/${r.id}`, r);
            const rows = [...seen.values()].map((r) => ({ kind: r.kind, id: r.id, client_id: clientOf(r.kind, r.id, r.data), data: r.deleted ? null : r.data, deleted: !!r.deleted }));
            if (!rows.length) return this.rev();
            const c = await pool.connect();
            let max = 0;
            try {
                await c.query('begin');
                for (let i = 0; i < rows.length; i += 400) {
                    const r = await c.query(
                        `insert into hx_records (kind, id, client_id, data, deleted, rev, created_rev, updated_at, updated_by)
                         select v.kind, v.id, v.client_id, v.data, v.deleted, v.rev, v.rev, now(), $2
                         from (select x.*, nextval('hx_rev_seq') as rev
                               from jsonb_to_recordset($1::jsonb) as x(kind text, id text, client_id text, data jsonb, deleted boolean)) v
                         on conflict (kind, id) do update set client_id = coalesce(excluded.client_id, hx_records.client_id), data = excluded.data, deleted = excluded.deleted,
                             rev = excluded.rev, updated_at = excluded.updated_at, updated_by = excluded.updated_by
                         returning rev`,
                        [JSON.stringify(rows.slice(i, i + 400)), by ?? null],
                    );
                    for (const x of r.rows) max = Math.max(max, num(x.rev));
                }
                await c.query('commit');
            } catch (e) {
                await c.query('rollback').catch(() => undefined);
                throw e;
            } finally {
                c.release();
            }
            return max;
        },
        /** Database details for the admin's System page (no passwords). */
        async info() {
            const t = Date.now();
            const r = await pool.query("select version() as v, current_database() as db, pg_database_size(current_database()) as size, (select count(*)::int from hx_audit) as audit");
            let region = '';
            const m = /\.([a-z]{2}-[a-z]+-\d)\.aws\.neon\.tech/.exec(host);
            if (m) region = m[1];
            return {
                engine: String(r.rows[0].v).split(' on ')[0],
                host,
                database: r.rows[0].db,
                region,
                pooled: host.includes('-pooler'),
                sizeBytes: Number(r.rows[0].size) || 0,
                auditRows: r.rows[0].audit,
                pool: { total: pool.totalCount, idle: pool.idleCount, waiting: pool.waitingCount, max: Number(process.env.PG_POOL_MAX) || 5 },
                latencyMs: Date.now() - t,
            };
        },
        async getMeta(key) {
            const r = await pool.query('select value from hx_meta where key = $1', [key]);
            return r.rows[0]?.value ?? null;
        },
        async setMeta(key, value) {
            await pool.query('insert into hx_meta (key, value) values ($1, $2) on conflict (key) do update set value = excluded.value', [key, value]);
        },
        /** Adds 1 to the "tries" number inside a JSON meta value in one statement (safe when guesses arrive together). Returns the new count, or null when the key is missing. */
        async bumpTries(key) {
            const r = await pool.query("update hx_meta set value = jsonb_set(value::jsonb, '{tries}', to_jsonb(coalesce((value::jsonb->>'tries')::int, 0) + 1))::text where key = $1 returning (value::jsonb->>'tries')::int as n", [key]);
            return r.rows[0]?.n ?? null;
        },
        async audit(actor, action, detail) {
            await pool.query('insert into hx_audit (actor, action, detail) values ($1, $2, $3)', [actor ?? null, action, detail ? JSON.stringify(detail) : null]).catch(() => undefined);
        },
        /** The activity log, newest first. Entries older than a year are removed. */
        /** One guest visit (time, page, browser and system family, salted address hash). Rows older than 90 days are purged, at most once an hour. */
        async addVisit({ at, page, browser, os, kind, iph }) {
            const iso = at || new Date().toISOString();
            await pool.query('insert into hx_visits (at, page, browser, os, kind, iph) values ($1::timestamptz, $2, $3, $4, $5, $6)', [iso, page, browser, os, kind, iph]);
            const t = Date.parse(iso);
            if (t - lastVisitPurge > 3600e3 || t < lastVisitPurge) {
                lastVisitPurge = t;
                await this.purgeVisits(90, t).catch(() => undefined);
            }
        },
        /** Visits since a time, oldest first (the newest `limit` of them). */
        async visitsSince(iso, limit = 20000) {
            const r = await pool.query('select at, page, browser, os, kind, iph from hx_visits where at >= $1::timestamptz order by at desc, id desc limit $2', [iso, Math.max(1, Number(limit) || 20000)]);
            return r.rows.map((x) => ({ at: new Date(x.at).toISOString(), page: x.page, browser: x.browser, os: x.os, kind: x.kind, iph: x.iph })).reverse();
        },
        async purgeVisits(days = 90, nowMs = Date.now()) {
            const r = await pool.query('delete from hx_visits where at < $1::timestamptz', [new Date(nowMs - days * 864e5).toISOString()]);
            return r.rowCount ?? 0;
        },
        async auditList({ limit = 100, before = 0, since = '', actor = '' } = {}) {
            if (Date.now() - lastPurge > 3600e3) {
                lastPurge = Date.now();
                await pool.query("delete from hx_audit where at < now() - interval '365 days'").catch(() => undefined);
            }
            const r = await pool.query(
                `select id, at, actor, action, detail from hx_audit where ($1::bigint = 0 or id < $1) and ($2 = '' or at >= $2::timestamptz) and ($4 = '' or actor = $4) order by id desc limit $3`,
                [Number(before) || 0, since || '', Math.min(1000, Math.max(1, Number(limit) || 100)), actor || ''],
            );
            return r.rows.map((x) => ({ id: num(x.id), at: new Date(x.at).toISOString(), actor: x.actor, action: x.action, detail: x.detail }));
        },
        /** How many records each person saved since a time (who: admin, tech, or a client id). */
        async changesBy(since) {
            const r = await pool.query('select updated_by as by, kind, count(*)::int as n from hx_records where updated_at >= $1 group by updated_by, kind', [since]);
            return r.rows.map((x) => ({ by: x.by, kind: x.kind, n: x.n }));
        },
        /** Grouped counts of events and records since a time, for the metrics page (days in India time). */
        async metricsQuery(fromIso) {
            const ev = await pool.query(
                `select to_char(at at time zone 'Asia/Kolkata', 'YYYY-MM-DD') as day, action, coalesce(actor, '') as actor, coalesce(detail->>'kind', '') as kind, count(*)::int as n,
                        coalesce(sum(case when action = 'call_ended' and detail->>'sec' ~ '^[0-9]+([.][0-9]+)?$' then (detail->>'sec')::numeric end), 0)::float as sec,
                        count(*) filter (where detail->>'relay' = 'true')::int as relay
                 from hx_audit where at >= $1::timestamptz group by 1, 2, 3, 4 order by 1 limit 20000`,
                [fromIso],
            );
            const rec = await pool.query(
                `select to_char(updated_at at time zone 'Asia/Kolkata', 'YYYY-MM-DD') as day, coalesce(updated_by, '') as by, count(*)::int as n
                 from hx_records where updated_at >= $1::timestamptz and updated_by is not null group by 1, 2 limit 20000`,
                [fromIso],
            );
            const kinds = await pool.query('select kind, count(*)::int as n from hx_records where not deleted group by kind');
            return {
                events: ev.rows.map((x) => ({ day: x.day, action: x.action, actor: x.actor, kind: x.kind, n: x.n, sec: Number(x.sec) || 0, relay: x.relay })),
                changes: rec.rows.map((x) => ({ day: x.day, by: x.by, n: x.n })),
                kinds: Object.fromEntries(kinds.rows.map((x) => [x.kind, x.n])),
            };
        },
        /** Plain query, never cached. Used by the call signaling hub. */
        query: (text, params) => pool.query(text, params),
        /** Run fn({ query }) inside one transaction on one connection. */
        async tx(fn) {
            const c = await pool.connect();
            try {
                await c.query('begin');
                const r = await fn(c);
                await c.query('commit');
                return r;
            } catch (e) {
                await c.query('rollback').catch(() => undefined);
                throw e;
            } finally {
                c.release();
            }
        },
        async close() {
            await pool.end();
        },
    };
}

/** Same interface, kept in memory and saved to a JSON file (or nowhere, for tests). */
export function fileStore(file) {
    let db = { rev: 0, records: {}, meta: {}, audit: [], visits: [] };
    let lastVisitPurge = 0;
    if (file && fs.existsSync(file)) {
        try {
            db = { ...db, ...JSON.parse(fs.readFileSync(file, 'utf8')) };
        } catch (e) {
            console.error(`[vinner] could not read ${file}: ${e.message}. Starting empty.`);
        }
    }
    let timer = null;
    const save = () => {
        if (!file) return;
        clearTimeout(timer);
        timer = setTimeout(() => {
            fs.mkdirSync(path.dirname(file), { recursive: true });
            const tmp = `${file}.tmp`;
            fs.writeFileSync(tmp, JSON.stringify(db));
            fs.renameSync(tmp, file);
        }, 150);
    };
    const copy = (r) => (r ? { kind: r.kind, id: r.id, client_id: r.client_id, data: r.data === null ? null : JSON.parse(JSON.stringify(r.data)), deleted: r.deleted, rev: r.rev } : null);
    const list = () => Object.values(db.records);
    return {
        kind: 'file',
        file,
        async rev() {
            return db.rev;
        },
        async count() {
            return list().filter((r) => !r.deleted).length;
        },
        async all() {
            return list().filter((r) => !r.deleted).sort((a, b) => a.created_rev - b.created_rev).map(copy);
        },
        async since(rev, limit = 5000) {
            return list().filter((r) => r.rev > rev).sort((a, b) => a.rev - b.rev).slice(0, limit).map(copy);
        },
        async listKind(kind) {
            return list().filter((r) => r.kind === kind && !r.deleted).sort((a, b) => a.created_rev - b.created_rev).map(copy);
        },
        async get(kind, id) {
            return copy(db.records[`${kind}/${id}`]);
        },
        async putMany(items, by) {
            for (const r of items) {
                const k = `${r.kind}/${r.id}`;
                const prev = db.records[k];
                db.rev += 1;
                db.records[k] = {
                    kind: r.kind,
                    id: r.id,
                    client_id: clientOf(r.kind, r.id, r.data) ?? prev?.client_id ?? null,
                    data: r.deleted ? null : JSON.parse(JSON.stringify(r.data ?? null)),
                    deleted: !!r.deleted,
                    rev: db.rev,
                    created_rev: prev ? prev.created_rev : db.rev,
                    updated_at: new Date().toISOString(),
                    updated_by: by ?? null,
                };
            }
            save();
            return db.rev;
        },
        async info() {
            let sizeBytes = 0;
            try {
                if (file) sizeBytes = fs.statSync(file).size;
            } catch {
                sizeBytes = 0;
            }
            return { engine: 'JSON file (no database yet)', host: file || 'memory', database: '', region: '', pooled: false, sizeBytes, auditRows: (db.audit ?? []).length, pool: null, latencyMs: 0 };
        },
        async getMeta(key) {
            return db.meta[key] ?? null;
        },
        async setMeta(key, value) {
            db.meta[key] = value;
            save();
        },
        /** Adds 1 to the "tries" number inside a JSON meta value in one statement (safe when guesses arrive together). Returns the new count, or null when the key is missing. */
        async bumpTries(key) {
            if (db.meta[key] === undefined) return null;
            let v = {};
            try {
                v = JSON.parse(db.meta[key]) ?? {};
            } catch {
                v = {};
            }
            v.tries = (Number(v.tries) || 0) + 1;
            db.meta[key] = JSON.stringify(v);
            save();
            return v.tries;
        },
        async audit(actor, action, detail) {
            const list = db.audit ?? [];
            const id = (list.length ? Math.max(...list.map((x) => x.id || 0)) : 0) + 1;
            db.audit = [...list, { id, at: new Date().toISOString(), actor, action, detail }].slice(-2000);
            save();
        },
        async addVisit({ at, page, browser, os, kind, iph }) {
            const iso = at || new Date().toISOString();
            db.visits = [...(db.visits ?? []), { at: iso, page, browser, os, kind, iph }].slice(-20000);
            const t = Date.parse(iso);
            if (t - lastVisitPurge > 3600e3 || t < lastVisitPurge) {
                lastVisitPurge = t;
                await this.purgeVisits(90, t);
            }
            save();
        },
        async visitsSince(iso, limit = 20000) {
            return (db.visits ?? []).filter((x) => x.at >= iso).sort((a, b) => (a.at < b.at ? -1 : a.at > b.at ? 1 : 0)).slice(-Math.max(1, Number(limit) || 20000)).map((x) => ({ ...x }));
        },
        async purgeVisits(days = 90, nowMs = Date.now()) {
            const cut = new Date(nowMs - days * 864e5).toISOString();
            const before = (db.visits ?? []).length;
            db.visits = (db.visits ?? []).filter((x) => x.at >= cut);
            save();
            return before - db.visits.length;
        },
        async auditList({ limit = 100, before = 0, since = '', actor = '' } = {}) {
            const list = (db.audit ?? []).map((x, i) => ({ id: x.id || i + 1, ...x }));
            return list
                .filter((x) => (!before || x.id < before) && (!since || x.at >= since) && (!actor || x.actor === actor))
                .sort((a, b) => b.id - a.id)
                .slice(0, Math.min(1000, Math.max(1, Number(limit) || 100)));
        },
        async changesBy(since) {
            const m = new Map();
            for (const r of Object.values(db.records)) {
                if (!r.updated_at || r.updated_at < since) continue;
                const k = `${r.updated_by}|${r.kind}`;
                m.set(k, (m.get(k) ?? 0) + 1);
            }
            return [...m.entries()].map(([k, n]) => ({ by: k.split('|')[0] === 'null' ? null : k.split('|')[0], kind: k.split('|')[1], n }));
        },
        async metricsQuery(fromIso) {
            const day = (iso) => new Date(Date.parse(iso) + 5.5 * 3600e3).toISOString().slice(0, 10);
            const ev = new Map();
            for (const x of db.audit ?? []) {
                if (x.at < fromIso) continue;
                const kind = typeof x.detail?.kind === 'string' ? x.detail.kind : '';
                const k = `${day(x.at)}|${x.action}|${x.actor ?? ''}|${kind}`;
                const e = ev.get(k) ?? { day: day(x.at), action: x.action, actor: x.actor ?? '', kind, n: 0, sec: 0, relay: 0 };
                e.n += 1;
                if (x.action === 'call_ended') e.sec += Number(x.detail?.sec) || 0;
                if (x.detail?.relay === true) e.relay += 1;
                ev.set(k, e);
            }
            const ch = new Map();
            const kinds = {};
            for (const r of Object.values(db.records)) {
                if (!r.deleted) kinds[r.kind] = (kinds[r.kind] ?? 0) + 1;
                if (!r.updated_by || !r.updated_at || r.updated_at < fromIso) continue;
                const k = `${day(r.updated_at)}|${r.updated_by}`;
                const e = ch.get(k) ?? { day: day(r.updated_at), by: r.updated_by, n: 0 };
                e.n += 1;
                ch.set(k, e);
            }
            return { events: [...ev.values()], changes: [...ch.values()], kinds };
        },
        async close() {
            clearTimeout(timer);
            if (file) fs.writeFileSync(file, JSON.stringify(db));
        },
    };
}

export async function openStore(env = process.env) {
    if (env.DATABASE_URL) return pgStore(env.DATABASE_URL);
    return fileStore(env.VINNER_DATA_FILE || path.resolve(process.cwd(), 'data', 'Vinner-db.json'));
}
