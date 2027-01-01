// Settings > System: the activity log (who changed what) and insights for the technical admin.
// Built from hx_audit (sign-ins, maintenance, restores, backups, video quality, titles, client sign-ins...)
// and hx_records.updated_by (how much each person changed). Read only when the System tab asks for it.

const DAY = 864e5;
export const ACTION_GROUPS = {
    signin: ['login', 'login_failed', 'logout', 'tech_otp_sent', 'otp_failed'],
    changes: ['maintenance_on', 'maintenance_scheduled', 'maintenance_off', 'video_policy', 'roles', 'client_login', 'client_removed', 'client_added', 'gcal_connected', 'gcal_disconnected', 'gcal_options', 'gcal_error', 'client_calendar', 'email_verified', 'email_unverified', 'join_request', 'app_build', 'app_publish', 'app_settings', 'call_started', 'call_ended', 'email_sent', 'email_failed', 'password_changed', 'password_reset', 'password_reset_manual', 'reset_requested', 'reset_mail_failed', 'password_override_removed', 'tab_perms', 'session_policy_changed', 'signout_everywhere', 'password_set_by_tech', 'invite_created', 'invite_used', 'invite_emailed'],
    errors: ['api_error'],
    data: ['import', 'replace', 'export'],
    security: ['security_alert', 'security_settings'],
};

/** Who an actor is, for display. */
export const whoOf = (actor, names) => {
    if (actor === 'system') return { name: 'Vinner', role: 'Automatic', kind: 'system' };
    if (actor === 'admin') return { name: names.coach, role: 'Coach and admin', kind: 'admin' };
    if (actor === 'tech') return { name: names.tech, role: 'Technical admin', kind: 'tech' };
    if (actor && names.clients.has(actor)) return { name: names.clients.get(actor), role: 'Client', kind: 'client' };
    return { name: actor || 'Unknown', role: '', kind: 'other' };
};

/** Numbers for the insight cards. Pure, so it can be tested. */
export const buildInsights = ({ audit, changes, clients, now = Date.now() }) => {
    const d7 = now - 7 * DAY;
    const d14 = now - 14 * DAY;
    const t = (x) => Date.parse(x.at);
    const logins7 = audit.filter((x) => x.action === 'login' && t(x) >= d7);
    const failed7 = audit.filter((x) => x.action === 'login_failed' && t(x) >= d7);
    const byKind = { admin: 0, tech: 0, client: 0 };
    const clientIds = new Set(clients.map((c) => c.id));
    for (const x of logins7) {
        if (x.actor === 'admin') byKind.admin += 1;
        else if (x.actor === 'tech') byKind.tech += 1;
        else if (clientIds.has(x.actor)) byKind.client += 1;
    }
    const activeClients = new Set(logins7.filter((x) => clientIds.has(x.actor)).map((x) => x.actor));
    // Clients with a sign-in who haven't used it in 14 days (as far as the log goes back)
    const lastSeen = new Map();
    for (const x of audit) if (x.action === 'login' && clientIds.has(x.actor)) lastSeen.set(x.actor, Math.max(lastSeen.get(x.actor) ?? 0, t(x)));
    // (a sign-in created in the last 14 days doesn't count yet)
    const quiet = clients.filter((c) => c.hasLogin && !(c.loginSince && Date.parse(c.loginSince) >= d14) && (lastSeen.get(c.id) ?? 0) < d14).map((c) => ({ id: c.id, name: c.name, lastSeen: lastSeen.get(c.id) ? new Date(lastSeen.get(c.id)).toISOString() : null }));
    // Failed sign-ins: which usernames and addresses
    const tally = (list, f) => {
        const m = new Map();
        for (const x of list) {
            const k = f(x);
            if (k) m.set(k, (m.get(k) ?? 0) + 1);
        }
        return [...m.entries()].sort((a, b) => b[1] - a[1]).slice(0, 5).map(([k, n]) => ({ k, n }));
    };
    const failedUsers = tally(failed7, (x) => x.actor);
    const failedIps = tally(failed7, (x) => x.detail?.ip);
    const lastOf = (actions) => audit.find((x) => actions.includes(x.action)) ?? null; // audit is newest first
    // Busiest hours for sign-ins, India time, last 30 days
    const hours = Array.from({ length: 24 }, () => 0);
    for (const x of audit) if (x.action === 'login' && t(x) >= now - 30 * DAY) hours[new Date(t(x) + 5.5 * 3600e3).getUTCHours()] += 1;
    const changed = { admin: 0, tech: 0, client: 0 };
    const kinds = {};
    for (const c of changes) {
        const k = c.by === 'admin' ? 'admin' : c.by === 'tech' ? 'tech' : c.by && clientIds.has(c.by) ? 'client' : null;
        if (!k) continue;
        changed[k] += c.n;
        kinds[c.kind] = (kinds[c.kind] ?? 0) + c.n;
    }
    const backup = lastOf(['export']);
    return {
        signins7: { total: logins7.length, ...byKind, activeClients: activeClients.size },
        failed7: { total: failed7.length, users: failedUsers, ips: failedIps, alert: failed7.length >= 10 || failedIps.some((x) => x.n >= 8) },
        lastBackup: backup ? { at: backup.at, actor: backup.actor, records: backup.detail?.records ?? null, daysAgo: Math.floor((now - t(backup)) / DAY) } : null,
        lastRestore: lastOf(['replace', 'import']),
        lastMaintenance: lastOf(['maintenance_on', 'maintenance_scheduled']),
        lastVideoChange: lastOf(['video_policy']),
        quietClients: quiet,
        withLogin: clients.filter((c) => c.hasLogin).length,
        changes7: { ...changed, kinds },
        hours,
        logStarts: audit.length ? audit[audit.length - 1].at : null,
    };
};

/** A date in India time, e.g. "Fri 25 Dec, 3:15 pm". */
const when = (iso) => {
    const t = Date.parse(iso);
    return Number.isFinite(t) ? new Date(t).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata', weekday: 'short', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' }) : '';
};

/** One log entry in plain words. */
export const describe = (x) => {
    const d = x.detail ?? {};
    switch (x.action) {
        case 'login':
            return { text: 'Signed in', tone: 'info', group: 'signin' };
        case 'logout':
            return { text: 'Signed out', tone: 'info', group: 'signin' };
        case 'call_started':
            return { text: 'A video session started', tone: 'info', group: 'changes' };
        case 'call_ended':
            return { text: `A video call ended after ${Math.round((d.sec ?? 0) / 60)} min${d.relay ? ' (through the relay)' : ''}`, tone: 'info', group: 'changes' };
        case 'email_sent':
            return { text: `Sent a ${d.kind ?? ''} email`, tone: 'good', group: 'changes' };
        case 'email_failed':
            return { text: `Could not send a ${d.kind ?? ''} email: ${d.error ?? ''}`, tone: 'bad', group: 'changes' };
        case 'api_error':
            return { text: `Server error ${d.status ?? ''} on ${d.path ?? ''}`, tone: 'bad', group: 'errors' };
        case 'password_changed':
            return { text: 'Changed their password', tone: 'info', group: 'changes' };
        case 'password_reset':
            return { text: 'Reset their password with an emailed code', tone: 'info', group: 'changes' };
        case 'password_reset_manual':
            return { text: `Reset the password for ${d.target ?? 'someone'}`, tone: 'warn', group: 'changes' };
        case 'app_build':
            return { text: `Started a phone app build: ${(d.platforms ?? []).join(', ')} ${d.version ?? ''} (${d.build ?? ''})`, tone: 'info', group: 'changes' };
        case 'app_publish':
            return { text: `Published the phone apps: Android ${d.android ?? 'none'}${d.ios ? ', iPhone link set' : ''}`, tone: 'good', group: 'changes' };
        case 'app_settings':
            return { text: `Changed the phone app details: ${d.name ?? ''} ${d.appId ?? ''} ${d.version ?? ''}`, tone: 'info', group: 'changes' };
        case 'join_request':
            return { text: `${d.name ?? 'Someone'} asked to join ${d.plan ?? 'a plan'}`, tone: 'good', group: 'changes' };
        case 'email_unverified':
            return { text: `Took back the email confirmation for ${d.email ?? 'a client'}`, tone: 'warn', group: 'changes' };
        case 'login_failed':
            return { text: `Failed sign-in as “${x.actor}”`, tone: 'warn', group: 'signin' };
        case 'maintenance_on':
            return { text: `Turned maintenance mode on${d.endsAt ? ' until ' + when(d.endsAt) : ''}`, tone: 'warn', group: 'changes' };
        case 'maintenance_scheduled':
            return { text: `Planned maintenance${d.startsAt ? ' for ' + when(d.startsAt) : ''}${d.endsAt ? ' to ' + when(d.endsAt) : ''}`, tone: 'warn', group: 'changes' };
        case 'maintenance_off':
            return { text: 'Turned maintenance mode off', tone: 'good', group: 'changes' };
        case 'video_policy':
            return { text: `Changed video quality: ${d.mode ?? ''}${d.budgetGB ? `, ${d.budgetGB} GB budget` : ''}${d.maxLevel ? `, up to ${d.maxLevel}` : ''}`, tone: 'info', group: 'changes' };
        case 'roles':
            return { text: `Changed titles: ${d.coach?.title ?? ''} / ${d.tech?.name ?? ''}, ${d.tech?.title ?? ''}`, tone: 'info', group: 'changes' };
        case 'replace':
            return { text: `Restored a backup: ${d.records ?? '?'} records, ${d.removed ?? 0} removed`, tone: 'bad', group: 'data' };
        case 'import':
            return { text: `Loaded data into the database: ${d.records ?? '?'} records`, tone: 'warn', group: 'data' };
        case 'export':
            return { text: `Downloaded a backup (${d.records ?? '?'} records)`, tone: 'good', group: 'data' };
        case 'client_login':
            return { text: `${d.created ? 'Created' : 'Changed'} the sign-in for ${d.name ?? 'a client'}`, tone: 'info', group: 'changes' };
        case 'client_added':
            return { text: `Added client ${d.name ?? ''}`, tone: 'good', group: 'changes' };
        case 'client_removed':
            return { text: `Removed client ${d.name ?? ''}`, tone: 'bad', group: 'changes' };
        case 'email_settings':
            return { text: `Changed automatic emails to clients${d.on === false ? ': turned off' : ''}`, tone: 'info', group: 'changes' };
        case 'email_verified':
            return { text: `Verified their email ${d.email ?? ''}${d.how === 'google' ? ' with Google' : d.how === 'coach' ? ' (confirmed by the coach)' : ' with a code'}`, tone: 'good', group: 'changes' };
        case 'client_calendar':
            return { text: `${d.on ? 'Turned on' : 'Turned off'} Google Calendar events for their sessions`, tone: d.on ? 'good' : 'warn', group: 'changes' };
        case 'gcal_connected':
            return { text: `Connected Google Calendar${d.email ? ` (${d.email})` : ''}`, tone: 'good', group: 'changes' };
        case 'gcal_disconnected':
            return { text: 'Disconnected Google Calendar', tone: 'warn', group: 'changes' };
        case 'gcal_options':
            return { text: `Changed calendar invites${d.on === false ? ': turned off' : d.inviteClients === false ? ': not inviting clients' : ''}`, tone: 'info', group: 'changes' };
        case 'gcal_error':
            return { text: `Google Calendar problem: ${d.message ?? ''}`, tone: 'bad', group: 'changes' };
        case 'security_alert':
            return { text: `Security alert: ${d.title ?? ''}${d.body ? ` · ${d.body}` : ''}`, tone: 'bad', group: 'security' };
        case 'security_settings':
            return { text: `Changed security alerts${d.on === false ? ': turned off' : ''}`, tone: 'info', group: 'security' };
        case 'tech_otp_sent':
            return { text: 'A sign-in code was emailed to the technical admin', tone: 'info', group: 'signin' };
        case 'otp_failed':
            return { text: 'A wrong sign-in code was entered for the technical admin', tone: 'warn', group: 'signin' };
        case 'tab_perms':
            return { text: `Changed which tabs Navin can open`, tone: 'warn', group: 'changes' };
        case 'session_policy_changed':
            return { text: `Changed how long sign-ins last: Navin  h, clients  h`, tone: 'info', group: 'changes' };
        case 'signout_everywhere':
            return { text: 'Signed someone out of every device', tone: 'warn', group: 'changes' };
        case 'password_set_by_tech':
            return { text: `Set a new password for `, tone: 'warn', group: 'changes' };
        case 'invite_created':
            return { text: 'Created a sign-in invite for a client', tone: 'info', group: 'changes' };
        case 'invite_used':
            return { text: 'Opened a sign-in invite', tone: 'good', group: 'changes' };
        case 'invite_emailed':
            return { text: 'Emailed a sign-in invite to a client', tone: 'good', group: 'changes' };
        default:
            return { text: x.action.replace(/_/g, ' '), tone: 'info', group: 'changes' };
    }
};
