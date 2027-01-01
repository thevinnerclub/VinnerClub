import { useMemo, useState } from 'react';
import { Arrange } from './Arrange';
import { useClientLayout } from '../clientPages';
import { Avatar } from '../ui';
import { Delta } from './Delta';
import { Bar, BarChart, CartesianGrid, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { invoiceMembers, invoiceName, uid, waOf, type Expense, type Invoice, type InvoiceLine } from '../data';
import { linkedTo } from './ClientLink';
import { useStore } from '../store';
import { Badge, Field, fmtDate, Icon, inr, Modal } from '../ui';
import { SendDocModal } from './SendDoc';
import { invoiceDoc } from './docs';
import type { SendVia } from '../data';
const VIA: Record<SendVia, string> = { email: ' by email', whatsapp: ' on WhatsApp', share: ' (shared)', download: ' (downloaded)' };

const effective = (i: Invoice): Invoice['status'] =>
    i.status === 'pending' && new Date(i.due + 'T23:59:59') < new Date() ? 'overdue' : i.status;
const tone = (s: Invoice['status']) => (s === 'paid' ? 'good' : s === 'pending' ? 'warn' : 'bad');
const label = (s: Invoice['status']) => (s === 'paid' ? 'Paid' : s === 'pending' ? 'Pending' : 'Overdue');
const monthName = (p: string) => new Date(p + '-01T00:00:00').toLocaleDateString('en-IN', { month: 'short', year: 'numeric' });
const today = () => new Date().toISOString().slice(0, 10);

export const Finance = () => {
    const { role } = useStore();
    return role.kind === 'trainer' ? <TrainerFinance /> : <ClientPayments clientId={role.clientId} />;
};

const TrainerFinance = () => {
    const { state, update, notify, colors } = useStore();
    const [filter, setFilter] = useState<'all' | Invoice['status']>('all');
    const [newInv, setNewInv] = useState(false);
    const [sendInv, setSendInv] = useState<Invoice | null>(null);
    const [exp, setExp] = useState({ date: today(), category: 'Equipment', description: '', amount: '' });
    const [expErr, setExpErr] = useState('');
    const now = new Date();
    const period = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
    const name = (id: string) => state.clients.find((c) => c.id === id)?.name ?? 'Former client';
    const invName = (i: Invoice) => (i.lines?.length ? invoiceName(state, i) : name(i.clientId));
    // Linked clients (a couple) with separate unpaid invoices for the same month can be put on one
    const combineWith = (i: Invoice) => {
        if (i.status === 'paid' || i.lines?.length) return undefined;
        const p = linkedTo(state, state.clients.find((c) => c.id === i.clientId));
        return p ? state.invoices.find((x) => x.clientId === p.id && x.period === i.period && x.status !== 'paid' && !x.lines?.length) : undefined;
    };
    const combine = (a: Invoice, b: Invoice) => {
        const line = (x: Invoice): InvoiceLine => ({ clientId: x.clientId, name: name(x.clientId), description: x.description, amount: x.amount });
        const joint: Invoice = {
            id: uid('inv'),
            clientId: a.clientId,
            memberIds: [a.clientId, b.clientId],
            lines: [line(a), line(b)],
            period: a.period,
            description: 'Joint coaching',
            amount: a.amount + b.amount,
            issued: today(),
            due: a.due < b.due ? a.due : b.due,
            status: a.status === 'overdue' || b.status === 'overdue' ? 'overdue' : 'pending',
        };
        update((s) => ({ ...s, invoices: [...s.invoices.filter((x) => x.id !== a.id && x.id !== b.id), joint] }));
        notify(`One invoice of ${inr(joint.amount)} for ${invName(joint)}`, () =>
            update((s) => ({ ...s, invoices: [...s.invoices.filter((x) => x.id !== joint.id), a, b] })),
        );
    };

    const thisMonth = state.invoices.filter((i) => i.period === period);
    const billed = thisMonth.reduce((a, i) => a + i.amount, 0);
    const collected = state.invoices.filter((i) => i.paidOn?.startsWith(period)).reduce((a, i) => a + i.amount, 0);
    const outstanding = state.invoices.filter((i) => i.status !== 'paid').reduce((a, i) => a + i.amount, 0);
    const spent = state.expenses.filter((e) => e.date.startsWith(period)).reduce((a, e) => a + e.amount, 0);
    const prevD = new Date(now.getFullYear(), now.getMonth() - 1, 1);
    const prevPeriod = `${prevD.getFullYear()}-${String(prevD.getMonth() + 1).padStart(2, '0')}`;
    const prevCollected = state.invoices.filter((i) => i.paidOn?.startsWith(prevPeriod)).reduce((a, i) => a + i.amount, 0);
    const prevSpent = state.expenses.filter((e) => e.date.startsWith(prevPeriod)).reduce((a, e) => a + e.amount, 0);
    const vsLabel = `vs ${monthName(prevPeriod)}`;
    const paidThisMonth = thisMonth.filter((i) => i.status === 'paid').reduce((a, i) => a + i.amount, 0);
    const collectPct = billed ? Math.round((paidThisMonth / billed) * 100) : 0;
    const overdueList = state.invoices.filter((i) => effective(i) === 'overdue').sort((a, b) => a.due.localeCompare(b.due));
    const overdueSum = overdueList.reduce((a, i) => a + i.amount, 0);
    const reminder = (i: Invoice) => {
        const c = state.clients.find((x) => x.id === i.clientId);
        const digits = (c ? waOf(c) : '').replace(/\D/g, '');
        if (digits.length < 10 || !c) return '';
        const text = `Hi ${c.name.split(' ')[0]}, a friendly reminder that your Vinner invoice of ${inr(i.amount)} for ${monthName(i.period)} was due on ${fmtDate(i.due)}. Thank you! ${state.trainer.name}`;
        return `https://wa.me/${digits.length === 10 ? `91${digits}` : digits}?text=${encodeURIComponent(text)}`;
    };
    const daysLate = (i: Invoice) => Math.max(1, Math.floor((Date.now() - new Date(`${i.due}T23:59:59`).getTime()) / 864e5));

    const chart = useMemo(() => {
        const out: Array<{ month: string; Revenue: number; Expenses: number }> = [];
        for (let m = 5; m >= 0; m--) {
            const d = new Date(now.getFullYear(), now.getMonth() - m, 1);
            const p = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
            out.push({
                month: monthName(p),
                Revenue: state.invoices.filter((i) => i.paidOn?.startsWith(p)).reduce((a, i) => a + i.amount, 0),
                Expenses: state.expenses.filter((e) => e.date.startsWith(p)).reduce((a, e) => a + e.amount, 0),
            });
        }
        return out;
    }, [state.invoices, state.expenses]);

    const rows = state.invoices
        .filter((i) => filter === 'all' || effective(i) === filter)
        .sort((a, b) => b.issued.localeCompare(a.issued) || name(a.clientId).localeCompare(name(b.clientId)))
        .slice(0, 40);

    const markPaid = (i: Invoice) => {
        update((s) => ({ ...s, invoices: s.invoices.map((x) => (x.id === i.id ? { ...x, status: 'paid', paidOn: today() } : x)) }));
        notify(`${inr(i.amount)} from ${invName(i)} marked paid`, () =>
            update((s) => ({ ...s, invoices: s.invoices.map((x) => (x.id === i.id ? i : x)) })),
        );
    };

    const addExpense = () => {
        const amount = Number(exp.amount);
        if (!exp.description.trim()) return setExpErr('Add a description.');
        if (!(amount > 0)) return setExpErr('Enter an amount above zero.');
        const e: Expense = { id: uid('e'), date: exp.date, category: exp.category, description: exp.description.trim(), amount };
        update((s) => ({ ...s, expenses: [...s.expenses, e] }));
        notify(`Expense of ${inr(amount)} logged`, () => update((s) => ({ ...s, expenses: s.expenses.filter((x) => x.id !== e.id) })));
        setExp({ date: today(), category: exp.category, description: '', amount: '' });
        setExpErr('');
    };
    const removeExpense = (e: Expense) => {
        update((s) => ({ ...s, expenses: s.expenses.filter((x) => x.id !== e.id) }));
        notify('Expense removed', () => update((s) => ({ ...s, expenses: [...s.expenses, e] })));
    };

    return (
        <>
            <Arrange
                storageKey="vinner-layout-finance"
                blocks={[
                    { id: 'kpis', label: 'Key figures', node: (
                        <>
                    <div className="kpis">
                        <div className="kpi"><div className="l">Billed in {monthName(period)}</div><div className="v">{inr(billed)}</div></div>
                        <div className="kpi"><div className="l">Collected this month</div><div className="v" style={{ color: 'var(--good)' }}>{inr(collected)}</div><Delta now={collected} prev={prevCollected} label={vsLabel} /></div>
                        <div className="kpi"><div className="l">Outstanding</div><div className="v" style={{ color: outstanding ? 'var(--bad)' : undefined }}>{inr(outstanding)}</div></div>
                        <div className="kpi"><div className="l">Expenses this month</div><div className="v">{inr(spent)}</div><Delta now={spent} prev={prevSpent} label={vsLabel} invert /></div>
                        <div className="kpi"><div className="l">Net this month</div><div className="v">{inr(collected - spent)}</div><Delta now={collected - spent} prev={prevCollected - prevSpent} label={vsLabel} /></div>
                    </div>
                        </>
                    ) },
                    { id: 'collect', label: 'Collection and overdue', node: (
                        <>
                    <section className="section">
                        <div className="collect">
                            <div className="row" style={{ justifyContent: 'space-between' }}>
                                <b>{monthName(period)} collection</b>
                                <span className="num">
                                    {inr(paidThisMonth)} of {inr(billed)} · {collectPct}%
                                </span>
                            </div>
                            <span className="logbar big">
                                <i style={{ width: `${collectPct}%` }} />
                            </span>
                        </div>
                        {overdueList.length > 0 && (
                            <div className="overdue">
                                <div className="overduehead">
                                    <span className="row" style={{ gap: 6 }}>
                                        <Icon name="clock" size={16} /> {overdueList.length} overdue {overdueList.length === 1 ? 'invoice' : 'invoices'}
                                    </span>
                                    <span className="num">{inr(overdueSum)}</span>
                                </div>
                                {overdueList.slice(0, 6).map((i) => {
                                    const wa = reminder(i);
                                    return (
                                        <div key={i.id} className="overduerow">
                                            <Avatar name={invName(i)} size={34} />
                                            <div style={{ minWidth: 0, flex: 1 }}>
                                                <b>{invName(i)}</b>
                                                <small>
                                                    {inr(i.amount)} · {monthName(i.period)} · {daysLate(i)} {daysLate(i) === 1 ? 'day' : 'days'} late
                                                </small>
                                            </div>
                                            <div className="acts">
                                                {wa && (
                                                    <a className="btn sm" href={wa} target="_blank" rel="noopener noreferrer">
                                                        <Icon name="phone" size={14} /> Remind
                                                    </a>
                                                )}
                                                <button className="btn sm primary" onClick={() => markPaid(i)}>
                                                    <Icon name="check" size={14} /> Mark paid
                                                </button>
                                            </div>
                                        </div>
                                    );
                                })}
                            </div>
                        )}
                    </section>
                        </>
                    ) },
                    { id: 'chart', label: 'Revenue and expenses chart', node: (
                        <>
                    <section className="section">
                        <h2 style={{ marginBottom: 10 }}>Revenue and expenses, last 6 months</h2>
                        <div className="card" style={{ padding: '14px 8px 4px', height: 'clamp(210px, 62vw, 270px)' }}>
                            <ResponsiveContainer width="100%" height="100%">
                                <BarChart data={chart} margin={{ top: 6, right: 12, left: 8, bottom: 0 }}>
                                    <CartesianGrid stroke="#ECE8DF" vertical={false} />
                                    <XAxis dataKey="month" tick={{ fontSize: 12, fill: '#57606A' }} tickLine={false} axisLine={{ stroke: '#DAD6CC' }} />
                                    <YAxis tickFormatter={(v: number) => `₹${Math.round(v / 1000)}k`} tick={{ fontSize: 12, fill: '#57606A' }} tickLine={false} axisLine={false} />
                                    <Tooltip formatter={(v) => inr(Number(v))} contentStyle={{ borderRadius: 6, border: '1px solid #DAD6CC', fontSize: 13 }} />
                                    <Legend wrapperStyle={{ fontSize: 12.5 }} />
                                    <Bar dataKey="Revenue" fill="#1E7B34" radius={[3, 3, 0, 0]} />
                                    <Bar dataKey="Expenses" fill={colors.accent} radius={[3, 3, 0, 0]} />
                                </BarChart>
                            </ResponsiveContainer>
                        </div>
                    </section>
                        </>
                    ) },
                    { id: 'invoices', label: 'Invoices', node: (
                        <>
                    <section className="section">
                        <div className="sechead">
                            <h2>Invoices</h2>
                            <div className="row">
                                <div className="seg" role="group" aria-label="Filter invoices">
                                    {(['all', 'pending', 'overdue', 'paid'] as const).map((f) => (
                                        <button key={f} aria-pressed={filter === f} onClick={() => setFilter(f)}>{f === 'all' ? 'All' : label(f)}</button>
                                    ))}
                                </div>
                                <button className="btn primary" onClick={() => setNewInv(true)}><Icon name="plus" size={16} /> New invoice</button>
                            </div>
                        </div>
                        <div className="tablewrap">
                            <table className="fit hc2 hc3 hc5">
                                <thead><tr><th>Client</th><th>Period</th><th>Description</th><th className="right">Amount</th><th>Due</th><th>Status</th><th>Actions</th></tr></thead>
                                <tbody>
                                    {rows.map((i) => {
                                        const s = effective(i);
                                        return (
                                            <tr key={i.id}>
                                                <td>{invName(i)}</td>
                                                <td className="num">{monthName(i.period)}</td>
                                                <td>{i.description}</td>
                                                <td className="num right">{inr(i.amount)}</td>
                                                <td className="num">{fmtDate(i.due)}</td>
                                                <td><Badge tone={tone(s)}>{label(s)}{i.paidOn ? ` ${fmtDate(i.paidOn)}` : ''}</Badge>{i.sent?.length ? <span className="invsent">Sent {fmtDate(i.sent[i.sent.length - 1].at.slice(0, 10))}{VIA[i.sent[i.sent.length - 1].via]}</span> : null}</td>
                                                <td className="right"><span className="row" style={{ gap: 4, flexWrap: 'nowrap', justifyContent: 'flex-end' }}><button className="btn sm" onClick={() => setSendInv(i)}><Icon name="send" size={14} /> {s === 'paid' ? 'Receipt' : 'Send'}</button>{s !== 'paid' && <button className="btn sm ghost" onClick={() => markPaid(i)}><Icon name="check" size={14} /> Mark paid</button>}{(() => { const o = combineWith(i); return o ? <button className="btn sm ghost" title={`Put ${name(i.clientId).split(' ')[0]} and ${name(o.clientId).split(' ')[0]} on one invoice for ${monthName(i.period)}`} onClick={() => combine(i, o)}><Icon name="link" size={14} /> One invoice with {name(o.clientId).split(' ')[0]}</button> : null; })()}</span></td>
                                            </tr>
                                        );
                                    })}
                                    {!rows.length && <tr><td colSpan={7} className="empty">No invoices match this filter.</td></tr>}
                                </tbody>
                            </table>
                        </div>
                    </section>
                        </>
                    ) },
                    { id: 'expenses', label: 'Expenses', node: (
                        <>
                    <section className="section">
                        <h2 style={{ marginBottom: 10 }}>Expenses</h2>
                        <div className="grid" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(140px, 1fr))', alignItems: 'end', marginBottom: 10 }}>
                            <Field label="Date"><input type="date" className="input" value={exp.date} onChange={(e) => setExp({ ...exp, date: e.target.value })} /></Field>
                            <Field label="Category">
                                <select className="input" value={exp.category} onChange={(e) => setExp({ ...exp, category: e.target.value })}>
                                    {['Equipment', 'Software', 'Marketing', 'Rent', 'Certification', 'Other'].map((c) => <option key={c}>{c}</option>)}
                                </select>
                            </Field>
                            <Field label="Description"><input className="input" value={exp.description} onChange={(e) => setExp({ ...exp, description: e.target.value })} /></Field>
                            <Field label="Amount (₹)"><input type="number" className="input" value={exp.amount} onChange={(e) => setExp({ ...exp, amount: e.target.value })} /></Field>
                            <button className="btn primary" onClick={addExpense}><Icon name="plus" size={16} /> Log expense</button>
                        </div>
                        {expErr && <div style={{ color: 'var(--bad)', marginBottom: 10 }}>{expErr}</div>}
                        <div className="tablewrap">
                            <table className="fit hc2">
                                <thead><tr><th>Date</th><th>Category</th><th>Description</th><th className="right">Amount</th><th /></tr></thead>
                                <tbody>
                                    {[...state.expenses].sort((a, b) => b.date.localeCompare(a.date)).slice(0, 12).map((e) => (
                                        <tr key={e.id}>
                                            <td className="num">{fmtDate(e.date)}</td>
                                            <td>{e.category}</td>
                                            <td>{e.description}</td>
                                            <td className="num right">{inr(e.amount)}</td>
                                            <td className="right"><button className="btn sm ghost danger" aria-label="Remove expense" onClick={() => removeExpense(e)}><Icon name="trash" size={14} /></button></td>
                                        </tr>
                                    ))}
                                </tbody>
                            </table>
                        </div>
                    </section>
                        </>
                    ) },
                ]}
            />
            {sendInv && <SendDocModal doc={invoiceDoc(state, colors, sendInv)} onSent={(via) => update((st) => ({ ...st, invoices: st.invoices.map((x) => (x.id === sendInv.id ? { ...x, sent: [...(x.sent ?? []), { at: new Date().toISOString(), via }].slice(-10) } : x)) }))} onClose={() => setSendInv(null)} />}
            {newInv && <InvoiceModal onClose={() => setNewInv(false)} period={period} />}
        </>
    );
};

const InvoiceModal = ({ onClose, period }: { onClose: () => void; period: string }) => {
    const { state, update, notify } = useStore();
    const first = state.clients[0];
    const [clientId, setClientId] = useState(first?.id ?? '');
    const client = state.clients.find((c) => c.id === clientId);
    const partner = linkedTo(state, client);
    const [amount, setAmount] = useState(String(first?.monthlyFee ?? ''));
    const [desc, setDesc] = useState(first ? `${first.plan} coaching` : '');
    const [due, setDue] = useState(new Date(Date.now() + 7 * 864e5).toISOString().slice(0, 10));
    const [joint, setJoint] = useState(!!(first?.link?.billTogether && linkedTo(state, first)));
    const [pAmount, setPAmount] = useState(String(linkedTo(state, first)?.monthlyFee ?? ''));
    const [pDesc, setPDesc] = useState(linkedTo(state, first) ? `${linkedTo(state, first)!.plan} coaching` : '');
    const [err, setErr] = useState('');
    const both = joint && !!partner;

    const pickClient = (id: string) => {
        const c = state.clients.find((x) => x.id === id);
        setClientId(id);
        if (c) { setAmount(String(c.monthlyFee)); setDesc(`${c.plan} coaching`); }
        const p = linkedTo(state, c);
        setJoint(!!(p && c?.link?.billTogether));
        if (p) { setPAmount(String(p.monthlyFee)); setPDesc(`${p.plan} coaching`); }
    };
    const save = () => {
        const a = Number(amount);
        const b = Number(pAmount);
        if (!client) return setErr('Choose a client.');
        if (!(a > 0)) return setErr('Enter an amount above zero.');
        if (both && !(b > 0)) return setErr(`Enter an amount above zero for ${partner!.name.split(' ')[0]}.`);
        const base = { id: uid('inv'), clientId, period, issued: today(), due, status: 'pending' as const };
        const inv: Invoice = both
            ? {
                  ...base,
                  memberIds: [client.id, partner!.id],
                  lines: [
                      { clientId: client.id, name: client.name, description: desc || 'Coaching', amount: a },
                      { clientId: partner!.id, name: partner!.name, description: pDesc || 'Coaching', amount: b },
                  ],
                  description: 'Joint coaching',
                  amount: a + b,
              }
            : { ...base, description: desc || 'Coaching', amount: a };
        update((s) => ({ ...s, invoices: [...s.invoices, inv] }));
        notify(`Invoice of ${inr(inv.amount)} created for ${invoiceName(state, inv)}`, () => update((s) => ({ ...s, invoices: s.invoices.filter((x) => x.id !== inv.id) })));
        onClose();
    };
    return (
        <Modal title={both ? 'New joint invoice' : 'New invoice'} onClose={onClose} footer={<><button className="btn" onClick={onClose}>Cancel</button><button className="btn primary" onClick={save}>Create invoice{both ? ` · ${inr((Number(amount) || 0) + (Number(pAmount) || 0))}` : ''}</button></>}>
            <div className="grid" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))' }}>
                <Field label={both ? 'Billed to' : 'Client'}>
                    <select className="input" value={clientId} onChange={(e) => pickClient(e.target.value)}>
                        {state.clients.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                    </select>
                </Field>
                {!both && <Field label="Amount (₹)"><input type="number" className="input" value={amount} onChange={(e) => setAmount(e.target.value)} /></Field>}
                {!both && <Field label="Description"><input className="input" value={desc} onChange={(e) => setDesc(e.target.value)} /></Field>}
                <Field label="Due date"><input type="date" className="input" value={due} onChange={(e) => setDue(e.target.value)} /></Field>
            </div>
            {partner && (
                <label className="row" style={{ gap: 8, marginTop: 12, cursor: 'pointer', flexWrap: 'nowrap' }}>
                    <input type="checkbox" checked={joint} onChange={(e) => setJoint(e.target.checked)} />
                    <span>One invoice for <b>{client!.name.split(' ')[0]}</b> and <b>{partner.name.split(' ')[0]}</b></span>
                </label>
            )}
            {both && (
                <div className="jointlines">
                    {[
                        [client!.name, desc, setDesc, amount, setAmount] as const,
                        [partner!.name, pDesc, setPDesc, pAmount, setPAmount] as const,
                    ].map(([n, d, sd, a, sa]) => (
                        <div key={n} className="jointline">
                            <b>{n}</b>
                            <input className="input desc" value={d} onChange={(e) => sd(e.target.value)} aria-label={`Description for ${n}`} />
                            <input className="input" type="number" value={a} onChange={(e) => sa(e.target.value)} aria-label={`Amount for ${n} in rupees`} />
                        </div>
                    ))}
                    <div className="jointtotal"><span>Total</span><span className="num">{inr((Number(amount) || 0) + (Number(pAmount) || 0))}</span></div>
                    <p className="muted" style={{ fontSize: 12.5, margin: 0 }}>Both of them see this invoice in Payments. It is sent to {client!.name.split(' ')[0]}.</p>
                </div>
            )}
            {err && <div style={{ color: 'var(--bad)', marginTop: 12 }}>{err}</div>}
        </Modal>
    );
};

const ClientPayments = ({ clientId }: { clientId: string }) => {
    const { state, colors } = useStore();
    const [pdfInv, setPdfInv] = useState<Invoice | null>(null);
    const layoutP = useClientLayout('payments');
    const client = state.clients.find((c) => c.id === clientId);
    const mine = state.invoices.filter((i) => invoiceMembers(i).includes(clientId)).sort((a, b) => b.issued.localeCompare(a.issued));
    const due = mine.filter((i) => i.status !== 'paid');
    const dueTotal = due.reduce((a, i) => a + i.amount, 0);
    const paidYear = mine.filter((i) => i.status === 'paid').reduce((a, i) => a + i.amount, 0);
    return (
        <>
            <Arrange
                key={`vinner-layout-payments-${clientId}`}
                storageKey={`vinner-layout-payments-${clientId}`}
                {...layoutP}
                blocks={[
                    { id: 'kpis', label: 'Plan and amount due', node: (
            <div className={`cpay${dueTotal ? ' owe' : ''}`}>
                <style>{clientPayCss}</style>
                <div className="cpaytop">
                    <span className="cpayic"><Icon name={dueTotal ? 'clock' : 'check'} size={20} /></span>
                    <div>
                        <small>{dueTotal ? `Amount due · ${due.length} invoice${due.length === 1 ? '' : 's'}` : 'Amount due'}</small>
                        <b>{inr(dueTotal)}</b>
                        <span>{dueTotal ? `Next due ${fmtDate([...due].sort((a, b) => a.due.localeCompare(b.due))[0].due)}` : "You're all paid up 🎉"}</span>
                    </div>
                </div>
                <div className="cpaystats">
                    <div><small>Plan</small><b>{client?.plan || '—'}</b></div>
                    <div><small>Monthly fee</small><b className="num">{inr(client?.monthlyFee ?? 0)}</b></div>
                    <div><small>Paid, 6 months</small><b className="num">{inr(paidYear)}</b></div>
                </div>
            </div>
                    ) },
                    { id: 'invoices', label: 'Invoices', node: (
            <section className="section">
                <h2 style={{ marginBottom: 10 }}>Invoices</h2>
                {!mine.length && (
                    <div className="cpayempty">
                        <Icon name="wallet" size={22} />
                        <div>
                            <b>No invoices yet</b>
                            <span>When {state.trainer.name.split(' ')[0]} sends one, it shows here with a PDF you can download.</span>
                        </div>
                    </div>
                )}
                {mine.length > 0 && (
                <div className="cpaylist">
                    {mine.map((i) => {
                        const s = effective(i);
                        return (
                            <button key={i.id} className={`cpayinv ${tone(s)}`} onClick={() => setPdfInv(i)}>
                                <span className="cpaym">
                                    <b>{monthName(i.period)}</b>
                                    <small>{i.description}</small>
                                    <small>{i.paidOn ? `Paid ${fmtDate(i.paidOn)}` : `Due ${fmtDate(i.due)}`}</small>
                                </span>
                                <span className="cpayr">
                                    <b className="num">{inr(i.amount)}</b>
                                    <Badge tone={tone(s)}>{label(s)}</Badge>
                                    <span className="cpaypdf"><Icon name="copy" size={12} /> PDF</span>
                                </span>
                            </button>
                        );
                    })}
                </div>
                )}
                {mine.length > 0 && (
                <div className="tablewrap cpaytable">
                    <table className="fit hc2 hc4">
                        <thead><tr><th>Period</th><th>Description</th><th className="right">Amount</th><th>Due</th><th>Status</th><th>Invoice</th></tr></thead>
                        <tbody>
                            {mine.map((i) => {
                                const s = effective(i);
                                return (
                                    <tr key={i.id}>
                                        <td className="num">{monthName(i.period)}</td>
                                        <td>{i.description}</td>
                                        <td className="num right">{inr(i.amount)}</td>
                                        <td className="num">{fmtDate(i.due)}</td>
                                        <td><Badge tone={tone(s)}>{label(s)}{i.paidOn ? ` ${fmtDate(i.paidOn)}` : ''}</Badge>{i.sent?.length ? <span className="invsent">Sent {fmtDate(i.sent[i.sent.length - 1].at.slice(0, 10))}{VIA[i.sent[i.sent.length - 1].via]}</span> : null}</td>
                                        <td><button className="btn sm" onClick={() => setPdfInv(i)}><Icon name="copy" size={14} /> PDF</button></td>
                                    </tr>
                                );
                            })}
                        </tbody>
                    </table>
                </div>
                )}
            </section>
                    ) },
                ]}
            />
            {pdfInv && <SendDocModal doc={invoiceDoc(state, colors, pdfInv)} self onClose={() => setPdfInv(null)} />}
        </>
    );
};

const clientPayCss = `
.cpay{border-radius:18px;padding:16px;background:var(--night);color:#fff;display:flex;flex-direction:column;gap:14px;box-shadow:0 8px 24px rgba(10,14,30,.18)}
.cpaytop{display:flex;gap:12px;align-items:center}
.cpayic{width:42px;height:42px;border-radius:12px;display:grid;place-items:center;flex:none;background:color-mix(in srgb,var(--good) 30%,transparent);color:#bff5cf}
.cpay.owe .cpayic{background:color-mix(in srgb,var(--bad) 32%,transparent);color:#ffd2d2}
.cpaytop>div{display:flex;flex-direction:column;gap:1px;min-width:0}
.cpaytop small{font-size:12.5px;opacity:.75}
.cpaytop b{font-family:var(--mono);font-size:30px;font-weight:700;letter-spacing:-.02em;line-height:1.1}
.cpaytop span{font-size:13px;opacity:.85}
.cpaystats{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:8px}
.cpaystats>div{background:rgba(255,255,255,.08);border-radius:12px;padding:9px 10px;display:flex;flex-direction:column;gap:2px;min-width:0}
.cpaystats small{font-size:11.5px;opacity:.7;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.cpaystats b{font-size:14.5px;font-weight:700;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.cpayempty{display:flex;gap:12px;align-items:center;padding:16px;border:1px dashed var(--line);border-radius:14px;background:var(--surface);color:var(--muted)}
.cpayempty>div{display:flex;flex-direction:column;gap:2px}
.cpayempty b{color:var(--ink);font-size:15px}
.cpayempty span{font-size:13px}
.cpaylist{display:none;flex-direction:column;gap:8px}
.cpayinv{display:flex;justify-content:space-between;gap:10px;text-align:left;width:100%;padding:12px 14px;border:1px solid var(--line);border-left:4px solid var(--line);border-radius:14px;background:var(--surface);color:inherit;font:inherit;cursor:pointer}
.cpayinv.bad{border-left-color:var(--bad)}.cpayinv.warn{border-left-color:#F59E0B}.cpayinv.good{border-left-color:var(--good)}
.cpaym,.cpayr{display:flex;flex-direction:column;gap:3px;min-width:0}
.cpayr{align-items:flex-end;flex:none}
.cpaym b{font-size:15px}
.cpaym small{font-size:12.5px;color:var(--muted);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.cpayr b{font-size:16px}
.cpaypdf{font-size:12px;color:var(--accent);display:inline-flex;align-items:center;gap:3px}
@media (max-width:860px){
.cpaylist{display:flex}
.cpaytable{display:none}
}
@media (min-width:861px){
.cpay{flex-direction:row;align-items:center;justify-content:space-between}
.cpaystats{flex:1;max-width:560px}
}
`;
