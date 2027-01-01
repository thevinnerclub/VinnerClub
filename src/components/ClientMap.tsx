// Clients page, Map view: where each client is, linked clients joined by a dashed line, areas (clients close
// to each other) and a details card for the chosen client. Uses the same search and filters as the list.
import { useMemo, useState } from 'react';
import { callOf, relationLabel, telHref, waHref, waOf, type Client } from '../data';
import { AREA_SIZES, areasOf, directionsUrl, distanceKm, fmtKm, groupHouseholds, homeCity, localityOf } from '../geo';
import { daysAgo, nextSessionFor, rateTone, statsFor } from '../metrics';
import { useStore } from '../store';
import { Avatar, Badge, fmtDay, fmtTime, Icon, inr } from '../ui';
import { GeoMap, mapCss, type MapPoint } from './GeoMap';

const initials = (n: string) =>
    n
        .split(/\s+/)
        .filter(Boolean)
        .slice(0, 2)
        .map((w) => w[0]!.toUpperCase())
        .join('');

export const ClientMap = ({
    clients,
    flagsFor,
    flagLabel,
    onEdit,
    onShowInList,
}: {
    clients: Client[];
    flagsFor: (id: string) => string[];
    flagLabel: Record<string, string>;
    onEdit: (c: Client) => void;
    onShowInList: (id: string) => void;
}) => {
    const { state } = useStore();
    const [sel, setSel] = useState<string | null>(null);
    const [focus, setFocus] = useState<{ ids: string[]; key: number } | null>(null);
    const located = clients.filter((c) => c.geo);
    const missing = clients.filter((c) => !c.geo);
    const points: MapPoint[] = located.map((c) => ({
        id: c.id,
        lat: c.geo!.lat,
        lng: c.geo!.lng,
        label: c.name,
        initials: initials(c.name),
        photo: c.photo,
        tone: flagsFor(c.id).includes('overdue') ? '#B42318' : flagsFor(c.id).length ? '#B7791F' : 'var(--accent)',
    }));
    const households = groupHouseholds(clients).filter((g) => g.length > 1);
    const lines = households.filter((g) => g.every((c) => c.geo)).map((g) => [g[0].id, g[1].id] as [string, string]);
    const [areaKm, setAreaKmRaw] = useState<number>(() => {
        const v = Number(window.localStorage.getItem('vinner-area-km'));
        return AREA_SIZES.some((a) => a.km === v) ? v : 3;
    });
    const setAreaKm = (km: number) => {
        setAreaKmRaw(km);
        try {
            window.localStorage.setItem('vinner-area-km', String(km));
        } catch {
            // fine
        }
    };
    const areas = useMemo(() => areasOf(located, areaKm), [located, areaKm]);
    const home = homeCity(state.trainer.location);
    const sizeInfo = AREA_SIZES.find((a) => a.km === areaKm) ?? AREA_SIZES[0];
    const zoom = (ids: string[]) => setFocus({ ids, key: Date.now() });
    const fitKey = located.map((c) => c.id).join(',');

    const c = located.find((x) => x.id === sel) ?? null;
    const partner = c?.link ? state.clients.find((x) => x.id === c.link!.clientId) : undefined;
    const nearest = c
        ? located
              .filter((x) => x.id !== c.id)
              .map((x) => ({ x, km: distanceKm(c.geo!, x.geo!) }))
              .sort((a, b) => a.km - b.km)[0]
        : undefined;

    return (
        <div className="cmap">
            <style>{mapCss}</style>
            <GeoMap
                points={points}
                lines={lines}
                selected={sel}
                onSelect={setSel}
                fitKey={fitKey}
                focus={focus}
                start={!located.length && home ? { lat: home.lat, lng: home.lng, z: 11 } : null}
                height="min(560px, 62vh)"
                label="Map of clients"
            >
                {!located.length && (
                    <div className="cmempty">
                        <b>No client is on the map yet</b>
                        <span>Edit a client and use "Find from address", or tap the map to place their pin.</span>
                    </div>
                )}
            </GeoMap>

            <aside className="cmside">
                {c ? (
                    <div className="cmcard">
                        <button className="cmback" onClick={() => setSel(null)}>
                            <Icon name="back" size={14} /> All clients
                        </button>
                        <div className="row" style={{ flexWrap: 'nowrap', gap: 10 }}>
                            <Avatar name={c.name} size={46} />
                            <div style={{ minWidth: 0 }}>
                                <b style={{ fontSize: 16 }}>{c.name}</b>
                                <div className="muted" style={{ fontSize: 13 }}>
                                    {c.level} · {c.plan} · {inr(c.monthlyFee)}/month
                                </div>
                            </div>
                        </div>
                        {flagsFor(c.id).length > 0 && (
                            <div className="flagrow" style={{ marginTop: 8 }}>
                                {flagsFor(c.id).map((f) => (
                                    <span key={f} className={`flag ${f}`}>{flagLabel[f]}</span>
                                ))}
                            </div>
                        )}
                        {partner && (
                            <button className="cmlink" onClick={() => setSel(partner.geo ? partner.id : sel)}>
                                <Icon name="link" size={13} /> {relationLabel(c.link?.relation)} of {partner.name}
                                {partner.geo ? ` · ${fmtKm(distanceKm(c.geo!, partner.geo))} apart` : ' · not on the map'}
                                {c.link?.billTogether ? ' · one invoice' : ''}
                            </button>
                        )}
                        <dl className="cmdl">
                            <dt>Address</dt>
                            <dd>{c.address || '–'}</dd>
                            <dt>Pin</dt>
                            <dd>{c.geo!.source === 'pin' ? '📍 Exact pin' : 'Approximate (from the address)'}</dd>
                            <dt>Mobile</dt>
                            <dd className="num">{c.phone}</dd>
                            <dt>Next session</dt>
                            <dd>{(() => { const nx = nextSessionFor(state, c.id); return nx ? (nx.status === 'live' ? 'Live now' : `${fmtDay(nx.start)}, ${fmtTime(nx.start)}`) : 'Not booked'; })()}</dd>
                            <dt>Attendance</dt>
                            <dd>
                                {(() => {
                                    const st = statsFor(state.sessions.filter((s) => s.clientId === c.id), daysAgo(30));
                                    return st.booked ? <Badge tone={rateTone(st.rate)}>{st.rate}% · {st.attended}/{st.booked} in 30 days</Badge> : 'No sessions yet';
                                })()}
                            </dd>
                            {nearest && (
                                <>
                                    <dt>Closest client</dt>
                                    <dd>
                                        <button className="linkbtn" onClick={() => setSel(nearest.x.id)}>{nearest.x.name}</button> · {fmtKm(nearest.km)}
                                    </dd>
                                </>
                            )}
                        </dl>
                        <div className="row" style={{ gap: 6, flexWrap: 'wrap', marginTop: 10 }}>
                            <a className="btn sm" href={telHref(callOf(c))}><Icon name="phone" size={14} /> Call</a>
                            <a className="btn sm" href={waHref(waOf(c))} target="_blank" rel="noopener noreferrer"><Icon name="chat" size={14} /> WhatsApp</a>
                            <a className="btn sm" href={directionsUrl(c.geo!)} target="_blank" rel="noopener noreferrer"><Icon name="external" size={14} /> Directions</a>
                            <button className="btn sm" onClick={() => onEdit(c)}><Icon name="edit" size={14} /> Edit</button>
                            <button className="btn sm ghost" onClick={() => onShowInList(c.id)}>Open client</button>
                        </div>
                    </div>
                ) : (
                    <>
                        <div className="cmsec">
                            <h3>Areas <span className="muted">{areas.length}</span></h3>
                            <div className="seg cmsize" role="group" aria-label="Group clients by">
                                {AREA_SIZES.map((a) => (
                                    <button key={a.km} aria-pressed={areaKm === a.km} onClick={() => setAreaKm(a.km)} title={a.sub}>
                                        {a.label}
                                    </button>
                                ))}
                            </div>
                            <p className="muted cmhint">Clients {sizeInfo.sub} of each other. Tap one to zoom in.</p>
                            {areas.map((a) => (
                                <button key={a.key} className="cmrow" onClick={() => (a.clients.length === 1 ? setSel(a.clients[0].id) : zoom(a.clients.map((x) => x.id)))}>
                                    <span className="cmcount">{a.clients.length}</span>
                                    <span className="cmtext">
                                        <b>{a.name}</b>
                                        <small>{a.clients.map((x) => x.name.split(' ')[0]).join(', ')}</small>
                                    </span>
                                    <Icon name="right" size={14} />
                                </button>
                            ))}
                            {!areas.length && <p className="muted cmhint">Nobody is on the map yet.</p>}
                        </div>
                        {households.length > 0 && (
                            <div className="cmsec">
                                <h3>Linked clients <span className="muted">{households.length}</span></h3>
                                {households.map((g) => (
                                    <button key={g[0].id} className="cmrow" onClick={() => (g.every((x) => x.geo) ? zoom(g.map((x) => x.id)) : setSel((g.find((x) => x.geo) ?? g[0]).id))}>
                                        <Icon name="link" size={15} />
                                        <span className="cmtext">
                                            <b>{g.map((x) => x.name.split(' ')[0]).join(' & ')}</b>
                                            <small>
                                                {relationLabel(g[0].link?.relation)}
                                                {g.every((x) => x.geo) ? ` · ${fmtKm(distanceKm(g[0].geo!, g[1].geo!))} apart` : ' · not both on the map'}
                                            </small>
                                        </span>
                                    </button>
                                ))}
                            </div>
                        )}
                        {missing.length > 0 && (
                            <div className="cmsec">
                                <h3>Not on the map <span className="muted">{missing.length}</span></h3>
                                {missing.map((x) => (
                                    <button key={x.id} className="cmrow" onClick={() => onEdit(x)}>
                                        <Avatar name={x.name} size={26} />
                                        <span className="cmtext">
                                            <b>{x.name}</b>
                                            <small>{x.address ? localityOf(x.address) : 'No address'}</small>
                                        </span>
                                        <span className="cmset">Set location</span>
                                    </button>
                                ))}
                            </div>
                        )}
                        <p className="muted cmhint" style={{ marginTop: 6 }}>
                            Locations are visible only to admins. Clients never see where other clients are.
                        </p>
                    </>
                )}
            </aside>
            <style>{cmapCss}</style>
        </div>
    );
};

const cmapCss = `
.cmap{display:grid;grid-template-columns:minmax(0,1fr) 330px;gap:12px;align-items:start}
@media (max-width:920px){.cmap{grid-template-columns:minmax(0,1fr)}}
.cmside{border:1px solid var(--line);border-radius:16px;background:var(--surface);padding:12px;max-height:min(560px,62vh);overflow:auto}
@media (max-width:920px){.cmside{max-height:none}}
.cmsec+.cmsec{margin-top:14px;padding-top:12px;border-top:1px solid var(--line2)}
.cmsize{display:flex;width:100%;margin:4px 0 6px}
.cmsize button{flex:1;font-size:12.5px;padding:6px 4px}
.cmsec h3{margin:0 0 4px;font-size:14px;display:flex;gap:6px;align-items:baseline}
.cmhint{font-size:12.5px;margin:0 0 6px}
.cmrow{display:flex;align-items:center;gap:10px;width:100%;padding:8px;border:0;border-radius:10px;background:none;font:inherit;color:inherit;text-align:left;cursor:pointer}
.cmrow:hover{background:var(--line2)}
.cmcount{flex:0 0 28px;height:28px;border-radius:50%;background:var(--night,#14181C);color:#fff;font-weight:800;font-size:13px;display:grid;place-items:center}
.cmtext{display:flex;flex-direction:column;min-width:0;flex:1}
.cmtext b{font-size:13.5px}
.cmtext small{color:var(--muted);font-size:12px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.cmset{font-size:12px;color:var(--accent);font-weight:600;white-space:nowrap}
.cmback{border:0;background:none;padding:0 0 10px;font:inherit;font-size:13px;color:var(--muted);cursor:pointer;display:inline-flex;gap:4px;align-items:center}
.cmlink{margin-top:10px;display:flex;gap:6px;align-items:center;width:100%;padding:7px 10px;border-radius:10px;border:1px dashed var(--energy,#C2410C);background:rgba(var(--energy-rgb,194,65,12),.06);font:inherit;font-size:13px;color:inherit;text-align:left;cursor:pointer}
.cmdl{display:grid;grid-template-columns:auto minmax(0,1fr);gap:6px 12px;margin:12px 0 0;font-size:13.5px}
.cmdl dt{color:var(--muted)}
.cmdl dd{margin:0;overflow-wrap:anywhere}
.cmempty{position:absolute;left:50%;top:50%;transform:translate(-50%,-50%);z-index:5;background:#fff;color:#14181C;padding:14px 18px;border-radius:14px;box-shadow:0 8px 24px rgba(0,0,0,.18);display:flex;flex-direction:column;gap:4px;max-width:300px;text-align:center;font-size:13.5px}
`;

/** Styles for the Clients list (linked clients grouped) and the List / Map switch. */
export const householdCss = `
tr.hhrow td{background:var(--line2)!important;font-size:13px;padding:7px 12px!important;color:var(--muted)}
tr.hhrow td b{color:var(--ink,inherit)}
tr.hhm>td:first-child{box-shadow:inset 3px 0 0 var(--energy,#C2410C)}
tr.click:focus-visible{outline:2px solid var(--accent);outline-offset:-2px}
tr.click.sel>td{background:rgba(var(--accent-rgb,31,111,235),.06)}
.cviewseg{margin-left:auto}
`;
