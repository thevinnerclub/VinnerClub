// Settings > General (Navin): connect Google Calendar, so booked sessions go into his and his clients' calendars.
import { useEffect, useState } from 'react';
import { ApiError, request } from '../cloud/api';
import { Callout, CardHead, Code, SwitchRow, type Tone } from './setCard';
import { useStore } from '../store';
import { fmtDay, fmtTime, Icon } from '../ui';
import { BusyButton, LoadingBlock } from './Busy';

interface Status {
    configured: boolean;
    connected: boolean;
    email: string;
    connectedAt: string | null;
    options: { on: boolean; inviteClients: boolean; popupMin: number };
    status: { lastSync?: string; lastError?: string; lastErrorAt?: string; events?: number; expired?: boolean; lastResult?: { created: number; updated: number; removed: number; failed: number } };
    missing: string[];
    noEmail: string[];
    optedOut: string[];
    unverified: string[];
    canMail: boolean;
    upcoming: number;
    canConnect: boolean;
    serverless: boolean;
    timezone: string;
}

const POPUP: Array<[number, string]> = [
    [0, 'Their calendar default'],
    [15, '15 min before'],
    [30, '30 min before'],
    [60, '1 hour before'],
    [120, '2 hours before'],
    [1440, '1 day before'],
];

/** Back from Google: show the result and open Settings. Called once in the Shell. */
export const useGoogleReturn = () => {
    const { notify, setView, auth } = useStore();
    useEffect(() => {
        if (!auth) return;
        const q = new URLSearchParams(window.location.search);
        const r = q.get('gcal');
        const v = q.get('verify');
        if (!r && !v) return;
        if (v) {
            notify(v === 'ok' ? 'Email confirmed. Calendar events and emails will come to it.' : `Email not confirmed: ${q.get('msg') ?? 'something went wrong'}`);
            setView('profile');
            q.delete('verify');
        } else {
            notify(r === 'connected' ? 'Google Calendar connected. Upcoming sessions are being added.' : `Google Calendar wasn't connected: ${q.get('msg') ?? 'something went wrong'}`);
            setView('settings');
        }
        q.delete('gcal');
        q.delete('msg');
        const rest = q.toString();
        window.history.replaceState(null, '', `${window.location.pathname}${rest ? `?${rest}` : ''}${window.location.hash}`);
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [auth]);
};

export const GoogleCalendarCard = () => {
    const { notify, dataMode } = useStore();
    const [st, setSt] = useState<Status | null>(null);
    const [err, setErr] = useState('');
    const [busy, setBusy] = useState('');
    const load = async () => {
        try {
            setSt(await request<Status>('/api/google/status', { timeout: 10000 }));
            setErr('');
        } catch (e) {
            setErr(e instanceof ApiError ? e.message : String(e));
        }
    };
    useEffect(() => {
        if (dataMode === 'cloud') void load();
    }, [dataMode]);

    const head = (status?: string, tone?: Tone) => (
        <CardHead
            icon={
                <span className="gcallogo">
                    <b>31</b>
                </span>
            }
            title="Google Calendar"
            sub="Booked sessions go into your calendar and your clients’, with the workout and a Join link."
            status={status}
            tone={tone}
        />
    );
    if (dataMode !== 'cloud' || err || !st)
        return (
            <section className="card xscard">
                {head(dataMode !== 'cloud' ? 'Needs the server' : err ? 'Error' : 'Loading…', err ? 'bad' : 'muted')}
                {dataMode !== 'cloud' && <Callout tone="muted">Google signs in to the Vinner server, not this browser, so this needs the server running.</Callout>}
                {err && <Callout tone="bad">{err}</Callout>}
                {!err && dataMode === 'cloud' && <LoadingBlock label="Loading calendar settings…" rows={2} />}
            </section>
        );

    const act = async (what: string, path: string, body: unknown = {}, ok?: (r: never) => string | void) => {
        setBusy(what);
        try {
            const r = await request<never>(path, { method: 'POST', body, timeout: 60000 });
            const msg = ok?.(r);
            if (msg) notify(msg);
            await load();
        } catch (e) {
            notify(e instanceof ApiError ? e.message : String(e));
        } finally {
            setBusy('');
        }
    };
    const connect = async () => {
        setBusy('connect');
        try {
            const r = await request<{ url: string }>('/api/google/connect', { method: 'POST', body: { origin: window.location.origin } });
            window.location.href = r.url;
        } catch (e) {
            notify(e instanceof ApiError ? e.message : String(e));
            setBusy('');
        }
    };
    const setOpt = (o: Partial<Status['options']>) => void act('opt', '/api/google/options', { ...st.options, ...o });
    const lr = st.status.lastResult;

    const status = !st.configured ? 'Needs setup' : !st.connected ? 'Not connected' : st.options.on ? 'Connected' : 'Paused';
    const tone: Tone = !st.configured ? 'warn' : !st.connected ? 'warn' : st.options.on ? 'good' : 'muted';
    return (
        <section className={`card xscard gcal${st.connected ? ' on' : ''}`}>
            {head(status, tone)}
            {!st.configured ? (
                <>
                    <Callout>
                        <b>Google sign-in isn’t set up on the server yet.</b> It’s a one-time job for Amit (technical admin), about 15 minutes. After that, you press{' '}
                        <b>Connect</b> here and sessions show up in calendars by themselves.
                    </Callout>
                    <details className="xsdetails">
                        <summary>Setup steps (for Amit)</summary>
                        <div>
                            <ol className="xssteps">
                                <li>
                                    <span>
                                        In <b>Google Cloud Console</b>, create a project, turn on the <b>Google Calendar API</b> and <b>Gmail API</b>, and set up the OAuth consent screen
                                        (External, then <b>Publish app</b> so access doesn’t expire after 7 days).
                                    </span>
                                </li>
                                <li>
                                    <span>
                                        Create an OAuth client (Web application) with this redirect address:
                                        <br />
                                        <Code text={`${window.location.origin}/api/google/callback`} onCopied={() => notify('Copied')} />
                                    </span>
                                </li>
                                <li>
                                    <span>
                                        Add these to the server settings, then restart it:
                                        <br />
                                        {(st.missing.length ? st.missing : ['HYBRIX_GOOGLE_CLIENT_ID', 'HYBRIX_GOOGLE_CLIENT_SECRET']).map((m) => (
                                            <Code key={m} text={m} onCopied={() => notify('Copied')} />
                                        ))}
                                        <Code text="HYBRIX_PUBLIC_URL" onCopied={() => notify('Copied')} /> <small className="muted">(the address clients open)</small>
                                    </span>
                                </li>
                            </ol>
                            <small className="muted">Full steps are in DEPLOY.md.</small>
                        </div>
                    </details>
                </>
            ) : !st.connected ? (
                <div className="gcalconnect">
                    {st.status.expired && <Callout tone="bad">Google access expired or was removed. Connect again to keep calendars up to date.</Callout>}
                    <p>
                        Sign in with the Google account whose calendar you use. Vinner only adds, changes and removes the session events it makes.
                        {st.upcoming ? ` ${st.upcoming} booked ${st.upcoming === 1 ? 'session' : 'sessions'} will be added right away.` : ''}
                    </p>
                    {st.canConnect ? (
                        <BusyButton className="btn primary" disabled={!!busy} busy={busy === 'connect'} busyLabel="Opening Google…" onClick={() => void connect()}>
                            <Icon name="external" size={15} /> Connect Google Calendar
                        </BusyButton>
                    ) : (
                        <small className="muted">Only Navin can connect his calendar.</small>
                    )}
                </div>
            ) : (
                <>
                    <div className="gcalacct">
                        <Icon name="check" size={16} />
                        <span>
                            Connected as <b>{st.email || 'your Google account'}</b>
                            {st.connectedAt && <small className="muted"> · since {fmtDay(st.connectedAt)}</small>}
                        </span>
                    </div>
                    {st.canConnect && (
                        <div className="gcalopts xsgroup">
                            <SwitchRow on={st.options.on} set={(v) => setOpt({ on: v })} label="Add booked sessions to calendars" sub="New, moved and cancelled sessions update your Google Calendar by themselves." />
                            <SwitchRow
                                disabled={!st.options.on}
                                on={st.options.inviteClients}
                                set={(v) => setOpt({ inviteClients: v })}
                                label="Invite the client"
                                sub="Google emails them the invite and it shows in their calendar. In a class, clients don’t see each other."
                            />
                            <label className={`xsrow${st.options.on ? '' : ' dim'}`}>
                                <span className="xsrowtx">
                                    <b>Reminder</b>
                                    <small>On your own calendar copy</small>
                                </span>
                                <select className="input" disabled={!st.options.on} value={st.options.popupMin} onChange={(e) => setOpt({ popupMin: Number(e.target.value) })}>
                                    {POPUP.map(([v, l]) => (
                                        <option key={v} value={v}>
                                            {l}
                                        </option>
                                    ))}
                                </select>
                            </label>
                        </div>
                    )}
                    <div className="gcalstat">
                        <span>
                            <b>{st.status.events ?? 0}</b> upcoming {st.status.events === 1 ? 'event' : 'events'} in Google
                            {st.status.lastSync ? ` · last update ${fmtDay(st.status.lastSync)}, ${fmtTime(st.status.lastSync)}` : ''}
                            {lr && (lr.created || lr.updated || lr.removed) ? ` (${[lr.created && `${lr.created} added`, lr.updated && `${lr.updated} changed`, lr.removed && `${lr.removed} removed`].filter(Boolean).join(', ')})` : ''}
                        </span>
                        {st.canConnect && (
                            <BusyButton
                                className="btn sm"
                                disabled={(!!busy && busy !== 'sync') || !st.options.on}
                                busy={busy === 'sync'}
                                busyLabel="Updating…"
                                onClick={() =>
                                    void act('sync', '/api/google/sync', {}, (r: { result: { created: number; updated: number; removed: number; failed: number } }) => {
                                        const x = r.result;
                                        return x.failed
                                            ? `${x.failed} couldn't be updated. See the message below.`
                                            : x.created + x.updated + x.removed
                                              ? `Calendar updated: ${x.created} added, ${x.updated} changed, ${x.removed} removed`
                                              : 'Calendar is up to date';
                                    })
                                }
                            >
                                <Icon name="repeat" size={13} /> Update now
                            </BusyButton>
                        )}
                    </div>
                    {st.status.lastError && (
                        <div className="gcalwarn">
                            {st.status.lastError}
                            {st.status.lastErrorAt ? ` (${fmtDay(st.status.lastErrorAt)}, ${fmtTime(st.status.lastErrorAt)})` : ''}
                        </div>
                    )}
                    {st.options.inviteClients && st.noEmail.length > 0 && (
                        <div className="gcalnote">
                            <b>No email, so no invite:</b> {st.noEmail.join(', ')}. Add their email on the Clients page.
                        </div>
                    )}
                    {st.options.inviteClients && st.unverified?.length > 0 && (
                        <div className="gcalnote">
                            <b>Email not verified yet, so no invite:</b> {st.unverified.join(', ')}. They confirm it in My profile (Verify with Google, or a code).
                        </div>
                    )}
                    {!st.canMail && st.canConnect && (
                        <div className="gcalnote">
                            <b>Verification codes by email:</b> connect again (Disconnect, then Connect) and allow "Send email on your behalf", so clients without a Google account can get a code from your Gmail.
                        </div>
                    )}
                    {st.optedOut.length > 0 && (
                        <div className="gcalnote">
                            <b>Turned calendar events off themselves (My profile):</b> {st.optedOut.join(', ')}. It's their choice, so ask before turning it back on.
                        </div>
                    )}
                    {st.canConnect && (
                        <BusyButton className="btn sm ghost gcaldis" disabled={!!busy} busy={busy === 'dis'} busyLabel="Disconnecting…" onClick={() => window.confirm('Disconnect Google Calendar? Events already added stay in the calendars.') && void act('dis', '/api/google/disconnect', {}, () => 'Google Calendar disconnected')}>
                            Disconnect
                        </BusyButton>
                    )}
                </>
            )}
            {st.serverless && st.connected && <small className="muted">On Vercel, calendar updates happen while saving, so saving a session can take a second longer.</small>}
        </section>
    );
};

export const googleCalendarCss = `
.gcal{display:flex;flex-direction:column;gap:14px}
.gcalhead{display:flex;gap:12px;align-items:center}
.gcalhead h3{margin:0;font-size:16px}
.gcallogo{width:42px;height:42px;flex:none;border-radius:10px;background:#fff;border:1px solid var(--line);display:grid;place-items:center;position:relative;overflow:hidden;box-shadow:0 2px 6px rgba(0,0,0,.08)}
.gcallogo::before{content:'';position:absolute;left:0;right:0;top:0;height:11px;background:#4285F4}
.gcallogo b{position:relative;top:5px;color:#1A73E8;font-size:16px;font-weight:800}
.gcalsetup ol{margin:6px 0;padding-left:20px;display:flex;flex-direction:column;gap:6px;font-size:13.5px}
.gcalsetup code,.gcalconnect code{font-size:12px;background:var(--line2);padding:1px 6px;border-radius:5px;overflow-wrap:anywhere}
.gcalconnect p{margin:0 0 10px;font-size:14px}
.gcalacct{display:flex;align-items:center;gap:8px;padding:10px 12px;border-radius:12px;background:color-mix(in srgb,var(--good) 10%,transparent);font-size:14px}
.gcalacct svg{color:var(--good)}
.gcalopts{display:flex;flex-direction:column}
.gcalrow{display:flex;align-items:center;gap:12px;padding:10px 2px;border-bottom:1px solid var(--line2);cursor:pointer}
.gcalrow:last-child{border-bottom:0}
.gcalrow.dim{opacity:.55}
.gcalrow input[type=checkbox]{width:18px;height:18px;flex:none;accent-color:var(--accent)}
.gcalrow>span{display:flex;flex-direction:column;flex:1;min-width:0}
.gcalrow b{font-size:14px}
.gcalrow small{font-size:12.5px;color:var(--muted)}
.gcalrow select{width:auto;flex:none}
.gcalstat{display:flex;align-items:center;gap:10px;flex-wrap:wrap;font-size:13.5px}
.gcalstat>span{flex:1;min-width:200px}
.gcalwarn{font-size:13px;padding:8px 10px;border-radius:10px;background:color-mix(in srgb,var(--bad) 10%,transparent)}
.gcalnote{font-size:13px;padding:8px 10px;border-radius:10px;background:var(--line2)}
.gcaldis{align-self:flex-start;color:var(--bad)}
`;
