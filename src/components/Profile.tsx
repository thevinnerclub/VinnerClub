// Coach profile. The trainer (admin) edits it; clients see it read-only as "My coach".
import { PhoneInput, phoneError } from './PhoneInput';
import { useState } from 'react';
import { uid, type Certification, type HistoryItem, type SocialLink, type Trainer } from '../data';
import { useStore } from '../store';
import { Avatar, Field, Icon } from '../ui';
import { openLink } from './liveUtils';
import { PhotoPicker } from './PhotoPicker';

const isUrl = (u: string) => /^https?:\/\/\S+\.\S+/.test(u.trim());

export const Profile = () => {
    const { state, role, update, notify, openThemeEditor } = useStore();
    const t = state.trainer;
    const isTrainer = role.kind === 'trainer';
    const [editing, setEditing] = useState(false);

    const done = state.sessions.filter((s) => s.status === 'completed');
    const hours = Math.round(done.reduce((a, s) => a + (s.minutesAttended ?? 0), 0) / 60);

    if (editing && isTrainer) {
        return (
            <ProfileEditor
                initial={t}
                onCancel={() => setEditing(false)}
                onSave={(next) => {
                    const before = t;
                    update((s) => ({ ...s, trainer: next }));
                    notify('Profile saved', () => update((s) => ({ ...s, trainer: before })));
                    setEditing(false);
                }}
            />
        );
    }

    return (
        <>
            <div className="row" style={{ gap: 16, alignItems: 'flex-start', justifyContent: 'space-between' }}>
                <div className="row" style={{ gap: 16, alignItems: 'flex-start', flexWrap: 'nowrap', minWidth: 0 }}>
                    {isTrainer ? (
                        <PhotoPicker
                            name={t.name}
                            photo={t.photo}
                            onChange={(photo) => {
                                const before = t;
                                update((st) => ({ ...st, trainer: { ...st.trainer, photo } }));
                                notify(photo ? 'Profile photo updated. Your clients see it too.' : 'Profile photo removed', () => update((st) => ({ ...st, trainer: before })));
                            }}
                        />
                    ) : (
                        <Avatar name={t.name} size={72} tone="var(--accent)" preview />
                    )}
                    <div style={{ minWidth: 0 }}>
                        <h2 style={{ fontSize: 22 }}>{t.name}</h2>
                        <div>{t.title}</div>
                        <div className="muted" style={{ fontSize: 13, marginTop: 2 }}>
                            {[t.location, t.experienceYears ? `${t.experienceYears} years coaching` : ''].filter(Boolean).join(' · ')}
                        </div>
                        <div className="row" style={{ gap: 6, marginTop: 8 }}>
                            {t.specialties.map((s) => <span key={s} className="badge b-neutral">{s}</span>)}
                        </div>
                    </div>
                </div>
                {isTrainer && (
                    <div className="row" style={{ gap: 6 }}>
                        <button className="btn" onClick={() => openThemeEditor(true)}>
                            <Icon name="palette" size={15} /> Theme colours
                        </button>
                        <button className="btn primary" onClick={() => setEditing(true)}>
                            <Icon name="edit" size={15} /> Edit profile
                        </button>
                    </div>
                )}
            </div>

            {isTrainer && (
                <div className="kpis" style={{ marginTop: 18 }}>
                    <div className="kpi"><div className="l">Active clients</div><div className="v">{state.clients.length}</div></div>
                    <div className="kpi"><div className="l">Sessions coached on Vinner</div><div className="v">{done.length}</div></div>
                    <div className="kpi"><div className="l">Hours coached on Vinner</div><div className="v">{hours}</div></div>
                    <div className="kpi"><div className="l">Certifications</div><div className="v">{t.certifications.length}</div></div>
                </div>
            )}

            {isTrainer && <p className="muted" style={{ fontSize: 13 }}>Invoice and report settings are now under Settings.</p>}

            <section className="section">
                <h2 style={{ marginBottom: 8 }}>About</h2>
                {t.about ? <p style={{ margin: 0, maxWidth: 760, whiteSpace: 'pre-wrap' }}>{t.about}</p> : <p className="muted">No about text yet.</p>}
            </section>

            <section className="section">
                <h2 style={{ marginBottom: 10 }}>Career history</h2>
                {t.history.length ? (
                    <div style={{ maxWidth: 760 }}>
                        {t.history.map((h, i) => (
                            <div key={h.id} className="timeline" style={{ borderTop: i ? '1px solid var(--line2)' : 0 }}>
                                <div className="num muted" style={{ fontSize: 13 }}>{h.period}</div>
                                <div>
                                    <div style={{ fontWeight: 600 }}>{h.title}</div>
                                    {h.detail && <div className="muted" style={{ fontSize: 13.5 }}>{h.detail}</div>}
                                </div>
                            </div>
                        ))}
                    </div>
                ) : (
                    <p className="muted">No history added yet.</p>
                )}
            </section>

            <section className="section">
                <h2 style={{ marginBottom: 10 }}>Certifications</h2>
                {t.certifications.length ? (
                    <div className="grid" style={{ gridTemplateColumns: 'repeat(auto-fill, minmax(260px, 1fr))' }}>
                        {t.certifications.map((c) => (
                            <div key={c.id} className="card row" style={{ padding: 12, flexWrap: 'nowrap', alignItems: 'flex-start' }}>
                                <span style={{ color: 'var(--accent)', marginTop: 1 }}><Icon name="award" /></span>
                                <div>
                                    <div style={{ fontWeight: 600 }}>{c.name}</div>
                                    <div className="muted" style={{ fontSize: 13 }}>{[c.issuer, c.year].filter(Boolean).join(' · ')}</div>
                                </div>
                            </div>
                        ))}
                    </div>
                ) : (
                    <p className="muted">No certifications added yet.</p>
                )}
            </section>

            <section className="section">
                <h2 style={{ marginBottom: 10 }}>Contact and links</h2>
                <div className="row" style={{ gap: 8 }}>
                    <span className="row" style={{ gap: 6 }}><Icon name="mail" size={16} /> {t.email}</span>
                    <span className="row num" style={{ gap: 6, marginLeft: 12 }}><Icon name="phone" size={16} /> {t.phone}</span>
                </div>
                <div className="row" style={{ marginTop: 10 }}>
                    {t.socials.map((s) => (
                        <button key={s.id} className="btn sm" onClick={() => openLink(s.url)}>
                            <Icon name="link" size={14} /> {s.label}
                        </button>
                    ))}
                    {!t.socials.length && <span className="muted">No links added yet.</span>}
                </div>
            </section>
        </>
    );
};

const ProfileEditor = ({ initial, onSave, onCancel }: { initial: Trainer; onSave: (t: Trainer) => void; onCancel: () => void }) => {
    const [t, setT] = useState<Trainer>(initial);
    const [specialties, setSpecialties] = useState(initial.specialties.join(', '));
    const [err, setErr] = useState('');
    const set = <K extends keyof Trainer>(k: K, v: Trainer[K]) => setT((x) => ({ ...x, [k]: v }));

    const editRow = <T extends { id: string }>(key: 'history' | 'certifications' | 'socials', id: string, patch: Partial<T>) =>
        setT((x) => ({ ...x, [key]: (x[key] as unknown as T[]).map((r) => (r.id === id ? { ...r, ...patch } : r)) }));
    const removeRow = (key: 'history' | 'certifications' | 'socials', id: string) =>
        setT((x) => ({ ...x, [key]: (x[key] as Array<{ id: string }>).filter((r) => r.id !== id) }));

    const save = () => {
        if (!t.name.trim()) return setErr('Name is required.');
        if (!t.phone.trim()) return setErr('Mobile number is required.');
        if (phoneError(t.phone)) return setErr(phoneError(t.phone));
        if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(t.email.trim())) return setErr('Enter a valid email. It is used to send client emails.');
        const socials = t.socials.filter((s) => s.label.trim() || s.url.trim());
        const bad = socials.find((s) => !isUrl(s.url));
        if (bad) return setErr(`Link "${bad.label || bad.url}" must start with https://`);
        onSave({
            ...t,
            name: t.name.trim(),
            email: t.email.trim(),
            specialties: specialties.split(',').map((s) => s.trim()).filter(Boolean),
            history: t.history.filter((h) => h.title.trim()),
            certifications: t.certifications.filter((c) => c.name.trim()),
            socials: socials.map((s) => ({ ...s, label: s.label.trim() || 'Link', url: s.url.trim() })),
        });
    };

    return (
        <>
            <section className="section" style={{ paddingTop: 0 }}>
                <h2 style={{ marginBottom: 10 }}>Basics</h2>
                <div className="grid" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))' }}>
                    <Field label="Name"><input className="input" value={t.name} onChange={(e) => set('name', e.target.value)} /></Field>
                    <Field label="Title"><input className="input" value={t.title} onChange={(e) => set('title', e.target.value)} /></Field>
                    <Field label="Location"><input className="input" value={t.location} onChange={(e) => set('location', e.target.value)} /></Field>
                    <Field label="Years coaching"><input type="number" min={0} className="input" value={t.experienceYears} onChange={(e) => set('experienceYears', Number(e.target.value) || 0)} /></Field>
                    <Field label="Email"><input type="email" className="input" value={t.email} onChange={(e) => set('email', e.target.value)} /></Field>
                    <Field label="Mobile number"><PhoneInput value={t.phone} onChange={(v) => set('phone', v)} /></Field>
                    <Field label="Tagline (shown to clients)" style={{ gridColumn: '1 / -1' }}><input className="input" value={t.bio} onChange={(e) => set('bio', e.target.value)} /></Field>
                    <Field label="Specialties, separated by commas" style={{ gridColumn: '1 / -1' }}><input className="input" value={specialties} onChange={(e) => setSpecialties(e.target.value)} /></Field>
                    <Field label="About" style={{ gridColumn: '1 / -1' }}><textarea className="input" rows={5} value={t.about} onChange={(e) => set('about', e.target.value)} /></Field>
                </div>
            </section>

            <section className="section">
                <div className="sechead">
                    <h2>Career history</h2>
                    <button className="btn sm" onClick={() => set('history', [...t.history, { id: uid('h'), period: '', title: '', detail: '' }])}><Icon name="plus" size={14} /> Add entry</button>
                </div>
                {t.history.map((h) => (
                    <div key={h.id} className="editrow" style={{ gridTemplateColumns: '150px 1fr 1.4fr auto' }}>
                        <Field label="Period"><input className="input" value={h.period} placeholder="2019 to 2023" onChange={(e) => editRow<HistoryItem>('history', h.id, { period: e.target.value })} /></Field>
                        <Field label="Role and place"><input className="input" value={h.title} onChange={(e) => editRow<HistoryItem>('history', h.id, { title: e.target.value })} /></Field>
                        <Field label="What you did"><input className="input" value={h.detail} onChange={(e) => editRow<HistoryItem>('history', h.id, { detail: e.target.value })} /></Field>
                        <button className="btn sm ghost danger" aria-label="Remove entry" onClick={() => removeRow('history', h.id)}><Icon name="trash" size={14} /></button>
                    </div>
                ))}
            </section>

            <section className="section">
                <div className="sechead">
                    <h2>Certifications</h2>
                    <button className="btn sm" onClick={() => set('certifications', [...t.certifications, { id: uid('cf'), name: '', issuer: '', year: '' }])}><Icon name="plus" size={14} /> Add certification</button>
                </div>
                {t.certifications.map((c) => (
                    <div key={c.id} className="editrow" style={{ gridTemplateColumns: '1.6fr 1fr 90px auto' }}>
                        <Field label="Certification"><input className="input" value={c.name} onChange={(e) => editRow<Certification>('certifications', c.id, { name: e.target.value })} /></Field>
                        <Field label="Issued by"><input className="input" value={c.issuer} onChange={(e) => editRow<Certification>('certifications', c.id, { issuer: e.target.value })} /></Field>
                        <Field label="Year"><input className="input" value={c.year} onChange={(e) => editRow<Certification>('certifications', c.id, { year: e.target.value })} /></Field>
                        <button className="btn sm ghost danger" aria-label="Remove certification" onClick={() => removeRow('certifications', c.id)}><Icon name="trash" size={14} /></button>
                    </div>
                ))}
            </section>

            <section className="section">
                <div className="sechead">
                    <h2>Social and web links</h2>
                    <button className="btn sm" onClick={() => set('socials', [...t.socials, { id: uid('sl'), label: '', url: 'https://' }])}><Icon name="plus" size={14} /> Add link</button>
                </div>
                {t.socials.map((s) => (
                    <div key={s.id} className="editrow" style={{ gridTemplateColumns: '180px 1fr auto' }}>
                        <Field label="Label"><input className="input" value={s.label} placeholder="Instagram" onChange={(e) => editRow<SocialLink>('socials', s.id, { label: e.target.value })} /></Field>
                        <Field label="Link"><input className="input" value={s.url} onChange={(e) => editRow<SocialLink>('socials', s.id, { url: e.target.value })} /></Field>
                        <button className="btn sm ghost danger" aria-label="Remove link" onClick={() => removeRow('socials', s.id)}><Icon name="trash" size={14} /></button>
                    </div>
                ))}
            </section>

            {err && <div style={{ color: 'var(--bad)', marginBottom: 10 }}>{err}</div>}
            <div className="row" style={{ justifyContent: 'flex-end' }}>
                <button className="btn" onClick={onCancel}>Cancel</button>
                <button className="btn primary" onClick={save}>Save profile</button>
            </div>
        </>
    );
};
