// Navin's Promote page: his logo kit (PNG / SVG / PDF to download), ready-made posts and stories with his
// details on them, and promotion messages to copy, forward to WhatsApp or share. Everything is drawn in the
// browser from the brand shapes, so his name, number and plans are always current.
import { useSessionState } from '../persist';
import { useEffect, useMemo, useState } from 'react';
import { LOGOS, logoSvg, makeZip, POSTERS, posterSvg, saveBlob, svgToPng, svgUrl, type BrandCtx, type PosterFields } from '../brandKit';
import { uid, type PromoMessage, type PromoSettings } from '../data';
import { CHANNELS, fill, fillCtx, MESSAGES, plansRows, type MsgChannel } from '../promoTemplates';
import { useStore } from '../store';
import { Field, Icon } from '../ui';
import { BusyButton } from './Busy';

type Tab = 'logos' | 'posts' | 'messages';
const isLocal = (u: string) => /\/\/(localhost|127\.0\.0\.1|192\.168\.|10\.|\[::1\])/.test(u);
const canShareFiles = () => {
    try {
        return typeof navigator.share === 'function' && typeof navigator.canShare === 'function' && navigator.canShare({ files: [new File([new Blob(['x'], { type: 'image/png' })], 'x.png', { type: 'image/png' })] });
    } catch {
        return false;
    }
};

export const Promote = () => {
    const { state, update, notify } = useStore();
    const promo: PromoSettings = state.promo ?? {};
    const [tab, setTab] = useSessionState<Tab>('hybrix-promote-tab', ['messages', 'posts', 'logos'], 'messages');
    const base = (promo.siteUrl?.trim() || `${window.location.origin}${import.meta.env.BASE_URL || '/'}`).replace(/\/+$/, '');
    const link = `${base}/#plans`;
    const t = state.trainer;
    const ctx: BrandCtx = {
        coach: t.name,
        title: t.title,
        phone: t.phone,
        email: t.email,
        location: (t.location || '').split(',')[0].trim(),
        site: link.replace(/^https?:\/\//, ''),
    };
    const setPromo = (p: Partial<PromoSettings>) => update((s) => ({ ...s, promo: { ...(s.promo ?? {}), ...p } }));

    return (
        <div className="prm">
            <style>{promoteCss}</style>
            <div className="prmintro">
                <p>Your logos, posts and messages, with your name, number and plans already on them. Download, copy or share straight to WhatsApp and Instagram.</p>
            </div>
            <SiteBar base={base} saved={promo.siteUrl} onSave={(v) => (setPromo({ siteUrl: v || undefined }), notify(v ? 'Web address saved. Links now use it.' : 'Using this browser address'))} />
            <div className="pltabs prmtabs" role="tablist">
                {(
                    [
                        ['messages', 'Messages', 'chat'],
                        ['posts', 'Posts and stories', 'grid'],
                        ['logos', 'Logo kit', 'image'],
                    ] as const
                ).map(([id, label, icon]) => (
                    <button key={id} role="tab" aria-selected={tab === id} className={tab === id ? 'on' : ''} onClick={() => setTab(id)}>
                        <Icon name={icon} size={15} /> {label}
                    </button>
                ))}
            </div>
            {tab === 'logos' && <LogoKit ctx={ctx} />}
            {tab === 'posts' && <Posts ctx={ctx} promo={promo} setPromo={setPromo} link={link} />}
            {tab === 'messages' && <Messages promo={promo} setPromo={setPromo} link={link} onPoster={() => setTab('posts')} />}
        </div>
    );
};

const SiteBar = ({ base, saved, onSave }: { base: string; saved?: string; onSave: (v: string) => void }) => {
    const [edit, setEdit] = useState(false);
    const [v, setV] = useState(saved ?? '');
    const local = isLocal(base);
    return (
        <div className={`prmsite${local ? ' warn' : ''}`}>
            <Icon name="link" size={15} />
            {edit ? (
                <>
                    <input className="input" autoFocus inputMode="url" placeholder="https://vinner.club" value={v} onChange={(e) => setV(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && (onSave(v.trim()), setEdit(false))} />
                    <button className="btn sm primary" onClick={() => (onSave(v.trim()), setEdit(false))}>
                        Save
                    </button>
                    <button className="btn sm ghost" onClick={() => setEdit(false)}>
                        Cancel
                    </button>
                </>
            ) : (
                <>
                    <span>
                        Links go to <b>{base.replace(/^https?:\/\//, '')}/#plans</b>
                        {local && <small> · only works on your Wi-Fi. Set your real web address before sharing.</small>}
                    </span>
                    <button className="btn sm ghost" onClick={() => (setV(saved ?? ''), setEdit(true))}>
                        Change
                    </button>
                </>
            )}
        </div>
    );
};

// ---------------- Logo kit ----------------

const LogoKit = ({ ctx }: { ctx: BrandCtx }) => {
    const { notify, state, colors } = useStore();
    const [busy, setBusy] = useState('');
    const svgs = useMemo(() => Object.fromEntries(LOGOS.map((a) => [a.id, logoSvg(a.id, ctx)])), [ctx.coach, ctx.title, ctx.phone, ctx.email, ctx.location, ctx.site]); // eslint-disable-line react-hooks/exhaustive-deps
    const name = (id: string, ext: string) => `hybrix-${id}.${ext}`;
    const letterhead = async () => {
        const { letterheadPdf } = await import('../pdf/docs.js');
        return new Blob([letterheadPdf({ trainer: state.trainer, site: ctx.site, accent: colors?.energy ?? '#FF6A1F' })], { type: 'application/pdf' });
    };
    const run = async (key: string, f: () => Promise<void>) => {
        setBusy(key);
        try {
            await f();
        } catch (e) {
            notify(e instanceof Error ? e.message : "Couldn't make the file.");
        } finally {
            setBusy('');
        }
    };
    const all = () =>
        run('all', async () => {
            const files: Array<{ name: string; data: Uint8Array }> = [];
            const enc = new TextEncoder();
            for (const a of LOGOS) {
                const png = await svgToPng(svgs[a.id], a.w, a.h);
                files.push({ name: `hybrix-logo-kit/png/${name(a.id, 'png')}`, data: new Uint8Array(await png.arrayBuffer()) });
                if (a.svgOk) files.push({ name: `hybrix-logo-kit/svg/${name(a.id, 'svg')}`, data: enc.encode(svgs[a.id]) });
            }
            files.push({ name: 'hybrix-logo-kit/hybrix-letterhead.pdf', data: new Uint8Array(await (await letterhead()).arrayBuffer()) });
            files.push({
                name: 'hybrix-logo-kit/README.txt',
                data: enc.encode('Vinner logo kit\n\nPNG: use anywhere (WhatsApp, Instagram, documents).\nSVG: sharp at any size, for printers and designers.\nLetterhead PDF: print on A4.\n\nColours: navy #0B1122, orange #FF4A1C to amber #FFB224, white.\nKeep space around the logo, and don\'t stretch or recolour it.\n'),
            });
            saveBlob(makeZip(files), 'hybrix-logo-kit.zip');
            notify('Logo kit downloaded');
        });
    return (
        <section>
            <div className="prmbar">
                <span className="muted">
                    {LOGOS.length} files · PNG for everyday use, SVG for printers, PDF letterhead
                </span>
                <BusyButton className="btn primary" disabled={!!busy} busy={busy === 'all'} busyLabel="Preparing…" onClick={() => void all()}>
                    <Icon name="download" size={15} /> Download all (.zip)
                </BusyButton>
            </div>
            <div className="prmgrid">
                {LOGOS.map((a) => (
                    <div key={a.id} className="card prmasset">
                        <div className={`prmprev${a.id === 'dp' || a.hl ? ' round' : ''}${a.id === 'wide-light' || a.id === 'letterhead' ? ' light' : ''}`} style={{ aspectRatio: `${a.w} / ${a.h}` }}>
                            <img src={svgUrl(svgs[a.id])} alt={a.title} loading="lazy" />
                        </div>
                        <div className="prmmeta">
                            <b>{a.title}</b>
                            <small>
                                {a.use} · {a.w}×{a.h}
                            </small>
                        </div>
                        <div className="prmbtns">
                            <BusyButton
                                className="btn sm primary"
                                disabled={!!busy}
                                busy={busy === a.id}
                                busyLabel="PNG"
                                onClick={() => void run(a.id, async () => saveBlob(await svgToPng(svgs[a.id], a.w, a.h), name(a.id, 'png')))}
                            >
                                <Icon name="download" size={13} /> PNG
                            </BusyButton>
                            {a.svgOk && (
                                <button className="btn sm" onClick={() => saveBlob(new Blob([svgs[a.id]], { type: 'image/svg+xml' }), name(a.id, 'svg'))}>
                                    SVG
                                </button>
                            )}
                            {a.pdf && (
                                <BusyButton className="btn sm" disabled={!!busy} busy={busy === `${a.id}-pdf`} busyLabel="PDF" onClick={() => void run(`${a.id}-pdf`, async () => saveBlob(await letterhead(), 'hybrix-letterhead.pdf'))}>
                                    PDF
                                </BusyButton>
                            )}
                        </div>
                    </div>
                ))}
            </div>
            <div className="prmrules">
                <b>Using the logo</b>
                <span>Navy #0B1122 · Orange #FF4A1C → Amber #FFB224 · White</span>
                <span>Keep some space around it. Don't stretch, rotate or recolour it. On busy photos use the dark version.</span>
            </div>
        </section>
    );
};

// ---------------- Posts and stories ----------------

const Posts = ({ ctx, promo, setPromo, link }: { ctx: BrandCtx; promo: PromoSettings; setPromo: (p: Partial<PromoSettings>) => void; link: string }) => {
    const { state, notify } = useStore();
    const [id, setId] = useState(POSTERS[0].id);
    const [fmt, setFmt] = useState<'post' | 'story'>('post');
    const tpl = POSTERS.find((p) => p.id === id) ?? POSTERS[0];
    const fc = fillCtx(state, link);
    const base: PosterFields = useMemo(
        () => ({
            eyebrow: tpl.eyebrow,
            headline: tpl.headline,
            sub: fill(tpl.sub, fc),
            bullets: tpl.bullets === '{plans}' ? plansRows(state) : fill(tpl.bullets, fc),
            cta: tpl.cta,
            badge: tpl.badge,
            showContact: true,
        }),
        [tpl, state.plans, fc.coach], // eslint-disable-line react-hooks/exhaustive-deps
    );
    const [f, setF] = useState<PosterFields>(() => ({ ...base, ...(promo.posts?.[id] ?? {}) }));
    useEffect(() => setF({ ...base, ...(promo.posts?.[id] ?? {}) }), [id, base]); // eslint-disable-line react-hooks/exhaustive-deps
    const dirty = JSON.stringify(f) !== JSON.stringify({ ...base, ...(promo.posts?.[id] ?? {}) });
    const svg = useMemo(() => posterSvg(fmt, f, ctx), [fmt, f, ctx.coach, ctx.phone, ctx.site, ctx.location]); // eslint-disable-line react-hooks/exhaustive-deps
    const W = 1080;
    const H = fmt === 'story' ? 1920 : 1080;
    const file = `hybrix-${id}-${fmt}.png`;
    const caption = fill((MESSAGES.find((m) => m.poster === id && (m.channel === 'status' || m.channel === 'insta')) ?? MESSAGES.find((m) => m.poster === id))?.text ?? '{link}', fc);
    const [busy, setBusy] = useState(false);
    const set = (k: keyof PosterFields, v: string | boolean) => setF((x) => ({ ...x, [k]: v }));
    const png = () => svgToPng(svg, W, H);
    const share = async () => {
        setBusy(true);
        try {
            const blob = await png();
            const fl = new File([blob], file, { type: 'image/png' });
            await navigator.share({ files: [fl], text: caption });
        } catch (e) {
            if (!(e instanceof DOMException && e.name === 'AbortError')) notify("Couldn't share. Download it instead.");
        } finally {
            setBusy(false);
        }
    };
    const shareOk = canShareFiles();
    return (
        <section className="prmposts">
            <div className="prmchips">
                {POSTERS.map((p) => (
                    <button key={p.id} className={`chip${p.id === id ? ' on' : ''}`} onClick={() => setId(p.id)}>
                        {p.title}
                    </button>
                ))}
            </div>
            <div className="prmpost">
                <div className="prmpostprev">
                    <div className="prmseg">
                        <button className={fmt === 'post' ? 'on' : ''} onClick={() => setFmt('post')}>
                            Post · square
                        </button>
                        <button className={fmt === 'story' ? 'on' : ''} onClick={() => setFmt('story')}>
                            Story · status
                        </button>
                    </div>
                    <img className={`prmposter ${fmt}`} src={svgUrl(svg)} alt="Preview" />
                    <div className="prmbtns wide">
                        <button className="btn primary" disabled={busy} onClick={() => void png().then((b) => saveBlob(b, file))}>
                            <Icon name="download" size={15} /> Download
                        </button>
                        {shareOk && (
                            <button className="btn" disabled={busy} onClick={() => void share()}>
                                <Icon name="share" size={15} /> Share
                            </button>
                        )}
                        <button className="btn" onClick={() => void navigator.clipboard?.writeText(caption).then(() => notify('Caption copied'))}>
                            <Icon name="copy" size={15} /> Copy caption
                        </button>
                    </div>
                    <small className="muted prmtip">{shareOk ? 'Share opens WhatsApp or Instagram with the picture and caption.' : 'Download, then post it from WhatsApp or Instagram. For a story, pick "Story · status".'}</small>
                </div>
                <div className="card prmform">
                    <Field label="Small label">
                        <input className="input" maxLength={28} value={f.eyebrow} onChange={(e) => set('eyebrow', e.target.value.toUpperCase())} />
                    </Field>
                    <Field label="Headline">
                        <textarea className="input" rows={2} maxLength={120} value={f.headline} onChange={(e) => set('headline', e.target.value)} />
                    </Field>
                    <Field label="Line under it">
                        <textarea className="input" rows={2} maxLength={160} value={f.sub} onChange={(e) => set('sub', e.target.value)} />
                    </Field>
                    <Field label={id === 'plans' ? 'Plans (name | price, one per line)' : 'Points (one per line)'}>
                        <textarea className="input" rows={4} maxLength={400} value={f.bullets} onChange={(e) => set('bullets', e.target.value)} />
                    </Field>
                    <div className="prmrow">
                        <Field label="Button">
                            <input className="input" maxLength={32} value={f.cta} onChange={(e) => set('cta', e.target.value)} />
                        </Field>
                        <Field label="Sticker">
                            <input className="input" maxLength={6} value={f.badge ?? ''} placeholder="e.g. FREE" onChange={(e) => set('badge', e.target.value.toUpperCase())} />
                        </Field>
                    </div>
                    <label className="cnsame">
                        <input type="checkbox" checked={f.showContact !== false} onChange={(e) => set('showContact', e.target.checked)} /> Show my WhatsApp number and link
                    </label>
                    <div className="prmbtns">
                        <button className="btn sm primary" disabled={!dirty} onClick={() => (setPromo({ posts: { ...(promo.posts ?? {}), [id]: f } }), notify('Design saved'))}>
                            Save my changes
                        </button>
                        {promo.posts?.[id] && (
                            <button
                                className="btn sm ghost"
                                onClick={() => {
                                    const { [id]: _drop, ...rest } = promo.posts ?? {};
                                    setPromo({ posts: rest });
                                    setF(base);
                                    notify('Back to the original');
                                }}
                            >
                                Reset
                            </button>
                        )}
                    </div>
                </div>
            </div>
        </section>
    );
};

// ---------------- Messages ----------------

const Messages = ({ promo, setPromo, link, onPoster }: { promo: PromoSettings; setPromo: (p: Partial<PromoSettings>) => void; link: string; onPoster: () => void }) => {
    const { state, notify } = useStore();
    const [ch, setCh] = useState<MsgChannel | 'mine'>('group');
    const [editing, setEditing] = useState<string | null>(null);
    const [draft, setDraft] = useState('');
    const [adding, setAdding] = useState(false);
    const [more, setMore] = useState<Record<string, boolean>>({});
    const [newT, setNewT] = useState({ title: '', text: '' });
    const fc = fillCtx(state, link);
    const saved = promo.saved ?? [];
    const list =
        ch === 'mine'
            ? saved.map((m) => ({ id: m.id, title: m.title, raw: m.text, mine: true as const, poster: undefined as string | undefined }))
            : MESSAGES.filter((m) => m.channel === ch).map((m) => ({ id: m.id, title: m.title, raw: promo.edits?.[m.id] ?? m.text, mine: false as const, poster: m.poster, edited: !!promo.edits?.[m.id] }));
    const copy = (text: string) => void navigator.clipboard?.writeText(text).then(() => notify('Copied. Paste it in WhatsApp or Instagram.'));
    const share = (text: string) => void navigator.share?.({ text }).catch(() => undefined);
    const saveEdit = (m: (typeof list)[number]) => {
        if (m.mine) setPromo({ saved: saved.map((x) => (x.id === m.id ? { ...x, text: draft } : x)) });
        else setPromo({ edits: { ...(promo.edits ?? {}), [m.id]: draft } });
        setEditing(null);
        notify('Saved');
    };
    const add = () => {
        if (!newT.text.trim()) return;
        const m: PromoMessage = { id: uid('pm'), title: newT.title.trim() || 'My message', text: newT.text.trim(), channel: 'mine', at: new Date().toISOString() };
        setPromo({ saved: [m, ...saved] });
        setNewT({ title: '', text: '' });
        setAdding(false);
        notify('Message saved');
    };
    const hint = ch === 'mine' ? 'Your own messages, saved for next time' : CHANNELS.find((c) => c.id === ch)?.hint;
    return (
        <section>
            <div className="prmchips">
                {CHANNELS.map((c) => (
                    <button key={c.id} className={`chip${ch === c.id ? ' on' : ''}`} onClick={() => setCh(c.id)}>
                        <span aria-hidden>{CH_ICON[c.id]}</span> {c.label} <span className="prmcnt">{MESSAGES.filter((m) => m.channel === c.id).length}</span>
                    </button>
                ))}
                <button className={`chip${ch === 'mine' ? ' on' : ''}`} onClick={() => setCh('mine')}>
                    My messages {saved.length ? <span className="plcnt">{saved.length}</span> : null}
                </button>
            </div>
            <p className="muted prmhint">
                <b>{hint}.</b> Your name, number, link and plans are already filled in.
            </p>
            {ch === 'mine' && (
                <div className="card prmadd">
                    {adding ? (
                        <>
                            <input className="input" maxLength={60} placeholder="Title, e.g. Diwali offer" value={newT.title} onChange={(e) => setNewT({ ...newT, title: e.target.value })} />
                            <textarea className="input" rows={5} maxLength={2000} placeholder="Your message. Use {link}, {coach}, {plans} or {phone} to fill them in." value={newT.text} onChange={(e) => setNewT({ ...newT, text: e.target.value })} />
                            <div className="prmbtns">
                                <button className="btn sm primary" onClick={add} disabled={!newT.text.trim()}>
                                    Save message
                                </button>
                                <button className="btn sm ghost" onClick={() => setAdding(false)}>
                                    Cancel
                                </button>
                            </div>
                        </>
                    ) : (
                        <button className="btn" onClick={() => setAdding(true)}>
                            <Icon name="plus" size={14} /> New message
                        </button>
                    )}
                </div>
            )}
            <div className="prmmsgs">
                {list.map((m) => {
                    const text = fill(m.raw, fc);
                    const on = editing === m.id;
                    return (
                        <div key={m.id} className="card prmmsg">
                            <div className="prmmsgh">
                                <b>{m.title}</b>
                                {'edited' in m && m.edited && <span className="pltag acc">Edited</span>}
                                <button className="btn sm ghost" onClick={() => (on ? setEditing(null) : (setEditing(m.id), setDraft(m.raw)))}>
                                    <Icon name="edit" size={13} /> {on ? 'Close' : 'Edit'}
                                </button>
                            </div>
                            {on ? (
                                <>
                                    <textarea className="input prmta" rows={8} value={draft} onChange={(e) => setDraft(e.target.value)} />
                                    <div className="prmbtns">
                                        <button className="btn sm primary" onClick={() => saveEdit(m)}>
                                            Save
                                        </button>
                                        {!m.mine && promo.edits?.[m.id] && (
                                            <button
                                                className="btn sm ghost"
                                                onClick={() => {
                                                    const { [m.id]: _d, ...rest } = promo.edits ?? {};
                                                    setPromo({ edits: rest });
                                                    setEditing(null);
                                                }}
                                            >
                                                Back to original
                                            </button>
                                        )}
                                        {m.mine && (
                                            <button className="btn sm ghost danger" onClick={() => (setPromo({ saved: saved.filter((x) => x.id !== m.id) }), setEditing(null), notify('Deleted'))}>
                                                Delete
                                            </button>
                                        )}
                                    </div>
                                </>
                            ) : (
                                <div className={`prmbubble${more[m.id] ? ' open' : ''}`}>
                                    <p className="prmtext">{text}</p>
                                    {text.split('\n').length > 7 || text.length > 320 ? (
                                        <button className="prmmore" onClick={() => setMore((x) => ({ ...x, [m.id]: !x[m.id] }))}>
                                            {more[m.id] ? 'Show less' : 'Show all'}
                                        </button>
                                    ) : null}
                                </div>
                            )}
                            <div className="prmacts">
                                <button className="btn sm primary" onClick={() => copy(text)}>
                                    <Icon name="copy" size={13} /> Copy
                                </button>
                                <a className="btn sm plwa" href={`https://wa.me/?text=${encodeURIComponent(text)}`} target="_blank" rel="noopener noreferrer">
                                    <Icon name="chat" size={13} /> WhatsApp
                                </a>
                                <span className="sp" />
                                {typeof navigator.share === 'function' && (
                                    <button className="btn sm ghost prmic" onClick={() => share(text)} title="Share" aria-label="Share">
                                        <Icon name="share" size={14} />
                                    </button>
                                )}
                                {m.poster && (
                                    <button className="btn sm ghost prmic" onClick={onPoster} title="Make a matching post or story" aria-label="Matching picture">
                                        <Icon name="image" size={14} />
                                    </button>
                                )}
                            </div>
                        </div>
                    );
                })}
                {!list.length && ch === 'mine' && <p className="muted">No saved messages yet.</p>}
            </div>
        </section>
    );
};

const CH_ICON: Record<string, string> = { group: '👥', status: '⭕', direct: '💬', follow: '🔁', refer: '🤝', insta: '📸', season: '🎉' };

const promoteCss = `
.prm .pltabs{display:flex;gap:4px;padding:4px;border-radius:14px;background:var(--line2);overflow-x:auto;scrollbar-width:none;align-self:flex-start;max-width:100%}
.prm .pltabs::-webkit-scrollbar{display:none}
.prm .pltabs button{display:inline-flex;align-items:center;gap:7px;white-space:nowrap;padding:9px 16px;border:0;border-radius:11px;background:none;font:inherit;font-weight:700;font-size:14px;color:var(--muted);cursor:pointer}
.prm .pltabs button.on{background:var(--surface);color:var(--ink);box-shadow:0 1px 4px rgba(0,0,0,.08)}
.prm a.btn{text-decoration:none}
.prmcnt{font-size:11px;font-weight:800;opacity:.55;margin-left:2px}
.prmchips .chip{display:inline-flex;align-items:center;gap:5px}
.prmhint b{color:var(--ink);font-weight:650}
.prmbubble{position:relative;border-radius:4px 16px 16px 16px;background:#E7F6DE;color:#16261A;box-shadow:0 1px 1px rgba(0,0,0,.06)}
.prmbubble .prmtext{background:none!important;max-height:186px;overflow:hidden;-webkit-mask-image:linear-gradient(#000 70%,transparent);mask-image:linear-gradient(#000 70%,transparent)}
.prmbubble.open .prmtext,.prmbubble:not(:has(.prmmore)) .prmtext{max-height:none;-webkit-mask-image:none;mask-image:none}
.prmmore{display:block;margin:-4px 12px 0;padding:0 0 10px;border:0;background:none;font:inherit;font-size:12.5px;font-weight:750;color:#127A3E;cursor:pointer}
.prmacts{display:flex;align-items:center;gap:6px}
.prmacts .sp{flex:1}
.prmic{width:32px;padding:0!important;justify-content:center}
.prm{display:flex;flex-direction:column;gap:12px}
.prmintro p{margin:-4px 0 0;color:var(--muted);font-size:14px;max-width:640px}
.prmsite{display:flex;align-items:center;gap:8px;flex-wrap:wrap;padding:8px 12px;border-radius:12px;border:1px solid var(--line);background:var(--surface);font-size:13px}
.prmsite>span{flex:1;min-width:200px;overflow-wrap:anywhere}
.prmsite small{color:#9A6700}
.prmsite.warn{border-color:color-mix(in srgb,#F59E0B 55%,var(--line));background:color-mix(in srgb,#F59E0B 8%,var(--surface))}
.prmsite .input{flex:1;min-width:200px;height:34px}
.prmtabs{margin-bottom:2px}
.prmbar{display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap;margin-bottom:12px}
.prmgrid{display:grid;grid-template-columns:repeat(auto-fill,minmax(230px,1fr));gap:12px}
.prmasset{display:flex;flex-direction:column;gap:10px;padding:12px;border-radius:18px}
.prmprev{display:grid;place-items:center;border-radius:12px;overflow:hidden;background:repeating-conic-gradient(#eceae5 0 25%,#f7f6f3 0 50%) 0 0/16px 16px;max-height:220px}
.prmprev img{width:100%;height:100%;object-fit:contain;display:block}
.prmprev.round img{border-radius:50%;width:auto;max-height:200px;aspect-ratio:1}
.prmprev.light{box-shadow:inset 0 0 0 1px var(--line)}
.prmmeta{display:flex;flex-direction:column;gap:3px;flex:1}
.prmmeta b{font-size:14.5px}
.prmmeta small{font-size:12.5px;color:var(--muted)}
.prmbtns{display:flex;gap:6px;flex-wrap:wrap}
.prmbtns.wide .btn{flex:1;justify-content:center}
.prmrules{display:flex;flex-direction:column;gap:2px;margin-top:14px;padding:12px 14px;border-radius:14px;background:var(--line2);font-size:13px;color:var(--muted)}
.prmrules b{color:var(--ink)}
.prmchips{display:flex;gap:6px;overflow-x:auto;padding-bottom:4px;scrollbar-width:none}
.prmchips::-webkit-scrollbar{display:none}
.prmchips .chip{white-space:nowrap;flex:none}
.prmpost{display:grid;grid-template-columns:minmax(0,1fr) minmax(280px,380px);gap:16px;align-items:start;margin-top:10px}
.prmpostprev{display:flex;flex-direction:column;gap:10px;align-items:center;position:sticky;top:10px}
.prmposter{width:100%;max-width:440px;border-radius:16px;box-shadow:0 12px 30px rgba(10,14,30,.22)}
.prmposter.story{max-width:300px}
.prmseg{display:flex;gap:4px;padding:4px;border-radius:12px;background:var(--line2)}
.prmseg button{border:0;background:none;padding:7px 12px;border-radius:9px;font:inherit;font-size:13px;font-weight:700;color:var(--muted);cursor:pointer}
.prmseg button.on{background:var(--surface);color:var(--ink);box-shadow:0 1px 3px rgba(0,0,0,.08)}
.prmtip{text-align:center;font-size:12.5px;max-width:440px}
.prmform{display:flex;flex-direction:column;gap:10px;padding:14px 16px;border-radius:18px}
.prmrow{display:grid;grid-template-columns:2fr 1fr;gap:8px}
.prmhint{margin:6px 0 10px;font-size:13px}
.prmmsgs{columns:3 320px;column-gap:12px}
.prmmsg{display:flex;flex-direction:column;gap:10px;padding:14px;border-radius:18px;break-inside:avoid;margin:0 0 12px}
.prmmsg:hover{transform:none!important}
.prmmsgh{display:flex;align-items:center;gap:8px}
.prmmsgh b{flex:1;font-size:15px}
.prmtext{margin:0;white-space:pre-wrap;font-size:13.5px;line-height:1.5;padding:12px;border-radius:12px;background:color-mix(in srgb,#25D366 7%,var(--line2));max-height:260px;overflow:auto}
.prmta{font-family:inherit;font-size:13.5px;line-height:1.45}
.prmadd{display:flex;flex-direction:column;gap:8px;padding:12px;margin-bottom:12px;border-radius:16px}
.plwa{background:#25D366!important;border-color:#25D366!important;color:#06311A!important}
@media (max-width:860px){
.prmpost{grid-template-columns:1fr}
.prmpostprev{position:static}
.prmgrid{grid-template-columns:1fr 1fr;gap:8px}
.prmasset{padding:10px}
.prmmeta small{display:none}
.prmmsgs{columns:1}
.prmbar .btn{width:100%;justify-content:center}
}
@media (max-width:420px){.prmgrid{grid-template-columns:1fr 1fr}.prmbtns .btn{padding:0 8px}}
`;
