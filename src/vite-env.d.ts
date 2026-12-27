/// <reference types="vite/client" />

interface ImportMetaEnv {
    /** WebSocket URL of the call signaling server, e.g. wss://calls.vinner.club/signal */
    readonly VITE_SIGNAL_URL?: string;
    /** JSON array of RTCIceServer objects (STUN/TURN) */
    readonly VITE_ICE_SERVERS?: string;
    /** Admin sign-in (static for now). */
    readonly VITE_ADMIN_USERNAME?: string;
    readonly VITE_ADMIN_PASSWORD?: string;
    /** Base URL of the Vinner API when it runs on another host, e.g. https://api.vinner.club */
    readonly VITE_API_URL?: string;
    /** auto (default), cloud or local */
    readonly VITE_DATA_MODE?: string;
}

interface ImportMeta {
    readonly env: ImportMetaEnv;
}
