import { useState } from 'react';
import { useWorkoutChoice } from './workoutPick';
import { uid, type Session } from '../data';
import { useStore } from '../store';
import { Field, Icon, Modal } from '../ui';
import { hoursSummary, whyNot } from '../workHours';

const pad = (n: number) => String(n).padStart(2, '0');
const MAX_CLASS = 10;

export const ScheduleModal = ({ onClose, presetClientId, presetStart }: { onClose: () => void; presetClientId?: string; presetStart?: string }) => {
    const { state, update, notify } = useStore();
    const pre = presetStart ? new Date(presetStart) : null;
    const now = new Date();
    const [mode, setMode] = useState<'one' | 'group'>('one');
    const [clientId, setClientId] = useState(presetClientId ?? state.clients[0]?.id ?? '');
    const [groupIds, setGroupIds] = useState<string[]>(presetClientId ? [presetClientId] : []);
    const [className, setClassName] = useState('Cross training class');
    const selected = mode === 'one' ? (clientId ? [clientId] : []) : groupIds;

    // Same workout for everyone, or each client their own
    const wk = useWorkoutChoice(selected, 'Workout template');

    const d0 = pre ?? now;
    const [date, setDate] = useState(`${d0.getFullYear()}-${pad(d0.getMonth() + 1)}-${pad(d0.getDate())}`);
    const [time, setTime] = useState(pre ? `${pad(pre.getHours())}:${pad(pre.getMinutes())}` : `${pad(Math.min(23, now.getHours() + 1))}:00`);
    const [duration, setDuration] = useState(60);
    const [error, setError] = useState('');
    const outside = whyNot(state.hours, new Date(`${date}T${time}:00`).getTime(), duration);


    const save = () => {
        if (mode === 'one' && !clientId) return setError('Choose a client.');
        if (mode === 'group' && selected.length < 2) return setError('Pick at least two clients for a group class.');
        if (selected.length > MAX_CLASS) return setError(`A group class can have up to ${MAX_CLASS} clients.`);
        if (mode === 'group' && !className.trim()) return setError('Give the class a name.');
        if (wk.error) return setError(wk.error);
        const start = new Date(`${date}T${time}:00`);
        if (Number.isNaN(start.getTime())) return setError('Enter a valid date and time.');

        const groupId = mode === 'group' ? uid('g') : undefined;
        const created: Session[] = selected.map((cid): Session => ({
            id: uid('s'),
            trainerId: state.trainer.id,
            clientId: cid,
            templateId: wk.pick(cid),
            start: start.toISOString(),
            durationMin: duration,
            status: 'scheduled',
            ...(groupId ? { groupId, groupName: className.trim() } : {}),
        }));
        const ids = new Set(created.map((s) => s.id));
        update((st) => ({ ...st, sessions: [...st.sessions, ...created] }));
        const label = groupId ? `${className.trim()} booked for ${created.length} clients` : `Session booked for ${state.clients.find((c) => c.id === clientId)?.name}`;
        notify(label, () => update((st) => ({ ...st, sessions: st.sessions.filter((x) => !ids.has(x.id)) })));
        onClose();
    };

    return (
        <Modal
            title={mode === 'group' ? 'Schedule a group class' : 'Schedule a session'}
            onClose={onClose}
            footer={
                <>
                    <button className="btn" onClick={onClose}>Cancel</button>
                    <button className="btn primary" onClick={save}>{mode === 'group' ? `Book class (${selected.length})` : 'Book session'}</button>
                </>
            }
        >
            <div className="seg" role="group" aria-label="Session type" style={{ marginBottom: 14 }}>
                <button aria-pressed={mode === 'one'} onClick={() => setMode('one')}>1-on-1</button>
                <button aria-pressed={mode === 'group'} onClick={() => setMode('group')}>Group class</button>
            </div>
            <div className="grid" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))' }}>
                {mode === 'one' ? (
                    <Field label="Client">
                        <select className="input" value={clientId} onChange={(e) => setClientId(e.target.value)}>
                            {state.clients.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                        </select>
                    </Field>
                ) : (
                    <Field label="Class name">
                        <input className="input" value={className} onChange={(e) => setClassName(e.target.value)} />
                    </Field>
                )}
                <Field label="Date">
                    <input type="date" className="input" value={date} onChange={(e) => setDate(e.target.value)} />
                </Field>
                <Field label="Start time">
                    <input type="time" className="input" value={time} onChange={(e) => setTime(e.target.value)} />
                </Field>
                <Field label="Duration">
                    <select className="input" value={duration} onChange={(e) => setDuration(Number(e.target.value))}>
                        {[30, 40, 45, 60, 75, 90].map((d) => <option key={d} value={d}>{d} min</option>)}
                    </select>
                </Field>
            </div>
            {outside && (
                <div role="status" style={{ display: 'flex', alignItems: 'center', gap: 6, marginTop: 10, fontSize: 13, padding: '8px 10px', borderRadius: 10, background: 'color-mix(in srgb,#F59E0B 14%,transparent)' }}>
                    <Icon name="clock" size={14} /> {outside} ({hoursSummary(state.hours)}). You can still book it.
                </div>
            )}
            {mode === 'group' && (
                <>
                    <h3 style={{ margin: '16px 0 8px' }}>Clients in this class ({selected.length} of up to {MAX_CLASS})</h3>
                    <div className="grid" style={{ gridTemplateColumns: 'repeat(auto-fill, minmax(170px, 1fr))', gap: 6 }}>
                        {state.clients.map((c) => (
                            <label key={c.id} className="row" style={{ gap: 6, cursor: 'pointer' }}>
                                <input
                                    type="checkbox"
                                    checked={groupIds.includes(c.id)}
                                    onChange={(e) => setGroupIds((g) => (e.target.checked ? [...g, c.id] : g.filter((x) => x !== c.id)))}
                                />
                                {c.name}
                            </label>
                        ))}
                    </div>
                    <p className="muted" style={{ fontSize: 13, margin: '10px 0 0' }}>
                        You will see every client in the class. Each client only sees and hears you.
                    </p>
                </>
            )}
            {selected.length > 0 && wk.ui}
            <p className="muted" style={{ fontSize: 13, margin: '10px 0 0' }}>The video call runs inside Vinner. No meeting link is needed.</p>
            {error && <div style={{ color: 'var(--bad)', marginTop: 12 }}>{error}</div>}
        </Modal>
    );
};
