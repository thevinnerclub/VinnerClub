// Exercises page (admin): search the library, add, edit, delete, and add or remove an exercise for clients.
import { useState } from 'react';
import type { Focus } from '../data';
import { EQUIPMENT_GROUPS, equipmentGroup, fromLibrary, HOME_KIT, type EquipmentGroup, type LibraryExercise } from '../exerciseLibrary';
import { ExerciseMedia, ExerciseViewer, prescriptionText } from '../exerciseMedia';
import { useStore } from '../store';
import { Badge, Icon, Modal } from '../ui';
import { ExerciseForm } from './ExerciseForm';
import { ProgressionSettings } from './ProgressionSettings';
import { rulesLabel } from '../workouts';
import { FOCUSES } from './TemplateEditor';

export const focusTone = (f: Focus) => (f === 'Strength' ? 'neutral' : f === 'Conditioning' ? 'acc' : f === 'Mobility' ? 'good' : 'warn');
const plural = (n: number, w: string) => `${n} ${w}${n === 1 ? '' : 's'}`;

export const ExerciseLibrary = () => {
    const { state, update, notify } = useStore();
    const [q, setQ] = useState('');
    const [cat, setCat] = useState<Focus | 'All'>('All');
    const [editing, setEditing] = useState<LibraryExercise | 'new' | null>(null);
    const [assign, setAssign] = useState<LibraryExercise | null>(null);
    const [watch, setWatch] = useState<LibraryExercise | null>(null);
    const [animOnly, setAnimOnly] = useState(false);
    const [rulesOpen, setRulesOpen] = useState(false);
    const [eq, setEq] = useState<EquipmentGroup[]>([]);

    const needle = q.trim().toLowerCase();
    // Search, category and animation filters first; the equipment counts show what each chip would leave
    const base = state.library.filter(
        (l) =>
            (!animOnly || !!l.gif) &&
            (cat === 'All' || l.category === cat) &&
            (!needle || [l.name, l.muscles, l.equipment, l.cues, equipmentGroup(l.equipment)].some((v) => v.toLowerCase().includes(needle))),
    );
    const eqCount = (g: EquipmentGroup) => base.filter((l) => equipmentGroup(l.equipment) === g).length;
    const list = base.filter((l) => !eq.length || eq.includes(equipmentGroup(l.equipment))).sort((a, b) => a.name.localeCompare(b.name));
    const isKit = eq.length === HOME_KIT.length && HOME_KIT.every((g) => eq.includes(g));
    const toggleEq = (g: EquipmentGroup) => setEq((x) => (x.includes(g) ? x.filter((y) => y !== g) : [...x, g]));

    const clientsWith = (l: LibraryExercise) => state.clients.filter((c) => (c.program ?? []).some((e) => e.libraryId === l.id));
    const templatesWith = (l: LibraryExercise) =>
        state.templates.filter((t) => t.exercises.some((e) => e.libraryId === l.id || e.name.toLowerCase() === l.name.toLowerCase()));

    const remove = (l: LibraryExercise) => {
        const before = state.library;
        update((s) => ({ ...s, library: s.library.filter((x) => x.id !== l.id) }));
        notify(`${l.name} removed from the library. Templates and clients keep their copy.`, () => update((s) => ({ ...s, library: before })));
    };

    const rowCss = `
tr.exrow{cursor:pointer;transition:background .12s}
tr.exrow:hover>td{background:rgba(var(--accent-rgb,31,111,235),.05)}
tr.exrow:focus-visible{outline:2px solid var(--accent);outline-offset:-2px}
tr.exrow:hover b{color:var(--accent)}
`;
    return (
        <>
            <div className="sechead">
                <div className="field" style={{ width: 300, maxWidth: '100%' }}>
                    <label htmlFor="exq">Search exercises</label>
                    <input id="exq" className="input" value={q} placeholder="Name, muscle or equipment" onChange={(e) => setQ(e.target.value)} />
                </div>
                <div className="row" style={{ gap: 6 }}>
                    <button className="btn" onClick={() => setRulesOpen(true)}>
                        <Icon name="trendup" size={16} /> Progression: {rulesLabel(state.progression)}
                    </button>
                    <button className="btn primary" onClick={() => setEditing('new')}>
                        <Icon name="plus" size={16} /> New exercise
                    </button>
                </div>
            </div>
            <div className="seg scrollseg" role="group" aria-label="Filter by category">
                {(['All', ...FOCUSES] as const).map((f) => (
                    <button key={f} aria-pressed={cat === f} onClick={() => setCat(f)}>
                        {f}
                    </button>
                ))}
            </div>
            <div className="chips eqchips" role="group" aria-label="Filter by equipment">
                <button className="chip kit" aria-pressed={isKit} title="Bodyweight, dumbbells, kettlebell and bands" onClick={() => setEq(isKit ? [] : [...HOME_KIT])}>
                    <Icon name="dumbbell" size={14} /> Home kit <b>{HOME_KIT.reduce((a, g) => a + eqCount(g), 0)}</b>
                </button>
                <span className="eqsep" aria-hidden />
                {EQUIPMENT_GROUPS.map((g) => {
                    const n = eqCount(g);
                    if (!n && !eq.includes(g)) return null;
                    return (
                        <button key={g} className="chip" aria-pressed={eq.includes(g)} onClick={() => toggleEq(g)}>
                            {g === 'Bodyweight' ? 'Bodyweight only' : g} <b>{n}</b>
                        </button>
                    );
                })}
                {eq.length > 0 && (
                    <button className="chip eqclear" onClick={() => setEq([])}>
                        <Icon name="x" size={13} /> Clear
                    </button>
                )}
            </div>
            <div className="row" style={{ justifyContent: 'space-between', marginBottom: 8 }}>
                <span className="muted" style={{ fontSize: 13 }}>
                    {list.length} of {state.library.length} exercises · {state.library.filter((l) => l.gif).length} with an animation. Hover a picture to
                    play it, click it to watch it big. Click a row to edit the exercise.
                </span>
                <label className="row" style={{ gap: 6, cursor: 'pointer', fontSize: 13 }}>
                    <input type="checkbox" checked={animOnly} onChange={(e) => setAnimOnly(e.target.checked)} /> Only with animation
                </label>
            </div>
            <style>{rowCss}</style>
            <div className="tablewrap">
                <table className="fit hc3 hc4 hc5">
                    <thead>
                        <tr>
                            <th>Exercise</th>
                            <th>Category</th>
                            <th>Equipment</th>
                            <th>Default</th>
                            <th>Used by</th>
                            <th />
                        </tr>
                    </thead>
                    <tbody>
                        {list.map((l) => {
                            const cw = clientsWith(l).length;
                            const tw = templatesWith(l).length;
                            return (
                                <tr
                                    key={l.id}
                                    className="click exrow"
                                    tabIndex={0}
                                    aria-label={`Edit ${l.name}`}
                                    title="Click to edit"
                                    onClick={() => setEditing(l)}
                                    onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && e.target === e.currentTarget && (e.preventDefault(), setEditing(l))}
                                >
                                    <td style={{ maxWidth: 340 }}>
                                        <div className="row" style={{ flexWrap: 'nowrap', gap: 10 }}>
                                            {/* the picture still opens the animation */}
                                            <span onClick={(e) => l.gif && e.stopPropagation()}>
                                                <ExerciseMedia file={l.gif} name={l.name} size={52} onOpen={l.gif ? () => setWatch(l) : undefined} />
                                            </span>
                                            <div style={{ minWidth: 0 }}>
                                                <b>{l.name}</b>
                                                <div className="muted" style={{ fontSize: 12.5 }}>{[l.muscles, l.cues].filter(Boolean).join(' · ')}</div>
                                            </div>
                                        </div>
                                    </td>
                                    <td><Badge tone={focusTone(l.category)}>{l.category}</Badge></td>
                                    <td>{l.equipment || <span className="muted">None</span>}</td>
                                    <td className="num" style={{ whiteSpace: 'nowrap' }}>
                                        {l.sets} x {l.reps}
                                        {l.load ? ` · ${l.load}` : ''}
                                    </td>
                                    <td style={{ fontSize: 13 }}>
                                        {cw || tw ? [cw ? plural(cw, 'client') : '', tw ? plural(tw, 'template') : ''].filter(Boolean).join(', ') : <span className="muted">Not used</span>}
                                    </td>
                                    <td className="right" onClick={(e) => e.stopPropagation()}>
                                        <div className="row" style={{ gap: 2, flexWrap: 'nowrap', justifyContent: 'flex-end' }}>
                                            <button className="btn sm" onClick={() => setAssign(l)}>
                                                <Icon name="users" size={14} /> Clients
                                            </button>
                                            <button className="btn sm ghost" aria-label={`Edit ${l.name}`} onClick={() => setEditing(l)}>
                                                <Icon name="edit" size={14} />
                                            </button>
                                            <button className="btn sm ghost danger" aria-label={`Delete ${l.name}`} onClick={() => remove(l)}>
                                                <Icon name="trash" size={14} />
                                            </button>
                                        </div>
                                    </td>
                                </tr>
                            );
                        })}
                        {!list.length && (
                            <tr>
                                <td colSpan={6} className="empty">
                                    {state.library.length ? 'No exercises match your search and filters.' : 'The library is empty. Add your first exercise.'}
                                </td>
                            </tr>
                        )}
                    </tbody>
                </table>
            </div>
            {editing && <ExerciseForm initial={editing === 'new' ? undefined : editing} onClose={() => setEditing(null)} />}
            {rulesOpen && <ProgressionSettings onClose={() => setRulesOpen(false)} />}
            {assign && <AssignToClients exercise={assign} onClose={() => setAssign(null)} />}
            {watch && (
                <ExerciseViewer
                    name={watch.name}
                    file={watch.gif}
                    facts={[watch.category, watch.muscles, watch.equipment].filter(Boolean).join(' · ')}
                    prescription={`Default: ${prescriptionText(watch)}`}
                    cues={watch.cues}
                    onClose={() => setWatch(null)}
                    actions={
                        <button
                            className="btn"
                            onClick={() => {
                                setAssign(watch);
                                setWatch(null);
                            }}
                        >
                            <Icon name="users" size={14} /> Add to clients
                        </button>
                    }
                />
            )}
        </>
    );
};

/** Tick the clients who should have this exercise in their list; untick to remove it. */
const AssignToClients = ({ exercise, onClose }: { exercise: LibraryExercise; onClose: () => void }) => {
    const { state, update, notify } = useStore();
    const had = state.clients.filter((c) => (c.program ?? []).some((e) => e.libraryId === exercise.id)).map((c) => c.id);
    const [sel, setSel] = useState<string[]>(had);

    const save = () => {
        const add = sel.filter((id) => !had.includes(id));
        const rem = had.filter((id) => !sel.includes(id));
        if (!add.length && !rem.length) return onClose();
        const before = state.clients;
        update((s) => ({
            ...s,
            clients: s.clients.map((c) =>
                add.includes(c.id)
                    ? { ...c, program: [...(c.program ?? []), fromLibrary(exercise)] }
                    : rem.includes(c.id)
                      ? { ...c, program: (c.program ?? []).filter((e) => e.libraryId !== exercise.id) }
                      : c,
            ),
        }));
        const parts = [add.length ? `added for ${plural(add.length, 'client')}` : '', rem.length ? `removed for ${plural(rem.length, 'client')}` : ''];
        notify(`${exercise.name} ${parts.filter(Boolean).join(', ')}`, () => update((s) => ({ ...s, clients: before })));
        onClose();
    };

    return (
        <Modal
            title={`${exercise.name}: which clients?`}
            onClose={onClose}
            footer={
                <>
                    <button className="btn" onClick={onClose}>Cancel</button>
                    <button className="btn primary" onClick={save}>Save</button>
                </>
            }
        >
            <p className="muted" style={{ fontSize: 13, margin: '0 0 12px' }}>
                Ticked clients see this exercise under My program. Untick a client to remove it from their list.
            </p>
            <div className="grid" style={{ gridTemplateColumns: 'repeat(auto-fill, minmax(190px, 1fr))', gap: 8 }}>
                {state.clients.map((c) => (
                    <label key={c.id} className="row" style={{ gap: 6, cursor: 'pointer' }}>
                        <input
                            type="checkbox"
                            checked={sel.includes(c.id)}
                            onChange={(e) => setSel((x) => (e.target.checked ? [...x, c.id] : x.filter((id) => id !== c.id)))}
                        />
                        {c.name}
                        {had.includes(c.id) && <span className="muted" style={{ fontSize: 12.5 }}>has it</span>}
                    </label>
                ))}
            </div>
        </Modal>
    );
};
