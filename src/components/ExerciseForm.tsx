// Add or edit one exercise in the library.
import { useState } from 'react';
import type { Focus } from '../data';
import { newLibraryExercise, type LibraryExercise } from '../exerciseLibrary';
import { ANIMATION_FILES, animationLabel, ExerciseMedia } from '../exerciseMedia';
import { useStore } from '../store';
import { Field, Modal } from '../ui';
import { FOCUSES } from './TemplateEditor';

export const ExerciseForm = ({ initial, onClose }: { initial?: LibraryExercise; onClose: () => void }) => {
    const { state, update, notify } = useStore();
    const [f, setF] = useState<LibraryExercise>(initial ?? newLibraryExercise('', 'Strength'));
    const [err, setErr] = useState('');
    const set = <K extends keyof LibraryExercise>(k: K, v: LibraryExercise[K]) => setF((x) => ({ ...x, [k]: v }));

    const save = () => {
        const name = f.name.trim();
        if (!name) return setErr('Name is required.');
        const dup = state.library.find((l) => l.id !== f.id && l.name.toLowerCase() === name.toLowerCase());
        if (dup) return setErr(`${dup.name} is already in the library.`);
        const next: LibraryExercise = { ...f, name, muscles: f.muscles.trim(), equipment: f.equipment.trim(), cues: f.cues.trim() };
        const before = state.library;
        update((s) => ({ ...s, library: initial ? s.library.map((l) => (l.id === next.id ? next : l)) : [...s.library, next] }));
        notify(initial ? `${name} saved` : `${name} added to the library`, () => update((s) => ({ ...s, library: before })));
        onClose();
    };

    return (
        <Modal
            title={initial ? `Edit ${initial.name}` : 'New exercise'}
            onClose={onClose}
            footer={
                <>
                    <button className="btn" onClick={onClose}>Cancel</button>
                    <button className="btn primary" onClick={save}>{initial ? 'Save exercise' : 'Add to library'}</button>
                </>
            }
        >
            <div className="grid" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(170px, 1fr))' }}>
                <Field label="Name" style={{ gridColumn: '1 / -1' }}>
                    <input className="input" value={f.name} onChange={(e) => set('name', e.target.value)} />
                </Field>
                <Field label="Category">
                    <select className="input" value={f.category} onChange={(e) => set('category', e.target.value as Focus)}>
                        {FOCUSES.map((c) => <option key={c}>{c}</option>)}
                    </select>
                </Field>
                <Field label="Muscles worked">
                    <input className="input" value={f.muscles} placeholder="Quads, glutes" onChange={(e) => set('muscles', e.target.value)} />
                </Field>
                <Field label="Equipment">
                    <input className="input" value={f.equipment} placeholder="Kettlebell" onChange={(e) => set('equipment', e.target.value)} />
                </Field>
            </div>
            <h3 style={{ margin: '16px 0 8px' }}>Animation</h3>
            <div className="row" style={{ gap: 12, flexWrap: 'nowrap', alignItems: 'center' }}>
                <ExerciseMedia file={f.gif} name={f.name || 'Exercise'} size={84} play="always" />
                <Field label="Animation clients see" style={{ flex: 1 }}>
                    <select className="input" value={f.gif ?? ''} onChange={(e) => set('gif', e.target.value || undefined)}>
                        <option value="">No animation</option>
                        {ANIMATION_FILES.map((a) => (
                            <option key={a} value={a}>
                                {animationLabel(a)}
                                {state.library.some((l) => l.id !== f.id && l.gif === a) ? ' (also used by another exercise)' : ''}
                            </option>
                        ))}
                    </select>
                </Field>
            </div>
            <h3 style={{ margin: '16px 0 4px' }}>Defaults when added</h3>
            <p className="muted" style={{ fontSize: 13, margin: '0 0 8px' }}>You can still change them for each template or client.</p>
            <div className="grid" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(120px, 1fr))' }}>
                <Field label="Sets">
                    <input type="number" min={0} className="input" value={f.sets} onChange={(e) => set('sets', Number(e.target.value) || 0)} />
                </Field>
                <Field label="Reps or time">
                    <input className="input" value={f.reps} onChange={(e) => set('reps', e.target.value)} />
                </Field>
                <Field label="Load or intensity">
                    <input className="input" value={f.load} onChange={(e) => set('load', e.target.value)} />
                </Field>
                <Field label="Rest">
                    <input className="input" value={f.rest} onChange={(e) => set('rest', e.target.value)} />
                </Field>
                <Field label="Coaching cues (clients see these)" style={{ gridColumn: '1 / -1' }}>
                    <textarea className="input" rows={2} value={f.cues} onChange={(e) => set('cues', e.target.value)} />
                </Field>
            </div>
            {err && <div style={{ color: 'var(--bad)', marginTop: 12 }}>{err}</div>}
        </Modal>
    );
};
