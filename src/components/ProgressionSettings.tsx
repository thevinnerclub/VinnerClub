// Progression steps: the coach default for every client, or one client's own steps.
import { useState } from 'react';
import { useStore } from '../store';
import { Field, Modal } from '../ui';
import { DEFAULT_RULES, PRESETS, presetOf, previewRules, rulesLabel, type ProgressionRules } from '../workouts';

type NumKey = Exclude<keyof ProgressionRules, 'holdAllOut'>;

const FIELDS: Array<{ k: NumKey; label: string; unit: string; step: number; min: number; max: number }> = [
    { k: 'lowerStep', label: 'Big lower-body lifts from 60 kg', unit: 'kg', step: 0.25, min: 0.25, max: 20 },
    { k: 'mainStep', label: 'Other lifts from 20 kg', unit: 'kg', step: 0.25, min: 0.25, max: 20 },
    { k: 'lightStep', label: 'Weights from 8 to 20 kg', unit: 'kg', step: 0.25, min: 0.25, max: 10 },
    { k: 'tinyStep', label: 'Weights under 8 kg', unit: 'kg', step: 0.25, min: 0.25, max: 5 },
    { k: 'repStep', label: 'Bodyweight reps (doubled from 15 reps)', unit: 'reps', step: 1, min: 1, max: 10 },
    { k: 'secStep', label: 'Timed holds (doubled from 60 s)', unit: 's', step: 1, min: 1, max: 60 },
    { k: 'dropPct', label: 'Drop back after two missed sessions (0 = never)', unit: '%', step: 1, min: 0, max: 50 },
];

export const ProgressionSettings = ({ clientId, onClose }: { clientId?: string; onClose: () => void }) => {
    const { state, update, notify } = useStore();
    const client = clientId ? state.clients.find((c) => c.id === clientId) : undefined;
    const coach = state.progression ?? DEFAULT_RULES;
    const [useDefault, setUseDefault] = useState(!!client && !client.progression);
    const [r, setR] = useState<ProgressionRules>(() => ({ ...(client?.progression ?? coach) }));
    const [err, setErr] = useState('');
    const shown = useDefault ? coach : r;
    const preset = presetOf(shown);
    const first = client?.name.split(' ')[0];
    const own = state.clients.filter((c) => c.progression);

    const save = () => {
        if (!useDefault) {
            const bad = FIELDS.find((f) => !(r[f.k] >= f.min && r[f.k] <= f.max));
            if (bad) return setErr(`${bad.label}: use a value from ${bad.min} to ${bad.max} ${bad.unit}.`);
        }
        if (client) {
            const before = client.progression;
            const next = useDefault ? undefined : { ...r };
            const put = (p?: ProgressionRules) =>
                update((s) => ({ ...s, clients: s.clients.map((c) => (c.id === client.id ? { ...c, progression: p } : c)) }));
            put(next);
            notify(`${client.name}: ${next ? rulesLabel(next) : 'coach default'} progression saved`, () => put(before));
        } else {
            const before = state.progression;
            update((s) => ({ ...s, progression: { ...r } }));
            notify('Default progression saved', () => update((s) => ({ ...s, progression: before })));
        }
        onClose();
    };

    return (
        <Modal
            title={client ? `Progression for ${client.name}` : 'Progression rules'}
            onClose={onClose}
            footer={
                <>
                    <button className="btn" onClick={onClose}>
                        Cancel
                    </button>
                    <button className="btn primary" onClick={save}>
                        Save
                    </button>
                </>
            }
        >
            <p className="muted" style={{ fontSize: 13, margin: '0 0 12px' }}>
                {client
                    ? `How much ${first}'s suggestions go up when every set was done.`
                    : 'How much suggestions go up when every set was done. Used for every client who has no steps of their own.'}
            </p>
            {client && (
                <div className="seg" role="group" aria-label="Which steps" style={{ marginBottom: 12 }}>
                    <button aria-pressed={useDefault} onClick={() => setUseDefault(true)}>
                        Coach default ({rulesLabel(coach)})
                    </button>
                    <button aria-pressed={!useDefault} onClick={() => setUseDefault(false)}>
                        Own steps for {first}
                    </button>
                </div>
            )}
            <div className="seg" role="group" aria-label="Preset" style={{ marginBottom: 6 }}>
                {PRESETS.map((p) => (
                    <button key={p.id} aria-pressed={preset === p.id} disabled={useDefault} onClick={() => setR({ ...p.rules })}>
                        {p.label}
                    </button>
                ))}
                <button aria-pressed={preset === 'custom'} disabled>
                    Custom
                </button>
            </div>
            <p className="muted" style={{ fontSize: 13, margin: '0 0 12px' }}>
                {preset === 'custom' ? 'Your own mix of steps.' : PRESETS.find((p) => p.id === preset)?.hint}
                {useDefault ? ' Change the coach default on the Exercises page.' : ''}
            </p>
            <div className="rulegrid">
                {FIELDS.map((f) => (
                    <Field key={f.k} label={`${f.label} (${f.unit})`}>
                        <input
                            className="input"
                            type="number"
                            inputMode="decimal"
                            min={f.min}
                            max={f.max}
                            step={f.step}
                            disabled={useDefault}
                            value={Number.isFinite(shown[f.k]) ? shown[f.k] : ''}
                            onChange={(e) => setR((x) => ({ ...x, [f.k]: e.target.value === '' ? NaN : Number(e.target.value) }))}
                        />
                    </Field>
                ))}
            </div>
            <label className="row" style={{ gap: 8, marginTop: 12, cursor: useDefault ? 'default' : 'pointer' }}>
                <input type="checkbox" disabled={useDefault} checked={shown.holdAllOut} onChange={(e) => setR((x) => ({ ...x, holdAllOut: e.target.checked }))} />
                If a workout was marked All out, repeat it once before going up
            </label>
            <h3 style={{ margin: '16px 0 6px' }}>What this means</h3>
            <ul className="rulepreview">
                {previewRules(shown).map((t) => (
                    <li key={t}>{t}</li>
                ))}
            </ul>
            {!client && own.length > 0 && (
                <p className="muted" style={{ fontSize: 13, margin: '10px 0 0' }}>
                    These clients have their own steps and keep them: {own.map((c) => `${c.name} (${rulesLabel(c.progression)})`).join(', ')}.
                </p>
            )}
            {err && <div style={{ color: 'var(--bad)', marginTop: 12 }}>{err}</div>}
        </Modal>
    );
};
