// Settings > Video quality: the rules every call follows to keep relay traffic inside the monthly budget.
import { useEffect, useState } from 'react';
import { ApiError, request } from '../cloud/api';
import { useStore } from '../store';
import { Icon } from '../ui';
import { BusyButton, LoadingBlock } from './Busy';
import { DEFAULT_POLICY, fromPolicy, gbPerHour, LEVEL_NAMES, localPolicy, saveLocalPolicy, setServerQuality, type EffectiveQuality, type Level, type VideoPolicy } from '../video/quality';

const MODES: Array<{ id: VideoPolicy['mode']; title: string; sub: string }> = [
    { id: 'smart', title: 'Smart (recommended)', sub: 'Direct calls stay at the best quality. Relayed calls step down only when the month is heading past the budget.' },
    { id: 'best', title: 'Best quality', sub: 'Always the highest quality below. Ignores the budget, so relay traffic can go over the free allowance.' },
    { id: 'saver', title: 'Data saver', sub: 'SD 480p on direct calls and 360p on relayed calls, all month.' },
];
const MAX: Level[] = ['720p', '540p', '480p'];

const Switch = ({ on, onChange, label, sub }: { on: boolean; onChange: (v: boolean) => void; label: string; sub?: string }) => (
    <label className="setrow">
        <span className="settext">
            <b>{label}</b>
            {sub && <small>{sub}</small>}
        </span>
        <span className={`setswitch${on ? ' on' : ''}`}>
            <input type="checkbox" role="switch" checked={on} onChange={(e) => onChange(e.target.checked)} />
            <i aria-hidden />
        </span>
    </label>
);

export const VideoQuality = () => {
    const { dataMode, notify } = useStore();
    const cloud = dataMode === 'cloud';
    const [p, setP] = useState<VideoPolicy>(cloud ? DEFAULT_POLICY : localPolicy());
    const [saved, setSaved] = useState<VideoPolicy | null>(cloud ? null : localPolicy());
    const [eff, setEff] = useState<EffectiveQuality | null>(cloud ? null : fromPolicy(localPolicy()));
    const [provider, setProvider] = useState('');
    const [busy, setBusy] = useState(false);
    const [err, setErr] = useState('');
    useEffect(() => {
        if (!cloud) return;
        request<{ policy: VideoPolicy; effective: EffectiveQuality; provider?: string }>('/api/video/policy')
            .then((r) => {
                setP(r.policy);
                setSaved(r.policy);
                setEff(r.effective);
                setProvider(r.provider ?? '');
            })
            .catch((e) => setErr(e instanceof ApiError ? e.message : String(e)));
    }, [cloud]);
    const dirty = !!saved && JSON.stringify({ ...p, updatedAt: 0, updatedBy: 0 }) !== JSON.stringify({ ...saved, updatedAt: 0, updatedBy: 0 });
    const save = async () => {
        setBusy(true);
        setErr('');
        try {
            if (cloud) {
                const r = await request<{ policy: VideoPolicy; effective: EffectiveQuality }>('/api/video/policy', { method: 'POST', body: p });
                setSaved(r.policy);
                setP(r.policy);
                setEff(r.effective);
                setServerQuality(r.effective);
            } else {
                saveLocalPolicy(p);
                setSaved(p);
                setEff(fromPolicy(p));
            }
            notify('Video quality saved. Calls pick it up within the hour, or when they next connect.');
        } catch (e) {
            setErr(e instanceof ApiError ? e.message : 'Could not save.');
        } finally {
            setBusy(false);
        }
    };
    const set = (patch: Partial<VideoPolicy>) => setP((x) => ({ ...x, ...patch }));
    const free = provider === 'Cloudflare' ? 1000 : provider === 'Metered' ? 20 : null;
    const hoursFor = (l: Level) => Math.round(p.budgetGB / (2 * gbPerHour(l)));
    if (cloud && !saved && !err) return <LoadingBlock label="Loading video quality…" rows={3} />;

    return (
        <div className="settings">
            {eff && (
                <section className="section setsec">
                    <h2>Right now</h2>
                    <div className="vqnow">
                        <div>
                            <span>Direct calls (free)</span>
                            <b>{LEVEL_NAMES[eff.direct]}</b>
                        </div>
                        <div>
                            <span>Calls through the relay</span>
                            <b>{LEVEL_NAMES[eff.relay]}</b>
                        </div>
                    </div>
                    <p className="muted setsub" style={{ marginTop: 8 }}>{eff.reason}</p>
                </section>
            )}

            <section className="section setsec">
                <h2>How to choose the quality</h2>
                <div className="vqmodes">
                    {MODES.map((m) => (
                        <button key={m.id} className="vqmode" aria-pressed={p.mode === m.id} onClick={() => set({ mode: m.id })}>
                            <b>{m.title}</b>
                            <small>{m.sub}</small>
                        </button>
                    ))}
                </div>
            </section>

            <section className="section setsec">
                <h2>Monthly relay budget</h2>
                <p className="muted setsub">
                    Only calls that can't connect directly use the relay. {free ? `Your relay (${provider}) includes ${free.toLocaleString('en-IN')} GB a month free. ` : ''}
                    Keep the budget a little under the free allowance.
                </p>
                <div className="row" style={{ gap: 8, alignItems: 'center' }}>
                    <input className="input" type="number" min={1} max={100000} style={{ width: 120 }} value={p.budgetGB} onChange={(e) => set({ budgetGB: Math.max(1, Number(e.target.value) || 1) })} aria-label="Budget in GB" />
                    <span>GB a month</span>
                </div>
                <div className="vqchips">
                    {[18, 100, 500, 900].map((v) => (
                        <button key={v} className={`chip${p.budgetGB === v ? ' on' : ''}`} onClick={() => set({ budgetGB: v })}>
                            {v} GB{v === 900 ? ' (Cloudflare)' : v === 18 ? ' (Metered free)' : ''}
                        </button>
                    ))}
                </div>
                <p className="muted setsub" style={{ marginTop: 8 }}>
                    {p.budgetGB} GB covers about {hoursFor('720p')} hours of relayed one-to-one calls in HD, {hoursFor('480p')} in SD or {hoursFor('360p')} at 360p.
                </p>
            </section>

            <section className="section setsec">
                <h2>Highest quality</h2>
                <div className="seg" role="group" aria-label="Highest quality">
                    {MAX.map((l) => (
                        <button key={l} aria-pressed={p.maxLevel === l} onClick={() => set({ maxLevel: l })}>
                            {LEVEL_NAMES[l]}
                        </button>
                    ))}
                </div>
                <table className="vqtable" style={{ marginTop: 10, fontSize: 13, borderCollapse: 'collapse' }}>
                    <thead>
                        <tr>
                            <th style={{ textAlign: 'left', padding: '4px 10px 4px 0' }}>Level</th>
                            <th style={{ textAlign: 'left', padding: '4px 10px' }}>Data per hour, each way</th>
                        </tr>
                    </thead>
                    <tbody>
                        {(['720p', '540p', '480p', '360p', '240p'] as Level[]).map((l) => (
                            <tr key={l}>
                                <td style={{ padding: '3px 10px 3px 0' }}>{LEVEL_NAMES[l]}</td>
                                <td style={{ padding: '3px 10px' }}>about {gbPerHour(l).toFixed(2)} GB</td>
                            </tr>
                        ))}
                    </tbody>
                </table>
            </section>

            <section className="section setsec">
                <h2>Send only what's seen</h2>
                <Switch
                    on={p.tileAware}
                    onChange={(v) => set({ tileAware: v })}
                    label="Match the picture to the screen"
                    sub="A client in a small tile in Navin's class grid sends a smaller picture. Goes back up when Navin makes them big."
                />
                <Switch
                    on={p.hiddenLow}
                    onChange={(v) => set({ hiddenLow: v })}
                    label="Tiny picture when the video isn't on screen"
                    sub="When the other person switches apps or minimises the call, send a very small picture until they come back. Sound is not affected."
                />
                <p className="muted setsub" style={{ marginTop: 6 }}>Phones with data saver turned on always send 360p or less. Calls also lower themselves on a weak connection.</p>
            </section>

            {err && <p style={{ color: 'var(--bad)' }}>{err}</p>}
            <div className="row" style={{ justifyContent: 'flex-end', gap: 8 }}>
                {saved?.updatedAt && (
                    <span className="muted" style={{ fontSize: 12.5, marginRight: 'auto' }}>
                        Last changed {new Date(saved.updatedAt).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })}
                        {saved.updatedBy ? ` by ${saved.updatedBy === 'tech' ? 'Amit' : 'Navin'}` : ''}
                    </span>
                )}
                <button className="btn ghost" disabled={!dirty || busy} onClick={() => saved && setP(saved)}>Undo changes</button>
                <BusyButton className="btn primary" disabled={!dirty} busy={busy} busyLabel="Saving…" onClick={() => void save()}>
                    <Icon name="check" size={15} /> Save
                </BusyButton>
            </div>
        </div>
    );
};
