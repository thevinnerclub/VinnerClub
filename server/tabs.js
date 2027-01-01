// Which pages Navin may open. Amit switches them on and off (hx_meta `tab_perms` = { off: [ids], updatedAt, by });
// Amit himself always has everything. The ids are Navin's main menu entries and the Settings tabs.

/** Every tab Amit can switch. locked: always on, because Navin's own password and title live there. */
export const TAB_DEFS = [
    { id: 'sessions', label: 'Live sessions', group: 'coach' },
    { id: 'calendar', label: 'Calendar', group: 'coach' },
    { id: 'clients', label: 'Clients', group: 'coach' },
    { id: 'templates', label: 'Templates', group: 'coach' },
    { id: 'exercises', label: 'Exercises', group: 'coach' },
    { id: 'news', label: 'Announcements', group: 'coach' },
    { id: 'analytics', label: 'Analytics', group: 'coach' },
    { id: 'finance', label: 'Finance', group: 'coach' },
    { id: 'plans', label: 'Plans', group: 'coach' },
    { id: 'promote', label: 'Promote', group: 'coach' },
    { id: 'activity', label: 'Activity', group: 'coach' },
    { id: 'profile', label: 'My profile', group: 'coach' },
    { id: 'settings', label: 'Settings', group: 'coach', locked: true },
    { id: 'settings.clientapp', label: 'Settings: Client app', group: 'coach' },
    { id: 'settings.sessions', label: 'Settings: Sessions and calls', group: 'coach' },
    { id: 'settings.notify', label: 'Settings: Reminders and alerts', group: 'coach' },
    { id: 'settings.emails', label: 'Settings: Emails', group: 'coach' },
    { id: 'settings.calendar', label: 'Settings: Calendar', group: 'coach' },
    { id: 'settings.team', label: 'Settings: Team', group: 'coach', locked: true },
    { id: 'settings.system', label: 'Settings: System health', group: 'tech' },
    { id: 'settings.performance', label: 'Settings: Performance', group: 'tech' },
    { id: 'settings.usage', label: 'Settings: Data usage', group: 'tech' },
    { id: 'settings.video', label: 'Settings: Video quality', group: 'tech' },
    { id: 'settings.data', label: 'Settings: Data and backups', group: 'tech' },
];
const IDS = new Set(TAB_DEFS.map((t) => t.id));
export const isLocked = (id) => TAB_DEFS.some((t) => t.id === id && t.locked);
export const isTab = (id) => IDS.has(id);

/** Tab ids that were split into several: a saved old id keeps its meaning by switching off every part. */
export const TAB_ALIASES = { 'settings.connect': ['settings.emails', 'settings.calendar'] };
/** Replaces old tab ids by the ids they became. Unknown ids stay (cleanTabPerms drops them). */
export const migrateTabIds = (x) => (Array.isArray(x) ? x : []).flatMap((id) => (typeof id === 'string' && TAB_ALIASES[id]) || [id]);

/** A list of tab ids reduced to known, unlocked, unique ones (old ids are migrated first). */
export const cleanTabPerms = (x) => [...new Set(migrateTabIds(x).filter((id) => typeof id === 'string' && IDS.has(id) && !isLocked(id)))];

/** Which tab an API request belongs to, or null when it is not tied to one. */
export const tabForRequest = (method, path) => {
    const p = String(path ?? '');
    if (p === '/api/approvals' || p.startsWith('/api/approvals/') || p === '/api/geocode' || p === '/api/invites' || p.startsWith('/api/invites/')) return 'clients';
    if (p === '/api/activity/mine') return 'activity';
    if (p === '/api/emails' || p.startsWith('/api/emails/')) return 'settings.emails';
    if (p.startsWith('/api/google/')) return 'settings.calendar';
    if (p === '/api/reminders/test') return 'settings.notify';
    if (p === '/api/perf' && method === 'GET') return 'settings.performance';
    if (p === '/api/usage') return 'settings.usage';
    if (p === '/api/video/policy' && method === 'POST') return 'settings.video';
    if (p === '/api/system' || p === '/api/system/maintenance' || p === '/api/activity') return 'settings.system';
    if (p === '/api/data/summary' || p === '/api/import' || p === '/api/export') return 'settings.data';
    return null;
};

/** Which tab owns a stored record (for writes through /api/sync), or null for shared records. */
export const tabForKind = (kind, id) => {
    if (kind === 'invoices' || kind === 'expenses') return 'finance';
    if (kind === 'announcements') return 'news';
    if (kind === 'templates') return 'templates';
    if (kind === 'library') return 'exercises';
    if (kind === 'clients') return 'clients';
    if (kind === 'settings') return { plans: 'plans', promo: 'promote', clientLook: 'settings.clientapp', reports: 'settings.sessions', notify: 'settings.notify' }[id] ?? null;
    return null;
};

/** The kinds of client PDF Navin can email, and the tab each one belongs to (he needs that tab switched on). */
export const DOC_TABS = { invoice: 'finance', schedule: 'sessions', session: 'sessions', timing: 'sessions' };
export const docTab = (kind) => (Object.hasOwn(DOC_TABS, kind) ? DOC_TABS[kind] : null);