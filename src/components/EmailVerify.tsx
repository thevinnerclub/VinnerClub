// My profile (client): my email, and confirming it's mine. Only a verified email gets calendar events and
// emails from Vinner. Two ways: sign in with that Google account, or a 6-digit code sent to the email.
import { useEffect, useState } from 'react';
import { ApiError, request } from '../cloud/api';
import { isEmailVerified, isGmail, waHref, type Client } from '../data';
import { useNow, useStore } from '../store';
import { Icon } from '../ui';
import { BusyButton } from './Busy';

interface VStatus {
    email: string;
    verified: boolean;
    at: string | null;
    google: boolean;
    code: boolean;
}

export const EmailVerify = ({ c }: { c: Client }) => {
    const { update, notify, state, dataMode, syncNow } = useStore();
    const coach = state.trainer.name.split(' ')[0];
    const verified = isEmailVerified(c);
    const [st, setSt] = useState<VStatus | null>(null);
    const [editing, setEditing] = useState(!c.email);
    const [draft, setDraft] = useState(c.email);
    const [step, setStep] = useState<'idle' | 'sent'>('idle');
    const [code, setCode] = useState('');
    const [busy, setBusy] = useState('');
    const [err, setErr] = useState('');
    const [locked, setLocked] = useState(false);
    const [resendAt, setResendAt] = useState(0);
    const now = useNow(1000);
    const wait = Math.max(0, Math.ceil((resendAt - now) / 1000));
    const gmail = isGmail(c.email);
    const cloud = dataMode === 'cloud';
    const coachWa = state.trainer.phone || '';
    useEffect(() => {
        if (!cloud || !c.email) return;
        request<VStatus>('/api/verify/status', { timeout: 8000 })
            .then(setSt)
            .catch(() => setSt(null));
    }, [cloud, c.email, verified]);

    const saveEmail = () => {
        const e = draft.trim();
        if (e && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e)) return setErr("That email doesn't look right.");
        setErr('');
        const before = c.email;
        update((s) => ({ ...s, clients: s.clients.map((x) => (x.id === c.id ? { ...x, email: e } : x)) }));
        setEditing(false);
        setStep('idle');
        if (e !== before) notify(e ? 'Email saved. Now confirm it is yours.' : 'Email removed', () => update((s) => ({ ...s, clients: s.clients.map((x) => (x.id === c.id ? { ...x, email: before } : x)) })));
    };
    const run = async (what: string, f: () => Promise<void>) => {
        setBusy(what);
        setErr('');
        try {
            await f();
        } catch (e) {
            setErr(e instanceof ApiError ? e.message : String(e));
        } finally {
            setBusy('');
        }
    };
    const google = () =>
        run('google', async () => {
            syncNow();
            const r = await request<{ url?: string; verified?: boolean }>('/api/verify/google', { method: 'POST', body: { origin: window.location.origin } });
            if (r.url) window.location.href = r.url;
        });
    const send = () =>
        run('send', async () => {
            syncNow();
            try {
                await request('/api/verify/code/send', { method: 'POST', body: {}, timeout: 20000 });
            } catch (e) {
                const s = e instanceof ApiError && e.status === 429 ? /(\d+) seconds/.exec(e.message) : null;
                if (s) setResendAt(Date.now() + Number(s[1]) * 1000);
                throw e;
            }
            setResendAt(Date.now() + 60000);
            setLocked(false);
            setStep('sent');
            setCode('');
            notify(`Code sent to ${c.email}. Check your inbox (and spam).`);
        });
    const check = () =>
        run('check', async () => {
            try {
                await request('/api/verify/code/check', { method: 'POST', body: { code } });
            } catch (e) {
                if (e instanceof ApiError && e.status === 429) setLocked(true);
                throw e;
            }
            notify('Email confirmed. Calendar events and emails will come to it.');
            setStep('idle');
            syncNow();
        });

    return (
        <div className={`card cpcard evcard${verified ? ' ok' : c.email ? ' todo' : ''}`}>
            <style>{emailVerifyCss}</style>
            <h3>
                <Icon name="mail" size={16} /> My email
                {verified ? <span className="evbadge ok"><Icon name="check" size={12} /> Verified</span> : c.email ? <span className="evbadge">Not verified</span> : null}
            </h3>
            {editing ? (
                <div className="evedit">
                    <input className="input" type="email" inputMode="email" autoComplete="email" placeholder="you@gmail.com" value={draft} onChange={(e) => setDraft(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && saveEmail()} />
                    <button className="btn sm primary" onClick={saveEmail}>
                        Save
                    </button>
                    {c.email && (
                        <button className="btn sm ghost" onClick={() => { setEditing(false); setDraft(c.email); }}>
                            Cancel
                        </button>
                    )}
                </div>
            ) : (
                <div className="evrow">
                    <b>{c.email || 'No email yet'}</b>
                    <button className="btn sm ghost" onClick={() => { setEditing(true); setDraft(c.email); }}>
                        {c.email ? 'Change' : 'Add'}
                    </button>
                </div>
            )}
            {!c.email && <p className="evnote">Add the email you use (a Gmail works best). {coach}'s session invites and Vinner emails go there once you confirm it.</p>}
            {c.email && verified && (
                <p className="evnote">
                    Confirmed{c.emailVerified?.how === 'google' ? ' with Google' : c.emailVerified?.how === 'coach' ? ` by ${coach}` : ''}. Calendar events and emails come here. Changing it means confirming the new one.
                </p>
            )}
            {c.email && !verified && !editing && (
                <>
                    <p className="evnote">Confirm it's yours so {coach}'s session invites and Vinner emails can be sent to it. Until then you won't get any.</p>
                    {!cloud ? (
                        null
                    ) : !gmail ? (
                        <p className="evnote">Only Gmail addresses are confirmed with a code. {coach} will approve your email.</p>
                    ) : step === 'sent' ? (
                        <>
                            <p className="evnote">{locked ? 'Too many wrong codes. Request a new code.' : 'We sent a 6-digit code to your Gmail. It works for 10 minutes and only once.'}</p>
                            <div className="evcode">
                                {!locked && (
                                    <>
                                        <input className="input" inputMode="numeric" autoComplete="one-time-code" maxLength={6} placeholder="6-digit code" value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, '').slice(0, 6))} onKeyDown={(e) => e.key === 'Enter' && code.length === 6 && void check()} autoFocus />
                                        <BusyButton className="btn sm primary" disabled={code.length !== 6 || !!busy} busy={busy === 'check'} busyLabel="Checking…" onClick={() => void check()}>
                                            Confirm
                                        </BusyButton>
                                    </>
                                )}
                                <BusyButton className="btn sm ghost" disabled={!!busy || wait > 0} busy={busy === 'send'} busyLabel="Sending…" onClick={() => void send()}>
                                    {wait > 0 ? `Send again in ${wait}s` : locked ? 'Send a new code' : 'Send again'}
                                </BusyButton>
                            </div>
                        </>
                    ) : (
                        <div className="evbtns">
                            {(st?.google ?? true) && (
                                <BusyButton className="btn sm primary" disabled={!!busy} busy={busy === 'google'} busyLabel="Opening Google…" onClick={() => void google()}>
                                    <span className="evg" aria-hidden>G</span> Verify with Google
                                </BusyButton>
                            )}
                            {(st?.code ?? false) && (
                                <BusyButton className="btn sm" disabled={!!busy} busy={busy === 'send'} busyLabel="Sending…" onClick={() => void send()}>
                                    <Icon name="mail" size={14} /> Email me a code
                                </BusyButton>
                            )}
                        </div>
                    )}
                    {gmail && (!cloud || (st && !st.google && !st.code)) && (
                        <div className="evask">
                            <p className="evnote">For now {coach} confirms it for you. Send him a message, he'll tick it on his side.</p>
                            {coachWa && (
                                <a className="btn sm primary" href={waHref(coachWa, `Hi ${coach}, please confirm my email on Vinner: ${c.email}`)} target="_blank" rel="noopener noreferrer">
                                    <Icon name="chat" size={14} /> Ask {coach} to confirm
                                </a>
                            )}
                        </div>
                    )}
                </>
            )}
            {err && <p className="everr">{err}</p>}
        </div>
    );
};

/** Navin's side (client window): confirm the email himself after checking it with the client. */
export const CoachConfirmEmail = ({ c }: { c: Client }) => {
    const { update, notify, dataMode, syncNow } = useStore();
    const [ask, setAsk] = useState(false);
    const [busy, setBusy] = useState(false);
    const verified = isEmailVerified(c);
    if (!c.email || !isGmail(c.email)) return null; // other addresses are approved in the approval list
    const first = c.name.split(' ')[0];
    const apply = async (on: boolean) => {
        setBusy(true);
        try {
            if (dataMode === 'cloud') {
                syncNow();
                await request('/api/verify/coach', { method: 'POST', body: { clientId: c.id, off: !on } });
                syncNow();
            } else {
                const v = on ? { email: c.email.trim().toLowerCase(), at: new Date().toISOString(), how: 'coach' as const } : undefined;
                update((s) => ({ ...s, clients: s.clients.map((x) => (x.id === c.id ? { ...x, emailVerified: v } : x)) }));
            }
            notify(on ? `${first}'s email is confirmed. Invites and emails can go to it.` : `${first}'s email is no longer confirmed.`);
            setAsk(false);
        } catch (e) {
            notify(e instanceof ApiError ? e.message : "Couldn't change it. Try again.");
        } finally {
            setBusy(false);
        }
    };
    if (verified)
        return c.emailVerified?.how === 'coach' ? (
            <BusyButton className="linkbtn evcoach" busy={busy} busyLabel="Saving…" onClick={() => void apply(false)} title="Undo your confirmation">
                Undo
            </BusyButton>
        ) : null;
    return ask ? (
        <span className="evcoachask">
            <small>Only if {first} told you this address is right.</small>
            <BusyButton className="btn sm primary" busy={busy} busyLabel="Saving…" onClick={() => void apply(true)}>
                Yes, confirm
            </BusyButton>
            <button className="btn sm ghost" onClick={() => setAsk(false)}>
                Cancel
            </button>
        </span>
    ) : (
        <button className="btn sm evcoach" onClick={() => setAsk(true)}>
            <Icon name="check" size={13} /> Mark confirmed
        </button>
    );
};

export const emailVerifyCss = `
.evask{display:flex;flex-direction:column;align-items:flex-start;gap:8px}
.evcoach{margin-left:6px}
.evcoachask{display:flex;flex-wrap:wrap;align-items:center;gap:6px;width:100%;margin-top:6px}
.evcoachask small{flex:1 1 100%;color:var(--muted);font-size:12.5px}
.evcard h3{display:flex;align-items:center;gap:8px}
.evbadge{margin-left:auto;display:inline-flex;align-items:center;gap:4px;font-size:11.5px;font-weight:800;padding:2px 8px;border-radius:99px;background:color-mix(in srgb,#F59E0B 18%,transparent);color:#9A6700}
.evbadge.ok{background:color-mix(in srgb,var(--good) 16%,transparent);color:var(--good)}
.evcard.todo{border-color:color-mix(in srgb,#F59E0B 50%,var(--line))}
.evrow{display:flex;align-items:center;gap:8px;justify-content:space-between}
.evrow b{font-size:15px;overflow-wrap:anywhere}
.evedit,.evcode,.evbtns{display:flex;gap:8px;flex-wrap:wrap;align-items:center;margin-top:4px}
.evedit .input{flex:1 1 200px}
.evcode .input{width:150px;letter-spacing:.3em;font-variant-numeric:tabular-nums;font-size:18px}
.evnote{margin:8px 0 0;font-size:13px;color:var(--muted)}
.everr{margin:8px 0 0;font-size:13px;color:var(--bad)}
.evg{display:inline-grid;place-items:center;width:18px;height:18px;border-radius:50%;background:#fff;color:#4285F4;font-weight:900;font-size:12px}
`;
