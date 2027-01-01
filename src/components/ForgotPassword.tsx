// Forgot password: a 6-digit code is emailed, then the person picks a new password.
import { useState } from 'react';
import { ApiError, request } from '../cloud/api';
import { useStore } from '../store';
import { Modal } from '../ui';
import { BusyButton } from './Busy';

// The emailed link opens Vinner at #reset=<token>. The token is read once and taken out of the address bar.
let linkToken: string | null = null;
export const readResetToken = () => {
    if (linkToken === null) {
        linkToken = /^#reset=([0-9a-f]{64})$/i.exec(window.location.hash)?.[1]?.toLowerCase() ?? '';
        if (linkToken) window.history.replaceState(null, '', `${window.location.pathname}${window.location.search}`);
    }
    return linkToken;
};
export const ForgotPassword = ({ initialUser = '', token = '', onClose }: { initialUser?: string; token?: string; onClose: () => void }) => {
    const { notify } = useStore();
    const [step, setStep] = useState<1 | 2>(token ? 2 : 1);
    const [username, setUsername] = useState(initialUser);
    const [code, setCode] = useState('');
    const [newPw, setNewPw] = useState('');
    const [msg, setMsg] = useState('');
    const [err, setErr] = useState('');
    const [busy, setBusy] = useState(false);

    const ask = async () => {
        if (!username.trim()) return setErr('Enter your username, email or mobile.');
        setBusy(true);
        setErr('');
        try {
            const r = await request<{ message: string }>('/api/auth/reset/request', { method: 'POST', body: { username }, auth: false });
            setMsg(r.message);
            setStep(2);
        } catch (e) {
            setErr(e instanceof ApiError ? e.message : 'Could not send the code. Please try again.');
        }
        setBusy(false);
    };
    const confirm = async () => {
        if (!token && !/^\d{6}$/.test(code.trim())) return setErr('The code has 6 digits.');
        if (newPw.length < 8) return setErr('Use at least 8 characters for the new password.');
        setBusy(true);
        setErr('');
        try {
            await request('/api/auth/reset/confirm', { method: 'POST', body: token ? { token, newPassword: newPw } : { username, code: code.trim(), newPassword: newPw }, auth: false });
            notify('Password changed. Sign in with your new password.');
            onClose();
        } catch (e) {
            setErr(e instanceof ApiError ? e.message : 'Could not change the password. Please try again.');
            setBusy(false);
        }
    };

    return (
        <Modal
            title="Forgot password"
            onClose={onClose}
            footer={
                <>
                    <button className="btn" onClick={onClose}>
                        Cancel
                    </button>
                    {step === 1 ? (
                        <BusyButton className="btn primary" onClick={ask} busy={busy} busyLabel="Sending…">
                            Email me a code
                        </BusyButton>
                    ) : (
                        <BusyButton className="btn primary" onClick={confirm} busy={busy} busyLabel="Saving…">
                            Set new password
                        </BusyButton>
                    )}
                </>
            }
        >
            {step === 1 ? (
                <div className="field">
                    <label htmlFor="fp-user">Username, email or mobile</label>
                    <input id="fp-user" className="input" autoCapitalize="none" spellCheck={false} value={username} onChange={(e) => setUsername(e.target.value)} autoFocus />
                    <p className="muted" style={{ fontSize: 12.5, margin: '8px 0 0' }}>
                        We email a 6-digit code to the address on your account. No email on your account? Ask your coach to reset your password.
                    </p>
                </div>
            ) : (
                <>
                    <p className="muted" style={{ fontSize: 13, margin: '0 0 12px' }}>{token ? 'Choose a new password for your Vinner account.' : msg}</p>
                    {!token && (
                        <div className="field">
                            <label htmlFor="fp-code">6-digit code</label>
                            <input id="fp-code" className="input num" inputMode="numeric" autoComplete="one-time-code" maxLength={6} value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, ''))} autoFocus />
                        </div>
                    )}
                    <div className="field">
                        <label htmlFor="fp-new">New password (at least 8 characters)</label>
                        <input id="fp-new" className="input" type="password" autoComplete="new-password" value={newPw} onChange={(e) => setNewPw(e.target.value)} />
                    </div>
                    {!token && (
                        <button className="btn ghost sm" onClick={() => setStep(1)}>
                            Send a new code
                        </button>
                    )}
                </>
            )}
            {err && <div style={{ color: 'var(--bad)', marginTop: 12 }}>{err}</div>}
        </Modal>
    );
};
