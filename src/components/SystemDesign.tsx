// Settings > System design (technical admin only): the architecture as one picture, with a live status dot per
// service, labelled arrows, short captions, a legend and the key flows. Everything is drawn from the lists in
// architectureData.ts (no external service). Statuses come from GET /api/system/architecture (tech only, no secrets).
import { useCallback, useEffect, useId, useRef, useState } from 'react';
import { ApiError, request } from '../cloud/api';
import { useStore } from '../store';
import { Icon } from '../ui';
import { BusyButton, InlineLoading } from './Busy';
import { CANVAS, EDGES, FLOWS, KINDS, NODES, NODE_H, NODE_W, STATE_LABEL, ZONES, type Edge, type Node, type State } from './architectureData';

interface Status {
    state: State;
    detail: string;
}
interface Res {
    at: string;
    services: Record<string, Status>;
}
interface Rect {
    x: number;
    y: number;
    w: number;
    h: number;
}
type Pt = [number, number];
const rectOf = (id: string): Rect => {
    const n = NODES.find((x) => x.id === id);
    if (n) return { x: n.x, y: n.y, w: NODE_W, h: NODE_H };
    const z = ZONES.find((x) => x.id === id);
    return z ? { x: z.x, y: z.y, w: z.w, h: z.h } : { x: 0, y: 0, w: 0, h: 0 };
};
const centerOf = (r: Rect): Pt => [r.x + r.w / 2, r.y + r.h / 2];
/** Where the line from the middle of `r` towards `p` leaves `r`, plus a small gap. */
const clip = (r: Rect, p: Pt, gap = 3): Pt => {
    const [cx, cy] = centerOf(r);
    const dx = p[0] - cx;
    const dy = p[1] - cy;
    if (!dx && !dy) return [cx, cy];
    const t = Math.min(dx ? r.w / 2 / Math.abs(dx) : Infinity, dy ? r.h / 2 / Math.abs(dy) : Infinity);
    const len = Math.hypot(dx, dy);
    const k = t + gap / len;
    return [cx + dx * k, cy + dy * k];
};
const route = (e: Edge): Pt[] => {
    const a = rectOf(e.from);
    const b = rectOf(e.to);
    const mid = (e.via ?? []) as Pt[];
    const first: Pt = mid[0] ?? centerOf(b);
    const last: Pt = mid[mid.length - 1] ?? centerOf(a);
    return [clip(a, first), ...mid, clip(b, last, 4)];
};
const along = (pts: Pt[]): Pt => {
    const segs = pts.slice(1).map((p, i) => Math.hypot(p[0] - pts[i][0], p[1] - pts[i][1]));
    let left = segs.reduce((s, x) => s + x, 0) / 2;
    for (let i = 0; i < segs.length; i++) {
        if (left <= segs[i]) {
            const f = segs[i] ? left / segs[i] : 0;
            return [pts[i][0] + (pts[i + 1][0] - pts[i][0]) * f, pts[i][1] + (pts[i + 1][1] - pts[i][1]) * f];
        }
        left -= segs[i];
    }
    return pts[0];
};
const zoneColor = (id: string) => ZONES.find((z) => z.id === id)?.color ?? '#64748B';
const nameOf = (id: string) => NODES.find((n) => n.id === id)?.name ?? ZONES.find((z) => z.id === id)?.title ?? id;
const when = (iso?: string) => (iso ? new Date(iso).toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit', second: '2-digit' }) : '');

export const SystemDesign = () => {
    const { dataMode } = useStore();
    const uid = useId().replace(/[^a-zA-Z0-9]/g, '');
    const [res, setRes] = useState<Res | null>(null);
    const [err, setErr] = useState('');
    const [busy, setBusy] = useState(false);
    const [first, setFirst] = useState(true);
    const [flow, setFlow] = useState('');
    const [wide, setWide] = useState(true);
    const box = useRef<HTMLDivElement>(null);
    const cloud = dataMode === 'cloud';

    const load = useCallback(async () => {
        setBusy(true);
        try {
            setRes(await request<Res>('/api/system/architecture', { timeout: 20000 }));
            setErr('');
        } catch (e) {
            setErr(e instanceof ApiError ? e.message : String(e));
        } finally {
            setBusy(false);
            setFirst(false);
        }
    }, []);
    useEffect(() => {
        if (!cloud) return;
        void load();
        const t = window.setInterval(() => document.visibilityState === 'visible' && void load(), 30000);
        return () => window.clearInterval(t);
    }, [cloud, load]);
    useEffect(() => {
        const el = box.current;
        if (!el || typeof ResizeObserver === 'undefined') return;
        const ro = new ResizeObserver(() => setWide(el.clientWidth >= 640));
        ro.observe(el);
        setWide(el.clientWidth >= 640);
        return () => ro.disconnect();
    }, []);

    /** What the page knows about each service. A service with no check anywhere shows "Not checked". */
    const status = (n: Node): Status => {
        if (n.id === 'browser') return navigator.onLine ? { state: 'ok', detail: 'This browser is online' } : { state: 'down', detail: 'This browser is offline' };
        if (n.id === 'api' && err) return { state: 'down', detail: 'The API did not answer' };
        return res?.services[n.id] ?? { state: 'unknown', detail: first ? 'Checking' : 'No check for this service yet' };
    };
    const lit = new Set(FLOWS.find((f) => f.id === flow)?.steps.map((s) => s.edge).filter(Boolean) as string[]);
    const dim = (id: string) => (flow && !lit.has(id) ? ' dim' : '');
    const chosen = FLOWS.find((f) => f.id === flow);

    if (!cloud)
        return <p className="muted">The live status comes from the server. Start Vinner with <code>npm run dev</code> or <code>npm start</code> (with the API) to see it here. The diagram below still shows the design.</p>;

    const dot = (s: State, x: number, y: number) => <circle className={`sddot ${s}`} cx={x} cy={y} r={5} />;
    const badge = (s: Status) => <span className={`sdbadge ${s.state}`}><i />{first && s.state === 'unknown' ? 'Checking…' : STATE_LABEL[s.state]}</span>;

    return (
        <div className="sd" ref={box}>
            <style>{sdCss}</style>
            <div className="sdtop">
                <span className="muted" style={{ fontSize: 13 }}>
                    {first ? <InlineLoading label="Checking the services…" /> : res ? `Checked ${when(res.at)}, refreshes every 30 seconds` : ''}
                </span>
                <BusyButton className="btn sm" busy={busy} busyLabel="Checking…" onClick={() => void load()}>
                    <Icon name="repeat" size={14} /> Check now
                </BusyButton>
            </div>
            {err && <div className="sysbad" role="alert">Couldn't check the services: {err}</div>}

            <div className="sdflows" role="group" aria-label="Follow a flow">
                <button className="chip" aria-pressed={!flow} onClick={() => setFlow('')}>Whole picture</button>
                {FLOWS.map((f) => (
                    <button key={f.id} className="chip" aria-pressed={flow === f.id} onClick={() => setFlow(flow === f.id ? '' : f.id)}>
                        {f.title}
                    </button>
                ))}
            </div>

            {wide ? (
                <svg className="sdsvg" viewBox={`0 0 ${CANVAS.w} ${CANVAS.h}`} role="img" aria-label="Architecture of Vinner: clients, Vercel, Neon, GitHub builds, calls and email, with the data flowing between them. The same information is listed below.">
                    <defs>
                        {(Object.keys(KINDS) as Array<keyof typeof KINDS>).map((k) => (
                            <marker key={k} id={`${uid}${k}`} viewBox="0 0 10 10" refX="8" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
                                <path d="M0 0 10 5 0 10z" fill={KINDS[k].color} />
                            </marker>
                        ))}
                    </defs>
                    {ZONES.map((z) => (
                        <g key={z.id}>
                            <rect className="sdzone" x={z.x} y={z.y} width={z.w} height={z.h} rx={20} style={{ ['--zc' as string]: z.color }} />
                            <text className="sdztitle" x={z.x + 24} y={z.y + 26} fill={z.color}>{z.title}</text>
                            <text className="sdzsub" x={z.x + 24} y={z.y + 42}>{z.sub}</text>
                        </g>
                    ))}
                    {EDGES.map((e) => {
                        const pts = route(e);
                        const k = KINDS[e.kind];
                        return (
                            <path
                                key={e.id}
                                className={`sdedge${dim(e.id)}${lit.has(e.id) ? ' lit' : ''}`}
                                d={`M${pts.map((p) => p.map((v) => Math.round(v * 10) / 10).join(' ')).join('L')}`}
                                stroke={k.color}
                                strokeDasharray={k.dash}
                                markerEnd={`url(#${uid}${e.kind})`}
                                markerStart={e.both ? `url(#${uid}${e.kind})` : undefined}
                            />
                        );
                    })}
                    {NODES.map((n) => {
                        const s = status(n);
                        const c = zoneColor(n.zone);
                        return (
                            <g key={n.id} className="sdnode" transform={`translate(${n.x},${n.y})`}>
                                <title>{`${n.name}: ${n.caption} Status: ${STATE_LABEL[s.state]}. ${s.detail}.`}</title>
                                <rect width={NODE_W} height={NODE_H} rx={14} style={{ stroke: c }} />
                                <circle cx={32} cy={34} r={20} fill={c} fillOpacity={0.16} />
                                <g transform="translate(21,23)" style={{ color: c }}>
                                    <Icon name={n.icon} size={22} />
                                </g>
                                <text className="sdname" x={62} y={30}>{n.name}</text>
                                <text className="sdtag" x={62} y={47}>{n.tag}</text>
                                {dot(s.state, 68, 66)}
                                <text className="sdstate" x={79} y={70}>{first && s.state === 'unknown' ? 'Checking…' : STATE_LABEL[s.state]}</text>
                            </g>
                        );
                    })}
                    {EDGES.map((e) => {
                        const [lx, ly] = e.at ?? along(route(e));
                        const w = e.label.length * 6.9 + 18;
                        return (
                            <g key={e.id} className={`sdlabel${dim(e.id)}`} transform={`translate(${lx},${ly})`}>
                                <rect x={-w / 2} y={-10} width={w} height={20} rx={10} style={{ stroke: KINDS[e.kind].color }} />
                                <text textAnchor="middle" y={4}>{e.label}</text>
                            </g>
                        );
                    })}
                </svg>
            ) : (
                <div className="sdmobile">
                    {ZONES.map((z) => (
                        <section key={z.id} className="sdzcard" style={{ ['--zc' as string]: z.color }}>
                            <h3>{z.title} <small>{z.sub}</small></h3>
                            {NODES.filter((n) => n.zone === z.id).map((n) => (
                                <div key={n.id} className="sdmnode">
                                    <span className="sdmic" style={{ color: z.color }}><Icon name={n.icon} size={20} /></span>
                                    <div>
                                        <b>{n.name}</b> <small className="muted">{n.tag}</small>
                                        <p>{n.caption}</p>
                                        {badge(status(n))}
                                    </div>
                                </div>
                            ))}
                        </section>
                    ))}
                    <section className="sdzcard">
                        <h3>How they connect</h3>
                        <ul className="sdconn">
                            {EDGES.map((e) => (
                                <li key={e.id} className={dim(e.id)} style={{ borderColor: KINDS[e.kind].color }}>
                                    <b>{nameOf(e.from)} {e.both ? '↔' : '→'} {nameOf(e.to)}</b>
                                    <span>{e.label}</span>
                                    <small className="muted">{e.detail}</small>
                                </li>
                            ))}
                        </ul>
                    </section>
                </div>
            )}

            {chosen && (
                <ol className="sdsteps" aria-label={chosen.title}>
                    {chosen.steps.map((s, i) => (
                        <li key={i}>{s.text}</li>
                    ))}
                </ol>
            )}

            <div className="sdlegend" aria-label="Legend">
                <div>
                    <b>Arrows</b>
                    {(Object.keys(KINDS) as Array<keyof typeof KINDS>).map((k) => (
                        <span key={k} className="sdkey">
                            <svg width="30" height="8" aria-hidden><line x1="0" y1="4" x2="30" y2="4" stroke={KINDS[k].color} strokeWidth="2.4" strokeDasharray={KINDS[k].dash} /></svg>
                            {KINDS[k].label}
                        </span>
                    ))}
                </div>
                <div>
                    <b>Status</b>
                    {(['ok', 'warn', 'down', 'off', 'unknown'] as State[]).map((s) => (
                        <span key={s} className="sdkey"><svg width="12" height="12" aria-hidden><circle className={`sddot ${s}`} cx="6" cy="6" r="5" /></svg>{STATE_LABEL[s]}</span>
                    ))}
                </div>
            </div>

            {wide && (
                <div className="sdcaps">
                    {NODES.map((n) => {
                        const s = status(n);
                        return (
                            <div key={n.id} className="sdcap" style={{ ['--zc' as string]: zoneColor(n.zone) }}>
                                <span className="sdmic" style={{ color: zoneColor(n.zone) }}><Icon name={n.icon} size={20} /></span>
                                <div>
                                    <b>{n.name}</b> <small className="muted">{n.tag}</small>
                                    <p>{n.caption}</p>
                                    {badge(s)} <small className="muted">{s.detail}</small>
                                </div>
                            </div>
                        );
                    })}
                </div>
            )}
        </div>
    );
};

const sdCss = `
.sd{display:flex;flex-direction:column;gap:14px}
.sdtop{display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap}
.sdflows{display:flex;gap:6px;flex-wrap:wrap}
.sdsvg{width:100%;height:auto;display:block;border:1px solid var(--line);border-radius:16px;background:radial-gradient(120% 90% at 50% 0%,color-mix(in srgb,var(--accent) 5%,var(--surface)),var(--surface))}
.sdzone{fill:color-mix(in srgb,var(--zc) 7%,var(--surface));stroke:color-mix(in srgb,var(--zc) 45%,var(--line));stroke-width:1.4}
.sdztitle{font:800 17px system-ui,sans-serif;letter-spacing:.01em}
.sdzsub{font:13.5px system-ui,sans-serif;fill:var(--muted)}
.sdnode rect{fill:var(--surface);stroke-width:1.6;filter:drop-shadow(0 2px 4px rgba(0,0,0,.08))}
.sdname{font:700 16.5px system-ui,sans-serif;fill:var(--ink)}
.sdtag{font:13.5px system-ui,sans-serif;fill:var(--muted)}
.sdstate{font:600 13px system-ui,sans-serif;fill:var(--muted)}
.sddot{stroke-width:1.6}
.sddot.ok{fill:var(--good);stroke:var(--good)}
.sddot.warn{fill:#F59E0B;stroke:#F59E0B}
.sddot.down{fill:var(--bad);stroke:var(--bad)}
.sddot.off{fill:none;stroke:var(--muted)}
.sddot.unknown{fill:none;stroke:var(--muted);stroke-dasharray:2.4 2}
.sdedge{fill:none;stroke-width:2.2;stroke-linejoin:round;stroke-linecap:round;transition:opacity .2s}
.sdedge.lit{stroke-width:3.2;animation:sdflow 1s linear infinite}
.sdedge.lit:not([stroke-dasharray]){stroke-dasharray:9 6}
.sdedge.dim,.sdlabel.dim{opacity:.16}
@keyframes sdflow{to{stroke-dashoffset:-30}}
.sdlabel{transition:opacity .2s}
.sdlabel rect{fill:var(--surface);stroke-width:1.2}
.sdlabel text{font:600 12.5px system-ui,sans-serif;fill:var(--ink)}
.sdsteps{margin:0;padding:12px 16px 12px 34px;border:1px solid var(--line);border-radius:12px;background:var(--surface);display:flex;flex-direction:column;gap:6px;font-size:14px}
.sdlegend{display:flex;gap:10px 28px;flex-wrap:wrap;font-size:12.5px;padding:10px 14px;border:1px solid var(--line);border-radius:12px;background:var(--surface)}
.sdlegend>div{display:flex;gap:6px 14px;flex-wrap:wrap;align-items:center}
.sdkey{display:inline-flex;align-items:center;gap:6px;color:var(--muted)}
.sdcaps{display:grid;grid-template-columns:repeat(auto-fill,minmax(280px,1fr));gap:10px}
.sdcap,.sdmnode{display:flex;gap:10px;padding:12px;border:1px solid var(--line);border-left:4px solid var(--zc,var(--line));border-radius:12px;background:var(--surface)}
.sdmnode{border:0;border-top:1px solid var(--line);border-radius:0;padding:10px 0 0;margin-top:10px}
.sdcap p,.sdmnode p{margin:4px 0 8px;font-size:13px;color:var(--muted);line-height:1.45}
.sdmic{flex:none;display:inline-flex;width:34px;height:34px;align-items:center;justify-content:center;border-radius:10px;background:color-mix(in srgb,currentColor 14%,transparent)}
.sdbadge{display:inline-flex;align-items:center;gap:6px;font-size:12px;font-weight:700;padding:2px 9px;border-radius:99px;background:var(--line2);color:var(--muted)}
.sdbadge i{width:8px;height:8px;border-radius:50%;background:currentColor}
.sdbadge.ok{color:var(--good);background:var(--good-soft)}
.sdbadge.warn{color:var(--warn);background:var(--warn-soft)}
.sdbadge.down{color:var(--bad);background:var(--bad-soft)}
.sdbadge.off i,.sdbadge.unknown i{background:transparent;box-shadow:inset 0 0 0 1.6px currentColor}
.sdmobile{display:flex;flex-direction:column;gap:12px}
.sdzcard{padding:14px;border:1px solid color-mix(in srgb,var(--zc,var(--muted)) 45%,var(--line));border-radius:16px;background:color-mix(in srgb,var(--zc,transparent) 6%,var(--surface))}
.sdzcard h3{margin:0;font-size:16px;color:var(--zc,var(--ink))}
.sdzcard h3 small{font-weight:500;color:var(--muted);margin-left:6px}
.sdconn{list-style:none;margin:10px 0 0;padding:0;display:flex;flex-direction:column;gap:8px}
.sdconn li{display:flex;flex-direction:column;gap:2px;padding:6px 10px;border-left:4px solid;border-radius:4px;background:var(--surface);font-size:13.5px}
.sdconn li.dim{opacity:.35}
@media (prefers-reduced-motion:reduce){.sdedge.lit{animation:none}}
.vinner-nomotion .sdedge.lit{animation:none}
`;
