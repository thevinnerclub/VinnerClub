// A small map with no extra packages: OpenStreetMap tiles, drag to move, scroll, pinch or +/- to zoom,
// arrow keys to pan. Pins can show a photo or initials; pins close together are grouped into a bubble
// with a count. Lines join linked clients. Map data © OpenStreetMap contributors (shown on the map).
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Icon } from '../ui';

const TILE = 256;
const MIN_Z = 3;
const MAX_Z = 19;
const clampLat = (l: number) => Math.max(-85, Math.min(85, l));
export const project = (lat: number, lng: number, z: number) => {
    const s = TILE * 2 ** z;
    const sin = Math.sin((clampLat(lat) * Math.PI) / 180);
    return { x: ((lng + 180) / 360) * s, y: (0.5 - Math.log((1 + sin) / (1 - sin)) / (4 * Math.PI)) * s };
};
export const unproject = (x: number, y: number, z: number) => {
    const s = TILE * 2 ** z;
    const n = Math.PI - (2 * Math.PI * y) / s;
    return { lat: (180 / Math.PI) * Math.atan(Math.sinh(n)), lng: (x / s) * 360 - 180 };
};

export interface MapPoint {
    id: string;
    lat: number;
    lng: number;
    label: string;
    initials?: string;
    photo?: string;
    /** Pin colour. */
    tone?: string;
}
interface View {
    lat: number;
    lng: number;
    z: number;
}
const INDIA: View = { lat: 22.5, lng: 79.5, z: 4 };

/** The closest view that shows all the points. */
export const fitView = (pts: Array<{ lat: number; lng: number }>, w: number, h: number, maxZ = 15): View => {
    if (!pts.length) return { ...INDIA, z: w < 520 ? 3 : 4 };
    if (pts.length === 1) return { lat: pts[0].lat, lng: pts[0].lng, z: Math.min(13, maxZ) };
    for (let z = maxZ; z >= MIN_Z; z--) {
        const ps = pts.map((p) => project(p.lat, p.lng, z));
        const xs = ps.map((p) => p.x);
        const ys = ps.map((p) => p.y);
        const minX = Math.min(...xs);
        const maxX = Math.max(...xs);
        const minY = Math.min(...ys);
        const maxY = Math.max(...ys);
        if (maxX - minX <= w - 100 && maxY - minY <= h - 110) {
            const c = unproject((minX + maxX) / 2, (minY + maxY) / 2, z);
            return { ...c, z };
        }
    }
    return { ...INDIA, z: MIN_Z };
};

export const GeoMap = ({
    points,
    lines = [],
    selected = null,
    onSelect,
    onPick,
    height = 420,
    fitKey = 'all',
    focus = null,
    label = 'Map',
    children,
    start = null,
    crosshair = false,
    onViewChange,
}: {
    points: MapPoint[];
    lines?: Array<[string, string]>;
    selected?: string | null;
    onSelect?: (id: string | null) => void;
    /** Tap on the map itself (not on a pin): for placing a pin. */
    onPick?: (p: { lat: number; lng: number }) => void;
    height?: number | string;
    /** Change it to fit the map to all points again. */
    fitKey?: string;
    /** Zoom to these points (change key to repeat). */
    focus?: { ids: string[]; key: number } | null;
    label?: string;
    children?: ReactNode;
    /** Open here instead of fitting the points (applied again whenever fitKey changes). */
    start?: { lat: number; lng: number; z: number } | null;
    /** Pin-the-spot mode: a pin fixed in the middle; move the map under it, or tap to bring a spot to the middle. */
    crosshair?: boolean;
    /** The middle of the map, whenever the map moves. */
    onViewChange?: (v: { lat: number; lng: number; z: number }) => void;
}) => {
    const box = useRef<HTMLDivElement>(null);
    const [size, setSize] = useState({ w: 0, h: 0 });
    const sizeRef = useRef(size);
    sizeRef.current = size;
    const [view, setView] = useState<View>(INDIA);
    const viewRef = useRef(view);
    viewRef.current = view;

    useLayoutEffect(() => {
        const el = box.current;
        if (!el) return;
        const f = () => setSize({ w: el.clientWidth, h: el.clientHeight });
        f();
        const ro = new ResizeObserver(f);
        ro.observe(el);
        return () => ro.disconnect();
    }, []);

    const fitTo = useCallback((pts: Array<{ lat: number; lng: number }>, maxZ = 15) => {
        const { w, h } = sizeRef.current;
        if (w) setView(fitView(pts, w, h, maxZ));
    }, []);
    const fitted = useRef('');
    useEffect(() => {
        if (!size.w || fitted.current === fitKey) return;
        fitted.current = fitKey;
        if (start) setView({ lat: start.lat, lng: start.lng, z: Math.max(MIN_Z, Math.min(MAX_Z, start.z)) });
        else fitTo(points);
    }, [size.w, fitKey, fitTo, points, start]);
    useEffect(() => {
        onViewChange?.(view);
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [view.lat, view.lng, view.z]);
    useEffect(() => {
        if (!focus) return;
        const pts = points.filter((p) => focus.ids.includes(p.id));
        if (pts.length) fitTo(pts, 14);
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [focus?.key]);

    const c = project(view.lat, view.lng, view.z);
    const toScreen = (lat: number, lng: number) => {
        const p = project(lat, lng, view.z);
        return { x: p.x - c.x + size.w / 2, y: p.y - c.y + size.h / 2 };
    };

    // Bring a pin chosen elsewhere (the side list) into view
    useEffect(() => {
        const p = points.find((x) => x.id === selected);
        if (!p || !size.w) return;
        const v = viewRef.current;
        const cc = project(v.lat, v.lng, v.z);
        const s = project(p.lat, p.lng, v.z);
        const x = s.x - cc.x + size.w / 2;
        const y = s.y - cc.y + size.h / 2;
        if (x < 40 || y < 60 || x > size.w - 40 || y > size.h - 20) setView({ lat: p.lat, lng: p.lng, z: Math.max(v.z, 11) });
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [selected]);

    const zoomAt = useCallback((sx: number, sy: number, dz: number) => {
        setView((v) => {
            const z2 = Math.max(MIN_Z, Math.min(MAX_Z, v.z + dz));
            if (z2 === v.z) return v;
            const { w, h } = sizeRef.current;
            const cc = project(v.lat, v.lng, v.z);
            const o = { x: sx - w / 2, y: sy - h / 2 };
            const p = unproject(cc.x + o.x, cc.y + o.y, v.z);
            const c2 = project(p.lat, p.lng, z2);
            const r = unproject(c2.x - o.x, c2.y - o.y, z2);
            return { lat: r.lat, lng: r.lng, z: z2 };
        });
    }, []);
    const panBy = useCallback((dx: number, dy: number) => {
        setView((v) => {
            const cc = project(v.lat, v.lng, v.z);
            return { ...unproject(cc.x + dx, cc.y + dy, v.z), z: v.z };
        });
    }, []);

    // Scroll to zoom (needs a non-passive listener to stop the page scrolling)
    useEffect(() => {
        const el = box.current;
        if (!el) return;
        let acc = 0;
        const f = (e: WheelEvent) => {
            e.preventDefault();
            acc += e.deltaY * (e.deltaMode === 1 ? 40 : 1);
            const r = el.getBoundingClientRect();
            if (acc <= -90) {
                acc = 0;
                zoomAt(e.clientX - r.left, e.clientY - r.top, 1);
            } else if (acc >= 90) {
                acc = 0;
                zoomAt(e.clientX - r.left, e.clientY - r.top, -1);
            }
        };
        el.addEventListener('wheel', f, { passive: false });
        return () => el.removeEventListener('wheel', f);
    }, [zoomAt]);

    // Drag and pinch
    const pointers = useRef(new Map<number, { x: number; y: number }>());
    const drag = useRef<{ sx: number; sy: number; cx: number; cy: number; z: number; moved: boolean } | null>(null);
    const pinch = useRef<{ d: number } | null>(null);
    const local = (e: { clientX: number; clientY: number }) => {
        const r = box.current!.getBoundingClientRect();
        return { x: e.clientX - r.left, y: e.clientY - r.top };
    };
    const onDown = (e: React.PointerEvent) => {
        if ((e.target as HTMLElement).closest('button,a')) return;
        box.current?.setPointerCapture(e.pointerId);
        pointers.current.set(e.pointerId, local(e));
        if (pointers.current.size === 1) {
            const v = viewRef.current;
            const cc = project(v.lat, v.lng, v.z);
            drag.current = { sx: e.clientX, sy: e.clientY, cx: cc.x, cy: cc.y, z: v.z, moved: false };
        } else if (pointers.current.size === 2) {
            const [a, b] = [...pointers.current.values()];
            pinch.current = { d: Math.hypot(a.x - b.x, a.y - b.y) };
            if (drag.current) drag.current.moved = true;
        }
    };
    const onMove = (e: React.PointerEvent) => {
        if (!pointers.current.has(e.pointerId)) return;
        pointers.current.set(e.pointerId, local(e));
        if (pointers.current.size === 2 && pinch.current) {
            const [a, b] = [...pointers.current.values()];
            const d = Math.hypot(a.x - b.x, a.y - b.y);
            const r = d / pinch.current.d;
            if (r > 1.5 || r < 0.66) {
                zoomAt((a.x + b.x) / 2, (a.y + b.y) / 2, r > 1 ? 1 : -1);
                pinch.current.d = d;
                drag.current = null;
            }
            return;
        }
        const g = drag.current;
        if (!g || g.z !== viewRef.current.z) return;
        const dx = e.clientX - g.sx;
        const dy = e.clientY - g.sy;
        if (Math.abs(dx) + Math.abs(dy) > 4) g.moved = true;
        if (g.moved) setView({ ...unproject(g.cx - dx, g.cy - dy, g.z), z: g.z });
    };
    const onUp = (e: React.PointerEvent) => {
        if (!pointers.current.has(e.pointerId)) return;
        pointers.current.delete(e.pointerId);
        const g = drag.current;
        if (pointers.current.size === 0) {
            if (g && !g.moved) {
                if (crosshair) {
                    // tap: bring that spot under the pin
                    const p = local(e);
                    const v = viewRef.current;
                    const cc = project(v.lat, v.lng, v.z);
                    setView({ ...unproject(cc.x + p.x - sizeRef.current.w / 2, cc.y + p.y - sizeRef.current.h / 2, v.z), z: v.z });
                } else if (onPick) {
                    const p = local(e);
                    const v = viewRef.current;
                    const cc = project(v.lat, v.lng, v.z);
                    onPick(unproject(cc.x + p.x - sizeRef.current.w / 2, cc.y + p.y - sizeRef.current.h / 2, v.z));
                } else onSelect?.(null);
            }
            drag.current = null;
        }
        if (pointers.current.size < 2) pinch.current = null;
    };
    const onKey = (e: React.KeyboardEvent) => {
        const k = e.key;
        if (k === 'ArrowLeft') panBy(-90, 0);
        else if (k === 'ArrowRight') panBy(90, 0);
        else if (k === 'ArrowUp') panBy(0, -90);
        else if (k === 'ArrowDown') panBy(0, 90);
        else if (k === '+' || k === '=') zoomAt(size.w / 2, size.h / 2, 1);
        else if (k === '-' || k === '_') zoomAt(size.w / 2, size.h / 2, -1);
        else if (k === 'Escape') onSelect?.(null);
        else return;
        e.preventDefault();
    };

    // Tiles on screen
    const tiles = useMemo(() => {
        if (!size.w) return [];
        const n = 2 ** view.z;
        const left = c.x - size.w / 2;
        const top = c.y - size.h / 2;
        const out: Array<{ key: string; src: string; x: number; y: number }> = [];
        for (let tx = Math.floor(left / TILE); tx <= Math.floor((left + size.w) / TILE); tx++)
            for (let ty = Math.max(0, Math.floor(top / TILE)); ty <= Math.min(n - 1, Math.floor((top + size.h) / TILE)); ty++) {
                const wx = ((tx % n) + n) % n;
                out.push({ key: `${view.z}/${tx}/${ty}`, src: `https://tile.openstreetmap.org/${view.z}/${wx}/${ty}.png`, x: tx * TILE - left, y: ty * TILE - top });
            }
        return out;
    }, [c.x, c.y, size.w, size.h, view.z]);

    // Pins, with close ones grouped (the selected pin always stands alone)
    const groups = useMemo(() => {
        const out: Array<{ x: number; y: number; items: MapPoint[] }> = [];
        for (const p of points) {
            const s = toScreen(p.lat, p.lng);
            if (s.x < -60 || s.y < -60 || s.x > size.w + 60 || s.y > size.h + 80) continue;
            const g = p.id === selected ? undefined : out.find((o) => !o.items.some((i) => i.id === selected) && Math.hypot(o.x - s.x, o.y - s.y) < 44);
            if (g) g.items.push(p);
            else out.push({ x: s.x, y: s.y, items: [p] });
        }
        return out;
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [points, selected, view, size.w, size.h]);
    const sel = points.find((p) => p.id === selected);
    const selAt = sel ? toScreen(sel.lat, sel.lng) : null;
    const byId = new Map(points.map((p) => [p.id, p]));

    return (
        <div
            ref={box}
            className={`gm${onPick ? ' pick' : ''}`}
            style={{ height }}
            tabIndex={0}
            role="application"
            aria-label={`${label}. Drag to move, scroll or use plus and minus to zoom, arrow keys to pan.`}
            onPointerDown={onDown}
            onPointerMove={onMove}
            onPointerUp={onUp}
            onPointerCancel={onUp}
            onKeyDown={onKey}
        >
            <div className="gmtiles" aria-hidden>
                {tiles.map((t) => (
                    <img key={t.key} src={t.src} alt="" draggable={false} decoding="async" style={{ left: t.x, top: t.y }} />
                ))}
            </div>
            {lines.length > 0 && size.w > 0 && (
                <svg className="gmlines" width={size.w} height={size.h} aria-hidden>
                    {lines.map(([a, b]) => {
                        const pa = byId.get(a);
                        const pb = byId.get(b);
                        if (!pa || !pb) return null;
                        const sa = toScreen(pa.lat, pa.lng);
                        const sb = toScreen(pb.lat, pb.lng);
                        return <line key={`${a}-${b}`} x1={sa.x} y1={sa.y - 20} x2={sb.x} y2={sb.y - 20} />;
                    })}
                </svg>
            )}
            {groups.map((g) =>
                g.items.length > 1 ? (
                    <button
                        type="button"
                        key={g.items.map((i) => i.id).join(',')}
                        className="gmclu"
                        style={{ left: g.x, top: g.y }}
                        aria-label={`${g.items.length} clients here: ${g.items.map((i) => i.label).join(', ')}. Zoom in`}
                        title={g.items.map((i) => i.label).join(', ')}
                        onClick={() => (view.z >= 15 ? onSelect?.(g.items[0].id) : fitTo(g.items, 17))}
                    >
                        {g.items.length}
                    </button>
                ) : (
                    <button
                        type="button"
                        key={g.items[0].id}
                        className={`gmpin${g.items[0].id === selected ? ' on' : ''}`}
                        style={{ left: g.x, top: g.y, ['--tone' as string]: g.items[0].tone ?? 'var(--accent)' }}
                        aria-label={g.items[0].label}
                        aria-pressed={g.items[0].id === selected}
                        title={g.items[0].label}
                        onClick={() => onSelect?.(g.items[0].id === selected ? null : g.items[0].id)}
                    >
                        <span className="gmhead">{g.items[0].photo ? <img src={g.items[0].photo} alt="" /> : g.items[0].initials ?? ''}</span>
                    </button>
                ),
            )}
            {sel && selAt && !onPick && (
                <span className="gmlabel" style={{ left: selAt.x, top: selAt.y }} aria-hidden>
                    {sel.label}
                </span>
            )}
            <div className="gmctl">
                <button type="button" aria-label="Zoom in" onClick={() => zoomAt(size.w / 2, size.h / 2, 1)}>
                    <Icon name="plus" size={16} />
                </button>
                <button type="button" aria-label="Zoom out" onClick={() => zoomAt(size.w / 2, size.h / 2, -1)}>
                    <span style={{ fontSize: 20, lineHeight: 1, fontWeight: 700 }}>−</span>
                </button>
                <button type="button" aria-label="Show everyone" title="Show everyone" onClick={() => fitTo(points)}>
                    <Icon name="expand" size={15} />
                </button>
            </div>
            {crosshair && (
                <span className="gmcross" aria-hidden>
                    <span className="gmhead" />
                    <i />
                </span>
            )}
            {children}
            <a className="gmattr" href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer">
                © OpenStreetMap
            </a>
        </div>
    );
};

export const mapCss = `
.gm{position:relative;overflow:hidden;border-radius:16px;background:#E3E8EA;touch-action:none;user-select:none;-webkit-user-select:none;cursor:grab;outline:none;border:1px solid var(--line)}
.gm:active{cursor:grabbing}
.gm.pick{cursor:crosshair}
.gm:focus-visible{box-shadow:0 0 0 3px rgba(var(--accent-rgb),.35)}
.gmtiles img{position:absolute;width:256px;height:256px;max-width:none;pointer-events:none}
.gmlines{position:absolute;inset:0;pointer-events:none}
.gmlines line{stroke:var(--energy,#C2410C);stroke-width:2.5;stroke-dasharray:6 5;stroke-linecap:round;opacity:.85}
.gmpin{position:absolute;transform:translate(-50%,-100%);width:38px;height:48px;padding:0;border:0;background:none;cursor:pointer;z-index:2;filter:drop-shadow(0 3px 4px rgba(0,0,0,.28))}
.gmpin::after{content:"";position:absolute;left:50%;bottom:2px;width:12px;height:12px;background:var(--tone);transform:translateX(-50%) rotate(45deg);border-right:3px solid #fff;border-bottom:3px solid #fff}
.gmhead{position:absolute;left:1px;top:0;width:36px;height:36px;border-radius:50%;background:var(--tone);border:3px solid #fff;color:#fff;font-weight:800;font-size:13px;display:grid;place-items:center;overflow:hidden;z-index:1;transition:transform .15s}
.gmhead img{width:100%;height:100%;object-fit:cover}
.gmpin:hover .gmhead{transform:scale(1.08)}
.gmpin.on{z-index:4}
.gmpin.on .gmhead{transform:scale(1.22);box-shadow:0 0 0 4px rgba(var(--energy-rgb,194,65,12),.45)}
.gmclu{position:absolute;transform:translate(-50%,-50%);min-width:40px;height:40px;padding:0 8px;border-radius:99px;background:var(--night,#14181C);color:#fff;border:3px solid #fff;font:inherit;font-weight:800;font-size:15px;cursor:pointer;z-index:3;box-shadow:0 0 0 6px rgba(20,24,28,.18),0 4px 10px rgba(0,0,0,.25)}
.gmclu:hover{transform:translate(-50%,-50%) scale(1.06)}
.gmlabel{position:absolute;transform:translate(-50%,calc(-100% - 58px));background:#fff;color:#14181C;padding:4px 10px;border-radius:9px;font-size:12.5px;font-weight:700;white-space:nowrap;box-shadow:0 4px 14px rgba(0,0,0,.2);pointer-events:none;z-index:6}
.gmctl{position:absolute;top:10px;right:10px;display:flex;flex-direction:column;gap:6px;z-index:5}
.gmctl button{width:36px;height:36px;border-radius:10px;border:1px solid rgba(0,0,0,.12);background:#fff;color:#14181C;display:grid;place-items:center;cursor:pointer;box-shadow:0 2px 6px rgba(0,0,0,.15)}
.linkbtn{border:0;background:none;padding:0;font:inherit;color:var(--accent);font-weight:600;cursor:pointer}
.gmcross{position:absolute;left:50%;top:50%;width:38px;height:48px;transform:translate(-50%,-100%);pointer-events:none;z-index:6;filter:drop-shadow(0 4px 5px rgba(0,0,0,.35));--tone:var(--energy,#C2410C)}
.gmcross::after{content:"";position:absolute;left:50%;bottom:2px;width:12px;height:12px;background:var(--tone);transform:translateX(-50%) rotate(45deg);border-right:3px solid #fff;border-bottom:3px solid #fff}
.gmcross .gmhead{background:var(--tone)}
.gmcross i{position:absolute;left:50%;bottom:-5px;width:10px;height:10px;margin-left:-5px;border-radius:50%;background:rgba(0,0,0,.35);box-shadow:0 0 0 3px rgba(255,255,255,.7)}
.gmattr{position:absolute;right:4px;bottom:4px;z-index:5;font-size:10.5px;background:rgba(255,255,255,.85);color:#333;padding:1px 6px;border-radius:5px;text-decoration:none}
`;
