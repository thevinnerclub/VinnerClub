// Styles for Settings.tsx, kept separate so the page itself can load later.
export const settingsCss = `
.laybox{display:flex;flex-direction:column;gap:10px;padding:12px 0 4px;border-top:1px solid var(--line2)}
.layseg{align-self:flex-start;flex-wrap:wrap}
.laylist{list-style:none;margin:0;padding:0;display:flex;flex-direction:column;gap:6px}
.laylist li{display:flex;align-items:center;gap:10px;padding:8px 8px 8px 10px;border:1px solid var(--line2);border-radius:12px;background:var(--surface)}
.laylist li.off{background:var(--line2)}
.laylist li.off b{color:var(--muted);text-decoration:line-through}
.laynum{flex:none;width:22px;height:22px;border-radius:50%;display:grid;place-items:center;background:var(--accent-soft);color:var(--accent);font-size:12px;font-weight:800}
.laylist b{flex:1;min-width:0;font-size:14px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.laytag{font-size:11.5px;font-weight:700;color:var(--muted)}
.layacts{display:flex;gap:2px;flex:none}
.layacts .btn{height:30px;padding:0 9px}
.hx-nomotion *,.hx-nomotion *::before,.hx-nomotion *::after{animation:none!important;transition:none!important;scroll-behavior:auto!important}
.coachnote{display:flex;gap:12px;align-items:flex-start;margin:0 0 14px;padding:12px 14px;border-radius:14px;background:var(--accent-soft);border:1px solid color-mix(in srgb,var(--accent) 25%,transparent)}
.coachnoteic{flex:none;width:32px;height:32px;border-radius:50%;display:grid;place-items:center;background:var(--accent);color:#fff}
.coachnote>span:last-child{display:flex;flex-direction:column;gap:2px;font-size:14px;white-space:pre-wrap}
.coachnote b{font-size:12.5px;color:var(--accent-deep,var(--accent))}
.settings{display:flex;flex-direction:column;gap:0;max-width:920px}
.setshell{display:grid;grid-template-columns:220px minmax(0,1fr);gap:24px;align-items:start}
.setnav{position:sticky;top:12px;display:flex;flex-direction:column;gap:14px;padding:10px;border-radius:18px;background:var(--surface);border:1px solid var(--line)}
.setnavg{display:flex;flex-direction:column;gap:2px}
.setnavg>small{font-size:11px;font-weight:800;letter-spacing:.08em;text-transform:uppercase;color:var(--muted);padding:4px 10px 6px}
.setnav button{display:flex;align-items:center;gap:10px;width:100%;padding:9px 10px;border:0;border-radius:11px;background:none;font:inherit;font-size:14px;font-weight:600;color:var(--ink);cursor:pointer;text-align:left}
.setnav button svg{color:var(--muted);flex:none}
.setnav button:hover{background:var(--line2)}
.setnav button.on{background:color-mix(in srgb,var(--accent) 12%,transparent);color:var(--accent)}
.setnav button.on svg{color:var(--accent)}
.setmain{min-width:0;max-width:920px}
.sethead{display:flex;align-items:center;gap:12px;margin:0 0 14px;padding-bottom:14px;border-bottom:1px solid var(--line2)}
.sethead h2{margin:0;font-size:20px}
.sethead p{margin:2px 0 0;font-size:13.5px;color:var(--muted)}
.setheadic{width:40px;height:40px;border-radius:12px;display:grid;place-items:center;flex:none;background:color-mix(in srgb,var(--accent) 12%,transparent);color:var(--accent)}
.setmain .settings>.setsec:first-child{padding-top:0}
@media (max-width:860px){
.setshell{grid-template-columns:1fr;gap:12px}
.setnav{position:static;flex-direction:row;gap:6px;overflow-x:auto;scrollbar-width:none;padding:6px;border-radius:14px}
.setnav::-webkit-scrollbar{display:none}
.setnavg{flex-direction:row;gap:4px;flex:none}
.setnavg>small{display:none}
.setnavg+.setnavg{padding-left:6px;border-left:1px solid var(--line)}
.setnav button{width:auto;white-space:nowrap;padding:8px 12px;font-size:13px}
.sethead h2{font-size:18px}
}
.setsec{scroll-margin-top:60px}
#remind-settings{scroll-margin-top:60px}
.setsec h2{margin-bottom:2px}
.setsub{font-size:13px;margin:0 0 12px}
.setlooks{display:grid;grid-template-columns:repeat(auto-fit,minmax(200px,1fr));gap:12px;margin-bottom:8px}
.setlook{display:flex;flex-direction:column;gap:8px;padding:12px;border:1px solid var(--line2);border-radius:14px}
.setlook .btn{align-self:flex-start}
.setmock{margin:0;display:flex;flex-direction:column;align-items:center;gap:6px}
.setmock figcaption{font-size:13px;font-weight:650}
.setphone{width:132px;height:178px;border-radius:18px;overflow:hidden;border:3px solid #1F2328;display:flex;flex-direction:column;gap:6px;box-shadow:0 10px 24px -12px rgba(0,0,0,.45)}
.setbar{display:flex;align-items:center;justify-content:space-between;padding:6px 8px;color:#fff;font-size:10px}
.setbar b{font-style:italic;font-weight:850}
.setbar i{width:12px;height:12px;border-radius:50%}
.sethero{margin:0 6px;padding:8px;border-radius:10px;display:flex;flex-direction:column;gap:3px;color:#fff}
.sethero small{font-size:8px;font-weight:700}
.sethero b{font-size:11px;font-style:italic;font-weight:850;line-height:1.15}
.setjoin{align-self:flex-start;margin-top:4px;padding:3px 8px;border-radius:6px;color:#fff;font-size:8.5px;font-weight:700}
.setcard{margin:0 6px;padding:7px;border-radius:9px;background:#fff;display:flex;flex-direction:column;gap:4px}
.setcard span{height:5px;border-radius:3px;background:#E5E1D8}
.setcard span:first-child{width:45%}
.setrow{display:flex;align-items:center;justify-content:space-between;gap:14px;padding:12px 0;border-top:1px solid var(--line2);cursor:pointer}
.setrow.col{flex-direction:column;align-items:stretch;cursor:default}
.setrow textarea{resize:vertical;min-height:56px;font:inherit}
.settext{display:flex;flex-direction:column;min-width:0}
.settext b{font-size:14.5px}
.settext small{font-size:12.5px;color:var(--muted);margin-top:2px}
.setswitch{position:relative;flex:none;width:44px;height:26px}
.setswitch input{position:absolute;inset:0;margin:0;opacity:0;cursor:pointer}
.setswitch i{position:absolute;inset:0;border-radius:999px;background:var(--line);transition:background .2s;pointer-events:none}
.setswitch i::after{content:'';position:absolute;top:3px;left:3px;width:20px;height:20px;border-radius:50%;background:#fff;box-shadow:0 1px 3px rgba(0,0,0,.25);transition:transform .2s}
.setswitch.on i{background:var(--accent)}
.setswitch.on i::after{transform:translateX(18px)}
.setswitch input:focus-visible+i{outline:2px solid var(--accent);outline-offset:2px}
.setrow .seg{flex:none}
@media (max-width:560px){.setrow:not(.col){align-items:flex-start}.setrow .seg{align-self:stretch}.setrow:has(.seg){flex-direction:column;align-items:stretch}}
.callcheck{display:flex;flex-direction:column;gap:10px;padding:12px 0 4px;border-top:1px solid var(--line2)}
.cclist{list-style:none;margin:0;padding:0;display:flex;flex-direction:column;gap:6px}
.cclist li{display:flex;gap:10px;align-items:flex-start;padding:9px 12px;border-radius:12px;border:1px solid var(--line2)}
.cclist li>svg{flex:none;margin-top:2px}
.cclist li.ok>svg{color:var(--good)}
.cclist li.no>svg{color:var(--bad)}
.cclist li span{display:flex;flex-direction:column}
.cclist b{font-size:14px}
.cclist small{font-size:12.5px;color:var(--muted)}
`;
