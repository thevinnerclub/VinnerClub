import type { Gender } from './fun/clientLook';
import type { WorkHours } from './workHours';
import type { TimingEvent } from './pdf/docs';
import { DEFAULT_THEME, type AppTheme } from './fun/appTheme';
import { DEMO_PASSWORD, makeLogin, type ClientLogin } from './auth';
import { addAnimations, addExtra, addFamous, linkAnimations, buildLibrary, seedProgram, type LibraryExercise } from './exerciseLibrary';
import { DEFAULT_RULES, liveSessionLog, PRESETS, seedLogs, type ExerciseLog, type ProgressionRules, type WorkoutLog } from './workouts';

export type Focus = 'Strength' | 'Conditioning' | 'Cross training' | 'Mobility';
export type Level = 'Beginner' | 'Intermediate' | 'Advanced';
export type SessionStatus = 'scheduled' | 'live' | 'completed' | 'missed' | 'cancelled';
export type InvoiceStatus = 'paid' | 'pending' | 'overdue';

export interface HistoryItem {
    id: string;
    period: string;
    title: string;
    detail: string;
}

export interface Certification {
    id: string;
    name: string;
    issuer: string;
    year: string;
}

export interface SocialLink {
    id: string;
    label: string;
    url: string;
}

/** The portal owner (admin). */
export interface Trainer {
    id: string;
    name: string;
    title: string;
    email: string;
    phone: string;
    bio: string; // one-line tagline
    location: string;
    experienceYears: number;
    specialties: string[];
    about: string;
    history: HistoryItem[];
    certifications: Certification[];
    socials: SocialLink[];
    /** Profile photo: a small square JPEG as a data URL. Clients see it too. */
    photo?: string;
}

/** What a client agreed to receive by email (sent by the backend later). */
export interface EmailPrefs {
    reminders: boolean;
    invoices: boolean;
    plans: boolean;
    calendar: boolean;
}

export interface Client {
    id: string;
    trainerId: string;
    name: string;
    email: string;
    phone: string; // required, used for login later
    address: string;
    goal: string;
    level: Level;
    plan: string;
    monthlyFee: number;
    weightKg: number;
    joined: string; // ISO date
    emailPrefs: EmailPrefs;
    /** The client's own exercise list, picked by the trainer. Shown under My program. */
    program: Exercise[];
    /** The client's own progression steps; unset means the coach default. */
    progression?: ProgressionRules;
    /** Sign-in created by the admin; only a salted hash of the password is kept. */
    login?: ClientLogin;
    /** Target body weight, shown on the body weight graph. */
    goalWeightKg?: number;
    /** Set by Navin. Changes the client's default colours, greeting and quotes. */
    gender?: Gender;
    /** The client's own colour choice: 'auto', 'coach' or a palette name. */
    look?: string;
    /** Linked to another client (a couple, family). Set on both of them by Navin. */
    link?: ClientLink;
    /** When the client last marked Navin's messages as read. */
    annSeenAt?: string;
    /** Profile photo: a small square JPEG as a data URL. */
    photo?: string;
    /** Where the client is, for the map on the Clients page. Only admins see other clients' locations. */
    geo?: ClientGeo;
    /** Set by the server when the client confirms their email (Google sign-in or a code). */
    emailVerified?: { email: string; at: string; how: 'google' | 'code' | 'coach' };
    /** Set by the server: whether this client may use the app (Gmail by code, other addresses by approval). */
    access?: { status: 'verified' | 'pending' | 'approved' | 'rejected'; how: string; at: string; by?: string };
    /** When the client finished their own profile after signing in. */
    profileDone?: string;
    /** Number Navin calls, if not the sign-in mobile. */
    callPhone?: string;
    /** The membership plan they joined on (Plans page). */
    planId?: string;
    /** Number for WhatsApp, if not the sign-in mobile. */
    whatsapp?: string;
}

/** The number to call (falls back to the sign-in mobile). */
export const callOf = (c: Pick<Client, 'phone' | 'callPhone'>) => (c.callPhone?.trim() || c.phone || '').trim();
/** The WhatsApp number (falls back to the sign-in mobile). */
export const waOf = (c: Pick<Client, 'phone' | 'whatsapp'>) => (c.whatsapp?.trim() || c.phone || '').trim();
export const telHref = (n: string) => `tel:${n.replace(/[^\d+]/g, '')}`;
/** wa.me link; a bare 10-digit number is taken as Indian. */
export const waHref = (n: string, text?: string) => {
    const d = n.replace(/\D/g, '');
    return `https://wa.me/${d.length === 10 ? `91${d}` : d}${text ? `?text=${encodeURIComponent(text)}` : ''}`;
};

/** Only a verified email gets calendar events and emails (and only while it's still the same email). */
export const isEmailVerified = (c: Pick<Client, 'email' | 'emailVerified'> | undefined) =>
    !!c?.email && !!c.emailVerified?.email && c.emailVerified.email === c.email.trim().toLowerCase();

export type AccessStatus = 'verified' | 'pending' | 'approved' | 'rejected';
export const isGmail = (email: string | undefined) => /^[^\s@]+@(gmail|googlemail)\.com$/i.test((email ?? '').trim());
/** Same rule as the server (server/access.js): a client without `access` is an existing, verified client. */
export const accessStatusOf = (c: Pick<Client, 'email' | 'emailVerified' | 'access'>): AccessStatus => {
    const a = c.access;
    if (!a) return 'verified';
    if (a.status === 'rejected') return 'rejected';
    if (a.how === 'existing') return 'verified';
    if (isGmail(c.email)) return isEmailVerified(c) ? 'verified' : 'pending';
    return a.status === 'approved' ? 'approved' : 'pending';
};
export const accessLabel = (c: Pick<Client, 'email' | 'emailVerified' | 'access'>) => {
    const s = accessStatusOf(c);
    return s === 'verified' ? 'Verified' : s === 'approved' ? 'Approved' : s === 'rejected' ? 'Rejected' : isGmail(c.email) ? 'Waiting for Gmail code' : 'Pending approval';
};

export interface ClientGeo {
    lat: number;
    lng: number;
    /** Found from the address, or placed on the map by hand. */
    source: 'address' | 'pin';
    /** The address it was found from (to spot a changed address). */
    addr?: string;
    /** What the map search matched. */
    label?: string;
    at: string;
}

/** Demo clients' locations (approximate), added to saved demo data on upgrade. */
export const SEED_GEO: Record<string, { addr: string; lat: number; lng: number }> = {
    'c-1': { addr: '14, 3rd Cross, Indiranagar, Bengaluru 560038', lat: 12.9784, lng: 77.6408 },
    'c-2': { addr: 'B-402, Prestige Shantiniketan, Whitefield, Bengaluru 560048', lat: 12.9913, lng: 77.7276 },
    'c-3': { addr: '7, 5th Block, Koramangala, Bengaluru 560095', lat: 12.9352, lng: 77.6245 },
    'c-4': { addr: '21, 9th Cross, JP Nagar 2nd Phase, Bengaluru 560078', lat: 12.9077, lng: 77.5856 },
    'c-5': { addr: '22, 27th Main, HSR Layout, Bengaluru 560102', lat: 12.9116, lng: 77.6474 },
    'c-6': { addr: '9, Sankey Road, Sadashivanagar, Bengaluru 560080', lat: 13.0068, lng: 77.5813 },
};
/** Earlier demo addresses (outside Bengaluru), so saved demo data keeps its pins. */
const OLD_SEED_GEO: Record<string, { addr: string; lat: number; lng: number }> = {
    'c-3': { addr: '7, Pali Hill, Bandra West, Mumbai 400050', lat: 19.0681, lng: 72.8262 },
    'c-4': { addr: 'C-21, Sector 50, Noida 201301', lat: 28.5713, lng: 77.3646 },
    'c-5': { addr: '22, Chapel Road, Bandra West, Mumbai 400050', lat: 19.0547, lng: 72.8285 },
    'c-6': { addr: '9, Golf Links, New Delhi 110003', lat: 28.5996, lng: 77.2295 },
};
const seedGeo = (id: string, address: string): ClientGeo | undefined => {
    const g = [SEED_GEO[id], OLD_SEED_GEO[id]].find((x) => x && x.addr === address);
    return g ? { lat: g.lat, lng: g.lng, source: 'address', addr: g.addr, at: '2026-12-24T00:00:00.000Z' } : undefined;
};

/** A message from Navin to all clients or to chosen ones. */
export interface Announcement {
    id: string;
    title: string;
    body: string;
    /** 'all', or the clients it is for. */
    to: 'all' | string[];
    createdAt: string;
    updatedAt?: string;
    important?: boolean;
    pinned?: boolean;
    /** Also sent as a phone alert to clients who turned alerts on (only when first posted). */
    alert?: boolean;
    /** Clients stop seeing it after this time. Unset: shown until Navin deletes it. */
    expiresAt?: string;
}
/** Still showing to clients (not past its end time). */
export const annActive = (a: Announcement, now = Date.now()) => !a.expiresAt || new Date(a.expiresAt).getTime() > now;
export const announcementFor = (a: Announcement, clientId: string) => a.to === 'all' || (Array.isArray(a.to) && a.to.includes(clientId));
const seedAnnouncements = (now: Date): Announcement[] => [
    {
        id: 'an-1',
        title: 'Christmas week timings',
        body: 'No sessions on 25 Dec. Everything else runs as usual, and there is an extra open class on Saturday 26 Dec at 8 am. Merry Christmas!',
        to: 'all',
        createdAt: new Date(now.getTime() - 26 * 3600e3).toISOString(),
        pinned: true,
    },
    {
        id: 'an-2',
        title: 'Form check this week',
        body: 'Great progress on your deadlifts this month. Film one working set this week and send it to me in the chat.',
        to: ['c-2', 'c-4'],
        createdAt: new Date(now.getTime() - 3 * 3600e3).toISOString(),
        expiresAt: new Date(now.getTime() + 2 * 864e5).toISOString(),
    },
];

export type Relation = 'partner' | 'spouse' | 'family' | 'friend';
export const RELATIONS: Array<[Relation, string]> = [
    ['spouse', 'Spouse'],
    ['partner', 'Partner'],
    ['family', 'Family'],
    ['friend', 'Friend'],
];
export const relationLabel = (r?: Relation) => RELATIONS.find(([k]) => k === r)?.[1] ?? 'Linked';

export interface ClientLink {
    clientId: string;
    /** Kept here so a client can see who they are linked to without seeing that client's record. */
    name: string;
    relation: Relation;
    /** New invoices for either of them default to one joint invoice. */
    billTogether: boolean;
}

/** One person's part of a joint invoice. */
export interface InvoiceLine {
    clientId: string;
    name: string;
    description: string;
    amount: number;
}

/** How the portal looks and behaves for clients. Set by Navin in Settings. */
export interface ClientLookSettings {
    /** Default colours: a palette name, or 'coach' for the coach's own colours. */
    femaleLook: string;
    maleLook: string;
    otherLook: string;
    /** Clients may pick their own colours in My profile. */
    allowOwnColours: boolean;
    showBanner: boolean;
    /** Seconds the banner stays before folding away; 0 keeps it open. */
    bannerSeconds: number;
    /** Playful greetings and quotes (written for women and men); off uses calm, neutral ones. */
    funCopy: boolean;
    /** The workout card in the banner. */
    workoutCard: boolean;
    /** The exercise animation that pops up when a new exercise starts in a live session. */
    exerciseIntro: boolean;
    /** Confetti and celebration screens. */
    celebrations: boolean;
    /** Achievement cards clients can share as a story (first workout, streaks, calories…). */
    shareCards?: boolean;
    /** A note from Navin at the top of every client's My sessions. Empty hides it. */
    welcomeNote: string;
    /** Off: no moving banners or slides, exercises as still pictures, no confetti. */
    animations: boolean;
    /** Clients may rearrange the sections of their own pages. */
    clientsArrange: boolean;
    /** Navin's section order and hidden sections for each client page. */
    layouts: Record<string, PageLayout>;
}
export interface PageLayout {
    order: string[];
    hidden: string[];
    /** When Navin last changed it; newer than a client's own layout means his wins. */
    at: number;
}
export const DEFAULT_CLIENT_LOOK: ClientLookSettings = {
    femaleLook: 'Hot pink',
    maleLook: 'Electric blue',
    otherLook: 'coach',
    allowOwnColours: true,
    showBanner: true,
    bannerSeconds: 20,
    funCopy: true,
    workoutCard: true,
    exerciseIntro: true,
    celebrations: true,
    shareCards: true,
    welcomeNote: '',
    animations: true,
    clientsArrange: true,
    layouts: {},
};
export const lookOf = (s: { clientLook?: ClientLookSettings }): ClientLookSettings => ({ ...DEFAULT_CLIENT_LOOK, ...(s.clientLook ?? {}) });

/** A body weight weigh-in. One per client per day. */
export interface WeightEntry {
    id: string;
    clientId: string;
    /** Local date, YYYY-MM-DD. */
    date: string;
    kg: number;
    note?: string;
    by: 'client' | 'trainer';
}

export interface Exercise {
    id: string;
    /** The library exercise this was added from, if any. */
    libraryId?: string;
    name: string;
    sets: number;
    reps: string;
    load: string;
    rest: string;
}

export interface Template {
    id: string;
    trainerId: string;
    name: string;
    focus: Focus;
    description: string;
    durationMin: number;
    exercises: Exercise[];
    visibility: 'shared' | 'assigned';
    clientIds: string[];
    updated: string; // ISO
}

export interface Session {
    id: string;
    trainerId: string;
    clientId: string;
    templateId: string;
    start: string; // ISO
    durationMin: number;
    status: SessionStatus;
    /** Set when the session is part of a group class: all sessions of the class share it. */
    groupId?: string;
    groupName?: string;
    /** Legacy external meeting link from v1. Calls now run inside the app. */
    meetLink?: string;
    startedAt?: string; // ISO, when live began
    minutesAttended?: number;
    calories?: number;
    notes?: string;
    currentExercise?: number;
    /** Sets Navin logged during the live call; saved to the workout log when the session ends. */
    liveLog?: ExerciseLog[];
    /** Rest timer end (epoch ms), started when a set is ticked. */
    restUntil?: number;
    /** A client's request to move this session, waiting for Navin. */
    request?: SessionRequest;
    /** Where the session was before Navin moved it, and why. */
    movedFrom?: string;
    moveReason?: string;
    cancelledBy?: 'trainer' | 'client';
    cancelReason?: string;
    cancelledAt?: string;
    /** Navin has seen a client's cancellation. */
    seenByTrainer?: boolean;
    /** Started on the spot by Navin, not booked ahead. */
    unplanned?: boolean;
    /** Everything that happened during the live session (sets, rests, exercise changes), for the timing report. */
    timeline?: TimingEvent[];
    /** Length of the rest that is running, in seconds. */
    restFor?: number;
    /** The client finished the last exercise. */
    workoutDone?: boolean;
    endedAt?: string;
    /** Booked from a client's request (SessionAsk id). */
    askId?: string;
    /** Someone without a Vinner account who joined with the meet link (clientId is "g-..."). */
    guest?: GuestInfo;
    /** This session's own exercise list, when Navin added or removed exercises live (or builds it as he goes).
     *  Replaces the workout's list for this session only; the workout itself is not changed. */
    exercises?: Exercise[];
    /** Name shown for a session's own list (defaults to the workout's name, or "Custom workout"). */
    planName?: string;
    /** A registered client who came in with the meet link (no ring: they are already on the call page). */
    viaLink?: boolean;
}

/** What a guest typed in before joining. */
export interface GuestInfo {
    name: string;
    phone: string;
    email?: string;
    note?: string;
    joinedAt: string;
}

export const isGuestId = (id: string) => id.startsWith('g-');

/** One record per id (the last one wins). Two copies of a session would show the same client twice on the call. */
export const uniqueById = <T extends { id: string }>(list: T[]): T[] => {
    const seen = new Map<string, number>();
    list.forEach((x, i) => seen.set(x.id, i));
    return seen.size === list.length ? list : list.filter((x, i) => seen.get(x.id) === i);
};
export const withUniqueSessions = (s: AppState): AppState => {
    const u = uniqueById(s.sessions);
    return u === s.sessions ? s : { ...s, sessions: u };
};

/** templateId of a session that starts with no exercises: Navin adds them live, one by one. */
export const LIVE_WORKOUT = '__live';

/** The workout a session runs: its own live-edited list when it has one, else its workout (template). */
export const sessionPlan = (st: { templates: Template[] }, s: Session): Template | undefined => {
    const t = st.templates.find((k) => k.id === s.templateId);
    if (!s.exercises && (t || s.templateId !== LIVE_WORKOUT)) return t;
    return {
        id: t?.id ?? LIVE_WORKOUT,
        trainerId: s.trainerId,
        name: s.planName ?? t?.name ?? 'Custom workout',
        focus: t?.focus ?? 'Cross training',
        description: t?.description ?? '',
        durationMin: t?.durationMin ?? s.durationMin,
        exercises: s.exercises ?? [],
        visibility: 'assigned',
        clientIds: [],
        updated: t?.updated ?? s.start,
    };
};

/** A guest's session details, shaped like a client so the live screens can show them. Nothing is saved as a client. */
export const guestAsClient = (s: Session): Client => ({
    id: s.clientId,
    trainerId: s.trainerId,
    name: s.guest?.name || 'Guest',
    email: s.guest?.email ?? '',
    phone: s.guest?.phone ?? '',
    address: '',
    goal: s.guest?.note ?? '',
    level: 'Beginner',
    plan: 'Guest',
    monthlyFee: 0,
    weightKg: 70,
    joined: s.guest?.joinedAt ?? s.start,
    emailPrefs: { reminders: false, invoices: false, plans: false, calendar: false },
    program: [],
});

/** The client for a session, or the guest who joined it. */
export const sessionClient = (state: AppState, s: Session): Client | undefined =>
    state.clients.find((c) => c.id === s.clientId) ?? (s.guest ? guestAsClient(s) : undefined);

/** A client by id, or a guest (from their session). */
export const clientById = (state: AppState, id: string): Client | undefined => {
    const c = state.clients.find((x) => x.id === id);
    if (c || !isGuestId(id)) return c;
    const s = state.sessions.find((x) => x.clientId === id && x.guest);
    return s ? guestAsClient(s) : undefined;
};

/** A client asks for a session: why, and the times that suit them. Navin books one or declines. */
export interface SessionAsk {
    id: string;
    trainerId: string;
    clientId: string;
    reason: string;
    /** Times that suit the client, best first (1 to 3). */
    times: string[];
    durationMin: number;
    at: string;
    status: 'pending' | 'approved' | 'declined' | 'withdrawn';
    /** Navin's note to the client. */
    reply?: string;
    /** The session Navin booked for it. */
    sessionId?: string;
    decidedAt?: string;
}
export const ASK_DURATIONS = [30, 45, 60, 75, 90];

export interface SessionRequest {
    kind: 'reschedule';
    reason: string;
    /** The time the client would like instead, if they gave one. */
    preferred?: string;
    at: string;
    status: 'pending' | 'declined';
    /** Navin's note when he keeps the original time. */
    reply?: string;
}

export interface Invoice {
    id: string;
    clientId: string;
    period: string; // e.g. "2026-12"
    description: string;
    amount: number;
    issued: string;
    due: string;
    status: InvoiceStatus;
    paidOn?: string;
    /** When the invoice PDF was sent, and how. */
    sent?: Array<{ at: string; via: SendVia }>;
    /** Joint invoice: everyone it covers (clientId is the one billed), with one line each. */
    memberIds?: string[];
    lines?: InvoiceLine[];
}

/** Everyone an invoice covers. */
export const invoiceMembers = (i: Invoice) => (i.memberIds?.length ? i.memberIds : [i.clientId]);
/** "Priya Sharma & Arjun Nair" for a joint invoice, else the client's name. */
export const invoiceName = (state: { clients: Array<{ id: string; name: string }> }, i: Invoice) =>
    i.lines?.length ? i.lines.map((l) => state.clients.find((c) => c.id === l.clientId)?.name ?? l.name).join(' & ') : state.clients.find((c) => c.id === i.clientId)?.name ?? 'Client';

export type SendVia = 'email' | 'whatsapp' | 'share' | 'download';

/** Admin settings for PDFs sent to clients. */
export interface ReportSettings {
    /** After each live session, prepare the workout timing report to send to the client. */
    timingAfterSession: boolean;
    /** After each live session, offer to send the client their session report PDF (on unless switched off). */
    afterSession?: boolean;
    /** Shown under "How to pay" on invoices, e.g. a UPI ID or bank details. */
    paymentNote: string;
}
export const DEFAULT_REPORTS: ReportSettings = { timingAfterSession: false, paymentNote: '' };

export interface Expense {
    id: string;
    date: string;
    category: string;
    description: string;
    amount: number;
}

export interface AppState {
    version: number;
    trainer: Trainer;
    clients: Client[];
    templates: Template[];
    sessions: Session[];
    invoices: Invoice[];
    expenses: Expense[];
    library: LibraryExercise[];
    /** Workouts the clients logged: weight and reps per set. */
    logs: WorkoutLog[];
    /** Coach default progression steps for suggestions. */
    progression: ProgressionRules;
    /** Portal colours chosen by the admin. */
    theme: AppTheme;
    /** Body weight weigh-ins. */
    weights: WeightEntry[];
    reports: ReportSettings;
    /** Look and feel for clients. */
    clientLook: ClientLookSettings;
    /** Navin's messages to clients. */
    announcements: Announcement[];
    /** Clients asking Navin for a session (he books it or says no). */
    asks?: SessionAsk[];
    /** Navin's working hours and time off (unset: no hours, nothing greyed out). */
    hours?: WorkHours;
    /** Notifications for the coach (session reminders). */
    notify?: NotifySettings;
    /** Guest links for live sessions. Admin only: synced to Navin's devices, never sent to clients. */
    guestLinks?: GuestSettings;
    /** Membership plans Navin sells on the About page. */
    plans?: PlanSettings;
    /** People who picked a plan on the About page and asked to join. Admin only. */
    joins?: JoinRequest[];
    /** Navin's promotion kit: web address used in messages, his own messages and post edits. Admin only. */
    promo?: PromoSettings;
}

export interface PromoMessage {
    id: string;
    title: string;
    text: string;
    channel: string;
    at: string;
}
export interface PromoSettings {
    /** The public web address, e.g. https://vinner.club (used in links on posts and messages). */
    siteUrl?: string;
    /** Navin's own saved messages. */
    saved?: PromoMessage[];
    /** His changes to the ready-made messages, by template id. */
    edits?: Record<string, string>;
    /** His changes to the post and story designs, by design id. */
    posts?: Record<string, { eyebrow?: string; headline?: string; sub?: string; bullets?: string; cta?: string; badge?: string; showContact?: boolean }>;
}

// ---- Membership plans (Navin designs them; new people pick one on the About page) ----
export type PlanBilling = 'week' | 'month' | 'quarter' | 'half' | 'year' | 'once';
export const BILLING: Record<PlanBilling, { label: string; per: string; months: number }> = {
    week: { label: 'Every week', per: '/week', months: 12 / 52 },
    month: { label: 'Every month', per: '/month', months: 1 },
    quarter: { label: 'Every 3 months', per: '/3 months', months: 3 },
    half: { label: 'Every 6 months', per: '/6 months', months: 6 },
    year: { label: 'Every year', per: '/year', months: 12 },
    once: { label: 'One-time', per: ' one-time', months: 0 },
};
export type PlanKind = 'one' | 'group' | 'hybrid' | 'program' | 'other';
export const PLAN_KINDS: Array<[PlanKind, string]> = [
    ['one', '1-on-1 coaching'],
    ['group', 'Group classes'],
    ['hybrid', '1-on-1 + group'],
    ['program', 'Plan only (self-guided)'],
    ['other', 'Something else'],
];
export const PLAN_COLORS = ['#2F6BFF', '#FF5A1F', '#12B76A', '#9B51E0', '#E5468E', '#111827'];
export interface MembershipPlan {
    id: string;
    name: string;
    tagline?: string;
    /** Price in rupees for one billing period. */
    price: number;
    /** "Was" price, shown struck out. */
    mrp?: number;
    billing: PlanBilling;
    kind: PlanKind;
    /** Sessions a week; 0 or unset = flexible / not fixed. */
    perWeek?: number;
    sessionMin?: number;
    features: string[];
    /** Offer line, e.g. "First session free". */
    offer?: string;
    /** Ribbon, e.g. "Most popular". */
    badge?: string;
    /** Seats left; unset = no limit. */
    spots?: number;
    color?: string;
    visible: boolean;
    order: number;
    createdAt: string;
    updatedAt: string;
}
export interface PlanSettings {
    list: MembershipPlan[];
    /** Take join requests from the About page. */
    joinOn: boolean;
    intro?: string;
    /** How paying works, shown before and after asking to join. */
    payNote?: string;
    /** "Need a custom plan?" card under the plans. */
    custom?: CustomPlanSettings;
    /** The example plans were added once (so deleting them all doesn't bring them back). */
    seeded?: boolean;
}
export interface CustomPlanSettings {
    on: boolean;
    title: string;
    text: string;
    /** Starting price shown as "From ₹X"; unset = "Price after a chat". */
    fromPrice?: number;
    points: string[];
}
export const DEFAULT_CUSTOM_PLAN: CustomPlanSettings = {
    on: true,
    title: 'Need a custom plan?',
    text: 'Tell me your goal, your schedule and any injuries. I will build a training plan just for you and share the price.',
    points: ['Built around your goal and timetable', 'Mix of 1-on-1, group and self-guided days', 'Changes as you progress'],
};
export const CUSTOM_PLAN_ID = 'custom';
export const customOf = (p?: PlanSettings): CustomPlanSettings => ({ ...DEFAULT_CUSTOM_PLAN, ...(p?.custom ?? {}) });
export type JoinStatus = 'new' | 'contacted' | 'joined' | 'declined';
export interface JoinRequest {
    id: string;
    planId: string;
    planName: string;
    price: number;
    billing: PlanBilling;
    name: string;
    phone: string;
    whatsapp?: string;
    email?: string;
    goal?: string;
    level?: string;
    times?: string[];
    note?: string;
    at: string;
    status: JoinStatus;
    clientId?: string;
    reply?: string;
    updatedAt?: string;
}
export const planPrice = (p: Pick<MembershipPlan, 'price' | 'billing'>) => `₹${Math.round(p.price).toLocaleString('en-IN')}${BILLING[p.billing].per}`;
/** The monthly fee for a client on this plan (0 for one-time plans). */
export const planMonthly = (p: Pick<MembershipPlan, 'price' | 'billing'>) => (BILLING[p.billing].months ? Math.round(p.price / BILLING[p.billing].months) : 0);
export const planLine = (p: Pick<MembershipPlan, 'kind' | 'perWeek' | 'sessionMin'>) =>
    [PLAN_KINDS.find(([k]) => k === p.kind)?.[1], p.perWeek ? `${p.perWeek}× a week` : p.kind === 'program' ? '' : 'Flexible days', p.sessionMin ? `${p.sessionMin} min` : '']
        .filter(Boolean)
        .join(' · ');
export const visiblePlans = (s?: PlanSettings) => (s?.list ?? []).filter((p) => p.visible).sort((a, b) => a.order - b.order);
export const starterPlans = (): MembershipPlan[] => {
    const at = new Date().toISOString();
    const base = { visible: true, createdAt: at, updatedAt: at };
    return [
        { ...base, id: uid('pl'), order: 0, name: 'Group classes', tagline: 'Train with a small crew, live', price: 4000, billing: 'month', kind: 'group', perWeek: 3, sessionMin: 45, features: ['Live online classes, up to 10 people', 'Coach watches your form', 'Workout log and progress in the app'], color: PLAN_COLORS[2] },
        { ...base, id: uid('pl'), order: 1, name: 'Core 1-on-1', tagline: 'Your coach, just for you', price: 7500, billing: 'month', kind: 'one', perWeek: 3, sessionMin: 60, features: ['Private live video sessions', 'Plan built around your goal', 'WhatsApp support', 'Monthly check-in'], badge: 'Most popular', offer: 'First session free', color: PLAN_COLORS[0] },
        { ...base, id: uid('pl'), order: 2, name: 'Hybrid 3 months', tagline: 'Strength + conditioning, fully coached', price: 25000, mrp: 28500, billing: 'quarter', kind: 'hybrid', perWeek: 4, sessionMin: 60, features: ['2 private + 2 group sessions a week', 'Progression that adapts every week', 'Body weight and PR tracking', 'Priority booking'], color: PLAN_COLORS[1] },
    ];
};

/** Who may join a live session with its guest link. */
export type GuestAccess = 'pin' | 'ask' | 'open';
export const GUEST_ACCESS: Array<{ id: GuestAccess; label: string; sub: string }> = [
    { id: 'pin', label: 'PIN required', sub: 'Link and PIN, then you let them in' },
    { id: 'ask', label: 'Ask to join', sub: 'Link only, then you let them in' },
    { id: 'open', label: 'Open', sub: 'Anyone with the link joins straight away' },
];
/** Per session (or class) changes to its guest link. */
export interface GuestLinkPrefs {
    access?: GuestAccess;
    /** Bumped by New PIN: the old PIN stops working. */
    pinTurn?: number;
    /** Navin turned the link off for this session. */
    closed?: boolean;
    at: string;
}
/** A session started for guests only (no clients yet). */
export interface GuestRoom {
    key: string;
    name: string;
    templateId: string;
    start: string;
    durationMin: number;
    endedAt?: string;
}
export interface GuestSettings {
    /** Every device works out the same link, PIN and admin key from this, so any of them can admit guests. */
    seed: string;
    /** Access for new sessions. */
    access: GuestAccess;
    links: Record<string, GuestLinkPrefs>;
    rooms: GuestRoom[];
}

/** Reminders for the coach before a session starts. */
export interface NotifySettings {
    sessionReminders: boolean;
    /** Minutes before the start, one or more (e.g. [10] or [30, 10]). */
    leadMinutes: number[];
    /** Play a short chime in the app. */
    sound: boolean;
    /** Also send to Navin's phone and laptop (Web Push), even when Vinner is closed. */
    push: boolean;
    /** A client asked to move a session. */
    requests: boolean;
    /** A client cancelled a session. */
    cancellations: boolean;
    /** An invoice is due today, or overdue. */
    payments: boolean;
}
export const LEAD_CHOICES = [5, 10, 15, 20, 30, 60];
export const DEFAULT_NOTIFY: NotifySettings = { sessionReminders: true, leadMinutes: [10], sound: true, push: true, requests: true, cancellations: true, payments: true };
export const notifyOf = (s: Pick<AppState, 'notify'>): NotifySettings => {
    const n = { ...DEFAULT_NOTIFY, ...(s.notify ?? {}) };
    const lead = [...new Set((n.leadMinutes ?? []).filter((m) => Number.isFinite(m) && m >= 1 && m <= 240))].sort((a, b) => b - a);
    return { ...n, leadMinutes: lead.length ? lead : [10] };
};

export const STATE_VERSION = 24;

export const MET: Record<Focus, number> = {
    Strength: 5,
    Conditioning: 8,
    'Cross training': 7,
    Mobility: 3,
};

export const estimateCalories = (focus: Focus, weightKg: number, minutes: number) =>
    Math.round(MET[focus] * weightKg * (minutes / 60));

export const uid = (p: string) => `${p}-${Math.random().toString(36).slice(2, 9)}`;

export const defaultEmailPrefs = (): EmailPrefs => ({ reminders: true, invoices: true, plans: true, calendar: true });

// Deterministic pseudo-random so seed data is stable
const rng = (seed: number) => () => {
    seed = (seed * 9301 + 49297) % 233280;
    return seed / 233280;
};

const ex = (name: string, sets: number, reps: string, load: string, rest: string): Exercise => ({
    id: uid('ex'),
    name,
    sets,
    reps,
    load,
    rest,
});

const iso = (d: Date) => d.toISOString();
const dateOnly = (d: Date) => d.toISOString().slice(0, 10);

const seedTrainer = (): Trainer => ({
    id: 't-1',
    name: 'Navin',
    title: 'Head coach, strength and conditioning',
    email: 'navin@vinner.club',
    phone: '+91 98450 11223',
    bio: 'Strength, engine work and hybrid race prep, coached live online.',
    location: 'Bengaluru, India',
    experienceYears: 9,
    specialties: ['Strength and conditioning', 'Cross training', 'Hybrid race prep', 'Mobility and injury prevention'],
    about:
        'I help busy people get strong, fit and pain free with structured online coaching. Every program mixes barbell strength, engine work and cross training, and I adjust it each week to how you are recovering. Sessions are live, small and focused on good technique first.',
    history: [
        { id: 'h-1', period: '2023 to now', title: 'Founder and head coach, Vinner', detail: 'Live online strength, conditioning and hybrid coaching for clients across India.' },
        { id: 'h-2', period: '2019 to 2023', title: 'Senior strength coach, Iron Republic Gym, Bengaluru', detail: 'Ran the strength and conditioning floor and mentored a team of six coaches.' },
        { id: 'h-3', period: '2016 to 2019', title: 'Strength and conditioning coach, state football academy', detail: 'Pre-season conditioning and return-to-play programs for 30 academy players.' },
    ],
    certifications: [
        { id: 'cf-1', name: 'Certified Strength and Conditioning Specialist (CSCS)', issuer: 'NSCA', year: '2018' },
        { id: 'cf-2', name: 'Precision Nutrition Level 1', issuer: 'Precision Nutrition', year: '2021' },
        { id: 'cf-3', name: 'First aid and CPR', issuer: 'Indian Red Cross Society', year: '2025' },
    ],
    socials: [
        { id: 'sl-1', label: 'Instagram', url: 'https://instagram.com/navin.hybrix' },
        { id: 'sl-2', label: 'YouTube', url: 'https://youtube.com/@hybrixfit' },
        { id: 'sl-3', label: 'Website', url: 'https://vinner.club' },
    ],
});

const localDay = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
/** How much heavier (or lighter) each demo client was 16 weeks ago. */
const WEIGHT_START: Record<string, number> = { 'c-1': 3.6, 'c-2': -1.6, 'c-3': 0.9, 'c-4': 2.7, 'c-5': 0.4, 'c-6': 1.3 };
const DEMO_GOALS: Record<string, number> = { 'c-1': 65.5, 'c-4': 80 };
/** Demo clients only; anyone Navin adds starts as Not set. */
const DEMO_GENDER: Record<string, Gender> = { 'c-1': 'female', 'c-2': 'male', 'c-3': 'female', 'c-4': 'male', 'c-5': 'female', 'c-6': 'male' };

/** Demo weigh-ins every few days, trending to the client's current weight; others get their profile weight as a start. */
export const seedWeights = (clients: Client[], now = new Date()): WeightEntry[] => {
    const out: WeightEntry[] = [];
    clients.forEach((c, ci) => {
        if (!c.weightKg) return;
        const delta = WEIGHT_START[c.id];
        if (delta === undefined) {
            out.push({ id: uid('w'), clientId: c.id, date: c.joined.slice(0, 10), kg: c.weightKg, by: 'trainer', note: 'Starting weight' });
            return;
        }
        const r = rng(7001 + ci * 131);
        const span = 112;
        const joined = new Date(c.joined).getTime();
        for (let day = span; day > 2; day -= 3 + Math.floor(r() * 4)) {
            const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() - day);
            if (d.getTime() < joined) continue;
            const ease = 1 - Math.pow(day / span, 1.6);
            const kg = c.weightKg + delta * (1 - ease) + (r() - 0.5) * 0.7;
            out.push({ id: uid('w'), clientId: c.id, date: localDay(d), kg: Math.round(kg * 10) / 10, by: 'client' });
        }
        const y = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1);
        out.push({ id: uid('w'), clientId: c.id, date: localDay(y), kg: c.weightKg, by: 'client', note: 'Morning, before breakfast' });
    });
    return out;
};

export const buildSeed = (): AppState => {
    // A clean start: Navin's profile, the exercise library, starter workout templates and three example
    // plans. No sample clients, sessions, invoices or workouts.
    const now = new Date();
    const trainer = seedTrainer();
    const library = buildLibrary();
    const upd = iso(new Date(now.getTime() - 5 * 864e5));
    const templates: Template[] = [
        { id: 'tp-1', trainerId: 't-1', name: 'Lower body strength A', focus: 'Strength', description: 'Squat and hinge emphasis with accessory single-leg work.', durationMin: 60, visibility: 'shared', clientIds: [], updated: upd, exercises: [
            ex('Back squat', 5, '5', '75% 1RM', '2:30'), ex('Romanian deadlift', 4, '8', 'RPE 7', '2:00'), ex('Bulgarian split squat', 3, '10 / side', '2 x 12 kg DB', '1:30'), ex('Copenhagen plank', 3, '30 s / side', 'Bodyweight', '1:00') ] },
        { id: 'tp-2', trainerId: 't-1', name: 'Engine builder intervals', focus: 'Conditioning', description: 'Aerobic power intervals on bike, row and ski.', durationMin: 45, visibility: 'shared', clientIds: [], updated: upd, exercises: [
            ex('Assault bike', 6, '40 s on / 20 s off', 'Zone 4', '2:00 after set'), ex('Rower', 4, '500 m', '2:05 pace', '1:30'), ex('Ski erg', 4, '250 m', 'Hard', '1:00'), ex('Cool-down jog', 1, '8 min', 'Zone 2', '-') ] },
        { id: 'tp-3', trainerId: 't-1', name: 'Hybrid race prep', focus: 'Cross training', description: 'Run plus station work at race pace.', durationMin: 60, visibility: 'assigned', clientIds: ['c-3', 'c-6'], updated: upd, exercises: [
            ex('Run', 4, '1 km', 'Race pace', '0:30'), ex('Sled push', 4, '25 m', '100 kg', '1:00'), ex('Wall balls', 4, '25', '6 kg', '1:00'), ex('Farmer carry', 3, '50 m', '2 x 24 kg', '1:00'), ex('Burpee broad jump', 3, '10', 'Bodyweight', '1:30') ] },
        { id: 'tp-4', trainerId: 't-1', name: 'Full body cross circuit', focus: 'Cross training', description: 'Mixed modal circuit for general fitness.', durationMin: 40, visibility: 'shared', clientIds: [], updated: upd, exercises: [
            ex('Kettlebell swing', 4, '15', '16 kg', '0:45'), ex('Push-up', 4, '12', 'Bodyweight', '0:45'), ex('Goblet squat', 4, '12', '16 kg', '0:45'), ex('Box step-up', 4, '10 / side', '50 cm box', '0:45'), ex('Dead bug', 3, '10 / side', 'Bodyweight', '0:30') ] },
        { id: 'tp-5', trainerId: 't-1', name: 'Deadlift peaking block', focus: 'Strength', description: 'Heavy pulls and posterior chain for meet prep.', durationMin: 75, visibility: 'assigned', clientIds: ['c-2'], updated: upd, exercises: [
            ex('Conventional deadlift', 5, '3', '85% 1RM', '3:00'), ex('Deficit deadlift', 3, '5', '70% 1RM', '2:30'), ex('Barbell row', 4, '8', 'RPE 8', '1:30'), ex('Back extension', 3, '12', '10 kg plate', '1:00') ] },
    ];
    return {
        version: STATE_VERSION,
        trainer,
        clients: [],
        templates: templates.map((t) => ({ ...t, visibility: 'shared' as const, clientIds: [] })),
        sessions: [],
        invoices: [],
        expenses: [],
        library,
        logs: [],
        progression: { ...DEFAULT_RULES },
        theme: { ...DEFAULT_THEME },
        weights: [],
        reports: { ...DEFAULT_REPORTS },
        clientLook: { ...DEFAULT_CLIENT_LOOK },
        announcements: [],
        notify: { ...DEFAULT_NOTIFY },
        plans: { list: starterPlans(), joinOn: true, custom: { ...DEFAULT_CUSTOM_PLAN }, seeded: true },
    };
};

// Sample data from earlier versions (clients c-1 … c-6 and what belonged to them), removed once on upgrade.
const DEMO_NAMES: Record<string, string> = { 'c-1': 'Priya Sharma', 'c-2': 'Arjun Nair', 'c-3': 'Neha Kapoor', 'c-4': 'Vikram Singh', 'c-5': "Sara D'Souza", 'c-6': 'Kabir Malhotra' };
const DEMO_EXPENSES = new Set(['TURN relay server for video calls', 'Web hosting', 'Instagram promotion', 'Kettlebell set 8 to 24 kg', 'Resistance bands and mats']);
export const dropDemo = (s: AppState, strict = false): AppState => {
    // strict: every sample id (c-1 … c-6) whatever its name, and anything left over from a removed client
    const demo = new Set(s.clients.filter((c) => (strict ? !!DEMO_NAMES[c.id] : DEMO_NAMES[c.id] === c.name)).map((c) => c.id));
    const alive = new Set(s.clients.filter((c) => !demo.has(c.id)).map((c) => c.id));
    const orphan = (id?: string) => strict && !!id && !alive.has(id) && !id.startsWith('g-');
    if (!demo.size && !strict) return s;
    const keep = (id?: string) => !id || (!demo.has(id) && !orphan(id));
    return {
        ...s,
        clients: s.clients.filter((c) => !demo.has(c.id)).map((c) => (c.link && demo.has(c.link.clientId) ? { ...c, link: undefined } : c)),
        sessions: s.sessions.filter((x) => keep(x.clientId)),
        invoices: s.invoices.filter((x) => !demo.has(x.clientId)),
        logs: s.logs.filter((x) => keep(x.clientId)),
        weights: s.weights.filter((x) => keep(x.clientId)),
        asks: (s.asks ?? []).filter((x) => keep(x.clientId)),
        expenses: s.expenses.filter((x) => !DEMO_EXPENSES.has(x.description)),
        announcements: s.announcements.filter((x) => x.id !== 'an-1' && x.id !== 'an-2'),
        templates: s.templates.map((t) => ({ ...t, clientIds: (t.clientIds ?? []).filter((x) => !demo.has(x)) })),
    };
};

/** Load saved state from any earlier version, filling in fields added since. Returns null if unusable. */
export const migrateState = (raw: unknown): AppState | null => {
    if (!raw || typeof raw !== 'object') return null;
    let s = raw as AppState;
    if (!s.trainer || !Array.isArray(s.clients) || !Array.isArray(s.sessions)) return null;
    if (s.version === 1) {
        const fresh = seedTrainer();
        const oldName = s.trainer.name;
        s = {
            ...s,
            version: 2,
            trainer: {
                ...fresh,
                ...s.trainer,
                name: !oldName || oldName === 'Amit Kumar' ? fresh.name : oldName,
                email: s.trainer.email === 'coach@hybrix.fit' ? fresh.email : s.trainer.email,
            },
            clients: s.clients.map((c) => ({ ...c, address: c.address ?? '', emailPrefs: c.emailPrefs ?? defaultEmailPrefs() })),
        };
    }
    if (s.version === 2) {
        s = {
            ...s,
            version: 3,
            library: Array.isArray(s.library) ? s.library : buildLibrary(),
            clients: s.clients.map((c) => ({ ...c, program: Array.isArray(c.program) ? c.program : [] })),
        };
    }
    if (s.version === 3) s = { ...s, version: 4, library: addAnimations(s.library ?? []) };
    if (s.version === 4) s = { ...s, version: 5, logs: Array.isArray(s.logs) ? s.logs : seedLogs(s.clients, s.templates, s.sessions) };
    if (s.version === 5) s = { ...s, version: 6, progression: s.progression ?? { ...DEFAULT_RULES } };
    if (s.version === 6) s = { ...s, version: 7, theme: s.theme ?? { ...DEFAULT_THEME } };
    if (s.version === 7)
        s = {
            ...s,
            version: 8,
            // demo clients get demo logins; anyone added by the admin needs a login created on the Clients page
            clients: s.clients.map((c) =>
                c.login || !/^c-[1-6]$/.test(c.id) ? c : { ...c, login: makeLogin(c.name.split(' ')[0].toLowerCase().replace(/[^a-z]/g, ''), DEMO_PASSWORD) },
            ),
        };
    if (s.version === 8)
        s = {
            ...s,
            version: 9,
            clients: s.clients.map((c) => (c.goalWeightKg !== undefined || !DEMO_GOALS[c.id] ? c : { ...c, goalWeightKg: DEMO_GOALS[c.id] })),
            weights: Array.isArray(s.weights) ? s.weights : seedWeights(s.clients),
        };
    if (s.version === 9) s = { ...s, version: 10, library: addFamous(s.library ?? []) };
    if (s.version === 10) s = { ...s, version: 11, library: linkAnimations(s.library ?? []) };
    if (s.version === 11) s = { ...s, version: 12, library: linkAnimations(addExtra(s.library ?? [])) };
    if (s.version === 12) s = { ...s, version: 13, reports: s.reports ?? { ...DEFAULT_REPORTS } };
    if (s.version === 13) s = { ...s, version: 14, library: linkAnimations(addExtra(s.library ?? [])) };
    if (s.version === 14)
        s = { ...s, version: 15, clients: s.clients.map((c) => (c.gender || !DEMO_GENDER[c.id] ? c : { ...c, gender: DEMO_GENDER[c.id] })) };
    if (s.version === 15) s = { ...s, version: 16, library: linkAnimations(s.library ?? []) };
    if (s.version === 16) s = { ...s, version: 17, library: linkAnimations(s.library ?? []) };
    if (s.version === 17) s = { ...s, version: 18, clientLook: { ...DEFAULT_CLIENT_LOOK, ...(s.clientLook ?? {}) } };
    if (s.version === 18) s = { ...s, version: 19, announcements: Array.isArray(s.announcements) ? s.announcements : [] };
    if (s.version === 19) s = { ...s, version: 20, clients: s.clients.map((c: Client) => (c.geo ? c : { ...c, geo: seedGeo(c.id, c.address) })) };
    if (s.version === 20) s = { ...s, version: 21, notify: { ...DEFAULT_NOTIFY, ...(s.notify ?? {}) } };
    if (s.version === 21) s = { ...dropDemo(s), version: 22 };
    if (s.version === 22) s = { ...dropDemo(s, true), version: 23 };
    // Hybrix is now Vinner (vinner.club): move the old placeholder email and web links over
    if (s.version === 23) {
        const fix = (v?: string) => (typeof v === 'string' ? v.replace(/\bhybrix\.fit\b/gi, 'vinner.club') : v);
        const t = s.trainer as Trainer & { socials?: Array<{ url: string }> };
        s = {
            ...s,
            version: 24,
            trainer: { ...t, email: fix(t.email) ?? t.email, ...(Array.isArray(t.socials) ? { socials: t.socials.map((x) => ({ ...x, url: fix(x.url) ?? x.url })) } : {}) },
            ...(s.promo ? { promo: { ...s.promo, siteUrl: fix(s.promo.siteUrl) } } : {}),
        } as AppState;
    }
    if (s.version !== STATE_VERSION) return null;
    // Recordings were removed: drop any old recording links from saved data
    return { ...s, sessions: s.sessions.map(({ recordingUrl: _drop, ...x }: Session & { recordingUrl?: string }) => x) };
};

/**
 * Keep the schedule honest as time passes:
 * - a booked session whose whole time slot has passed without being started becomes "missed"
 * - a live session left open more than 2 hours past its end is closed with its planned length
 */
export const tidySessions = (s0: AppState, now = Date.now()): AppState => {
    const s = withUniqueSessions(s0);
    if (s !== s0) return tidySessions(s, now);
    let changed = false;
    const newLogs: WorkoutLog[] = [];
    const sessions = s.sessions.map((x): Session => {
        const start = new Date(x.start).getTime();
        if (x.status === 'scheduled' && start + x.durationMin * 6e4 < now) {
            changed = true;
            return { ...x, status: 'missed' };
        }
        if (x.status === 'live') {
            const began = Math.max(start, new Date(x.startedAt ?? x.start).getTime());
            if (began + x.durationMin * 6e4 + 2 * 3600e3 < now) {
                const c = s.clients.find((k) => k.id === x.clientId);
                const t = sessionPlan(s, x);
                changed = true;
                const lg = liveSessionLog(x, t?.name ?? 'Live session', s.logs.some((l) => l.sessionId === x.id), began + x.durationMin * 6e4);
                if (lg && !x.guest) newLogs.push(lg); // guests' sets are not kept as workout logs
                return {
                    ...x,
                    status: 'completed',
                    minutesAttended: x.durationMin,
                    calories: c && t ? estimateCalories(t.focus, c.weightKg, x.durationMin) : 0,
                    notes: x.notes || 'Closed automatically because it was left open.',
                };
            }
        }
        return x;
    });
    return changed ? { ...s, sessions, logs: newLogs.length ? [...s.logs, ...newLogs] : s.logs } : s;
};
