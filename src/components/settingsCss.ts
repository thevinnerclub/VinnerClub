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
.vinner-nomotion *,.vinner-nomotion *::before,.vinner-nomotion *::after{animation:none!important;transition:none!important;scroll-behavior:auto!important}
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
.setnav button.on{background:color-mix(in srgb,var(--accent) 12%,transparent);color:var(--accent);font-weight:750;box-shadow:inset 3px 0 0 var(--accent)}
.setnav button:focus-visible{outline:2px solid var(--accent);outline-offset:-2px}
.setnav button.on svg{color:var(--accent)}
.setmain{min-width:0;max-width:920px}
.sethead{display:flex;align-items:center;gap:12px;margin:0 0 14px;padding-bottom:14px;border-bottom:1px solid var(--line2)}
.sethead h2{margin:0;font-size:20px}
.sethead p{margin:2px 0 0;font-size:13.5px;color:var(--muted)}
.setheadic{width:40px;height:40px;border-radius:12px;display:grid;place-items:center;flex:none;background:color-mix(in srgb,var(--accent) 12%,transparent);color:var(--accent)}
.setmain .settings>.setsec:first-child{padding-top:0}
@media (max-width:860px){
.setshell{grid-template-columns:1fr;gap:12px}
.setnav{position:sticky;top:0;z-index:5;flex-direction:row;gap:6px;overflow-x:auto;scrollbar-width:none;scroll-snap-type:x proximity;overscroll-behavior-x:contain;padding:6px;border-radius:14px}
.setnav button.on{box-shadow:inset 0 -3px 0 var(--accent)}
.setnav button{scroll-snap-align:center}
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
.acc .accard h2{display:flex;align-items:center;gap:8px}
.accnote{margin:0 0 8px;font-size:13px;color:var(--muted)}
.accempty{margin:8px 0 0;font-size:13.5px}
.accfine{font-size:12.5px;margin:10px 0 0}
.accgood{color:var(--good);font-size:12.5px}
.accbad{color:var(--bad);font-size:12.5px}
.acclist{list-style:none;margin:0;padding:0;display:flex;flex-direction:column;gap:8px}
.acclist>li{border:1px solid var(--line2);border-radius:14px;padding:10px 12px}
.acclist>li.open{border-color:var(--line)}
.accrow{display:grid;grid-template-columns:auto minmax(120px,1fr) auto minmax(0,2.4fr) auto;gap:12px;align-items:center}
.accwho{display:flex;flex-direction:column;min-width:0}
.accwho b{font-size:14.5px}
.accwho small,.accmeta small{font-size:11.5px;color:var(--muted)}
.accmeta{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:10px;font-size:13px}
.accmeta span{display:flex;flex-direction:column;min-width:0;overflow-wrap:anywhere}
.accpill{font-size:12px;font-weight:800;padding:3px 10px;border-radius:99px;text-transform:capitalize}
.accpill.good{background:color-mix(in srgb,var(--good) 14%,transparent);color:var(--good)}
.accpill.muted{background:var(--line2);color:var(--muted)}
.accacts{display:flex;gap:6px;flex-wrap:wrap;justify-content:flex-end}
.accdetail{display:grid;grid-template-columns:repeat(auto-fit,minmax(220px,1fr));gap:10px;margin-top:10px;padding-top:10px;border-top:1px solid var(--line2)}
.accbox{border:1px solid var(--line2);border-radius:12px;padding:10px 12px;min-width:0}
.accbox h4{margin:0 0 6px;font-size:13px}
.accbox p{margin:0;font-size:13px}
.accbox ul{list-style:none;margin:0;padding:0;display:flex;flex-direction:column;gap:5px}
.accbox li{display:flex;justify-content:space-between;gap:10px;font-size:13px}
.accbox li small{color:var(--muted);white-space:nowrap}
.accstats{display:flex;gap:22px;margin:14px 0 8px}
.accstats span{display:flex;flex-direction:column}
.accstats b{font-size:24px}
.accstats small{font-size:12px;color:var(--muted)}
.accbars{display:flex;align-items:flex-end;gap:2px;height:84px;margin:6px 0 12px;padding:6px;border-radius:12px;background:var(--line2)}
.accbars i{flex:1;min-width:2px;border-radius:3px 3px 0 0;background:var(--accent)}
.accgrid{display:grid;grid-template-columns:repeat(auto-fit,minmax(170px,1fr));gap:10px}
.accforms{display:grid;grid-template-columns:repeat(auto-fit,minmax(260px,1fr));gap:14px}
.accfield{display:flex;flex-direction:column;gap:6px}
.accfield label{display:flex;flex-direction:column;gap:6px}
.accinline{display:flex;gap:8px}
.accinline input{width:110px}
.accinline select{width:auto}
.accfixed{font-weight:800}
.accsave{gap:10px;align-items:center;flex-wrap:wrap;margin-top:12px}
.accsw{display:flex;flex-direction:column;margin-top:10px}
.accsw>small{font-size:11px;font-weight:800;letter-spacing:.07em;text-transform:uppercase;color:var(--muted)}
.accswrow{display:flex;align-items:center;justify-content:space-between;gap:12px;padding:10px 0;border-top:1px solid var(--line2)}
.accswrow.locked{opacity:.7}
.accswname{display:flex;align-items:center;gap:7px}
.accswname small{color:var(--muted);font-size:12px}
.accpw{display:flex;flex-direction:column;gap:8px;padding:12px;border:1px solid var(--line2);border-radius:14px}
.accpw h3{margin:0;font-size:15px}
.accshow{display:flex;align-items:center;gap:6px;font-size:13px}
.accmade{display:flex;flex-direction:column;gap:6px;align-items:flex-start}
@media (max-width:720px){
.accrow{grid-template-columns:auto minmax(0,1fr) auto;row-gap:8px}
.accmeta{grid-column:1/-1;grid-template-columns:1fr 1fr}
.accmeta span:last-child{grid-column:1/-1}
.accacts{grid-column:1/-1;justify-content:flex-start}
.accinline input{width:90px}
}
.alfilters{display:grid;grid-template-columns:repeat(auto-fit,minmax(150px,1fr));gap:8px;margin:0 0 10px}
.alfilters .alsearch{grid-column:1/-1}
.alfilters label{display:flex;flex-direction:column;gap:3px;font-size:12px;color:var(--muted);font-weight:700;min-width:0}
.alfilters .input{width:100%;min-width:0}
.albar{display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap;margin:0 0 8px;font-size:13px}
.allist{list-style:none;margin:0;padding:0;display:flex;flex-direction:column;gap:6px}
.allist>li{border:1px solid var(--line2);border-radius:12px;padding:9px 12px}
.allist>li.open{border-color:var(--line)}
.alrow{display:grid;grid-template-columns:auto minmax(0,1fr) auto auto;gap:10px;align-items:center}
.alrow .aldot{width:9px;height:9px;border-radius:99px;background:var(--muted)}
.alrow .aldot.good{background:var(--good)}
.alrow .aldot.warn{background:#F59E0B}
.alrow .aldot.bad{background:var(--bad)}
.altext{display:flex;flex-direction:column;min-width:0;overflow-wrap:anywhere}
.altext b{font-size:14px;font-weight:650}
.altext small,.alwhen{font-size:12px;color:var(--muted)}
.alwhen{white-space:nowrap}
.alraw{margin:8px 0 0;padding:8px 10px;border-radius:10px;background:var(--line2);font-size:12px;line-height:1.5;overflow:auto;max-height:260px;white-space:pre-wrap;overflow-wrap:anywhere}
.alsentinel{height:1px}
.alinv{display:flex;flex-direction:column;gap:2px}
@media (max-width:720px){
.alrow{grid-template-columns:auto minmax(0,1fr) auto}
.alrow .alwhen{grid-column:2/3}
}
`;
