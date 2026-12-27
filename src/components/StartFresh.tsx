// Remove the demo data and start with real clients (Navin). Keeps his profile, colours, settings, working
// hours and the exercise library; workout templates are kept as starting points unless he says otherwise.
// Changes go through the normal save, so on the server the demo records are deleted for every device.
import { useState } from 'react';
import type { AppState } from '../data';
import { useStore } from '../store';
import { Icon, Modal } from '../ui';

/** Demo clients are c-1 … c-6 (real ones get random ids). */
export const isDemoClient = (id: string) => /^c-[1-6]$/.test(id);
export const hasDemoData = (s: AppState) => s.clients.some((c) => isDemoClient(c.id));

/** Everything kept, nothing about clients. */
export const freshFrom = (s: AppState, keepTemplates: boolean): AppState => ({
    ...s,
    clients: [],
    sessions: [],
    invoices: [],
    expenses: [],
    logs: [],
    weights: [],
    announcements: [],
    asks: [],
    // A client's own plan belonged to that demo client; shared templates stay as starting points
    templates: keepTemplates ? s.templates.filter((t) => t.visibility === 'shared').map((t) => ({ ...t, clientIds: [] })) : [],
    guestLinks: s.guestLinks ? { ...s.guestLinks, links: {}, rooms: [] } : s.guestLinks,
});

const OPEN_NEW = 'hybrix-open-new-client';
/** The Clients page opens "Add client" once after starting fresh. */
export const takeOpenNewClient = () => {
    try {
        const v = window.sessionStorage.getItem(OPEN_NEW) === '1';
        window.sessionStorage.removeItem(OPEN_NEW);
        return v;
    } catch {
        return false;
    }
};

export const StartFreshModal = ({ onClose }: { onClose: () => void }) => {
    const { state, update, notify, setView, setRole, dataMode } = useStore();
    const [keepTpl, setKeepTpl] = useState(true);
    const [sure, setSure] = useState(false);
    const shared = state.templates.filter((t) => t.visibility === 'shared').length;
    const rows: Array<[string, number]> = [
        ['clients', state.clients.length],
        ['sessions', state.sessions.length],
        ['invoices', state.invoices.length],
        ['expenses', state.expenses.length],
        ['logged workouts', state.logs.length],
        ['weigh-ins', state.weights.length],
        ['messages', state.announcements.length],
        ['session requests', (state.asks ?? []).length],
    ];
    const go = () => {
        setRole({ kind: 'trainer' });
        update((s) => freshFrom(s, keepTpl));
        try {
            window.sessionStorage.setItem(OPEN_NEW, '1');
        } catch {
            /* fine */
        }
        setView('clients');
        notify(dataMode === 'cloud' ? 'Demo data removed for every device. Add your first client.' : 'Demo data removed. Add your first client.');
        onClose();
    };
    return (
        <Modal
            title="Remove demo data and start fresh"
            onClose={onClose}
            footer={
                <>
                    <button className="btn" onClick={onClose}>
                        Cancel
                    </button>
                    <button className="btn danger" disabled={!sure} onClick={go}>
                        <Icon name="trash" size={15} /> Remove and start fresh
                    </button>
                </>
            }
        >
            <div className="sfx">
                <div className="sfxcols">
                    <div>
                        <b className="sfxh bad">Removed</b>
                        <ul>
                            {rows
                                .filter(([, n]) => n > 0)
                                .map(([l, n]) => (
                                    <li key={l}>
                                        <b>{n}</b> {l}
                                    </li>
                                ))}
                            <li>the demo clients' sign-ins and their own plans</li>
                        </ul>
                    </div>
                    <div>
                        <b className="sfxh good">Kept</b>
                        <ul>
                            <li>Your profile ({state.trainer.name})</li>
                            <li>
                                Exercise library (<b>{state.library.length}</b> with animations)
                            </li>
                            {keepTpl && (
                                <li>
                                    <b>{shared}</b> workout templates
                                </li>
                            )}
                            <li>Colours, settings, working hours, reminders</li>
                            <li>Your sign-in and Amit's</li>
                        </ul>
                    </div>
                </div>
                <label className="sfxcheck">
                    <input type="checkbox" checked={keepTpl} onChange={(e) => setKeepTpl(e.target.checked)} />
                    <span>
                        Keep the workout templates <small>Good starting points; you can edit or delete them later.</small>
                    </span>
                </label>
                {state.trainer.email === 'navin@vinner.club' && (
                    <div className="sfxnote">
                        <Icon name="user" size={14} /> Your profile still has sample details (email, phone, about). Update them in <b>My profile</b> before clients sign in.
                    </div>
                )}
                {dataMode === 'cloud' && <div className="sfxnote">This removes them from the database, so every device and every signed-in client sees it. Want a copy first? Settings › Data › Download a backup.</div>}
                <label className="sfxcheck sure">
                    <input type="checkbox" checked={sure} onChange={(e) => setSure(e.target.checked)} />
                    <span>I understand the demo clients and everything about them will be removed.</span>
                </label>
            </div>
        </Modal>
    );
};

/** On the Clients page while demo clients are still there. */
export const DemoBanner = () => {
    const { state, auth } = useStore();
    const [open, setOpen] = useState(false);
    if (auth?.kind !== 'admin' || !hasDemoData(state)) return null;
    const names = state.clients.filter((c) => isDemoClient(c.id)).map((c) => c.name.split(' ')[0]);
    return (
        <>
            <style>{startFreshCss}</style>
            <div className="sfxbanner">
                <Icon name="flame" size={18} />
                <span>
                    <b>These are demo clients</b>
                    <small>{names.join(', ')} and their sessions, invoices and workouts are sample data. Remove them to start with your own clients.</small>
                </span>
                <button className="btn sm primary" onClick={() => setOpen(true)}>
                    Remove demo data
                </button>
            </div>
            {open && <StartFreshModal onClose={() => setOpen(false)} />}
        </>
    );
};

/** Settings › Data: start fresh, or load the demo again (replaces everything). */
export const DemoDataCard = () => {
    const { state, auth } = useStore();
    const [open, setOpen] = useState(false);
    if (auth?.kind !== 'admin') return null;
    const demo = hasDemoData(state);
    return (
        <section className="section setsec">
            <style>{startFreshCss}</style>
            <h2>{demo ? 'Demo data' : 'Start fresh'}</h2>
            <p className="muted setsub">
                {demo
                    ? `The portal still has the sample clients (${state.clients.filter((c) => isDemoClient(c.id)).length}) and their sessions. Remove them before adding real clients.`
                    : `No demo data. ${state.clients.length} ${state.clients.length === 1 ? 'client' : 'clients'} of your own.`}
            </p>
            <div className="row" style={{ gap: 8 }}>
                {state.clients.length + state.sessions.length > 0 && (
                    <button className="btn danger" onClick={() => setOpen(true)}>
                        <Icon name="trash" size={15} /> {demo ? 'Remove demo data and start fresh' : 'Remove all clients and start fresh'}
                    </button>
                )}
            </div>
            {open && <StartFreshModal onClose={() => setOpen(false)} />}
        </section>
    );
};

export const startFreshCss = `
.sfx{display:flex;flex-direction:column;gap:14px}
.sfxcols{display:grid;grid-template-columns:repeat(auto-fit,minmax(200px,1fr));gap:12px}
.sfxcols>div{border:1px solid var(--line);border-radius:12px;padding:10px 14px}
.sfxcols ul{margin:6px 0 0;padding-left:18px;font-size:13.5px;display:flex;flex-direction:column;gap:3px}
.sfxh{font-size:12px;text-transform:uppercase;letter-spacing:.06em}
.sfxh.bad{color:var(--bad)}
.sfxh.good{color:var(--good)}
.sfxcheck{display:flex;gap:10px;align-items:flex-start;cursor:pointer;font-size:14px}
.sfxcheck input{width:18px;height:18px;margin-top:1px;accent-color:var(--accent);flex:none}
.sfxcheck small{display:block;font-size:12.5px;color:var(--muted)}
.sfxcheck.sure{padding:10px 12px;border-radius:12px;background:color-mix(in srgb,var(--bad) 7%,transparent)}
.sfxnote{display:flex;gap:6px;align-items:flex-start;font-size:13px;padding:8px 10px;border-radius:10px;background:var(--line2)}
.sfxnote svg{margin-top:2px;flex:none}
.sfxbanner{display:flex;align-items:center;gap:12px;flex-wrap:wrap;padding:12px 14px;margin-bottom:14px;border-radius:14px;border:1px dashed color-mix(in srgb,#F59E0B 60%,var(--line));background:color-mix(in srgb,#F59E0B 9%,var(--surface))}
.sfxbanner>svg{color:#B45309;flex:none}
.sfxbanner>span{flex:1;min-width:220px;display:flex;flex-direction:column}
.sfxbanner small{font-size:12.5px;color:var(--muted)}
.btn.danger:not(.ghost){background:var(--bad);border-color:var(--bad);color:#fff}
.btn.danger:not(.ghost):disabled{opacity:.5}
`;
