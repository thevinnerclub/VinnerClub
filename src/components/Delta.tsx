// Small "+12% vs Nov 2026" trend badge for number tiles.
import { Icon } from '../ui';

export const Delta = ({
    now,
    prev,
    label,
    invert = false,
    points = false,
}: {
    now: number;
    prev: number;
    label: string;
    /** Lower is better (expenses). */
    invert?: boolean;
    /** Show the change in points (for percentages) instead of percent. */
    points?: boolean;
}) => {
    if (!Number.isFinite(now) || !Number.isFinite(prev) || (!points && prev === 0)) return null;
    const d = now - prev;
    const amount = points ? Math.round(d) : Math.round((d / Math.abs(prev)) * 100);
    if (amount === 0)
        return (
            <span className="delta flat">
                No change <small>{label}</small>
            </span>
        );
    const good = invert ? d < 0 : d > 0;
    return (
        <span className={`delta ${good ? 'up' : 'down'}`}>
            <Icon name={d > 0 ? 'trendup' : 'trenddown'} size={13} />
            {amount > 0 ? '+' : ''}
            {amount}
            {points ? ' pts' : '%'} <small>{label}</small>
        </span>
    );
};
