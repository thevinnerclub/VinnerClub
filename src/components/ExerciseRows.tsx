// Editable list of exercises (sets, reps, load, rest) with reorder and remove.
// Used by the template editor and by a client's own exercise list.
import type { Exercise } from '../data';
import { ExerciseMedia, mediaFor } from '../exerciseMedia';
import { useStore } from '../store';
import { Icon } from '../ui';

const COLS = '40px 2fr 60px 1fr 1fr 70px 92px';

export const ExerciseRows = ({ rows, onChange }: { rows: Exercise[]; onChange: (rows: Exercise[]) => void }) => {
    const { state } = useStore();
    const set = (id: string, patch: Partial<Exercise>) => onChange(rows.map((e) => (e.id === id ? { ...e, ...patch } : e)));
    const move = (i: number, d: number) => {
        const j = i + d;
        if (j < 0 || j >= rows.length) return;
        const a = [...rows];
        [a[i], a[j]] = [a[j], a[i]];
        onChange(a);
    };

    if (!rows.length) return <div className="card empty">No exercises yet. Search above to add one.</div>;

    return (
        <div style={{ overflowX: 'auto' }}>
            <div style={{ minWidth: 600, display: 'flex', flexDirection: 'column', gap: 6 }}>
                <div className="muted" style={{ display: 'grid', gridTemplateColumns: COLS, gap: 6, fontSize: 12.5 }}>
                    <span />
                    <span>Exercise</span>
                    <span>Sets</span>
                    <span>Reps / time</span>
                    <span>Load / intensity</span>
                    <span>Rest</span>
                    <span />
                </div>
                {rows.map((e, i) => (
                    <div key={e.id} style={{ display: 'grid', gridTemplateColumns: COLS, gap: 6, alignItems: 'center' }}>
                        <ExerciseMedia file={mediaFor(state.library, e)} name={e.name || 'Exercise'} size={36} />
                        <input aria-label={`Exercise ${i + 1} name`} className="input" value={e.name} onChange={(v) => set(e.id, { name: v.target.value })} />
                        <input aria-label={`${e.name || 'Exercise'} sets`} type="number" min={0} className="input" value={e.sets} onChange={(v) => set(e.id, { sets: Number(v.target.value) || 0 })} />
                        <input aria-label={`${e.name || 'Exercise'} reps`} className="input" value={e.reps} onChange={(v) => set(e.id, { reps: v.target.value })} />
                        <input aria-label={`${e.name || 'Exercise'} load`} className="input" value={e.load} onChange={(v) => set(e.id, { load: v.target.value })} />
                        <input aria-label={`${e.name || 'Exercise'} rest`} className="input" value={e.rest} onChange={(v) => set(e.id, { rest: v.target.value })} />
                        <div className="row" style={{ flexWrap: 'nowrap', gap: 2 }}>
                            <button className="btn sm ghost" aria-label="Move up" disabled={i === 0} onClick={() => move(i, -1)} style={{ transform: 'rotate(90deg)' }}>
                                <Icon name="left" size={14} />
                            </button>
                            <button className="btn sm ghost" aria-label="Move down" disabled={i === rows.length - 1} onClick={() => move(i, 1)} style={{ transform: 'rotate(90deg)' }}>
                                <Icon name="right" size={14} />
                            </button>
                            <button className="btn sm ghost danger" aria-label={`Remove ${e.name || 'exercise'}`} onClick={() => onChange(rows.filter((x) => x.id !== e.id))}>
                                <Icon name="trash" size={14} />
                            </button>
                        </div>
                    </div>
                ))}
            </div>
        </div>
    );
};
