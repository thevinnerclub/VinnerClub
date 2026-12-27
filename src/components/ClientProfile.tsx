// A client's own profile: a header card (photo, name, plan, goal, four numbers), then tidy groups:
// about me (editable by the client), how Navin reaches me, email, plan and payments, calendar and emails,
// colours, sign-in, and the coach. Laid out for phones first; two columns on bigger screens.
import { GetTheApp } from './GetTheApp';
import { ChangePassword } from './ChangePassword';
import { ContactNumbersCard } from './ContactNumbers';
import { MyEmails } from './Emails';
import { EmailVerify } from './EmailVerify';
import { useState } from 'react';
import { SESSION_DAYS } from '../auth';
import { genderLabel } from '../fun/clientLook';
import { WeightLogModal, weightsFor } from './BodyWeight';
import { streakFor, weeklyGoal } from '../streak';
import { invoiceMembers, waHref } from '../data';
import { useStore } from '../store';
import { fmtDate, Icon, inr } from '../ui';
import { personalBests } from '../workouts';
import { Profile } from './Profile';
import { Arrange } from './Arrange';
import { useClientLayout } from '../clientPages';
import { PhotoPicker } from './PhotoPicker';
import { CalendarChoice, calendarChoiceCss } from './CalendarChoice';
import { ProfileChecklist, ProfileSetupModal } from './ProfileSetup';

const Row = ({ k, v, icon }: { k: string; v?: string | number; icon?: string }) => (
    <div className="mprow">
        <span>
            {icon && <Icon name={icon} size={14} />}
            {k}
        </span>
        <b>{v || v === 0 ? v : <em>Not added</em>}</b>
    </div>
);

export const ClientProfile = ({ clientId }: { clientId: string }) => {
    const { state, signOut, setView, update, notify, dataMode } = useStore();
    const [changingPw, setChangingPw] = useState(false);
    const layoutP = useClientLayout('profile');
    const [logging, setLogging] = useState(false);
    const [editing, setEditing] = useState(false);
    const c = state.clients.find((x) => x.id === clientId);
    if (!c) return null;
    const coach = state.trainer.name;
    const coachFirst = coach.split(' ')[0];
    const k = streakFor(state, c.id);
    const attended = state.sessions.filter((s) => s.clientId === c.id && s.status === 'completed').length;
    const logs = state.logs.filter((l) => l.clientId === c.id).length;
    const pbs = personalBests(state.logs, c.id).length;
    const lastW = weightsFor(state.weights, c.id).slice(-1)[0];
    const latestKg = lastW?.kg ?? c.weightKg;
    const due = state.invoices.filter((i) => invoiceMembers(i).includes(c.id) && i.status !== 'paid').reduce((a, i) => a + i.amount, 0);
    const wa = state.trainer.phone ? waHref(state.trainer.phone, `Hi ${coachFirst}, `) : '';
    const toGo = latestKg && c.goalWeightKg ? Math.round((latestKg - c.goalWeightKg) * 10) / 10 : null;

    const setPhoto = (photo: string | undefined) => {
        update((st) => ({ ...st, clients: st.clients.map((x) => (x.id === c.id ? { ...x, photo } : x)) }));
        notify(photo ? 'Profile photo updated' : 'Profile photo removed');
    };

    const stats: Array<[string, number, string]> = [
        ['video', attended, 'Sessions'],
        ['flame', k.weeks, 'Week streak'],
        ['clipboard', logs, 'Workouts'],
        ['award', pbs, 'PBs'],
    ];

    return (
        <div className="mp">
            <style>{mpCss + calendarChoiceCss}</style>
            {changingPw && <ChangePassword onClose={() => setChangingPw(false)} />}
            <section className="mphero">
                <div className="mptop">
                    <PhotoPicker name={c.name} photo={c.photo} onChange={setPhoto} size={76} compact />
                    <div className="mpwho">
                        <h2>{c.name}</h2>
                        <div className="mpchips">
                            {c.plan && <span>{c.plan}</span>}
                            {c.level && <span>{c.level}</span>}
                        </div>
                        <small>
                            Since {fmtDate(c.joined)} · Coach {coachFirst}
                        </small>
                    </div>
                </div>
                <button className="mpgoal" onClick={() => setEditing(true)}>
                    <span className="mpgoalic">
                        <Icon name="flame" size={15} />
                    </span>
                    <span className="mpgoaltx">
                        <small>My goal</small>
                        <b>{c.goal || 'Add your goal'}</b>
                    </span>
                    {toGo !== null && toGo > 0 && <span className="mptogo">{toGo} kg to go</span>}
                    <Icon name="edit" size={14} />
                </button>
                <div className="mpstats">
                    {stats.map(([icon, n, label]) => (
                        <div key={label}>
                            <Icon name={icon} size={14} />
                            <b>{n}</b>
                            <small>{label}</small>
                        </div>
                    ))}
                </div>
            </section>

            <ProfileChecklist clientId={c.id} />

            <Arrange
                key={`hybrix-layout-profile-${c.id}`}
                storageKey={`hybrix-layout-profile-${c.id}`}
                {...layoutP}
                blocks={[
                    {
                        id: 'details',
                        label: 'About me',
                        node: (
                            <section className="mpsec">
                                <h3 className="mph">About me</h3>
                                <div className="card mpcard">
                                    <div className="mpcardh">
                                        <span className="mpic">
                                            <Icon name="user" size={16} />
                                        </span>
                                        <b>Body and goal</b>
                                        <button className="btn sm ghost" onClick={() => setEditing(true)}>
                                            <Icon name="edit" size={13} /> Edit
                                        </button>
                                    </div>
                                    <Row k="Weight now" v={latestKg ? `${latestKg.toFixed(1)} kg` : undefined} />
                                    <Row k="Goal weight" v={c.goalWeightKg ? `${c.goalWeightKg.toFixed(1)} kg` : undefined} />
                                    <Row k="Gender" v={c.gender && c.gender !== 'unspecified' ? genderLabel(c.gender) : undefined} />
                                    <Row k="Level" v={c.level} />
                                    <Row k="Address" v={c.address} />
                                    <div className="mpbtns">
                                        <button className="btn sm primary" onClick={() => setLogging(true)}>
                                            <Icon name="plus" size={14} /> Log weight
                                        </button>
                                        <button className="btn sm" onClick={() => setView('analytics')}>
                                            <Icon name="chart" size={14} /> My progress
                                        </button>
                                    </div>
                                </div>
                            </section>
                        ),
                    },
                    {
                        id: 'contact',
                        label: 'Contact and email',
                        node: (
                            <section className="mpsec">
                                <h3 className="mph">Contact</h3>
                                <div className="mpgrid">
                                    <ContactNumbersCard c={c} />
                                    <EmailVerify c={c} />
                                </div>
                            </section>
                        ),
                    },
                    {
                        id: 'plan',
                        label: 'Plan and payments',
                        node: (
                            <section className="mpsec">
                                <h3 className="mph">Plan</h3>
                                <button className="card mpcard mpplan" onClick={() => setView('finance')}>
                                    <span className="mpic">
                                        <Icon name="wallet" size={16} />
                                    </span>
                                    <span className="mpplantx">
                                        <b>{c.plan || 'No plan yet'}</b>
                                        <small>
                                            {inr(c.monthlyFee)}/month · {weeklyGoal(c)} training days a week
                                        </small>
                                    </span>
                                    <span className={`mpdue${due ? ' owe' : ''}`}>{due ? `${inr(due)} due` : 'All paid'}</span>
                                    <Icon name="right" size={16} />
                                </button>
                            </section>
                        ),
                    },
                    {
                        id: 'alerts',
                        label: 'Calendar and emails',
                        node: (
                            <section className="mpsec">
                                <h3 className="mph">Calendar and emails</h3>
                                <div className="mpgrid">
                                    <CalendarChoice c={c} />
                                    <MyEmails c={c} />
                                </div>
                            </section>
                        ),
                    },
                    {
                        id: 'account',
                        label: 'Sign-in',
                        node: (
                            <section className="mpsec">
                                <h3 className="mph">Account</h3>
                                <div className="card mpcard">
                                    <Row k="Username" v={c.login?.username} icon="lock" />
                                    <p className="mpnote">Your mobile number or email works too. You stay signed in on this device for {SESSION_DAYS} days.</p>
                                    <div style={{ marginTop: 10 }}>
                                        <GetTheApp compact />
                                    </div>
                                    <div className="mpbtns">
                                        {wa && (
                                            <a className="btn sm" href={wa} target="_blank" rel="noopener noreferrer">
                                                <Icon name="chat" size={14} /> Message {coachFirst}
                                            </a>
                                        )}
                                        {dataMode === 'cloud' && (
                                            <button className="btn sm" onClick={() => setChangingPw(true)}>
                                                <Icon name="lock" size={14} /> Change password
                                            </button>
                                        )}
                                        <button className="btn sm ghost danger mpout" onClick={signOut}>
                                            <Icon name="logout" size={14} /> Sign out
                                        </button>
                                    </div>
                                </div>
                            </section>
                        ),
                    },
                    {
                        id: 'coach',
                        label: 'My coach',
                        node: (
                            <section className="mpsec">
                                <h3 className="mph">My coach</h3>
                                <div className="card mpcard" style={{ padding: 18 }}>
                                    <Profile />
                                </div>
                            </section>
                        ),
                    },
                ]}
            />
            {logging && <WeightLogModal clientId={c.id} onClose={() => setLogging(false)} />}
            {editing && <ProfileSetupModal c={c} onClose={() => setEditing(false)} title="Edit my details" />}
        </div>
    );
};

const mpCss = `
.mp{display:flex;flex-direction:column;gap:4px}
.mphero{position:relative;overflow:hidden;border-radius:22px;padding:18px;color:#fff;background:radial-gradient(130% 110% at 100% 0%,color-mix(in srgb,var(--accent) 45%,transparent) 0%,transparent 55%),var(--night);box-shadow:0 12px 30px rgba(10,14,30,.18);display:flex;flex-direction:column;gap:14px;margin-bottom:12px}
.mptop{display:flex;align-items:center;gap:14px}
.mptop .photopick{flex:none}
.mptop .photocam{border-color:var(--night)}
.mpwho{min-width:0;display:flex;flex-direction:column;gap:6px}
.mpwho h2{margin:0;font-size:23px;font-weight:850;letter-spacing:-.02em;line-height:1.1;color:#fff}
.mpchips{display:flex;gap:6px;flex-wrap:wrap}
.mpchips span{font-size:12px;font-weight:700;padding:3px 9px;border-radius:99px;background:rgba(255,255,255,.12);color:#fff}
.mpwho small{font-size:12.5px;color:rgba(255,255,255,.7)}
.mpgoal{display:flex;align-items:center;gap:10px;width:100%;text-align:left;padding:10px 12px;border-radius:14px;border:1px solid rgba(255,255,255,.12);background:rgba(255,255,255,.07);color:#fff;font:inherit;cursor:pointer}
.mpgoal>svg{opacity:.6;flex:none}
.mpgoalic{width:32px;height:32px;border-radius:10px;display:grid;place-items:center;flex:none;background:var(--energy,var(--accent));color:#fff}
.mpgoaltx{display:flex;flex-direction:column;min-width:0;flex:1}
.mpgoaltx small{font-size:11.5px;opacity:.7}
.mpgoaltx b{font-size:14.5px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.mptogo{font-size:11.5px;font-weight:800;padding:3px 8px;border-radius:99px;background:rgba(255,255,255,.14);white-space:nowrap}
.mpstats{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:6px}
.mpstats>div{display:flex;flex-direction:column;align-items:center;gap:1px;padding:9px 4px;border-radius:12px;background:rgba(255,255,255,.07)}
.mpstats svg{opacity:.75}
.mpstats b{font-size:20px;font-weight:800;line-height:1.15}
.mpstats small{font-size:11px;opacity:.7;white-space:nowrap}
.mp .psucard{margin:0 0 12px}
.mpsec{margin:0 0 14px}
.mph{margin:0 0 8px 4px;font-size:12px;font-weight:800;letter-spacing:.07em;text-transform:uppercase;color:var(--muted)}
.mpgrid{display:grid;grid-template-columns:repeat(auto-fit,minmax(280px,1fr));gap:10px;align-items:start}
.mp .card.cpcard,.mpcard{border-radius:18px!important;padding:14px 16px;border:1px solid var(--line);background:var(--surface);box-shadow:0 2px 10px rgba(10,14,30,.04);margin:0}
.mp .cpcard h3{font-size:15px;margin:0 0 8px;display:flex;align-items:center;gap:8px}
.mp .cpcard h3>svg:first-child{color:var(--accent)}
.mpcardh{display:flex;align-items:center;gap:10px;margin-bottom:6px}
.mpcardh b{flex:1;font-size:15px}
.mpic{width:32px;height:32px;border-radius:10px;display:grid;place-items:center;flex:none;background:color-mix(in srgb,var(--accent) 12%,transparent);color:var(--accent)}
.mprow{display:flex;justify-content:space-between;align-items:baseline;gap:14px;padding:9px 0;border-top:1px solid var(--line2);font-size:14px}
.mpcardh+.mprow,.mprow:first-child{border-top:0}
.mprow>span{display:inline-flex;align-items:center;gap:6px;color:var(--muted);flex:none}
.mprow b{font-weight:650;text-align:right;min-width:0;overflow-wrap:anywhere}
.mprow em{font-style:normal;font-weight:500;color:var(--muted);opacity:.8}
.mpbtns{display:flex;gap:8px;flex-wrap:wrap;margin-top:10px}
.mpout{margin-left:auto}
.mpnote{margin:4px 0 0;font-size:13px;color:var(--muted)}
.mpplan{display:flex;align-items:center;gap:12px;width:100%;text-align:left;font:inherit;color:inherit;cursor:pointer}
.mpplan>svg{color:var(--muted);flex:none}
.mpplantx{display:flex;flex-direction:column;gap:2px;flex:1;min-width:0}
.mpplantx b{font-size:15px}
.mpplantx small{font-size:12.5px;color:var(--muted)}
.mpdue{font-size:12px;font-weight:800;padding:4px 9px;border-radius:99px;white-space:nowrap;background:color-mix(in srgb,var(--good) 14%,transparent);color:var(--good)}
.mpdue.owe{background:color-mix(in srgb,var(--bad) 13%,transparent);color:var(--bad)}
.mp .lookgrid{margin-top:10px}
@media (max-width:860px){
.mphero{border-radius:20px;padding:16px;margin-left:-2px;margin-right:-2px}
.mpwho h2{font-size:21px}
.mpgrid{grid-template-columns:1fr}
}
@media (min-width:861px){
.mphero{flex-direction:row;flex-wrap:wrap;align-items:center}
.mptop{flex:1 1 320px}
.mpgoal{flex:1 1 260px;width:auto}
.mpstats{flex:1 1 100%}
}
`;
