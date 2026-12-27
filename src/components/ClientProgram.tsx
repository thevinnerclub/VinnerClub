// A client's own exercise list: Navin adds and removes exercises for one client;
// the client sees the list under My program, with each exercise's animation.
import { useState } from 'react';
import type { Client, Exercise } from '../data';
import { fromLibrary, newLibraryExercise } from '../exerciseLibrary';
import { ExerciseMedia, ExerciseViewer, mediaFor, prescriptionText } from '../exerciseMedia';
import { suggestNext } from '../workouts';
import { useStore } from '../store';
import { Icon, Modal } from '../ui';
import { ExercisePicker } from './ExercisePicker';
import { ExerciseRows } from './ExerciseRows';

export const ClientProgram = ({ client, onClose }: { client: Client; onClose: () => void }) => {
    const { state, update, notify } = useStore();
    const [rows, setRows] = useState<Exercise[]>(client.program ?? []);
    const first = client.name.split(' ')[0];

    const save = () => {
        const clean = rows.filter((r) => r.name.trim()).map((r) => ({ ...r, name: r.name.trim() }));
        const before = client.program ?? [];
        const setProgram = (program: Exercise[]) =>
            update((s) => ({ ...s, clients: s.clients.map((c) => (c.id === client.id ? { ...c, program } : c)) }));
        setProgram(clean);
        notify(`${clean.length} exercises saved for ${client.name}`, () => setProgram(before));
        onClose();
    };

    return (
        <Modal
            title={`Exercises for ${client.name}`}
            onClose={onClose}
            footer={
                <>
                    <button className="btn" onClick={onClose}>Cancel</button>
                    <button className="btn primary" onClick={save}>Save exercises</button>
                </>
            }
        >
            <p className="muted" style={{ fontSize: 13, margin: '0 0 12px' }}>
                {first} sees these under My program, with an animation for each one. Search the library to add one, and remove any {first} should
                stop doing.
            </p>
            <ExercisePicker
                library={state.library}
                added={rows.map((r) => r.libraryId)}
                onPick={(l) => setRows((r) => [...r, fromLibrary(l)])}
                onCreate={(name) => {
                    const l = newLibraryExercise(name, 'Strength');
                    update((s) => ({ ...s, library: [...s.library, l] }));
                    setRows((r) => [...r, fromLibrary(l)]);
                }}
            />
            <div style={{ marginTop: 12 }}>
                <ExerciseRows rows={rows} onChange={setRows} />
            </div>
        </Modal>
    );
};

/** Client view: the exercises Navin picked for you, each with its animation. */
export const MyExercises = ({ clientId }: { clientId: string }) => {
    const { state, openLogger } = useStore();
    const [open, setOpen] = useState<Exercise | null>(null);
    const client = state.clients.find((c) => c.id === clientId);
    const list = client?.program ?? [];
    if (!list.length) return null;
    const libOf = (e: Exercise) => state.library.find((l) => l.id === e.libraryId);

    return (
        <section className="section" style={{ paddingTop: 0 }}>
            <div className="row" style={{ justifyContent: 'space-between' }}>
                <h2 style={{ marginBottom: 2 }}>Your exercises</h2>
                <button className="btn primary" onClick={() => openLogger({ clientId })}>
                    <Icon name="clipboard" size={16} /> Log a workout
                </button>
            </div>
            <p className="muted" style={{ fontSize: 13, margin: '0 0 12px' }}>
                Picked for you by {state.trainer.name}. Tap one to watch it full size.
            </p>
            <div className="excards">
                {list.map((e, i) => {
                    const lib = libOf(e);
                    const gif = mediaFor(state.library, e);
                    const sug = suggestNext(state, clientId, e);
                    return (
                        <button key={e.id} className="card excard" onClick={() => setOpen(e)} aria-label={`Watch how to do ${e.name}`}>
                            <ExerciseMedia file={gif} name={e.name} size={92} play="always" />
                            <span style={{ minWidth: 0 }}>
                                <b>
                                    {i + 1}. {e.name}
                                </b>
                                <span className="num excardrx">{prescriptionText(e)}</span>
                                {sug && (
                                    <span className={`excardnext ${sug.kind}`}>
                                        Next time: {sug.headline}
                                        {sug.delta ? ` (${sug.delta})` : ''}
                                    </span>
                                )}
                                {lib?.cues && <span className="excardcue">{lib.cues}</span>}
                            </span>
                        </button>
                    );
                })}
            </div>
            {open && (
                <ExerciseViewer
                    name={open.name}
                    file={mediaFor(state.library, open)}
                    facts={[libOf(open)?.muscles, libOf(open)?.equipment].filter(Boolean).join(' · ')}
                    prescription={prescriptionText(open)}
                    cues={libOf(open)?.cues}
                    onClose={() => setOpen(null)}
                />
            )}
        </section>
    );
};
