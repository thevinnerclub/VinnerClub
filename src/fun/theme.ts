// Sporty theme layer: loaded after the base styles in ui.tsx and overrides them.
// Dark athletic chrome, bold italic headings, motion, and the phone layout (bottom tab bar).
const emptyIcon = `url("data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 48 24' fill='none' stroke='%23C2410C' stroke-width='3' stroke-linecap='round'><path d='M10 4v16M38 4v16M4 8v8M44 8v8M10 12h28'/></svg>")`;

export const themeCss = `
:root{--bg:#F4F2EE;--ink:#14181C;--line:#E2DDD2;--line2:#EEEAE2;--energy:#F97316;--night:#14181C;--night2:#1F252C}
body{background:var(--bg)}
h1{font-size:27px;font-weight:800;font-style:italic;letter-spacing:-.025em}
h2{font-weight:750;letter-spacing:-.015em}

/* Sidebar */
.layout{grid-template-columns:232px minmax(0,1fr)}
.side{background:var(--night);border-right:0;color:#E6EDF3;position:sticky;top:0;height:100vh;align-self:start;overflow-y:auto}
.brand b{font-style:italic;font-weight:850;font-size:23px;color:#fff;letter-spacing:-.03em}
.side .navbtn{color:#C9D1D9;border-radius:10px;padding:10px 12px;transition:background .15s,color .15s}
.side .navbtn svg{transition:transform .2s,color .2s}
.side .navbtn:hover{background:var(--night2);color:#fff}
.side .navbtn:hover svg{transform:translateX(2px)}
.side .navbtn[aria-current="page"]{background:var(--night3);color:#fff;box-shadow:inset 3px 0 0 var(--energy);font-weight:650}
.side .navbtn[aria-current="page"] svg{color:var(--energy)}
.side .sidefoot .muted{color:#9DA7B1}
.side .sidefoot .btn.ghost{color:#C9D1D9}
.side .sidefoot .btn.ghost:hover{background:var(--night2)}
.siderun{display:flex;align-items:center;gap:8px;color:#fff;font-weight:700;font-style:italic;margin-bottom:10px}

/* Surfaces */
.main{padding:24px 30px 64px}
.topbar{border-bottom:0;padding-bottom:6px;margin-bottom:16px}
.viewas{width:240px}
.card,.kpis,.tablewrap{border-radius:14px;border-color:var(--line);box-shadow:0 1px 2px rgba(20,24,28,.04)}
.grid>.card{transition:transform .2s ease,box-shadow .2s ease}
.grid>.card:hover{transform:translateY(-2px);box-shadow:0 10px 24px rgba(20,24,28,.08)}
.kpi{position:relative;padding:16px 18px 14px}
.kpi::before{content:'';position:absolute;left:18px;top:0;width:28px;height:3px;border-radius:0 0 3px 3px;background:var(--energy)}
.kpi .v{font-size:25px;font-weight:700;letter-spacing:-.02em}
th{background:#FAF8F4}
tr.click:hover td{background:var(--accent-tint)}

/* Controls */
.btn{border-radius:9px;height:36px;font-weight:560;transition:transform .12s ease,box-shadow .2s ease,background .15s,border-color .15s}
.btn.sm{height:30px;border-radius:8px}
.btn:active:not(:disabled){transform:scale(.96)}
.btn.primary{box-shadow:0 4px 12px rgba(var(--accent-rgb),.22)}
.btn.primary:hover:not(:disabled){background:var(--accent-hover);transform:translateY(-1px);box-shadow:0 8px 18px rgba(var(--accent-rgb),.3)}
.input{border-radius:9px;transition:border-color .15s,box-shadow .15s}
.input:focus{outline:none;border-color:var(--energy);box-shadow:0 0 0 3px rgba(var(--energy-rgb),.22)}
.seg{border-radius:10px;max-width:100%;overflow-x:auto}
.seg button{transition:background .15s,color .15s}
.livedot{position:relative}
.livedot::after{content:'';position:absolute;inset:-4px;border-radius:50%;border:2px solid var(--bad);animation:ring 1.6s ease-out infinite}
.card.empty::before,td.empty::before{content:'';display:block;width:46px;height:24px;margin:0 auto 8px;background:var(--accent);-webkit-mask:${emptyIcon} no-repeat center/contain;mask:${emptyIcon} no-repeat center/contain;animation:bob 2.2s ease-in-out infinite}

/* Hero */
.hero{position:relative;overflow:hidden;display:flex;align-items:center;justify-content:space-between;gap:16px;background:var(--night);color:#fff;border-radius:16px;padding:22px 24px 24px;margin-bottom:16px}
.hero::before{content:'';position:absolute;inset:0;background:repeating-linear-gradient(115deg,transparent 0 22px,rgba(255,255,255,.035) 22px 44px);pointer-events:none}
.hero::after{content:'';position:absolute;left:0;right:0;bottom:0;height:4px;background:repeating-linear-gradient(90deg,var(--energy) 0 36px,transparent 36px 52px);background-size:52px 4px;animation:lane 1.1s linear infinite}
.herotext{position:relative;z-index:1;min-width:0}
.hero .kick{color:var(--energy-light);font-size:13px;font-weight:650}
.hero h2{font-size:28px;font-style:italic;font-weight:850;margin:4px 0 4px;letter-spacing:-.025em}
.hero p{margin:0;color:#C9D1D9}
.heroquote{display:block;margin-top:10px;color:#E6EDF3;font-style:italic;max-width:560px}
.heroart{position:relative;z-index:1;flex:none}

/* Figures */
.anim-runner .ar-body{animation:arBob .36s ease-in-out infinite alternate}
.anim-runner .ar-arm,.anim-runner .ar-leg{transform-box:view-box}
.anim-runner .ar-arm{transform-origin:35px 21px;animation:arSwing .36s ease-in-out infinite alternate}
.anim-runner .ar-leg{transform-origin:31px 36px;animation:arSwing .36s ease-in-out infinite alternate-reverse}
.anim-runner .ar-arm.b{animation-direction:alternate-reverse;opacity:.5}
.anim-runner .ar-leg.b{animation-direction:alternate;opacity:.5}
.anim-runner .ar-speed{animation:arSpeed .5s linear infinite}
.anim-runner .ar-ground{stroke-dasharray:6 6;animation:arGround .4s linear infinite}
.anim-lifter .al-arms,.anim-lifter .al-bar{transform-box:view-box;transform-origin:32px 26px}
.anim-lifter .al-arms{animation:alPress 1.6s ease-in-out infinite}
.anim-lifter .al-bar{animation:alBar 1.6s ease-in-out infinite}
.anim-lifter .al-spark{opacity:0;animation:alSpark 1.6s ease-in-out infinite}
.anim-dbspin{animation:dbSpin 1.1s cubic-bezier(.6,0,.4,1) infinite}

/* Page motion */
.page>*{animation:rise .45s cubic-bezier(.2,.7,.2,1) both}
.page>*:nth-child(2){animation-delay:.05s}.page>*:nth-child(3){animation-delay:.1s}.page>*:nth-child(4){animation-delay:.15s}.page>*:nth-child(5){animation-delay:.2s}.page>*:nth-child(n+6){animation-delay:.25s}
.kpis .kpi{animation:rise .5s cubic-bezier(.2,.7,.2,1) both}
.kpis .kpi:nth-child(2){animation-delay:.06s}.kpis .kpi:nth-child(3){animation-delay:.12s}.kpis .kpi:nth-child(4){animation-delay:.18s}.kpis .kpi:nth-child(5){animation-delay:.24s}
.modalback{animation:fade .2s ease}
.modal{border-radius:16px;animation:pop .28s cubic-bezier(.2,.9,.3,1.15);box-shadow:0 20px 50px rgba(0,0,0,.2)}
.toast{border-radius:12px;animation:toastIn .3s cubic-bezier(.2,.8,.2,1);box-shadow:0 10px 30px rgba(0,0,0,.25)}

/* Splash */
.splash{position:fixed;inset:0;z-index:100;background:var(--night);color:#fff;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:16px;padding:24px;text-align:center;transition:opacity .35s ease;cursor:pointer}
.splash.out{opacity:0;pointer-events:none}
.sbrand{display:flex;align-items:center;gap:12px;font-size:36px;font-weight:850;font-style:italic;letter-spacing:-.03em}
.strack{width:min(320px,80vw);height:6px;border-radius:3px;background:#262C33;overflow:hidden}
.strack i{display:block;height:100%;background:var(--energy);transform-origin:left;animation:fill 1.4s cubic-bezier(.4,0,.2,1) forwards}
.splash p{color:#C9D1D9;max-width:340px;margin:0;font-size:14.5px}

/* Celebration */
.celeb{position:fixed;inset:0;z-index:90;background:rgba(20,24,28,.6);display:flex;align-items:center;justify-content:center;padding:16px;animation:fade .2s ease}
.celebcard{position:relative;z-index:92;background:#fff;border-radius:20px;max-width:430px;width:100%;margin-top:50px;padding:20px 22px 22px;text-align:center;animation:pop .5s cubic-bezier(.2,.9,.3,1.3)}
.celebart{width:118px;height:118px;margin:-78px auto 8px;border-radius:50%;background:var(--night);display:flex;align-items:center;justify-content:center;box-shadow:0 0 0 6px #fff,0 12px 30px rgba(20,24,28,.3)}
.celebcard h2{font-size:30px;font-style:italic;font-weight:850;letter-spacing:-.03em}
.celebstats{display:flex;justify-content:center;gap:10px;margin:16px 0;flex-wrap:wrap}
.celebstats div{background:var(--accent-soft);border-radius:12px;padding:10px 14px;min-width:96px;animation:rise .5s .2s both}
.celebstats b{display:block;font-family:var(--mono);font-size:24px;color:var(--accent-deep)}
.celebstats span{font-size:12.5px;color:var(--accent-deeper)}
.celebquote{font-style:italic;color:var(--muted);margin:0 0 16px}
.confetti{position:fixed;inset:0;pointer-events:none;overflow:hidden;z-index:91}
.confetti span{position:absolute;top:-24px;border-radius:2px;animation-name:fall;animation-timing-function:linear;animation-fill-mode:forwards}

/* Client call screen */
.callwait p.waitquote,.waitquote{color:#C9D1D9;font-style:italic;font-size:14px;max-width:360px;margin:0}
.waitq{margin:8px 2px 0;font-size:13px;font-style:italic;color:var(--muted)}
.donewrap{position:relative;z-index:92;flex:1;display:flex;flex-direction:column;align-items:center;justify-content:center;text-align:center;gap:10px;padding:24px}
.donewrap h2{font-size:34px;font-style:italic;font-weight:850;letter-spacing:-.03em;animation:pop .5s cubic-bezier(.2,.9,.3,1.3) both}
.donewrap p{color:#C9D1D9;margin:0}
.donestats{display:flex;gap:10px;flex-wrap:wrap;justify-content:center;margin:6px 0}
.donestats div{background:var(--night3);border-radius:12px;padding:10px 16px;min-width:110px}
.donestats b{display:block;font-size:22px;color:var(--energy-light)}
.donestats span{font-size:12.5px;color:#C9D1D9}

/* Phone layout */
.mhead,.tabbar,.sheetback{display:none}
@media (max-width:860px){
 .layout{grid-template-columns:minmax(0,1fr)}
 .side{display:none}
 .mhead{display:flex;align-items:center;gap:10px;position:sticky;top:0;z-index:30;background:var(--night);color:#fff;padding:10px 14px;padding-top:calc(10px + env(safe-area-inset-top))}
 .mhead b{font-size:21px;font-style:italic;font-weight:850;letter-spacing:-.03em}
 .mlive{margin-left:auto;display:inline-flex;align-items:center;gap:8px;background:var(--night3);color:#fff;border:0;border-radius:999px;padding:6px 12px;font:inherit;font-size:13px;font-weight:650;cursor:pointer}
 .main{padding:14px 14px calc(96px + env(safe-area-inset-bottom))}
 .topbar{align-items:stretch;gap:10px}
 .topbar>div:first-child{min-width:0}
 .viewas{width:100%}
 h1{font-size:24px}
 .kpis{display:grid;grid-template-columns:repeat(2,minmax(0,1fr))}
 .kpi{border-right:1px solid var(--line2);border-bottom:1px solid var(--line2)}
 .kpi .v{font-size:21px}
 .input,select.input,textarea.input{font-size:16px;height:40px}
 textarea.input{height:auto}
 .btn{height:40px}
 .btn.sm{height:34px}
 .hero{padding:16px 16px 20px;border-radius:14px}
 .hero h2{font-size:22px}
 .heroart svg{width:74px;height:74px}
 .modalback{align-items:flex-end;padding:0}
 .modal{max-width:none;border-radius:20px 20px 0 0;max-height:92vh;overflow-y:auto;padding:18px 16px calc(20px + env(safe-area-inset-bottom));animation:sheetUp .3s cubic-bezier(.2,.8,.2,1)}
 .toast{bottom:calc(84px + env(safe-area-inset-bottom))}
 .tabbar{display:flex;position:fixed;left:0;right:0;bottom:0;z-index:40;background:var(--night);backdrop-filter:blur(8px);padding:6px 4px calc(6px + env(safe-area-inset-bottom));justify-content:space-around}
 .tab{flex:1;display:flex;flex-direction:column;align-items:center;gap:3px;background:none;border:0;color:#9DA7B1;font:inherit;font-size:11.5px;font-weight:650;padding:4px 2px;cursor:pointer;min-width:0}
 .tab[aria-current="page"]{color:#fff}
 .tabicon{position:relative;display:flex;align-items:center;justify-content:center;width:48px;height:30px;border-radius:15px;transition:background .2s,transform .2s}
 .tab[aria-current="page"] .tabicon{background:var(--accent);animation:pop .3s cubic-bezier(.2,.9,.3,1.4)}
 .tab:active .tabicon{transform:scale(.9)}
 .tabdot{position:absolute;top:-3px;right:2px;min-width:17px;height:17px;border-radius:9px;background:var(--energy);color:var(--night);font-size:11px;font-weight:800;display:flex;align-items:center;justify-content:center;padding:0 4px}
 .tabdot.hand{background:#E3B341}
 .sheetback{display:flex;position:fixed;inset:0;z-index:35;background:rgba(20,24,28,.45);align-items:flex-end;animation:fade .2s}
 .sheet{width:100%;background:#fff;border-radius:20px 20px 0 0;padding:8px 12px calc(86px + env(safe-area-inset-bottom));animation:sheetUp .28s cubic-bezier(.2,.8,.2,1)}
 .sheetgrab{width:40px;height:4px;border-radius:2px;background:var(--line);margin:4px auto 10px}
 .sheetitem{display:flex;align-items:center;gap:12px;width:100%;padding:14px 12px;border:0;background:none;border-radius:12px;font:inherit;font-size:15.5px;color:var(--ink);cursor:pointer;text-align:left}
 .sheetitem:hover,.sheetitem[aria-current="page"]{background:var(--accent-soft)}
 .sheetfoot{display:flex;align-items:center;justify-content:space-between;gap:8px;padding:8px 12px 0;font-size:13px}
 .grid>.card:hover{transform:none}
}

.talkbar.over{background:#3A2F12;border:1px solid #E3B341;color:#FCE7B2}
.talkbar.over b{color:#fff}
.vtile{transition:transform .2s ease}
.vtile:hover{transform:translateY(-1px)}
.navbtn:focus-visible,.tab:focus-visible,.sheetitem:focus-visible{outline:2px solid var(--energy);outline-offset:2px}
@media (max-width:860px){
 .mright{margin-left:auto;display:flex;align-items:center;gap:8px;min-width:0}
 .mhead .mlive{margin-left:0;white-space:nowrap}
 .mrole{max-width:42vw;height:34px;border-radius:999px;border:1px solid #3D454D;background:var(--night3);color:#fff;font:inherit;font-size:16px;padding:0 10px}
 .topbar .viewas{display:none}
 .sechead>.field{width:100%!important}
 .livegrid{gap:10px}
 .stagehead{font-size:12.5px}
 .classbar{padding:10px 12px}
 .celebcard h2{font-size:26px}
 .donewrap h2{font-size:28px}
}
@media (max-width:640px){
 table.fit{min-width:0}
 .hc2 th:nth-child(2),.hc2 td:nth-child(2),.hc3 th:nth-child(3),.hc3 td:nth-child(3),.hc4 th:nth-child(4),.hc4 td:nth-child(4),.hc5 th:nth-child(5),.hc5 td:nth-child(5),.hc6 th:nth-child(6),.hc6 td:nth-child(6),.hc7 th:nth-child(7),.hc7 td:nth-child(7){display:none}
 td,th{padding:9px 10px}
 .talkbar{font-size:13px}
 .talkbar .btn{margin-left:0}
}
.exmedia{position:relative;display:inline-flex;align-items:center;justify-content:center;flex:none;overflow:hidden;border-radius:10px;background:#E8ECEF;border:0;padding:0;color:var(--muted)}
button.exmedia{cursor:zoom-in;transition:transform .15s ease,box-shadow .15s ease}
button.exmedia:hover{transform:scale(1.05);box-shadow:0 6px 16px rgba(20,24,28,.18)}
button.exmedia:focus-visible{outline:2px solid var(--energy);outline-offset:2px}
.exmedia img,.exmedia video{width:100%;height:100%;object-fit:cover;transform:scale(1.28) translateY(1%);pointer-events:none}
.exmedia.none{background:var(--line2)}
.explay{position:absolute;right:4px;bottom:4px;width:18px;height:18px;border-radius:50%;background:rgba(20,24,28,.72);color:#fff;display:flex;align-items:center;justify-content:center}
.pickeropt{justify-content:flex-start}
.pickeropt>span:last-child{margin-left:auto}
.excards{display:grid;grid-template-columns:repeat(auto-fill,minmax(260px,1fr));gap:12px}
.excard{display:flex;align-items:center;gap:12px;padding:10px;text-align:left;font:inherit;color:inherit;cursor:pointer;background:#fff}
.excard>span:last-child{display:flex;flex-direction:column;gap:2px}
.excardrx{font-size:13px;color:#3D444D}
.excardcue{font-size:12.5px;color:var(--muted)}
.exviewer img,.exviewer video{display:block;width:100%;max-width:440px;aspect-ratio:1;margin:0 auto;border-radius:14px;background:#E8ECEF;object-fit:cover}
.nowcard.hasgif{display:grid;grid-template-columns:auto 1fr;column-gap:12px;align-items:center}
.nowcard.hasgif>span:not(.nowgif){grid-column:2}
.nowgif{grid-row:1 / span 6;width:96px;height:96px;border-radius:10px;overflow:hidden;background:#E8ECEF}
.nowgif img{width:100%;height:100%;object-fit:cover;transform:scale(1.28) translateY(1%)}
@media (max-width:640px){.nowgif{width:72px;height:72px}.excards{grid-template-columns:1fr}}
.logexs{display:flex;flex-direction:column;gap:10px;margin:12px 0}
.logex{padding:12px}
.logexhead{display:flex;align-items:center;gap:10px;margin-bottom:8px}
.setgrid{display:grid;grid-template-columns:34px minmax(0,1fr) minmax(0,1fr) 44px 32px;gap:6px;align-items:center;padding:3px 0}
.setgrid.head{font-size:12.5px;color:var(--muted);font-weight:600}
.setgrid>.num{text-align:center;font-weight:700;color:var(--muted)}
.setgrid.done>.num{color:var(--good)}
.setgrid.done .input{background:var(--good-soft);border-color:#B7DDBF}
.setcheck{width:42px;height:36px;border-radius:9px;border:1.5px solid var(--line);background:#fff;color:#8C8577;display:inline-flex;align-items:center;justify-content:center;cursor:pointer;transition:background .15s,color .15s,transform .12s}
.setcheck.on{background:var(--good);border-color:var(--good);color:#fff;animation:pop .25s}
.setcheck:active{transform:scale(.92)}
.setcheck:focus-visible{outline:2px solid var(--energy);outline-offset:2px}
.pbgrid{display:grid;grid-template-columns:repeat(auto-fill,minmax(220px,1fr));gap:10px}
.pb{display:flex;align-items:center;gap:10px;padding:10px}
.pb b,.pb span{display:block}
.pb span{font-size:13px}
.logcard{padding:12px 14px}
.logcard ul{margin:8px 0 0;padding:0;list-style:none;display:flex;flex-direction:column;gap:4px;font-size:13.5px}
.logcard li{display:flex;justify-content:space-between;gap:10px;flex-wrap:wrap}
.prtag{display:inline-block;margin-left:6px;padding:0 6px;border-radius:999px;background:var(--accent-soft);color:var(--accent-deep);font-size:11.5px;font-weight:700;vertical-align:1px}
.coachnote{margin-top:8px;padding:8px 10px;border-radius:8px;background:var(--accent-soft);color:var(--accent-deeper);font-size:13.5px}
@media (max-width:860px){.setcheck{height:40px}}
.livelog{margin-top:10px;padding:10px;border-radius:10px;background:#FAF8F4;border:1px solid var(--line2)}
.setgrid.live{grid-template-columns:30px minmax(0,1fr) minmax(0,1fr) 42px}
.restchip{display:inline-flex;align-items:center;gap:6px;padding:2px 3px 2px 10px;border-radius:999px;background:var(--night);color:#fff;font-size:12.5px;animation:pop .25s}
.restchip button{border:0;background:#3D454D;color:#fff;border-radius:999px;font:inherit;font-size:12px;padding:2px 8px;cursor:pointer}
.nowsets{display:flex;align-items:center;gap:4px;margin-top:6px}
.nowsets i{width:14px;height:6px;border-radius:3px;background:#3D454D;transition:background .3s}
.nowsets i.on{background:#3FB950}
.nowsets em{font-style:normal;margin-left:6px;font-size:12.5px}
.nowrest{display:inline-block;width:max-content;margin-top:6px;padding:2px 10px;border-radius:999px;background:var(--accent);color:#fff;font-weight:700;font-size:13px;animation:pop .25s}
.sugchip{display:flex;align-items:flex-start;gap:8px;margin:8px 0 4px;padding:8px 10px;border-radius:10px;font-size:13px;background:var(--line2);color:#3D444D}
.sugchip>svg{flex:none;margin-top:1px}
.sugchip.up,.sugchip.more{background:var(--good-soft);color:var(--good)}
.sugchip.down{background:var(--warn-soft);color:var(--warn)}
.sugtext{flex:1;min-width:0}
.sugwhy{display:block;color:#3D444D;font-size:12.5px;margin-top:1px}
.sugchip .btn{height:28px}
.suglist{display:grid;grid-template-columns:repeat(auto-fill,minmax(320px,1fr));gap:10px}
.sugrow{display:flex;gap:12px;padding:12px;align-items:flex-start}
.excardnext{font-size:12.5px;font-weight:650;color:#3D444D}
.excardnext.up,.excardnext.more{color:var(--good)}
.excardnext.down{color:var(--warn)}
.nowtoday{margin-top:4px;font-size:13px}
.nowtoday b{color:#3FB950}
@media (max-width:640px){.suglist{grid-template-columns:1fr}}
.rulegrid{display:grid;grid-template-columns:repeat(auto-fit,minmax(220px,1fr));gap:10px}
.rulepreview{margin:0;padding-left:18px;display:flex;flex-direction:column;gap:3px;font-size:13.5px}
.seg button:disabled{cursor:not-allowed;opacity:.55}
.swatches{display:grid;grid-template-columns:repeat(auto-fill,minmax(104px,1fr));gap:8px}
.swatch{display:flex;flex-direction:column;align-items:center;gap:6px;padding:10px 6px;border:1.5px solid var(--line);border-radius:12px;background:#fff;color:var(--ink);font:inherit;font-size:12.5px;cursor:pointer;transition:border-color .15s,transform .12s}
.swatch:hover{border-color:#B9B3A6}
.swatch:active{transform:scale(.96)}
.swatch[aria-pressed="true"]{border-color:var(--ink);box-shadow:inset 0 0 0 1px var(--ink);font-weight:650}
.swatch i{position:relative;width:34px;height:34px;border-radius:50%;background:var(--sw);box-shadow:inset 0 0 0 1px rgba(0,0,0,.12)}
.swatch i::after{content:'';position:absolute;right:-2px;bottom:-2px;width:14px;height:14px;border-radius:50%;background:var(--sw2);border:2px solid #fff}
.swatch:focus-visible{outline:2px solid var(--energy);outline-offset:2px}
.colorpick{width:64px;height:40px;padding:2px;border:1px solid var(--line);border-radius:9px;background:#fff;cursor:pointer}
.themeprev{border:1px solid var(--line);border-radius:14px;overflow:hidden}
.themeprev-bar{display:flex;align-items:center;gap:8px;flex-wrap:wrap;background:var(--night);color:#fff;padding:10px 12px}
.themeprev-bar b{font-style:italic;font-weight:850}
.themeprev-pill{display:inline-flex;align-items:center;gap:6px;margin-left:8px;padding:4px 10px;border-radius:8px;background:var(--night3);box-shadow:inset 3px 0 0 var(--energy);font-size:13px}
.themeprev-pill svg{color:var(--energy)}
.themeprev-kick{margin-left:auto;color:var(--energy-light);font-size:13px;font-weight:650}
.themeprev-body{display:flex;align-items:center;gap:10px;flex-wrap:wrap;padding:12px;background:var(--bg)}
.login{min-height:100vh;display:grid;grid-template-columns:minmax(0,1.1fr) minmax(0,1fr);background:var(--bg)}
.loginart{position:relative;overflow:hidden;background:var(--night);color:#fff;display:flex;flex-direction:column;justify-content:center;align-items:flex-start;gap:18px;padding:48px}
.loginart::before{content:'';position:absolute;inset:0;background:repeating-linear-gradient(115deg,transparent 0 22px,rgba(255,255,255,.035) 22px 44px);pointer-events:none}
.loginart::after{content:'';position:absolute;left:0;right:0;bottom:0;height:4px;background:repeating-linear-gradient(90deg,var(--energy) 0 36px,transparent 36px 52px);background-size:52px 4px;animation:lane 1.1s linear infinite}
.loginart>*{position:relative}
.loginart p{color:#C9D1D9;margin:0;max-width:420px}
.loginart .heroquote{font-size:18px;max-width:440px;margin:0}
.logincard{align-self:center;justify-self:center;width:min(400px,calc(100vw - 32px));display:flex;flex-direction:column;gap:12px;padding:28px;background:#fff;border:1px solid var(--line);border-radius:18px;box-shadow:0 20px 50px rgba(20,24,28,.12);animation:pop .4s cubic-bezier(.2,.9,.3,1.15)}
.logincard h1{font-size:30px}
.pwwrap{position:relative}
.pwwrap .input{padding-right:44px}
.pwtoggle{position:absolute;right:4px;top:50%;transform:translateY(-50%);width:36px;height:32px;border:0;background:none;color:var(--muted);border-radius:8px;cursor:pointer;display:inline-flex;align-items:center;justify-content:center}
.pwtoggle:hover{background:var(--line2)}
.pwtoggle:focus-visible{outline:2px solid var(--energy)}
.loginerr{background:var(--bad-soft);color:var(--bad);padding:9px 12px;border-radius:9px;font-size:13.5px}
.topright{gap:8px;align-items:flex-end}
.signedin{display:flex;flex-direction:column;gap:2px;margin-bottom:10px;color:#C9D1D9}
.signedin b{color:#fff}
@media (max-width:860px){
 .login{grid-template-columns:minmax(0,1fr);align-content:start}
 .loginart{padding:28px 20px 40px;align-items:center;text-align:center;gap:10px}
 .loginart .heroquote{display:none}
 .loginart .anim-runner{width:88px;height:88px}
 .logincard{margin:-24px auto 32px;padding:22px 18px}
 .topright{width:100%;justify-content:flex-end}
}
@keyframes rise{from{opacity:0;transform:translateY(10px)}to{opacity:1;transform:none}}
@keyframes fade{from{opacity:0}to{opacity:1}}
@keyframes pop{from{opacity:0;transform:scale(.92)}to{opacity:1;transform:none}}
@keyframes sheetUp{from{transform:translateY(100%)}to{transform:none}}
@keyframes toastIn{from{opacity:0;transform:translate(-50%,16px)}to{opacity:1;transform:translate(-50%,0)}}
@keyframes ring{0%{transform:scale(.6);opacity:.9}100%{transform:scale(1.8);opacity:0}}
@keyframes bob{0%,100%{transform:translateY(0) rotate(-4deg)}50%{transform:translateY(-4px) rotate(4deg)}}
@keyframes lane{to{background-position:52px 0}}
@keyframes fill{from{transform:scaleX(0)}to{transform:scaleX(1)}}
@keyframes fall{0%{transform:translateY(0) rotate(var(--r));opacity:1}85%{opacity:1}100%{transform:translateY(105vh) rotate(calc(var(--r) + 540deg));opacity:0}}
@keyframes arBob{from{transform:translateY(0)}to{transform:translateY(-2px)}}
@keyframes arSwing{from{transform:rotate(-32deg)}to{transform:rotate(32deg)}}
@keyframes arSpeed{from{transform:translateX(6px);opacity:1}to{transform:translateX(-6px);opacity:0}}
@keyframes arGround{to{stroke-dashoffset:12}}
@keyframes alPress{0%,18%{transform:scaleY(.5)}55%,72%{transform:scaleY(2.1)}100%{transform:scaleY(.5)}}
@keyframes alBar{0%,18%{transform:translateY(5px)}55%,72%{transform:translateY(-11px)}100%{transform:translateY(5px)}}
@keyframes alSpark{0%,50%{opacity:0}60%,70%{opacity:1}82%,100%{opacity:0}}
@keyframes dbSpin{0%{transform:rotate(0)}50%{transform:rotate(180deg)}100%{transform:rotate(360deg)}}

@media (prefers-reduced-motion:reduce){
 *,*::before,*::after{animation-duration:.001ms!important;animation-iteration-count:1!important;transition-duration:.001ms!important}
 .confetti{display:none}
}
`;
