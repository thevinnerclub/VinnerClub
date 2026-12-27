import { useState } from 'react';
import { uid, type Exercise, type Focus, type Template } from '../data';
import { fromLibrary, newLibraryExercise } from '../exerciseLibrary';
import { useStore } from '../store';
import { Field, Icon, Modal } from '../ui';
import { ExercisePicker } from './ExercisePicker';
import { ExerciseRows } from './ExerciseRows';

export const FOCUSES: Focus[] = ['Strength', 'Conditioning', 'Cross training', 'Mobility'];

const blankRow = (): Exercise => ({ id: uid('ex'), name: '', sets: 3, reps: '10', load: '', rest: '1:00' });

export const TemplateEditor = ({ initial, onClose }: { initial?: Template; onClose: () => void }) => {
    const { state, update, notify } = useStore();
    const [t, setT] = useState<Template>(
        initial ?? {
            id: uid('tp'),
            trainerId: state.trainer.id,
            name: '',
            focus: 'Strength',
            description: '',
            durationMin: 60,
            exercises: [],
            visibility: 'shared',
            clientIds: [],
            updated: new Date().toISOString(),
        },
    );
    const [err, setErr] = useState('');
    const isNew = !initial || !state.templates.some((x) => x.id === initial.id);
    const addRows = (rows: Exercise[]) => setT((p) => ({ ...p, exercises: [...p.exercises, ...rows] }));

    const save = () => {
        if (!t.name.trim()) return setErr('Give the template a name.');
        const exercises = t.exercises.filter((e) => e.name.trim());
        if (!exercises.length) return setErr('Add at least one exercise.');
        if (t.visibility === 'assigned' && !t.clientIds.length) return setErr('Pick at least one client, or share with all clients.');
        const next = { ...t, exercises, updated: new Date().toISOString() };
        const prev = state.templates;
        update((s) => ({ ...s, templates: isNew ? [...s.templates, next] : s.templates.map((x) => (x.id === next.id ? next : x)) }));
        notify(isNew ? `Template "${next.name}" created` : `Template "${next.name}" saved`, () => update((s) => ({ ...s, templates: prev })));
        onClose();
    };

    return (
        <Modal
            title={isNew ? 'New template' : 'Edit template'}
            onClose={onClose}
            footer={<><button className="btn" onClick={onClose}>Cancel</button><button className="btn primary" onClick={save}>Save template</button></>}
        >
            <div className="grid" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(160px, 1fr))' }}>
                <Field label="Name" style={{ gridColumn: '1 / -1' }}>
                    <input className="input" value={t.name} onChange={(e) => setT({ ...t, name: e.target.value })} />
                </Field>
                <Field label="Focus">
                    <select className="input" value={t.focus} onChange={(e) => setT({ ...t, focus: e.target.value as Focus })}>
                        {FOCUSES.map((f) => <option key={f}>{f}</option>)}
                    </select>
                </Field>
                <Field label="Duration (min)">
                    <input type="number" className="input" value={t.durationMin} onChange={(e) => setT({ ...t, durationMin: Number(e.target.value) || 0 })} />
                </Field>
                <Field label="Description" style={{ gridColumn: '1 / -1' }}>
                    <input className="input" value={t.description} onChange={(e) => setT({ ...t, description: e.target.value })} />
                </Field>
            </div>

            <h3 style={{ margin: '18px 0 8px' }}>Exercises ({t.exercises.length})</h3>
            <ExercisePicker
                library={state.library}
                added={t.exercises.map((e) => e.libraryId)}
                onPick={(l) => addRows([fromLibrary(l)])}
                onCreate={(name) => {
                    const l = newLibraryExercise(name, t.focus);
                    update((s) => ({ ...s, library: [...s.library, l] }));
                    addRows([fromLibrary(l)]);
                }}
            />
            <div style={{ marginTop: 10 }}>
                <ExerciseRows rows={t.exercises} onChange={(rows) => setT((p) => ({ ...p, exercises: rows }))} />
            </div>
            <button className="btn sm ghost" style={{ marginTop: 6 }} onClick={() => addRows([blankRow()])}>
                <Icon name="plus" size={14} /> Add a row by hand
            </button>

            <h3 style={{ margin: '18px 0 8px' }}>Who can use it</h3>
            <div className="seg" role="group" aria-label="Visibility">
                <button aria-pressed={t.visibility === 'shared'} onClick={() => setT({ ...t, visibility: 'shared' })}>Shared with all clients</button>
                <button aria-pressed={t.visibility === 'assigned'} onClick={() => setT({ ...t, visibility: 'assigned' })}>Specific clients</button>
            </div>
            {t.visibility === 'assigned' && (
                <div className="grid" style={{ gridTemplateColumns: 'repeat(auto-fill, minmax(170px, 1fr))', marginTop: 10, gap: 6 }}>
                    {state.clients.map((c) => (
                        <label key={c.id} className="row" style={{ gap: 6, cursor: 'pointer' }}>
                            <input
                                type="checkbox"
                                checked={t.clientIds.includes(c.id)}
                                onChange={(e) =>
                                    setT({ ...t, clientIds: e.target.checked ? [...t.clientIds, c.id] : t.clientIds.filter((x) => x !== c.id) })
                                }
                            />
                            {c.name}
                        </label>
                    ))}
                </div>
            )}
            {err && <div style={{ color: 'var(--bad)', marginTop: 12 }}>{err}</div>}
        </Modal>
    );
};
