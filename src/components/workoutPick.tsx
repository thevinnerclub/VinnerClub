// Picking workouts for a session or class: the same workout for everyone, or each client their own
// (their personal plan by default). Used when booking and when starting a session now.
import { useMemo, useState } from 'react';
import { LIVE_WORKOUT, type AppState } from '../data';
import { useStore } from '../store';
import { Avatar, Field } from '../ui';

/** Templates a client may get: shared ones and the ones assigned to them. */
export const usableFor = (state: AppState, clientId: string) => state.templates.filter((t) => t.visibility === 'shared' || t.clientIds.includes(clientId));

/** A client's own plan when they have one, else the first shared workout. */
export const defaultFor = (state: AppState, clientId: string) =>
    (state.templates.find((t) => t.visibility !== 'shared' && t.clientIds.includes(clientId)) ?? usableFor(state, clientId)[0])?.id ?? '';

export const useWorkoutChoice = (clientIds: string[], label = 'Workout') => {
    const { state } = useStore();
    const [mode, setMode] = useState<'same' | 'own'>('same');
    const [same, setSame] = useState('');
    const [own, setOwn] = useState<Record<string, string>>({});
    const key = clientIds.join(',');
    const common = useMemo(
        () => state.templates.filter((t) => t.visibility === 'shared' || (clientIds.length > 0 && clientIds.every((id) => t.clientIds.includes(id)))),
        [state.templates, key],
    );
    const multi = clientIds.length > 1;
    const m = multi ? mode : 'same';
    const sameId = same === LIVE_WORKOUT || common.some((t) => t.id === same) ? same : common[0]?.id ?? LIVE_WORKOUT;
    const ownFor = (cid: string) => {
        const v = own[cid];
        return v === LIVE_WORKOUT || usableFor(state, cid).some((t) => t.id === v) ? v : defaultFor(state, cid) || LIVE_WORKOUT;
    };
    const pick = (cid: string) => (m === 'same' ? sameId : ownFor(cid));
    const first = (cid: string) => state.clients.find((c) => c.id === cid)?.name.split(' ')[0] ?? 'Client';
    const missing = clientIds.filter((cid) => !pick(cid));
    const error = !missing.length
        ? ''
        : m === 'same'
          ? 'No workout is shared with all of them. Share one first, or pick "Each their own".'
          : `No workout for ${missing.map(first).join(', ')} yet. Assign or share one first.`;
    const distinct = new Set(clientIds.map(pick)).size;

    const ui = (
        <div className="wpick">
            {multi && (
                <div className="seg" role="group" aria-label="Workouts for this class">
                    <button aria-pressed={m === 'same'} onClick={() => setMode('same')}>
                        Same workout for all
                    </button>
                    <button aria-pressed={m === 'own'} onClick={() => setMode('own')}>
                        Each their own
                    </button>
                </div>
            )}
            {m === 'same' ? (
                <Field label={label}>
                    <select className="input" value={sameId} onChange={(e) => setSame(e.target.value)}>
                        {common.map((t) => (
                            <option key={t.id} value={t.id}>
                                {t.name}
                            </option>
                        ))}
                        <option value={LIVE_WORKOUT}>Build as you go (add exercises live)</option>
                    </select>
                </Field>
            ) : (
                <div className="wpicklist">
                    {clientIds.map((cid) => {
                        const list = usableFor(state, cid);
                        const name = state.clients.find((c) => c.id === cid)?.name ?? 'Client';
                        return (
                            <label key={cid} className="wpickrow">
                                <Avatar name={name} size={26} />
                                <span className="wpickname">{name}</span>
                                <select className="input" value={ownFor(cid)} onChange={(e) => setOwn((o) => ({ ...o, [cid]: e.target.value }))} aria-label={`Workout for ${name}`}>
                                    {list.map((t) => (
                                        <option key={t.id} value={t.id}>
                                            {t.name}
                                            {t.visibility !== 'shared' ? ' (their plan)' : ''}
                                        </option>
                                    ))}
                                    <option value={LIVE_WORKOUT}>Build as you go</option>
                                </select>
                            </label>
                        );
                    })}
                    <p className="muted wpicknote">
                        {distinct > 1
                            ? `${distinct} different workouts. Each client sees only their own, and moves through it at their own pace.`
                            : 'Everyone has the same workout right now. Change any of them above.'}
                    </p>
                </div>
            )}
        </div>
    );
    return { ui, pick, error };
};

export const workoutPickCss = `
.wpick{display:flex;flex-direction:column;gap:10px;margin-top:12px}
.wpick .seg{align-self:flex-start}
.wpicklist{display:flex;flex-direction:column;gap:6px}
.wpickrow{display:grid;grid-template-columns:auto minmax(0,1fr) minmax(0,1.3fr);align-items:center;gap:10px;padding:6px 8px;border:1px solid var(--line2);border-radius:10px;cursor:default}
.wpickname{min-width:0;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;font-weight:600;font-size:14px}
.wpickrow .input{height:36px}
.wpicknote{font-size:12.5px;margin:2px 0 0}
.classmix{flex:1 1 300px;min-width:0;display:flex;flex-direction:column;gap:6px}
.classmix .mixhead{display:flex;align-items:center;justify-content:space-between;gap:8px;font-size:12.5px;color:var(--muted)}
.mixchips{display:flex;gap:6px;overflow-x:auto;scrollbar-width:none;padding-bottom:2px}
.mixchips::-webkit-scrollbar{display:none}
.mixchip{flex:none;display:flex;flex-direction:column;max-width:190px;padding:5px 10px;border-radius:10px;background:var(--line2);font-size:12.5px;line-height:1.3}
.mixchip b{font-size:12.5px}
.mixchip span{white-space:nowrap;overflow:hidden;text-overflow:ellipsis;color:var(--muted)}
.mixchip.done{background:var(--good-soft)}
.wkswap{display:flex;align-items:center;gap:8px;margin-top:8px;font-size:12.5px;color:var(--muted)}
.wkswap .input{flex:1;min-width:0;height:34px;font-size:13.5px}
@media (max-width:560px){.wpickrow{grid-template-columns:auto minmax(0,1fr)}.wpickrow .input{grid-column:1 / -1}}
`;
