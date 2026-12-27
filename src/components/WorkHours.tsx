// Navin's working hours and time off editor (opened from the Calendar).
import { useState } from 'react';
import { uid } from '../data';
import { useStore } from '../store';
import { Icon, Modal } from '../ui';
import { cleanSlots, DAY_NAMES, defaultHours, hoursSummary, PRESETS, toMin, type WorkHours, type WorkSlot } from '../workHours';

const today = () => {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

export const WorkHoursModal = ({ onClose }: { onClose: () => void }) => {
    const { state, update, notify } = useStore();
    const [h, setH] = useState<WorkHours>(() => JSON.parse(JSON.stringify(state.hours ?? defaultHours())));
    const [err, setErr] = useState('');
    const setDay = (i: number, l: WorkSlot[]) => setH((x) => ({ ...x, week: x.week.map((d, j) => (j === i ? l : d)) }));
    const bad = h.week.some((d) => d.some((s) => toMin(s.to) <= toMin(s.from)));
    const save = () => {
        if (bad) return setErr('Each time must end after it starts.');
        if (h.off.some((o) => !o.from || !o.to || o.to < o.from)) return setErr('Each time off needs a first and last day, in order.');
        const next: WorkHours = { ...h, week: h.week.map(cleanSlots), off: h.off.filter((o) => o.to >= today()).sort((a, b) => a.from.localeCompare(b.from)), updatedAt: new Date().toISOString() };
        const before = state.hours;
        update((s) => ({ ...s, hours: next }));
        notify('Working hours saved', () => update((s) => ({ ...s, hours: before })));
        onClose();
    };
    return (
        <Modal
            title="Working hours"
            onClose={onClose}
            footer={
                <>
                    {state.hours && (
                        <button
                            className="btn ghost"
                            style={{ marginRight: 'auto' }}
                            onClick={() => {
                                const before = state.hours;
                                update((s) => ({ ...s, hours: undefined }));
                                notify('Working hours turned off', () => update((s) => ({ ...s, hours: before })));
                                onClose();
                            }}
                        >
                            Turn off
                        </button>
                    )}
                    <button className="btn" onClick={onClose}>
                        Cancel
                    </button>
                    <button className="btn primary" onClick={save}>
                        <Icon name="check" size={15} /> Save
                    </button>
                </>
            }
        >
            <div className="wh">
                <p className="muted" style={{ margin: 0 }}>
                    The calendar greys out the rest of the day, bookings outside these hours get a warning, and clients asking for a session pick times inside them.
                </p>
                <div className="whpresets">
                    <small>Start from</small>
                    {PRESETS.map((p) => (
                        <button key={p.id} className="chip" onClick={() => setH((x) => ({ ...x, week: p.week.map((d) => d.map((s) => ({ ...s }))) }))}>
                            {p.label}
                        </button>
                    ))}
                </div>
                <div className="whweek">
                    {DAY_NAMES.map((n, i) => {
                        const l = h.week[i] ?? [];
                        const on = l.length > 0;
                        return (
                            <div key={n} className={`whday${on ? '' : ' off'}`}>
                                <label className="whname">
                                    <input type="checkbox" checked={on} onChange={(e) => setDay(i, e.target.checked ? [{ from: '06:00', to: '10:00' }] : [])} />
                                    <b>{n}</b>
                                </label>
                                <div className="whslots">
                                    {on ? (
                                        l.map((s, k) => (
                                            <span key={k} className={`whslot${toMin(s.to) <= toMin(s.from) ? ' bad' : ''}`}>
                                                <input className="input" type="time" step={900} value={s.from} onChange={(e) => setDay(i, l.map((x, j) => (j === k ? { ...x, from: e.target.value } : x)))} aria-label={`${n} from`} />
                                                <span>–</span>
                                                <input className="input" type="time" step={900} value={s.to} onChange={(e) => setDay(i, l.map((x, j) => (j === k ? { ...x, to: e.target.value } : x)))} aria-label={`${n} to`} />
                                                <button className="btn sm ghost" aria-label="Remove" onClick={() => setDay(i, l.filter((_, j) => j !== k))}>
                                                    <Icon name="x" size={13} />
                                                </button>
                                            </span>
                                        ))
                                    ) : (
                                        <span className="muted">Day off</span>
                                    )}
                                </div>
                                <span className="whacts">
                                    {on && l.length < 4 && (
                                        <button className="btn sm ghost" title="Add a break: another block of time" onClick={() => setDay(i, [...l, { from: l.length ? l[l.length - 1].to : '17:00', to: '21:00' }])}>
                                            <Icon name="plus" size={13} />
                                        </button>
                                    )}
                                    {i === 0 && on && (
                                        <button className="btn sm ghost" onClick={() => setH((x) => ({ ...x, week: x.week.map((d, j) => (j > 0 && j < 6 ? l.map((s) => ({ ...s })) : d)) }))}>
                                            Copy to Tue–Sat
                                        </button>
                                    )}
                                </span>
                            </div>
                        );
                    })}
                </div>
                <div className="whsum">
                    <Icon name="clock" size={14} /> {hoursSummary(h) || 'No working days'}
                </div>

                <div className="whsec">
                    <div className="row" style={{ justifyContent: 'space-between' }}>
                        <b>Time off</b>
                        <button className="btn sm" onClick={() => setH((x) => ({ ...x, off: [...x.off, { id: uid('off'), from: today(), to: today() }] }))}>
                            <Icon name="plus" size={13} /> Add time off
                        </button>
                    </div>
                    {h.off.length ? (
                        h.off.map((o) => (
                            <div key={o.id} className="whoff">
                                <input className="input" type="date" value={o.from} min={today()} onChange={(e) => setH((x) => ({ ...x, off: x.off.map((y) => (y.id === o.id ? { ...y, from: e.target.value, to: y.to < e.target.value ? e.target.value : y.to } : y)) }))} aria-label="First day off" />
                                <span>to</span>
                                <input className="input" type="date" value={o.to} min={o.from} onChange={(e) => setH((x) => ({ ...x, off: x.off.map((y) => (y.id === o.id ? { ...y, to: e.target.value } : y)) }))} aria-label="Last day off" />
                                <input className="input" maxLength={60} placeholder="Note, only you see it (e.g. Holiday)" value={o.note ?? ''} onChange={(e) => setH((x) => ({ ...x, off: x.off.map((y) => (y.id === o.id ? { ...y, note: e.target.value } : y)) }))} />
                                <button className="btn sm ghost" aria-label="Remove" onClick={() => setH((x) => ({ ...x, off: x.off.filter((y) => y.id !== o.id) }))}>
                                    <Icon name="trash" size={14} />
                                </button>
                            </div>
                        ))
                    ) : (
                        <small className="muted">Holidays and days away. Clients can't ask for sessions on these days.</small>
                    )}
                </div>

                <div className="whsec">
                    <b>When clients ask for a session</b>
                    <label className="whradio">
                        <input type="radio" checked={h.asks === 'inside'} onChange={() => setH((x) => ({ ...x, asks: 'inside' }))} />
                        <span>
                            Only inside my hours <small>They can only pick times that fit, and see free times to choose from.</small>
                        </span>
                    </label>
                    <label className="whradio">
                        <input type="radio" checked={h.asks === 'any'} onChange={() => setH((x) => ({ ...x, asks: 'any' }))} />
                        <span>
                            Any time <small>They see your hours, but can suggest other times too.</small>
                        </span>
                    </label>
                </div>
                {err && <p style={{ color: 'var(--bad)', margin: 0 }}>{err}</p>}
            </div>
        </Modal>
    );
};

export const workHoursCss = `
.wh{display:flex;flex-direction:column;gap:14px}
.whpresets{display:flex;gap:6px;flex-wrap:wrap;align-items:center}
.whpresets small{color:var(--muted);font-size:12.5px;margin-right:2px}
.whweek{display:flex;flex-direction:column;border:1px solid var(--line);border-radius:12px;overflow:hidden}
.whday{display:grid;grid-template-columns:130px minmax(0,1fr) auto;gap:10px;align-items:center;padding:8px 12px;border-bottom:1px solid var(--line2)}
.whday:last-child{border-bottom:0}
.whday.off{background:color-mix(in srgb,var(--line2) 45%,transparent)}
.whname{display:flex;align-items:center;gap:8px;cursor:pointer}
.whname input{width:17px;height:17px;accent-color:var(--accent)}
.whname b{font-size:14px}
.whslots{display:flex;gap:8px;flex-wrap:wrap;align-items:center;font-size:13.5px}
.whslot{display:inline-flex;align-items:center;gap:4px;padding:2px;border-radius:10px}
.whslot.bad{box-shadow:0 0 0 1.5px var(--bad)}
.whslot .input{width:112px;height:34px;padding:0 8px}
.whacts{display:flex;gap:4px;justify-self:end}
@media (max-width:640px){.whday{grid-template-columns:minmax(0,1fr) auto;grid-template-areas:'n a' 's s'}.whname{grid-area:n}.whslots{grid-area:s}.whacts{grid-area:a}}
.whsum{display:flex;align-items:center;gap:6px;font-size:13px;color:var(--muted);padding:0 2px}
.whsec{display:flex;flex-direction:column;gap:8px;padding-top:12px;border-top:1px solid var(--line2)}
.whsec>b,.whsec .row b{font-size:14px}
.whoff{display:flex;gap:6px;align-items:center;flex-wrap:wrap;font-size:13px}
.whoff .input{width:auto;flex:1 1 130px;height:34px}
.whoff .input[maxlength]{flex:2 1 180px}
.whradio{display:flex;gap:10px;align-items:flex-start;cursor:pointer;font-size:14px}
.whradio input{margin-top:3px;accent-color:var(--accent)}
.whradio small{display:block;font-size:12.5px;color:var(--muted)}
`;
