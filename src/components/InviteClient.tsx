// Admin (cloud mode): invite a client. Navin sets a temporary password, gets a one-use link (valid 72 hours) and
// shares it by Copy, WhatsApp, Email or the phone's share sheet. The temporary password is a separate block: it is
// never part of the link or the email, and it is only shown now.
import { useState } from 'react';
import { generatePassword } from '../auth';
import { ApiError, request } from '../cloud/api';
import { waHref, waOf, type Client } from '../data';
import { useStore } from '../store';
import { Icon, Modal } from '../ui';
import { BusyButton } from './Busy';
import { passwordHint } from './ForcePassword';
import { shareLoginCss } from './ShareLogin';

interface Created {
    token: string;
    link: string;
    expiresAt: number;
    username: string;
    password?: string;
}

const localOnly = () => /^(localhost|127\.0\.0\.1|\[::1\])$/.test(window.location.hostname);

/** The invite message: who, what, the link on its own line, three steps and when it expires. The password is not in it. */
export const inviteText = (o: { client: Client; coach: string; link: string; expiresAt: number }) => {
    const first = o.client.name.split(' ')[0];
    const coachFirst = o.coach.split(' ')[0];
    const until = new Date(o.expiresAt).toLocaleString(undefined, { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
    return [
        `Hi ${first}! 👋 ${coachFirst} invited you to Vinner, your training portal.`,
        '',
        'Your personal link:',
        o.link,
        '',
        'How to start (2 minutes):',
        '1. Open the link above',
        `2. Enter the temporary password (${coachFirst} sends it in a separate message)`,
        '3. Choose your own password and add your details',
        '',
        `The link works once and expires on ${until}.`,
        '',
        `See you at training! 💪`,
        `– ${o.coach}`,
    ].join('\n');
};

export const InviteClient = ({ client, onClose }: { client: Client; onClose: () => void }) => {
    const { state, notify } = useStore();
    const first = client.name.split(' ')[0];
    const [password, setPassword] = useState(generatePassword());
    const [show, setShow] = useState(true);
    const [busy, setBusy] = useState(false);
    const [err, setErr] = useState('');
    const [made, setMade] = useState<Created | null>(null);
    const [temp, setTemp] = useState('');
    const [text, setText] = useState('');
    const [copied, setCopied] = useState('');
    const [mailState, setMailState] = useState<'idle' | 'sending' | 'sent' | string>('idle');
    const hint = password ? passwordHint(password) : '';

    const create = async () => {
        if (password && passwordHint(password)) return setErr(passwordHint(password));
        setBusy(true);
        setErr('');
        try {
            const r = await request<Created>('/api/invites/create', { method: 'POST', body: { clientId: client.id, ...(password ? { password } : {}) } });
            const link = r.link || `${window.location.origin}${import.meta.env.BASE_URL || '/'}#invite=${r.token}`;
            setMade({ ...r, link });
            setTemp(r.password ?? password);
            setText(inviteText({ client, coach: state.trainer.name, link, expiresAt: r.expiresAt }));
            setPassword('');
        } catch (e) {
            setErr(e instanceof ApiError ? e.message : 'Could not create the invite.');
        } finally {
            setBusy(false);
        }
    };

    const copy = (what: string, value: string) =>
        navigator.clipboard
            ?.writeText(value)
            .then(() => {
                setCopied(what);
                notify('Copied');
                window.setTimeout(() => setCopied(''), 2500);
            })
            .catch(() => setCopied(''));

    const sendEmail = async () => {
        if (!made) return;
        setMailState('sending');
        try {
            await request('/api/invites/send', { method: 'POST', body: { clientId: client.id, token: made.token } });
            setMailState('sent');
        } catch (e) {
            setMailState(e instanceof ApiError ? e.message : 'Could not send the email.');
        }
    };

    if (!made)
        return (
            <Modal
                title={`Invite ${client.name}`}
                onClose={onClose}
                footer={
                    <>
                        <button className="btn" onClick={onClose}>
                            Cancel
                        </button>
                        <BusyButton className="btn primary" busy={busy} busyLabel="Creating…" onClick={create}>
                            <Icon name="send" size={14} /> Create invite
                        </BusyButton>
                    </>
                }
            >
                <p className="muted" style={{ fontSize: 13, margin: '0 0 12px' }}>
                    {first} gets a one-use link that works for 72 hours. You set a temporary password here; {first} must choose their own after opening the link. This signs {first} out on every device.
                </p>
                <div className="field">
                    <label htmlFor="inv-pass">Temporary password</label>
                    <div className="row" style={{ gap: 6, flexWrap: 'nowrap' }}>
                        <div className="pwwrap" style={{ flex: 1 }}>
                            <input id="inv-pass" className="input num" type={show ? 'text' : 'password'} autoComplete="new-password" autoCapitalize="none" spellCheck={false} value={password} onChange={(e) => setPassword(e.target.value)} />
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
                <p className="muted" style={{ fontSize: 12.5, margin: '8px 0 0', color: hint ? 'var(--bad)' : undefined }}>
                    {password ? hint || 'Strong enough.' : 'Leave empty and Vinner makes one for you.'} At least 10 characters with 3 of: lower case, UPPER CASE, numbers, symbols.
                </p>
                {err && <div style={{ color: 'var(--bad)', marginTop: 12 }}>{err}</div>}
            </Modal>
        );

    const wa = waHref(waOf(client), text);
    const waPw = waHref(waOf(client), `Your Vinner temporary password: ${temp}`);
    const canShare = typeof navigator.share === 'function';
    return (
        <Modal
            title={`Invite ready for ${first}`}
            onClose={onClose}
            footer={
                <button className="btn primary" onClick={onClose}>
                    Done
                </button>
            }
        >
            <div className="shl">
                <style>{shareLoginCss}</style>
                <style>{inviteCss}</style>
                {localOnly() && made.link.includes(window.location.host) && (
                    <div className="shlwarn">
                        <Icon name="flame" size={14} /> The link is <code>{window.location.host}</code>, which only works on this computer. Open Vinner from its real address (the deployed site), or set VINNER_PUBLIC_URL on the server, before sending.
                    </div>
                )}
                <div className="invblock">
                    <h4>1. Invite message</h4>
                    <div className="shlbtns">
                        <button className="btn" onClick={() => void copy('msg', text)}>
                            <Icon name={copied === 'msg' ? 'check' : 'copy'} size={16} /> {copied === 'msg' ? 'Copied' : 'Copy'}
                        </button>
                        <a className="btn primary shlwa" href={wa} target="_blank" rel="noopener noreferrer">
                            <Icon name="chat" size={16} /> WhatsApp
                        </a>
                        <button className="btn" disabled={!client.email || mailState === 'sending' || mailState === 'sent'} title={client.email ? `Email to ${client.email}` : 'No email for this client yet'} onClick={() => void sendEmail()}>
                            <Icon name={mailState === 'sent' ? 'check' : 'mail'} size={16} /> {mailState === 'sending' ? 'Sending…' : mailState === 'sent' ? 'Email sent' : 'Email'}
                        </button>
                        {canShare && (
                            <button className="btn" onClick={() => void navigator.share({ title: 'Your Vinner invite', text }).catch(() => undefined)}>
                                <Icon name="share" size={16} /> Share
                            </button>
                        )}
                    </div>
                    {mailState !== 'idle' && mailState !== 'sending' && mailState !== 'sent' && (
                        <small style={{ color: 'var(--bad)' }}>
                            {mailState}. You can still use Copy or WhatsApp.
                        </small>
                    )}
                    <textarea className="input shltext" rows={14} aria-label="Invite message" value={text} onChange={(e) => setText(e.target.value)} />
                    <small className="muted">The email has the same steps in a branded layout and goes only to {client.email || 'the address on file (none yet)'}.</small>
                </div>
                <div className="invblock">
                    <h4>2. Temporary password</h4>
                    <div className="invpw">
                        <code>{temp}</code>
                        <button className="btn sm" onClick={() => void copy('pw', temp)}>
                            <Icon name={copied === 'pw' ? 'check' : 'copy'} size={14} /> {copied === 'pw' ? 'Copied' : 'Copy'}
                        </button>
                        <a className="btn sm shlwa" href={waPw} target="_blank" rel="noopener noreferrer">
                            <Icon name="chat" size={14} /> Send separately on WhatsApp
                        </a>
                    </div>
                    <small className="muted">
                        Username: <b>{made.username}</b>. Shown only now: Vinner keeps a scrambled copy. Send it in a different message from the link.
                    </small>
                </div>
            </div>
        </Modal>
    );
};

const inviteCss = `
.invblock{display:flex;flex-direction:column;gap:8px;padding:12px;border:1px solid var(--line,#E3E7EA);border-radius:12px}
.invblock h4{margin:0;font-size:14px}
.invpw{display:flex;gap:8px;align-items:center;flex-wrap:wrap}
.invpw code{font-size:17px;font-weight:700;letter-spacing:.5px;padding:8px 12px;border-radius:10px;background:color-mix(in srgb,var(--accent,#EA580C) 10%,transparent);word-break:break-all}
`;