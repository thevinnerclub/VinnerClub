// Training streak card (client home, progress pages) and a small badge for client lists.
import type { CSSProperties } from 'react';
import { Count } from '../landing/motion';
import { MILESTONES, nextMilestone, streakFor } from '../streak';
import { useStore } from '../store';
import { Icon } from '../ui';

const FULL = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];

const Flame = ({ lit }: { lit: boolean }) => (
    <svg className={`sflame${lit ? ' lit' : ''}`} viewBox="0 0 48 60" width="56" height="70" aria-hidden>
        <path className="outer" d="M24 2c4 10 18 17 18 33a18 18 0 0 1-36 0c0-8 4-13 8-17 1 6 4 9 7 10-2-10 0-18 3-26z" />
        <path className="inner" d="M24 26c2 6 9 9 9 17a9 9 0 0 1-18 0c0-4 2-6 4-8 1 3 2 4 4 5-1-5 0-10 1-14z" />
    </svg>
);

export const StreakCard = ({ clientId }: { clientId: string }) => {
    const { state, role } = useStore();
    const client = state.clients.find((c) => c.id === clientId);
    if (!client) return null;
    const k = streakFor(state, clientId);
    const mine = role.kind === 'client';
    const first = client.name.split(' ')[0];
    const whose = mine ? 'your' : `${first}'s`;
    const Whose = mine ? 'Your' : `${first}'s`;
    const need = Math.max(0, k.goal - k.thisWeek);
    const nm = nextMilestone(k.weeks);
    const msg =
        need === 0
            ? `Weekly goal hit. ${Whose} ${k.weeks}-week streak is safe.`
            : k.reachable
              ? `${need} more training ${need === 1 ? 'day' : 'days'} this week to ${k.weeks ? `keep ${whose} ${k.weeks}-week streak going` : 'start a streak'}.`
              : k.weeks
                ? `This week's goal is out of reach, so ${whose} streak restarts on Monday. Every session still counts.`
                : 'A fresh week starts on Monday. Every session counts.';

    return (
        <section className={`streak${k.weeks ? ' lit' : ''}`} aria-label={`${Whose} training streak`}>
            <div className="streakhero">
                <Flame lit={k.weeks > 0} />
                <div className="streaknum">
                    <div className="streakn">
                        <Count to={k.weeks} />
                    </div>
                    <div className="streakl">week streak</div>
                </div>
            </div>
            <div style={{ minWidth: 0 }}>
                <div className="streakhead">
                    <h3>{mine ? 'Your training streak' : `${first}'s training streak`}</h3>
                    <span className="streakgoal">
                        Goal: {k.goal} training {k.goal === 1 ? 'day' : 'days'} a week
                    </span>
                </div>
                <div className="sweek" role="list">
                    {k.week.map((d, i) => (
                        <span
                            key={d.key}
                            role="listitem"
                            aria-label={`${FULL[i]}${d.today ? ' (today)' : ''}: ${d.trained ? 'trained' : d.planned ? 'session booked' : d.future ? 'coming up' : 'rest day'}`}
                            className={['sday', d.trained && 'on', d.today && 'today', d.planned && !d.trained && 'planned', d.future && 'future'].filter(Boolean).join(' ')}
                            style={{ '--i': i } as CSSProperties}
                        >
                            <i>{d.trained ? <Icon name="check" size={15} /> : d.planned ? <b /> : null}</i>
                            <small>{d.label}</small>
                        </span>
                    ))}
                </div>
                <div className="sprog">
                    <span className="logbar">
                        <i style={{ width: `${Math.min(100, Math.round((k.thisWeek / k.goal) * 100))}%` }} />
                    </span>
                    <span>
                        {k.thisWeek} of {k.goal} this week
                    </span>
                </div>
                <p className={`smsg${need === 0 ? ' good' : ''}`}>{msg}</p>
                <div className="sstats">
                    <span>
                        Best <b>{k.bestWeeks} {k.bestWeeks === 1 ? 'week' : 'weeks'}</b>
                    </span>
                    <span>
                        <b>{k.days}</b> {k.days === 1 ? 'day' : 'days'} in a row
                    </span>
                    {nm && (
                        <span>
                            <b>{nm.weeks - k.weeks}</b> {nm.weeks - k.weeks === 1 ? 'week' : 'weeks'} to the {nm.label} badge
                        </span>
                    )}
                </div>
                <div className="sbadges">
                    {MILESTONES.map((m) => (
                        <span key={m.weeks} className={`sbadge${k.bestWeeks >= m.weeks ? ' got' : nm?.weeks === m.weeks ? ' next' : ''}`}>
                            <Icon name={k.bestWeeks >= m.weeks ? 'award' : 'lock'} size={12} /> {m.label}
                        </span>
                    ))}
                </div>
            </div>
        </section>
    );
};

export const StreakMini = ({ clientId }: { clientId: string }) => {
    const { state } = useStore();
    const k = streakFor(state, clientId);
    return k.weeks >= 2 ? (
        <span className="streakmini" title={`${k.weeks}-week streak`}>
            <Icon name="flame" size={12} /> {k.weeks} wk
        </span>
    ) : null;
};
