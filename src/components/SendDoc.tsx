// Sending a PDF: email to the registered address, WhatsApp to the registered number, the phone's share sheet,
// or a download. Without a mail server the app can't send on its own, so it prepares the PDF and the message
// and opens the person's own email or WhatsApp with everything filled in.
import { sessionPlan } from '../data';
import { saveInApp } from '../native';
import { sessionClient } from '../data';
import { useEffect, useMemo, useState } from 'react';
import type { SendVia } from '../data';
import { ApiError, request } from '../cloud/api';
import { useStore } from '../store';
import { Field, Icon, Modal } from '../ui';
import { scheduleDoc, scheduleSessions, sessionDoc, sessionReport, timingDoc, timingOf, type DocSpec, type ScheduleKind } from './docs';
import { dur } from '../pdf/util';

const DAY = 864e5;
const MAX_EMAIL_BYTES = 3 * 1024 * 1024; // the server's limit for a PDF sent by email
const EMAIL_OK = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const toBase64 = (f: File) =>
    new Promise<string>((res, rej) => {
        const r = new FileReader();
        r.onload = () => res(String(r.result).split(',')[1] ?? '');
        r.onerror = () => rej(r.error);
        r.readAsDataURL(f);
    });
const waNumber = (phone?: string) => {
    const d = (phone ?? '').replace(/\D/g, '');
    return d.length === 10 ? `91${d}` : d.length >= 11 ? d : '';
};
const isTouch = () => typeof window.matchMedia === 'function' && window.matchMedia('(hover: none)').matches;
const isWide = () => typeof window.matchMedia === 'function' && window.matchMedia('(hover: hover) and (min-width: 700px)').matches;
// A fresh link to the file for every click, cleaned up a while later. (A link made once and removed when the
// window closes broke in development, where React opens and closes each window once as a check.)
const linkTo = (file: File, keepMs: number) => {
    const u = URL.createObjectURL(file);
    window.setTimeout(() => URL.revokeObjectURL(u), keepMs);
    return u;
};
const clickLink = (href: string, o: { download?: string; newTab?: boolean }) => {
    const a = document.createElement('a');
    a.href = href;
    if (o.download) a.download = o.download;
    if (o.newTab) {
        a.target = '_blank';
        a.rel = 'noopener';
    }
    a.style.display = 'none';
    document.body.appendChild(a);
    a.click();
    window.setTimeout(() => a.remove(), 0);
};
// In the phone apps the share sheet takes the file (web views can't download or open new tabs)
const saveFile = (file: File) => void saveInApp(file, file.name).then((done) => done || clickLink(linkTo(file, 120000), { download: file.name }));
const openFile = (file: File) => void saveInApp(file, file.name).then((done) => done || clickLink(linkTo(file, 600000), { newTab: true }));

export const SendPanel = ({ doc, self = false, onSent }: { doc: DocSpec; self?: boolean; onSent?: (via: SendVia) => void }) => {
    const { notify, update, dataMode } = useStore();
    const [msg, setMsg] = useState(doc.body);
    const [status, setStatus] = useState('');
    const [err, setErr] = useState('');
    const [file, setFile] = useState<File | null>(null);
    const [making, setMaking] = useState(true);
    useEffect(() => {
        let on = true;
        setFile(null);
        setMaking(true);
        doc.build()
            .then((b) => on && setFile(new File([b], doc.filename, { type: 'application/pdf' })))
            .catch((e) => console.error('[vinner] could not make the PDF', e))
            .finally(() => on && setMaking(false));
        return () => {
            on = false;
        };
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [doc.key]);
    const [preview, setPreview] = useState('');
    useEffect(() => setPreview(''), [file]);
    const showPreview = () => {
        if (!file) return;
        if (preview) return setPreview('');
        if (isWide()) setPreview(linkTo(file, 900000));
        else openFile(file);
    };
    useEffect(() => {
        setMsg(doc.body);
        setStatus('');
    }, [doc.key, doc.body]);
    const canShare = useMemo(() => {
        try {
            return !!file && typeof navigator.canShare === 'function' && navigator.canShare({ files: [file] });
        } catch {
            return false;
        }
    }, [file]);
    const to = doc.to;
    const wa = waNumber(to?.phone);
    const kb = file ? Math.max(1, Math.round(file.size / 1024)) : 0;

    const share = async (text: string, via: SendVia, done: string) => {
        if (!file) return;
        try {
            await navigator.share({ files: [file], title: doc.subject, text });
            setStatus(done);
            onSent?.(via);
        } catch (e) {
            if ((e as DOMException)?.name !== 'AbortError') setErr("Couldn't open the share menu. Use Download instead.");
        }
    };
    const email = () => {
        if (!file) return;
        setErr('');
        if (isTouch() && canShare) return void share(`${msg}`, 'email', `Pick your email app and send it to ${to?.email ?? 'the client'}.`);
        saveFile(file);
        const href = `mailto:${encodeURIComponent(to?.email ?? '')}?subject=${encodeURIComponent(doc.subject)}&body=${encodeURIComponent(msg)}`;
        window.location.href = href;
        setStatus(`PDF downloaded. Your email app opened with the message to ${to?.email || 'the client'}: attach ${doc.filename} and press Send.`);
        onSent?.('email');
    };
    const whatsapp = () => {
        if (!file) return;
        setErr('');
        if (canShare && isTouch()) return void share(doc.short, 'whatsapp', `Pick WhatsApp, then ${to?.name ?? 'the chat'}, and send.`);
        saveFile(file);
        window.open(`https://wa.me/${wa}?text=${encodeURIComponent(doc.short)}`, '_blank', 'noopener');
        setStatus(`PDF downloaded. WhatsApp opened a chat with ${to?.name ?? 'the client'} and the message: attach ${doc.filename} (paperclip, Document) and send.`);
        onSent?.('whatsapp');
    };

    // "Email to client": the server sends the PDF from Vinner's own mail account to the address saved on the client.
    const canMailIt = !self && dataMode === 'cloud' && !!doc.clientId;
    const [step, setStep] = useState<'' | 'add' | 'confirm' | 'sending'>('');
    const [added, setAdded] = useState('');
    const [draft, setDraft] = useState('');
    const [mailErr, setMailErr] = useState('');
    const target = to?.email || added;
    const startMail = () => {
        setMailErr('');
        setStep(target ? 'confirm' : 'add');
    };
    const saveEmail = () => {
        const v = draft.trim();
        if (!EMAIL_OK.test(v)) return setMailErr('Enter a valid email address.');
        update((s) => ({ ...s, clients: s.clients.map((x) => (x.id === doc.clientId ? { ...x, email: v } : x)) }));
        setAdded(v);
        setMailErr('');
        setStep('confirm');
    };
    const mailIt = async (retry = true): Promise<void> => {
        if (!file || !doc.clientId) return;
        if (file.size > MAX_EMAIL_BYTES) return setMailErr('This PDF is too big to email (over 3 MB). Download it and send it yourself.');
        setStep('sending');
        setMailErr('');
        try {
            const pdf = await toBase64(file);
            await request('/api/documents/email', { method: 'POST', timeout: 60000, body: { clientId: doc.clientId, kind: doc.kind, title: doc.subject, subject: doc.subject, filename: doc.filename, message: msg, pdf } });
            setStep('');
            setStatus(`Emailed to ${target} with ${doc.filename} attached.`);
            notify(`Sent to ${target}`);
            onSent?.('email');
        } catch (e) {
            // An address just added is saved to the server a moment later: try once more
            if (retry && added && e instanceof ApiError && e.code === 'no_email') {
                await new Promise((r) => window.setTimeout(r, 2500));
                return mailIt(false);
            }
            setMailErr(e instanceof ApiError ? e.message : "Couldn't send the email. Check your connection, or use Download or WhatsApp.");
            setStep('confirm');
        }
    };

    if (!file && making) return <div className="sendbox"><div className="muted" role="status">Preparing the PDF…</div></div>;
    if (!file) return <div className="sendbox"><div style={{ color: 'var(--bad)' }}>Sorry, this PDF couldn't be made. Try again after a refresh.</div></div>;

    return (
        <div className="sendbox">
            <div className="sendfile">
                <span className="sendpdf" aria-hidden>
                    PDF
                </span>
                <div style={{ minWidth: 0, flex: 1 }}>
                    <b>{doc.filename}</b>
                    <small>
                        {kb} KB · A4 · ready
                    </small>
                </div>
                <button className="btn sm" aria-expanded={!!preview} onClick={showPreview}>
                    <Icon name={preview ? 'x' : 'eye'} size={14} /> {preview ? 'Hide preview' : 'Preview'}
                </button>
            </div>
            {preview && (
                <div className="sendpreview">
                    <iframe src={preview} title={`Preview of ${doc.filename}`} />
                    <button className="btn sm ghost" onClick={() => openFile(file)}>
                        <Icon name="external" size={14} /> Open in a new tab
                    </button>
                </div>
            )}

            {to && !self && (
                <div className="sendto">
                    <span>To</span>
                    <b>{to.name}</b>
                    {to.email ? <span className="sendchip"><Icon name="mail" size={12} /> {to.email}</span> : <span className="sendchip off">No email saved</span>}
                    {wa ? <span className="sendchip"><Icon name="phone" size={12} /> {to.phone}</span> : <span className="sendchip off">No mobile saved</span>}
                </div>
            )}
            {!self && (
                <Field label="Message">
                    <textarea className="input" rows={5} value={msg} onChange={(e) => setMsg(e.target.value)} />
                </Field>
            )}

            <div className="sendbtns">
                {canMailIt && (
                    <button className="sendbtn mail" disabled={step === 'sending'} onClick={startMail}>
                        <Icon name="send" size={18} />
                        <span>
                            <b>Email to client</b>
                            <small>{target ? 'Vinner sends it, PDF attached' : 'No email saved yet'}</small>
                        </span>
                    </button>
                )}
                {!self && (
                    <button className="sendbtn mail" disabled={!to?.email} onClick={email}>
                        <Icon name="mail" size={18} />
                        <span>
                            <b>{canMailIt ? 'Email app' : 'Email'}</b>
                            <small>{to?.email ? (canMailIt ? 'Opens your own email app' : 'To the registered email') : 'No email saved'}</small>
                        </span>
                    </button>
                )}
                {!self && (
                    <button className="sendbtn wa" disabled={!wa} onClick={whatsapp}>
                        <Icon name="phone" size={18} />
                        <span>
                            <b>WhatsApp</b>
                            <small>{wa ? 'To the registered mobile' : 'No mobile saved'}</small>
                        </span>
                    </button>
                )}
                {canShare && (
                    <button className="sendbtn" onClick={() => void share(self ? doc.subject : doc.short, 'share', 'Shared.')}>
                        <Icon name="share" size={18} />
                        <span>
                            <b>Share</b>
                            <small>WhatsApp, Gmail, Drive…</small>
                        </span>
                    </button>
                )}
                <button
                    className="sendbtn"
                    onClick={() => {
                        if (!file) return;
                        saveFile(file);
                        setStatus(`Saved ${doc.filename}.`);
                        onSent?.('download');
                        notify('PDF downloaded');
                    }}
                >
                    <Icon name="copy" size={18} />
                    <span>
                        <b>Download</b>
                        <small>Save the PDF</small>
                    </span>
                </button>
            </div>
            {canMailIt && step === 'add' && (
                <div className="sendconfirm" role="group" aria-label="Add an email address">
                    <div>
                        <b>{to?.name ?? 'This client'} has no email saved.</b> Add one to email the PDF. It is saved on their profile.
                    </div>
                    <input className="input" type="email" inputMode="email" autoFocus value={draft} placeholder="name@example.com" onChange={(e) => setDraft(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && saveEmail()} />
                    <div className="sendconfirmbtns">
                        <button className="btn sm ghost" onClick={() => setStep('')}>
                            Cancel
                        </button>
                        <button className="btn sm primary" onClick={saveEmail}>
                            Save and continue
                        </button>
                    </div>
                </div>
            )}
            {canMailIt && (step === 'confirm' || step === 'sending') && (
                <div className="sendconfirm" role="group" aria-label="Confirm email">
                    <div>
                        Email <b>{doc.filename}</b> to <b>{to?.name ?? 'the client'}</b> at <b>{target}</b>?
                    </div>
                    <div className="sendconfirmbtns">
                        <button className="btn sm ghost" disabled={step === 'sending'} onClick={() => setStep('')}>
                            Cancel
                        </button>
                        <button className="btn sm primary" disabled={step === 'sending'} onClick={() => void mailIt()}>
                            {step === 'sending' ? 'Sending…' : 'Send now'}
                        </button>
                    </div>
                </div>
            )}
            {canMailIt && step !== '' && step !== 'sending' && mailErr && (
                <div role="alert" style={{ color: 'var(--bad)', fontSize: 13 }}>
                    {mailErr}
                </div>
            )}
            {status && (
                <div className="sendstatus" role="status">
                    <Icon name="check" size={15} /> {status}
                </div>
            )}
            {err && <div style={{ color: 'var(--bad)', fontSize: 13 }}>{err}</div>}
            {!self && (
                <p className="muted" style={{ fontSize: 12, margin: 0 }}>
                    Vinner prepares the PDF and the message, and your own email or WhatsApp sends it. Automatic sending needs the Vinner server with an email account.
                </p>
            )}
        </div>
    );
};

export const SendDocModal = ({ doc, self, onSent, onClose }: { doc: DocSpec; self?: boolean; onSent?: (via: SendVia) => void; onClose: () => void }) => (
    <Modal
        title={self ? doc.title : `Send ${doc.title.toLowerCase()}`}
        onClose={onClose}
        footer={
            <button className="btn" onClick={onClose}>
                Close
            </button>
        }
    >
        <SendPanel doc={doc} self={self} onSent={onSent} />
    </Modal>
);

const RANGES: Record<ScheduleKind, Array<[string, string]>> = {
    upcoming: [
        ['7', 'Next 7 days'],
        ['14', 'Next 2 weeks'],
        ['30', 'Next 30 days'],
        ['90', 'Everything booked'],
    ],
    completed: [
        ['7', 'Last 7 days'],
        ['30', 'Last 30 days'],
        ['month', 'This month'],
        ['lastmonth', 'Last month'],
        ['90', 'Last 3 months'],
    ],
};
const rangeOf = (kind: ScheduleKind, r: string): [number, number] => {
    const now = new Date();
    if (kind === 'upcoming') return [now.getTime(), now.getTime() + Number(r) * DAY];
    if (r === 'month') return [new Date(now.getFullYear(), now.getMonth(), 1).getTime(), now.getTime()];
    if (r === 'lastmonth') return [new Date(now.getFullYear(), now.getMonth() - 1, 1).getTime(), new Date(now.getFullYear(), now.getMonth(), 0, 23, 59, 59).getTime()];
    return [now.getTime() - Number(r) * DAY, now.getTime()];
};

/** Pick a client (Navin), coming or finished sessions and a date range, then send the schedule PDF. */
export const ScheduleSendModal = ({ clientId, kind: kind0 = 'upcoming', self = false, onClose }: { clientId?: string; kind?: ScheduleKind; self?: boolean; onClose: () => void }) => {
    const { state, colors } = useStore();
    const [who, setWho] = useState(clientId ?? state.clients[0]?.id ?? '');
    const [kind, setKind] = useState<ScheduleKind>(kind0);
    const [range, setRange] = useState(kind0 === 'upcoming' ? '14' : '30');
    // Fixed until the choice changes: a "now" taken on every render would change the PDF's key and remount the send panel
    const [from, to] = useMemo(() => rangeOf(kind, range), [kind, range]);
    const count = who ? scheduleSessions(state, who, kind, from, to).length : 0;
    const doc = useMemo(() => (who ? scheduleDoc(state, colors, who, kind, from, to) : null), [state, colors, who, kind, from, to]);
    return (
        <Modal
            title={self ? 'My training schedule (PDF)' : 'Send training schedule'}
            onClose={onClose}
            footer={
                <button className="btn" onClick={onClose}>
                    Close
                </button>
            }
        >
            <div className="grid" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(160px, 1fr))', marginBottom: 12 }}>
                {!self && (
                    <Field label="Client">
                        <select className="input" value={who} onChange={(e) => setWho(e.target.value)}>
                            {state.clients.map((c) => (
                                <option key={c.id} value={c.id}>
                                    {c.name}
                                </option>
                            ))}
                        </select>
                    </Field>
                )}
                <Field label="Sessions">
                    <div className="seg" role="group" aria-label="Which sessions">
                        <button
                            aria-pressed={kind === 'upcoming'}
                            onClick={() => {
                                setKind('upcoming');
                                setRange('14');
                            }}
                        >
                            Coming up
                        </button>
                        <button
                            aria-pressed={kind === 'completed'}
                            onClick={() => {
                                setKind('completed');
                                setRange('30');
                            }}
                        >
                            Finished
                        </button>
                    </div>
                </Field>
                <Field label="Dates">
                    <select className="input" value={range} onChange={(e) => setRange(e.target.value)}>
                        {RANGES[kind].map(([v, l]) => (
                            <option key={v} value={v}>
                                {l}
                            </option>
                        ))}
                    </select>
                </Field>
            </div>
            <div className="muted" style={{ fontSize: 13, marginBottom: 10 }}>
                {count} {count === 1 ? 'session' : 'sessions'} in this PDF{kind === 'upcoming' ? ', with the exercises for each workout' : ', with minutes, calories and sets logged'}.
            </div>
            {doc && <SendPanel key={`${who}:${kind}:${range}`} doc={doc} self={self} />}
        </Modal>
    );
};

/** Admin setting card: automatic timing reports and the payment details printed on invoices. */
export const ReportSettingsCard = () => {
    const { state, update, notify } = useStore();
    const r = state.reports ?? { timingAfterSession: false, paymentNote: '' };
    const [note, setNote] = useState(r.paymentNote);
    const set = (p: Partial<typeof r>) => update((s) => ({ ...s, reports: { ...r, ...s.reports, ...p } }));
    return (
        <section className="section">
            <h2 style={{ marginBottom: 10 }}>Reports and PDFs</h2>
            <div className="card" style={{ padding: 16, display: 'flex', flexDirection: 'column', gap: 14 }}>
                <label className="reptoggle">
                    <input
                        type="checkbox"
                        checked={r.afterSession !== false}
                        onChange={(e) => {
                            set({ afterSession: e.target.checked });
                            notify(e.target.checked ? "You'll be asked to send the session report after each session" : 'No report prompt after sessions');
                        }}
                    />
                    <span>
                        <b>Offer the session report after each live session</b>
                        <small>
                            When a session ends, Vinner asks if you want to send the client a PDF of what they did: the plan, every set, personal bests and your notes, by WhatsApp or email. The timing report (time for every set and rest) is there too. You can also send it any time from Session history.
                        </small>
                    </span>
                </label>
                <Field label="Payment details on invoices">
                    <textarea
                        className="input"
                        rows={2}
                        value={note}
                        placeholder="For example: UPI navin@okhdfc · or bank transfer to A/c 1234 5678 90, IFSC HDFC0001234"
                        onChange={(e) => setNote(e.target.value)}
                        onBlur={() => {
                            if (note !== r.paymentNote) {
                                set({ paymentNote: note.trim() });
                                notify('Payment details saved');
                            }
                        }}
                    />
                </Field>
            </div>
        </section>
    );
};

/** After Navin ends sessions, offers to send each client their session report PDF (on unless switched off in Settings). */
export const ReportPrompt = () => {
    const { state, role, colors, update } = useStore();
    const trainer = role.kind === 'trainer';
    const on = state.reports?.afterSession !== false;
    const liveIds = state.sessions.filter((s) => s.status === 'live').map((s) => s.id);
    const [seen, setSeen] = useState<string[]>(liveIds);
    const [queue, setQueue] = useState<string[]>([]);
    const [sent, setSent] = useState<Record<string, string>>({});
    const [open, setOpen] = useState<{ id: string; kind: 'session' | 'timing' } | null>(null);
    const key = liveIds.join(',');
    useEffect(() => {
        const now = new Set(liveIds);
        // Only sessions that really happened (no-shows end as missed or cancelled)
        const ended = seen.filter((id) => !now.has(id)).filter((id) => state.sessions.find((x) => x.id === id)?.status === 'completed');
        setSeen(liveIds);
        if (trainer && on && ended.length) setQueue((q) => [...q, ...ended.filter((id) => !q.includes(id))]);
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [key]);
    if (!queue.length) return null;
    const sess = queue.map((id) => state.sessions.find((x) => x.id === id)).filter((s): s is NonNullable<typeof s> => !!s);
    const cur = open ? sess.find((s) => s.id === open.id) : undefined;
    const close = () => {
        setQueue([]);
        setSent({});
        setOpen(null);
    };
    if (cur && open) {
        const doc = open.kind === 'timing' ? timingDoc(state, colors, cur) : sessionDoc(state, colors, cur);
        if (doc)
            return (
                <SendDocModal
                    doc={doc}
                    onSent={(via) => setSent((x) => ({ ...x, [cur.id]: via }))}
                    onClose={() => setOpen(null)}
                />
            );
    }
    const one = sess.length === 1 ? sessionClient(state, sess[0]) : undefined;
    return (
        <Modal
            title={one ? `Send ${one.name.split(' ')[0]} the session report?` : 'Send the session reports?'}
            onClose={close}
            footer={
                <>
                    <button
                        className="btn ghost"
                        style={{ marginRight: 'auto' }}
                        onClick={() => {
                            update((s) => ({ ...s, reports: { ...(s.reports ?? { paymentNote: '', timingAfterSession: false }), afterSession: false } }));
                            close();
                        }}
                    >
                        Don't ask after sessions
                    </button>
                    <button className="btn primary" onClick={close}>
                        {Object.keys(sent).length ? 'Done' : 'Not now'}
                    </button>
                </>
            }
        >
            <p className="muted" style={{ fontSize: 13.5, margin: '0 0 10px' }}>
                The session is over. Vinner makes a PDF of the workout: the plan, every set done, personal bests and your notes. Check it, then send it on WhatsApp or by email.
            </p>
            {sess.map((s) => {
                const c = sessionClient(state, s);
                const r = sessionReport(state, s);
                const tm = timingOf(state, s);
                return (
                    <div key={s.id} className="reprow">
                        <div style={{ minWidth: 0, flex: 1 }}>
                            <b>{c?.name ?? 'Client'}</b>
                            <div className="muted" style={{ fontSize: 12.5 }}>
                                {r.plan?.name ?? 'Workout'}
                                {s.minutesAttended ? ` · ${s.minutesAttended} min` : ''}
                                {r.setsDone ? ` · ${r.setsDone} sets` : ' · no sets logged'}
                                {r.prs.length ? ` · ${r.prs.length} PB` : ''}
                            </div>
                        </div>
                        {sent[s.id] ? (
                            <span className="badge b-good">
                                <Icon name="check" size={12} /> {sent[s.id] === 'whatsapp' ? 'WhatsApp' : sent[s.id] === 'email' ? 'Emailed' : 'Saved'}
                            </span>
                        ) : null}
                        {tm && (
                            <button className="btn sm ghost" title="Workout timing report" onClick={() => setOpen({ id: s.id, kind: 'timing' })}>
                                <Icon name="clock" size={14} /> Timing
                            </button>
                        )}
                        <button className="btn sm primary" onClick={() => setOpen({ id: s.id, kind: 'session' })}>
                            <Icon name="send" size={14} /> Create and send
                        </button>
                    </div>
                );
            })}
        </Modal>
    );
};

export const docCss = `
.sendbox{display:flex;flex-direction:column;gap:12px}
.sendpreview{display:flex;flex-direction:column;align-items:flex-end;gap:6px;animation:rise .25s}
.sendpreview iframe{width:100%;height:min(68vh,620px);border:1px solid var(--line2);border-radius:12px;background:#525659}
.sendfile{display:flex;align-items:center;gap:12px;padding:12px;border:1px solid var(--line2);border-radius:14px;background:var(--bg)}
.sendfile b{display:block;font-size:13.5px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.sendfile small{font-size:12px;color:var(--muted)}
.sendpdf{flex:none;width:42px;height:50px;border-radius:8px;background:linear-gradient(160deg,var(--accent),var(--accent-deep,#9A3412));color:#fff;font-size:11px;font-weight:800;letter-spacing:.06em;display:inline-flex;align-items:flex-end;justify-content:center;padding-bottom:7px;box-shadow:0 6px 14px -6px rgba(var(--accent-rgb),.7);position:relative}
.sendpdf::before{content:'';position:absolute;top:0;right:0;border-width:0 12px 12px 0;border-style:solid;border-color:var(--surface) var(--surface) rgba(255,255,255,.35) rgba(255,255,255,.35);border-radius:0 8px 0 4px}
.sendto{display:flex;align-items:center;gap:6px 8px;flex-wrap:wrap;font-size:13.5px}
.sendto>span:first-child{color:var(--muted)}
.sendchip{display:inline-flex;align-items:center;gap:4px;padding:3px 9px;border-radius:999px;background:var(--line2);font-size:12.5px}
.sendchip.off{color:var(--bad);background:var(--bad-soft)}
.sendbtns{display:grid;grid-template-columns:repeat(auto-fit,minmax(150px,1fr));gap:8px}
.sendbtn{display:flex;align-items:center;gap:10px;padding:11px 12px;border:1px solid var(--line);border-radius:14px;background:var(--surface);color:var(--ink);font:inherit;text-align:left;cursor:pointer;transition:border-color .15s,transform .1s,box-shadow .15s}
.sendbtn:hover:not(:disabled){border-color:var(--accent);box-shadow:0 8px 18px -12px rgba(0,0,0,.35)}
.sendbtn:active:not(:disabled){transform:scale(.98)}
.sendbtn:disabled{opacity:.5;cursor:not-allowed}
.sendbtn span{display:flex;flex-direction:column;min-width:0}
.sendbtn b{font-size:14px}
.sendbtn small{font-size:11.5px;color:var(--muted)}
.sendbtn.mail svg{color:var(--accent)}
.sendbtn.wa{border-color:#25D36655}
.sendbtn.wa svg{color:#1FA855}
.sendstatus{display:flex;gap:8px;align-items:flex-start;padding:10px 12px;border-radius:12px;background:var(--good-soft);color:var(--good);font-size:13px;animation:rise .25s}
.sendstatus svg{flex:none;margin-top:1px}
.sendconfirm{display:flex;flex-direction:column;gap:10px;padding:12px;border:1px solid var(--accent);border-radius:14px;background:var(--bg);font-size:13.5px;animation:rise .25s}
.sendconfirmbtns{display:flex;justify-content:flex-end;gap:8px}
.reptoggle{display:flex;gap:12px;align-items:flex-start;cursor:pointer}
.reptoggle input{width:18px;height:18px;margin-top:2px;accent-color:var(--accent);flex:none}
.reptoggle b{display:block;font-size:14px}
.reptoggle small{display:block;font-size:12.5px;color:var(--muted);margin-top:2px}
.reprow{display:flex;align-items:center;gap:10px;padding:10px 0;border-top:1px solid var(--line2)}
.restpick{display:flex;align-items:center;gap:6px;flex-wrap:wrap;margin-top:8px;font-size:12.5px;color:var(--muted)}
.restpick .chip{height:28px;font-size:12.5px}
.restchip button+button{margin-left:4px}
.invsent{display:block;font-size:11.5px;color:var(--muted);margin-top:3px}
`;
