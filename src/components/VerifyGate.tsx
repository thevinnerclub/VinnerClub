// Full-screen step for a signed-in client whose email is not confirmed yet. Only shown when the server asks for it
// (HYBRIX_REQUIRE_VERIFIED is on); otherwise the server never sends verification_required and this stays unused.
import { useEffect, useState } from 'react';
import { ApiError, request } from '../cloud/api';
import { useNow, useStore } from '../store';
import { Icon } from '../ui';
import { BusyButton, InlineLoading } from './Busy';

interface VStatus {
    email: string;
    verified: boolean;
    access: { status: string; isGmail: boolean };
}

export const VerifyGate = () => {
    const { signOut, verifyDone, notify } = useStore();
    const now = useNow(1000);
    const [st, setSt] = useState<VStatus | null>(null);
    const [step, setStep] = useState<'idle' | 'sent'>('idle');
    const [code, setCode] = useState('');
    const [busy, setBusy] = useState('');
    const [err, setErr] = useState('');
    const [locked, setLocked] = useState(false);
    const [resendAt, setResendAt] = useState(0);
    const wait = Math.max(0, Math.ceil((resendAt - now) / 1000));

    useEffect(() => {
        request<VStatus>('/api/verify/status', { timeout: 8000 })
            .then((s) => {
                setSt(s);
                if (s.verified) verifyDone();
            })
            .catch((e: unknown) => setErr(e instanceof ApiError ? e.message : String(e)));
    }, [verifyDone]);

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
    const send = () =>
        run('send', async () => {
            try {
                await request('/api/verify/code/send', { method: 'POST', body: {}, timeout: 20000 });
            } catch (e) {
                const s = e instanceof ApiError && e.status === 429 ? /(\d+) seconds/.exec(e.message) : null;
                if (s) setResendAt(Date.now() + Number(s[1]) * 1000);
                throw e;
            }
            setResendAt(Date.now() + 60000);
            setLocked(false);
            setCode('');
            setStep('sent');
        });
    const check = () =>
        run('check', async () => {
            try {
                await request('/api/verify/code/check', { method: 'POST', body: { code } });
            } catch (e) {
                if (e instanceof ApiError && e.status === 429) setLocked(true);
                throw e;
            }
            notify('Email confirmed.');
            verifyDone();
        });

    const gmail = st?.access?.isGmail ?? false;
    return (
        <div className="login" role="main">
            <div className="logincard" style={{ margin: 'auto' }}>
                <h1>
                    <Icon name="mail" size={20} /> Confirm your email
                </h1>
                {!st && !err && <p className="muted"><InlineLoading label="Checking…" /></p>}
                {st && !gmail && <p className="muted">Your account is waiting for approval from your coach. You can use Vinner once it is approved.</p>}
                {st && gmail && (
                    <>
                        <p className="muted" style={{ margin: 0 }}>
                            Confirm that <b>{st.email}</b> is yours. We send a 6-digit code to it. The code works for 10 minutes.
                        </p>
                        {step === 'idle' ? (
                            <BusyButton className="btn primary" busy={busy === 'send'} busyLabel="Sending…" onClick={() => void send()}>
                                Email me a code
                            </BusyButton>
                        ) : (
                            <>
                                {locked ? (
                                    <p className="muted">Too many wrong codes. Request a new code.</p>
                                ) : (
                                    <div className="field">
                                        <input className="input" inputMode="numeric" autoComplete="one-time-code" maxLength={6} placeholder="6-digit code" value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, '').slice(0, 6))} onKeyDown={(e) => e.key === 'Enter' && code.length === 6 && void check()} autoFocus />
                                    </div>
                                )}
                                {!locked && (
                                    <BusyButton className="btn primary" disabled={!!busy || code.length !== 6} busy={busy === 'check'} busyLabel="Checking…" onClick={() => void check()}>
                                        Confirm
                                    </BusyButton>
                                )}
                                <BusyButton className="btn ghost" disabled={!!busy || wait > 0} busy={busy === 'send'} busyLabel="Sending…" onClick={() => void send()}>
                                    {wait > 0 ? `Send again in ${wait}s` : locked ? 'Send a new code' : 'Send again'}
                                </BusyButton>
                            </>
                        )}
                    </>
                )}
                {err && (
                    <div className="loginerr" role="alert">
                        {err}
                    </div>
                )}
                <button className="btn ghost sm" onClick={signOut}>
                    Sign out
                </button>
            </div>
        </div>
    );
};
