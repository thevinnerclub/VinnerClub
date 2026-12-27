// Styles for DbSetup.tsx, kept separate so the page itself can load later.
export const dbSetupCss = `
.dbopts{display:grid;gap:10px;margin-top:6px}
.dbopt{display:flex;gap:12px;align-items:flex-start;padding:12px 14px;border:1px solid var(--line);border-radius:12px;cursor:pointer;transition:border-color .15s,background .15s}
.dbopt input{margin-top:3px;accent-color:var(--accent)}
.dbopt b{display:block;font-size:14.5px}
.dbopt small{display:block;color:var(--muted);font-size:13px;margin-top:2px;line-height:1.4}
.dbopt.on{border-color:var(--accent);background:color-mix(in srgb,var(--accent) 8%,transparent)}
.dbopt.off{opacity:.5;cursor:not-allowed}
`;
