// The page a client lands on from their invite link (#invite=<64 hex>): they type the temporary password their
// coach sent separately. The link is removed from the address bar at once. The next step is choosing a new password.
import { useState, type FormEvent } from 'react';
import { ApiError, request, type CloudSession } from '../cloud/api';
import { useStore } from '../store';
import { Icon } from '../ui';
import { BusyButton } from './Busy';
import { rememberTemp } from './ForcePassword';

let linkToken: string | null = null;
/** The invite token from the address, read once and removed from the address bar. */
export const readInviteToken = () => {
    if (linkToken === null) {
        linkToken = /^#invite=([0-9a-f]{64})$/i.exec(window.location.hash)?.[1]?.toLowerCase() ?? '';
        if (linkToken) window.history.replaceState(null, '', `${window.location.pathname}${window.location.search}`);
    }
    return linkToken;
};

export const InviteAccept = ({ token, onClose }: { token: string; onClose: () => void }) => {
    const { acceptSession, state } = useStore();
    const [pw, setPw] = useState('');
    const [show, setShow] = useState(false);
    const [err, setErr] = useState('');
    const [busy, setBusy] = useState(false);

    const submit = async (e: FormEvent) => {
        e.preventDefault();
        if (busy) return;
        if (!pw) return setErr('Enter the temporary password from your coach.');
        setBusy(true);
        setErr('');
        try {
            const r = await request<{ token: string; session: CloudSession; tabsOff?: string[] }>('/api/auth/invite/redeem', { method: 'POST', body: { token, password: pw }, auth: false });
            rememberTemp(pw);
            acceptSession(r);
        } catch (ex) {
            setErr(ex instanceof ApiError ? ex.message : 'Could not open the invite. Please try again.');
            setBusy(false);
        }
    };

    return (
        <form className="logincard" onSubmit={(e) => void submit(e)} noValidate>
            <h1>Welcome to Vinner</h1>
            <p className="muted" style={{ margin: 0, fontSize: 13.5 }}>
                {state.trainer.name} invited you. Enter the temporary password {state.trainer.name.split(' ')[0]} sent you separately. Next you choose your own password and add your details.
            </p>
            <div className="field">
                <label htmlFor="inv-pass">Temporary password</label>
                <div className="pwwrap">
                    <input id="inv-pass" className="input" type={show ? 'text' : 'password'} autoComplete="one-time-code" autoCapitalize="none" spellCheck={false} value={pw} onChange={(e) => setPw(e.target.value)} autoFocus />
                    <button type="button" className="pwtoggle" aria-label={show ? 'Hide password' : 'Show password'} onClick={() => setShow((s) => !s)}>
                        <Icon name={show ? 'eyeoff' : 'eye'} size={18} />
                    </button>
                </div>
            </div>
            {err && (
                <div className="loginerr" role="alert">
                    {err}
                </div>
            )}
            <BusyButton className="btn primary" type="submit" busy={busy} busyLabel="Checking…" style={{ width: '100%', height: 44 }}>
                <Icon name="lock" size={16} /> Continue
            </BusyButton>
            <p className="muted" style={{ margin: 0, fontSize: 12.5 }}>
                The link works once. Already have a password?{' '}
                <button type="button" className="btn ghost sm" style={{ padding: 0, height: 'auto', textDecoration: 'underline' }} onClick={onClose}>
                    Sign in instead
                </button>
            </p>
        </form>
    );
};