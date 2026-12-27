// Sending a client their sign-in: the message with the link, username, password and first steps,
// by WhatsApp, email, the phone's share sheet, or copied.
import { useState } from 'react';
import { SESSION_DAYS } from '../auth';
import { waHref, waOf, type Client } from '../data';
import { useStore } from '../store';
import { Icon } from '../ui';

export const appLink = () => `${window.location.origin}${import.meta.env.BASE_URL || '/'}#login`;
const localOnly = () => /^(localhost|127\.0\.0\.1|\[::1\])$/.test(window.location.hostname);

export const welcomeText = (o: { client: Client; coach: string; username: string; password?: string }) => {
    const first = o.client.name.split(' ')[0];
    const coachFirst = o.coach.split(' ')[0];
    return [
        `Hi ${first}! 👋 Welcome to Vinner, your training portal with ${coachFirst}.`,
        '',
        'How to sign in:',
        `1. Open ${appLink()}`,
        `2. Username: ${o.username}`,
        o.password ? `3. Password: ${o.password}` : `3. Password: the one ${coachFirst} gave you`,
        `   (your mobile number${o.client.email ? ' or email' : ''} also works as the username)`,
        '',
        'After you sign in (2 minutes):',
        '• Finish your profile: photo, address, goal and weight',
        '• Confirm your email, so session invites reach your calendar',
        `• Turn on alerts, so your phone rings when ${coachFirst} starts the session`,
        '• On your phone: Share › Add to Home Screen, to open Vinner like an app',
        '',
        `You stay signed in for ${SESSION_DAYS} days. See you at training! 💪`,
        `– ${o.coach}`,
    ].join('\n');
};

export const ShareLogin = ({ client, username, password }: { client: Client; username: string; password?: string }) => {
    const { state, notify } = useStore();
    const [text, setText] = useState(() => welcomeText({ client, coach: state.trainer.name, username, password }));
    const [copied, setCopied] = useState(false);
    const wa = waHref(waOf(client), text);
    const mail = client.email ? `mailto:${encodeURIComponent(client.email)}?subject=${encodeURIComponent('Your Vinner sign-in')}&body=${encodeURIComponent(text)}` : '';
    const canShare = typeof navigator.share === 'function';
    const copy = () =>
        navigator.clipboard
            ?.writeText(text)
            .then(() => {
                setCopied(true);
                notify('Copied');
            })
            .catch(() => setCopied(false));
    return (
        <div className="shl">
            <style>{shareLoginCss}</style>
            {localOnly() && (
                <div className="shlwarn">
                    <Icon name="flame" size={14} /> The link is <code>{window.location.host}</code>, which only works on this computer. Open Vinner from its real address (the deployed site) before sending, or edit the link below.
                </div>
            )}
            <div className="shlbtns">
                <a className="btn primary shlwa" href={wa} target="_blank" rel="noopener noreferrer">
                    <Icon name="chat" size={16} /> WhatsApp {client.name.split(' ')[0]}
                </a>
                {mail ? (
                    <a className="btn" href={mail}>
                        <Icon name="mail" size={16} /> Email
                    </a>
                ) : (
                    <button className="btn" disabled title="No email for this client yet">
                        <Icon name="mail" size={16} /> Email
                    </button>
                )}
                {canShare && (
                    <button className="btn" onClick={() => void navigator.share({ title: 'Your Vinner sign-in', text }).catch(() => undefined)}>
                        <Icon name="share" size={16} /> Share
                    </button>
                )}
                <button className="btn" onClick={() => void copy()}>
                    <Icon name={copied ? 'check' : 'copy'} size={16} /> {copied ? 'Copied' : 'Copy'}
                </button>
            </div>
            <label className="shllab" htmlFor="shl-text">
                Message <small>(you can edit it)</small>
            </label>
            <textarea id="shl-text" className="input shltext" rows={15} value={text} onChange={(e) => setText(e.target.value)} />
            <small className="muted">
                WhatsApp opens a chat with {waOf(client)} with this message filled in; you press send.
                {password ? ' The password is only shown now: Vinner keeps a scrambled copy, so send it before closing.' : ''}
            </small>
        </div>
    );
};

export const shareLoginCss = `
.shl{display:flex;flex-direction:column;gap:10px}
.shlbtns{display:flex;gap:8px;flex-wrap:wrap}
.shlwa{background:#25D366!important;border-color:#25D366!important;color:#06311A!important}
.shllab{font-size:13px;font-weight:600}
.shllab small{font-weight:400;color:var(--muted)}
.shltext{font-family:inherit;font-size:13.5px;line-height:1.45;resize:vertical}
.shlwarn{font-size:13px;padding:8px 10px;border-radius:10px;background:color-mix(in srgb,#F59E0B 14%,transparent)}
.shlwarn code{font-size:12px}
`;
