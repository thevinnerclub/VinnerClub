// The trainer's Activity tab: the audit log narrowed to Navin's own actions and to events about his own clients.
// Nothing here records anything new. Tech admin actions, tech-only events, other trainers' clients and address details never pass.

/** What Navin (actor "admin") may see of his own actions. clientKey: the detail field naming the client the event is about. */
const OWN = {
    login: null,
    logout: null,
    password_changed: null,
    password_reset: null,
    email_settings: null,
    gcal_connected: null,
    gcal_disconnected: null,
    gcal_options: null,
    roles: null,
    invite_created: 'id',
    invite_emailed: 'id',
    invite_mail_failed: 'id',
    email_sent: 'client',
    email_failed: 'client',
    client_added: 'id',
    client_removed: 'id',
    client_login: 'id',
    client_access: 'id',
    client_approved: 'id',
    email_unverified: 'client',
};
/** What a client of his may appear with (the client is the actor). */
const CLIENT = new Set(['login', 'logout', 'password_changed', 'password_reset', 'invite_used', 'email_verified', 'client_calendar', 'email_failed', 'reset_mail_failed']);
/** Automatic emails to his clients (the server is the actor). */
const SYSTEM = new Set(['email_sent', 'email_failed']);

/** Every event name that can appear in his view (for the filter list). */
export const TRAINER_EVENTS = new Set([...Object.keys(OWN), 'password_reset_manual', ...CLIENT, ...SYSTEM]);

const ADDRESS_KEY = /^(ip|ips|ua|user_?agent|device|fingerprint|fp|host|hostname)$/i;

/** The ids of the clients that belong to this trainer (clients with no trainer set count as his, like everywhere else), deleted ones too. */
export const ownClientIds = (clients, trainerId) => new Set(clients.filter((c) => c?.id && (!c.trainerId || c.trainerId === trainerId)).map((c) => c.id));

/** Whether a raw audit entry belongs in the trainer's view. */
export const trainerAllows = (mine) => (x) => {
    const d = x.detail ?? {};
    if (x.actor === 'admin') {
        if (x.action === 'password_reset_manual') return typeof d.target === 'string' && d.target.startsWith('client:') && mine.has(d.target.slice(7));
        if (!Object.hasOwn(OWN, x.action)) return false;
        const key = OWN[x.action];
        return key === null || mine.has(String(d[key] ?? ''));
    }
    if (x.actor === 'system') return SYSTEM.has(x.action) && mine.has(String(d.client ?? ''));
    return typeof x.actor === 'string' && mine.has(x.actor.replace(/^client:/, '')) && CLIENT.has(x.action);
};

/** An entry with no addresses, and with the first person wording for a reset he did. */
export const trainerShape = (names) => (e) => {
    const detail = Object.fromEntries(Object.entries(e.detail ?? {}).filter(([k]) => !ADDRESS_KEY.test(k)));
    let text = e.text;
    if (e.action === 'password_reset_manual') text = `${e.who.name} reset the password for ${names.clients.get(String(detail.target ?? '').slice(7)) ?? 'a client'}`;
    return { ...e, ip: null, detail, text };
};
