// Navin's Plans page: design the memberships he sells (name, price, billing, what's included, offer,
// ribbon, seats, colour), show or hide them on the About page, and handle the join requests that come in.
import { useSessionState } from '../persist';
import { useEffect, useMemo, useState, type CSSProperties } from 'react';
import {
    BILLING,
    CUSTOM_PLAN_ID,
    customOf,
    DEFAULT_CUSTOM_PLAN,
    defaultEmailPrefs,
    PLAN_COLORS,
    PLAN_KINDS,
    planMonthly,
    planPrice,
    starterPlans,
    uid,
    waHref,
    type Client,
    type CustomPlanSettings,
    type JoinRequest,
    type JoinStatus,
    type MembershipPlan,
    type PlanBilling,
    type PlanKind,
    type PlanSettings,
} from '../data';
import { PlanCard, plansCss } from '../landing/PlansSection';
import { useStore } from '../store';
import { Field, fmtDate, Icon, Modal } from '../ui';
import { ClientLoginModal } from './ClientLogin';

const FEATURE_IDEAS = [
    'Private live video sessions',
    'Live group classes',
    'Plan built around your goal',
    'WhatsApp support',
    'Weekly check-in',
    'Monthly progress review',
    'Diet and habit guidance',
    'Workout log and PRs in the app',
    'Form check on video',
    'Free trial session',
];
const BADGES = ['Most popular', 'Best value', 'New', 'Limited seats', 'Starter'];
const STATUS: Record<JoinStatus, { label: string; tone: string }> = {
    new: { label: 'New', tone: 'warn' },
    contacted: { label: 'Contacted', tone: 'acc' },
    joined: { label: 'Joined', tone: 'good' },
    declined: { label: 'Not now', tone: 'muted' },
};
const LEVEL_OF: Record<string, Client['level']> = { 'New to training': 'Beginner', 'Some experience': 'Intermediate', 'Train regularly': 'Advanced' };
const ago = (iso: string) => {
    const m = Math.round((Date.now() - Date.parse(iso)) / 60000);
    if (m < 60) return `${Math.max(1, m)} min ago`;
    const h = Math.round(m / 60);
    return h < 24 ? `${h} h ago` : fmtDate(iso.slice(0, 10));
};
const last10 = (p: string) => p.replace(/\D/g, '').slice(-10);
const link = () => `${window.location.origin}${import.meta.env.BASE_URL || '/'}#plans`;

const blankPlan = (order: number): MembershipPlan => {
    const at = new Date().toISOString();
    return { id: uid('pl'), name: '', tagline: '', price: 5000, billing: 'month', kind: 'one', perWeek: 3, sessionMin: 60, features: [], visible: true, order, color: PLAN_COLORS[0], createdAt: at, updatedAt: at };
};

export const Plans = () => {
    const { state, update, notify } = useStore();
    const cfg: PlanSettings = state.plans ?? { list: [], joinOn: true };
    const plans = [...cfg.list].sort((a, b) => a.order - b.order);
    const joins = state.joins ?? [];
    const [edit, setEdit] = useState<MembershipPlan | null>(null);
    const [filter, setFilter] = useState<JoinStatus | 'all'>('new');
    const [loginFor, setLoginFor] = useState<string | null>(null);
    const newCount = joins.filter((j) => j.status === 'new').length;
    const [tab, setTab] = useSessionState<'plans' | 'requests' | 'settings'>('vinner-plans-tab', ['plans', 'requests', 'settings'], () => (newCount ? 'requests' : 'plans'));
    const coach = state.trainer.name.split(' ')[0];

    // First visit: three example plans to start from (only once)
    useEffect(() => {
        if (state.plans?.seeded || (state.plans?.list.length ?? 0) > 0) return;
        update((s) => ({ ...s, plans: { joinOn: true, ...(s.plans ?? {}), list: starterPlans(), custom: s.plans?.custom ?? { ...DEFAULT_CUSTOM_PLAN }, seeded: true } }));
        notify('Added 3 example plans. Change them any way you like.');
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);

    const save = (next: PlanSettings, msg?: string, before = state.plans) => {
        update((s) => ({ ...s, plans: { ...next, seeded: true } }));
        if (msg) notify(msg, () => update((s) => ({ ...s, plans: before })));
    };
    const putPlan = (p: MembershipPlan) => {
        const exists = cfg.list.some((x) => x.id === p.id);
        const q = { ...p, updatedAt: new Date().toISOString() };
        save({ ...cfg, list: exists ? cfg.list.map((x) => (x.id === p.id ? q : x)) : [...cfg.list, q] }, exists ? `${p.name} updated` : `${p.name} added`);
    };
    const move = (p: MembershipPlan, d: -1 | 1) => {
        const i = plans.findIndex((x) => x.id === p.id);
        const j = i + d;
        if (j < 0 || j >= plans.length) return;
        const order = plans.map((x) => x.id);
        [order[i], order[j]] = [order[j], order[i]];
        save({ ...cfg, list: cfg.list.map((x) => ({ ...x, order: order.indexOf(x.id) })) });
    };
    const members = (p: MembershipPlan) => state.clients.filter((c) => c.planId === p.id || c.plan === p.name).length;

    const setJoin = (j: JoinRequest, patch: Partial<JoinRequest>, msg?: string) => {
        update((s) => ({ ...s, joins: (s.joins ?? []).map((x) => (x.id === j.id ? { ...x, ...patch, updatedAt: new Date().toISOString() } : x)) }));
        if (msg) notify(msg, () => update((s) => ({ ...s, joins: (s.joins ?? []).map((x) => (x.id === j.id ? j : x)) })));
    };
    const removeJoin = (j: JoinRequest) => {
        update((s) => ({ ...s, joins: (s.joins ?? []).filter((x) => x.id !== j.id) }));
        notify(`Request from ${j.name} removed`, () => update((s) => ({ ...s, joins: [j, ...(s.joins ?? [])] })));
    };
    const addClient = (j: JoinRequest) => {
        const dup = state.clients.find((c) => last10(c.phone) === last10(j.phone));
        if (dup) {
            setJoin(j, { status: 'joined', clientId: dup.id }, `${j.name} is already a client (${dup.name}). Marked as joined.`);
            return;
        }
        const plan = cfg.list.find((p) => p.id === j.planId);
        const isCustom = j.planId === CUSTOM_PLAN_ID;
        const c: Client = {
            id: uid('c'),
            trainerId: state.trainer.id,
            name: j.name,
            email: j.email ?? '',
            phone: j.phone,
            ...(j.whatsapp ? { whatsapp: j.whatsapp } : {}),
            address: '',
            goal: j.goal ?? '',
            level: LEVEL_OF[j.level ?? ''] ?? 'Beginner',
            plan: isCustom ? 'Custom' : (plan?.name ?? j.planName),
            ...(isCustom ? {} : { planId: j.planId }),
            monthlyFee: isCustom ? 0 : planMonthly(plan ?? { price: j.price, billing: j.billing }),
            weightKg: 0,
            joined: new Date().toISOString().slice(0, 10),
            emailPrefs: defaultEmailPrefs(),
            program: [],
        };
        update((s) => ({
            ...s,
            clients: [...s.clients, c],
            joins: (s.joins ?? []).map((x) => (x.id === j.id ? { ...x, status: 'joined' as const, clientId: c.id, updatedAt: new Date().toISOString() } : x)),
            plans: s.plans && plan && typeof plan.spots === 'number' ? { ...s.plans, list: s.plans.list.map((p) => (p.id === plan.id ? { ...p, spots: Math.max(0, (p.spots ?? 0) - 1) } : p)) } : s.plans,
        }));
        notify(isCustom ? `${j.name} added. Set their plan and fee on the Clients page, then send the sign-in.` : `${j.name} added as a client. Now create their sign-in.`);
        setLoginFor(c.id);
    };

    const shown = joins.filter((j) => filter === 'all' || j.status === filter).sort((a, b) => b.at.localeCompare(a.at));
    const counts = useMemo(() => {
        const o: Record<string, number> = { all: joins.length };
        for (const j of joins) o[j.status] = (o[j.status] ?? 0) + 1;
        return o;
    }, [joins]);
    const monthJoined = joins.filter((j) => j.status === 'joined' && (j.updatedAt ?? j.at).slice(0, 7) === new Date().toISOString().slice(0, 7)).length;
    const loginClient = loginFor ? state.clients.find((c) => c.id === loginFor) : undefined;
    const shareText = `Train with ${coach} on Vinner 💪 Pick a plan and join here: ${link()}`;
    const visibleN = plans.filter((p) => p.visible).length;

    return (
        <div className="plpage">
            <style>{plansCss + planPageCss}</style>
            <div className="plintro">
                <p>Memberships people pick on your About page. Every detail is yours to change.</p>
                <button className="btn primary" onClick={() => setEdit(blankPlan(plans.length))}>
                    <Icon name="plus" size={15} /> New plan
                </button>
            </div>

            <div className="plsum">
                <span>
                    <b>{visibleN}</b> of {plans.length} plans shown
                </span>
                <span className={newCount ? 'warn' : ''}>
                    <b>{newCount}</b> new {newCount === 1 ? 'request' : 'requests'}
                </span>
                <span>
                    <b>{monthJoined}</b> joined this month
                </span>
                <span className={cfg.joinOn ? 'good' : 'off'}>{cfg.joinOn ? 'Taking requests' : 'Requests paused'}</span>
            </div>

            <div className="pltabs" role="tablist">
                {(
                    [
                        ['plans', 'Plans', plans.length],
                        ['requests', 'Join requests', newCount],
                        ['settings', 'Page and sharing', 0],
                    ] as const
                ).map(([id, label, n]) => (
                    <button key={id} role="tab" aria-selected={tab === id} className={tab === id ? 'on' : ''} onClick={() => setTab(id)}>
                        {label}
                        {n > 0 && <span className={id === 'requests' ? 'plcnt hot' : 'plcnt'}>{n}</span>}
                    </button>
                ))}
            </div>

            {tab === 'plans' && (
                <>
                    {!plans.length ? (
                        <div className="plstart">
                            <Icon name="award" size={26} />
                            <div>
                                <b>No plans yet</b>
                                <span>Create a plan, or start from three examples and change them.</span>
                            </div>
                            <button className="btn primary" onClick={() => setEdit(blankPlan(0))}>
                                <Icon name="plus" size={14} /> New plan
                            </button>
                            <button className="btn" onClick={() => save({ ...cfg, list: starterPlans() }, 'Added 3 example plans. Edit them to make them yours.')}>
                                Use 3 examples
                            </button>
                        </div>
                    ) : (
                        <div className="plgrid">
                            {plans.map((p, i) => (
                                <div key={p.id} className={`plwrap${p.visible ? '' : ' hidden'}${p.badge ? ' hot' : ''}`} style={{ ['--pl' as string]: p.color || 'var(--accent)' } as CSSProperties}>
                                    {!p.visible && <span className="plhidden"><Icon name="eyeoff" size={12} /> Hidden from the About page</span>}
                                    <PlanCard p={p} compact />
                                    <div className="plfoot">
                                <div className="plmeta">
                                        <span className={`pltag ${p.visible ? 'good' : ''}`}>{p.visible ? 'Shown' : 'Hidden'}</span>
                                        <span>
                                            {members(p)} {members(p) === 1 ? 'member' : 'members'}
                                        </span>
                                    </div>
                                    <div className="pltools">
                                        <button className="btn sm primary" onClick={() => setEdit(p)}>
                                            <Icon name="edit" size={13} /> Edit
                                        </button>
                                        <button className="btn sm" onClick={() => putPlan({ ...p, visible: !p.visible })}>
                                            <Icon name={p.visible ? 'eyeoff' : 'eye'} size={13} /> {p.visible ? 'Hide' : 'Show'}
                                        </button>
                                        <span className="pltoolsr">
                                            <button className="btn sm ghost" disabled={i === 0} onClick={() => move(p, -1)} aria-label="Move earlier" title="Move earlier">
                                                <Icon name="left" size={13} />
                                            </button>
                                            <button className="btn sm ghost" disabled={i === plans.length - 1} onClick={() => move(p, 1)} aria-label="Move later" title="Move later">
                                                <Icon name="right" size={13} />
                                            </button>
                                            <button className="btn sm ghost" title="Duplicate" aria-label="Duplicate" onClick={() => setEdit({ ...p, id: uid('pl'), name: `${p.name} (copy)`, order: plans.length, createdAt: new Date().toISOString() })}>
                                                <Icon name="copy" size={13} />
                                            </button>
                                            <button
                                                className="btn sm ghost danger"
                                                title="Delete"
                                                aria-label="Delete"
                                                onClick={() => save({ ...cfg, list: cfg.list.filter((x) => x.id !== p.id) }, `${p.name} deleted. Clients on it keep their plan.`)}
                                            >
                                                <Icon name="trash" size={13} />
                                            </button>
                                        </span>
                                    </div>
                                </div>
                                </div>
                            ))}
                            <button className="pladd" onClick={() => setEdit(blankPlan(plans.length))}>
                                <Icon name="plus" size={20} />
                                <b>Add a plan</b>
                                <small>Weekly, monthly, 3 or 6 months, yearly or one-time</small>
                            </button>
                        </div>
                    )}
                    <CustomPlanEditor cfg={cfg} onSave={(c) => save({ ...cfg, custom: c }, c.on ? 'Custom plan card saved' : 'Custom plan card hidden')} />
                </>
            )}

            {tab === 'requests' && (
                <section>
                    <div className="plfilters">
                        {(['new', 'contacted', 'joined', 'declined', 'all'] as const).map((k) => (
                            <button key={k} className={`chip${filter === k ? ' on' : ''}`} onClick={() => setFilter(k)}>
                                {k === 'all' ? 'All' : STATUS[k].label} {counts[k] ? <span className="plcnt">{counts[k]}</span> : null}
                            </button>
                        ))}
                    </div>
                    {!shown.length ? (
                        <div className="plempty">
                            <Icon name="users" size={20} />
                            <span>
                                {filter === 'new' ? 'No new requests. Share your plans link so people can join.' : 'Nothing here.'}
                                {filter === 'new' && (
                                    <button className="linkbtn" style={{ marginLeft: 6 }} onClick={() => setTab('settings')}>
                                        Share it
                                    </button>
                                )}
                            </span>
                        </div>
                    ) : (
                        <div className="pljoins">
                            {shown.map((j) => {
                                const wa = j.whatsapp || j.phone;
                                const first = j.name.split(' ')[0];
                                const isCustom = j.planId === CUSTOM_PLAN_ID;
                                const hello = isCustom
                                    ? `Hi ${first}, this is ${coach} from Vinner. Thanks for asking about a custom plan! When can we have a quick chat about your goal and schedule?`
                                    : `Hi ${first}, this is ${coach} from Vinner. Thanks for choosing ${j.planName}! When can we have a quick chat to plan your start?`;
                                return (
                                    <div key={j.id} className={`pljoincard ${j.status}`}>
                                        <div className="pljtop">
                                            <b>{j.name}</b>
                                            <span className={`pltag ${STATUS[j.status].tone}`}>{STATUS[j.status].label}</span>
                                            <small>{ago(j.at)}</small>
                                        </div>
                                        <div className="pljplan">{isCustom ? 'Custom plan · price to agree' : `${j.planName} · ${planPrice({ price: j.price, billing: j.billing })}`}</div>
                                        <div className="pljinfo">
                                            <span>
                                                <Icon name="phone" size={13} /> {j.phone}
                                                {j.whatsapp ? ` · WhatsApp ${j.whatsapp}` : ''}
                                            </span>
                                            {j.email && (
                                                <span>
                                                    <Icon name="mail" size={13} /> {j.email}
                                                </span>
                                            )}
                                            {j.goal && <span>🎯 {j.goal}</span>}
                                            {j.level && <span>💪 {j.level}</span>}
                                            {j.times?.length ? <span>🕒 {j.times.join(', ')}</span> : null}
                                        </div>
                                        {j.note && <p className="pljnote">“{j.note}”</p>}
                                        <div className="pljacts">
                                            <a className="btn sm primary" href={waHref(wa, hello)} target="_blank" rel="noopener noreferrer" onClick={() => j.status === 'new' && setJoin(j, { status: 'contacted' })}>
                                                <Icon name="chat" size={13} /> WhatsApp
                                            </a>
                                            <a className="btn sm" href={`tel:${j.phone.replace(/[^\d+]/g, '')}`} onClick={() => j.status === 'new' && setJoin(j, { status: 'contacted' })}>
                                                <Icon name="phone" size={13} /> Call
                                            </a>
                                            {j.status !== 'joined' ? (
                                                <button className="btn sm" onClick={() => addClient(j)}>
                                                    <Icon name="plus" size={13} /> Add as client
                                                </button>
                                            ) : (
                                                j.clientId && (
                                                    <span className="pljdone">
                                                        <Icon name="check" size={13} /> Client added
                                                    </span>
                                                )
                                            )}
                                            <span style={{ flex: 1 }} />
                                            {j.status !== 'declined' && j.status !== 'joined' && (
                                                <button className="btn sm ghost" onClick={() => setJoin(j, { status: 'declined' }, `${j.name} marked "not now"`)}>
                                                    Not now
                                                </button>
                                            )}
                                            <button className="btn sm ghost danger" aria-label="Remove request" onClick={() => removeJoin(j)}>
                                                <Icon name="trash" size={13} />
                                            </button>
                                        </div>
                                    </div>
                                );
                            })}
                        </div>
                    )}
                </section>
            )}

            {tab === 'settings' && (
                <div className="plset">
                    <div className="card plsetcard">
                        <div className="plseth">
                            <span className="plsetic">
                                <Icon name="share" size={16} />
                            </span>
                            <div>
                                <b>Share your plans</b>
                                <small className="pllink">{link()}</small>
                            </div>
                        </div>
                        <div className="plsharebtns">
                            <button className="btn" onClick={() => void navigator.clipboard?.writeText(link()).then(() => notify('Plans link copied'))}>
                                <Icon name="copy" size={14} /> Copy link
                            </button>
                            <a className="btn plwa" href={`https://wa.me/?text=${encodeURIComponent(shareText)}`} target="_blank" rel="noopener noreferrer">
                                <Icon name="chat" size={14} /> WhatsApp
                            </a>
                            <a className="btn ghost" href={link()} target="_blank" rel="noopener noreferrer">
                                <Icon name="eye" size={14} /> Preview
                            </a>
                        </div>
                    </div>
                    <div className="card plsetcard">
                        <label className="plswitch">
                            <span>
                                <b>Take join requests</b>
                                <small>{cfg.joinOn ? 'People can pick a plan and ask to join from the About page.' : 'Plans still show, with a WhatsApp button instead of Join.'}</small>
                            </span>
                            <input type="checkbox" checked={cfg.joinOn} onChange={(e) => save({ ...cfg, joinOn: e.target.checked }, e.target.checked ? 'Taking join requests' : 'Join requests paused')} />
                        </label>
                    </div>
                    <PlanTexts cfg={cfg} onSave={(c) => save(c, 'Plan page text saved')} />
                </div>
            )}

            {edit && (
                <PlanEditor
                    plan={edit}
                    isNew={!cfg.list.some((x) => x.id === edit.id)}
                    onClose={() => setEdit(null)}
                    onSave={(p) => {
                        putPlan(p);
                        setEdit(null);
                    }}
                />
            )}
            {loginClient && <ClientLoginModal client={loginClient} onClose={() => setLoginFor(null)} />}
        </div>
    );
};

/** The "Need a custom plan?" card: on or off, and its words. */
const CustomPlanEditor = ({ cfg, onSave }: { cfg: PlanSettings; onSave: (c: CustomPlanSettings) => void }) => {
    const cur = customOf(cfg);
    const [open, setOpen] = useState(false);
    const [c, setC] = useState<CustomPlanSettings>(cur);
    const [pt, setPt] = useState('');
    return (
        <section className="plcustom">
            <div className="plcustomh">
                <span className="plsetic">
                    <Icon name="edit" size={16} />
                </span>
                <div>
                    <b>Custom plan card</b>
                    <small>{cur.on ? `Shown under your plans: “${cur.title}”` : 'Hidden'}</small>
                </div>
                <label className="plmini">
                    <input type="checkbox" checked={cur.on} onChange={(e) => onSave({ ...cur, on: e.target.checked })} /> Show
                </label>
                <button className="btn sm" onClick={() => (setC(cur), setOpen((x) => !x))}>
                    {open ? 'Close' : 'Edit'}
                </button>
            </div>
            {open && (
                <div className="plcustomform">
                    <Field label="Title">
                        <input className="input" maxLength={60} value={c.title} onChange={(e) => setC({ ...c, title: e.target.value })} />
                    </Field>
                    <Field label="Text">
                        <textarea className="input" rows={3} maxLength={300} value={c.text} onChange={(e) => setC({ ...c, text: e.target.value })} />
                    </Field>
                    <Field label="Starting price (₹ a month, optional)">
                        <input className="input" type="number" min={0} inputMode="numeric" value={c.fromPrice ?? ''} placeholder="Price after a chat" onChange={(e) => setC({ ...c, fromPrice: e.target.value === '' ? undefined : Math.max(0, Number(e.target.value) || 0) })} />
                    </Field>
                    <Field label="Points">
                        <div className="pledfeats">
                            {c.points.map((x) => (
                                <div key={x} className="pledfeat">
                                    <Icon name="check" size={13} />
                                    <span>{x}</span>
                                    <button className="linkbtn" onClick={() => setC({ ...c, points: c.points.filter((y) => y !== x) })} aria-label="Remove">
                                        <Icon name="x" size={12} />
                                    </button>
                                </div>
                            ))}
                            {c.points.length < 6 && (
                                <div className="row" style={{ gap: 6, flexWrap: 'nowrap' }}>
                                    <input className="input" maxLength={80} value={pt} onChange={(e) => setPt(e.target.value)} placeholder="Add a point" onKeyDown={(e) => e.key === 'Enter' && pt.trim() && (setC({ ...c, points: [...c.points, pt.trim()] }), setPt(''))} />
                                    <button className="btn sm" disabled={!pt.trim()} onClick={() => (setC({ ...c, points: [...c.points, pt.trim()] }), setPt(''))}>
                                        Add
                                    </button>
                                </div>
                            )}
                        </div>
                    </Field>
                    <div className="row" style={{ gap: 8 }}>
                        <button className="btn sm primary" onClick={() => (onSave({ ...c, title: c.title.trim() || DEFAULT_CUSTOM_PLAN.title, text: c.text.trim() }), setOpen(false))}>
                            Save
                        </button>
                        <button className="btn sm ghost" onClick={() => setC({ ...DEFAULT_CUSTOM_PLAN, on: c.on })}>
                            Reset text
                        </button>
                    </div>
                </div>
            )}
        </section>
    );
};

const PlanTexts = ({ cfg, onSave }: { cfg: PlanSettings; onSave: (c: PlanSettings) => void }) => {
    const [intro, setIntro] = useState(cfg.intro ?? '');
    const [pay, setPay] = useState(cfg.payNote ?? '');
    return (
        <div className="card pltexts">
            <Field label="Line above the plans">
                <input className="input" maxLength={400} value={intro} onChange={(e) => setIntro(e.target.value)} placeholder="e.g. Choose how you want to train. You can change plans later." />
            </Field>
            <Field label="How paying works">
                <input className="input" maxLength={400} value={pay} onChange={(e) => setPay(e.target.value)} placeholder="e.g. Pay by UPI or bank transfer after your first session. No joining fee." />
            </Field>
            <div className="row" style={{ gap: 8 }}>
                <button className="btn sm primary" onClick={() => onSave({ ...cfg, intro: intro.trim(), payNote: pay.trim() })}>
                    Save
                </button>
            </div>
        </div>
    );
};

const PlanEditor = ({ plan, isNew, onClose, onSave }: { plan: MembershipPlan; isNew: boolean; onClose: () => void; onSave: (p: MembershipPlan) => void }) => {
    const [p, setP] = useState<MembershipPlan>(plan);
    const [feat, setFeat] = useState('');
    const [err, setErr] = useState('');
    const set = <K extends keyof MembershipPlan>(k: K, v: MembershipPlan[K]) => setP((x) => ({ ...x, [k]: v }));
    const addFeat = (f: string) => {
        const t = f.trim().slice(0, 90);
        if (!t || p.features.includes(t) || p.features.length >= 12) return;
        set('features', [...p.features, t]);
        setFeat('');
    };
    const moveFeat = (i: number, d: -1 | 1) => {
        const l = [...p.features];
        const j = i + d;
        if (j < 0 || j >= l.length) return;
        [l[i], l[j]] = [l[j], l[i]];
        set('features', l);
    };
    const save = () => {
        if (!p.name.trim()) return setErr('Give the plan a name.');
        if (!(p.price >= 0)) return setErr('Set a price.');
        if (p.mrp && p.mrp <= p.price) return setErr('The "was" price should be more than the price, or leave it empty.');
        onSave({ ...p, name: p.name.trim().slice(0, 60), tagline: p.tagline?.trim().slice(0, 100), offer: p.offer?.trim().slice(0, 60) || undefined, badge: p.badge?.trim().slice(0, 24) || undefined });
    };
    const num = (v: string) => (v === '' ? undefined : Math.max(0, Number(v) || 0));
    return (
        <Modal
            title={isNew ? 'New plan' : `Edit ${plan.name}`}
            onClose={onClose}
            footer={
                <>
                    <button className="btn ghost" onClick={onClose}>
                        Cancel
                    </button>
                    <button className="btn primary" onClick={save}>
                        <Icon name="check" size={15} /> {isNew ? 'Add plan' : 'Save plan'}
                    </button>
                </>
            }
        >
            <style>{plansCss + planPageCss}</style>
            <div className="pled">
                <div className="pledform">
                    <Field label="Plan name *">
                        <input className="input" maxLength={60} value={p.name} onChange={(e) => set('name', e.target.value)} placeholder="e.g. Core 1-on-1" autoFocus />
                    </Field>
                    <Field label="Short line">
                        <input className="input" maxLength={100} value={p.tagline ?? ''} onChange={(e) => set('tagline', e.target.value)} placeholder="e.g. Your coach, just for you" />
                    </Field>
                    <div className="pledrow">
                        <Field label="Price (₹) *">
                            <input className="input" type="number" min={0} inputMode="numeric" value={p.price} onChange={(e) => set('price', Number(e.target.value) || 0)} />
                        </Field>
                        <Field label="Billed">
                            <select className="input" value={p.billing} onChange={(e) => set('billing', e.target.value as PlanBilling)}>
                                {(Object.keys(BILLING) as PlanBilling[]).map((b) => (
                                    <option key={b} value={b}>
                                        {BILLING[b].label}
                                    </option>
                                ))}
                            </select>
                        </Field>
                        <Field label="Was (₹, optional)">
                            <input className="input" type="number" min={0} inputMode="numeric" value={p.mrp ?? ''} onChange={(e) => set('mrp', num(e.target.value))} placeholder="Struck out" />
                        </Field>
                    </div>
                    <div className="pledrow">
                        <Field label="Type">
                            <select className="input" value={p.kind} onChange={(e) => set('kind', e.target.value as PlanKind)}>
                                {PLAN_KINDS.map(([k, l]) => (
                                    <option key={k} value={k}>
                                        {l}
                                    </option>
                                ))}
                            </select>
                        </Field>
                        <Field label="Sessions a week">
                            <select className="input" value={p.perWeek ?? 0} onChange={(e) => set('perWeek', Number(e.target.value) || undefined)}>
                                <option value={0}>Flexible</option>
                                {[1, 2, 3, 4, 5, 6, 7].map((n) => (
                                    <option key={n} value={n}>
                                        {n}
                                    </option>
                                ))}
                            </select>
                        </Field>
                        <Field label="Session length">
                            <select className="input" value={p.sessionMin ?? 0} onChange={(e) => set('sessionMin', Number(e.target.value) || undefined)}>
                                <option value={0}>Not set</option>
                                {[30, 45, 60, 75, 90].map((n) => (
                                    <option key={n} value={n}>
                                        {n} min
                                    </option>
                                ))}
                            </select>
                        </Field>
                    </div>
                    <Field label={`What's included (${p.features.length}/12)`}>
                        <div className="pledfeats">
                            {p.features.map((f, i) => (
                                <div key={f} className="pledfeat">
                                    <Icon name="check" size={13} />
                                    <span>{f}</span>
                                    <button className="linkbtn" onClick={() => moveFeat(i, -1)} disabled={i === 0} aria-label="Up">
                                        ↑
                                    </button>
                                    <button className="linkbtn" onClick={() => moveFeat(i, 1)} disabled={i === p.features.length - 1} aria-label="Down">
                                        ↓
                                    </button>
                                    <button className="linkbtn" onClick={() => set('features', p.features.filter((x) => x !== f))} aria-label="Remove">
                                        <Icon name="x" size={12} />
                                    </button>
                                </div>
                            ))}
                            <div className="row" style={{ gap: 6, flexWrap: 'nowrap' }}>
                                <input className="input" maxLength={90} value={feat} onChange={(e) => setFeat(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && (e.preventDefault(), addFeat(feat))} placeholder="Type a line and press Enter" />
                                <button className="btn sm" onClick={() => addFeat(feat)} disabled={!feat.trim()}>
                                    Add
                                </button>
                            </div>
                            <div className="plchips">
                                {FEATURE_IDEAS.filter((f) => !p.features.includes(f)).map((f) => (
                                    <button key={f} type="button" className="chip" onClick={() => addFeat(f)}>
                                        + {f}
                                    </button>
                                ))}
                            </div>
                        </div>
                    </Field>
                    <div className="pledrow">
                        <Field label="Offer line">
                            <input className="input" maxLength={60} value={p.offer ?? ''} onChange={(e) => set('offer', e.target.value)} placeholder="e.g. First session free" />
                        </Field>
                        <Field label="Seats left (optional)">
                            <input className="input" type="number" min={0} inputMode="numeric" value={p.spots ?? ''} onChange={(e) => set('spots', num(e.target.value))} placeholder="No limit" />
                        </Field>
                    </div>
                    <Field label="Ribbon">
                        <div className="plchips">
                            <button type="button" className={`chip${!p.badge ? ' on' : ''}`} onClick={() => set('badge', undefined)}>
                                None
                            </button>
                            {BADGES.map((b) => (
                                <button key={b} type="button" className={`chip${p.badge === b ? ' on' : ''}`} onClick={() => set('badge', b)}>
                                    {b}
                                </button>
                            ))}
                            <input className="input plbadgein" maxLength={24} value={p.badge && !BADGES.includes(p.badge) ? p.badge : ''} onChange={(e) => set('badge', e.target.value || undefined)} placeholder="Your own" />
                        </div>
                    </Field>
                    <Field label="Colour">
                        <div className="plcolors">
                            {PLAN_COLORS.map((c) => (
                                <button key={c} type="button" className={`plcolor${p.color === c ? ' on' : ''}`} style={{ background: c }} onClick={() => set('color', c)} aria-label={`Colour ${c}`} />
                            ))}
                        </div>
                    </Field>
                    <label className="cnsame">
                        <input type="checkbox" checked={p.visible} onChange={(e) => set('visible', e.target.checked)} /> Show on the About page
                    </label>
                    {err && <p style={{ color: 'var(--bad)', margin: 0 }}>{err}</p>}
                </div>
                <div className="pledprev">
                    <small>Preview</small>
                    <PlanCard
                        p={p}
                        action={
                            <span className="btn primary" aria-hidden>
                                Join this plan <Icon name="right" size={15} />
                            </span>
                        }
                    />
                    {p.billing !== 'once' && p.billing !== 'month' && <small className="muted">Counts as ₹{planMonthly(p).toLocaleString('en-IN')} a month on a client's profile.</small>}
                </div>
            </div>
        </Modal>
    );
};

const planPageCss = `
.plpage .plgrid{align-items:stretch}
.plwrap{position:relative;display:flex;flex-direction:column;gap:0!important;border:1px solid var(--line);border-radius:20px;background:var(--surface);overflow:hidden;box-shadow:0 8px 26px rgba(10,14,30,.06)}
.plwrap.hot{border-color:color-mix(in srgb,var(--pl) 55%,var(--line));box-shadow:0 14px 34px color-mix(in srgb,var(--pl) 18%,transparent)}
.plwrap>.plcard{flex:1;border:0!important;border-radius:0!important;box-shadow:none!important;background:none}
.plwrap.hidden>.plcard{opacity:.5}
.plhidden{position:absolute;z-index:2;left:50%;top:14px;transform:translateX(-50%);display:inline-flex;align-items:center;gap:5px;font-size:11.5px;font-weight:800;padding:4px 10px;border-radius:99px;background:var(--ink);color:#fff;white-space:nowrap}
.plfoot{display:flex;align-items:center;gap:8px;flex-wrap:wrap;padding:10px 12px;border-top:1px solid var(--line2);background:color-mix(in srgb,var(--line2) 50%,transparent)}
.plfoot .plmeta{display:flex;align-items:center;gap:6px;font-size:12px;color:var(--muted)}
.plfoot .pltools{flex:1;justify-content:flex-end}
.pladd{min-height:auto!important}

.plintro{display:flex;align-items:center;justify-content:space-between;gap:12px;margin:-4px 0 12px}
.plintro p{margin:0;color:var(--muted);font-size:14px;max-width:520px}
.plintro .btn{flex:none}
.plsum{display:flex;gap:6px;flex-wrap:wrap;margin-bottom:12px}
.plsum span{font-size:12.5px;padding:5px 10px;border-radius:99px;background:var(--surface);border:1px solid var(--line);color:var(--muted)}
.plsum b{color:var(--ink);font-weight:800}
.plsum .warn{border-color:color-mix(in srgb,#F59E0B 55%,var(--line));background:color-mix(in srgb,#F59E0B 10%,var(--surface))}
.plsum .good{color:var(--good);border-color:color-mix(in srgb,var(--good) 40%,var(--line))}
.plsum .off{color:var(--bad)}
.pltabs{display:flex;gap:4px;padding:4px;border-radius:14px;background:var(--line2);margin-bottom:14px;overflow-x:auto;scrollbar-width:none}
.pltabs::-webkit-scrollbar{display:none}
.pltabs button{flex:1;display:inline-flex;align-items:center;justify-content:center;gap:6px;white-space:nowrap;padding:9px 12px;border:0;border-radius:11px;background:none;font:inherit;font-weight:700;font-size:13.5px;color:var(--muted);cursor:pointer}
.pltabs button.on{background:var(--surface);color:var(--ink);box-shadow:0 1px 4px rgba(0,0,0,.08)}
.plcnt.hot{background:#F59E0B;color:#fff}
.pladd{display:flex;flex-direction:column;align-items:center;justify-content:center;gap:6px;min-height:200px;border:2px dashed var(--line);border-radius:20px;background:none;color:var(--muted);font:inherit;cursor:pointer;padding:20px;text-align:center}
.pladd:hover{border-color:var(--accent);color:var(--accent)}
.pladd b{color:inherit;font-size:15px}
.pladd small{font-size:12.5px}
.pltools{align-items:center}
.pltoolsr{display:flex;gap:2px;margin-left:auto}
.plmeta{display:flex;align-items:center;gap:8px}
.plcustom{margin-top:16px;padding:14px 16px;border-radius:18px;border:1px solid var(--line);background:linear-gradient(135deg,color-mix(in srgb,var(--accent) 7%,var(--surface)),var(--surface))}
.plcustomh{display:flex;align-items:center;gap:10px;flex-wrap:wrap}
.plcustomh>div{display:flex;flex-direction:column;flex:1;min-width:160px}
.plcustomh small{font-size:12.5px;color:var(--muted)}
.plmini{display:inline-flex;align-items:center;gap:6px;font-size:13px;font-weight:600;cursor:pointer}
.plmini input{width:16px;height:16px;accent-color:var(--accent)}
.plcustomform{display:flex;flex-direction:column;gap:10px;margin-top:12px}
.plset{display:flex;flex-direction:column;gap:12px;max-width:720px}
.plsetcard{padding:14px 16px;display:flex;flex-direction:column;gap:12px;border-radius:18px}
.plseth{display:flex;align-items:center;gap:10px;min-width:0}
.plseth>div{display:flex;flex-direction:column;min-width:0}
.plsetic{width:34px;height:34px;border-radius:10px;display:grid;place-items:center;flex:none;background:color-mix(in srgb,var(--accent) 12%,transparent);color:var(--accent)}
.pllink{font-size:12.5px;color:var(--muted);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.plsharebtns{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:8px}
.plsharebtns .btn{justify-content:center}
.plwa{background:#25D366!important;border-color:#25D366!important;color:#06311A!important}
.plswitch{display:flex;align-items:center;justify-content:space-between;gap:12px;cursor:pointer}
.plswitch>span{display:flex;flex-direction:column;gap:2px}
.plswitch small{font-size:12.5px;color:var(--muted)}
.plswitch input{appearance:none;-webkit-appearance:none;width:46px;height:28px;border-radius:99px;background:var(--line);position:relative;flex:none;cursor:pointer;transition:background .2s}
.plswitch input::after{content:'';position:absolute;top:3px;left:3px;width:22px;height:22px;border-radius:50%;background:#fff;box-shadow:0 1px 3px rgba(0,0,0,.25);transition:transform .2s}
.plswitch input:checked{background:var(--good)}
.plswitch input:checked::after{transform:translateX(18px)}
.pltexts{border-radius:18px}
@media (max-width:640px){
.plintro{flex-direction:column;align-items:stretch}
.plintro .btn{justify-content:center;height:44px}
.plsharebtns{grid-template-columns:1fr 1fr}
.plsharebtns .btn.ghost{grid-column:1/-1}
.pladd{min-height:120px}
}
.plpage .pagehead{display:flex;justify-content:space-between;align-items:flex-end;gap:12px;flex-wrap:wrap;margin-bottom:16px}
.plkpis{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:10px;margin-bottom:12px}
.plkpis>div{display:flex;flex-direction:column;gap:4px;padding:12px 14px;border-radius:14px;border:1px solid var(--line);background:var(--surface)}
.plkpis small{font-size:12.5px;color:var(--muted)}
.plkpis b{font-size:24px;font-weight:800}
.plkpis b span{font-size:14px;color:var(--muted);font-weight:600}
.plkpis .warn{border-color:color-mix(in srgb,#F59E0B 55%,var(--line));background:color-mix(in srgb,#F59E0B 8%,var(--surface))}
.plshare .btn{height:30px}
.pljoinbar{display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap;padding:10px 14px;border-radius:14px;border:1px dashed var(--line);margin-bottom:12px}
.pljoinbar.on{border-style:solid;border-color:color-mix(in srgb,var(--good) 45%,var(--line));background:color-mix(in srgb,var(--good) 6%,transparent)}
.pltexts{display:flex;flex-direction:column;gap:10px;padding:14px;margin-bottom:12px}
.plsechead{display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap;margin-bottom:10px}
.plsechead h2{margin:0}
.plfilters{display:flex;gap:6px;flex-wrap:wrap}
.plcnt{display:inline-grid;place-items:center;min-width:18px;height:18px;padding:0 5px;border-radius:9px;background:var(--line2);font-size:11px;font-weight:800;margin-left:4px}
.plempty,.plstart{display:flex;align-items:center;gap:12px;flex-wrap:wrap;padding:16px;border:1px dashed var(--line);border-radius:14px;color:var(--muted)}
.plstart>div{display:flex;flex-direction:column;gap:2px;flex:1;min-width:200px}
.plstart b{color:var(--ink)}
.pljoins{display:grid;grid-template-columns:repeat(auto-fill,minmax(320px,1fr));gap:10px}
.pljoincard{display:flex;flex-direction:column;gap:8px;padding:14px;border-radius:14px;border:1px solid var(--line);border-left:4px solid #F59E0B;background:var(--surface)}
.pljoincard.contacted{border-left-color:var(--accent)}.pljoincard.joined{border-left-color:var(--good)}.pljoincard.declined{border-left-color:var(--line);opacity:.75}
.pljtop{display:flex;align-items:center;gap:8px}
.pljtop b{font-size:16px}
.pljtop small{margin-left:auto;color:var(--muted);font-size:12px}
.pltag{font-size:11px;font-weight:800;padding:2px 8px;border-radius:99px;background:var(--line2)}
.pltag.warn{background:color-mix(in srgb,#F59E0B 18%,transparent);color:#9A6700}
.pltag.acc{background:color-mix(in srgb,var(--accent) 14%,transparent);color:var(--accent)}
.pltag.good{background:color-mix(in srgb,var(--good) 16%,transparent);color:var(--good)}
.pljplan{font-weight:700;font-size:13.5px}
.pljinfo{display:flex;flex-direction:column;gap:3px;font-size:13px;color:var(--muted)}
.pljinfo span{display:flex;align-items:center;gap:5px;overflow-wrap:anywhere}
.pljnote{margin:0;font-size:13px;font-style:italic;padding:8px 10px;border-radius:10px;background:var(--line2)}
.pljacts{display:flex;gap:6px;flex-wrap:wrap;align-items:center}
.pljdone{display:inline-flex;align-items:center;gap:4px;font-size:12.5px;color:var(--good);font-weight:700}
.plwrap{display:flex;flex-direction:column;gap:8px}
.plwrap.hidden .plcard{opacity:.55}
.plmeta{font-size:12.5px;color:var(--muted)}
.pltools{display:flex;gap:4px;flex-wrap:wrap}
.pled{display:grid;grid-template-columns:minmax(0,1.3fr) minmax(240px,1fr);gap:18px;align-items:start}
.pledform{display:flex;flex-direction:column;gap:12px}
.pledrow{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:8px}
.pledrow:has(> :nth-child(2):last-child){grid-template-columns:1fr 1fr}
.pledfeats{display:flex;flex-direction:column;gap:6px}
.pledfeat{display:flex;align-items:center;gap:6px;padding:6px 10px;border-radius:10px;background:var(--line2);font-size:13.5px}
.pledfeat span{flex:1;min-width:0}
.pledfeat svg{color:var(--good)}
.plbadgein{width:120px;height:30px}
.plcolors{display:flex;gap:8px}
.plcolor{width:30px;height:30px;border-radius:50%;border:3px solid var(--surface);box-shadow:0 0 0 1px var(--line);cursor:pointer}
.plcolor.on{box-shadow:0 0 0 2px var(--ink)}
.pledprev{position:sticky;top:0;display:flex;flex-direction:column;gap:8px}
.pledprev>small:first-child{font-size:12px;font-weight:700;text-transform:uppercase;letter-spacing:.05em;color:var(--muted)}
@media (max-width:860px){
.plkpis{grid-template-columns:1fr 1fr}
.plshare{grid-column:1/-1}
.pled{grid-template-columns:1fr}
.pledprev{position:static;order:-1}
.pledrow{grid-template-columns:1fr 1fr}
.pljoins{grid-template-columns:1fr}
}
`;
