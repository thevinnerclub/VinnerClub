// A client's My program: this week at a glance, the workout for the next session, their own exercises
// (with personal bests and what to aim for next time), and every workout plan they can do.
import { sessionPlan } from '../data';
import { useMemo, useState } from 'react';
import type { Exercise, Focus, Template } from '../data';
import { ExerciseMedia, ExerciseViewer, mediaFor, prescriptionText } from '../exerciseMedia';
import { useSessionState } from '../persist';
import { useStore } from '../store';
import { streakFor, weeklyGoal } from '../streak';
import { fmtDay, fmtTime, Icon } from '../ui';
import { exKey, personalBests, suggestNext } from '../workouts';

const FOCUS_TONE: Record<Focus, string> = { Strength: '#2F6BFF', Conditioning: '#FF5A1F', 'Cross training': '#9B51E0', Mobility: '#12B76A' };
const ago = (iso?: string) => {
    if (!iso) return '';
    const d = Math.floor((Date.now() - Date.parse(iso)) / 864e5);
    return d <= 0 ? 'today' : d === 1 ? 'yesterday' : d < 7 ? `${d} days ago` : fmtDay(iso);
};

export const MyProgram = ({ clientId, block }: { clientId: string; block: 'next' | 'exercises' | 'workouts' }) => {
    if (block === 'next') return <ThisWeek clientId={clientId} />;
    if (block === 'exercises') return <ExerciseList clientId={clientId} />;
    return <Workouts clientId={clientId} />;
};

// ---------- This week + up next ----------
const ThisWeek = ({ clientId }: { clientId: string }) => {
    const { state, openLogger, visibleTemplates } = useStore();
    const c = state.clients.find((x) => x.id === clientId);
    const k = streakFor(state, clientId);
    const goal = weeklyGoal(c);
    const now = Date.now();
    const next = state.sessions
        .filter((s) => s.clientId === clientId && (s.status === 'scheduled' || s.status === 'live') && Date.parse(s.start) + s.durationMin * 6e4 > now)
        .sort((a, b) => a.start.localeCompare(b.start))[0];
    const tpl = next?.templateId ? sessionPlan(state, next) : undefined;
    const own = c?.program ?? [];
    const upNext: { title: string; sub: string; list: Exercise[]; templateId?: string } | null = tpl
        ? { title: tpl.name, sub: `${next!.status === 'live' ? 'Live now' : `${fmtDay(next!.start)}, ${fmtTime(next!.start)}`} · ${tpl.durationMin} min · ${tpl.focus}`, list: tpl.exercises, templateId: tpl.id }
        : own.length
          ? { title: 'Your plan', sub: next ? `Next session ${fmtDay(next.start)}, ${fmtTime(next.start)}` : `${own.length} exercises picked for you`, list: own }
          : visibleTemplates[0]
            ? { title: visibleTemplates[0].name, sub: `${visibleTemplates[0].durationMin} min · ${visibleTemplates[0].focus}`, list: visibleTemplates[0].exercises, templateId: visibleTemplates[0].id }
            : null;
    const left = Math.max(0, goal - k.thisWeek);
    const pct = Math.min(100, Math.round((100 * k.thisWeek) / Math.max(1, goal)));
    return (
        <section className="mpg">
            <style>{mpgCss}</style>
            <div className="mpghero">
                <div className="mpgring" style={{ ['--p' as string]: `${pct}%` }}>
                    <span>
                        <b>{k.thisWeek}</b>
                        <small>of {goal}</small>
                    </span>
                </div>
                <div className="mpghtx">
                    <small>This week</small>
                    <b>{left ? `${left} more ${left === 1 ? 'workout' : 'workouts'} to hit your goal` : 'Weekly goal done 🎉'}</b>
                    <div className="mpgdays">
                        {k.week.map((d) => (
                            <span key={d.key} className={`${d.trained ? 'done' : ''}${d.today ? ' today' : ''}${d.planned && !d.trained ? ' plan' : ''}`} title={d.key}>
                                {d.label}
                            </span>
                        ))}
                    </div>
                    <span className="mpgchips">
                        <span>
                            <Icon name="flame" size={13} /> {k.weeks} week streak
                        </span>
                        {c?.plan && <span>{c.plan}</span>}
                    </span>
                </div>
                <button className="btn primary mpglog" onClick={() => openLogger({ clientId, templateId: upNext?.templateId })}>
                    <Icon name="clipboard" size={16} /> Log a workout
                </button>
            </div>
            {upNext && (
                <div className="card mpgnext">
                    <div className="mpgnexth">
                        <span className="mpgtag">Up next</span>
                        <div>
                            <b>{upNext.title}</b>
                            <small>{upNext.sub}</small>
                        </div>
                    </div>
                    <ol className="mpgsteps">
                        {upNext.list.slice(0, 8).map((e) => (
                            <li key={e.id}>
                                <ExerciseMedia file={mediaFor(state.library, e)} name={e.name} size={44} />
                                <span>
                                    <b>{e.name}</b>
                                    <small>{prescriptionText(e)}</small>
                                </span>
                            </li>
                        ))}
                    </ol>
                    {upNext.list.length > 8 && <small className="muted">+{upNext.list.length - 8} more</small>}
                </div>
            )}
        </section>
    );
};

// ---------- My exercises ----------
const ExerciseList = ({ clientId }: { clientId: string }) => {
    const { state } = useStore();
    const [q, setQ] = useState('');
    const [open, setOpen] = useState<Exercise | null>(null);
    const c = state.clients.find((x) => x.id === clientId);
    const list = c?.program ?? [];
    const pbs = useMemo(() => new Map(personalBests(state.logs, clientId).map((p) => [exKey(p.name), p])), [state.logs, clientId]);
    if (!list.length) return null;
    const libOf = (e: Exercise) => state.library.find((l) => l.id === e.libraryId);
    const shown = list.filter((e) => !q.trim() || `${e.name} ${libOf(e)?.muscles ?? ''}`.toLowerCase().includes(q.trim().toLowerCase()));
    return (
        <section className="section mpg">
            <style>{mpgCss}</style>
            <div className="mpgsec">
                <div>
                    <h2>My exercises</h2>
                    <small className="muted">Picked for you by {state.trainer.name.split(' ')[0]}. Tap one to watch how.</small>
                </div>
                {list.length > 5 && (
                    <label className="mpgsearch">
                        <Icon name="search" size={14} />
                        <input placeholder="Find an exercise" value={q} onChange={(e) => setQ(e.target.value)} />
                    </label>
                )}
            </div>
            <div className="mpgex">
                {shown.map((e) => {
                    const pb = pbs.get(exKey(e.name));
                    const sug = suggestNext(state, clientId, e);
                    const lib = libOf(e);
                    return (
                        <button key={e.id} className="card mpgexc" onClick={() => setOpen(e)}>
                            <span className="mpgexm">
                                <ExerciseMedia file={mediaFor(state.library, e)} name={e.name} size={84} play="hover" />
                            </span>
                            <span className="mpgext">
                                <b>{e.name}</b>
                                {lib?.muscles && <small className="mpgmus">{lib.muscles}</small>}
                                <span className="mpgrx">
                                    <i>
                                        {e.sets} × {e.reps}
                                    </i>
                                    {e.load && <i>{e.load}</i>}
                                    {e.rest && e.rest !== '-' && <i>rest {e.rest}</i>}
                                </span>
                                {pb && (
                                    <span className="mpgpb">
                                        <Icon name="award" size={12} /> Best {pb.text}
                                    </span>
                                )}
                                {sug && (
                                    <span className={`mpgsug ${sug.kind}`}>
                                        <Icon name="trendup" size={12} /> Next time {sug.headline}
                                        {sug.delta ? ` (${sug.delta})` : ''}
                                    </span>
                                )}
                            </span>
                        </button>
                    );
                })}
            </div>
            {!shown.length && <p className="muted">Nothing matches “{q}”.</p>}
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

// ---------- Workout plans ----------
const Workouts = ({ clientId }: { clientId: string }) => {
    const { state, openLogger, visibleTemplates } = useStore();
    const focuses = [...new Set(visibleTemplates.map((t) => t.focus))] as Focus[];
    const [focus, setFocus] = useSessionState<string>('vinner-myprog-focus', ['All', ...focuses], 'All');
    const [openId, setOpenId] = useState<string | null>(() => visibleTemplates[0]?.id ?? null);
    const lastDone = (t: Template) =>
        state.logs
            .filter((l) => l.clientId === clientId && (l.title === t.name || (l.sessionId && state.sessions.find((s) => s.id === l.sessionId)?.templateId === t.id)))
            .sort((a, b) => b.date.localeCompare(a.date))[0]?.date;
    const list = visibleTemplates.filter((t) => focus === 'All' || t.focus === focus).sort((a, b) => Number(b.visibility === 'assigned') - Number(a.visibility === 'assigned'));
    return (
        <section className="section mpg">
            <style>{mpgCss}</style>
            <div className="mpgsec">
                <div>
                    <h2>Workout plans</h2>
                    <small className="muted">{visibleTemplates.length ? 'Follow one on your own days, then log it.' : ''}</small>
                </div>
            </div>
            {focuses.length > 1 && (
                <div className="mpgchipsrow">
                    {['All', ...focuses].map((f) => (
                        <button key={f} className={`chip${focus === f ? ' on' : ''}`} onClick={() => setFocus(f)}>
                            {f}
                        </button>
                    ))}
                </div>
            )}
            {!list.length ? (
                <div className="card mpgempty">
                    <Icon name="clipboard" size={22} />
                    <span>Your coach hasn't shared a workout plan with you yet. It shows here as soon as he does.</span>
                </div>
            ) : (
                <div className="mpgplans">
                    {list.map((t) => {
                        const open = openId === t.id;
                        const ld = lastDone(t);
                        return (
                            <div key={t.id} className={`card mpgplan${open ? ' open' : ''}`} style={{ ['--f' as string]: FOCUS_TONE[t.focus] ?? 'var(--accent)' }}>
                                <button className="mpgplanh" onClick={() => setOpenId(open ? null : t.id)} aria-expanded={open}>
                                    <span className="mpgplanbar" aria-hidden />
                                    <span className="mpgplant">
                                        <b>{t.name}</b>
                                        <small>
                                            {t.focus} · {t.durationMin} min · {t.exercises.length} exercises{ld ? ` · last done ${ago(ld)}` : ''}
                                        </small>
                                    </span>
                                    {t.visibility === 'assigned' && <span className="mpgmine">For you</span>}
                                    <Icon name={open ? 'shrink' : 'expand'} size={14} />
                                </button>
                                {open && (
                                    <>
                                        {t.description && <p className="mpgdesc">{t.description}</p>}
                                        <ol className="mpgsteps">
                                            {t.exercises.map((e) => (
                                                <li key={e.id}>
                                                    <ExerciseMedia file={mediaFor(state.library, e)} name={e.name} size={44} />
                                                    <span>
                                                        <b>{e.name}</b>
                                                        <small>{prescriptionText(e)}</small>
                                                    </span>
                                                </li>
                                            ))}
                                        </ol>
                                        <div className="mpgplanf">
                                            <button className="btn primary" onClick={() => openLogger({ clientId, templateId: t.id })}>
                                                <Icon name="play" size={14} /> Do this workout
                                            </button>
                                        </div>
                                    </>
                                )}
                            </div>
                        );
                    })}
                </div>
            )}
        </section>
    );
};

const mpgCss = `
.mpg .mpgsec{display:flex;align-items:flex-end;justify-content:space-between;gap:12px;flex-wrap:wrap;margin-bottom:12px}
.mpg .mpgsec h2{margin:0 0 2px}
.mpghero{display:flex;align-items:center;gap:18px;flex-wrap:wrap;padding:18px;border-radius:22px;color:#fff;background:radial-gradient(120% 120% at 100% 0%,color-mix(in srgb,var(--accent) 45%,transparent) 0%,transparent 55%),var(--night);box-shadow:0 12px 30px rgba(10,14,30,.18);margin-bottom:12px}
.mpgring{--p:0%;width:96px;height:96px;border-radius:50%;flex:none;display:grid;place-items:center;background:conic-gradient(#FFB224 0 var(--p),rgba(255,255,255,.12) var(--p) 100%)}
.mpgring>span{width:76px;height:76px;border-radius:50%;background:var(--night);display:flex;flex-direction:column;align-items:center;justify-content:center;line-height:1}
.mpgring b{font-size:30px;font-weight:850}
.mpgring small{font-size:11.5px;opacity:.7;margin-top:3px}
.mpghtx{display:flex;flex-direction:column;gap:6px;flex:1;min-width:200px}
.mpghtx>small{font-size:12px;opacity:.7;text-transform:uppercase;letter-spacing:.08em;font-weight:700}
.mpghtx>b{font-size:18px;line-height:1.25}
.mpgdays{display:flex;gap:5px}
.mpgdays span{width:28px;height:28px;border-radius:9px;display:grid;place-items:center;font-size:12px;font-weight:800;background:rgba(255,255,255,.08);color:rgba(255,255,255,.6)}
.mpgdays span.plan{box-shadow:inset 0 0 0 1.5px rgba(255,178,36,.6);color:#fff}
.mpgdays span.done{background:linear-gradient(135deg,#FF4A1C,#FFB224);color:#0B1122}
.mpgdays span.today{outline:2px solid #fff;outline-offset:1px}
.mpgchips{display:flex;gap:6px;flex-wrap:wrap}
.mpgchips span{display:inline-flex;align-items:center;gap:4px;font-size:12px;font-weight:700;padding:3px 9px;border-radius:99px;background:rgba(255,255,255,.12)}
.mpglog{flex:none;height:46px;border-radius:13px}
.mpgnext{padding:14px 16px;border-radius:18px!important;margin-bottom:6px}
.mpgnexth{display:flex;align-items:center;gap:12px;margin-bottom:10px}
.mpgnexth>div{display:flex;flex-direction:column;min-width:0}
.mpgnexth b{font-size:16px}
.mpgnexth small{font-size:12.5px;color:var(--muted)}
.mpgtag{flex:none;font-size:11px;font-weight:850;letter-spacing:.06em;text-transform:uppercase;padding:4px 9px;border-radius:99px;background:linear-gradient(90deg,#FF4A1C,#FFB224);color:#0B1122}
.mpgsteps{list-style:none;margin:0;padding:0;display:grid;grid-template-columns:repeat(auto-fill,minmax(240px,1fr));gap:6px;counter-reset:st}
.mpgsteps li{display:flex;align-items:center;gap:10px;padding:6px 8px;border-radius:12px;background:var(--line2);counter-increment:st;position:relative;min-width:0}
.mpgsteps li>span{display:flex;flex-direction:column;min-width:0}
.mpgsteps li b{font-size:13.5px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.mpgsteps li small{font-size:12px;color:var(--muted)}
.mpgsearch{display:flex;align-items:center;gap:6px;padding:0 10px;height:36px;border-radius:10px;border:1px solid var(--line);background:var(--surface);color:var(--muted)}
.mpgsearch input{border:0;outline:0;background:none;font:inherit;font-size:13.5px;width:160px;color:var(--ink)}
.mpgex{display:grid;grid-template-columns:repeat(auto-fill,minmax(300px,1fr));gap:10px}
.mpgexc{display:flex;gap:12px;align-items:flex-start;padding:10px;border-radius:16px!important;text-align:left;font:inherit;color:inherit;cursor:pointer}
.mpgexm{flex:none;border-radius:12px;overflow:hidden}
.mpgext{display:flex;flex-direction:column;gap:4px;min-width:0}
.mpgext b{font-size:15px}
.mpgmus{font-size:12px;color:var(--muted)}
.mpgrx{display:flex;gap:4px;flex-wrap:wrap}
.mpgrx i{font-style:normal;font-size:12px;font-weight:700;padding:2px 8px;border-radius:99px;background:var(--line2)}
.mpgpb{display:inline-flex;align-items:center;gap:4px;font-size:12px;font-weight:700;color:#B45309}
.mpgsug{display:inline-flex;align-items:center;gap:4px;font-size:12px;font-weight:650;color:var(--muted)}
.mpgsug.up,.mpgsug.more{color:var(--good)}
.mpgsug.down{color:var(--warn)}
.mpgchipsrow{display:flex;gap:6px;overflow-x:auto;scrollbar-width:none;margin-bottom:10px}
.mpgchipsrow .chip{flex:none}
.mpgplans{display:flex;flex-direction:column;gap:8px}
.mpgplan{padding:0!important;border-radius:16px!important;overflow:hidden}
.mpgplan:hover{transform:none!important}
.mpgplanh{display:flex;align-items:center;gap:12px;width:100%;padding:12px 14px;border:0;background:none;font:inherit;color:inherit;text-align:left;cursor:pointer}
.mpgplanbar{width:5px;align-self:stretch;border-radius:3px;background:var(--f);flex:none}
.mpgplant{display:flex;flex-direction:column;gap:2px;flex:1;min-width:0}
.mpgplant b{font-size:15px}
.mpgplant small{font-size:12.5px;color:var(--muted)}
.mpgmine{font-size:11px;font-weight:800;padding:3px 8px;border-radius:99px;background:color-mix(in srgb,var(--f) 14%,transparent);color:var(--f);flex:none}
.mpgplan.open .mpgplanh{border-bottom:1px solid var(--line2)}
.mpgdesc{margin:10px 14px 0;font-size:13.5px;color:var(--muted)}
.mpgplan .mpgsteps{padding:10px 14px}
.mpgplanf{display:flex;justify-content:flex-end;padding:0 14px 14px}
.mpgempty{display:flex;align-items:center;gap:12px;padding:16px;color:var(--muted)}
@media (max-width:640px){
.mpghero{padding:16px;gap:14px}
.mpgring{width:80px;height:80px}.mpgring>span{width:62px;height:62px}.mpgring b{font-size:24px}
.mpghtx>b{font-size:16px}
.mpglog{width:100%;justify-content:center}
.mpgex{grid-template-columns:1fr}
.mpgsteps{grid-template-columns:1fr}
.mpgsearch{width:100%}.mpgsearch input{width:100%}
.mpgplanf .btn{width:100%;justify-content:center}
}
`;
