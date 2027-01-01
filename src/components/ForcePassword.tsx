// Full-screen step after an invite or a first password set by Amit: the server refuses everything else until
// the person chooses their own password. The temporary password just typed is kept in memory only.
import { useState, type FormEvent } from 'react';
import { ApiError, request, saveToken, type CloudSession } from '../cloud/api';
import { useStore } from '../store';
import { Icon, Logo } from '../ui';
import { BusyButton } from './Busy';

let typed = '';
/** Remember the temporary password for the next step (memory only, never stored). */
export const rememberTemp = (pw: string) => {
    typed = pw;
};

/** The same rules as the server (passwordProblem): 10 to 128 characters and at least 3 of lower, upper, digit, symbol. */
export const passwordHint = (pw: string): string => {
    if (pw.length < 10) return 'Use at least 10 characters.';
    if (pw.length > 128) return 'Use at most 128 characters.';
    const classes = [/[a-z]/, /[A-Z]/, /\d/, /[^A-Za-z0-9]/].filter((r) => r.test(pw)).length;
    return classes < 3 ? 'Mix at least 3 of: lower case, UPPER CASE, numbers, symbols.' : '';
};

export const ForcePassword = () => {
    const { notify, forceDone, signOut } = useStore();
    const [oldPw, setOldPw] = useState(typed);
    const [newPw, setNewPw] = useState('');
    const [again, setAgain] = useState('');
    const [show, setShow] = useState(false);
    const [err, setErr] = useState('');
    const [busy, setBusy] = useState(false);
    const hint = newPw ? passwordHint(newPw) : '';

    const submit = async (e: FormEvent) => {
        e.preventDefault();
        if (busy) return;
        if (!oldPw) return setErr('Enter the temporary password.');
        const why = passwordHint(newPw);
        if (why) return setErr(why);
        if (newPw !== again) return setErr("The two new passwords don't match.");
        if (newPw === oldPw) return setErr('Pick a password different from the temporary one.');
        setBusy(true);
        setErr('');
        try {
            const r = await request<{ token: string; session: CloudSession }>('/api/auth/password', { method: 'POST', body: { oldPassword: oldPw, newPassword: newPw } });
            saveToken(r.token, r.session);
            typed = '';
            notify('Password changed. Welcome to Vinner.');
            forceDone();
        } catch (ex) {
            setErr(ex instanceof ApiError ? ex.message : 'Could not change the password. Please try again.');
            setBusy(false);
        }
    };

    return (
        <div className="login">
            <div className="loginart">
                <div className="sbrand">
                    <Logo size={44} motion="intro" /> Vinner
                </div>
                <p>One last step before you start: choose a password that only you know.</p>
            </div>
            <form className="logincard" onSubmit={(e) => void submit(e)} noValidate>
                <h1>Choose your password</h1>
                <p className="muted" style={{ margin: 0, fontSize: 13.5 }}>
                    The temporary password only works once. Pick your own, then add your details.
                </p>
                {!typed && (
                    <div className="field">
                        <label htmlFor="fp-old">Temporary password</label>
                        <input id="fp-old" className="input" type="password" autoComplete="current-password" value={oldPw} onChange={(e) => setOldPw(e.target.value)} />
                    </div>
                )}
                <div className="field">
                    <label htmlFor="fp-new">New password</label>
                    <div className="pwwrap">
                        <input id="fp-new" className="input" type={show ? 'text' : 'password'} autoComplete="new-password" value={newPw} onChange={(e) => setNewPw(e.target.value)} autoFocus />
                        <button type="button" className="pwtoggle" aria-label={show ? 'Hide password' : 'Show password'} onClick={() => setShow((s) => !s)}>
                            <Icon name={show ? 'eyeoff' : 'eye'} size={18} />
                        </button>
                    </div>
                    <small className="muted" style={{ color: hint ? 'var(--bad)' : undefined }}>
                        {newPw ? hint || 'Looks good.' : 'At least 10 characters, mixing 3 of: lower case, UPPER CASE, numbers, symbols.'}
                    </small>
                </div>
                <div className="field">
                    <label htmlFor="fp-again">New password again</label>
                    <input id="fp-again" className="input" type={show ? 'text' : 'password'} autoComplete="new-password" value={again} onChange={(e) => setAgain(e.target.value)} />
                </div>
                {err && (
                    <div className="loginerr" role="alert">
                        {err}
                    </div>
                )}
                <BusyButton className="btn primary" type="submit" busy={busy} busyLabel="Saving…" style={{ width: '100%', height: 44 }}>
                    <Icon name="lock" size={16} /> Save and continue
                </BusyButton>
                <p className="muted" style={{ margin: 0, fontSize: 12.5 }}>
                    <button type="button" className="btn ghost sm" style={{ padding: 0, height: 'auto', textDecoration: 'underline' }} onClick={signOut}>
                        Sign out
                    </button>
                </p>
            </form>
        </div>
    );
};
