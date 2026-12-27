import { useMemo, useState, type CSSProperties } from 'react';
import { uid, type Focus, type Template } from '../data';
import { useStore } from '../store';
import { ExerciseMedia, mediaFor } from '../exerciseMedia';
import { Avatar, fmtDate, fmtDay, fmtTime, Icon } from '../ui';
import { useSessionState } from '../persist';
import { MyProgram } from './MyProgram';
import { Arrange } from './Arrange';
import { useClientLayout } from '../clientPages';
import { FOCUSES, TemplateEditor } from './TemplateEditor';

const TONE: Record<Focus, string> = { Strength: '#2F6BFF', Conditioning: '#FF5A1F', 'Cross training': '#9B51E0', Mobility: '#12B76A' };
type Sort = 'updated' | 'name' | 'used' | 'length';
const SORTS: Array<[Sort, string]> = [
    ['updated', 'Recently changed'],
    ['used', 'Most used'],
    ['name', 'Name'],
    ['length', 'Shortest first'],
];

export const Templates = () => {
    const { role } = useStore();
    const layoutP = useClientLayout('program');
    const [editing, setEditing] = useState<Template | null>(null);
    const [creating, setCreating] = useState(false);
    return (
        <>
            {role.kind === 'client' ? (
                <Arrange
                    key={`hybrix-layout-program-${role.clientId}`}
                    storageKey={`hybrix-layout-program-${role.clientId}`}
                    {...layoutP}
                    blocks={[
                        { id: 'next', label: 'This week and up next', node: <MyProgram clientId={role.clientId} block="next" /> },
                        { id: 'exercises', label: 'My exercises', node: <MyProgram clientId={role.clientId} block="exercises" /> },
                        { id: 'workouts', label: 'Workout plans', node: <MyProgram clientId={role.clientId} block="workouts" /> },
                    ]}
                />
            ) : (
                <CoachTemplates onNew={() => setCreating(true)} onEdit={setEditing} />
            )}
            {(creating || editing) && (
                <TemplateEditor
                    initial={editing ?? undefined}
                    onClose={() => {
                        setCreating(false);
                        setEditing(null);
                    }}
                />
            )}
        </>
    );
};

const CoachTemplates = ({ onNew, onEdit }: { onNew: () => void; onEdit: (t: Template) => void }) => {
    const { state, update, notify } = useStore();
    const [q, setQ] = useState('');
    const [focus, setFocus] = useSessionState<Focus | 'All'>('hybrix-tpl-focus', ['All', ...FOCUSES], 'All');
    const [who, setWho] = useSessionState<'all' | 'shared' | 'assigned'>('hybrix-tpl-who', ['all', 'shared', 'assigned'], 'all');
    const [sort, setSort] = useSessionState<Sort>('hybrix-tpl-sort', SORTS.map(([s]) => s), 'updated');
    const [open, setOpen] = useState<Record<string, boolean>>({});
    const now = Date.now();

    const use = useMemo(() => {
        const m = new Map<string, { done: number; next?: string; upcoming: number }>();
        for (const s of state.sessions) {
            if (!s.templateId) continue;
            const u = m.get(s.templateId) ?? { done: 0, upcoming: 0 };
            if (s.status === 'completed') u.done += 1;
            if ((s.status === 'scheduled' || s.status === 'live') && Date.parse(s.start) > now - s.durationMin * 6e4) {
                u.upcoming += 1;
                if (!u.next || s.start < u.next) u.next = s.start;
            }
            m.set(s.templateId, u);
        }
        return m;
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [state.sessions]);

    const all = state.templates;
    const count = (f: Focus | 'All') => all.filter((t) => f === 'All' || t.focus === f).length;
    const term = q.trim().toLowerCase();
    const list = all
        .filter((t) => focus === 'All' || t.focus === focus)
        .filter((t) => who === 'all' || t.visibility === who)
        .filter((t) => !term || `${t.name} ${t.description} ${t.exercises.map((e) => e.name).join(' ')}`.toLowerCase().includes(term))
        .sort((a, b) =>
            sort === 'name'
                ? a.name.localeCompare(b.name)
                : sort === 'used'
                  ? (use.get(b.id)?.done ?? 0) + (use.get(b.id)?.upcoming ?? 0) - ((use.get(a.id)?.done ?? 0) + (use.get(a.id)?.upcoming ?? 0))
                  : sort === 'length'
                    ? a.durationMin - b.durationMin
                    : b.updated.localeCompare(a.updated),
        );
    const shared = all.filter((t) => t.visibility === 'shared').length;
    const booked = [...use.values()].reduce((a, u) => a + u.upcoming, 0);

    const duplicate = (t: Template) => onEdit({ ...t, id: uid('tp'), name: `${t.name} (copy)`, exercises: t.exercises.map((e) => ({ ...e, id: uid('ex') })), updated: new Date().toISOString() });
    const remove = (t: Template) => {
        const prev = state.templates;
        const up = use.get(t.id)?.upcoming ?? 0;
        update((s) => ({ ...s, templates: s.templates.filter((x) => x.id !== t.id) }));
        notify(up ? `"${t.name}" deleted. ${up} booked ${up === 1 ? 'session keeps' : 'sessions keep'} their workout name.` : `"${t.name}" deleted`, () => update((s) => ({ ...s, templates: prev })));
    };
    const share = (t: Template, v: 'shared' | 'assigned') => {
        update((s) => ({ ...s, templates: s.templates.map((x) => (x.id === t.id ? { ...x, visibility: v, updated: new Date().toISOString() } : x)) }));
        notify(v === 'shared' ? `"${t.name}" is now shared with every client` : `"${t.name}" is now only for the clients you pick`);
    };

    return (
        <div className="tpl">
            <style>{tplCss}</style>
            <div className="tplhead">
                <div className="tplstats">
                    <span>
                        <b>{all.length}</b> templates
                    </span>
                    <span>
                        <b>{shared}</b> shared with everyone
                    </span>
                    <span>
                        <b>{all.length - shared}</b> personal
                    </span>
                    <span>
                        <b>{booked}</b> booked sessions use them
                    </span>
                </div>
                <button className="btn primary" onClick={onNew}>
                    <Icon name="plus" size={16} /> New template
                </button>
            </div>

            <div className="tplbar">
                <label className="tplsearch">
                    <Icon name="search" size={15} />
                    <input placeholder="Search templates or exercises" value={q} onChange={(e) => setQ(e.target.value)} />
                    {q && (
                        <button className="linkbtn" onClick={() => setQ('')} aria-label="Clear search">
                            <Icon name="x" size={13} />
                        </button>
                    )}
                </label>
                <select className="input tplsel" value={who} onChange={(e) => setWho(e.target.value as typeof who)} aria-label="Who sees it">
                    <option value="all">Everyone and personal</option>
                    <option value="shared">Shared with everyone</option>
                    <option value="assigned">Personal (picked clients)</option>
                </select>
                <select className="input tplsel" value={sort} onChange={(e) => setSort(e.target.value as Sort)} aria-label="Sort">
                    {SORTS.map(([v, l]) => (
                        <option key={v} value={v}>
                            {l}
                        </option>
                    ))}
                </select>
            </div>
            <div className="tplchips">
                {(['All', ...FOCUSES] as const).map((f) => (
                    <button key={f} className={`chip${focus === f ? ' on' : ''}`} onClick={() => setFocus(f)} style={f !== 'All' ? ({ ['--f' as string]: TONE[f] } as CSSProperties) : undefined}>
                        {f !== 'All' && <i className="tpldot" />}
                        {f} <span className="tplcnt">{count(f)}</span>
                    </button>
                ))}
            </div>

            {!all.length ? (
                <div className="card tplempty">
                    <Icon name="clipboard" size={26} />
                    <div>
                        <b>No workout templates yet</b>
                        <span>Build a workout once (exercises, sets, reps, rest) and reuse it for any session or client.</span>
                    </div>
                    <button className="btn primary" onClick={onNew}>
                        <Icon name="plus" size={15} /> New template
                    </button>
                </div>
            ) : !list.length ? (
                <div className="card tplempty">
                    <Icon name="search" size={22} />
                    <span>No templates match. Try another filter or search.</span>
                </div>
            ) : (
                <div className="tplgrid">
                    {list.map((t) => {
                        const u = use.get(t.id);
                        const sets = t.exercises.reduce((a, e) => a + (e.sets || 0), 0);
                        const people = t.clientIds.map((id) => state.clients.find((c) => c.id === id)).filter(Boolean) as Array<{ id: string; name: string }>;
                        const isOpen = !!open[t.id];
                        return (
                            <article key={t.id} className={`card tplcard${isOpen ? ' open' : ''}`} style={{ ['--f' as string]: TONE[t.focus] ?? 'var(--accent)' } as CSSProperties}>
                                <button className="tplmain" onClick={() => setOpen((x) => ({ ...x, [t.id]: !x[t.id] }))} aria-expanded={isOpen}>
                                    <span className="tplfocus">{t.focus}</span>
                                    <b className="tplname">{t.name}</b>
                                    {t.description && <span className="tpldesc">{t.description}</span>}
                                    <span className="tplmeta">
                                        <i>
                                            <Icon name="clock" size={13} /> {t.durationMin} min
                                        </i>
                                        <i>{t.exercises.length} exercises</i>
                                        <i>{sets} sets</i>
                                    </span>
                                    <span className="tplthumbs">
                                        {t.exercises.slice(0, 5).map((e) => (
                                            <ExerciseMedia key={e.id} file={mediaFor(state.library, e)} name={e.name} size={44} play="never" />
                                        ))}
                                        {t.exercises.length > 5 && <span className="tplmore">+{t.exercises.length - 5}</span>}
                                    </span>
                                </button>

                                {isOpen && (
                                    <ol className="tplex">
                                        {t.exercises.map((e) => (
                                            <li key={e.id}>
                                                <ExerciseMedia file={mediaFor(state.library, e)} name={e.name} size={40} />
                                                <span>
                                                    <b>{e.name}</b>
                                                    <small>
                                                        {e.sets} × {e.reps}
                                                        {e.load ? ` · ${e.load}` : ''}
                                                        {e.rest && e.rest !== '-' ? ` · rest ${e.rest}` : ''}
                                                    </small>
                                                </span>
                                            </li>
                                        ))}
                                        {!t.exercises.length && <li className="muted">No exercises yet. Edit to add some.</li>}
                                    </ol>
                                )}

                                <div className="tplwho">
                                    {t.visibility === 'shared' ? (
                                        <span className="tpltag shared">
                                            <Icon name="users" size={13} /> All clients
                                        </span>
                                    ) : people.length ? (
                                        <span className="tplpeople" title={people.map((p) => p.name).join(', ')}>
                                            {people.slice(0, 4).map((p) => (
                                                <Avatar key={p.id} name={p.name} size={24} />
                                            ))}
                                            <small>{people.length === 1 ? people[0].name.split(' ')[0] : `${people.length} clients`}</small>
                                        </span>
                                    ) : (
                                        <span className="tpltag warn">Personal · no one picked</span>
                                    )}
                                    <span className="tpluse">
                                        {u?.next ? `Next ${fmtDay(u.next)}, ${fmtTime(u.next)}` : u?.done ? `Used ${u.done}×` : 'Not used yet'}
                                        {u?.next && u.done ? ` · used ${u.done}×` : ''}
                                    </span>
                                </div>

                                <div className="tplacts">
                                    <button className="btn sm primary" onClick={() => onEdit(t)}>
                                        <Icon name="edit" size={13} /> Edit
                                    </button>
                                    <button className="btn sm" onClick={() => duplicate(t)} title="Make a copy to change for someone">
                                        <Icon name="copy" size={13} /> Copy
                                    </button>
                                    <button className="btn sm ghost" onClick={() => share(t, t.visibility === 'shared' ? 'assigned' : 'shared')} title={t.visibility === 'shared' ? 'Only for picked clients' : 'Share with every client'}>
                                        <Icon name={t.visibility === 'shared' ? 'lock' : 'users'} size={13} /> {t.visibility === 'shared' ? 'Make personal' : 'Share with all'}
                                    </button>
                                    <span className="tplsp" />
                                    <small className="tplupd">Changed {fmtDate(t.updated)}</small>
                                    <button className="btn sm ghost danger" aria-label={`Delete ${t.name}`} title="Delete" onClick={() => remove(t)}>
                                        <Icon name="trash" size={13} />
                                    </button>
                                </div>
                            </article>
                        );
                    })}
                    <button className="tpladd" onClick={onNew}>
                        <Icon name="plus" size={22} />
                        <b>New template</b>
                        <small>Strength, conditioning, cross training or mobility</small>
                    </button>
                </div>
            )}
        </div>
    );
};

const tplCss = `
.tpl{display:flex;flex-direction:column;gap:12px}
.tplhead{display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap}
.tplstats{display:flex;gap:6px;flex-wrap:wrap}
.tplstats span{font-size:12.5px;padding:5px 10px;border-radius:99px;background:var(--surface);border:1px solid var(--line);color:var(--muted)}
.tplstats b{color:var(--ink);font-weight:800}
.tplbar{display:flex;gap:8px;flex-wrap:wrap}
.tplsearch{flex:1 1 260px;display:flex;align-items:center;gap:8px;height:40px;padding:0 12px;border-radius:12px;border:1px solid var(--line);background:var(--surface);color:var(--muted)}
.tplsearch input{flex:1;border:0;outline:0;background:none;font:inherit;font-size:14px;color:var(--ink);min-width:0}
.tplsel{width:auto;height:40px;flex:0 0 auto;font-size:13.5px}
.tplchips{display:flex;gap:6px;overflow-x:auto;scrollbar-width:none}
.tplchips::-webkit-scrollbar{display:none}
.tplchips .chip{flex:none;display:inline-flex;align-items:center;gap:6px}
.tpldot{width:8px;height:8px;border-radius:50%;background:var(--f)}
.tplcnt{font-size:11px;font-weight:800;opacity:.6}
.tplgrid{display:grid;grid-template-columns:repeat(auto-fill,minmax(320px,1fr));gap:12px;align-items:start}
.tplcard{position:relative;display:flex;flex-direction:column;padding:0!important;border-radius:18px!important;overflow:hidden}
.tplcard:hover{transform:none!important}
.tplcard::before{content:'';position:absolute;left:0;top:0;bottom:0;width:4px;background:var(--f)}
.tplmain{display:flex;flex-direction:column;align-items:flex-start;gap:6px;padding:14px 16px 12px 20px;border:0;background:none;font:inherit;color:inherit;text-align:left;cursor:pointer;width:100%}
.tplfocus{font-size:11px;font-weight:800;letter-spacing:.06em;text-transform:uppercase;padding:3px 8px;border-radius:99px;background:color-mix(in srgb,var(--f) 13%,transparent);color:var(--f)}
.tplname{font-size:17px;font-weight:800;letter-spacing:-.01em;line-height:1.25}
.tpldesc{font-size:13px;color:var(--muted);display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden}
.tplmeta{display:flex;gap:5px;flex-wrap:wrap}
.tplmeta i{font-style:normal;display:inline-flex;align-items:center;gap:4px;font-size:12px;font-weight:700;padding:3px 8px;border-radius:99px;background:var(--line2)}
.tplthumbs{display:flex;gap:6px;align-items:center;margin-top:4px}
.tplthumbs .exmedia{border-radius:10px}
.tplmore{width:44px;height:44px;border-radius:10px;display:grid;place-items:center;background:var(--line2);font-size:12.5px;font-weight:800;color:var(--muted)}
.tplex{list-style:none;margin:0;padding:4px 16px 8px 20px;display:flex;flex-direction:column;gap:4px;counter-reset:tx}
.tplex li{display:flex;align-items:center;gap:10px;padding:6px 8px;border-radius:10px;background:var(--line2)}
.tplex li>span{display:flex;flex-direction:column;min-width:0}
.tplex b{font-size:13.5px}
.tplex small{font-size:12px;color:var(--muted)}
.tplwho{display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap;padding:10px 16px 10px 20px;border-top:1px solid var(--line2)}
.tpltag{display:inline-flex;align-items:center;gap:5px;font-size:12px;font-weight:700;padding:3px 9px;border-radius:99px;background:var(--line2)}
.tpltag.shared{color:var(--good);background:color-mix(in srgb,var(--good) 11%,transparent)}
.tpltag.warn{color:#9A6700;background:color-mix(in srgb,#F59E0B 14%,transparent)}
.tplpeople{display:inline-flex;align-items:center}
.tplpeople .avatar{margin-left:-6px;box-shadow:0 0 0 2px var(--surface)}
.tplpeople .avatar:first-child{margin-left:0}
.tplpeople small{margin-left:8px;font-size:12.5px;font-weight:650}
.tpluse{font-size:12px;color:var(--muted)}
.tplacts{display:flex;align-items:center;gap:6px;flex-wrap:wrap;padding:10px 16px 12px 20px;border-top:1px solid var(--line2);background:color-mix(in srgb,var(--line2) 45%,transparent)}
.tplsp{flex:1}
.tplupd{font-size:11.5px;color:var(--muted)}
.tpladd{display:flex;flex-direction:column;align-items:center;justify-content:center;gap:6px;min-height:220px;border:2px dashed var(--line);border-radius:18px;background:none;color:var(--muted);font:inherit;cursor:pointer;text-align:center;padding:16px}
.tpladd:hover{border-color:var(--accent);color:var(--accent)}
.tplempty{display:flex;align-items:center;gap:14px;flex-wrap:wrap;padding:18px;color:var(--muted)}
.tplempty>div{display:flex;flex-direction:column;gap:2px;flex:1;min-width:220px}
.tplempty b{color:var(--ink)}
@media (max-width:640px){
.tplhead .btn{width:100%;justify-content:center}
.tplsel{flex:1 1 45%}
.tplgrid{grid-template-columns:1fr}
.tplupd{display:none}
.tpladd{min-height:110px}
}
`;
