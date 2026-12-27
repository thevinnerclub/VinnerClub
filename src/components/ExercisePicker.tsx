// Searchable dropdown over the exercise library. Type to filter by name, muscle, equipment or
// category; arrow keys and Enter to add; it stays open so several exercises can be added in a row.
import { useId, useMemo, useState, type KeyboardEvent } from 'react';
import { equipmentGroup, type LibraryExercise } from '../exerciseLibrary';
import { ExerciseMedia } from '../exerciseMedia';
import { Icon } from '../ui';

const rank = (l: LibraryExercise, n: string) => {
    const name = l.name.toLowerCase();
    return !n || name.startsWith(n) ? 0 : name.includes(n) ? 1 : 2;
};

export const ExercisePicker = ({
    library,
    onPick,
    onCreate,
    added = [],
    label = 'Add exercise',
}: {
    library: LibraryExercise[];
    onPick: (l: LibraryExercise) => void;
    /** When set, a search with no exact match offers to add it to the library. */
    onCreate?: (name: string) => void;
    /** Library ids already in the list, marked as Added. */
    added?: Array<string | undefined>;
    label?: string;
}) => {
    const id = useId();
    const [q, setQ] = useState('');
    const [open, setOpen] = useState(false);
    const [active, setActive] = useState(0);
    const needle = q.trim().toLowerCase();

    const matches = useMemo(
        () =>
            library
                .filter((l) => !needle || [l.name, l.muscles, l.equipment, l.category, equipmentGroup(l.equipment)].some((v) => v.toLowerCase().includes(needle)))
                .sort((a, b) => rank(a, needle) - rank(b, needle) || a.name.localeCompare(b.name))
                .slice(0, 60),
        [library, needle],
    );
    const canCreate = !!onCreate && needle.length > 1 && !library.some((l) => l.name.toLowerCase() === needle);
    const total = matches.length + (canCreate ? 1 : 0);
    const cur = Math.min(active, Math.max(0, total - 1));
    const addedSet = new Set(added.filter(Boolean));

    const choose = (i: number) => {
        if (i < matches.length) onPick(matches[i]);
        else if (canCreate) onCreate?.(q.trim());
        else return;
        setQ('');
        setActive(0);
    };

    const onKey = (e: KeyboardEvent<HTMLInputElement>) => {
        if (e.key === 'ArrowDown') {
            e.preventDefault();
            setOpen(true);
            setActive(total ? (cur + 1) % total : 0);
        } else if (e.key === 'ArrowUp') {
            e.preventDefault();
            setOpen(true);
            setActive(total ? (cur - 1 + total) % total : 0);
        } else if (e.key === 'Enter') {
            if (open && total) {
                e.preventDefault();
                choose(cur);
            }
        } else if (e.key === 'Escape') setOpen(false);
    };

    const opt = (i: number) => ({
        id: `${id}-o${i}`,
        role: 'option' as const,
        'aria-selected': i === cur,
        className: 'pickeropt',
        onMouseDown: (e: React.MouseEvent) => e.preventDefault(), // keep focus in the search box
        onMouseEnter: () => setActive(i),
        onClick: () => choose(i),
    });

    return (
        <div className="field">
            <label htmlFor={`${id}-in`}>{label}</label>
            <div className="picker">
                <span className="pickericon" aria-hidden>
                    <Icon name="search" size={16} />
                </span>
                <input
                    id={`${id}-in`}
                    className="input"
                    style={{ paddingLeft: 32 }}
                    role="combobox"
                    aria-expanded={open}
                    aria-controls={`${id}-list`}
                    aria-autocomplete="list"
                    aria-activedescendant={open && total ? `${id}-o${cur}` : undefined}
                    autoComplete="off"
                    value={q}
                    placeholder="Search by name, muscle or equipment"
                    onChange={(e) => {
                        setQ(e.target.value);
                        setOpen(true);
                        setActive(0);
                    }}
                    onFocus={() => setOpen(true)}
                    onBlur={() => setOpen(false)}
                    onKeyDown={onKey}
                />
                {open && (
                    <ul id={`${id}-list`} role="listbox" className="pickerlist" aria-label="Exercises">
                        {matches.map((l, i) => (
                            <li key={l.id} {...opt(i)}>
                                <ExerciseMedia file={l.gif} name={l.name} size={40} play={i === cur ? 'always' : 'never'} />
                                <span style={{ minWidth: 0, flex: 1 }}>
                                    <b>{l.name}</b>
                                    <small>{[l.muscles, l.equipment].filter(Boolean).join(' · ') || 'No details yet'}</small>
                                </span>
                                <span className="row" style={{ gap: 6, flexWrap: 'nowrap' }}>
                                    {addedSet.has(l.id) && <span className="badge b-good">Added</span>}
                                    <span className="badge b-neutral">{l.category}</span>
                                </span>
                            </li>
                        ))}
                        {canCreate && (
                            <li {...opt(matches.length)}>
                                <span className="row" style={{ gap: 6 }}>
                                    <Icon name="plus" size={14} /> Add "{q.trim()}" to the library
                                </span>
                            </li>
                        )}
                        {!total && <li className="pickerempty">No exercises match "{q.trim()}".</li>}
                    </ul>
                )}
            </div>
        </div>
    );
};
