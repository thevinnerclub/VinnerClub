// Where the API is and whether to use it.
// VITE_DATA_MODE: 'auto' (default) uses the API when it answers and falls back to this browser's storage;
// 'cloud' always uses the API (use this in production); 'local' never does (demo only).
const env = import.meta.env;
export const API_URL = String(env.VITE_API_URL ?? '').replace(/\/+$/, '');
export type DataModeSetting = 'auto' | 'cloud' | 'local';
const m = String(env.VITE_DATA_MODE ?? 'auto').toLowerCase();
export const DATA_MODE: DataModeSetting = m === 'cloud' || m === 'local' ? m : 'auto';
