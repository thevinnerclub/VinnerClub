// Opens the database once and serves the API. Shared by `npm start` and the Vite dev server.
import { createApi, nodeHandler } from './api.js';
import { openStore } from './store.js';
import { aliasLegacyEnv } from './env.js';

export function backend(env = process.env) {
    aliasLegacyEnv(env);
    let ready = null;
    let handler = null;
    const getApi = () => {
        if (!ready)
            ready = openStore(env)
                .then((store) => {
                    const where = store.kind === 'file' ? `file ${store.file}` : store.kind === 'neon' ? 'Neon Postgres' : 'Postgres';
                    console.log(`[vinner] API ready, data in ${where}`);
                    const api = createApi({ store, env });
                    if (handler) handler.usage = api.usage; // server/index.js counts app files sent
                    return api;
                })
                .catch((e) => {
                    ready = null; // try again on the next request
                    throw e;
                });
        return ready;
    };
    handler = nodeHandler(getApi, env);
    void getApi().catch((e) => console.error('[vinner] could not open the database:', e.message));
    return handler;
}
