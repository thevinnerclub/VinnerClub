// Sign-in screen for the admin and clients.
import { useState, type FormEvent } from 'react';
import { SESSION_DAYS } from '../auth';
import { ReelCard } from '../fun/ReelCard';
import { loginReel } from '../fun/reelClips';
import { quoteOfDay } from '../fun/quotes';
import { useNow, useStore } from '../store';
import { Icon, Logo } from '../ui';
import { ForgotPassword, readResetToken } from './ForgotPassword';
import { BusyButton } from './Busy';

export const LoginScreen = ({ onBack }: { onBack?: () => void }) => {
    const { state, signIn, dataMode } = useStore();
    const [resetToken] = useState(readResetToken); // from the link in the password email (#reset=<token>)
    const [forgot, setForgot] = useState(!!resetToken);
    const now = useNow(1000);
    const [username, setUsername] = useState('');
    const [password, setPassword] = useState('');
    const [show, setShow] = useState(false);
    const [keep, setKeep] = useState(true);
    const [err, setErr] = useState('');
    const [fails, setFails] = useState(0);
    const [lockUntil, setLockUntil] = useState(0);
    const [busy, setBusy] = useState(false);
    const coach = state.trainer.name;
    const locked = lockUntil > now;

    const submit = (e: FormEvent) => {
        e.preventDefault();
        if (locked || busy) return;
        if (!username.trim() || !password) {
            setErr('Enter your username and password.');
            return;
        }
        setBusy(true);
        setErr('');
        window.setTimeout(async () => {
            const error = await signIn(username, password, keep);
            setBusy(false);
            if (!error) return;
            const f = fails + 1;
            setErr(error);
            setPassword('');
            if (f >= 5) {
                setLockUntil(Date.now() + 30000);
                setFails(0);
            } else setFails(f);
        }, 40);
    };

    return (
        <div className="login">
            <div className="loginart">
                {onBack && (
                    <button type="button" className="loginback" onClick={onBack}>
                        <Icon name="left" size={16} /> About Vinner
                    </button>
                )}
                <div className="sbrand">
                    <Logo size={44} motion="intro" /> Vinner
                </div>
                <ReelCard className="rclogin" interval={4200} {...loginReel(state)} />
                <q className="heroquote">{quoteOfDay()}</q>
                <p>Strength, conditioning and cross training, coached live by {coach}.</p>
            </div>
            <form className="logincard" onSubmit={submit} noValidate>
                <h1>Sign in</h1>
                <p className="muted" style={{ margin: 0, fontSize: 13.5 }}>
                    Use the username {coach} gave you. Your email or mobile number works too.
                </p>
                <div className="field">
                    <label htmlFor="login-user">Username, email or mobile</label>
                    <input
                        id="login-user"
                        className="input"
                        autoComplete="username"
                        autoCapitalize="none"
                        spellCheck={false}
                        value={username}
                        onChange={(e) => setUsername(e.target.value)}
                        autoFocus
                    />
                </div>
                <div className="field">
                    <label htmlFor="login-pass">Password</label>
                    <div className="pwwrap">
                        <input
                            id="login-pass"
                            className="input"
                            type={show ? 'text' : 'password'}
                            autoComplete="current-password"
                            value={password}
                            onChange={(e) => setPassword(e.target.value)}
                        />
                        <button type="button" className="pwtoggle" aria-label={show ? 'Hide password' : 'Show password'} onClick={() => setShow((s) => !s)}>
                            <Icon name={show ? 'eyeoff' : 'eye'} size={18} />
                        </button>
                    </div>
                </div>
                <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 13.5 }}>
                    <input type="checkbox" checked={keep} onChange={(e) => setKeep(e.target.checked)} /> Keep me signed in
                </label>
                {err && !locked && (
                    <div className="loginerr" role="alert">
                        {err}
                    </div>
                )}
                {locked && (
                    <div className="loginerr" role="status">
                        Too many tries. Try again in {Math.ceil((lockUntil - now) / 1000)} seconds.
                    </div>
                )}
                <BusyButton className="btn primary" type="submit" busy={busy} busyLabel="Signing in…" disabled={locked} style={{ width: '100%', height: 44 }}>
                    <Icon name="lock" size={16} /> Sign in
                </BusyButton>
                <p className="muted" style={{ margin: 0, fontSize: 12.5 }}>
                    {keep ? `You stay signed in on this device for ${SESSION_DAYS} days, so you are not asked for your password again.` : 'You will be signed out when you close the browser.'}{' '}
                    {dataMode === 'cloud' ? (
                        <button type="button" className="btn ghost sm" style={{ padding: 0, height: 'auto', textDecoration: 'underline' }} onClick={() => setForgot(true)}>
                            Forgot password?
                        </button>
                    ) : (
                        <>Forgot your password? Ask {coach} to reset it.</>
                    )}
                </p>
                {forgot && <ForgotPassword initialUser={username} token={resetToken} onClose={() => setForgot(false)} />}
            </form>
        </div>
    );
};
