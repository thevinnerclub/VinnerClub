// Automatic emails: Navin's settings card (Settings > General) and the client's own switches (My profile).
import { useEffect, useState } from 'react';
import { ApiError, request } from '../cloud/api';
import { isEmailVerified, type Client } from '../data';
import { useStore } from '../store';
import { fmtDay, fmtTime, Icon } from '../ui';
import { Callout, CardHead, SwitchRow } from './setCard';
import { BusyButton, LoadingBlock } from './Busy';

interface EmailSettings {
    on: boolean;
    invoices: boolean;
    receipts: boolean;
    paymentReminders: boolean;
    sessionReminders: boolean;
    reminderHours: number;
    changes: boolean;
}
interface Res {
    settings: EmailSettings;
    canSend: boolean;
    google: boolean;
    smtp: boolean;
    smtpFrom: string;
    serverless: boolean;
    verified: string[];
    unverified: string[];
    log: Array<{ at: string; kind: string; to: string; name: string; subject: string; error?: string }>;
}


export const EmailSettingsCard = () => {
    const { notify, dataMode, auth } = useStore();
    const [d, setD] = useState<Res | null>(null);
    const [err, setErr] = useState('');
    const [busy, setBusy] = useState(false);
    const load = () =>
        request<Res>('/api/emails', { timeout: 10000 })
            .then((r) => (setD(r), setErr('')))
            .catch((e) => setErr(e instanceof ApiError ? e.message : String(e)));
    useEffect(() => {
        if (dataMode === 'cloud') void load();
    }, [dataMode]);
    const icon = <span className="emic"><Icon name="mail" size={20} /></span>;
    const title = 'Emails to clients';
    const sub = d?.smtp ? `Sent from ${d.smtpFrom || 'the official address'}, only to clients who confirmed their email.` : 'Sent from your Gmail, only to clients who confirmed their email.';
    if (dataMode !== 'cloud' || err || !d)
        return (
            <section className="card xscard">
                <CardHead icon={icon} title={title} sub={sub} status={dataMode !== 'cloud' ? 'Needs the server' : err ? 'Error' : 'Loading…'} tone={err ? 'bad' : 'muted'} />
                {err && <Callout tone="bad">{err}</Callout>}
                {!err && dataMode === 'cloud' && <LoadingBlock label="Loading email settings…" rows={2} />}
            </section>
        );
    const s = d.settings;
    const mine = auth?.kind === 'admin';
    const save = async (p: Partial<EmailSettings>) => {
        const next = { ...s, ...p };
        setD({ ...d, settings: next });
        try {
            await request('/api/emails', { method: 'POST', body: next });
        } catch (e) {
            notify(e instanceof ApiError ? e.message : String(e));
            void load();
        }
    };
    const test = async () => {
        setBusy(true);
        try {
            const r = await request<{ result: string[] }>('/api/emails/test', { method: 'POST', body: {}, timeout: 30000 });
            notify(r.result.every((x) => x === 'sent') ? 'Two sample emails sent to your Gmail: a reminder and an invoice.' : `Not sent: ${r.result.join(', ')}`);
            void load();
        } catch (e) {
            notify(e instanceof ApiError ? e.message : String(e));
        } finally {
            setBusy(false);
        }
    };
    const off = !s.on || !mine;
    const status = !d.canSend ? 'Gmail not connected' : s.on ? 'On' : 'Off';
    const tone = !d.canSend ? 'warn' : s.on ? 'good' : 'muted';
    return (
        <section className={`card xscard${s.on && d.canSend ? ' on' : ''}`}>
            <CardHead icon={icon} title={title} sub={sub} status={status} tone={tone} />
            {!d.canSend && !d.smtp && (
                <Callout>
                    {d.google ? (
                        <>
                            <b>One step left:</b> in Google Calendar below, choose <b>Disconnect</b>, then <b>Connect</b> again and allow “Send email on your behalf”.
                        </>
                    ) : (
                        <>
                            <b>Not sending yet.</b> Emails go out from your own Gmail, so Google sign-in has to be set up once on the server. That's a job for Amit (technical
                            admin). After that, connect Google in the card below. Your choices here are kept until then.
                        </>
                    )}
                </Callout>
            )}
            <div className="xsmaster">
                <SwitchRow on={s.on} disabled={!mine} set={(v) => void save({ on: v })} label="Send automatic emails" sub={s.on ? 'The kinds switched on below go out by themselves.' : 'Nothing is sent to clients.'} />
            </div>
            <div className="xsgroups">
                <div className="xsgroup">
                    <small>Payments</small>
                    <SwitchRow disabled={off} on={s.invoices} set={(v) => void save({ invoices: v })} label="New invoice" sub="PDF attached, sent when you create it" />
                    <SwitchRow disabled={off} on={s.receipts} set={(v) => void save({ receipts: v })} label="Receipt when paid" sub="When you mark an invoice paid" />
                    <SwitchRow disabled={off} on={s.paymentReminders} set={(v) => void save({ paymentReminders: v })} label="Payment reminders" sub="A day before, then 1, 7 and 14 days late (10 am)" />
                </div>
                <div className="xsgroup">
                    <small>Sessions</small>
                    <SwitchRow
                        disabled={off}
                        on={s.sessionReminders}
                        set={(v) => void save({ sessionReminders: v })}
                        label="Session reminder"
                        sub="With the workout and a Join link"
                        extra={
                            <select
                                className="input"
                                aria-label="When to send the reminder"
                                disabled={off || !s.sessionReminders}
                                value={s.reminderHours}
                                onClick={(e) => e.preventDefault()}
                                onChange={(e) => void save({ reminderHours: Number(e.target.value) })}
                            >
                                {[2, 6, 12, 24, 48].map((h) => (
                                    <option key={h} value={h}>
                                        {h} h before
                                    </option>
                                ))}
                            </select>
                        }
                    />
                    <SwitchRow disabled={off} on={s.changes} set={(v) => void save({ changes: v })} label="Booked, moved or cancelled" sub="Not sent when Google Calendar already emails the invite" />
                </div>
            </div>
            <div className="xswho">
                <b>Who gets them</b>
                {d.verified.length + d.unverified.length === 0 ? (
                    <small>No clients with an email yet.</small>
                ) : (
                    <div className="xschips">
                        {d.verified.map((n) => (
                            <span key={n} className="xschip good">
                                <Icon name="check" size={12} /> {n}
                            </span>
                        ))}
                        {d.unverified.map((n) => (
                            <span key={n} className="xschip warn" title="Email not confirmed yet">
                                {n} · not confirmed
                            </span>
                        ))}
                    </div>
                )}
                <small>Clients confirm their email in My profile, or you tick “Mark confirmed” in their client window. Each client can also turn kinds of email off.</small>
            </div>
            {d.serverless && <Callout tone="muted" icon="clock">On Vercel only emails caused by a save go out (invoices, receipts, booked/moved/cancelled). Reminders need an always-on server.</Callout>}
            {d.log.length > 0 && (
                <div className="xslog">
                    <b style={{ fontSize: 13 }}>Recently sent</b>
                    <ul>
                        {d.log.slice(0, 6).map((x, i) => (
                            <li key={i} className={x.error ? 'bad' : ''}>
                                <span>
                                    <b>{x.kind}</b> to {x.name} · {fmtDay(x.at)}, {fmtTime(x.at)}
                                </span>
                                <small>{x.error ? `Failed: ${x.error}` : x.subject}</small>
                            </li>
                        ))}
                    </ul>
                </div>
            )}
            <div className="xsfoot">
                {mine && d.canSend && (
                    <BusyButton className="btn sm" busy={busy} busyLabel="Sending…" onClick={() => void test()}>
                        <Icon name="send" size={14} /> Send me a sample
                    </BusyButton>
                )}
                <span className="sp" />
                <button className="btn sm ghost" onClick={() => void load()}>
                    <Icon name="repeat" size={13} /> Refresh
                </button>
            </div>
        </section>
    );
};

/** My profile (client): which emails I get. */
export const MyEmails = ({ c }: { c: Client }) => {
    const { update, notify, state } = useStore();
    const coach = state.trainer.name.split(' ')[0];
    const verified = isEmailVerified(c);
    const set = (k: 'reminders' | 'invoices', v: boolean) => {
        update((s) => ({ ...s, clients: s.clients.map((x) => (x.id === c.id ? { ...x, emailPrefs: { ...x.emailPrefs, [k]: v } } : x)) }));
        notify(v ? 'Turned on' : 'Turned off');
    };
    const sw = (k: 'reminders' | 'invoices', label: string, sub: string) => {
        const on = c.emailPrefs?.[k] !== false;
        return (
            <label className="calrow">
                <span>
                    <b>{label}</b>
                    <small>{sub}</small>
                </span>
                <span className={`calswitch${on ? ' on' : ''}`}>
                    <input type="checkbox" role="switch" checked={on} onChange={(e) => set(k, e.target.checked)} aria-label={label} />
                    <i aria-hidden />
                </span>
            </label>
        );
    };
    return (
        <div className="card cpcard calchoice">
            <h3>
                <Icon name="mail" size={16} /> Emails from {coach}
            </h3>
            {sw('reminders', 'Sessions', 'Reminders before a session, and when one is booked, moved or cancelled')}
            {sw('invoices', 'Payments', 'Invoices (PDF), receipts and payment reminders')}
            <p className={`calnote${verified ? '' : ' warn'}`}>{verified ? `Sent to ${c.email}.` : c.email ? 'Confirm your email above to get these.' : 'Add and confirm your email above to get these.'}</p>
        </div>
    );
};

export const emailsCss = `
.emic{width:42px;height:42px;border-radius:12px;display:grid;place-items:center;background:color-mix(in srgb,#EA4335 12%,transparent);color:#EA4335}
.emlogo{width:40px;height:40px;flex:none;border-radius:10px;display:grid;place-items:center;background:color-mix(in srgb,#EA4335 12%,transparent);color:#EA4335}
.emmaster{display:flex;align-items:center;gap:10px;cursor:pointer;font-size:14.5px}
.emmaster input{width:18px;height:18px;accent-color:var(--accent)}
.emgroups{display:grid;grid-template-columns:repeat(auto-fit,minmax(260px,1fr));gap:6px 18px}
.emgh{display:block;font-size:11px;font-weight:800;letter-spacing:.06em;text-transform:uppercase;color:var(--muted);margin:6px 0 2px}
.emrow{display:flex;align-items:center;gap:10px;padding:8px 2px;border-bottom:1px solid var(--line2);cursor:pointer}
.emrow.dim{opacity:.55}
.emrow input[type=checkbox]{width:17px;height:17px;flex:none;accent-color:var(--accent)}
.emrow>span{display:flex;flex-direction:column;flex:1;min-width:0}
.emrow b{font-size:14px}
.emrow small{font-size:12.5px;color:var(--muted)}
.emrow select{width:auto;flex:none;height:32px}
.emlog ul{list-style:none;margin:4px 0 0;padding:0;display:flex;flex-direction:column;gap:6px}
.emlog li{display:flex;flex-direction:column;padding:6px 10px;border-radius:9px;background:var(--line2);font-size:13px}
.emlog li small{font-size:12px;color:var(--muted);overflow-wrap:anywhere}
.emlog li.bad{background:color-mix(in srgb,var(--bad) 9%,transparent)}
`;
