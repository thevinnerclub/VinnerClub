// Settings > System design (technical admin): the one place that describes the architecture.
// To add a service (a domain, Render, ...): add a ZONE if it needs a new box, a NODE inside a zone, and EDGES that
// say what flows to and from it. It shows up in the diagram, the captions and the mobile list by itself.
// Its status dot stays "unknown" until server/architecture.js has a check with the same id.
export type Kind = 'https' | 'sql' | 'build' | 'mail' | 'signal' | 'media';
export type State = 'ok' | 'warn' | 'down' | 'off' | 'unknown';
export interface Zone {
    id: string;
    title: string;
    sub: string;
    color: string;
    x: number;
    y: number;
    w: number;
    h: number;
}
export interface Node {
    id: string;
    zone: string;
    name: string;
    tag: string;
    /** Plain language: what it does and why it is there. */
    caption: string;
    icon: string;
    x: number;
    y: number;
}
export interface Edge {
    id: string;
    /** A node id (or a zone id). */
    from: string;
    to: string;
    /** Corner points between the two ends, to route around other boxes. */
    via?: Array<[number, number]>;
    label: string;
    /** Where the label sits (default: the middle of the line). */
    at?: [number, number];
    kind: Kind;
    both?: boolean;
    /** What travels along it, for the mobile list. */
    detail: string;
}
export interface Flow {
    id: string;
    title: string;
    steps: Array<{ text: string; edge?: string }>;
}
export const NODE_W = 210;
export const NODE_H = 84;
export const CANVAS = { w: 1000, h: 740 };
export const KINDS: Record<Kind, { label: string; color: string; dash?: string }> = {
    https: { label: 'HTTPS request', color: '#0EA5E9' },
    sql: { label: 'Database query', color: '#10B981' },
    build: { label: 'Build and download', color: '#8B5CF6' },
    mail: { label: 'Email (SMTP)', color: '#F59E0B' },
    signal: { label: 'Call setup messages', color: '#F43F5E' },
    media: { label: 'Live video and audio', color: '#F43F5E', dash: '7 5' },
};
export const STATE_LABEL: Record<State, string> = { ok: 'Healthy', warn: 'Needs attention', down: 'Not reachable', off: 'Not configured', unknown: 'Not checked' };
const col = [20, 365, 710];
const row = [50, 420];
const Z = { w: 270, h: 300 };
export const ZONES: Zone[] = [
    { id: 'clients', title: 'Clients', sub: 'Where people use Vinner', color: '#6366F1', x: col[0], y: row[0], ...Z },
    { id: 'vercel', title: 'Vercel', sub: 'Web app and API', color: '#0EA5E9', x: col[1], y: row[0], ...Z },
    { id: 'data', title: 'Data on Neon', sub: 'Postgres database', color: '#10B981', x: col[2], y: row[0], ...Z },
    { id: 'build', title: 'Build on GitHub', sub: 'Code and phone apps', color: '#8B5CF6', x: col[0], y: row[1], ...Z },
    { id: 'calls', title: 'Video calls', sub: 'Setup and media', color: '#F43F5E', x: col[1], y: row[1], ...Z },
    { id: 'mail', title: 'Email', sub: 'Messages to clients', color: '#F59E0B', x: col[2], y: row[1], ...Z },
];
const nx = (zone: number) => col[zone] + 30;
export const NODES: Node[] = [
    { id: 'browser', zone: 'clients', name: 'Browsers', tag: 'Website on any device', icon: 'external', x: nx(0), y: 100, caption: 'The Vinner website that coaches and clients open on a computer or phone. Nothing to install.' },
    { id: 'phone', zone: 'clients', name: 'Phone apps', tag: 'Android and iPhone', icon: 'phone', x: nx(0), y: 236, caption: 'The same Vinner, wrapped as an app with its own icon. It talks to the same API, so it needs no separate server.' },
    { id: 'vercel', zone: 'vercel', name: 'Web app', tag: 'Served by Vercel', icon: 'grid', x: nx(1), y: 100, caption: 'Vercel hosts the website files and publishes every new version when the code is pushed to GitHub.' },
    { id: 'api', zone: 'vercel', name: 'API', tag: 'Serverless functions', icon: 'send', x: nx(1), y: 236, caption: 'The server code. It checks sign-ins, applies the rules, reads and writes the database, and sends emails.' },
    { id: 'neon', zone: 'data', name: 'Neon Postgres', tag: 'Database', icon: 'clipboard', x: nx(2), y: 168, caption: 'Keeps everything: clients, sessions, invoices, logins and the activity log. The free plan sleeps when idle, so the first request can be slow.' },
    { id: 'apps', zone: 'build', name: 'App files', tag: 'APK and iPhone builds', icon: 'download', x: nx(0), y: 470, caption: 'The finished Android APK and iPhone files. They are handed out through a download or test link.' },
    { id: 'github', zone: 'build', name: 'GitHub', tag: 'Code and builds', icon: 'link', x: nx(0), y: 606, caption: 'Stores the code and runs the build workflow on free machines, including Macs for iPhone builds.' },
    { id: 'webrtc', zone: 'calls', name: 'Peer media', tag: 'WebRTC video, audio', icon: 'video', x: nx(1), y: 470, caption: 'Video and sound go straight between the devices, encrypted. A relay (TURN) is used only when a direct path is blocked.' },
    { id: 'signaling', zone: 'calls', name: 'Call setup', tag: 'HTTP signaling', icon: 'broadcast', x: nx(1), y: 606, caption: 'Before a call, the two sides swap small setup messages. They are queued in the database and polled, so this works on Vercel without a live socket.' },
    { id: 'email', zone: 'mail', name: 'Gmail SMTP', tag: 'Sends the emails', icon: 'mail', x: nx(2), y: 538, caption: 'Sends login details, verification codes and reminders from the official Gmail address. Off until the app password is set.' },
];
export const EDGES: Edge[] = [
    { id: 'web', from: 'browser', to: 'vercel', kind: 'https', label: 'web app files', detail: 'The browser downloads the page, scripts and styles.' },
    { id: 'api', from: 'phone', to: 'api', kind: 'https', label: 'sign-in, data', detail: 'Browsers and apps send sign-in, clients and sessions as JSON over HTTPS.' },
    { id: 'sql', from: 'api', to: 'neon', kind: 'sql', label: 'reads and writes', detail: 'The API stores and loads records with SQL over TLS.' },
    { id: 'mail', from: 'api', to: 'email', kind: 'mail', label: 'logins, codes', at: [742, 392], detail: 'Credential emails and verification codes.' },
    { id: 'build', from: 'api', to: 'github', via: [[298, 400], [298, 648]], kind: 'build', label: 'start build', at: [298, 560], detail: 'The API asks GitHub to run the build workflow and reads its status.' },
    { id: 'artifacts', from: 'github', to: 'apps', kind: 'build', label: 'builds APK, iPhone', detail: 'GitHub Actions compiles the apps and keeps the files.' },
    { id: 'install', from: 'apps', to: 'phone', kind: 'build', label: 'install link', detail: 'Testers and clients download the app from a link.' },
    { id: 'signal', from: 'phone', to: 'signaling', via: [[355, 385], [355, 648]], kind: 'signal', label: 'call setup', at: [355, 610], detail: 'Offers, answers and network candidates sent by HTTP.' },
    { id: 'sigsql', from: 'signaling', to: 'neon', via: [[672, 648], [672, 210]], kind: 'signal', label: 'queued messages', at: [672, 520], detail: 'Setup messages wait in the database until the other side polls.' },
    { id: 'media', from: 'clients', to: 'webrtc', via: [[327, 352], [327, 512]], kind: 'media', both: true, label: 'live video, audio', at: [327, 385], detail: 'Camera and microphone streams go directly between the devices.' },
];
export const FLOWS: Flow[] = [
    {
        id: 'signin',
        title: 'Sign-in',
        steps: [
            { text: 'The browser loads the web app from Vercel.', edge: 'web' },
            { text: 'The username and password go to the API over HTTPS.', edge: 'api' },
            { text: 'The API checks the account in Neon and writes a line in the activity log.', edge: 'sql' },
            { text: 'A signed token comes back and the app keeps it on the device for 30 days.' },
        ],
    },
    {
        id: 'client',
        title: 'Add a client and email the login',
        steps: [
            { text: 'The coach saves the new client in the app. It goes to the API.', edge: 'api' },
            { text: 'The API stores the client and their login in Neon.', edge: 'sql' },
            { text: 'The API emails the credentials through Gmail. This stays off until SMTP_PASS is set.', edge: 'mail' },
        ],
    },
    {
        id: 'call',
        title: 'Video call',
        steps: [
            { text: 'Coach and client swap setup messages by HTTP.', edge: 'signal' },
            { text: 'The messages wait in Neon until the other side asks for them.', edge: 'sigsql' },
            { text: 'Video and audio then flow directly between the two devices.', edge: 'media' },
        ],
    },
    {
        id: 'app',
        title: 'Build a mobile app',
        steps: [
            { text: 'The tech admin presses Build. The API asks GitHub to run the workflow.', edge: 'build' },
            { text: 'GitHub Actions builds the Android APK and the iPhone app.', edge: 'artifacts' },
            { text: 'The finished file is offered as a download or test link.', edge: 'install' },
        ],
    },
];
