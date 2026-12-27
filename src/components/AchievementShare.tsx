// Achievement cards for clients: a pop-up when they reach something new (first workout, 4-week streak,
// 1,000 calories…) with a story / post card to share on Instagram or WhatsApp, and the "My achievements"
// section on My progress with every badge and how close the next one is.
import { useEffect, useMemo, useState } from 'react';
import { achievementSvg, saveBlob, svgToPng, svgUrl } from '../brandKit';
import { achievementsFor, achProgress, markSeen, seenAch, type Achievement } from '../achievements';
import { lookOf } from '../data';
import { useStore } from '../store';
import { fmtDate, Icon, Modal } from '../ui';
import { BusyButton } from './Busy';

const siteOf = (s: { promo?: { siteUrl?: string } }) => `${(s.promo?.siteUrl?.trim() || `${window.location.origin}${import.meta.env.BASE_URL || '/'}`).replace(/\/+$/, '')}/#plans`;
const canShareFiles = () => {
    try {
        return typeof navigator.share === 'function' && typeof navigator.canShare === 'function' && navigator.canShare({ files: [new File([new Blob(['x'], { type: 'image/png' })], 'x.png', { type: 'image/png' })] });
    } catch {
        return false;
    }
};

export const ShareAchievement = ({ a, clientId, onClose, fresh }: { a: Achievement; clientId: string; onClose: () => void; fresh?: boolean }) => {
    const { state, notify } = useStore();
    const c = state.clients.find((x) => x.id === clientId);
    const [fmt, setFmt] = useState<'story' | 'post'>('story');
    const [busy, setBusy] = useState(false);
    const site = siteOf(state);
    const coach = state.trainer.name.split(' ')[0];
    const who = { first: c?.name.split(' ')[0], coach, site: site.replace(/^https?:\/\//, ''), date: fmtDate(new Date().toISOString().slice(0, 10)) };
    const svg = useMemo(() => achievementSvg(fmt, a, who), [fmt, a.id]); // eslint-disable-line react-hooks/exhaustive-deps
    const W = 1080;
    const H = fmt === 'story' ? 1920 : 1080;
    const file = `hybrix-${a.id}-${fmt}.png`;
    const caption = `${a.emoji} ${a.title}! Training live with Coach ${coach} on Vinner 💪 ${site} #VinnerStrong`;
    const shareOk = canShareFiles();
    const share = async () => {
        setBusy(true);
        try {
            const blob = await svgToPng(svg, W, H);
            await navigator.share({ files: [new File([blob], file, { type: 'image/png' })], text: caption });
        } catch (e) {
            if (!(e instanceof DOMException && e.name === 'AbortError')) notify("Couldn't share. Download it instead.");
        } finally {
            setBusy(false);
        }
    };
    return (
        <Modal
            title={fresh ? `${a.emoji} New achievement!` : a.title}
            onClose={onClose}
            footer={
                <>
                    <button className="btn ghost" onClick={onClose}>
                        {fresh ? 'Later' : 'Close'}
                    </button>
                    {shareOk ? (
                        <BusyButton className="btn primary" busy={busy} busyLabel="Preparing…" onClick={() => void share()}>
                            <Icon name="share" size={15} /> {fmt === 'story' ? 'Share to story' : 'Share'}
                        </BusyButton>
                    ) : (
                        <button className="btn primary" disabled={busy} onClick={() => void svgToPng(svg, W, H).then((b) => saveBlob(b, file))}>
                            <Icon name="download" size={15} /> Download
                        </button>
                    )}
                </>
            }
        >
            <style>{achCss}</style>
            <div className="achshare">
                {fresh && (
                    <p className="achlead">
                        <b>{a.title}.</b> Brilliant work, {who.first}! Share it so your friends can cheer you on.
                    </p>
                )}
                <div className="achseg">
                    <button className={fmt === 'story' ? 'on' : ''} onClick={() => setFmt('story')}>
                        Story / status
                    </button>
                    <button className={fmt === 'post' ? 'on' : ''} onClick={() => setFmt('post')}>
                        Square post
                    </button>
                </div>
                <img className={`achimg ${fmt}`} src={svgUrl(svg)} alt={a.title} />
                <div className="achbtns">
                    {shareOk && (
                        <button className="btn sm" disabled={busy} onClick={() => void svgToPng(svg, W, H).then((b) => saveBlob(b, file))}>
                            <Icon name="download" size={13} /> Download
                        </button>
                    )}
                    <a className="btn sm achwa" href={`https://wa.me/?text=${encodeURIComponent(caption)}`} target="_blank" rel="noopener noreferrer">
                        <Icon name="chat" size={13} /> WhatsApp text
                    </a>
                    <button className="btn sm ghost" onClick={() => void navigator.clipboard?.writeText(caption).then(() => notify('Caption copied'))}>
                        <Icon name="copy" size={13} /> Copy caption
                    </button>
                </div>
                <small className="muted">
                    {shareOk ? 'Share opens Instagram, WhatsApp and more. Pick Instagram › Story, or WhatsApp › My status.' : 'Download the picture, then add it to your Instagram story or WhatsApp status.'}
                </small>
            </div>
        </Modal>
    );
};

/** Watches the client's numbers and pops up the share card when something new is reached. */
export const AchievementGate = ({ clientId }: { clientId: string }) => {
    const { state, celebration } = useStore();
    const [show, setShow] = useState<Achievement | null>(null);
    const on = lookOf(state).shareCards !== false;
    const list = useMemo(() => achievementsFor(state, clientId), [state.logs, state.sessions, state.weights, state.clients, clientId]); // eslint-disable-line react-hooks/exhaustive-deps
    const c = state.clients.find((x) => x.id === clientId);
    const live = state.sessions.some((s) => s.clientId === clientId && s.status === 'live');
    useEffect(() => {
        if (!on || show || celebration || live || !c?.profileDone) return;
        const seen = seenAch(clientId);
        if (seen === null) {
            // First time on this device: start from what they have, show nothing old
            markSeen(clientId, list.map((x) => x.id));
            return;
        }
        const fresh = list.filter((x) => !seen.has(x.id));
        if (!fresh.length) return;
        const t = window.setTimeout(() => {
            markSeen(clientId, fresh.map((x) => x.id));
            setShow(fresh[0]);
        }, 1800);
        return () => window.clearTimeout(t);
    }, [list, on, show, celebration, live, c?.profileDone, clientId]);
    if (!show) return null;
    return <ShareAchievement a={show} clientId={clientId} fresh onClose={() => setShow(null)} />;
};

/** My progress: every badge, with the progress to the next one. */
export const MyAchievements = ({ clientId }: { clientId: string }) => {
    const { state } = useStore();
    const [open, setOpen] = useState<Achievement | null>(null);
    const prog = achProgress(state, clientId);
    const earned = prog.filter((p) => p.best).length;
    return (
        <section className="section">
            <style>{achCss}</style>
            <div className="achhead">
                <h2>My achievements</h2>
                <small className="muted">
                    {earned ? `${earned} unlocked · tap one to share it` : 'Log your first workout to unlock your first badge'}
                </small>
            </div>
            <div className="achgrid">
                {prog.map((p) => {
                    const pct = p.next ? Math.min(100, Math.round((100 * p.current) / p.next)) : 100;
                    return (
                        <button key={p.kind} className={`achtile${p.best ? ' on' : ''}`} disabled={!p.best} onClick={() => p.best && setOpen(p.best)}>
                            <span className="achbadge" aria-hidden>
                                <span>{p.emoji}</span>
                            </span>
                            <b>{p.best ? p.best.title : p.label}</b>
                            <small>{p.next ? `Next: ${p.nextLabel}` : 'Top level reached 🎉'}</small>
                            <span className="achbar">
                                <i style={{ width: `${pct}%` }} />
                            </span>
                            {p.best && (
                                <span className="achsh">
                                    <Icon name="share" size={12} /> Share
                                </span>
                            )}
                        </button>
                    );
                })}
            </div>
            {open && <ShareAchievement a={open} clientId={clientId} onClose={() => setOpen(null)} />}
        </section>
    );
};

const achCss = `
.achshare{display:flex;flex-direction:column;align-items:center;gap:12px;text-align:center}
.achlead{margin:0;font-size:14px}
.achseg{display:flex;gap:4px;padding:4px;border-radius:12px;background:var(--line2)}
.achseg button{border:0;background:none;padding:7px 12px;border-radius:9px;font:inherit;font-size:13px;font-weight:700;color:var(--muted);cursor:pointer}
.achseg button.on{background:var(--surface);color:var(--ink);box-shadow:0 1px 3px rgba(0,0,0,.08)}
.achimg{border-radius:16px;box-shadow:0 12px 30px rgba(10,14,30,.25);width:100%}
.achimg.story{max-width:250px}
.achimg.post{max-width:360px}
.achbtns{display:flex;gap:6px;flex-wrap:wrap;justify-content:center}
.achwa{background:#25D366!important;border-color:#25D366!important;color:#06311A!important}
.achhead{display:flex;align-items:baseline;gap:10px;flex-wrap:wrap;margin-bottom:10px}
.achhead h2{margin:0}
.achgrid{display:grid;grid-template-columns:repeat(auto-fill,minmax(170px,1fr));gap:10px}
.achtile{position:relative;display:flex;flex-direction:column;align-items:flex-start;gap:6px;padding:14px;border-radius:16px;border:1px solid var(--line);background:var(--surface);text-align:left;font:inherit;color:inherit;cursor:pointer}
.achtile:disabled{cursor:default}
.achtile:not(.on){opacity:.75}
.achtile.on{border-color:color-mix(in srgb,#FF6A1F 40%,var(--line));background:linear-gradient(160deg,color-mix(in srgb,#FF6A1F 9%,var(--surface)),var(--surface))}
.achbadge{width:44px;height:44px;display:grid;place-items:center;clip-path:polygon(25% 4%,75% 4%,100% 50%,75% 96%,25% 96%,0 50%);background:var(--line2);font-size:22px;filter:grayscale(1)}
.achtile.on .achbadge{background:linear-gradient(135deg,#FF4A1C,#FFB224);filter:none}
.achtile b{font-size:14px;line-height:1.25}
.achtile small{font-size:12px;color:var(--muted)}
.achbar{display:block;width:100%;height:5px;border-radius:3px;background:var(--line2);overflow:hidden}
.achbar i{display:block;height:100%;background:linear-gradient(90deg,#FF4A1C,#FFB224)}
.achsh{position:absolute;top:12px;right:12px;display:inline-flex;align-items:center;gap:3px;font-size:11.5px;font-weight:700;color:#C2410C}
@media (max-width:640px){.achgrid{grid-template-columns:1fr 1fr;gap:8px}.achtile{padding:12px}}
`;
