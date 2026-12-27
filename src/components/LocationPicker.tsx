// Where a client lives: find the address on the map, then pin the exact building. Used in the client form
// (the "Pin exact location" button) and when saving a new or changed address.
import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import type { ClientGeo } from '../data';
import { addressMatch, distanceKm, fmtKm, geocode, geoFrom, homeCity, mergeAddress, reverseGeocode, type GeoHit, type PlaceHit } from '../geo';
import { ApiError } from '../cloud/api';
import { useStore } from '../store';
import { Icon } from '../ui';
import { GeoMap, mapCss } from './GeoMap';
import { BusyButton } from './Busy';

type Spot = { lat: number; lng: number; z: number };
/** The pin no longer matches the address it was set for. */
export const geoStale = (geo: ClientGeo | undefined, address: string) => !!geo?.addr && geo.addr !== address.trim();

/**
 * Pin the exact spot: the map opens on the address (street level), a pin stays in the middle, and the map moves
 * under it. The address at the pin is looked up as you go, checked against the typed address, and the address to
 * save can be taken from the pin with one tap, so the map and the text always agree.
 */
export const PinExact = ({
    name,
    address,
    geo,
    saving = false,
    onConfirm,
    onSkip,
    onClose,
}: {
    name: string;
    address: string;
    geo?: ClientGeo;
    /** Shown while saving the client form: the buttons save. */
    saving?: boolean;
    /** The pin, and the address to save with it. */
    onConfirm: (g: ClientGeo, address: string) => void;
    onSkip?: () => void;
    onClose: () => void;
}) => {
    const { dataMode, state } = useStore();
    const cloud = dataMode === 'cloud';
    const home = homeCity(state.trainer.location);
    const keep = geo && !geoStale(geo, address);
    const [start, setStart] = useState<Spot | null>(keep ? { lat: geo.lat, lng: geo.lng, z: 18 } : null);
    const [key, setKey] = useState(keep ? 'geo' : 'wait');
    const [hit, setHit] = useState<GeoHit | null>(null);
    const [msg, setMsg] = useState(keep ? 'Move the map so the pin sits on the exact building.' : 'Finding the address…');
    const [busy, setBusy] = useState(!keep);
    const [ctr, setCtr] = useState<Spot | null>(start);
    // The address at the pin, and the address that will be saved
    const [place, setPlace] = useState<PlaceHit | null>(null);
    const [looking, setLooking] = useState(false);
    const [placeErr, setPlaceErr] = useState('');
    const [draft, setDraft] = useState(address.trim());
    const edited = useRef(false);
    const req = useRef(0);
    const go = (s: Spot, k: string) => {
        setStart(s);
        setKey(`${k}:${Date.now()}`);
    };

    useEffect(() => {
        if (keep) return;
        let on = true;
        const q = address.trim();
        if (q.length < 3) {
            setBusy(false);
            setMsg("No address yet: move the map to the client's place. The address there will be filled in for you.");
            go(geo ? { lat: geo.lat, lng: geo.lng, z: 16 } : (home ? { lat: home.lat, lng: home.lng, z: 12 } : { lat: 22.5, lng: 79.5, z: 5 }), 'none');
            return;
        }
        geocode(q, cloud, home)
            .then((h) => {
                if (!on) return;
                if (h) {
                    setHit(h);
                    go({ lat: h.lat, lng: h.lng, z: 17 }, 'hit');
                    setMsg('Move the map so the pin sits on the exact building, or tap the building.');
                } else {
                    go(geo ? { lat: geo.lat, lng: geo.lng, z: 16 } : (home ? { lat: home.lat, lng: home.lng, z: 12 } : { lat: 22.5, lng: 79.5, z: 5 }), 'miss');
                    setMsg("Couldn't find that address. Move and zoom the map to the client's place, or use your current location.");
                }
            })
            .catch((e) => {
                if (!on) return;
                go(geo ? { lat: geo.lat, lng: geo.lng, z: 16 } : (home ? { lat: home.lat, lng: home.lng, z: 12 } : { lat: 22.5, lng: 79.5, z: 5 }), 'err');
                setMsg(e instanceof ApiError ? e.message : "The map search is not available right now. Move the map to the client's place.");
            })
            .finally(() => on && setBusy(false));
        return () => {
            on = false;
        };
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);

    // Look up the address under the pin once the map stops moving
    useEffect(() => {
        if (!ctr || busy) return;
        const id = ++req.current;
        if (ctr.z < 15) {
            setPlace(null);
            setLooking(false);
            return;
        }
        setLooking(true);
        const t = window.setTimeout(() => {
            reverseGeocode(ctr.lat, ctr.lng, cloud)
                .then((p) => {
                    if (req.current !== id) return;
                    setPlace(p);
                    setPlaceErr('');
                    // Nothing typed yet: fill in the address from the pin
                    if (p && !edited.current && !address.trim()) setDraft(mergeAddress('', p));
                })
                .catch((e) => {
                    if (req.current !== id) return;
                    setPlace(null);
                    setPlaceErr(e instanceof ApiError ? e.message : "Couldn't look up the address here.");
                })
                .finally(() => req.current === id && setLooking(false));
        }, 1200);
        return () => window.clearTimeout(t);
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [ctr?.lat, ctr?.lng, ctr?.z, busy]);

    const here = () => {
        if (!navigator.geolocation) return setMsg("This browser can't share its location.");
        setMsg('Getting your location…');
        navigator.geolocation.getCurrentPosition(
            (p) => {
                go({ lat: p.coords.latitude, lng: p.coords.longitude, z: 18 }, 'gps');
                setMsg(`Your location, accurate to about ${fmtKm(p.coords.accuracy / 1000)}. Adjust the pin if needed.`);
            },
            (e) => setMsg(e.code === 1 ? 'Location permission was refused. Allow it in the browser, or move the map by hand.' : "Couldn't get your location. Move the map by hand."),
            { enableHighAccuracy: true, timeout: 15000, maximumAge: 0 },
        );
    };

    const c = ctr;
    const off = c && hit ? distanceKm(c, hit) : null;
    const match = addressMatch(draft, place);
    const merged = place ? mergeAddress(draft || address, place) : '';
    const zoomOk = !c || c.z >= 15;
    const confirm = () => {
        if (!c) return;
        const a = draft.trim();
        onConfirm({ lat: Number(c.lat.toFixed(6)), lng: Number(c.lng.toFixed(6)), source: 'pin', addr: a || undefined, label: place?.label ?? hit?.label, at: new Date().toISOString() }, a);
    };

    return createPortal(
        <div className="modalback pinback" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
            <div className="modal pinmodal" role="dialog" aria-label="Pin the exact location">
                <style>{mapCss}</style>
                <style>{pinCss}</style>
                <div className="sechead">
                    <h2>Pin {name ? `${name.split(' ')[0]}'s` : 'the'} exact location</h2>
                    <button className="btn ghost sm" onClick={onClose} aria-label="Close">
                        <Icon name="x" />
                    </button>
                </div>
                <GeoMap
                    points={[]}
                    crosshair
                    start={start}
                    fitKey={key}
                    height="min(46vh, 400px)"
                    label="Pin the exact location"
                    onViewChange={(v) => setCtr(v)}
                />
                <div className="pinbar">
                    <span className="muted">{busy ? 'Finding the address…' : msg}</span>
                    <button type="button" className="btn sm" onClick={here}>
                        <Icon name="pin" size={14} /> Use my current location
                    </button>
                </div>
                <p className="muted pinmeta">
                    {c ? `${c.lat.toFixed(5)}, ${c.lng.toFixed(5)}` : ''}
                    {off !== null && off > 0.005 ? ` · ${fmtKm(off)} from where the address search landed` : ''}
                    {!zoomOk ? ' · zoom in closer to pin the exact building' : ''}
                </p>

                <div className={`pinplace${match ? (match.ok ? ' ok' : ' warn') : ''}`} aria-live="polite">
                    <span className="pk">At the pin</span>
                    <b>{!zoomOk ? 'Zoom in to see the address here' : looking ? 'Looking up the address…' : place ? place.address || place.label : placeErr || 'No address found at this spot'}</b>
                    {match && !looking && (
                        <span className={`pinmatch${match.ok ? ' ok' : ''}`}>
                            {match.ok ? <Icon name="check" size={12} /> : '⚠'} {match.why}
                        </span>
                    )}
                </div>
                <label className="pinsave">
                    <span>
                        Address to save
                        {place && !looking && merged && merged !== draft.trim() && (
                            <button
                                type="button"
                                className="btn sm"
                                onClick={() => {
                                    setDraft(merged);
                                    edited.current = true;
                                }}
                            >
                                <Icon name="pin" size={13} /> Use the address at the pin
                            </button>
                        )}
                    </span>
                    <textarea
                        className="input"
                        rows={2}
                        value={draft}
                        placeholder="House or flat, street, area, city and PIN"
                        onChange={(e) => {
                            setDraft(e.target.value);
                            edited.current = true;
                        }}
                    />
                    <small className="muted">This replaces the address in the client's details, so the address and the map pin match.</small>
                </label>

                <div className="row modalfoot" style={{ justifyContent: 'flex-end', marginTop: 12, gap: 8 }}>
                    {onSkip ? (
                        <button className="btn" onClick={onSkip}>{saving ? 'Save without a pin' : 'Skip'}</button>
                    ) : (
                        <button className="btn" onClick={onClose}>Cancel</button>
                    )}
                    <button className="btn primary" disabled={!c || busy || !zoomOk} onClick={confirm}>
                        <Icon name="check" size={15} /> {saving ? 'Save with this pin' : 'Use this pin'}
                    </button>
                </div>
            </div>
        </div>,
        document.body,
    );
};

export const LocationPicker = ({
    name,
    address,
    geo,
    onChange,
    onAddress,
}: {
    name: string;
    address: string;
    geo?: ClientGeo;
    onChange: (g: ClientGeo | undefined) => void;
    /** The address was changed in the pin window to match the pin. */
    onAddress?: (a: string) => void;
}) => {
    const { dataMode, state } = useStore();
    const home = homeCity(state.trainer.location);
    const [busy, setBusy] = useState(false);
    const [msg, setMsg] = useState('');
    const [pinning, setPinning] = useState(false);
    const find = async () => {
        if (address.trim().length < 3) return setMsg('Add the address first.');
        setBusy(true);
        setMsg('Searching the map…');
        try {
            const hit = await geocode(address, dataMode === 'cloud', home);
            if (!hit) setMsg("Couldn't find that address. Use \"Pin exact location\" to place it by hand.");
            else {
                onChange(geoFrom(hit, address));
                setMsg(`Found: ${hit.label}. Use "Pin exact location" to move it onto the exact building.`);
            }
        } catch (e) {
            setMsg(e instanceof ApiError ? e.message : 'The map search is not available right now. Use "Pin exact location" to place it by hand.');
        } finally {
            setBusy(false);
        }
    };
    const stale = geoStale(geo, address);
    return (
        <div className="locpick">
            <style>{mapCss}</style>
            <div className="row" style={{ gap: 8, flexWrap: 'wrap', marginBottom: 8 }}>
                <button type="button" className="btn sm primary" onClick={() => setPinning(true)}>
                    <Icon name="pin" size={14} /> {geo?.source === 'pin' ? 'Move the exact pin' : 'Pin exact location'}
                </button>
                <BusyButton type="button" className="btn sm" busy={busy} busyLabel="Searching…" onClick={() => void find()}>
                    <Icon name="search" size={14} /> Find from address
                </BusyButton>
                {geo && (
                    <button type="button" className="btn sm ghost" onClick={() => (onChange(undefined), setMsg(''))}>
                        <Icon name="x" size={14} /> Remove from map
                    </button>
                )}
            </div>
            <p className="muted" style={{ fontSize: 12.5, margin: '0 0 8px' }}>
                {msg || (geo ? (geo.source === 'pin' ? '📍 Exact pin set by hand.' : 'Found from the address (approximate). Pin it exactly for directions to the right door.') : 'Not on the map yet.')}
            </p>
            {stale && (
                <p style={{ margin: '0 0 8px', fontSize: 12.5, color: '#9A6700' }}>
                    The address changed since this pin was set. <button type="button" className="linkbtn" onClick={() => setPinning(true)}>Pin the new address</button>
                </p>
            )}
            {geo && (
                <GeoMap
                    height={200}
                    label={`Location of ${name || 'the client'}`}
                    points={[{ id: 'me', lat: geo.lat, lng: geo.lng, label: name || 'Client', initials: (name || '?').trim().slice(0, 1).toUpperCase() }]}
                    fitKey={`${geo.lat}:${geo.lng}`}
                    start={{ lat: geo.lat, lng: geo.lng, z: geo.source === 'pin' ? 17 : 15 }}
                    onSelect={() => setPinning(true)}
                />
            )}
            {pinning && (
                <PinExact
                    name={name}
                    address={address}
                    geo={geo}
                    onClose={() => setPinning(false)}
                    onConfirm={(g, a) => {
                        if (a !== address.trim()) onAddress?.(a);
                        onChange(g);
                        setPinning(false);
                        setMsg(a !== address.trim() ? '📍 Exact pin set, and the address was updated to match it.' : '📍 Exact pin set. It is saved with the client.');
                    }}
                />
            )}
        </div>
    );
};

const pinCss = `
.pinback{z-index:120}
.pinmodal{width:min(720px,100%);max-width:720px;max-height:96dvh;overflow:auto}

.pinplace{display:flex;flex-direction:column;gap:3px;margin-top:10px;padding:10px 12px;border-radius:12px;border:1px solid var(--line);background:var(--bg,#F7F5F0)}
.pinplace.ok{border-color:color-mix(in srgb,var(--good) 45%,var(--line))}
.pinplace.warn{border-color:color-mix(in srgb,#E3B341 60%,var(--line));background:var(--warn-soft,#FFF8E1)}
.pinplace .pk{font-size:11.5px;font-weight:700;letter-spacing:.04em;text-transform:uppercase;color:var(--muted)}
.pinplace b{font-size:14px;font-weight:600}
.pinmatch{font-size:12.5px;color:#9A6700;display:inline-flex;gap:4px;align-items:center}
.pinmatch.ok{color:var(--good)}
.pinsave{display:flex;flex-direction:column;gap:5px;margin-top:10px;font-size:13px}
.pinsave>span{display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap;font-weight:600}
.pinsave small{font-size:12px}
.pinbar{display:flex;gap:10px;align-items:center;justify-content:space-between;flex-wrap:wrap;margin-top:10px;font-size:13px}
.pinbar .muted{flex:1;min-width:200px}
.pinmeta{font-size:12px;margin:6px 0 0;font-variant-numeric:tabular-nums}
@media (max-width:640px){.pinmodal{border-radius:18px 18px 0 0}}
`;
