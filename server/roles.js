// Roles, highest first. Each admin has their own fixed powers; neither controls the other's access.
//   Navin (sign-in "navin", kind "admin")         coach and admin: everything, including every technical tab
//   Amit  (sign-in "amit", kind "tech" in tokens) technical admin: Analytics, Clients and every technical tab,
//                                                 always (no coaching pages)
//   Clients                                       their own data only
// Only names and titles are stored (hx_meta "roles"): Navin edits his own title, Amit edits his own name and title.
export const DEFAULT_ROLES = {
    coach: { title: 'Coach and admin' },
    tech: { name: 'Amit', title: 'Technical admin' },
};
const txt = (v, d) => String(v ?? d).trim().slice(0, 40) || d;
const OLD_TITLES = ['owner and technical admin'];
export const cleanRoles = (r) => {
    // Earlier versions stored Amit as "owner"; keep his name and title
    const t = r?.tech && typeof r.tech === 'object' ? r.tech : r?.owner && typeof r.owner === 'object' ? r.owner : {};
    const c = r?.coach && typeof r.coach === 'object' ? r.coach : {};
    const title = OLD_TITLES.includes(String(t.title ?? '').trim().toLowerCase()) ? DEFAULT_ROLES.tech.title : txt(t.title, DEFAULT_ROLES.tech.title);
    const coachTitle = r?.tech ? txt(c.title, DEFAULT_ROLES.coach.title) : DEFAULT_ROLES.coach.title;
    return {
        coach: { title: coachTitle },
        tech: { name: txt(t.name, DEFAULT_ROLES.tech.name), title },
        updatedAt: typeof r?.updatedAt === 'string' ? r.updatedAt : undefined,
    };
};
