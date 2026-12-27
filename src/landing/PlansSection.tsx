// About page: Navin's membership plans, and the "Join" form for new people. The request goes to Navin
// (Plans page + a phone alert); he calls or WhatsApps them, then adds them as a client with their sign-in.
import { useState, type ReactNode } from 'react';
import { ApiError, request } from '../cloud/api';
import { BILLING, CUSTOM_PLAN_ID, planMonthly, customOf, planLine, planPrice, uid, visiblePlans, waHref, type JoinRequest, type MembershipPlan, type PlanSettings } from '../data';
import { useStore } from '../store';
import { Field, Icon, Modal } from '../ui';
import { PhoneInput, phoneError } from '../components/PhoneInput';
import { BusyButton } from '../components/Busy';

const GOALS = ['Lose weight', 'Build strength', 'Get fitter', 'Build muscle', 'Move better', 'Train for an event'];
const TIMES = ['Early morning', 'Morning', 'Midday', 'Evening', 'Late evening', 'Weekends'];
const LEVELS = ['New to training', 'Some experience', 'Train regularly'];

export const PlanCard = ({ p, action, compact }: { p: MembershipPlan; action?: ReactNode; compact?: boolean }) => {
    const color = p.color || 'var(--accent)';
    const full = typeof p.spots === 'number' && p.spots <= 0;
    return (
        <div className={`plcard${p.badge ? ' hot' : ''}${compact ? ' compact' : ''}`} style={{ ['--pl' as string]: color }}>
            {p.badge && <span className="plbadge">{p.badge}</span>}
            <div className="plhead">
                <h3>{p.name || 'Plan name'}</h3>
                {p.tagline && <p>{p.tagline}</p>}
            </div>
            <div className="plprice">
                {p.mrp && p.mrp > p.price ? <s>₹{Math.round(p.mrp).toLocaleString('en-IN')}</s> : null}
                <b>₹{Math.round(p.price || 0).toLocaleString('en-IN')}</b>
                <small>{BILLING[p.billing].per}</small>
            </div>
            {BILLING[p.billing].months > 1 && <div className="plper">That's about ₹{planMonthly(p).toLocaleString('en-IN')} a month</div>}
            <div className="plline">{planLine(p)}</div>
            {p.offer && (
                <div className="ploffer">
                    <Icon name="flame" size={13} /> {p.offer}
                </div>
            )}
            {p.features.length > 0 && (
                <ul className="plfeat">
                    {p.features.map((f) => (
                        <li key={f}>
                            <Icon name="check" size={15} /> {f}
                        </li>
                    ))}
                </ul>
            )}
            {typeof p.spots === 'number' && <div className={`plspots${full ? ' full' : ''}`}>{full ? 'Full right now' : `Only ${p.spots} ${p.spots === 1 ? 'spot' : 'spots'} left`}</div>}
            {action && <div className="plact">{action}</div>}
        </div>
    );
};

export const PlansSection = ({ signedIn }: { signedIn: boolean }) => {
    const { state } = useStore();
    const [pick, setPick] = useState<MembershipPlan | null>(null);
    const list = visiblePlans(state.plans);
    const custom = customOf(state.plans);
    if (!list.length && !(state.plans && custom.on)) return null;
    const coach = state.trainer.name.split(' ')[0];
    const joinOn = !!state.plans?.joinOn;
    const customPlan = customAsPlan(state.plans);
    return (
        <section className="lpsec" id="lp-plans">
            <style>{plansCss}</style>
            <div data-reveal className="lphead">
                <div className="lpeyebrow">Plans</div>
                <h2 className="lph2">Pick your plan</h2>
                <p className="lplead">{state.plans?.intro?.trim() || `Choose how you want to train with ${coach}. You can change plans later.`}</p>
            </div>
            <div className="plgrid">
                {list.map((p) => {
                    const full = typeof p.spots === 'number' && p.spots <= 0;
                    const action = signedIn ? (
                        <a className="btn" href={waHref(state.trainer.phone, `Hi ${coach}, I'd like to know about the ${p.name} plan (${planPrice(p)}).`)} target="_blank" rel="noopener noreferrer">
                            <Icon name="chat" size={15} /> Ask about this plan
                        </a>
                    ) : joinOn && !full ? (
                        <button className="btn primary" onClick={() => setPick(p)}>
                            Join this plan <Icon name="right" size={15} />
                        </button>
                    ) : (
                        <a className="btn" href={waHref(state.trainer.phone, `Hi ${coach}, I'm interested in the ${p.name} plan.`)} target="_blank" rel="noopener noreferrer">
                            <Icon name="chat" size={15} /> Message {coach}
                        </a>
                    );
                    return <PlanCard key={p.id} p={p} action={action} />;
                })}
            </div>
            {custom.on && (
                <div className="plcust" data-reveal>
                    <div className="plcustl">
                        <span className="plcustic" aria-hidden>
                            <Icon name="edit" size={22} />
                        </span>
                        <div>
                            <h3>{custom.title}</h3>
                            <p>{custom.text}</p>
                            {custom.points.length > 0 && (
                                <ul className="plfeat">
                                    {custom.points.map((x) => (
                                        <li key={x}>
                                            <Icon name="check" size={15} /> {x}
                                        </li>
                                    ))}
                                </ul>
                            )}
                        </div>
                    </div>
                    <div className="plcustr">
                        <div className="plcustprice">{custom.fromPrice ? <>From <b>₹{Math.round(custom.fromPrice).toLocaleString('en-IN')}</b>/month</> : <b>Price after a quick chat</b>}</div>
                        {joinOn && !signedIn ? (
                            <button className="btn primary" onClick={() => setPick(customPlan)}>
                                Ask for a custom plan <Icon name="right" size={15} />
                            </button>
                        ) : (
                            <a className="btn primary" href={waHref(state.trainer.phone, `Hi ${coach}, I'd like a custom training plan. My goal: `)} target="_blank" rel="noopener noreferrer">
                                <Icon name="chat" size={15} /> Ask {coach} on WhatsApp
                            </a>
                        )}
                    </div>
                </div>
            )}
            {state.plans?.payNote?.trim() && (
                <p className="plpaynote">
                    <Icon name="wallet" size={14} /> {state.plans.payNote.trim()}
                </p>
            )}
            {pick && <JoinModal plan={pick} onClose={() => setPick(null)} />}
        </section>
    );
};

/** The custom plan as a plan the join form understands. */
const customAsPlan = (p?: PlanSettings): MembershipPlan => {
    const c = customOf(p);
    const at = new Date().toISOString();
    return { id: CUSTOM_PLAN_ID, name: 'Custom plan', tagline: c.title, price: c.fromPrice ?? 0, billing: 'month', kind: 'other', features: c.points, visible: true, order: 99, createdAt: at, updatedAt: at };
};

const JoinModal = ({ plan, onClose }: { plan: MembershipPlan; onClose: () => void }) => {
    const { state, update, dataMode } = useStore();
    const coach = state.trainer.name.split(' ')[0];
    const [f, setF] = useState({ name: '', phone: '', whatsapp: '', email: '', goal: '', level: '', note: '', website: '' });
    const [waSame, setWaSame] = useState(true);
    const [times, setTimes] = useState<string[]>([]);
    const [ok, setOk] = useState(false);
    const [busy, setBusy] = useState(false);
    const [err, setErr] = useState('');
    const [done, setDone] = useState(false);
    const set = (k: keyof typeof f, v: string) => setF((x) => ({ ...x, [k]: v }));
    const send = async () => {
        if (f.name.trim().length < 2) return setErr('Please add your name.');
        if (phoneError(f.phone)) return setErr(phoneError(f.phone));
        if (!waSame && f.whatsapp && phoneError(f.whatsapp)) return setErr(`WhatsApp number: ${phoneError(f.whatsapp)}`);
        if (f.email.trim() && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(f.email.trim())) return setErr("That email doesn't look right.");
        if (!ok) return setErr(`Tick the box so ${coach} may contact you.`);
        setErr('');
        setBusy(true);
        const body = { planId: plan.id, name: f.name.trim(), phone: f.phone, whatsapp: waSame ? '' : f.whatsapp, email: f.email.trim(), goal: f.goal.trim(), level: f.level, times, note: f.note.trim(), website: f.website };
        try {
            if (dataMode === 'cloud') await request('/api/join', { method: 'POST', auth: false, body, timeout: 15000 });
            else {
                const j: JoinRequest = { id: uid('j'), planName: plan.name, price: plan.price, billing: plan.billing, ...body, whatsapp: body.whatsapp || undefined, email: body.email || undefined, at: new Date().toISOString(), status: 'new' };
                update((s) => ({ ...s, joins: [j, ...(s.joins ?? [])] }));
            }
            setDone(true);
        } catch (e) {
            setErr(e instanceof ApiError ? e.message : "Couldn't send it. Check your connection and try again.");
        } finally {
            setBusy(false);
        }
    };
    if (done)
        return (
            <Modal
                title="Request sent 🎉"
                onClose={onClose}
                footer={
                    <>
                        <a className="btn" href={waHref(state.trainer.phone, `Hi ${coach}, I just asked to join the ${plan.name} plan on Vinner. I'm ${f.name.trim()}.`)} target="_blank" rel="noopener noreferrer">
                            <Icon name="chat" size={15} /> WhatsApp {coach} now
                        </a>
                        <button className="btn primary" onClick={onClose}>
                            Done
                        </button>
                    </>
                }
            >
                <div className="pljoined">
                    <span className="pljoinic">
                        <Icon name="check" size={26} />
                    </span>
                    <p>
                        Thanks, {f.name.trim().split(' ')[0]}! {coach} has your request for <b>{plan.name}</b> and will contact you on{' '}
                        {waSame ? f.phone : f.whatsapp || f.phone} soon to confirm a start date.
                    </p>
                    {state.plans?.payNote?.trim() && <p className="muted">{state.plans.payNote.trim()}</p>}
                    <p className="muted">Once you've joined, you get your own Vinner sign-in to book sessions, train live and track progress.</p>
                </div>
            </Modal>
        );
    return (
        <Modal
            title={plan.id === CUSTOM_PLAN_ID ? 'Ask for a custom plan' : `Join ${plan.name}`}
            onClose={onClose}
            footer={
                <>
                    <button className="btn ghost" onClick={onClose}>
                        Cancel
                    </button>
                    <BusyButton className="btn primary" busy={busy} busyLabel="Sending…" onClick={() => void send()}>
                        Send request
                    </BusyButton>
                </>
            }
        >
            <style>{plansCss}</style>
            <div className="pljoin">
                <div className="pljoinplan" style={{ ['--pl' as string]: plan.color || 'var(--accent)' }}>
                    <b>{plan.name}</b>
                    <span>{plan.id === CUSTOM_PLAN_ID ? `Built just for you · ${plan.price ? `from ${planPrice(plan)}` : 'price after a chat'}` : `${planPrice(plan)} · ${planLine(plan)}`}</span>
                </div>
                <p className="muted" style={{ margin: 0, fontSize: 13 }}>
                    No payment now. {coach} contacts you to say hello, answer questions and confirm the start.
                </p>
                <Field label="Your name *">
                    <input className="input" autoComplete="name" value={f.name} onChange={(e) => set('name', e.target.value)} placeholder="e.g. Priya Sharma" />
                </Field>
                <Field label="Mobile number *">
                    <PhoneInput value={f.phone} onChange={(v) => set('phone', v)} />
                </Field>
                <label className="cnsame">
                    <input type="checkbox" checked={waSame} onChange={(e) => setWaSame(e.target.checked)} /> WhatsApp on this number
                </label>
                {!waSame && (
                    <Field label="WhatsApp number">
                        <PhoneInput value={f.whatsapp} onChange={(v) => set('whatsapp', v)} />
                    </Field>
                )}
                <Field label="Email (optional)">
                    <input className="input" type="email" inputMode="email" autoComplete="email" value={f.email} onChange={(e) => set('email', e.target.value)} placeholder="you@gmail.com" />
                </Field>
                <Field label="Your goal">
                    <input className="input" maxLength={140} value={f.goal} onChange={(e) => set('goal', e.target.value)} placeholder="What do you want from training?" />
                </Field>
                <div className="plchips">
                    {GOALS.map((g) => (
                        <button key={g} type="button" className={`chip${f.goal === g ? ' on' : ''}`} onClick={() => set('goal', g)}>
                            {g}
                        </button>
                    ))}
                </div>
                <Field label="Training so far">
                    <div className="plchips">
                        {LEVELS.map((l) => (
                            <button key={l} type="button" className={`chip${f.level === l ? ' on' : ''}`} onClick={() => set('level', f.level === l ? '' : l)}>
                                {l}
                            </button>
                        ))}
                    </div>
                </Field>
                <Field label="Best times for you">
                    <div className="plchips">
                        {TIMES.map((t) => (
                            <button key={t} type="button" className={`chip${times.includes(t) ? ' on' : ''}`} onClick={() => setTimes((x) => (x.includes(t) ? x.filter((y) => y !== t) : [...x, t]))}>
                                {t}
                            </button>
                        ))}
                    </div>
                </Field>
                <Field label={plan.id === CUSTOM_PLAN_ID ? 'What would you like? (days, 1-on-1 or group, injuries)' : 'Anything else? (injuries, questions)'}>
                    <textarea className="input" rows={2} maxLength={600} value={f.note} onChange={(e) => set('note', e.target.value)} />
                </Field>
                <input className="plhp" tabIndex={-1} autoComplete="off" aria-hidden value={f.website} onChange={(e) => set('website', e.target.value)} />
                <label className="cnsame">
                    <input type="checkbox" checked={ok} onChange={(e) => setOk(e.target.checked)} /> {coach} may call or WhatsApp me about joining
                </label>
                {err && <p style={{ color: 'var(--bad)', margin: 0 }}>{err}</p>}
            </div>
        </Modal>
    );
};

export const plansCss = `
.plcust{display:flex;gap:20px;align-items:center;justify-content:space-between;flex-wrap:wrap;margin-top:18px;padding:22px;border-radius:22px;color:#fff;background:radial-gradient(120% 140% at 100% 0%,color-mix(in srgb,var(--accent) 40%,transparent) 0%,transparent 55%),var(--night);box-shadow:0 14px 34px rgba(10,14,30,.18);text-align:left}
.plcustl{display:flex;gap:14px;flex:1 1 320px;min-width:0}
.plcustic{width:46px;height:46px;border-radius:14px;display:grid;place-items:center;flex:none;background:rgba(255,255,255,.1);color:#FFB224}
.plcust h3{margin:0 0 4px;font-size:20px;font-weight:850;letter-spacing:-.02em;color:#fff}
.plcust p{margin:0;color:rgba(255,255,255,.78);font-size:14px;max-width:520px}
.plcust .plfeat{margin-top:10px;color:rgba(255,255,255,.92)}
.plcust .plfeat svg{color:#FFB224}
.plcustr{display:flex;flex-direction:column;gap:10px;align-items:stretch;flex:0 1 260px}
.plcustprice{font-size:13.5px;color:rgba(255,255,255,.75)}
.plcustprice b{font-size:18px;color:#fff}
.plcustr .btn{justify-content:center;height:46px;border-radius:13px}
.plgrid{display:grid;grid-template-columns:repeat(auto-fit,minmax(250px,1fr));gap:16px;align-items:stretch}
.plcard{--pl:var(--accent);position:relative;display:flex;flex-direction:column;gap:10px;padding:20px;border-radius:20px;background:var(--surface,#fff);border:1px solid var(--line);box-shadow:0 8px 26px rgba(10,14,30,.06);color:var(--ink);text-align:left}
.plcard::before{content:'';position:absolute;left:20px;right:20px;top:0;height:4px;border-radius:0 0 4px 4px;background:var(--pl)}
.plcard.hot{border-color:color-mix(in srgb,var(--pl) 55%,var(--line));box-shadow:0 14px 34px color-mix(in srgb,var(--pl) 20%,transparent)}
.plbadge{position:absolute;top:14px;right:14px;font-size:11.5px;font-weight:800;padding:3px 10px;border-radius:99px;background:var(--pl);color:#fff}
.plhead h3{margin:4px 0 0;font-size:20px;font-weight:850;letter-spacing:-.02em;padding-right:90px}
.plhead p{margin:4px 0 0;color:var(--muted);font-size:14px}
.plprice{display:flex;align-items:baseline;gap:6px;flex-wrap:wrap}
.plprice b{font-size:32px;font-weight:850;letter-spacing:-.03em;color:var(--pl)}
.plprice s{color:var(--muted);font-size:15px}
.plprice small{color:var(--muted);font-size:14px}
.plper{font-size:12.5px;font-weight:650;color:var(--muted);margin-top:-6px}
.plline{font-size:13px;font-weight:650;color:var(--muted)}
.ploffer{display:inline-flex;align-self:flex-start;align-items:center;gap:5px;font-size:12.5px;font-weight:750;padding:4px 10px;border-radius:99px;background:color-mix(in srgb,var(--pl) 12%,transparent);color:var(--pl)}
.plfeat{list-style:none;margin:2px 0 0;padding:0;display:flex;flex-direction:column;gap:7px;font-size:14px}
.plfeat li{display:flex;gap:8px;align-items:flex-start}
.plfeat svg{color:var(--pl);flex:none;margin-top:2px}
.plspots{font-size:12.5px;font-weight:700;color:#B45309}
.plspots.full{color:var(--bad)}
.plact{margin-top:auto;padding-top:6px;display:flex}
.plact .btn{flex:1;justify-content:center;height:46px;border-radius:13px}
.plcard.compact{padding:16px}
.plcard.compact .plprice b{font-size:26px}
.plpaynote{display:flex;align-items:center;justify-content:center;gap:6px;margin:16px 0 0;color:var(--muted);font-size:13.5px;text-align:center}
.pljoin{display:flex;flex-direction:column;gap:12px}
.pljoinplan{--pl:var(--accent);display:flex;flex-direction:column;gap:2px;padding:10px 12px;border-radius:12px;border-left:4px solid var(--pl);background:color-mix(in srgb,var(--pl) 8%,transparent)}
.pljoinplan span{font-size:13px;color:var(--muted)}
.plchips{display:flex;gap:6px;flex-wrap:wrap}
.plhp{position:absolute;left:-9999px;width:1px;height:1px;opacity:0}
.cnsame{display:flex;align-items:center;gap:8px;font-size:13.5px;cursor:pointer}
.cnsame input{width:16px;height:16px;accent-color:var(--accent);flex:none}
.pljoined{display:flex;flex-direction:column;align-items:center;text-align:center;gap:8px}
.pljoined p{margin:0}
.pljoinic{width:56px;height:56px;border-radius:50%;display:grid;place-items:center;background:color-mix(in srgb,var(--good) 16%,transparent);color:var(--good)}
@media (max-width:640px){.plgrid{grid-template-columns:1fr}.plprice b{font-size:28px}}
`;
