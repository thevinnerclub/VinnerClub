// How the app's data is stored: every client, session, invoice, log... is one record (kind + id + JSON data).
// Shared settings (coach profile, theme, progression rules, report settings) are records of kind "settings".
export const COLLECTIONS = ['clients', 'templates', 'sessions', 'invoices', 'expenses', 'library', 'logs', 'weights', 'announcements', 'asks', 'joins'];
export const SETTINGS = ['trainer', 'progression', 'theme', 'reports', 'clientLook', 'notify', 'guestLinks', 'hours', 'plans', 'promo', 'version'];
export const CLIENT_KINDS = ['sessions', 'invoices', 'logs', 'weights', 'asks'];

/** Which client a record belongs to (for access control), or null for coach-wide data. */
export const clientOf = (kind, id, data) => {
    if (kind === 'clients') return id;
    if (CLIENT_KINDS.includes(kind) && data && typeof data.clientId === 'string') return data.clientId;
    return null;
};

export const validKind = (kind, id) =>
    typeof id === 'string' && id.length > 0 && id.length <= 100 && (COLLECTIONS.includes(kind) || (kind === 'settings' && SETTINGS.includes(id)));

/** The whole app state as records, in order. */
export const stateToRecords = (state) => {
    const out = [];
    if (!state || typeof state !== 'object') return out;
    for (const kind of COLLECTIONS) {
        const list = Array.isArray(state[kind]) ? state[kind] : [];
        for (const item of list) if (item && typeof item.id === 'string') out.push({ kind, id: item.id, data: item, deleted: false });
    }
    for (const id of SETTINGS) {
        const v = id === 'version' ? { value: state.version } : state[id];
        if (v !== undefined && v !== null) out.push({ kind: 'settings', id, data: v, deleted: false });
    }
    return out;
};

/** JSON with sorted keys, so two copies of the same data compare equal whatever order the keys came in. */
export const stable = (v) => {
    if (v === null || typeof v !== 'object') return JSON.stringify(v) ?? 'null';
    if (Array.isArray(v)) return `[${v.map((x) => (x === undefined ? 'null' : stable(x))).join(',')}]`;
    return `{${Object.keys(v).filter((k) => v[k] !== undefined).sort().map((k) => `${JSON.stringify(k)}:${stable(v[k])}`).join(',')}}`;
};
