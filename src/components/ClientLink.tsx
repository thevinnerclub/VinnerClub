// Link two clients (a couple, family members) so Navin can bill them on one invoice.
// The link is kept on both clients and can be removed any time; their invoices stay as they are.
import { useState } from 'react';
import { RELATIONS, relationLabel, type AppState, type Client, type Relation } from '../data';
import { useStore } from '../store';
import { Avatar, Field, Icon, Modal } from '../ui';

/** Link a and b (and drop any link either had before). */
export const linkClients = (s: AppState, aId: string, bId: string, relation: Relation, billTogether: boolean): AppState => {
    const a = s.clients.find((c) => c.id === aId);
    const b = s.clients.find((c) => c.id === bId);
    if (!a || !b || a.id === b.id) return s;
    const old = new Set([a.link?.clientId, b.link?.clientId].filter(Boolean) as string[]);
    return {
        ...s,
        clients: s.clients.map((c) =>
            c.id === a.id
                ? { ...c, link: { clientId: b.id, name: b.name, relation, billTogether } }
                : c.id === b.id
                  ? { ...c, link: { clientId: a.id, name: a.name, relation, billTogether } }
                  : old.has(c.id) && (c.link?.clientId === a.id || c.link?.clientId === b.id)
                    ? { ...c, link: undefined }
                    : c,
        ),
    };
};

export const unlinkClient = (s: AppState, id: string): AppState => {
    const other = s.clients.find((c) => c.id === id)?.link?.clientId;
    return { ...s, clients: s.clients.map((c) => (c.id === id || (c.id === other && c.link?.clientId === id) ? { ...c, link: undefined } : c)) };
};

/** The linked client, if the link is still there on both sides. */
export const linkedTo = (s: AppState, c: Client | undefined) => {
    const o = c?.link ? s.clients.find((x) => x.id === c.link!.clientId) : undefined;
    return o && o.link?.clientId === c!.id ? o : undefined;
};

export const ClientLinkModal = ({ client, onClose }: { client: Client; onClose: () => void }) => {
    const { state, update, notify } = useStore();
    const current = linkedTo(state, client);
    const others = state.clients.filter((c) => c.id !== client.id);
    const [other, setOther] = useState(current?.id ?? others.find((c) => !c.link)?.id ?? others[0]?.id ?? '');
    const [relation, setRelation] = useState<Relation>(client.link?.relation ?? 'spouse');
    const [together, setTogether] = useState(client.link?.billTogether ?? true);
    const o = state.clients.find((c) => c.id === other);
    const takenBy = o && o.link && o.link.clientId !== client.id ? state.clients.find((c) => c.id === o.link!.clientId) : undefined;
    const first = (c?: Client) => c?.name.split(' ')[0] ?? '';

    const save = () => {
        if (!o) return;
        const before = state;
        update((s) => linkClients(s, client.id, o.id, relation, together));
        notify(`${first(client)} and ${first(o)} are linked as ${relationLabel(relation).toLowerCase()}`, () => update(() => before));
        onClose();
    };
    const unlink = () => {
        const before = state;
        update((s) => unlinkClient(s, client.id));
        notify(`${first(client)} and ${first(current)} are no longer linked`, () => update(() => before));
        onClose();
    };

    return (
        <Modal
            title={current ? `${first(client)} is linked with ${first(current)}` : `Link ${first(client)} with another client`}
            onClose={onClose}
            footer={
                <>
                    {current && (
                        <button className="btn ghost danger" onClick={unlink} style={{ marginRight: 'auto' }}>
                            Remove link
                        </button>
                    )}
                    <button className="btn" onClick={onClose}>
                        Cancel
                    </button>
                    <button className="btn primary" onClick={save} disabled={!o}>
                        <Icon name="link" size={15} /> {current ? 'Save' : 'Link them'}
                    </button>
                </>
            }
        >
            <p className="muted" style={{ fontSize: 13.5, margin: '0 0 12px' }}>
                For couples and family who train with you. You can put both on one invoice. Each still has their own login, sessions and progress.
            </p>
            <div className="linkpair">
                <span>
                    <Avatar name={client.name} size={40} />
                    <b>{client.name}</b>
                </span>
                <Icon name="link" size={18} />
                <span>
                    <Avatar name={o?.name ?? '?'} size={40} tone="var(--accent)" />
                    <b>{o?.name ?? 'Pick a client'}</b>
                </span>
            </div>
            <div className="grid" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', marginTop: 12 }}>
                <Field label="Linked with">
                    <select className="input" value={other} onChange={(e) => setOther(e.target.value)}>
                        {others.map((c) => (
                            <option key={c.id} value={c.id}>
                                {c.name}
                                {c.link && c.link.clientId !== client.id ? ` (linked with ${c.link.name.split(' ')[0]})` : ''}
                            </option>
                        ))}
                    </select>
                </Field>
                <Field label="Relationship">
                    <select className="input" value={relation} onChange={(e) => setRelation(e.target.value as Relation)}>
                        {RELATIONS.map(([k, l]) => (
                            <option key={k} value={k}>
                                {l}
                            </option>
                        ))}
                    </select>
                </Field>
            </div>
            <label className="row" style={{ gap: 8, marginTop: 12, cursor: 'pointer', flexWrap: 'nowrap', alignItems: 'flex-start' }}>
                <input type="checkbox" checked={together} onChange={(e) => setTogether(e.target.checked)} style={{ marginTop: 3 }} />
                <span>
                    <b>Bill them together</b>
                    <span className="muted" style={{ display: 'block', fontSize: 13 }}>
                        New invoices for either of them start as one joint invoice. Both can see it in Payments.
                    </span>
                </span>
            </label>
            {takenBy && (
                <p style={{ color: 'var(--warn)', fontSize: 13, margin: '10px 0 0' }}>
                    {o!.name} is linked with {takenBy.name} now. Saving moves the link to {first(client)}.
                </p>
            )}
        </Modal>
    );
};

export const clientLinkCss = `
.linkpair{display:flex;align-items:center;justify-content:center;gap:14px;padding:12px;border-radius:14px;background:var(--line2)}
.linkpair>span{display:flex;flex-direction:column;align-items:center;gap:6px;min-width:0;flex:1;text-align:center}
.linkpair b{font-size:13.5px;max-width:100%;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.linkpair>svg{flex:none;color:var(--accent)}
.linktag{display:inline-flex;align-items:center;gap:4px;margin-left:6px;padding:0 7px;border-radius:999px;background:var(--accent-soft);color:var(--accent-deep,var(--accent));font-size:11.5px;font-weight:650;vertical-align:2px}
.jointlines{display:flex;flex-direction:column;gap:6px;margin-top:12px}
.jointline{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1.4fr) 110px;gap:8px;align-items:center}
.jointline b{font-size:13.5px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.jointtotal{display:flex;justify-content:space-between;padding:8px 2px 0;border-top:1px solid var(--line2);font-weight:700}
@media (max-width:560px){.jointline{grid-template-columns:1fr 110px}.jointline .input.desc{grid-column:1 / -1;order:3}}
`;
