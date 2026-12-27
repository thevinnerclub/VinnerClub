// "How Navin reaches you": a calling number and a WhatsApp number, each "same as my mobile" unless changed.
// Empty means the sign-in mobile is used.
import { useState } from 'react';
import type { Client } from '../data';
import { useStore } from '../store';
import { Icon } from '../ui';
import { PhoneInput, phoneError } from './PhoneInput';

export const ContactNumbersFields = ({
    mobile,
    callPhone,
    whatsapp,
    onChange,
    coach,
}: {
    mobile: string;
    callPhone: string;
    whatsapp: string;
    onChange: (p: { callPhone: string; whatsapp: string }) => void;
    coach: string;
}) => {
    const row = (key: 'callPhone' | 'whatsapp', label: string, icon: string) => {
        const v = key === 'callPhone' ? callPhone : whatsapp;
        const same = !v;
        return (
            <div className="cnrow">
                <span className="cnlab">
                    <Icon name={icon} size={14} /> {label}
                </span>
                <label className="cnsame">
                    <input
                        type="checkbox"
                        checked={same}
                        onChange={(e) => onChange({ callPhone, whatsapp, [key]: e.target.checked ? '' : mobile })}
                    />
                    Same as my mobile{mobile ? ` (${mobile})` : ''}
                </label>
                {!same && <PhoneInput value={v} onChange={(x) => onChange({ callPhone, whatsapp, [key]: x })} />}
            </div>
        );
    };
    return (
        <div className="cn">
            <style>{contactNumbersCss}</style>
            <small className="muted">{coach} uses these when he needs to reach you. Your sign-in mobile stays the same.</small>
            {row('callPhone', 'Calls', 'phone')}
            {row('whatsapp', 'WhatsApp', 'chat')}
        </div>
    );
};

/** Error for an extra number, or '' (empty is fine: the mobile is used). */
export const extraNumberError = (v: string, label: string) => (v && phoneError(v) ? `${label}: ${phoneError(v)}` : '');

/** My profile card for clients. */
export const ContactNumbersCard = ({ c }: { c: Client }) => {
    const { update, notify, state } = useStore();
    const coach = state.trainer.name.split(' ')[0];
    const [edit, setEdit] = useState(false);
    const [v, setV] = useState({ callPhone: c.callPhone ?? '', whatsapp: c.whatsapp ?? '' });
    const [err, setErr] = useState('');
    const save = () => {
        const e = extraNumberError(v.callPhone, 'Calls') || extraNumberError(v.whatsapp, 'WhatsApp');
        if (e) return setErr(e);
        const before = { callPhone: c.callPhone, whatsapp: c.whatsapp };
        const next = { callPhone: v.callPhone || undefined, whatsapp: v.whatsapp || undefined };
        update((s) => ({ ...s, clients: s.clients.map((x) => (x.id === c.id ? { ...x, ...next } : x)) }));
        notify('Contact numbers saved', () => update((s) => ({ ...s, clients: s.clients.map((x) => (x.id === c.id ? { ...x, ...before } : x)) })));
        setErr('');
        setEdit(false);
    };
    return (
        <div className="card cpcard">
            <h3 style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <Icon name="phone" size={16} /> How {coach} reaches you
                {!edit && (
                    <button className="btn sm ghost" style={{ marginLeft: 'auto' }} onClick={() => (setV({ callPhone: c.callPhone ?? '', whatsapp: c.whatsapp ?? '' }), setEdit(true))}>
                        Change
                    </button>
                )}
            </h3>
            {edit ? (
                <>
                    <ContactNumbersFields mobile={c.phone} callPhone={v.callPhone} whatsapp={v.whatsapp} coach={coach} onChange={setV} />
                    {err && <p style={{ color: 'var(--bad)', margin: '8px 0 0', fontSize: 13 }}>{err}</p>}
                    <div className="row" style={{ gap: 8, marginTop: 10 }}>
                        <button className="btn sm primary" onClick={save}>
                            Save
                        </button>
                        <button className="btn sm ghost" onClick={() => (setEdit(false), setErr(''))}>
                            Cancel
                        </button>
                    </div>
                </>
            ) : (
                <>
                    <div className="cprow">
                        <span>Sign-in mobile</span>
                        <b>{c.phone}</b>
                    </div>
                    <div className="cprow">
                        <span>Calls</span>
                        <b>{c.callPhone || <span className="muted">Same as mobile</span>}</b>
                    </div>
                    <div className="cprow">
                        <span>WhatsApp</span>
                        <b>{c.whatsapp || <span className="muted">Same as mobile</span>}</b>
                    </div>
                </>
            )}
        </div>
    );
};

export const contactNumbersCss = `
.cn{display:flex;flex-direction:column;gap:10px}
.cnrow{display:flex;flex-direction:column;gap:6px;padding:8px 10px;border:1px solid var(--line);border-radius:12px}
.cnlab{display:flex;align-items:center;gap:6px;font-weight:700;font-size:13.5px}
.cnsame{display:flex;align-items:center;gap:8px;font-size:13px;color:var(--muted);cursor:pointer}
.cnsame input{width:16px;height:16px;accent-color:var(--accent)}
`;
