// Number box with big minus and plus buttons, for logging sets with one thumb.
import { buzz } from '../mobile';

const round = (v: number) => Math.round(v * 100) / 100;
export const kgStep = (kg: number) => (kg >= 20 ? 2.5 : 1);
export const valueStep = (unit: 'reps' | 'sec' | 'm') => (unit === 'reps' ? 1 : unit === 'sec' ? 5 : 10);

export const Stepper = ({
    value,
    onChange,
    step,
    label,
    decimal = false,
}: {
    value: number;
    onChange: (v: number) => void;
    step: number;
    label: string;
    decimal?: boolean;
}) => {
    const set = (v: number) => onChange(Math.max(0, round(v)));
    return (
        <div className="stepper">
            <button
                type="button"
                tabIndex={-1}
                aria-label={`Less: ${label}`}
                disabled={value <= 0}
                onClick={() => {
                    buzz(6);
                    set(value - step);
                }}
            >
                −
            </button>
            <input
                className="input num"
                type="number"
                inputMode={decimal ? 'decimal' : 'numeric'}
                min={0}
                step={step}
                aria-label={label}
                placeholder="0"
                value={value || ''}
                onFocus={(e) => e.target.select()}
                onChange={(e) => set(Number(e.target.value.replace(',', '.')) || 0)}
            />
            <button
                type="button"
                tabIndex={-1}
                aria-label={`More: ${label}`}
                onClick={() => {
                    buzz(6);
                    set(value + step);
                }}
            >
                +
            </button>
        </div>
    );
};
