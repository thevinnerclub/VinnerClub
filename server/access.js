// Who may use the client app: Gmail addresses verify themselves with a code, every other address needs
// approval from Navin or Amit. Status comes from the client record alone (no email service needed to read it).
import { emailVerified } from './gcal.js';

const SHAPE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const GMAIL = new Set(['gmail.com', 'googlemail.com']);

/** Is this a Google mail address (exact domain gmail.com or googlemail.com)? */
export const isGmail = (email) => {
    const e = String(email ?? '').trim().toLowerCase();
    if (!SHAPE.test(e)) return false;
    const at = e.lastIndexOf('@');
    return at > 0 && GMAIL.has(e.slice(at + 1));
};

/** The access a new or re-addressed client starts with. */
export const initialAccess = (email, at = new Date().toISOString()) => ({ status: 'pending', how: isGmail(email) ? 'gmail-code' : 'approval', at });

/** 'verified' | 'pending' | 'approved' | 'rejected'. A record without `access` is an existing client: verified. */
export const accessStatus = (c) => {
    const a = c?.access;
    if (!a || typeof a !== 'object') return 'verified';
    if (a.status === 'rejected') return 'rejected';
    if (a.how === 'existing') return 'verified';
    if (isGmail(c.email)) return emailVerified(c) ? 'verified' : 'pending';
    return a.status === 'approved' ? 'approved' : 'pending';
};

/** Blocking of pending clients is only on when HYBRIX_REQUIRE_VERIFIED is '1' or 'true'. */
export const requireVerified = (env = {}) => ['1', 'true'].includes(String(env.HYBRIX_REQUIRE_VERIFIED ?? '').trim().toLowerCase());

/** What the app may show about a client's access. */
export const publicAccess = (c) => ({ status: accessStatus(c), how: c?.access?.how ?? (c?.access ? '' : 'existing'), email: String(c?.email ?? '').trim(), isGmail: isGmail(c?.email) });
