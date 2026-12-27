// Phone-first layer, loaded last so it wins. Phones get: tables as cards, bottom sheets with a
// sticky header and footer, a sticky "Join" bar, an account sheet, safe-area padding for
// full-screen use, bigger tap targets and no hover-only effects.
export const mobileCss = `
html,body{overflow-x:clip}
button,a,summary,select,.tab,.sheetitem{-webkit-tap-highlight-color:transparent;touch-action:manipulation}
.maccount,.joinbar,.joinbar-spacer,.install{display:none}

@media (max-width:860px){
 body{font-size:15px}
 .main{padding:12px 12px calc(104px + env(safe-area-inset-bottom))}
 .topbar{margin-bottom:12px;padding-bottom:2px}
 .topbar .greet,.topbar .topright{display:none}
 h1{font-size:25px}
 .mhead{gap:8px;padding-left:14px;padding-right:10px}
 .mright{gap:6px}
 .maccount{display:inline-flex;align-items:center;justify-content:center;width:38px;height:38px;border-radius:50%;border:2px solid var(--night3);background:none;padding:0;cursor:pointer;flex:none}
 .maccount .avatar{width:32px!important;height:32px!important;font-size:12px!important}
 .btn.sm{height:36px}
 .section{padding:14px 0}
 .sechead{gap:8px}
 .sechead h2,.section>h2{font-size:18px}
 .card{border-radius:16px}
 .kpis{border-radius:16px;overflow:hidden}
 .kpi{padding:12px 14px}
 .kpi .l{font-size:12.5px}
 .seg button{padding:9px 12px}

 /* Bottom sheets */
 .modal{max-height:94dvh;overscroll-behavior:contain;padding-top:10px}
 .modal::before{content:'';display:block;width:40px;height:4px;border-radius:2px;background:var(--line);margin:0 auto 6px}
 .modal>.sechead:first-of-type{position:sticky;top:-10px;z-index:3;background:#fff;margin:0 -16px 8px;padding:8px 16px}
 .modal>.sechead:first-of-type h2{font-size:18px}
 .modalfoot{position:sticky;bottom:calc(-20px - env(safe-area-inset-bottom));z-index:3;background:#fff;margin:18px -16px calc(-20px - env(safe-area-inset-bottom))!important;padding:10px 16px calc(12px + env(safe-area-inset-bottom));border-top:1px solid var(--line2);box-shadow:0 -8px 18px rgba(20,24,28,.06)}
 .modalfoot>.btn{flex:1 1 auto}
 .modalfoot>.btn.ghost{flex:0 1 auto}

 /* Toasts and sheet */
 .toast{left:12px;right:12px;transform:none;max-width:none;justify-content:space-between;animation:sheetUp .3s cubic-bezier(.2,.8,.2,1)}
 .sheethead{display:flex;align-items:center;gap:12px;padding:4px 12px 12px;border-bottom:1px solid var(--line2);margin-bottom:6px}
 .sheethead b{display:block;font-size:16px}
 .sheethead small{color:var(--muted);font-size:13px}
 .sheet{max-height:86dvh;overflow-y:auto}
 .tabbar{border-top:1px solid rgba(255,255,255,.06);box-shadow:0 -8px 24px rgba(0,0,0,.18)}
 .tab>span:last-child{max-width:100%;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}

 /* Install prompt */
 .install{display:flex;align-items:center;gap:10px;padding:10px 8px 10px 12px;margin-bottom:12px;border-radius:16px;background:var(--night);color:#fff;animation:rise .4s both}
 .install small{display:block;color:#C9D1D9;font-size:12.5px;margin-top:1px}
 .install small svg{vertical-align:-2px}
 .install .btn.ghost{color:#fff}
 .install .btn.ghost:hover{background:var(--night3)}
 .installicon{flex:none;display:flex}

 /* Client: sticky Join bar while the session is open */
 .joinbar{display:flex;position:fixed;left:10px;right:10px;bottom:calc(76px + env(safe-area-inset-bottom));z-index:38;align-items:center;gap:10px;padding:10px 10px 10px 14px;border-radius:18px;background:var(--night);color:#fff;box-shadow:0 14px 34px rgba(0,0,0,.32);animation:sheetUp .4s cubic-bezier(.2,.8,.2,1)}
 .joinbar>span{flex:1;min-width:0;display:flex;align-items:center;gap:8px;font-weight:700;font-size:14px}
 .joinbar .btn{flex:none;height:46px;border-radius:13px;font-size:15px;animation:joinPulse 2s ease-in-out infinite}
 .joinbar-spacer{display:block;height:76px}

 /* Banner */
 .hero .heroquote{font-size:14px}
 .hero .herosub{font-size:14px}

 /* Calls */
 .callroom{height:100dvh;overscroll-behavior:none}
 .callhead{padding-top:calc(12px + env(safe-area-inset-top))}
 .callbar{gap:10px;flex-wrap:nowrap;padding-left:8px;padding-right:8px}
 .callctl span{font-size:11px}
 .stage{border-radius:14px}
 .stagebody{padding:0 6px 6px}
 .vgrid{gap:6px}

 /* Lists and cards */
 .excard{padding:8px}
 .pbgrid{grid-template-columns:repeat(2,minmax(0,1fr))}
 .pb{flex-direction:column;align-items:flex-start;gap:6px}
 .suglist{grid-template-columns:minmax(0,1fr)}
 .logcard li{font-size:14px}
 .recharts-legend-wrapper{font-size:11.5px!important}

 /* Sign-in */
 .loginback{top:calc(14px + env(safe-area-inset-top))}
 .loginart{padding-top:calc(52px + env(safe-area-inset-top))!important}
}

/* Phones: every table becomes a stack of cards */
@media (max-width:640px){
 .tablewrap{border:0;background:transparent;box-shadow:none;overflow:visible}
 .tablewrap table{display:block;min-width:0!important}
 .tablewrap thead{display:none}
 .tablewrap tbody{display:flex;flex-direction:column;gap:10px}
 .tablewrap tr{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px 14px;padding:12px 14px;background:#fff;border:1px solid var(--line);border-radius:16px;box-shadow:0 1px 2px rgba(20,24,28,.04)}
 .tablewrap table td,.tablewrap table.fit td{display:flex;flex-direction:column;align-items:flex-start;gap:2px;padding:0;border:0;text-align:left!important;min-width:0;background:none!important}
 .tablewrap td::before{content:attr(data-label);font-size:11.5px;font-weight:650;color:var(--muted)}
 .tablewrap td:not([data-label]),.tablewrap td[colspan]{grid-column:1 / -1}
 .tablewrap td:not([data-label])::before{display:none}
 .tablewrap td:first-child{grid-column:1 / -1;font-size:15.5px;font-weight:650}
 .tablewrap td:first-child::before{display:none}
 .tablewrap td:not([data-label]) .row{justify-content:flex-start}
 .tablewrap td.empty{padding:18px 0;align-items:center}
 .tablewrap tr.click{cursor:pointer;transition:transform .12s}
 .tablewrap tr.click:active{transform:scale(.985)}
 .tablewrap tr[aria-expanded="true"]{border-color:var(--accent);box-shadow:0 0 0 1px var(--accent)}
 .tablewrap tr:has(> td[colspan]){background:#FBFAF7}
}

@media (max-width:380px){
 .callbar{gap:6px}
 .callbtn{width:46px;height:46px}
 .tab{font-size:10.5px}
 .tabicon{width:42px}
 .pbgrid{grid-template-columns:minmax(0,1fr)}
}

/* Touch screens: no hover lifts, press feedback instead */
@media (hover:none){
 .grid>.card:hover,.lptcard:hover,.lpfeat:hover,.lpway:hover,.vtile:hover,button.exmedia:hover,.herochip:hover{transform:none!important;box-shadow:none}
 .excard:active,.sheetitem:active,.swatch:active{transform:scale(.97)}
}

@keyframes joinPulse{0%,100%{box-shadow:0 0 0 0 rgba(var(--accent-rgb),.55)}50%{box-shadow:0 0 0 8px rgba(var(--accent-rgb),0)}}
`;
