// The client's first sign-in: finish the profile Navin started (he only adds the basics and the sign-in).
// A short window with what's missing (photo, gender, address, goal, weight, goal weight, email), saved by the
// client themselves. Shown once per visit until done; "Later" keeps a checklist card on My sessions.
import { ContactNumbersFields, extraNumberError } from './ContactNumbers';
import { useState } from 'react';
import { isEmailVerified, type Client } from '../data';
import type { Gender } from '../fun/clientLook';
import { useStore } from '../store';
import { Field, Icon, Modal } from '../ui';
import { PhotoPicker } from './PhotoPicker';

const LATER = 'hybrix-profile-later';
const GENDERS: Array<[Gender, string]> = [
    ['female', 'Female'],
    ['male', 'Male'],
    ['unspecified', 'Prefer not to say'],
];
const GOALS = ['Lose weight', 'Build strength', 'Get fitter', 'Build muscle', 'Move better, less pain', 'Train for an event'];

export const profileSteps = (c: Client) => [
    { id: 'photo', label: 'Profile photo', done: !!c.photo },
    { id: 'address', label: 'Address', done: !!c.address?.trim() },
    { id: 'goal', label: 'Your goal', done: !!c.goal?.trim() },
    { id: 'weight', label: 'Weight and goal weight', done: !!c.weightKg && !!c.goalWeightKg },
    { id: 'email', label: 'Email, confirmed', done: isEmailVerified(c) },
];
export const profileLeft = (c: Client) => profileSteps(c).filter((s) => !s.done).length;

const laterNow = () => {
    try {
        return window.sessionStorage.getItem(LATER) === '1';
    } catch {
        return false;
    }
};

export const ProfileSetupModal = ({ c, onClose, title }: { c: Client; onClose: () => void; title?: string }) => {
    const { update, notify, state, setView } = useStore();
    const coach = state.trainer.name.split(' ')[0];
    const [photo, setPhoto] = useState(c.photo);
    const [gender, setGender] = useState<Gender>(c.gender ?? 'unspecified');
    const [address, setAddress] = useState(c.address ?? '');
    const [goal, setGoal] = useState(c.goal ?? '');
    const [w, setW] = useState(c.weightKg ? String(c.weightKg) : '');
    const [gw, setGw] = useState(c.goalWeightKg ? String(c.goalWeightKg) : '');
    const [email, setEmail] = useState(c.email ?? '');
    const [nums, setNums] = useState({ callPhone: c.callPhone ?? '', whatsapp: c.whatsapp ?? '' });
    const [err, setErr] = useState('');
    const save = () => {
        const kg = Number(w);
        const gkg = Number(gw);
        if (w && !(kg >= 25 && kg <= 300)) return setErr('Weight should be between 25 and 300 kg.');
        if (gw && !(gkg >= 25 && gkg <= 300)) return setErr('Goal weight should be between 25 and 300 kg.');
        if (email.trim() && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) return setErr("That email doesn't look right.");
        const ne = extraNumberError(nums.callPhone, 'Calls') || extraNumberError(nums.whatsapp, 'WhatsApp');
        if (ne) return setErr(ne);
        const patch: Partial<Client> = {
            photo,
            gender,
            address: address.trim().slice(0, 300),
            goal: goal.trim().slice(0, 140),
            ...(w ? { weightKg: kg } : {}),
            ...(gw ? { goalWeightKg: gkg } : {}),
            email: email.trim(),
            callPhone: nums.callPhone || undefined,
            whatsapp: nums.whatsapp || undefined,
            profileDone: new Date().toISOString(),
        };
        update((s) => ({ ...s, clients: s.clients.map((x) => (x.id === c.id ? { ...x, ...patch } : x)) }));
        notify(email.trim() && !isEmailVerified({ email: email.trim(), emailVerified: c.emailVerified }) ? 'Saved. Now confirm your email on My profile.' : `Saved. ${coach} can see it now.`);
        onClose();
        if (email.trim() && !isEmailVerified({ email: email.trim(), emailVerified: c.emailVerified })) setView('profile');
    };
    const later = () => {
        try {
            if (!title) window.sessionStorage.setItem(LATER, '1');
        } catch {
            /* fine */
        }
        onClose();
    };
    return (
        <Modal
            title={title ?? `Welcome, ${c.name.split(' ')[0]}! Finish your profile`}
            onClose={later}
            footer={
                <>
                    <button className="btn ghost" onClick={later}>
                        {title ? 'Cancel' : 'Later'}
                    </button>
                    <button className="btn primary" onClick={save}>
                        <Icon name="check" size={15} /> Save
                    </button>
                </>
            }
        >
            <div className="psu">
                <style>{profileSetupCss}</style>
                <p className="muted" style={{ margin: 0 }}>
                    {title ? `${coach} sees these to plan your training.` : `${coach} added your name and mobile. Add the rest so he can plan your training. You can change any of it later on My profile.`}
                </p>
                <div className="psuhead">
                    <PhotoPicker name={c.name} photo={photo} onChange={setPhoto} size={64} />
                    <Field label="Gender" style={{ flex: 1 }}>
                        <select className="input" value={gender} onChange={(e) => setGender(e.target.value as Gender)}>
                            {GENDERS.map(([g, l]) => (
                                <option key={g} value={g}>
                                    {l}
                                </option>
                            ))}
                        </select>
                    </Field>
                </div>
                <Field label="Your goal">
                    <input className="input" maxLength={140} value={goal} onChange={(e) => setGoal(e.target.value)} placeholder="e.g. Lose 5 kg and run 5 km" />
                </Field>
                <div className="askchips">
                    {GOALS.map((g) => (
                        <button key={g} type="button" className={`chip${goal === g ? ' on' : ''}`} onClick={() => setGoal(g)}>
                            {g}
                        </button>
                    ))}
                </div>
                <div className="psurow">
                    <Field label="Weight now (kg)">
                        <input className="input" inputMode="decimal" value={w} onChange={(e) => setW(e.target.value.replace(/[^\d.]/g, ''))} placeholder="e.g. 72" />
                    </Field>
                    <Field label="Goal weight (kg)">
                        <input className="input" inputMode="decimal" value={gw} onChange={(e) => setGw(e.target.value.replace(/[^\d.]/g, ''))} placeholder="e.g. 66" />
                    </Field>
                </div>
                <Field label="Address">
                    <textarea className="input" rows={2} maxLength={300} value={address} onChange={(e) => setAddress(e.target.value)} placeholder="Flat, street, area, city" />
                </Field>
                <Field label="Email (a Gmail works best)">
                    <input className="input" type="email" inputMode="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="you@gmail.com" />
                </Field>
                <Field label="Phone and WhatsApp">
                    <ContactNumbersFields mobile={c.phone} callPhone={nums.callPhone} whatsapp={nums.whatsapp} coach={coach} onChange={setNums} />
                </Field>
                <small className="muted">After saving, confirm your email on My profile so session invites can reach your calendar.</small>
                {err && <p style={{ color: 'var(--bad)', margin: 0 }}>{err}</p>}
            </div>
        </Modal>
    );
};

/** Opens the window once per visit on the client's first sign-ins, until they save it. */
export const ProfileSetupGate = ({ clientId }: { clientId: string }) => {
    const { state } = useStore();
    const c = state.clients.find((x) => x.id === clientId);
    const [open, setOpen] = useState(() => !laterNow());
    if (!c || c.profileDone || !open) return null;
    return <ProfileSetupModal c={c} onClose={() => setOpen(false)} />;
};

/** On My sessions: what's left, until the profile is complete. */
export const ProfileChecklist = ({ clientId }: { clientId: string }) => {
    const { state, setView } = useStore();
    const c = state.clients.find((x) => x.id === clientId);
    const [open, setOpen] = useState(false);
    if (!c) return null;
    const steps = profileSteps(c);
    const left = steps.filter((s) => !s.done);
    if (!left.length) return null;
    return (
        <div className="psucard">
            <style>{profileSetupCss}</style>
            <div className="psucardh">
                <b>Finish your profile</b>
                <small>
                    {steps.length - left.length} of {steps.length} done
                </small>
                <span className="psubar">
                    <i style={{ width: `${(100 * (steps.length - left.length)) / steps.length}%` }} />
                </span>
            </div>
            <div className="psuitems">
                {steps.map((s) => (
                    <span key={s.id} className={s.done ? 'on' : ''}>
                        <Icon name={s.done ? 'check' : 'plus'} size={12} /> {s.label}
                    </span>
                ))}
            </div>
            <button className="btn sm primary" onClick={() => (left.length === 1 && left[0].id === 'email' ? setView('profile') : setOpen(true))}>
                {left.length === 1 && left[0].id === 'email' ? 'Confirm my email' : 'Finish now'}
            </button>
            {open && <ProfileSetupModal c={c} onClose={() => setOpen(false)} />}
        </div>
    );
};

export const profileSetupCss = `
.psu{display:flex;flex-direction:column;gap:12px}
.psu .askchips{display:flex;gap:6px;flex-wrap:wrap;margin-top:-4px}
.psuhead{display:flex;gap:14px;align-items:center}
.psurow{display:grid;grid-template-columns:1fr 1fr;gap:10px}
.psucard{display:flex;align-items:center;gap:12px;flex-wrap:wrap;padding:12px 14px;margin-bottom:12px;border-radius:14px;border:1px dashed color-mix(in srgb,var(--accent) 45%,var(--line));background:color-mix(in srgb,var(--accent) 6%,var(--surface))}
.psucardh{display:flex;flex-direction:column;gap:3px;min-width:150px}
.psucardh small{font-size:12px;color:var(--muted)}
.psubar{display:block;height:5px;border-radius:3px;background:var(--line2);overflow:hidden;width:140px}
.psubar i{display:block;height:100%;background:var(--accent)}
.psuitems{display:flex;gap:6px;flex-wrap:wrap;flex:1;min-width:200px}
.psuitems span{display:inline-flex;align-items:center;gap:4px;font-size:12px;padding:3px 9px;border-radius:99px;background:var(--line2);color:var(--muted)}
.psuitems span.on{background:color-mix(in srgb,var(--good) 14%,transparent);color:var(--good)}
`;
