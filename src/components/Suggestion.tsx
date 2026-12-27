// Progression suggestions: a chip for one exercise, and the "next session" list for one client.
import { useState } from 'react';
import type { Exercise } from '../data';
import { ExerciseMedia, mediaFor } from '../exerciseMedia';
import { useStore } from '../store';
import { Badge, Icon } from '../ui';
import { ProgressionSettings } from './ProgressionSettings';
import {
    applyToPlan,
    entrySummary,
    exercisesLogged,
    exKey,
    lastEntry,
    planFromTarget,
    planHas,
    rulesFor,
    rulesLabel,
    suggestNext,
    type Suggestion,
} from '../workouts';

const TITLE: Record<Suggestion['kind'], string> = {
    up: 'Go up',
    more: 'Add more',
    repeat: 'Repeat',
    hold: 'Repeat',
    down: 'Drop back',
};

export const suggestionLabel = (s: Suggestion) => `${TITLE[s.kind]}: ${s.headline}${s.delta ? ` (${s.delta})` : ''}`;

export const SuggestionChip = ({ sug, onUse, onLast }: { sug: Suggestion; onUse?: () => void; onLast?: () => void }) => (
    <div className={`sugchip ${sug.kind}`} role="note">
        <Icon name={sug.kind === 'down' ? 'trenddown' : sug.kind === 'up' || sug.kind === 'more' ? 'trendup' : 'repeat'} size={16} />
        <span className="sugtext">
            <b>{suggestionLabel(sug)}</b>
            <span className="sugwhy">{sug.reason}</span>
        </span>
        {(onUse || onLast) && (
            <span className="row" style={{ gap: 4, flexWrap: 'nowrap' }}>
                {onUse && (
                    <button className="btn sm" onClick={onUse}>
                        Use
                    </button>
                )}
                {onLast && (
                    <button className="btn sm ghost" onClick={onLast}>
                        Last time
                    </button>
                )}
            </span>
        )}
    </div>
);

interface Row {
    key: string;
    name: string;
    libraryId?: string;
    sug: Suggestion;
    plan?: Exercise;
}

const actionable = (s: Suggestion) => s.kind === 'up' || s.kind === 'more' || s.kind === 'down';

/** What to do next time for each exercise, from the client's last logs. Navin can write it into the plan. */
export const NextSuggestions = ({ clientId }: { clientId: string }) => {
    const { state, role, update, notify } = useStore();
    const [rulesOpen, setRulesOpen] = useState(false);
    const client = state.clients.find((c) => c.id === clientId);
    if (!client) return null;
    const rules = rulesFor(state, clientId);
    const isTrainer = role.kind === 'trainer';
    const first = client.name.split(' ')[0];
    const program = client.program ?? [];
    const inProgram = new Set(program.map((e) => exKey(e.name)));

    const rows: Row[] = [];
    for (const e of program) {
        const s = suggestNext(state, clientId, e);
        if (s) rows.push({ key: e.id, name: e.name, libraryId: e.libraryId, sug: s, plan: e });
    }
    for (const x of exercisesLogged(state.logs, clientId)) {
        if (rows.length >= 8) break;
        if (inProgram.has(exKey(x.name))) continue;
        const last = lastEntry(state.logs, clientId, x.name);
        if (!last) continue;
        const s = suggestNext(state, clientId, { name: x.name, ...planFromTarget(last.entry.target) });
        if (s) rows.push({ key: `l-${exKey(x.name)}`, name: x.name, libraryId: last.entry.libraryId, sug: s });
    }
    if (!rows.length) return null;

    const pending = rows.filter((r) => r.plan && actionable(r.sug) && !planHas(r.plan, r.sug));
    const apply = (list: Row[]) => {
        const byId = new Map(list.filter((r) => r.plan).map((r) => [r.plan!.id, r.sug]));
        const before = state.clients;
        update((s) => ({
            ...s,
            clients: s.clients.map((c) =>
                c.id !== clientId ? c : { ...c, program: (c.program ?? []).map((e) => (byId.has(e.id) ? applyToPlan(e, byId.get(e.id)!) : e)) },
            ),
        }));
        notify(
            list.length === 1 ? `${list[0].name} updated in ${first}'s plan` : `${list.length} exercises updated in ${first}'s plan`,
            () => update((s) => ({ ...s, clients: before })),
        );
    };

    return (
        <section className="section">
            <div className="sechead">
                <h2>{isTrainer ? `Next session for ${first}` : 'What to aim for next'}</h2>
                {isTrainer && (
                    <div className="row" style={{ gap: 6 }}>
                        <button className="btn sm" onClick={() => setRulesOpen(true)}>
                            <Icon name="edit" size={14} /> Steps: {client.progression ? rulesLabel(client.progression) : `coach default (${rulesLabel(rules)})`}
                        </button>
                        {pending.length > 1 && (
                            <button className="btn sm primary" onClick={() => apply(pending)}>
                                <Icon name="trendup" size={14} /> Update plan for all {pending.length}
                            </button>
                        )}
                    </div>
                )}
            </div>
            <p className="muted" style={{ fontSize: 13, margin: '0 0 10px' }}>
                From the last time each exercise was logged{isTrainer ? `, using ${client.progression ? `${first}'s own` : 'the coach default'} steps (${rulesLabel(rules)})` : ''}.
                Every set done means go up. Missed reps means repeat.
                {rules.dropPct > 0 ? ` Missed reps two sessions in a row means drop back ${rules.dropPct}%.` : ' Missed sessions never drop the weight.'}
                {isTrainer ? ' Update plan writes the new weight or reps into the exercises you set for this client.' : ''}
            </p>
            <div className="suglist">
                {rows.map((r) => {
                    const last = lastEntry(state.logs, clientId, r.name);
                    const done = r.plan ? planHas(r.plan, r.sug) : false;
                    return (
                        <div key={r.key} className="card sugrow">
                            <ExerciseMedia file={mediaFor(state.library, { name: r.name, libraryId: r.libraryId })} name={r.name} size={48} />
                            <div style={{ minWidth: 0, flex: 1 }}>
                                <div className="row" style={{ justifyContent: 'space-between' }}>
                                    <b>{r.name}</b>
                                    {isTrainer &&
                                        r.plan &&
                                        actionable(r.sug) &&
                                        (done ? (
                                            <Badge tone="good">In plan</Badge>
                                        ) : (
                                            <button className="btn sm" onClick={() => apply([r])}>
                                                Update plan
                                            </button>
                                        ))}
                                </div>
                                <div className="muted" style={{ fontSize: 12.5 }}>
                                    {last ? `Last: ${entrySummary(last.entry)}` : ''}
                                    {r.plan ? ` · plan ${r.plan.sets} x ${r.plan.reps}${r.plan.load ? ` · ${r.plan.load}` : ''}` : ' · not in the exercise list'}
                                </div>
                                <SuggestionChip sug={r.sug} />
                            </div>
                        </div>
                    );
                })}
            </div>
            {rulesOpen && <ProgressionSettings clientId={clientId} onClose={() => setRulesOpen(false)} />}
        </section>
    );
};
