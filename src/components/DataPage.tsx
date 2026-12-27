// Settings > Data: data version and migrations, what's in the database, backups and restore.
import { saveInApp } from '../native';
import { DemoDataCard } from './StartFresh';
import { useEffect, useRef, useState } from 'react';
import { ApiError, request } from '../cloud/api';
import { STATE_VERSION, type AppState } from '../data';
import { useStore } from '../store';
import { Icon } from '../ui';
import { BusyButton, LoadingBlock } from './Busy';
import { fmtBytes } from './UsagePage';

interface Summary { kinds: Record<string, number>; records: number; version: number | null; rev: number; db: string; sizeBytes: number; engine: string }
const LABELS: Record<string, string> = {
    clients: 'Clients', sessions: 'Sessions', templates: 'Workout templates', invoices: 'Invoices', expenses: 'Expenses', logs: 'Workout logs',
    weights: 'Weigh-ins', library: 'Exercise library', announcements: 'Announcements', settings: 'Settings',
};

const download = (name: string, data: unknown) => {
    const blob = new Blob([JSON.stringify(data, null, 1)], { type: 'application/json' });
    if ((window as unknown as { hybrixNative?: unknown }).hybrixNative) return void saveInApp(blob, name);
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = name;
    document.body.appendChild(a);
    a.click();
    a.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 5000);
};
const today = () => new Date().toISOString().slice(0, 10);

export const DataPage = () => {
    const { dataMode, state, notify } = useStore();
    const cloud = dataMode === 'cloud';
    const [sum, setSum] = useState<Summary | null>(null);
    const [err, setErr] = useState('');
    const [busy, setBusy] = useState('');
    const file = useRef<HTMLInputElement>(null);
    const load = () =>
        request<Summary>('/api/data/summary')
            .then((s) => (setSum(s), setErr('')))
            .catch((e) => setErr(e instanceof ApiError ? e.message : String(e)));
    useEffect(() => {
        if (cloud) void load();
    }, [cloud]);

    const backup = async () => {
        setBusy('backup');
        try {
            if (cloud) {
                const r = await request<{ exportedAt: string; state: AppState }>('/api/export', { timeout: 60000 });
                download(`hybrix-backup-${today()}.json`, r);
            } else download(`hybrix-backup-${today()}.json`, { exportedAt: new Date().toISOString(), state });
            notify('Backup downloaded. Keep it somewhere safe: it has every client\'s details.');
        } catch (e) {
            setErr(e instanceof ApiError ? e.message : String(e));
        } finally {
            setBusy('');
        }
    };
    const restore = async (f: File) => {
        setErr('');
        let parsed: { state?: AppState } & Partial<AppState>;
        try {
            parsed = JSON.parse(await f.text());
        } catch {
            setErr('That file is not a Vinner backup (not JSON).');
            return;
        }
        const st = (parsed.state ?? parsed) as AppState;
        if (!st?.trainer || !Array.isArray(st.clients)) return setErr('That file is not a Vinner backup.');
        const typed = window.prompt(
            `Restore ${st.clients.length} clients and ${st.sessions?.length ?? 0} sessions from "${f.name}"?\n\nEverything in the database is replaced for everyone. Download a backup first, and turn on maintenance mode so nobody is saving at the same time.\n\nType RESTORE to continue.`,
        );
        if (typed?.trim().toUpperCase() !== 'RESTORE') return;
        setBusy('restore');
        try {
            const r = await request<{ imported: number; removed: number }>('/api/import', { method: 'POST', body: { state: st, replace: true }, timeout: 120000 });
            notify(`Restored ${r.imported} records (${r.removed} removed). Open apps update within a minute.`);
            void load();
        } catch (e) {
            setErr(e instanceof ApiError ? e.message : String(e));
        } finally {
            setBusy('');
        }
    };

    const stored = cloud ? sum?.version : state.version;
    const upToDate = stored === STATE_VERSION;
    return (
        <div className="settings">
            <DemoDataCard />
            <section className="section setsec">
                <h2>Data version and migrations</h2>
                <div className="vqnow">
                    <div>
                        <span>This app's data version</span>
                        <b>v{STATE_VERSION}</b>
                    </div>
                    <div>
                        <span>Saved data</span>
                        <b>{stored ? `v${stored}` : '–'}</b>
                    </div>
                    <div>
                        <span>Status</span>
                        <b style={{ color: upToDate ? 'var(--good)' : '#9A6700' }}>{stored == null ? 'Unknown' : upToDate ? 'Up to date' : 'Will be upgraded'}</b>
                    </div>
                </div>
                <ul className="muted setsub" style={{ marginTop: 10, paddingLeft: 18 }}>
                    <li><b>Database tables</b> are created and updated by the server when it starts. To do it by hand: <code>npm run db:setup</code>, then <code>npm run db:check</code>.</li>
                    <li><b>Saved data</b> is upgraded to the new version the first time Navin opens the app after an update, and saved back. Older devices keep working.</li>
                    <li>Before a big update: download a backup, turn on maintenance mode (System tab), deploy, check, then turn it off.</li>
                </ul>
            </section>

            {cloud && (
                <section className="section setsec">
                    <h2>In the database</h2>
                    {sum ? (
                        <>
                            <p className="muted setsub">
                                {sum.db === 'neon' ? 'Neon Postgres' : sum.db === 'postgres' ? 'Postgres' : 'A file on the server'} · {fmtBytes(sum.sizeBytes)} · {sum.records} records · revision {sum.rev}
                            </p>
                            <div className="vqnow">
                                {Object.entries(sum.kinds)
                                    .sort(([a], [b]) => a.localeCompare(b))
                                    .map(([k, n]) => (
                                        <div key={k}>
                                            <span>{LABELS[k] ?? k}</span>
                                            <b>{n}</b>
                                        </div>
                                    ))}
                            </div>
                        </>
                    ) : (
                        err ? null : <LoadingBlock label="Loading your data summary…" rows={2} />
                    )}
                </section>
            )}

            <section className="section setsec">
                <h2>Backup and restore</h2>
                <p className="muted setsub">
                    A backup is one JSON file with everything: clients, sessions, invoices, logs and settings (not passwords). {cloud ? 'Neon also keeps its own restore points (Neon console, Branches, Restore).' : 'Without the server, data lives in this browser only.'}
                </p>
                <div className="row" style={{ gap: 8, flexWrap: 'wrap' }}>
                    <BusyButton className="btn primary" disabled={!!busy} busy={busy === 'backup'} busyLabel="Preparing…" onClick={() => void backup()}>
                        <Icon name="clipboard" size={15} /> Download a backup
                    </BusyButton>
                    {cloud && (
                        <>
                            <BusyButton className="btn" disabled={!!busy} busy={busy === 'restore'} busyLabel="Restoring…" onClick={() => file.current?.click()}>
                                <Icon name="repeat" size={15} /> Restore from a backup…
                            </BusyButton>
                            <input
                                ref={file}
                                type="file"
                                accept="application/json,.json"
                                hidden
                                onChange={(e) => {
                                    const f = e.target.files?.[0];
                                    e.target.value = '';
                                    if (f) void restore(f);
                                }}
                            />
                        </>
                    )}
                </div>
                {err && <p style={{ color: 'var(--bad)', marginTop: 8 }}>{err}</p>}
            </section>
        </div>
    );
};
