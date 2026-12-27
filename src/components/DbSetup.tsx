// First sign-in to an empty database: choose what to start with.
import { useMemo, useState } from 'react';
import type { AppState } from '../data';
import { freshState } from '../cloud/boot';
import { useStore } from '../store';
import { Icon, Modal } from '../ui';

type Choice = 'browser' | 'fresh';

const count = (s: AppState) => `${s.clients.length} clients, ${s.sessions.length} sessions, ${s.invoices.length} invoices, ${s.logs.length} workouts`;

export const DbSetup = () => {
    const { setupDatabase, browserData, notify, signOut, state } = useStore();
    const local = useMemo(browserData, [browserData]);
    const [choice, setChoice] = useState<Choice>(local && local.clients.length ? 'browser' : 'fresh');
    const [busy, setBusy] = useState(false);
    const [err, setErr] = useState('');

    const options: Array<{ id: Choice; title: string; text: string; off?: boolean }> = [
        {
            id: 'browser',
            title: 'Move the data from this browser',
            text: local ? `Everything saved here so far: ${count(local)}.` : 'Nothing is saved in this browser.',
            off: !local,
        },
        { id: 'fresh', title: 'Start fresh', text: `${state.trainer.name}'s profile, the exercise library, workout templates and 3 example plans. No clients yet.` },
    ];

    const go = async () => {
        setBusy(true);
        setErr('');
        const start = choice === 'browser' && local ? local : freshState();
        const e = await setupDatabase({ ...start, theme: start.theme ?? state.theme });
        setBusy(false);
        if (e) setErr(e);
        else notify(choice === 'browser' ? 'Your data is now in the database' : 'Database ready');
    };

    return (
        <Modal
            title="Set up your database"
            onClose={() => notify('Pick how to start, so your changes can be saved.')}
            footer={
                <>
                    <button className="btn ghost" onClick={signOut} disabled={busy}>
                        Sign out
                    </button>
                    <button className="btn primary" onClick={go} disabled={busy}>
                        <Icon name="check" size={16} /> {busy ? 'Setting up' : 'Start'}
                    </button>
                </>
            }
        >
            <p className="muted" style={{ marginTop: 0, fontSize: 14 }}>
                The database is connected and empty. Choose what goes in first. You do this once; after that every change is saved there and shows up on every device.
            </p>
            <div className="dbopts" role="radiogroup" aria-label="Start with">
                {options.map((o) => (
                    <label key={o.id} className={`dbopt ${choice === o.id ? 'on' : ''} ${o.off ? 'off' : ''}`}>
                        <input type="radio" name="dbstart" checked={choice === o.id} disabled={o.off || busy} onChange={() => setChoice(o.id)} />
                        <span>
                            <b>{o.title}</b>
                            <small>{o.text}</small>
                        </span>
                    </label>
                ))}
            </div>
            {err && (
                <div className="loginerr" role="alert" style={{ marginTop: 12 }}>
                    {err}
                </div>
            )}
        </Modal>
    );
};
