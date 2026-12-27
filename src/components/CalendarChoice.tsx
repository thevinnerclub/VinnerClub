// My profile (client): "Add my sessions to Google Calendar". On by default; the client can turn it off or on.
// It is the client's emailPrefs.calendar, which the server reads before inviting them to session events.
import { useEffect, useState } from 'react';
import { request } from '../cloud/api';
import { isEmailVerified, type Client } from '../data';
import { useStore } from '../store';
import { Icon } from '../ui';

export const CalendarChoice = ({ c }: { c: Client }) => {
    const { update, notify, state, dataMode } = useStore();
    const on = c.emailPrefs?.calendar !== false;
    const coach = state.trainer.name.split(' ')[0];
    // Is the coach's Google Calendar connected? (Only known with the server.)
    const [live, setLive] = useState<boolean | null>(null);
    useEffect(() => {
        if (dataMode !== 'cloud') return;
        request<{ calendar?: boolean }>('/api/public', { auth: false, timeout: 8000 })
            .then((r) => setLive(!!r.calendar))
            .catch(() => setLive(null));
    }, [dataMode]);
    const upcoming = state.sessions.filter((s) => s.clientId === c.id && s.status === 'scheduled' && new Date(s.start).getTime() > Date.now()).length;
    const set = (v: boolean) => {
        update((st) => ({ ...st, clients: st.clients.map((x) => (x.id === c.id ? { ...x, emailPrefs: { ...x.emailPrefs, calendar: v } } : x)) }));
        notify(
            v
                ? `Your sessions will show in your Google Calendar${upcoming ? `. ${upcoming} upcoming ${upcoming === 1 ? 'one is' : 'are'} being added` : ''}.`
                : `Turned off. Sessions already in your calendar are removed, and Google may email you that they were cancelled. Your sessions here don't change.`,
            () => update((st) => ({ ...st, clients: st.clients.map((x) => (x.id === c.id ? { ...x, emailPrefs: { ...x.emailPrefs, calendar: !v } } : x)) })),
        );
    };
    return (
        <div className={`card cpcard calchoice${on ? ' on' : ''}`}>
            <h3>
                <Icon name="clock" size={16} /> Google Calendar
            </h3>
            <label className="calrow">
                <span>
                    <b>Add my sessions to my calendar</b>
                    <small>
                        Each session {coach} books shows up as a calendar event with the plan and a Join link. Moved sessions update, cancelled ones disappear.
                    </small>
                </span>
                <span className={`calswitch${on ? ' on' : ''}`}>
                    <input type="checkbox" role="switch" checked={on} onChange={(e) => set(e.target.checked)} aria-label="Add my sessions to my Google Calendar" />
                    <i aria-hidden />
                </span>
            </label>
            {on && !c.email && <p className="calnote warn">You have no email on file, so no invites can be sent. Ask {coach} to add it.</p>}
            {on && c.email && !isEmailVerified(c) && <p className="calnote warn">Confirm your email above first. Until then no invites are sent.</p>}
            {on && c.email && isEmailVerified(c) && (
                <p className="calnote">
                    Invites go to <b>{c.email}</b>.
                    {live === false ? ` ${coach} hasn't connected his calendar yet; they'll start once he does.` : ' With Gmail they appear in your calendar by themselves; with other email, tap Yes on the invite.'}
                </p>
            )}
            {!on && <p className="calnote">Off. You still see every session here in Vinner and get the ring when {coach} starts.</p>}
        </div>
    );
};

export const calendarChoiceCss = `
.calchoice .calrow{display:flex;align-items:center;gap:14px;cursor:pointer;padding:4px 0}
.calchoice .calrow>span:first-child{display:flex;flex-direction:column;gap:2px;flex:1;min-width:0}
.calchoice .calrow b{font-size:14.5px}
.calchoice .calrow small{font-size:12.5px;color:var(--muted);line-height:1.4}
.calswitch{position:relative;flex:none;width:48px;height:28px}
.calswitch input{position:absolute;inset:0;opacity:0;margin:0;cursor:pointer;z-index:1}
.calswitch i{position:absolute;inset:0;border-radius:99px;background:var(--line);transition:background .2s}
.calswitch i::after{content:'';position:absolute;top:3px;left:3px;width:22px;height:22px;border-radius:50%;background:#fff;box-shadow:0 1px 3px rgba(0,0,0,.3);transition:transform .2s cubic-bezier(.2,.8,.2,1)}
.calswitch.on i{background:var(--accent)}
.calswitch.on i::after{transform:translateX(20px)}
.calswitch input:focus-visible+i{outline:2px solid var(--accent);outline-offset:2px}
.calnote{margin:8px 0 0;font-size:12.5px;color:var(--muted);overflow-wrap:anywhere}
.calnote.warn{color:var(--bad)}
`;
