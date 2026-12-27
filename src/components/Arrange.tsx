// Rearrangeable page sections. In Arrange mode each section gets a bar with a drag handle, up and down
// buttons and Hide; the order and hidden sections are saved on this device.
import { useEffect, useState, type DragEvent, type ReactNode } from 'react';
import { Icon } from '../ui';

export interface Block {
    id: string;
    label: string;
    node: ReactNode;
}
interface Layout {
    order: string[];
    hidden: string[];
    /** When it was last changed (for telling whose layout is newer). */
    at?: number;
}

const load = (key: string): Layout | null => {
    try {
        const v = JSON.parse(window.localStorage.getItem(key) || 'null');
        return v && Array.isArray(v.order) ? { order: v.order, hidden: Array.isArray(v.hidden) ? v.hidden : [], at: typeof v.at === 'number' ? v.at : 0 } : null;
    } catch {
        return null;
    }
};

/** Saved order with any new sections slotted in where the default puts them. */
const merge = (saved: string[], def: string[]) => {
    const out = saved.filter((id) => def.includes(id));
    def.forEach((id, i) => {
        if (out.includes(id)) return;
        const before = def.slice(0, i).reverse().find((x) => out.includes(x));
        out.splice(before ? out.indexOf(before) + 1 : 0, 0, id);
    });
    return out;
};

/** Pass editing and onDone to control Arrange mode from outside; leave them out to get an Arrange button above the sections. */
/**
 * preset: the layout Navin set for this page (clients). A client's own layout wins until Navin changes his again.
 * locked: the client may not rearrange; Navin's layout (or the default) always applies.
 */
export const Arrange = ({
    storageKey,
    blocks,
    editing: ext,
    onDone,
    preset,
    locked = false,
}: {
    storageKey: string;
    blocks: Block[];
    editing?: boolean;
    onDone?: () => void;
    preset?: Layout;
    locked?: boolean;
}) => {
    const [own, setOwn] = useState(false);
    const self = ext === undefined;
    const editing = !locked && (self ? own : !!ext);
    const done = () => (self ? setOwn(false) : onDone?.());
    const def = blocks.map((b) => b.id);
    const pick = (): Layout => {
        const s = locked ? null : load(storageKey);
        const use = s && !(preset?.at && (s.at ?? 0) < preset.at) ? s : preset;
        return use ? { order: merge(use.order, def), hidden: use.hidden ?? [], at: use.at } : { order: def, hidden: [] };
    };
    const [layout, setLayoutRaw] = useState<Layout>(pick);
    const setLayout = (fn: (l: Layout) => Layout) => setLayoutRaw((l) => ({ ...fn(l), at: Date.now() }));
    // Navin changed the layout (or locked it) while this page was open
    useEffect(() => {
        setLayoutRaw(pick());
    }, [preset?.at, locked]);
    const [drag, setDrag] = useState<string | null>(null);
    const [over, setOver] = useState<string | null>(null);
    useEffect(() => {
        if (locked) return;
        try {
            window.localStorage.setItem(storageKey, JSON.stringify(layout));
        } catch {
            /* storage off */
        }
    }, [layout, storageKey]);
    const order = merge(layout.order, def);
    const byId = new Map(blocks.map((b) => [b.id, b]));
    const move = (id: string, to: number) =>
        setLayout((l) => {
            const o = merge(l.order, def).filter((x) => x !== id);
            o.splice(Math.max(0, Math.min(o.length, to)), 0, id);
            return { ...l, order: o };
        });
    const toggle = (id: string) => setLayout((l) => ({ ...l, hidden: l.hidden.includes(id) ? l.hidden.filter((x) => x !== id) : [...l.hidden, id] }));
    const drop = (e: DragEvent, id: string) => {
        e.preventDefault();
        if (drag && drag !== id) move(drag, order.indexOf(id));
        setDrag(null);
        setOver(null);
    };
    const changed = order.join() !== def.join() || layout.hidden.length > 0;

    return (
        <>
            {self && !editing && !locked && (
                <div className="arrtoggle">
                    <button className="btn sm ghost" onClick={() => setOwn(true)}>
                        <Icon name="grid" size={14} /> Arrange page
                    </button>
                </div>
            )}
            {editing && (
                <div className="arrbar" role="status">
                    <Icon name="grid" size={16} />
                    <span>
                        <b>Arrange the page.</b> Drag a section by its handle, or use the arrows. Hidden sections stay hidden until you show them again.
                    </span>
                    {changed && (
                        <button className="btn sm ghost" onClick={() => setLayout(() => (preset ? { order: merge(preset.order, def), hidden: preset.hidden } : { order: def, hidden: [] }))}>
                            Reset
                        </button>
                    )}
                    <button className="btn sm primary" onClick={done}>
                        <Icon name="check" size={14} /> Done
                    </button>
                </div>
            )}
            {order.map((id, i) => {
                const b = byId.get(id);
                if (!b) return null;
                const hidden = layout.hidden.includes(id);
                if (!editing) return hidden ? null : <div key={id} className="arrblk">{b.node}</div>;
                return (
                    <div
                        key={id}
                        className={`arrblk editing${hidden ? ' hidden' : ''}${drag === id ? ' dragging' : ''}${over === id && drag !== id ? ' over' : ''}`}
                        draggable
                        onDragStart={(e) => {
                            setDrag(id);
                            e.dataTransfer.effectAllowed = 'move';
                            e.dataTransfer.setData('text/plain', id);
                        }}
                        onDragEnd={() => {
                            setDrag(null);
                            setOver(null);
                        }}
                        onDragOver={(e) => {
                            e.preventDefault();
                            if (over !== id) setOver(id);
                        }}
                        onDrop={(e) => drop(e, id)}
                    >
                        <div className="arrhead">
                            <span className="arrgrip" aria-hidden>
                                ⋮⋮
                            </span>
                            <b>{b.label}</b>
                            {hidden && <span className="badge b-neutral">Hidden</span>}
                            <span className="arracts">
                                <button className="btn sm ghost" aria-label={`Move ${b.label} up`} disabled={i === 0} onClick={() => move(id, i - 1)}>
                                    <Icon name="trendup" size={14} /> Up
                                </button>
                                <button className="btn sm ghost" aria-label={`Move ${b.label} down`} disabled={i === order.length - 1} onClick={() => move(id, i + 1)}>
                                    <Icon name="trenddown" size={14} /> Down
                                </button>
                                <button className="btn sm" onClick={() => toggle(id)}>
                                    <Icon name={hidden ? 'eye' : 'eyeoff'} size={14} /> {hidden ? 'Show' : 'Hide'}
                                </button>
                            </span>
                        </div>
                        {!hidden && <div className="arrbody">{b.node}</div>}
                    </div>
                );
            })}
        </>
    );
};

export const arrangeCss = `
.arrblk{min-width:0}
.arrtoggle{position:relative;z-index:1;display:flex;justify-content:flex-end;margin:-4px 0 8px}
.arrtoggle .btn{height:30px;padding:0 10px;font-size:13px}
.arrtoggle .btn{color:var(--muted)}
.arrtoggle .btn:hover{color:var(--accent)}
.arrbar{position:sticky;top:8px;z-index:20;display:flex;align-items:center;gap:10px;flex-wrap:wrap;padding:10px 14px;border-radius:14px;background:var(--night);color:#E6EDF3;font-size:13.5px;box-shadow:0 14px 30px -14px rgba(0,0,0,.55);animation:rise .25s}
.arrbar>span{flex:1;min-width:200px}
.arrbar b{color:#fff}
.arrbar svg{color:var(--energy)}
.arrbar .btn.ghost{color:#C9D1D9}
.arrblk.editing{border:2px dashed var(--line);border-radius:18px;padding:8px;background:var(--bg);cursor:grab;transition:border-color .15s,opacity .15s,transform .15s}
.arrblk.editing:hover{border-color:rgba(var(--accent-rgb),.5)}
.arrblk.editing.over{border-color:var(--accent);border-style:solid;transform:scale(1.005)}
.arrblk.editing.dragging{opacity:.4}
.arrblk.editing.hidden{opacity:.65}
.arrhead{display:flex;align-items:center;gap:10px;flex-wrap:wrap;padding:4px 6px 8px}
.arrhead b{font-size:14px}
.arrgrip{font-size:15px;letter-spacing:-3px;color:var(--muted);cursor:grab;user-select:none;padding:0 4px}
.arracts{display:flex;gap:4px;margin-left:auto}
.arrbody{pointer-events:none;max-height:340px;overflow:hidden;border-radius:12px;-webkit-mask-image:linear-gradient(#000 70%,transparent);mask-image:linear-gradient(#000 70%,transparent)}
.arrbody .section{padding:0;border:0}
@media (max-width:640px){.arracts{width:100%;margin-left:0}.arracts .btn{flex:1}}
`;
