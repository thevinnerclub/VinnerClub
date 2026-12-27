// Clients page: the details panel under a client's row. Stats at a glance, then contact, goal and body,
// program and account, and the actions grouped by how often they are used.
import { CoachConfirmEmail, emailVerifyCss } from './EmailVerify';
import { accessLabel, accessStatusOf, isEmailVerified, relationLabel, telHref, waHref, type Client } from '../data';
import { directionsUrl } from '../geo';
import { daysAgo, nextSessionFor, statsFor } from '../metrics';
import { useStore } from '../store';
import { streakFor } from '../streak';
import { fmtDate, fmtDay, fmtTime, Icon, inr } from '../ui';
import { rulesLabel } from '../workouts';
import { linkedTo } from './ClientLink';
import { ClientTrends, trendsCss } from './ClientTrends';

const PREFS: Array<[keyof Client['emailPrefs'], string]> = [
    ['reminders', 'Reminders'],
    ['invoices', 'Invoices'],
    ['plans', 'Workout plans'],
    ['calendar', 'Calendar invites'],
];
const ago = (iso: string) => {
    const d = Math.floor((Date.now() - new Date(iso).getTime()) / 864e5);
    return d <= 0 ? 'today' : d === 1 ? 'yesterday' : `${d} days ago`;
};
const since = (iso: string) => {
    const m = Math.max(0, Math.round((Date.now() - new Date(iso).getTime()) / (30.4 * 864e5)));
    return m < 1 ? 'new this month' : m < 12 ? `${m} ${m === 1 ? 'month' : 'months'}` : `${(m / 12).toFixed(m % 12 ? 1 : 0)} years`;
};
const tone = (r: number) => (r >= 80 ? 'good' : r >= 60 ? 'warn' : 'bad');

export interface DetailActions {
    edit: () => void;
    login: () => void;
    link: () => void;
    program: () => void;
    rules: () => void;
    schedulePdf: () => void;
    book: () => void;
    analytics: () => void;
    remove: () => void;
}

export const ClientDetail = ({ c, act, actions = true }: { c: Client; act: DetailActions; actions?: boolean }) => {
    const { state } = useStore();
    const st = statsFor(state.sessions.filter((s) => s.clientId === c.id), daysAgo(30));
    const k = streakFor(state, c.id);
    const last = state.logs.filter((l) => l.clientId === c.id).reduce<string | undefined>((a, l) => (!a || l.date > a ? l.date : a), undefined);
    const nx = nextSessionFor(state, c.id);
    const tpls = state.templates.filter((t) => t.visibility === 'shared' || t.clientIds.includes(c.id));
    const program = c.program ?? [];
    const partner = linkedTo(state, c);
    const goalKg = c.goalWeightKg;
    const toGo = goalKg ? Math.round((c.weightKg - goalKg) * 10) / 10 : null;

    return (
        <div className="xcd">
            {/* At a glance */}
            <div className="xcdstats">
                <div className={`xcdstat t-${st.booked ? tone(st.rate) : 'none'}`}>
                    <span>Attendance · 30 days</span>
                    <b>{st.booked ? `${st.rate}%` : '–'}</b>
                    <i className="xcdbar"><i style={{ width: `${st.booked ? st.rate : 0}%` }} /></i>
                    <small>{st.booked ? `${st.attended} of ${st.booked} sessions · ${st.missed} missed` : 'No sessions booked yet'}</small>
                </div>
                <div className="xcdstat">
                    <span>Trained · 30 days</span>
                    <b>{Math.round(st.minutes / 60 * 10) / 10} h</b>
                    <small>{st.minutes} min · {st.calories.toLocaleString('en-IN')} kcal</small>
                </div>
                <div className={`xcdstat${k.weeks ? ' t-good' : ''}`}>
                    <span>Streak</span>
                    <b><Icon name="flame" size={17} /> {k.weeks} {k.weeks === 1 ? 'week' : 'weeks'}</b>
                    <span className="xcddots" aria-label={`${k.thisWeek} of ${k.goal} days this week`}>
                        {Array.from({ length: Math.max(1, k.goal) }, (_, i) => <i key={i} className={i < k.thisWeek ? 'on' : ''} />)}
                    </span>
                    <small>Best {k.bestWeeks} · {k.thisWeek} of {k.goal} days this week</small>
                </div>
                <div className={`xcdstat${!last || Date.now() - new Date(last).getTime() > 10 * 864e5 ? ' t-warn' : ''}`}>
                    <span>Last workout logged</span>
                    <b>{last ? fmtDay(last) : 'Never'}</b>
                    <small>{last ? ago(last) : 'No workouts logged yet'}</small>
                </div>
                <div className={`xcdstat${nx?.status === 'live' ? ' t-good' : !nx ? ' t-warn' : ''}`}>
                    <span>Next session</span>
                    <b>{nx ? (nx.status === 'live' ? 'Live now' : fmtDay(nx.start)) : 'Not booked'}</b>
                    <small>{nx ? (nx.status === 'live' ? 'In session right now' : `${fmtTime(nx.start)} · ${nx.durationMin} min`) : <button className="linkbtn" onClick={act.book}>Book one</button>}</small>
                </div>
            </div>

            <ClientTrends c={c} />

            <div className="xcdgrid">
                <section className="xcdcard">
                    <h4><Icon name="phone" size={14} /> Contact</h4>
                    <div className="xcdline">
                        <span className="xcdval">
                            {c.phone}
                            {(c.callPhone || c.whatsapp) && <small className="xcdsub"> sign-in</small>}
                        </span>
                        <span className="xcdacts">
                            {!c.callPhone && <a className="xcdicon" href={telHref(c.phone)} aria-label={`Call ${c.name}`} title="Call"><Icon name="phone" size={14} /></a>}
                            {!c.whatsapp && <a className="xcdicon" href={waHref(c.phone)} target="_blank" rel="noopener noreferrer" aria-label={`WhatsApp ${c.name}`} title="WhatsApp"><Icon name="chat" size={14} /></a>}
                        </span>
                    </div>
                    {c.callPhone && (
                        <div className="xcdline">
                            <span className="xcdval">
                                {c.callPhone} <small className="xcdsub">calls</small>
                            </span>
                            <span className="xcdacts">
                                <a className="xcdicon" href={telHref(c.callPhone)} aria-label={`Call ${c.name}`} title="Call"><Icon name="phone" size={14} /></a>
                            </span>
                        </div>
                    )}
                    {c.whatsapp && (
                        <div className="xcdline">
                            <span className="xcdval">
                                {c.whatsapp} <small className="xcdsub">WhatsApp</small>
                            </span>
                            <span className="xcdacts">
                                <a className="xcdicon" href={waHref(c.whatsapp)} target="_blank" rel="noopener noreferrer" aria-label={`WhatsApp ${c.name}`} title="WhatsApp"><Icon name="chat" size={14} /></a>
                            </span>
                        </div>
                    )}
                    <div className="xcdline">
                        {c.email ? (
                            <>
                                <a className="xcdval xcdlink" href={`mailto:${c.email}`}>{c.email}</a>
                                <span className={`xcdver${isEmailVerified(c) || accessStatusOf(c) === 'approved' ? ' ok' : ''}`} title={isEmailVerified(c) ? 'Calendar events and emails go here' : 'No calendar events or emails until the client confirms it in My profile'}>
                                    {isEmailVerified(c) ? `✓ Verified${c.emailVerified?.how === 'coach' ? ' by you' : ''}` : c.access ? accessLabel(c) : 'Not verified'}
                                </span>
                                <CoachConfirmEmail c={c} />
                            </>
                        ) : (
                            <span className="muted">No email</span>
                        )}
                    </div>
                    <div className="xcdaddr">
                        <span>{c.address || <span className="muted">No address</span>}</span>
                        <span className="xcdpin">
                            {c.geo ? (
                                <>
                                    <span className={`xcdtag${c.geo.source === 'pin' ? ' good' : ''}`}>{c.geo.source === 'pin' ? '📍 Exact pin' : 'Approximate'}</span>
                                    <a className="linkbtn" href={directionsUrl(c.geo)} target="_blank" rel="noopener noreferrer">Directions</a>
                                </>
                            ) : (
                                <button className="linkbtn" onClick={act.edit}>Pin on the map</button>
                            )}
                        </span>
                    </div>
                </section>

                <section className="xcdcard">
                    <h4><Icon name="award" size={14} /> Goal and body</h4>
                    <p className="xcdgoal">{c.goal || <span className="muted">No goal set</span>}</p>
                    <div className="xcdkv">
                        <span>Weight</span>
                        <b>
                            {c.weightKg} kg
                            {goalKg ? <span className="muted"> → {goalKg} kg{toGo ? ` · ${Math.abs(toGo)} kg to ${toGo > 0 ? 'lose' : 'gain'}` : ' · reached'}</span> : null}
                        </b>
                        <span>Level</span>
                        <b>{c.level}</b>
                        <span>Plan</span>
                        <b>{c.plan} · {inr(c.monthlyFee)}/month</b>
                        <span>Client since</span>
                        <b>{fmtDate(c.joined)} <span className="muted">· {since(c.joined)}</span></b>
                    </div>
                </section>

                <section className="xcdcard">
                    <h4>
                        <Icon name="dumbbell" size={14} /> Program
                        <button className="linkbtn xcdhact" onClick={act.program}>Edit</button>
                    </h4>
                    <span className="xcdsub">Exercises ({program.length})</span>
                    <div className="xcdchips">
                        {program.slice(0, 8).map((e) => <span key={e.name} className="xcdchip">{e.name}</span>)}
                        {program.length > 8 && <button className="xcdchip more" onClick={act.program}>+{program.length - 8} more</button>}
                        {!program.length && <span className="muted">None yet</span>}
                    </div>
                    <span className="xcdsub">Templates ({tpls.length})</span>
                    <div className="xcdchips">
                        {tpls.map((t) => (
                            <span key={t.id} className={`xcdchip${t.visibility === 'assigned' ? ' acc' : ''}`} title={t.visibility === 'assigned' ? 'Personal template' : 'Shared with everyone'}>
                                {t.name}
                                {t.visibility === 'assigned' ? ' · personal' : ''}
                            </span>
                        ))}
                        {!tpls.length && <span className="muted">None</span>}
                    </div>
                    <span className="xcdsub">Progression</span>
                    <button className="xcdchip more" onClick={act.rules}><Icon name="trendup" size={12} /> {rulesLabel(c.progression)}</button>
                </section>

                <section className="xcdcard">
                    <h4><Icon name="lock" size={14} /> Account</h4>
                    <div className="xcdkv">
                        <span>Sign-in</span>
                        <b>
                            {c.login ? (
                                <>
                                    {c.login.username} <span className="muted">· set {fmtDay(c.login.updatedAt)}</span>
                                </>
                            ) : (
                                <button className="linkbtn" style={{ color: 'var(--warn)' }} onClick={act.login}>Not set up · create one</button>
                            )}
                        </b>
                        <span>Linked</span>
                        <b>
                            {partner ? (
                                <button className="xcdchip acc" onClick={act.link}>
                                    <Icon name="link" size={12} /> {relationLabel(c.link?.relation)} of {partner.name}
                                    {c.link?.billTogether ? ' · one invoice' : ''}
                                </button>
                            ) : (
                                <button className="linkbtn" onClick={act.link}>Link a partner</button>
                            )}
                        </b>
                    </div>
                    <span className="xcdsub">Emails {c.email ? '' : '(add an email to send these)'}</span>
                    <div className="xcdchips">
                        {PREFS.map(([key, lab]) => {
                            const on = !!c.email && !!c.emailPrefs?.[key];
                            return (
                                <span key={key} className={`xcdchip${on ? ' on' : ' off'}`}>
                                    {on ? <Icon name="check" size={11} /> : null} {lab}
                                </span>
                            );
                        })}
                    </div>
                </section>
            </div>

            {actions && (
                <div className="xcdfoot">
                    <div className="xcdmain">
                        <button className="btn sm primary" onClick={act.edit}><Icon name="edit" size={14} /> Edit details</button>
                        <button className="btn sm" onClick={act.book}><Icon name="plus" size={14} /> Schedule session</button>
                    </div>
                    <div className="xcdmore" role="group" aria-label="More for this client">
                        <button className="btn sm ghost" onClick={act.program}><Icon name="dumbbell" size={14} /> Exercises</button>
                        <button className="btn sm ghost" onClick={act.rules}><Icon name="trendup" size={14} /> Progression</button>
                        <button className="btn sm ghost" onClick={act.login}><Icon name="lock" size={14} /> {c.login ? 'Sign-in' : 'Create sign-in'}</button>
                        <button className="btn sm ghost" onClick={act.link}><Icon name="link" size={14} /> {partner ? 'Linked' : 'Link'}</button>
                        <button className="btn sm ghost" onClick={act.schedulePdf}><Icon name="send" size={14} /> Schedule PDF</button>
                        <button className="btn sm ghost" onClick={act.analytics}><Icon name="chart" size={14} /> Analytics</button>
                    </div>
                    <button className="btn sm ghost danger xcdremove" onClick={act.remove}><Icon name="trash" size={14} /> Remove</button>
                </div>
            )}
        </div>
    );
};

export const clientDetailCss = trendsCss + `
@keyframes cdIn{from{opacity:0;transform:translateY(6px)}to{opacity:1;transform:none}}
.xcd{animation:cdIn .2s ease-out;min-width:0;width:100%;box-sizing:border-box;display:block}
.xcdstats{display:grid;grid-template-columns:repeat(auto-fit,minmax(128px,1fr));gap:8px}
.xcdstat{display:flex;flex-direction:column;gap:2px;padding:10px 12px;border-radius:12px;background:var(--surface,#fff);border:1px solid var(--line);min-width:0}
.xcdstat>span:first-child{font-size:11.5px;font-weight:700;letter-spacing:.04em;text-transform:uppercase;color:var(--muted)}
.xcdstat b{font-size:20px;line-height:1.2;display:flex;align-items:center;gap:5px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.xcdstat small{font-size:12px;color:var(--muted)}
.xcdstat.t-good{border-color:color-mix(in srgb,var(--good) 40%,var(--line))}
.xcdstat.t-good b{color:var(--good)}
.xcdstat.t-warn{border-color:color-mix(in srgb,#E3B341 55%,var(--line))}
.xcdstat.t-warn b{color:#9A6700}
.xcdstat.t-bad{border-color:color-mix(in srgb,var(--bad) 45%,var(--line))}
.xcdstat.t-bad b{color:var(--bad)}
.xcdbar{display:block;height:5px;border-radius:9px;background:var(--line2);margin:3px 0 2px;overflow:hidden}
.xcdbar>i{display:block;height:100%;border-radius:9px;background:var(--muted)}
.xcdstat.t-good .xcdbar>i{background:var(--good)}.xcdstat.t-warn .xcdbar>i{background:#E3B341}.xcdstat.t-bad .xcdbar>i{background:var(--bad)}
.xcddots{display:flex;gap:4px;margin:2px 0}
.xcddots i{width:14px;height:6px;border-radius:9px;background:var(--line2)}
.xcddots i.on{background:var(--energy,#C2410C)}
.xcdgrid{display:grid;grid-template-columns:repeat(auto-fit,minmax(250px,1fr));gap:8px;margin-top:8px}
.xcdcard{padding:12px 14px;border-radius:12px;background:var(--surface,#fff);border:1px solid var(--line);display:flex;flex-direction:column;gap:6px;min-width:0}
.xcdcard h4{margin:0 0 2px;font-size:12.5px;font-weight:700;letter-spacing:.04em;text-transform:uppercase;color:var(--muted);display:flex;align-items:center;gap:6px}
.xcdhact{margin-left:auto;text-transform:none;letter-spacing:0;font-size:12.5px}
.xcdline{display:flex;align-items:center;gap:8px;min-width:0;font-size:14px;flex-wrap:wrap}
${emailVerifyCss}
.xcdval{min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-weight:600}
.xcdlink{color:inherit;text-decoration:none;font-weight:500}
.xcdlink:hover{color:var(--accent);text-decoration:underline}
.xcdacts{display:flex;gap:4px;margin-left:auto}
.xcdicon{width:28px;height:28px;border-radius:8px;display:grid;place-items:center;border:1px solid var(--line);color:inherit;background:var(--surface,#fff)}
.xcdicon:hover{border-color:var(--accent);color:var(--accent)}
.xcdaddr{display:flex;flex-direction:column;gap:4px;font-size:13.5px;padding-top:6px;border-top:1px dashed var(--line2)}
.xcdpin{display:flex;gap:10px;align-items:center;font-size:12.5px}
.xcdtag{font-size:11.5px;font-weight:700;padding:1px 8px;border-radius:99px;background:var(--line2);color:var(--muted)}
.xcdtag.good{background:var(--good-soft,#E6F4EA);color:var(--good)}
.xcdgoal{margin:0;font-size:15px;font-weight:600;line-height:1.35}
.xcdkv{display:grid;grid-template-columns:auto minmax(0,1fr);gap:5px 12px;font-size:13.5px;align-items:baseline}
.xcdkv>span{color:var(--muted);font-size:12.5px}
.xcdkv>b{font-weight:600;min-width:0;overflow-wrap:anywhere}
.xcdsub{font-size:12px;color:var(--muted);margin-top:4px}
.xcdchips{display:flex;flex-wrap:wrap;gap:5px}
.xcdchip{display:inline-flex;align-items:center;gap:4px;font:inherit;font-size:12.5px;padding:3px 9px;border-radius:99px;background:var(--line2);color:inherit;border:1px solid transparent;white-space:nowrap;max-width:100%;overflow:hidden;text-overflow:ellipsis}
button.xcdchip{cursor:pointer;width:fit-content}
.xcdchip.more{background:none;border-color:var(--line);color:var(--accent);font-weight:600}
.xcdchip.acc{background:var(--accent-soft,#E8F0FE);color:var(--accent-deep,var(--accent))}
.xcdchip.on{background:var(--good-soft,#E6F4EA);color:var(--good)}
.xcdchip.off{background:none;border-color:var(--line2);color:var(--muted);text-decoration:line-through;text-decoration-color:rgba(0,0,0,.2)}
.xcdfoot{display:flex;align-items:center;gap:8px;flex-wrap:wrap;margin-top:10px;padding-top:10px;border-top:1px solid var(--line2)}
.xcdmain,.xcdmore{display:flex;gap:6px;flex-wrap:wrap}
.xcdmore{padding-left:8px;border-left:1px solid var(--line2)}
.xcdremove{margin-left:auto}
@media (max-width:720px){.xcdmore{padding-left:0;border-left:0}.xcdremove{margin-left:0}.xcdstats{grid-template-columns:repeat(2,minmax(0,1fr))}.xcdstat b{font-size:17px}}
.flagrow{align-items:center}
.flagrow .flag{display:inline-flex;align-items:center;line-height:18px;height:20px}
`;
