// One past session in full: when, who, the plan, every set done, timing, bests and notes.
// Navin can make the session report PDF and send it (WhatsApp, email, share or download); clients can download theirs.
import { useState } from 'react';
import { sessionClient, type Session } from '../data';
import { useStore } from '../store';
import { Avatar, fmtDay, fmtTime, Icon, Modal } from '../ui';
import { dur } from '../pdf/util';
import { setText } from '../workouts';
import { sessionDoc, sessionReport, timingDoc } from './docs';
import { SendDocModal, SendPanel } from './SendDoc';
import { statusBadge } from './Sessions';

export const SessionDetail = ({ session: s, onClose }: { session: Session; onClose: () => void }) => {
    const { state, role, colors, openLogger } = useStore();
    const trainer = role.kind === 'trainer';
    const [share, setShare] = useState(false);
    const [timing, setTiming] = useState(false);
    const c = sessionClient(state, s);
    const r = sessionReport(state, s);
    const name = c?.name ?? 'Client';
    const first = name.split(' ')[0];
    const done = s.status === 'completed';
    const tDoc = done ? timingDoc(state, colors, s) : null;
    const notes = [s.notes, r.log?.coachNote].filter(Boolean).join('\n\n');
    const ended = s.endedAt ? fmtTime(s.endedAt) : '';

    if (timing && tDoc) return <SendDocModal doc={tDoc} self={!trainer} onClose={() => setTiming(false)} />;

    return (
        <Modal
            title="Session details"
            onClose={onClose}
            footer={
                <>
                    {trainer && !s.guest && (
                        <button
                            className="btn"
                            style={{ marginRight: 'auto' }}
                            onClick={() => {
                                onClose();
                                openLogger({ clientId: s.clientId, sessionId: s.id });
                            }}
                        >
                            <Icon name="edit" size={14} /> {r.log ? 'Edit sets' : 'Log sets'}
                        </button>
                    )}
                    {tDoc && (
                        <button className="btn" onClick={() => setTiming(true)}>
                            <Icon name="clock" size={14} /> Timing report
                        </button>
                    )}
                    {done && !share && (
                        <button className="btn primary" onClick={() => setShare(true)}>
                            <Icon name={trainer ? 'send' : 'download'} size={14} /> {trainer ? `Create PDF and send to ${first}` : 'Get the PDF'}
                        </button>
                    )}
                    {(!done || share) && (
                        <button className="btn" onClick={onClose}>
                            Close
                        </button>
                    )}
                </>
            }
        >
            <style>{sdCss}</style>
            <div className="sdhead">
                <Avatar name={name} size={44} photo={c?.photo} />
                <div style={{ minWidth: 0, flex: 1 }}>
                    <b>{trainer ? name : r.plan?.name ?? 'Workout'}</b>
                    <small>
                        {trainer ? `${r.plan?.name ?? 'Workout'} · ` : ''}
                        {fmtDay(s.start)}, {fmtTime(s.startedAt ?? s.start)}
                        {ended ? ` – ${ended}` : ''}
                        {s.groupName ? ` · ${s.groupName}` : ''}
                        {s.guest ? ' · Guest' : ''}
                    </small>
                </div>
                {statusBadge(s.status)}
            </div>

            {s.status === 'cancelled' && (s.cancelReason || s.cancelledBy) && (
                <p className="sdnote">
                    Cancelled{s.cancelledBy ? ` by ${s.cancelledBy === 'client' ? first : state.trainer.name.split(' ')[0]}` : ''}
                    {s.cancelReason ? `: ${s.cancelReason}` : ''}
                </p>
            )}
            {s.movedFrom && <p className="sdnote">Moved from {fmtDay(s.movedFrom)}, {fmtTime(s.movedFrom)}{s.moveReason ? ` · ${s.moveReason}` : ''}</p>}

            {done && (
                <div className="sdtiles">
                    <div>
                        <small>Training time</small>
                        <b className="num">{s.minutesAttended ? `${s.minutesAttended} min` : '–'}</b>
                    </div>
                    <div>
                        <small>Calories</small>
                        <b className="num">{s.calories ? s.calories.toLocaleString('en-IN') : '–'}</b>
                    </div>
                    <div>
                        <small>Sets done</small>
                        <b className="num">
                            {r.setsDone}
                            {r.setsPlanned ? <i> / {r.setsPlanned}</i> : null}
                        </b>
                    </div>
                    <div>
                        <small>Weight lifted</small>
                        <b className="num">{r.volume ? `${r.volume.toLocaleString('en-IN')} kg` : '–'}</b>
                    </div>
                </div>
            )}

            {r.prs.length > 0 && (
                <div className="sdpb">
                    <Icon name="award" size={15} /> New personal best{r.prs.length > 1 ? 's' : ''}: {r.prs.join(', ')}
                </div>
            )}

            <h3 className="sdh">{done ? 'What was done' : 'The plan'}</h3>
            {!r.rows.length ? (
                <p className="muted" style={{ fontSize: 13.5 }}>No exercises in this session.</p>
            ) : (
                <ol className="sdlist">
                    {r.rows.map((e, i) => {
                        const n = e.sets.filter((x) => x.done).length;
                        const want = Math.max(e.planned, e.sets.length);
                        const st = !done ? '' : !n ? 'none' : n >= want ? 'done' : 'part';
                        return (
                            <li key={`${e.name}-${i}`} className={st}>
                                <div className="sdrow">
                                    <span className="sdn">{i + 1}</span>
                                    <div style={{ minWidth: 0, flex: 1 }}>
                                        <b>
                                            {e.name}
                                            {e.pr && <span className="sdpbtag">PB</span>}
                                        </b>
                                        <small>
                                            Plan {e.plan}
                                            {e.rest ? ` · rest ${e.rest}` : ''}
                                            {e.timeMs ? ` · took ${dur(e.timeMs)}` : ''}
                                        </small>
                                    </div>
                                    {done && (
                                        <span className={`sdst ${st}`}>
                                            {st === 'done' ? 'Done' : st === 'part' ? `${n} of ${want}` : 'Not done'}
                                        </span>
                                    )}
                                </div>
                                {e.sets.length > 0 && done && (
                                    <div className="sdsets">
                                        {e.sets.map((x, k) => (
                                            <span key={k} className={x.done ? 'on' : ''} title={x.done ? 'Done' : 'Not done'}>
                                                {x.done ? <Icon name="check" size={11} /> : null}
                                                {x.kg || x.value ? setText(x, e.unit as 'reps') : '–'}
                                            </span>
                                        ))}
                                    </div>
                                )}
                            </li>
                        );
                    })}
                </ol>
            )}

            {(r.feeling || r.log?.notes || notes) && (
                <div className="sdnotes">
                    {r.feeling && (
                        <div>
                            <small>How it felt</small>
                            <span>{r.feeling}</span>
                        </div>
                    )}
                    {r.log?.notes && (
                        <div>
                            <small>{trainer ? `${first}'s notes` : 'Your notes'}</small>
                            <span>{r.log.notes}</span>
                        </div>
                    )}
                    {notes && (
                        <div>
                            <small>Notes from {state.trainer.name.split(' ')[0]}</small>
                            <span>{notes}</span>
                        </div>
                    )}
                </div>
            )}
            {done && !r.setsDone && trainer && <p className="sdnote">No sets were logged for this session. Use Log sets to add them before sending the report.</p>}

            {share && (
                <div className="sdshare">
                    <SendPanel doc={sessionDoc(state, colors, s)} self={!trainer} />
                </div>
            )}
        </Modal>
    );
};

const sdCss = `
.sdhead{display:flex;align-items:center;gap:12px;margin-bottom:12px}
.sdhead b{display:block;font-size:16px}
.sdhead small{display:block;font-size:12.5px;color:var(--muted);margin-top:2px}
.sdnote{font-size:13px;color:var(--muted);background:var(--line2);border-radius:10px;padding:8px 12px;margin:0 0 10px}
.sdtiles{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:8px;margin-bottom:10px}
.sdtiles>div{padding:10px 12px;border-radius:12px;background:var(--line2)}
.sdtiles>div:first-child{background:var(--night,#0B1122);color:#fff}
.sdtiles small{display:block;font-size:10.5px;font-weight:800;letter-spacing:.06em;text-transform:uppercase;opacity:.7}
.sdtiles b{display:block;font-size:18px;margin-top:2px}
.sdtiles b i{font-style:normal;font-size:13px;opacity:.6}
.sdpb{display:flex;align-items:center;gap:8px;padding:9px 12px;border-radius:10px;background:var(--good-soft,#E7F4EA);color:var(--good,#1E7B34);font-size:13.5px;font-weight:700;margin-bottom:10px}
.sdh{font-size:13px;font-weight:800;letter-spacing:.06em;text-transform:uppercase;color:var(--muted);margin:14px 0 8px}
.sdlist{list-style:none;margin:0;padding:0;display:flex;flex-direction:column;gap:6px;max-height:min(46vh,460px);overflow-y:auto}
.sdlist li{border:1px solid var(--line2);border-radius:12px;padding:9px 11px}
.sdlist li.none{opacity:.6}
.sdrow{display:flex;align-items:center;gap:10px}
.sdrow b{display:flex;align-items:center;gap:6px;font-size:14px}
.sdrow small{display:block;font-size:12px;color:var(--muted);margin-top:1px}
.sdn{width:22px;height:22px;flex:none;border-radius:50%;display:grid;place-items:center;font-size:11px;font-weight:800;background:var(--line2);color:var(--muted)}
.sdlist li.done .sdn{background:var(--good,#1E7B34);color:#fff}
.sdpbtag{font-size:10px;font-weight:800;padding:1px 6px;border-radius:99px;background:var(--good,#1E7B34);color:#fff}
.sdst{flex:none;font-size:12px;font-weight:800;padding:3px 9px;border-radius:99px;background:var(--line2);color:var(--muted)}
.sdst.done{background:var(--good-soft,#E7F4EA);color:var(--good,#1E7B34)}
.sdst.part{background:var(--warn-soft,#FFF4D6);color:var(--warn,#8A5A00)}
.sdsets{display:flex;flex-wrap:wrap;gap:5px;margin:7px 0 0 32px}
.sdsets span{display:inline-flex;align-items:center;gap:4px;font-size:12px;font-weight:600;padding:3px 8px;border-radius:7px;border:1px dashed var(--line);color:var(--muted)}
.sdsets span.on{border-style:solid;border-color:transparent;background:color-mix(in srgb,var(--good,#1E7B34) 12%,transparent);color:var(--ink)}
.sdnotes{display:flex;flex-direction:column;gap:8px;margin-top:12px}
.sdnotes small{display:block;font-size:11px;font-weight:800;letter-spacing:.05em;text-transform:uppercase;color:var(--muted)}
.sdnotes span{font-size:13.5px;white-space:pre-wrap}
.sdshare{margin-top:14px;padding-top:14px;border-top:1px solid var(--line2)}
@media (max-width:560px){.sdtiles{grid-template-columns:repeat(2,minmax(0,1fr))}.sdlist{max-height:none}}
`;
