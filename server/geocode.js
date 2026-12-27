// Address search for the client map, using OpenStreetMap's Nominatim. Their rules: at most one search a
// second, a real contact in the User-Agent, and cache results. So searches are queued, spaced 1.1 s apart and
// cached in memory. Only admins can search (GET /api/geocode).
const cache = new Map();
let last = 0;
let chain = Promise.resolve();

export const geoTries = (q) => {
    const parts = q.split(',').map((s) => s.trim()).filter(Boolean);
    const out = [parts.join(', ')];
    if (parts.length > 2) out.push(parts.slice(1).join(', '));
    if (parts.length > 3) out.push(parts.slice(-2).join(', '));
    return [...new Set(out)].filter((x) => x.length >= 3);
};

const CITY_BOX = {
    bengaluru: [12.9716, 77.5946], bangalore: [12.9716, 77.5946], mumbai: [19.076, 72.8777], delhi: [28.6139, 77.209], 'new delhi': [28.6139, 77.209],
    chennai: [13.0827, 80.2707], hyderabad: [17.385, 78.4867], pune: [18.5204, 73.8567], kolkata: [22.5726, 88.3639], gurugram: [28.4595, 77.0266], noida: [28.5355, 77.391],
};
/** Prefer results near the coach's city (HYBRIX_GEO_CITY, or the city the app sends). Not a hard limit. */
const boxFor = (city) => {
    const c = CITY_BOX[String(city ?? '').trim().toLowerCase()];
    return c ? `&viewbox=${c[1] - 0.45},${c[0] + 0.45},${c[1] + 0.45},${c[0] - 0.45}&bounded=0` : '';
};

export async function geocode(q, env = {}, fetchImpl = globalThis.fetch, city = '') {
    const near = city || env.HYBRIX_GEO_CITY || '';
    const key = `${q.toLowerCase()}|${String(near).toLowerCase()}`;
    if (cache.has(key)) return cache.get(key);
    const contact = String(env.HYBRIX_GEO_CONTACT || env.HYBRIX_VAPID_SUBJECT || env.OFFICIAL_EMAIL || 'navin@vinner.club').replace(/^mailto:/, '');
    const country = env.HYBRIX_GEO_COUNTRY === undefined ? 'in' : String(env.HYBRIX_GEO_COUNTRY);
    const run = chain.then(async () => {
        for (const t of geoTries(q)) {
            const wait = last + 1100 - Date.now();
            if (wait > 0) await new Promise((r) => setTimeout(r, wait));
            last = Date.now();
            const url = `https://nominatim.openstreetmap.org/search?format=jsonv2&limit=1${country ? `&countrycodes=${encodeURIComponent(country)}` : ''}${boxFor(near)}&q=${encodeURIComponent(t)}`;
            const signal = typeof AbortSignal !== 'undefined' && AbortSignal.timeout ? AbortSignal.timeout(8000) : undefined;
            const r = await fetchImpl(url, { headers: { 'user-agent': `Vinner/1.0 (${contact})`, 'accept-language': 'en' }, signal });
            if (r.status === 429 || r.status === 403) throw new Error('The map search is busy. Try again in a minute, or place the pin by hand.');
            if (!r.ok) continue;
            const j = await r.json();
            if (Array.isArray(j) && j[0]) return { lat: Number(j[0].lat), lng: Number(j[0].lon), label: String(j[0].display_name ?? '').slice(0, 160) };
        }
        return null;
    });
    chain = run.catch(() => undefined);
    const hit = await run;
    cache.set(key, hit);
    if (cache.size > 500) cache.delete(cache.keys().next().value);
    return hit;
}

/** Indian-style address from OpenStreetMap address parts (same rules as src/geo.ts formatPlace). */
export const formatPlace = (a = {}) => {
    const house = a.house_number || undefined;
    const road = a.road || a.pedestrian || a.footway || undefined;
    const building = a.building || a.amenity || a.apartments || undefined;
    const area = a.neighbourhood || a.suburb || a.quarter || a.residential || a.city_district || undefined;
    const city = a.city || a.town || a.village || a.municipality || a.county || a.state_district || undefined;
    const pin = String(a.postcode || '').replace(/\s/g, '') || undefined;
    const parts = [building, house && road ? `${house}, ${road}` : house || road, area, [city, pin].filter(Boolean).join(' ') || undefined];
    const out = [];
    for (const x of parts) if (x && !out.some((o) => o.toLowerCase().includes(String(x).toLowerCase()))) out.push(x);
    return { address: out.join(', '), house, area, city, pin };
};

/** The address at a spot on the map (Nominatim reverse), sharing the one-search-a-second queue and the cache. */
export async function reverseGeocode(lat, lng, env = {}, fetchImpl = globalThis.fetch) {
    const key = `r:${lat.toFixed(5)},${lng.toFixed(5)}`;
    if (cache.has(key)) return cache.get(key);
    const contact = String(env.HYBRIX_GEO_CONTACT || env.HYBRIX_VAPID_SUBJECT || env.OFFICIAL_EMAIL || 'navin@vinner.club').replace(/^mailto:/, '');
    const run = chain.then(async () => {
        const wait = last + 1100 - Date.now();
        if (wait > 0) await new Promise((r) => setTimeout(r, wait));
        last = Date.now();
        const signal = typeof AbortSignal !== 'undefined' && AbortSignal.timeout ? AbortSignal.timeout(8000) : undefined;
        const r = await fetchImpl(`https://nominatim.openstreetmap.org/reverse?format=jsonv2&zoom=18&addressdetails=1&lat=${lat.toFixed(6)}&lon=${lng.toFixed(6)}`, {
            headers: { 'user-agent': `Vinner/1.0 (${contact})`, 'accept-language': 'en' },
            signal,
        });
        if (r.status === 429 || r.status === 403) throw new Error('The map search is busy. Try again in a minute.');
        if (!r.ok) return null;
        const j = await r.json();
        if (!j || j.error || !j.address) return null;
        return { lat, lng, ...formatPlace(j.address), label: String(j.display_name ?? '').slice(0, 200) };
    });
    chain = run.catch(() => undefined);
    const hit = await run;
    cache.set(key, hit);
    if (cache.size > 500) cache.delete(cache.keys().next().value);
    return hit;
}
