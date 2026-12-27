// Public "About Vinner" page: the front page for guests, and what the Vinner logo opens for
// signed-in users. Coach, stats and contact details come from the app's data.
import { GetTheApp } from '../components/GetTheApp';
import { useEffect, useState } from 'react';
import { ExerciseAnim, ExerciseMedia } from '../exerciseMedia';
import { Lifter } from '../fun/Anim';
import { WorkoutReel } from '../fun/WorkoutReel';
import { quoteOfDay } from '../fun/quotes';
import { useStore } from '../store';
import { Avatar, Icon, Logo } from '../ui';
import { BENEFITS, COPY, FAQ, FEATURES, STEPS, TRAINING, WAYS } from './content';
import { Count, delay, useReveal } from './motion';
import { PlansSection } from './PlansSection';
import { customOf, visiblePlans } from '../data';

const go = (id: string) => document.getElementById(id)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
const SECTIONS: Array<[string, string]> = [
    ['lp-training', 'Training'],
    ['lp-how', 'How it works'],
    ['lp-coach', 'Coach'],
    ['lp-faq', 'FAQ'],
];
const shortCert = (name: string) => {
    const m = name.match(/\(([^)]+)\)/);
    return m ? `${m[1]} certified` : name;
};

const Head = ({ eyebrow, title, lead, light }: { eyebrow: string; title: string; lead?: string; light?: boolean }) => (
    <div data-reveal className={light ? 'lphead light' : 'lphead'}>
        <div className="lpeyebrow">{eyebrow}</div>
        <h2 className="lph2">{title}</h2>
        {lead && <p className="lplead">{lead}</p>}
    </div>
);

export const Landing = ({ signedIn, onSignIn, onOpenPortal }: { signedIn: boolean; onSignIn: () => void; onOpenPortal: () => void }) => {
    const { state } = useStore();
    const t = state.trainer;
    const coach = t.name;
    const [solid, setSolid] = useState(false);
    const [past, setPast] = useState(false);
    useReveal();
    const hasPlans = visiblePlans(state.plans).length > 0 || (!!state.plans && customOf(state.plans).on);
    const sections: Array<[string, string]> = hasPlans ? [SECTIONS[0], ['lp-plans', 'Plans'], ...SECTIONS.slice(1)] : SECTIONS;
    // A shared "#plans" link opens the About page at the plans
    useEffect(() => {
        if (window.location.hash.toLowerCase() !== '#plans' || !hasPlans) return;
        const t = window.setTimeout(() => go('lp-plans'), 400);
        return () => window.clearTimeout(t);
    }, [hasPlans]);

    useEffect(() => {
        window.scrollTo({ top: 0 });
        const f = () => {
            setSolid(window.scrollY > 40);
            setPast(window.scrollY > window.innerHeight * 0.7);
        };
        f();
        window.addEventListener('scroll', f, { passive: true });
        return () => window.removeEventListener('scroll', f);
    }, []);

    const digits = t.phone.replace(/\D/g, '');
    const wa = digits.length >= 10 ? `https://wa.me/${digits}?text=${encodeURIComponent(`Hi ${coach}, I found Vinner and would like to know more about training with you.`)}` : '';
    const mail = t.email ? `mailto:${t.email}?subject=${encodeURIComponent('Training with Vinner')}` : '';
    const contactHref = wa || mail;
    const contactLabel = wa ? `Message ${coach} on WhatsApp` : `Email ${coach}`;
    const done = state.sessions.filter((s) => s.status === 'completed');
    const hours = Math.round(done.reduce((a, s) => a + (s.minutesAttended ?? 0), 0) / 60);
    const reel = state.library.filter((l) => l.gif);
    const primaryLabel = signedIn ? 'My dashboard' : 'Sign in';
    const primary = signedIn ? onOpenPortal : onSignIn;

    const contactButton = (cls: string) =>
        contactHref ? (
            <a className={`btn primary ${cls}`} href={contactHref} target="_blank" rel="noopener noreferrer">
                <Icon name={wa ? 'phone' : 'mail'} size={18} /> {contactLabel}
            </a>
        ) : null;

    return (
        <div className="lp">
            <header className={`lpnav${solid ? ' solid' : ''}`}>
                <button className="lpbrand" onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })} aria-label="Vinner, back to top">
                    <Logo size={30} motion="intro" /> Vinner
                </button>
                <nav className="lplinks" aria-label="Page sections">
                    {sections.map(([id, label]) => (
                        <button key={id} onClick={() => go(id)}>
                            {label}
                        </button>
                    ))}
                </nav>
                <button className="btn primary lpnavcta" onClick={primary}>
                    <Icon name={signedIn ? 'grid' : 'lock'} size={15} /> {primaryLabel}
                </button>
            </header>

            {/* Hero */}
            <section className="lphero">
                <div className="lpglow" aria-hidden />
                <div className="lphero-text">
                    <span className="lpkick">
                        <span className="livedot" /> {COPY.kicker} with {coach}
                    </span>
                    <h1 className="lph1">
                        {COPY.headline.map((l) => (
                            <span key={l}>{l}</span>
                        ))}
                    </h1>
                    <p className="lpsub">{COPY.sub(coach)}</p>
                    <div className="lpctas">
                        {contactButton('lpbtn-lg')}
                        <button className="btn lpghost lpbtn-lg" onClick={primary}>
                            {primaryLabel}
                        </button>
                    </div>
                    <div className="lptrust">
                        {t.experienceYears > 0 && (
                            <span>
                                <Icon name="award" size={16} /> {t.experienceYears} years coaching
                            </span>
                        )}
                        {t.certifications[0] && (
                            <span>
                                <Icon name="check" size={16} /> {shortCert(t.certifications[0].name)}
                            </span>
                        )}
                        <span>
                            <Icon name="video" size={16} /> Live from anywhere
                        </span>
                    </div>
                </div>
                <div className="lphero-art" aria-hidden>
                    <div className="lpring" />
                    <div className="lpgif">
                        <ExerciseAnim file="02_deadlift" />
                    </div>
                    <div className="lpfloat f1">
                        <span className="livedot" /> Live with {coach}
                    </div>
                    <div className="lpfloat f2">
                        <Icon name="trendup" size={16} /> New best: +5 kg
                    </div>
                    <div className="lpfloat f3">
                        <Icon name="clock" size={16} /> Rest 0:45
                    </div>
                    <div className="lpfig">
                        <Lifter size={84} tone="#fff" />
                    </div>
                </div>
                <button className="lpscroll" onClick={() => go('lp-stats')}>
                    <span>Scroll</span>
                    <span className="lpdown">
                        <Icon name="right" size={18} />
                    </span>
                </button>
            </section>

            {/* Stats */}
            <div className="lpstats" id="lp-stats" data-reveal>
                <div className="lpstat">
                    <b>
                        <Count to={t.experienceYears} suffix="+" />
                    </b>
                    <span>years coaching</span>
                </div>
                <div className="lpstat">
                    <b>
                        <Count to={done.length} />
                    </b>
                    <span>sessions coached on Vinner</span>
                </div>
                <div className="lpstat">
                    <b>
                        <Count to={hours} />
                    </b>
                    <span>hours of live coaching</span>
                </div>
                <div className="lpstat">
                    <b>
                        <Count to={state.library.length} />
                    </b>
                    <span>exercises in the library</span>
                </div>
            </div>

            {/* Training */}
            <section className="lpsec" id="lp-training">
                <Head
                    eyebrow="Training"
                    title="Four ways to get fitter, in one plan"
                    lead={`${coach} mixes strength, conditioning, cross training and mobility into one plan built around your goal. Hover a picture to see it move.`}
                />
                <div className="lpswipe" aria-hidden>
                    Swipe <Icon name="right" size={14} />
                </div>
                <div className="lptrain">
                    {TRAINING.map((x, i) => {
                        const n = state.library.filter((l) => l.category === x.focus).length;
                        return (
                            <article key={x.focus} className="lptcard" data-reveal style={delay(i * 0.08)}>
                                <ExerciseMedia file={x.gif} name={x.title} size={200} play="hover" />
                                <h3>{x.title}</h3>
                                <p>{x.text}</p>
                                {n > 0 && <span className="badge b-acc">{n} exercises</span>}
                            </article>
                        );
                    })}
                </div>
            </section>

            {/* Features */}
            <div className="lpband">
                <section className="lpsec" id="lp-features">
                    <Head eyebrow="What you get" title="Everything a personal coach gives you, online" />
                    <div className="lpfeats">
                        {FEATURES.map((f, i) => (
                            <div key={f.title} className="lpfeat" data-reveal style={delay((i % 3) * 0.08)}>
                                <span className="lpficon">
                                    <Icon name={f.icon} size={24} />
                                </span>
                                <h3>{f.title}</h3>
                                <p>{f.text}</p>
                            </div>
                        ))}
                    </div>
                </section>
            </div>

            {/* How it works */}
            <section className="lpsec" id="lp-how">
                <Head eyebrow="How it works" title="From first message to personal best" />
                <ol className="lpsteps" data-reveal>
                    {STEPS.map((s, i) => (
                        <li key={s.title} style={delay(0.15 + i * 0.15)}>
                            <span className="lpnum num">{i + 1}</span>
                            <h3>{s.title}</h3>
                            <p>{s.text(coach)}</p>
                        </li>
                    ))}
                </ol>
            </section>

            {/* Exercise reel */}
            {reel.length > 0 && (
                <section className="lpmqband" aria-label="Exercise library">
                    <div className="lpsec lpsec-tight">
                        <Head
                            light
                            eyebrow="Exercise library"
                            title="Every exercise shown, not just named"
                            lead="Each exercise in your plan comes with an animated demo, so you always know how to move. Hover one to play it."
                        />
                    </div>
                    <div className="lpmq">
                        <div className="lpmq-track" style={{ animationDuration: `${reel.length * 2.4}s` }}>
                            {[...reel, ...reel].map((l, i) => (
                                <div key={`${l.id}-${i}`} className="lpmq-item" aria-hidden={i >= reel.length}>
                                    <ExerciseMedia file={l.gif} name={l.name} size={124} play="hover" />
                                    <span>{l.name}</span>
                                </div>
                            ))}
                        </div>
                    </div>
                </section>
            )}

            {/* Coach */}
            <section className="lpsec" id="lp-coach">
                <div className="lpcoach">
                    <div className="lpcoachcard" data-reveal>
                        <div className="lpavatar">
                            <span className="lpavring" />
                            <Avatar name={coach} size={124} tone="var(--accent)" />
                        </div>
                        <h3>{coach}</h3>
                        <div className="lpctitle">{t.title}</div>
                        <div className="lpcmeta">{[t.location, t.experienceYears ? `${t.experienceYears} years coaching` : ''].filter(Boolean).join(' · ')}</div>
                        {t.specialties.length > 0 && (
                            <div className="lpchips">
                                {t.specialties.map((s) => (
                                    <span key={s}>{s}</span>
                                ))}
                            </div>
                        )}
                        {t.socials.length > 0 && (
                            <div className="lpsocial">
                                {t.socials.map((s) => (
                                    <a key={s.id} href={s.url} target="_blank" rel="noopener noreferrer">
                                        <Icon name="link" size={14} /> {s.label}
                                    </a>
                                ))}
                            </div>
                        )}
                    </div>
                    <div data-reveal style={delay(0.1)}>
                        <div className="lpeyebrow">Your coach</div>
                        <h2 className="lph2">Meet {coach}</h2>
                        {t.about && <p className="lpabout">{t.about}</p>}
                        {t.history.length > 0 && (
                            <ol className="lptimeline">
                                {t.history.map((h) => (
                                    <li key={h.id}>
                                        <span className="num">{h.period}</span>
                                        <b>{h.title}</b>
                                        {h.detail && <p>{h.detail}</p>}
                                    </li>
                                ))}
                            </ol>
                        )}
                        {t.certifications.length > 0 && (
                            <div className="lpcerts">
                                {t.certifications.map((c) => (
                                    <div key={c.id}>
                                        <Icon name="award" size={20} />
                                        <span>
                                            <b>{c.name}</b>
                                            <small>{[c.issuer, c.year].filter(Boolean).join(' · ')}</small>
                                        </span>
                                    </div>
                                ))}
                            </div>
                        )}
                    </div>
                </div>
            </section>

            {/* Ways to train */}
            <div className="lpband">
                <section className="lpsec" id="lp-ways">
                    <Head eyebrow="Ways to train" title="Pick what suits you" />
                    <div className="lpswipe" aria-hidden>
                        Swipe <Icon name="right" size={14} />
                    </div>
                    <div className="lpways">
                        {WAYS.map((w, i) => (
                            <div key={w.title} className={`lpway${i === 0 ? ' hot' : ''}`} data-reveal style={delay(i * 0.1)}>
                                <span className="lpficon">
                                    <Icon name={w.icon} size={24} />
                                </span>
                                <h3>{w.title}</h3>
                                <p>{w.text}</p>
                                <ul>
                                    {w.points.map((p) => (
                                        <li key={p}>
                                            <Icon name="check" size={16} /> {p}
                                        </li>
                                    ))}
                                </ul>
                            </div>
                        ))}
                    </div>
                </section>
            </div>

            <PlansSection signedIn={signedIn} />

            {/* Benefits */}
            <section className="lpsec">
                <div className="lpbenefits">
                    <div data-reveal>
                        <div className="lpeyebrow">Why Vinner</div>
                        <h2 className="lph2">Coaching that fits your life</h2>
                        <ul className="lpchecks">
                            {BENEFITS.map((b, i) => (
                                <li key={b} style={delay(0.1 + i * 0.06)}>
                                    <span>
                                        <Icon name="check" size={16} />
                                    </span>
                                    {b}
                                </li>
                            ))}
                        </ul>
                    </div>
                    <div className="lpquote" data-reveal style={delay(0.15)}>
                        <WorkoutReel size="min(260px, 100%)" />
                        <q>{quoteOfDay()}</q>
                        <span>Quote of the day</span>
                    </div>
                </div>
            </section>

            {/* FAQ */}
            <div className="lpband">
                <section className="lpsec lpsec-narrow" id="lp-faq">
                    <Head eyebrow="Questions" title="Good to know" />
                    <div className="lpfaq" data-reveal>
                        {FAQ.map((f) => (
                            <details key={f.q}>
                                <summary>
                                    {f.q}
                                    <span className="lpplus" aria-hidden>
                                        <Icon name="plus" size={18} />
                                    </span>
                                </summary>
                                <p>{f.a(coach)}</p>
                            </details>
                        ))}
                    </div>
                </section>
            </div>

            {/* Final call to action */}
            <section className="lpcta">
                <div data-reveal>
                    <h2 className="lph2">{COPY.ctaTitle(coach)}</h2>
                    <p>{COPY.ctaText}</p>
                    <div className="lpctas" style={{ justifyContent: 'center' }}>
                        {contactButton('lpbtn-lg')}
                        {mail && wa && (
                            <a className="btn lpghost lpbtn-lg" href={mail}>
                                <Icon name="mail" size={18} /> Email instead
                            </a>
                        )}
                        <button className="btn lpghost lpbtn-lg" onClick={primary}>
                            {signedIn ? 'Go to my dashboard' : 'Already a client? Sign in'}
                        </button>
                    </div>
                </div>
            </section>

            <section className="lpsec lpsec-narrow lpgetapp">
                <GetTheApp />
            </section>

            <div className={`lpsticky${past ? ' on' : ''}`}>
                {!signedIn && hasPlans ? (
                    <button className="btn primary" onClick={() => go('lp-plans')}>
                        <Icon name="award" size={17} /> See plans
                    </button>
                ) : (
                    contactHref && (
                        <a className="btn primary" href={contactHref} target="_blank" rel="noopener noreferrer">
                            <Icon name={wa ? 'chat' : 'mail'} size={17} /> {wa ? 'WhatsApp' : 'Email'} {coach.split(' ')[0]}
                        </a>
                    )
                )}
                <button className="btn lpghost" onClick={primary}>
                    {signedIn ? <Icon name="grid" size={16} /> : <Icon name="lock" size={15} />} {primaryLabel}
                </button>
            </div>

            <footer className="lpfoot">
                <span className="lpbrand small">
                    <Logo size={22} /> Vinner
                </span>
                <span>
                    © {new Date().getFullYear()} Vinner · Coached by {coach}
                    {t.location ? ` · ${t.location}` : ''}
                </span>
                <button className="btn ghost sm" onClick={primary}>
                    {primaryLabel}
                </button>
            </footer>
        </div>
    );
};
