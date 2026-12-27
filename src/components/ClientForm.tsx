import { useEffect, useRef, useState } from 'react';
import { PhoneInput, phoneError } from './PhoneInput';
import { planMonthly, defaultEmailPrefs, isEmailVerified, uid, type Client, type EmailPrefs, type Level } from '../data';
import { useStore } from '../store';
import { Field, Icon, Modal } from '../ui';
import { GENDERS, type Gender } from '../fun/clientLook';
import { PhotoPicker } from './PhotoPicker';
import { geoStale, LocationPicker, PinExact } from './LocationPicker';

type Form = Omit<Client, 'id' | 'trainerId' | 'joined' | 'program' | 'login'>;

const blank = (): Form => ({
    name: '',
    phone: '',
    email: '',
    address: '',
    goal: '',
    level: 'Beginner',
    plan: 'Core 3x/week',
    monthlyFee: 7500,
    weightKg: 70,
    emailPrefs: defaultEmailPrefs(),
});

const PREFS: Array<[keyof EmailPrefs, string]> = [
    ['reminders', 'Session reminders and alerts'],
    ['invoices', 'Invoices and payment reminders'],
    ['plans', 'Workout plans as PDF'],
    ['calendar', 'Google Calendar events'],
];

const normalizePhone = (p: string) => p.replace(/[\s()-]/g, '');
export const isValidMobile = (p: string) => !phoneError(p);
const isValidEmail = (e: string) => /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(e);

/** Add or edit a client. The admin owns all client details. */
export const ClientForm = ({
    initial,
    onClose,
    variant = 'modal',
    onSaved,
    cancelRef,
}: {
    initial?: Client;
    onClose: () => void;
    /** 'panel': inside the client window, with a sticky save bar. */
    variant?: 'modal' | 'panel';
    /** Called with the client's id after saving (before onClose). */
    onSaved?: (id: string) => void;
    /** Receives the cancel function (asks before throwing away changes). */
    cancelRef?: { current: (() => void) | null };
}) => {
    const { state, update, notify } = useStore();
    const [f, setF] = useState<Form>(() => (initial ? { ...blank(), ...initial } : blank()));
    const [err, setErr] = useState('');
    const set = <K extends keyof Form>(k: K, v: Form[K]) => setF((x) => ({ ...x, [k]: v }));
    const start = useRef(JSON.stringify(f));
    const dirty = JSON.stringify(f) !== start.current;
    const cancel = () => {
        if (dirty && !window.confirm('Discard your changes?')) return;
        onClose();
    };
    if (cancelRef) cancelRef.current = cancel;
    const errRef = useRef<HTMLDivElement>(null);
    useEffect(() => {
        if (err) errRef.current?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    }, [err]);

    // When a new or changed address is saved without an exact pin, offer to pin it first
    const [pinAsk, setPinAsk] = useState<Form | null>(null);
    const commit = (data: Form) => {
        const name = data.name;
        if (initial) {
            const before = initial;
            update((s) => ({ ...s, clients: s.clients.map((c) => (c.id === before.id ? { ...c, ...data } : c)) }));
            notify(`${name} updated`, () => update((s) => ({ ...s, clients: s.clients.map((c) => (c.id === before.id ? before : c)) })));
            onSaved?.(before.id);
        } else {
            const c: Client = { ...data, id: uid('c'), trainerId: state.trainer.id, joined: new Date().toISOString().slice(0, 10), program: [] };
            update((s) => ({ ...s, clients: [...s.clients, c] }));
            notify(`${name} added`, () => update((s) => ({ ...s, clients: s.clients.filter((x) => x.id !== c.id) })));
            onSaved?.(c.id);
        }
        onClose();
    };

    const save = () => {
        const name = f.name.trim();
        const email = f.email.trim();
        if (!name) return setErr('Full name is required.');
        if (!f.phone.trim()) return setErr('Mobile number is required. Clients will sign in with it.');
        if (!isValidMobile(f.phone)) return setErr(phoneError(f.phone));
        if (f.callPhone && phoneError(f.callPhone)) return setErr(`Calling number: ${phoneError(f.callPhone)}`);
        if (f.whatsapp && phoneError(f.whatsapp)) return setErr(`WhatsApp number: ${phoneError(f.whatsapp)}`);
        const dup = state.clients.find((c) => c.id !== initial?.id && normalizePhone(c.phone).slice(-10) === normalizePhone(f.phone).slice(-10));
        if (dup) return setErr(`This mobile number already belongs to ${dup.name}.`);
        if (email && !isValidEmail(email)) return setErr('Enter a valid email address.');
        if (!(f.monthlyFee >= 0)) return setErr('Charges cannot be negative.');

        const data: Form = { ...f, name, email, phone: f.phone.trim(), address: f.address.trim(), goal: f.goal.trim() };
        const addrChanged = !initial || data.address !== (initial.address ?? '').trim();
        const exact = data.geo?.source === 'pin' && !geoStale(data.geo, data.address);
        if (data.address && !exact && (addrChanged || geoStale(data.geo, data.address))) return setPinAsk(data);
        commit(data);
    };

    const PLANS = ['Core 2x/week', 'Core 3x/week', 'Hybrid 4x/week', 'Performance 4x/week', 'Group classes', 'Custom'];
    const body = (
        <div className="cf">
            <style>{cfCss}</style>
            <section className="cfsec cfhero">
                <PhotoPicker name={f.name || 'New client'} photo={f.photo} onChange={(photo) => set('photo', photo)} size={72} />
                <div className="cfgrid">
                    <Field label="Full name *"><input className="input" value={f.name} autoComplete="off" placeholder="e.g. Priya Sharma" onChange={(e) => set('name', e.target.value)} /></Field>
                    <Field label="Gender">
                        <select className="input" value={f.gender ?? 'unspecified'} onChange={(e) => set('gender', e.target.value as Gender)}>
                            {GENDERS.map(([g, l]) => <option key={g} value={g}>{l}</option>)}
                        </select>
                    </Field>
                    <p className="muted cfnote">Photo is optional. {initial ? `${initial.name.split(' ')[0]} can also change it from their profile.` : 'Only the name and mobile are needed. After you create their sign-in, the client fills in the rest (photo, address, goal, weight, email) themselves.'}</p>
                </div>
            </section>

            <section className="cfsec">
                <h3><Icon name="phone" size={14} /> Contact</h3>
                <div className="cfgrid">
                    <Field label="Mobile number * (sign-in)"><PhoneInput value={f.phone} onChange={(v) => set('phone', v)} /></Field>
                    <Field label="Calling number (if different)"><PhoneInput value={f.callPhone ?? ''} onChange={(v) => set('callPhone', v || undefined)} /></Field>
                    <Field label="WhatsApp number (if different)"><PhoneInput value={f.whatsapp ?? ''} onChange={(v) => set('whatsapp', v || undefined)} /></Field>
                    <Field label={initial?.email && f.email.trim().toLowerCase() === initial.email.trim().toLowerCase() && isEmailVerified(initial) ? 'Email ✓ verified' : 'Email (the client confirms it)'}><input className="input" type="email" inputMode="email" value={f.email} placeholder="name@example.com" onChange={(e) => set('email', e.target.value)} /></Field>
                </div>
                <small className="muted">The client signs in with this mobile number or email.</small>
            </section>

            <section className="cfsec">
                <h3><Icon name="pin" size={14} /> Address and location</h3>
                <Field label="Address"><textarea className="input" rows={2} value={f.address} placeholder="House or flat, street, area, city and PIN" onChange={(e) => set('address', e.target.value)} /></Field>
                <LocationPicker name={f.name} address={f.address} geo={f.geo} onChange={(g) => set('geo', g)} onAddress={(a) => set('address', a)} />
            </section>

            <section className="cfsec">
                <h3><Icon name="wallet" size={14} /> Plan and charges</h3>
                <div className="cfgrid c3">
                    <Field label="Plan">
                        <select
                            className="input"
                            value={f.plan}
                            onChange={(e) => {
                                const mp = (state.plans?.list ?? []).find((x) => x.name === e.target.value);
                                setF((x) => ({ ...x, plan: e.target.value, planId: mp?.id, ...(mp && planMonthly(mp) ? { monthlyFee: planMonthly(mp) } : {}) }));
                            }}
                        >
                            {[...new Set([...(state.plans?.list ?? []).map((x) => x.name), ...PLANS, f.plan].filter(Boolean))].map((p) => <option key={p}>{p}</option>)}
                        </select>
                    </Field>
                    <Field label="Monthly charges (₹)"><input type="number" min={0} inputMode="numeric" className="input" value={f.monthlyFee} onChange={(e) => set('monthlyFee', Number(e.target.value) || 0)} /></Field>
                    <Field label="Level">
                        <select className="input" value={f.level} onChange={(e) => set('level', e.target.value as Level)}>
                            {['Beginner', 'Intermediate', 'Advanced'].map((l) => <option key={l}>{l}</option>)}
                        </select>
                    </Field>
                </div>
            </section>

            <section className="cfsec">
                <h3><Icon name="award" size={14} /> Goal and body</h3>
                <Field label="Goal"><input className="input" value={f.goal} placeholder="e.g. Lose 6 kg and build work capacity" onChange={(e) => set('goal', e.target.value)} /></Field>
                <div className="cfgrid">
                    <Field label="Body weight (kg)"><input type="number" min={0} step="0.1" inputMode="decimal" className="input" value={f.weightKg} onChange={(e) => set('weightKg', Number(e.target.value) || 0)} /></Field>
                    <Field label="Goal weight (kg, optional)"><input type="number" min={0} step="0.1" inputMode="decimal" className="input" value={f.goalWeightKg ?? ''} onChange={(e) => set('goalWeightKg', e.target.value ? Number(e.target.value) : undefined)} /></Field>
                </div>
            </section>

            <section className="cfsec">
                <h3><Icon name="mail" size={14} /> Email notifications</h3>
                <small className="muted">Sent to the email above once email sending is connected on the server.</small>
                <div className="cfprefs">
                    {PREFS.map(([k, label]) => (
                        <label key={k} className={`cfpref${f.emailPrefs[k] ? ' on' : ''}`}>
                            <input type="checkbox" checked={f.emailPrefs[k]} onChange={(e) => set('emailPrefs', { ...f.emailPrefs, [k]: e.target.checked })} />
                            <span className="cfbox" aria-hidden>{f.emailPrefs[k] ? <Icon name="check" size={12} /> : null}</span>
                            {label}
                        </label>
                    ))}
                </div>
            </section>
            {err && (
                <div className="cferr" role="alert" ref={errRef}>
                    {err}
                </div>
            )}
            {pinAsk && (
                <PinExact
                    saving
                    name={pinAsk.name}
                    address={pinAsk.address}
                    geo={pinAsk.geo}
                    onClose={() => setPinAsk(null)}
                    onSkip={() => commit(pinAsk)}
                    onConfirm={(g, a) => commit({ ...pinAsk, address: a || pinAsk.address, geo: { ...g, addr: a || pinAsk.address } })}
                />
            )}
        </div>
    );
    const footer = (
        <>
            <button className="btn" onClick={cancel}>Cancel</button>
            <button className="btn primary" onClick={save}>
                <Icon name="check" size={15} /> {initial ? 'Save changes' : 'Add client'}
            </button>
        </>
    );
    if (variant === 'panel')
        return (
            <div className="cfpanel">
                {body}
                <div className="cffoot">
                    {dirty && <span className="cfdirty"><i /> Unsaved changes</span>}
                    {footer}
                </div>
            </div>
        );
    return (
        <Modal title={initial ? `Edit ${initial.name}` : 'Add client'} onClose={cancel} footer={footer}>
            {body}
        </Modal>
    );
};

const cfCss = `
.cf{display:flex;flex-direction:column;gap:12px}
.cfpanel{display:flex;flex-direction:column;min-height:100%}
.cfpanel>.cf{flex:1;padding:16px 20px 20px}
.cfsec{background:var(--surface,#fff);border:1px solid var(--line);border-radius:14px;padding:14px 16px;display:flex;flex-direction:column;gap:10px;min-width:0}
.cfsec h3{margin:0;font-size:12.5px;font-weight:700;letter-spacing:.05em;text-transform:uppercase;color:var(--muted);display:flex;gap:6px;align-items:center}
.cf .field{margin:0;min-width:0}
.cf .field .input{width:100%;box-sizing:border-box}
.cf textarea.input{resize:vertical;min-height:58px}
.cfgrid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:10px 12px;min-width:0}
.cfgrid.c3{grid-template-columns:repeat(3,minmax(0,1fr))}
.cfhero{flex-direction:row;align-items:flex-start;gap:16px}
.cfhero>.cfgrid{flex:1}
.cfnote{grid-column:1/-1;margin:0;font-size:12.5px}
.cfprefs{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px}
.cfpref{position:relative;display:flex;align-items:center;gap:8px;padding:9px 12px;border:1px solid var(--line);border-radius:10px;cursor:pointer;font-size:13.5px;user-select:none}
.cfpref input{position:absolute;opacity:0;pointer-events:none}
.cfpref.on{border-color:var(--accent);background:rgba(var(--accent-rgb,31,111,235),.06)}
.cfpref:focus-within{outline:2px solid var(--accent);outline-offset:1px}
.cfbox{width:18px;height:18px;border-radius:5px;border:1.5px solid var(--line);display:grid;place-items:center;flex:none;color:#fff}
.cfpref.on .cfbox{background:var(--accent);border-color:var(--accent)}
.cferr{padding:10px 14px;border-radius:12px;background:var(--bad-soft,#FDECEA);color:var(--bad);font-size:13.5px;font-weight:600}
.cffoot{position:sticky;bottom:0;z-index:3;display:flex;gap:8px;justify-content:flex-end;align-items:center;padding:12px 20px calc(12px + env(safe-area-inset-bottom));background:var(--surface,#fff);border-top:1px solid var(--line)}
.cfdirty{margin-right:auto;font-size:12.5px;color:var(--muted);display:inline-flex;align-items:center;gap:6px}
.cfdirty i{width:8px;height:8px;border-radius:50%;background:#E3B341}
@media (max-width:640px){
 .cfgrid,.cfgrid.c3,.cfprefs{grid-template-columns:minmax(0,1fr)}
 .cfhero{flex-direction:column;align-items:center}
 .cfhero>.cfgrid{width:100%}
 .cfpanel>.cf{padding:12px}
 .cfsec{padding:12px}
 .cffoot{padding:10px 12px calc(10px + env(safe-area-inset-bottom))}
 .cffoot .btn{flex:1;justify-content:center}
 .cfdirty{display:none}
}
`;
