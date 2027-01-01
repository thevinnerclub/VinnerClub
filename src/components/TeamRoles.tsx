// Settings > Team: the three roles and what each can do. Each admin edits only their own name and title.
import { useEffect, useState } from 'react';
import { ApiError, request } from '../cloud/api';
import { useRoles, type Roles } from '../roles';
import { ChangePassword } from './ChangePassword';
import { BusyButton } from './Busy';
import { useStore } from '../store';
import { Avatar, Icon } from '../ui';

export const TeamRoles = () => {
    const { state, auth, notify, dataMode } = useStore();
    const isCoach = auth?.kind === 'admin';
    const isTech = auth?.kind === 'tech';
    const { roles, loaded, error, save } = useRoles();
    const [draft, setDraft] = useState<Roles>(roles);
    const [busy, setBusy] = useState(false);
    const [what, setWhat] = useState<'reset' | 'save' | ''>('');
    const [err, setErr] = useState('');
    const [changingPw, setChangingPw] = useState(false);
    const [newCoachPw, setNewCoachPw] = useState('');
    const resetCoach = async () => {
        if (!window.confirm(`Reset ${state.trainer.name.split(' ')[0]}'s password? A new one is made and ${state.trainer.name.split(' ')[0]} is signed out everywhere.`)) return;
        setBusy(true);
        setWhat('reset');
        setErr('');
        try {
            const r = await request<{ password: string }>('/api/auth/reset/manual', { method: 'POST', body: { target: 'admin' } });
            setNewCoachPw(r.password);
        } catch (e) {
            setErr(e instanceof ApiError ? e.message : 'Could not reset the password.');
        } finally {
            setBusy(false);
        }
    };
    useEffect(() => setDraft(roles), [roles]);
    const dirty = JSON.stringify([draft.coach, draft.tech]) !== JSON.stringify([roles.coach, roles.tech]);
    const withLogin = state.clients.filter((c) => c.login).length;

    const levels = [
        {
            key: 'coach',
            name: state.trainer.name,
            title: roles.coach.title,
            signin: 'navin',
            you: isCoach,
            can: ['Live sessions and video calls', 'Clients, programs, exercises, announcements, payments and analytics', 'Every Settings tab'],
        },
        {
            key: 'tech',
            name: roles.tech.name,
            title: roles.tech.title,
            signin: roles.techUsername ?? 'amit',
            you: isTech,
            can: ['Analytics and the client list (starts on Analytics)', 'Every technical tab: Performance, Usage, Video quality, System and Data', 'No live sessions or other coaching pages'],
        },
        {
            key: 'clients',
            name: `${state.clients.length} clients`,
            title: 'Client',
            signin: `${withLogin} with a sign-in`,
            you: false,
            can: ['Only their own sessions, program, progress, payments and profile', 'Never see other clients, or any admin page'],
        },
    ];

    return (
        <div className="settings">
            <section className="section setsec">
                <h2>Roles</h2>
                <p className="muted setsub">Each admin has their own powers, and neither can change the other's access.</p>
                <ol className="teamlist">
                    {levels.map((l, n) => (
                        <li key={l.key} className={`teamrole r${n + 1}`}>
                            <span className="teamrank" aria-hidden>{n + 1}</span>
                            <Avatar name={l.key === 'clients' ? 'Clients' : l.name} size={40} tone={l.key === 'coach' ? '#7C3AED' : 'var(--accent)'} />
                            <div className="teamtext">
                                <b>
                                    {l.name} <span className="teamtitle">{l.title}</span>
                                    {l.you && <span className="teamyou">You</span>}
                                </b>
                                <small>Sign-in: {l.signin}</small>
                                <ul>
                                    {l.can.map((c) => (
                                        <li key={c}>{c}</li>
                                    ))}
                                </ul>
                            </div>
                        </li>
                    ))}
                </ol>
                {roles.techDefaultPassword && (isCoach || isTech) && (
                    <p className="sysbad" style={{ marginTop: 10 }}>{roles.tech.name}'s password is still the default. Set VINNER_TECH_PASSWORD on the server.</p>
                )}
            </section>

            {(isCoach || isTech) && dataMode === 'cloud' && (
                <section className="section setsec">
                    <h2>Password</h2>
                    <p className="muted setsub">Change your own password. It signs you out on your other devices.</p>
                    <div className="row" style={{ gap: 8, flexWrap: 'wrap' }}>
                        <button className="btn" onClick={() => setChangingPw(true)}>
                            <Icon name="lock" size={15} /> Change password
                        </button>
                        {isTech && (
                            <BusyButton className="btn" disabled={busy} busy={busy && what === 'reset'} busyLabel="Resetting…" onClick={resetCoach}>
                                <Icon name="repeat" size={15} /> Reset {state.trainer.name.split(' ')[0]}'s password
                            </BusyButton>
                        )}
                    </div>
                    {newCoachPw && (
                        <p style={{ marginTop: 10 }}>
                            New password for {state.trainer.name.split(' ')[0]} (shown once): <b className="num">{newCoachPw}</b>
                        </p>
                    )}
                    {err && <p style={{ color: 'var(--bad)' }}>{err}</p>}
                </section>
            )}
            {changingPw && <ChangePassword onClose={() => setChangingPw(false)} />}

            {(isCoach || isTech) && (
                <section className="section setsec">
                    <h2>Your name and title</h2>
                    <p className="muted setsub">Shown in the menu, the greeting and on this page. You can only change your own.</p>
                    <div className="sysrow2">
                        {isCoach && (
                            <label className="sysfield">
                                <span>Your title</span>
                                <input className="input" maxLength={40} value={draft.coach.title} onChange={(e) => setDraft({ ...draft, coach: { title: e.target.value } })} />
                            </label>
                        )}
                        {isTech && (
                            <>
                                <label className="sysfield">
                                    <span>Your name</span>
                                    <input className="input" maxLength={40} value={draft.tech.name} onChange={(e) => setDraft({ ...draft, tech: { ...draft.tech, name: e.target.value } })} />
                                </label>
                                <label className="sysfield">
                                    <span>Your title</span>
                                    <input className="input" maxLength={40} value={draft.tech.title} onChange={(e) => setDraft({ ...draft, tech: { ...draft.tech, title: e.target.value } })} />
                                </label>
                            </>
                        )}
                    </div>
                    {(error || err) && <p style={{ color: 'var(--bad)' }}>{err || error}</p>}
                    <div className="row" style={{ justifyContent: 'flex-end', gap: 8, marginTop: 10 }}>
                        <button className="btn ghost" disabled={!dirty || busy} onClick={() => setDraft(roles)}>Undo</button>
                        <BusyButton
                            className="btn primary"
                            disabled={!dirty || busy || !loaded}
                            busy={busy && what === 'save'}
                            busyLabel="Saving…"
                            onClick={async () => {
                                setBusy(true);
                                setWhat('save');
                                setErr('');
                                try {
                                    await save(draft);
                                    notify('Saved');
                                } catch (e) {
                                    setErr(e instanceof Error ? e.message : String(e));
                                } finally {
                                    setBusy(false);
                                }
                            }}
                        >
                            <Icon name="check" size={15} /> Save
                        </BusyButton>
                    </div>
                </section>
            )}
        </div>
    );
};

export const teamCss = `
.teamlist{list-style:none;margin:8px 0 0;padding:0;display:flex;flex-direction:column;gap:10px;position:relative}
.teamrole{display:flex;gap:12px;align-items:flex-start;padding:12px 14px;border:1px solid var(--line);border-radius:14px;background:var(--surface)}
.teamrole.r1{border-color:#7C3AED;box-shadow:0 0 0 3px rgba(124,58,237,.10)}
.teamrole.r2{margin-left:18px}
.teamrole.r3{margin-left:36px}
.teamrank{flex:0 0 26px;height:26px;border-radius:50%;display:grid;place-items:center;font-size:13px;font-weight:800;background:var(--line2);color:var(--muted);margin-top:7px}
.teamrole.r1 .teamrank{background:#7C3AED;color:#fff}
.teamtext{display:flex;flex-direction:column;gap:2px;min-width:0}
.teamtext b{font-size:15px;display:flex;flex-wrap:wrap;gap:6px;align-items:center}
.teamtitle{font-weight:600;font-size:12px;padding:1px 8px;border-radius:99px;background:var(--line2);color:var(--muted)}
.teamrole.r1 .teamtitle{background:rgba(124,58,237,.12);color:#6D28D9}
.teamyou{font-size:11px;font-weight:700;padding:1px 7px;border-radius:99px;background:var(--accent);color:#fff}
.teamtext small{color:var(--muted);font-size:12.5px}
.teamtext ul{margin:4px 0 0;padding-left:18px;font-size:13px;color:var(--ink,inherit)}
.setrow.off{opacity:.65}
@media (max-width:640px){.teamrole.r2,.teamrole.r3{margin-left:0}}
`;
