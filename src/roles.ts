// Who is who: Navin (coach and admin), Amit (technical admin), then clients. Each admin has fixed powers;
// neither controls the other's access. Each edits only their own title (Settings > Team). With the server the rules are kept and
// enforced there; without it (demo) they are kept in this browser.
import { useCallback, useEffect, useState } from 'react';
import { ApiError, request } from './cloud/api';
import { useStore } from './store';

export interface Roles {
    coach: { title: string };
    tech: { name: string; title: string };
    updatedAt?: string;
    techUsername?: string;
    techDefaultPassword?: boolean;
}
export const DEFAULT_ROLES: Roles = {
    coach: { title: 'Coach and admin' },
    tech: { name: 'Amit', title: 'Technical admin' },
    techUsername: 'amit',
};
const LOCAL = 'vinner-roles-v4';
type Old = Partial<Roles> & { owner?: { name?: string; title?: string } };
const fill = (r: Old | null): Roles => {
    const t = r?.tech ?? r?.owner ?? {};
    const title = String(t.title ?? '').trim().toLowerCase() === 'owner and technical admin' ? DEFAULT_ROLES.tech.title : t.title || DEFAULT_ROLES.tech.title;
    return {
        ...DEFAULT_ROLES,
        updatedAt: r?.updatedAt,
        techUsername: r?.techUsername ?? DEFAULT_ROLES.techUsername,
        techDefaultPassword: r?.techDefaultPassword,
        coach: { title: (r?.tech && r?.coach?.title) || DEFAULT_ROLES.coach.title },
        tech: { name: t.name || DEFAULT_ROLES.tech.name, title },
    };
};
const readLocal = (): Roles => {
    try {
        return fill(JSON.parse(window.localStorage.getItem(LOCAL) ?? 'null'));
    } catch {
        return DEFAULT_ROLES;
    }
};

let cache: Roles | null = null;
const listeners = new Set<(r: Roles) => void>();

export const useRoles = () => {
    const { dataMode, auth } = useStore();
    const cloud = dataMode === 'cloud';
    const [roles, setRoles] = useState<Roles>(cloud ? cache ?? DEFAULT_ROLES : readLocal());
    const [loaded, setLoaded] = useState(!cloud || !!cache);
    const [error, setError] = useState('');
    useEffect(() => {
        const f = (r: Roles) => setRoles(r);
        listeners.add(f);
        return () => {
            listeners.delete(f);
        };
    }, []);
    useEffect(() => {
        if (!cloud || !auth || auth.kind === 'client') return;
        request<Roles>('/api/roles')
            .then((r) => {
                cache = fill(r as Old);
                listeners.forEach((f) => f(cache!));
                setLoaded(true);
            })
            .catch((e) => {
                setError(e instanceof ApiError ? e.message : String(e));
                setLoaded(true);
            });
    }, [cloud, auth]);
    const save = useCallback(
        async (next: Roles) => {
            let r: Roles;
            if (!cloud) {
                r = fill({ ...next, updatedAt: new Date().toISOString() });
                window.localStorage.setItem(LOCAL, JSON.stringify(r));
            } else r = fill(await request<Roles>('/api/roles', { method: 'POST', body: { coach: next.coach, tech: next.tech } }));
            cache = r;
            listeners.forEach((f) => f(r));
        },
        [cloud],
    );
    return { roles, loaded, error, save };
};

/** The person signed in on this device, for greetings and the account card. */
export const useMe = () => {
    const { auth, state, role } = useStore();
    const { roles } = useRoles();
    if (auth?.kind === 'tech') return { tech: true, name: roles.tech.name, first: roles.tech.name.split(' ')[0], title: roles.tech.title, email: '' };
    if (role.kind === 'client') {
        const c = state.clients.find((x) => x.id === role.clientId);
        const n = c?.name ?? 'You';
        return { tech: false, name: n, first: n.split(' ')[0], title: 'Client', email: c?.email ?? '' };
    }
    return { tech: false, name: state.trainer.name, first: state.trainer.name.split(' ')[0], title: roles.coach.title, email: state.trainer.email };
};
