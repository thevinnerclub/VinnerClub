// Client locations: distances, areas (clients close to each other), households (linked clients) and
// looking up an address on the map (OpenStreetMap's Nominatim search, through the Vinner server when it runs).
import { request } from './cloud/api';
import type { Client, ClientGeo } from './data';

export const distanceKm = (a: { lat: number; lng: number }, b: { lat: number; lng: number }) => {
    const r = Math.PI / 180;
    const dLat = (b.lat - a.lat) * r;
    const dLng = (b.lng - a.lng) * r;
    const h = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * r) * Math.cos(b.lat * r) * Math.sin(dLng / 2) ** 2;
    return 2 * 6371 * Math.asin(Math.min(1, Math.sqrt(h)));
};
export const fmtKm = (km: number) => (km < 1 ? `${Math.round(km * 1000)} m` : km < 20 ? `${km.toFixed(1)} km` : `${Math.round(km)} km`);

/** Centres of the cities a coach is likely to be in (the map opens here when nobody is on it yet). */
const CITIES: Array<{ names: string[]; lat: number; lng: number }> = [
    { names: ['bengaluru', 'bangalore'], lat: 12.9716, lng: 77.5946 },
    { names: ['mumbai', 'bombay'], lat: 19.076, lng: 72.8777 },
    { names: ['delhi', 'new delhi'], lat: 28.6139, lng: 77.209 },
    { names: ['chennai', 'madras'], lat: 13.0827, lng: 80.2707 },
    { names: ['hyderabad'], lat: 17.385, lng: 78.4867 },
    { names: ['pune'], lat: 18.5204, lng: 73.8567 },
    { names: ['kolkata', 'calcutta'], lat: 22.5726, lng: 88.3639 },
    { names: ['gurugram', 'gurgaon'], lat: 28.4595, lng: 77.0266 },
    { names: ['noida'], lat: 28.5355, lng: 77.391 },
];
export interface HomeCity {
    name: string;
    names: string[];
    lat: number;
    lng: number;
}
/** The coach's home city, from his profile location ("Bengaluru, India"). */
export const homeCity = (location?: string): HomeCity | null => {
    const first = String(location ?? '').split(',')[0].trim();
    const c = CITIES.find((x) => x.names.includes(first.toLowerCase()));
    return c ? { name: first, ...c } : null;
};
/** Add the home city to an address that doesn't name a city, so the search looks there first. */
export const withCity = (q: string, home: HomeCity | null) => {
    if (!home) return q;
    const t = q.toLowerCase();
    if (home.names.some((n) => t.includes(n)) || CITIES.some((c) => c.names.some((n) => t.includes(n)))) return q;
    return `${q.replace(/[,\s]+$/, '')}, ${home.name}`;
};

/** The neighbourhood from an Indian address: the part before the city, e.g. "Indiranagar". */
export const localityOf = (address: string) => {
    const parts = address.split(',').map((s) => s.replace(/\b\d{6}\b/, '').trim()).filter(Boolean);
    if (parts.length >= 2) {
        const loc = parts[parts.length - 2];
        if (loc && !/^\d+[a-z]?$/i.test(loc)) return loc;
    }
    return cityOf(address);
};

/** The town from an Indian address: the last part without the PIN code. */
export const cityOf = (address: string) => {
    const parts = address.split(',').map((s) => s.trim()).filter(Boolean);
    const last = (parts[parts.length - 1] ?? '').replace(/\b\d{6}\b/, '').trim();
    return last || parts[parts.length - 2] || 'Unknown area';
};

/** Linked clients (a couple, family, friends) kept together, in list order. */
export const groupHouseholds = (clients: Client[]): Client[][] => {
    const byId = new Map(clients.map((c) => [c.id, c]));
    const seen = new Set<string>();
    const out: Client[][] = [];
    for (const c of clients) {
        if (seen.has(c.id)) continue;
        seen.add(c.id);
        const o = c.link ? byId.get(c.link.clientId) : undefined;
        if (o && !seen.has(o.id) && o.link?.clientId === c.id) {
            seen.add(o.id);
            out.push([c, o]);
        } else out.push([c]);
    }
    return out;
};

export interface Area {
    key: string;
    name: string;
    clients: Client[];
    center: { lat: number; lng: number };
}
/** Clients within `km` of each other, grouped into areas (biggest first). The start of grouping by location. */
export const AREA_SIZES: Array<{ km: number; label: string; sub: string }> = [
    { km: 3, label: 'Neighbourhood', sub: 'within about 3 km' },
    { km: 8, label: 'Part of town', sub: 'within about 8 km' },
    { km: 30, label: 'City', sub: 'within about 30 km' },
];
export const areasOf = (clients: Client[], km = 30): Area[] => {
    const areas: Array<Area & { sum: { lat: number; lng: number } }> = [];
    for (const c of clients) {
        if (!c.geo) continue;
        const a = areas.find((x) => distanceKm(x.center, c.geo!) <= km);
        if (a) {
            a.clients.push(c);
            a.sum = { lat: a.sum.lat + c.geo.lat, lng: a.sum.lng + c.geo.lng };
            a.center = { lat: a.sum.lat / a.clients.length, lng: a.sum.lng / a.clients.length };
        } else areas.push({ key: c.id, name: '', clients: [c], center: { lat: c.geo.lat, lng: c.geo.lng }, sum: { lat: c.geo.lat, lng: c.geo.lng } });
    }
    return areas
        .map(({ sum: _s, ...a }) => {
            // Small areas are named by neighbourhood (most common first), big ones by city
            const of = km >= 20 ? cityOf : localityOf;
            const count = new Map<string, number>();
            for (const c of a.clients) {
                const n = of(c.address);
                count.set(n, (count.get(n) ?? 0) + 1);
            }
            const names = [...count.entries()].sort((x, y) => y[1] - x[1]).map(([n]) => n);
            return { ...a, name: names.slice(0, 2).join(' / ') + (names.length > 2 ? ` +${names.length - 2}` : '') };
        })
        .sort((a, b) => b.clients.length - a.clients.length);
};

export interface GeoHit {
    lat: number;
    lng: number;
    label: string;
}
/** Shorter versions of an address to try when the full one isn't found (house numbers often aren't). */
export const geoTries = (q: string) => {
    const parts = q.split(',').map((s) => s.trim()).filter(Boolean);
    const out = [parts.join(', ')];
    if (parts.length > 2) out.push(parts.slice(1).join(', '));
    if (parts.length > 3) out.push(parts.slice(-2).join(', '));
    return [...new Set(out)].filter((x) => x.length >= 3);
};
const sleep = (ms: number) => new Promise((r) => window.setTimeout(r, ms));

/** Find an address on the map. With the server it goes through /api/geocode; without, straight to Nominatim. */
/** Prefer results in and around the home city (Nominatim viewbox, not a hard limit). */
export const homeBox = (home: HomeCity | null) => (home ? `&viewbox=${home.lng - 0.45},${home.lat + 0.45},${home.lng + 0.45},${home.lat - 0.45}&bounded=0` : '');

export const geocode = async (address: string, cloud: boolean, home: HomeCity | null = null): Promise<GeoHit | null> => {
    const q = withCity(address.trim(), home);
    if (q.length < 3) return null;
    if (cloud) return (await request<{ hit: GeoHit | null }>(`/api/geocode?q=${encodeURIComponent(q)}${home ? `&city=${encodeURIComponent(home.name)}` : ''}`, { timeout: 25000 })).hit;
    for (const [i, t] of geoTries(q).entries()) {
        if (i) await sleep(1100); // Nominatim allows one search a second
        const r = await fetch(`https://nominatim.openstreetmap.org/search?format=jsonv2&limit=1&countrycodes=in${homeBox(home)}&q=${encodeURIComponent(t)}`, { headers: { 'accept-language': 'en' } });
        if (!r.ok) continue;
        const j = (await r.json()) as Array<{ lat: string; lon: string; display_name: string }>;
        if (j[0]) return { lat: Number(j[0].lat), lng: Number(j[0].lon), label: String(j[0].display_name).slice(0, 160) };
    }
    return null;
};

export const geoFrom = (hit: GeoHit, address: string): ClientGeo => ({ lat: hit.lat, lng: hit.lng, source: 'address', addr: address.trim(), label: hit.label, at: new Date().toISOString() });
export const directionsUrl = (g: { lat: number; lng: number }) => `https://www.google.com/maps/dir/?api=1&destination=${g.lat.toFixed(6)},${g.lng.toFixed(6)}`;

/** The address at a spot on the map. */
export interface PlaceHit {
    lat: number;
    lng: number;
    /** Indian-style address, e.g. "12, 3rd Cross Road, Indiranagar, Bengaluru 560038". */
    address: string;
    house?: string;
    area?: string;
    city?: string;
    pin?: string;
    label: string;
}

/** Turn OpenStreetMap address parts into an Indian-style address line. (Same rules in server/geocode.js.) */
export const formatPlace = (a: Record<string, string | undefined>) => {
    const house = a.house_number || undefined;
    const road = a.road || a.pedestrian || a.footway || undefined;
    const building = a.building || a.amenity || a.apartments || undefined;
    const area = a.neighbourhood || a.suburb || a.quarter || a.residential || a.city_district || undefined;
    const city = a.city || a.town || a.village || a.municipality || a.county || a.state_district || undefined;
    const pin = (a.postcode || '').replace(/\s/g, '') || undefined;
    const parts = [building, house && road ? `${house}, ${road}` : house || road, area, [city, pin].filter(Boolean).join(' ') || undefined];
    const out: string[] = [];
    for (const x of parts) if (x && !out.some((o) => o.toLowerCase().includes(x.toLowerCase()))) out.push(x);
    return { address: out.join(', '), house, area, city, pin };
};

/** Does the typed address agree with the place at the pin? */
export const addressMatch = (typed: string, place: PlaceHit | null): { ok: boolean; why: string } | null => {
    if (!place) return null;
    const t = typed.toLowerCase();
    if (!t.trim()) return { ok: false, why: 'No address typed yet' };
    const pinT = /\b(\d{6})\b/.exec(typed)?.[1];
    if (pinT && place.pin && pinT !== place.pin) return { ok: false, why: `PIN ${pinT} in the address, but the pin is in ${place.pin}${place.area ? ` (${place.area})` : ''}` };
    const names = [place.area, place.city].filter((x): x is string => !!x);
    const named = names.some((n) => t.includes(n.toLowerCase()) || n.toLowerCase().split(/\s+/).some((w) => w.length > 3 && t.includes(w)));
    if (named || (pinT && pinT === place.pin)) return { ok: true, why: 'Matches the address' };
    return { ok: false, why: `The pin is in ${names.join(', ') || 'a different place'}, which isn't in the address` };
};

/** The address at the pin, keeping the flat or house number from the typed address when the map doesn't know it. */
export const mergeAddress = (typed: string, place: PlaceHit) => {
    const first = typed.split(',')[0]?.trim() ?? '';
    if (first && /\d/.test(first) && !place.house && !place.address.toLowerCase().includes(first.toLowerCase()) && first.length <= 40) return `${first}, ${place.address}`;
    return place.address;
};

/** Look up the address at a spot. With the server it goes through /api/geocode; without, straight to Nominatim. */
export const reverseGeocode = async (lat: number, lng: number, cloud: boolean): Promise<PlaceHit | null> => {
    if (cloud) return (await request<{ place: PlaceHit | null }>(`/api/geocode?lat=${lat.toFixed(6)}&lng=${lng.toFixed(6)}`, { timeout: 15000 })).place;
    const r = await fetch(`https://nominatim.openstreetmap.org/reverse?format=jsonv2&zoom=18&addressdetails=1&lat=${lat.toFixed(6)}&lon=${lng.toFixed(6)}`, { headers: { 'accept-language': 'en' } });
    if (!r.ok) return null;
    const j = (await r.json()) as { address?: Record<string, string>; display_name?: string; error?: string };
    if (!j?.address || j.error) return null;
    return { lat, lng, ...formatPlace(j.address), label: String(j.display_name ?? '').slice(0, 200) };
};
