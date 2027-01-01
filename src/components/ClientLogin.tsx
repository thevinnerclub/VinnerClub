// Admin: create, change or remove a client's login.
import { ShareLogin } from './ShareLogin';
import { useState } from 'react';
import { generatePassword, makeLogin, SESSION_DAYS, usernameError, usernameFor, type ClientLogin } from '../auth';
import { ApiError, request } from '../cloud/api';
import type { Client } from '../data';
import { useStore } from '../store';
import { fmtDate, Icon, Modal } from '../ui';
import { BusyButton } from './Busy';
import { InviteClient } from './InviteClient';

export const ClientLoginModal = ({ client, onClose }: { client: Client; onClose: () => void }) => {
    const { state, update, notify, dataMode } = useStore();
    const existing = client.login;
    const first = client.name.split(' ')[0];
    const [username, setUsername] = useState(existing?.username ?? usernameFor(client.name, state, client.id));
    const [password, setPassword] = useState(existing ? '' : generatePassword());
    const [show, setShow] = useState(!existing);
    const [err, setErr] = useState('');
    const [done, setDone] = useState<{ username: string; password: string } | null>(null);
    const [sharing, setSharing] = useState(false);
    const [resetting, setResetting] = useState(false);
    const [inviting, setInviting] = useState(false);

    const put = (l?: ClientLogin) => update((s) => ({ ...s, clients: s.clients.map((c) => (c.id === client.id ? { ...c, login: l } : c)) }));

    const save = () => {
        const u = username.trim().toLowerCase();
        const e = usernameError(u, state, client.id);
        if (e) return setErr(e);
        if (!existing && !password) return setErr('Set a password.');
        if (password && password.length < 6) return setErr('Use at least 6 characters for the password.');
        const next: ClientLogin = password
            ? makeLogin(u, password, (existing?.version ?? 0) + 1)
            : { ...(existing as ClientLogin), username: u, updatedAt: new Date().toISOString() };
        const before = existing;
        put(next);
        notify(
            existing ? (password ? `Password changed for ${client.name}. Old sign-ins are ended.` : `Username updated for ${client.name}`) : `Login created for ${client.name}`,
            () => put(before),
        );
        if (password) setDone({ username: u, password });
        else onClose();
    };

    /** Cloud: the server makes a new one-time password (the client is asked to change it) and signs them out everywhere. */
    const resetOnServer = async () => {
        if (!window.confirm(`Reset ${first}'s password? A new one is made and ${first} is signed out on every device.`)) return;
        setErr('');
        setResetting(true);
        try {
            const r = await request<{ password: string }>('/api/auth/reset/manual', { method: 'POST', body: { target: `client:${client.id}` } });
            notify(`New password made for ${client.name}.`);
            setDone({ username: existing?.username ?? username, password: r.password });
        } catch (e) {
            setErr(e instanceof ApiError ? e.message : 'Could not reset the password.');
        } finally {
            setResetting(false);
        }
    };

    const remove = () => {
        const before = existing;
        put(undefined);
        notify(`Login removed for ${client.name}. They can no longer sign in.`, () => put(before));
        onClose();
    };

    // Cloud: a client without a login, or a coach who taps "Send invite link", goes through the invite flow
    if (dataMode === 'cloud' && (!existing || inviting)) return <InviteClient client={client} onClose={onClose} />;
    if (done || sharing) {
        return (
            <Modal
                title={done ? `Send ${first} their sign-in` : `Send ${first} the sign-in steps`}
                onClose={onClose}
                footer={
                    <button className="btn primary" onClick={onClose}>
                        Done
                    </button>
                }
            >
                <ShareLogin client={client} username={done?.username ?? existing?.username ?? username} password={done?.password} />
            </Modal>
        );
    }
    return (
        <Modal
            title={existing ? `Login for ${client.name}` : `Create a login for ${client.name}`}
            onClose={onClose}
            footer={
                <>
                    {existing && (
                        <button className="btn ghost danger" style={{ marginRight: 'auto' }} onClick={remove}>
                            <Icon name="trash" size={14} /> Remove login
                        </button>
                    )}
                    {existing && dataMode === 'cloud' && (
                        <BusyButton className="btn" busy={resetting} busyLabel="Resetting…" onClick={resetOnServer} title="Make a new one-time password">
                            <Icon name="repeat" size={14} /> Reset password
                        </BusyButton>
                    )}
                    {existing && dataMode === 'cloud' && (
                        <button className="btn" onClick={() => setInviting(true)} title="A one-use link and a temporary password, sent separately">
                            <Icon name="send" size={14} /> Send invite link
                        </button>
                    )}
                    {existing && (
                        <button className="btn" onClick={() => setSharing(true)} title="WhatsApp or email the sign-in steps (without the password)">
                            <Icon name="send" size={14} /> Send sign-in steps
                        </button>
                    )}
                    <button className="btn" onClick={onClose}>
                        Cancel
                    </button>
                    <button className="btn primary" onClick={save}>
                        {existing ? 'Save' : 'Create login'}
                    </button>
                </>
            }
        >
            {existing && (
                <p className="muted" style={{ fontSize: 13, margin: '0 0 12px' }}>
                    Login set up {fmtDate(existing.updatedAt)}. Type a new password to reset it; that signs {first} out on every device.
                </p>
            )}
            <div className="field">
                <label htmlFor="cl-user">Username</label>
                <input id="cl-user" className="input" autoCapitalize="none" spellCheck={false} value={username} onChange={(e) => setUsername(e.target.value)} />
            </div>
            <p className="muted" style={{ fontSize: 12.5, margin: '4px 0 12px' }}>
                {first} can also sign in with {client.email ? `${client.email} or ` : ''}
                {client.phone}.
            </p>
            <div className="field">
                <label htmlFor="cl-pass">{existing ? 'New password (leave empty to keep the current one)' : 'Password'}</label>
                <div className="row" style={{ gap: 6, flexWrap: 'nowrap' }}>
                    <div className="pwwrap" style={{ flex: 1 }}>
                        <input
                            id="cl-pass"
                            className="input num"
                            type={show ? 'text' : 'password'}
                            autoComplete="new-password"
                            value={password}
                            onChange={(e) => setPassword(e.target.value)}
                        />
                        <button type="button" className="pwtoggle" aria-label={show ? 'Hide password' : 'Show password'} onClick={() => setShow((s) => !s)}>
                            <Icon name={show ? 'eyeoff' : 'eye'} size={18} />
                        </button>
                    </div>
                    <button
                        className="btn"
                        onClick={() => {
                            setPassword(generatePassword());
                            setShow(true);
                        }}
                    >
                        <Icon name="repeat" size={14} /> Generate
                    </button>
                </div>
            </div>
            <p className="muted" style={{ fontSize: 12.5, margin: '8px 0 0' }}>
                At least 6 characters. Once signed in, {first} stays signed in for {SESSION_DAYS} days on that device.
            </p>
            {err && <div style={{ color: 'var(--bad)', marginTop: 12 }}>{err}</div>}
        </Modal>
    );
};
