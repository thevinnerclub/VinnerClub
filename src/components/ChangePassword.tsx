// Change your own password (every role). Other devices are signed out; this one stays signed in.
import { useState } from 'react';
import { ApiError, request, saveToken, type CloudSession } from '../cloud/api';
import { useStore } from '../store';
import { Icon, Modal } from '../ui';
import { BusyButton } from './Busy';

export const ChangePassword = ({ onClose }: { onClose: () => void }) => {
    const { notify } = useStore();
    const [oldPw, setOldPw] = useState('');
    const [newPw, setNewPw] = useState('');
    const [again, setAgain] = useState('');
    const [show, setShow] = useState(false);
    const [err, setErr] = useState('');
    const [busy, setBusy] = useState(false);

    const save = async () => {
        if (!oldPw) return setErr('Enter your current password.');
        if (newPw.length < 8) return setErr('Use at least 8 characters for the new password.');
        if (newPw !== again) return setErr("The two new passwords don't match.");
        if (newPw === oldPw) return setErr('Pick a password different from the current one.');
        setBusy(true);
        setErr('');
        try {
            const r = await request<{ token: string; session: CloudSession }>('/api/auth/password', { method: 'POST', body: { oldPassword: oldPw, newPassword: newPw } });
            saveToken(r.token, r.session);
            notify('Password changed. Your other devices are signed out.');
            onClose();
        } catch (e) {
            setErr(e instanceof ApiError ? e.message : 'Could not change the password. Please try again.');
            setBusy(false);
        }
    };

    return (
        <Modal
            title="Change password"
            onClose={onClose}
            footer={
                <>
                    <button className="btn" onClick={onClose}>
                        Cancel
                    </button>
                    <BusyButton className="btn primary" onClick={save} busy={busy} busyLabel="Saving…">
                        Change password
                    </BusyButton>
                </>
            }
        >
            <div className="field">
                <label htmlFor="cp-old">Current password</label>
                <input id="cp-old" className="input" type="password" autoComplete="current-password" value={oldPw} onChange={(e) => setOldPw(e.target.value)} autoFocus />
            </div>
            <div className="field">
                <label htmlFor="cp-new">New password (at least 8 characters)</label>
                <div className="pwwrap">
                    <input id="cp-new" className="input" type={show ? 'text' : 'password'} autoComplete="new-password" value={newPw} onChange={(e) => setNewPw(e.target.value)} />
                    <button type="button" className="pwtoggle" aria-label={show ? 'Hide password' : 'Show password'} onClick={() => setShow((s) => !s)}>
                        <Icon name={show ? 'eyeoff' : 'eye'} size={18} />
                    </button>
                </div>
            </div>
            <div className="field">
                <label htmlFor="cp-again">New password again</label>
                <input id="cp-again" className="input" type={show ? 'text' : 'password'} autoComplete="new-password" value={again} onChange={(e) => setAgain(e.target.value)} />
            </div>
            {err && <div style={{ color: 'var(--bad)', marginTop: 12 }}>{err}</div>}
        </Modal>
    );
};
