// Polish layer: page transitions, the tab bar pill, live call extras, set logging, admin badges.
export const plusCss = `
/* Smooth scrolling on pages full of exercise animations */
.vinner-scrolling .card,.vinner-scrolling .exmedia,.vinner-scrolling .excard,.vinner-scrolling .mpgexc,.vinner-scrolling .achtile,.vinner-scrolling .plcard,.vinner-scrolling .exrow{pointer-events:none}
.exmedia{contain:layout paint;transform:translateZ(0)}
.exmedia video,.exmedia img{backface-visibility:hidden}
.excards>.excard,.mpgex>.mpgexc{content-visibility:auto;contain-intrinsic-size:auto 110px}
/* Page transitions (View Transitions where supported) */
.main .page{view-transition-name:vinnerpage}
/* Only the page content animates. The screen behind it and the fixed bars (phone tab bar, header, Join bar,
   laptop menu) are taken out of the snapshot and shown live, so they never fade, double up or flicker. */
::view-transition-old(root){display:none}
::view-transition-new(root){animation:none}
.tabbar{view-transition-name:vinnertabbar}
.mhead{view-transition-name:vinnerhead}
.joinbar{view-transition-name:vinnerjoin}
.side{view-transition-name:vinnerside}
::view-transition-group(vinnertabbar),::view-transition-group(vinnerhead),::view-transition-group(vinnerjoin),::view-transition-group(vinnerside){animation:none}
::view-transition-old(vinnertabbar),::view-transition-old(vinnerhead),::view-transition-old(vinnerjoin),::view-transition-old(vinnerside){display:none}
::view-transition-new(vinnertabbar),::view-transition-new(vinnerhead),::view-transition-new(vinnerjoin),::view-transition-new(vinnerside){animation:none}
::view-transition-old(vinnerpage){animation:vtOut .22s ease both}
::view-transition-new(vinnerpage){animation:vtIn .34s cubic-bezier(.2,.8,.2,1) both}
html[data-navdir="back"]::view-transition-old(vinnerpage){animation-name:vtOutBack}
html[data-navdir="back"]::view-transition-new(vinnerpage){animation-name:vtInBack}
@keyframes vtOut{to{opacity:0;transform:translateX(-28px)}}
@keyframes vtIn{from{opacity:0;transform:translateX(36px)}}
@keyframes vtOutBack{to{opacity:0;transform:translateX(28px)}}
@keyframes vtInBack{from{opacity:0;transform:translateX(-36px)}}
.side .navbtn{transition:background .15s,color .15s,box-shadow .25s}
.mtitle,.tabpill{display:none}
@media (max-width:860px){
 .mhead{transition:box-shadow .2s}
 .mhead.scrolled{box-shadow:0 6px 18px rgba(0,0,0,.28)}
 .mtitle{display:block;position:absolute;left:50%;top:50%;transform:translate(-50%,-20%);opacity:0;max-width:42vw;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;color:#fff;font-weight:800;font-size:16px;transition:opacity .2s,transform .25s;pointer-events:none;margin-top:calc(env(safe-area-inset-top) / 2)}
 .mhead.titled .mtitle{opacity:1;transform:translate(-50%,-50%)}
 .mbrand b{transition:opacity .2s}
 .mhead.titled .mbrand b{opacity:0}
 .tabpill{display:flex;position:absolute;top:10px;left:calc(4px + (100% - 8px) / var(--n) * var(--i));width:calc((100% - 8px) / var(--n));height:30px;justify-content:center;pointer-events:none;transition:left .42s cubic-bezier(.3,1.4,.5,1)}
 .tabpill::before{content:'';width:48px;height:30px;border-radius:15px;background:var(--accent);box-shadow:0 4px 14px rgba(var(--accent-rgb),.45)}
 .tab{position:relative;z-index:1}
 .tab[aria-current="page"] .tabicon{background:transparent!important;animation:none!important}
 .tab[aria-current="page"] .tabicon svg{animation:tabHop .45s cubic-bezier(.3,1.5,.5,1)}
}
@media (max-width:380px){.tabpill::before{width:42px}}
@keyframes tabHop{0%{transform:none}40%{transform:translateY(-4px) scale(1.12)}100%{transform:none}}

/* Live call screen */
.vview{position:absolute;inset:0;display:block;overflow:hidden;background:#1B2026}
.vview>video:not(.vback){position:relative;z-index:1}
.vback{position:absolute;left:50%;top:50%;width:11.2%;height:11.2%;margin:-5.6% 0 0 -5.6%;object-fit:cover;filter:blur(1.5px) brightness(.5) saturate(1.2);pointer-events:none}
.vtile.tall .vview>video:not(.vback){filter:drop-shadow(0 0 18px rgba(0,0,0,.45))}
/* Spotlight on a phone held upright: a taller tile, so the person is bigger */
.spot .vtile.big.tall{aspect-ratio:auto;height:min(72vh,calc((100vw - 60px) * .9));max-height:78vh}

.stage{position:relative}
/* Full screen: the stage fills the whole screen. Parents with a transform, filter or stacking context
   would trap a fixed element inside them (the bug: page, banner and side menu still showing), so they're
   neutralised while the stage is full. */
html.vinner-stagefull body *:has(.stage.isfull){transform:none!important;filter:none!important;backdrop-filter:none!important;animation:none!important;contain:none!important;will-change:auto!important;z-index:auto!important;isolation:auto!important;content-visibility:visible!important;view-transition-name:none!important}
html.vinner-stagefull .tabbar,html.vinner-stagefull .mhead,html.vinner-stagefull .side,html.vinner-stagefull .sidenav{visibility:hidden}
.stage.isfull{position:fixed;inset:0;z-index:60;border-radius:0;width:100vw;height:100vh;height:100dvh;margin:0;overflow:hidden;display:flex;flex-direction:column;background:radial-gradient(120% 80% at 50% 0%,#1A2340 0%,#0B1122 60%)}
.stage.isfull .stagehead{flex:none;padding:12px 18px;font-size:14px;background:rgba(11,17,34,.6);border-bottom:1px solid rgba(255,255,255,.06)}
.stagetitle{display:inline-flex;align-items:center;gap:6px;flex-wrap:wrap}
.fslive{display:inline-flex;align-items:center;gap:6px;font-size:11px;font-weight:850;letter-spacing:.08em;padding:3px 9px;border-radius:99px;background:#D1242F;color:#fff;margin-right:4px}
.fslive i{width:7px;height:7px;border-radius:50%;background:#fff;animation:fsPulse 1.4s ease-in-out infinite}
@keyframes fsPulse{50%{opacity:.35}}
.fsclock{margin-left:6px;padding:2px 8px;border-radius:7px;background:rgba(255,255,255,.08);font-family:var(--mono);font-size:12.5px;color:#fff}
.fsexit{display:inline-flex;align-items:center;gap:6px;height:30px;padding:0 12px;border-radius:9px;border:1px solid rgba(255,255,255,.16);background:rgba(255,255,255,.08);color:#fff;font:inherit;font-size:13px;font-weight:700;cursor:pointer}
.fsexit:hover{background:rgba(255,255,255,.16)}
.stage.isfull .stagebody{flex:1;min-height:0;display:flex;align-items:center;justify-content:center;padding:14px 18px;overflow:auto}
/* tiles as big as the screen allows, keeping 16:9 */
.stage.isfull .vgrid{width:100%;max-width:calc((100dvh - 190px) * 16 / 9 * var(--cols, 1) / var(--rows, 1));margin:0 auto;gap:12px}
.stage.isfull .stagebody:has(>.vgrid){overflow:hidden;align-items:stretch}
.stage.isfull .vgrid{height:100%;min-height:0;grid-template-rows:repeat(var(--rows, 1),minmax(0,1fr));grid-auto-rows:minmax(0,1fr);align-content:center}
.stage.isfull .vgrid>.vtile{aspect-ratio:auto;width:100%;height:100%;min-height:0;max-height:100%}
.stage.isfull .vtile{border-radius:14px}
.stage.isfull .vtile::after{border-radius:14px}
/* Spotlight in full screen: pinned video fills the space left, the others in a strip below, the workout
   panel (if shown) on the right. A grid with fixed rows, so nothing overflows off the screen. */
.stage.isfull .stagebody:has(.spot){align-items:stretch;justify-content:stretch;overflow:hidden}
.stage.isfull .spot{display:grid!important;width:100%;height:100%;min-height:0;grid-template-columns:minmax(0,1fr);grid-template-rows:minmax(0,1fr) auto;grid-template-areas:'big' 'strip';gap:12px;align-items:stretch}
.stage.isfull .spot.withside{grid-template-columns:minmax(0,1fr) minmax(300px,360px);grid-template-areas:'big side' 'strip side'}
.stage.isfull .spot>.vtile{grid-area:big;align-self:center;justify-self:center;width:auto!important;height:100%!important;max-width:100%!important;max-height:100%;min-height:0;aspect-ratio:16/9;margin:0!important}
.stage.isfull .spot>.vtile.tall{aspect-ratio:3/4}
.stage.isfull .spot>.spotside{grid-area:side;max-height:100%!important;min-height:0}
.stage.isfull .spot>.strip{grid-area:strip;height:clamp(84px,14vh,130px);justify-content:center;overflow-x:auto;overflow-y:hidden}
.stage.isfull .spot>.strip>.vtile{flex:0 0 auto;height:100%;width:auto;aspect-ratio:16/9}
.stage.isfull .spot>.strip:empty{display:none}
@media (max-width:860px){
.stage.isfull .spot.withside{grid-template-columns:minmax(0,1fr);grid-template-rows:minmax(0,1fr) auto auto;grid-template-areas:'big' 'strip' 'side'}
.stage.isfull .spot>.spotside{max-height:32vh!important}
}
.stage.isfull .stagebar{flex:none;align-self:center;margin:0 0 16px;padding:10px 18px;border:1px solid rgba(255,255,255,.08);border-radius:22px;background:rgba(20,26,46,.82);backdrop-filter:blur(10px);box-shadow:0 12px 34px rgba(0,0,0,.4)}
@media (max-width:760px){.stage.isfull .stagebody{padding:8px}.stage.isfull .stagebar{margin:0 8px 10px;border-radius:18px}.fsclock{display:none}}
html.vinner-stagefull,html.vinner-stagefull body{overflow:hidden}
.stage.isfull .vgrid.few{max-width:calc((100dvh - 190px) * 16 / 9 * var(--cols, 1) / var(--rows, 1))}
.kbdbtn{width:24px;height:24px;border-radius:7px;border:1px solid #3D454D;background:var(--night2);color:#C9D1D9;font:inherit;font-size:13px;font-weight:800;cursor:pointer;flex:none}
.kbdbtn:hover{color:#fff;border-color:#8B949E}
.kbdhelp{position:absolute;right:12px;top:46px;z-index:6;width:min(310px,calc(100% - 24px));padding:12px 14px;border-radius:14px;background:#fff;color:var(--ink);box-shadow:0 18px 44px rgba(0,0,0,.4);animation:pop .2s}
.kbdhelp ul{list-style:none;margin:8px 0 0;padding:0;display:grid;gap:7px;font-size:13px}
.kbdhelp li{display:flex;justify-content:space-between;align-items:center;gap:10px}
kbd{display:inline-block;min-width:22px;padding:1px 6px;border-radius:6px;border:1px solid var(--line);border-bottom-width:2px;background:var(--bg);font-family:var(--mono);font-size:12px;text-align:center;color:var(--ink)}
.vkey{position:absolute;top:6px;left:6px;z-index:2;width:20px;height:20px;border-radius:6px;background:rgba(20,24,28,.78);color:#fff;font-size:11.5px;font-weight:800;display:flex;align-items:center;justify-content:center;pointer-events:none}
.vtile .vtop{left:30px}
.vex{position:absolute;left:6px;right:6px;bottom:34px;display:flex;align-items:center;gap:6px;pointer-events:none}
.vexname{background:rgba(20,24,28,.78);color:#fff;font-size:12px;font-weight:650;padding:2px 8px;border-radius:5px;max-width:62%;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.vsets{display:inline-flex;gap:3px;padding:5px 6px;border-radius:5px;background:rgba(20,24,28,.78)}
.vsets i{width:10px;height:5px;border-radius:2px;background:#4A525A;transition:background .3s}
.vsets i.on{background:#3FB950}
.vchip.rest{background:var(--accent);animation:pop .25s}
@media (hover:none),(max-width:860px){.kbdbtn,.vkey,.kbdhelp{display:none}.vtile .vtop{left:6px}}
@media (max-width:640px){.vtile:not(.big) .vex{display:none}}

/* Set logging */
.stepper{display:grid;grid-template-columns:30px minmax(0,1fr) 30px;align-items:stretch;border:1px solid var(--line);border-radius:10px;background:#fff;overflow:hidden;min-width:0;transition:border-color .15s,box-shadow .15s}
.stepper .input{border:0!important;border-radius:0;height:34px;text-align:center;padding:0 2px;min-width:0;-moz-appearance:textfield;box-shadow:none!important}
.stepper .input::-webkit-outer-spin-button,.stepper .input::-webkit-inner-spin-button{-webkit-appearance:none;margin:0}
.stepper button{border:0;background:var(--line2);color:var(--ink);font:inherit;font-size:18px;font-weight:700;line-height:1;cursor:pointer;padding:0}
.stepper button:active:not(:disabled){background:var(--accent-soft);color:var(--accent)}
.stepper button:disabled{opacity:.4;cursor:default}
.stepper:focus-within{border-color:var(--energy);box-shadow:0 0 0 3px rgba(var(--energy-rgb),.2)}
.setgrid.done .stepper{border-color:#B7DDBF}
.setgrid.done .stepper .input{background:var(--good-soft)}
.livelog .stepper{grid-template-columns:24px minmax(0,1fr) 24px}
.logprog{margin:12px 0 0;padding:10px 12px;border-radius:12px;background:var(--bg);font-size:13.5px}
.logbar{display:block;height:8px;border-radius:4px;background:var(--line2);overflow:hidden;margin-top:8px}
.logbar i{display:block;height:100%;border-radius:4px;background:var(--good);transition:width .45s cubic-bezier(.2,.8,.2,1)}
.logbar.big{height:12px;border-radius:6px}
.logbar.big i{background:var(--accent)}
.logex{transition:border-color .2s,box-shadow .2s}
.logex.complete{border-color:#B7DDBF}
.logex.collapsed>:not(.logexhead){display:none}
.logexhead{flex-wrap:wrap}
.logexdone{order:5;flex-basis:100%;display:flex;align-items:center;gap:6px;margin-top:2px;padding:7px 10px;border:0;border-radius:9px;background:var(--good-soft);color:var(--good);font:inherit;font-size:13px;font-weight:650;cursor:pointer;text-align:left}
.logexdone svg:last-child{margin-left:auto;transition:transform .2s}
.logexdone[aria-expanded="true"] svg:last-child{transform:rotate(90deg)}
.setless{display:none}
.restbar{position:fixed;left:50%;bottom:24px;transform:translateX(-50%);z-index:85;display:flex;align-items:center;gap:8px;padding:7px 8px 7px 7px;border-radius:999px;background:var(--night);color:#fff;box-shadow:0 16px 40px rgba(0,0,0,.42);animation:restIn .35s cubic-bezier(.2,.9,.3,1.3);max-width:calc(100vw - 20px)}
.restring{position:relative;width:46px;height:46px;flex:none}
.restring svg{transform:rotate(-90deg)}
.restring circle:last-child{transition:stroke-dashoffset .25s linear}
.restring b{position:absolute;inset:0;display:flex;align-items:center;justify-content:center;font-size:12px}
.restinfo{min-width:0;display:flex;flex-direction:column;line-height:1.25;margin-right:2px}
.restinfo small{color:var(--energy-light);font-size:11.5px;font-weight:800}
.restinfo span{font-size:12.5px;color:#C9D1D9;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;max-width:34vw}
.restbtn{height:36px;min-width:44px;padding:0 10px;border:0;border-radius:999px;background:var(--night3);color:#fff;font:inherit;font-size:13px;font-weight:800;cursor:pointer}
.restbtn.skip{background:var(--accent)}
@keyframes restIn{from{opacity:0;transform:translate(-50%,30px)}to{opacity:1;transform:translate(-50%,0)}}
@media (max-width:860px){.restbar{bottom:calc(84px + env(safe-area-inset-bottom))}}
@media (max-width:640px){
 .setgrid{grid-template-columns:26px minmax(0,1fr) minmax(0,1fr) 42px!important}
 .setgrid>:nth-child(5){display:none}
 .stepper{grid-template-columns:32px minmax(0,1fr) 32px}
 .stepper .input{height:38px;font-size:16px}
 .setless{display:inline-flex}
 .restbtn{min-width:40px;padding:0 8px}
}

/* Training streak */
.streak{position:relative;overflow:hidden;display:grid;grid-template-columns:auto minmax(0,1fr);gap:20px;align-items:center;padding:18px 20px;margin-bottom:16px;border-radius:18px;background:#fff;border:1px solid var(--line);animation:rise .5s both}
.streak.lit{border-color:rgba(var(--accent-rgb),.35);box-shadow:0 10px 30px rgba(var(--accent-rgb),.12)}
.streakhero{display:flex;flex-direction:column;align-items:center;min-width:104px;text-align:center}
.sflame .outer{fill:var(--line)}
.sflame .inner{fill:#fff;opacity:.6}
.sflame.lit{transform-origin:50% 90%;animation:flick 1.6s ease-in-out infinite;filter:drop-shadow(0 6px 14px rgba(var(--energy-rgb),.45))}
.sflame.lit .outer{fill:var(--energy)}
.sflame.lit .inner{fill:#FACC15;opacity:1;transform-origin:50% 90%;animation:flick2 1.1s ease-in-out infinite}
.streakn{font-size:34px;font-weight:900;font-style:italic;letter-spacing:-.03em;line-height:1;margin-top:4px}
.streak.lit .streakn{color:var(--accent)}
.streakl{font-size:12.5px;font-weight:700;color:var(--muted)}
.streakhead{display:flex;justify-content:space-between;gap:6px 12px;flex-wrap:wrap;align-items:baseline}
.streakhead h3{font-size:17px}
.streakgoal{font-size:12.5px;color:var(--muted)}
.sweek{display:grid;grid-template-columns:repeat(7,minmax(0,1fr));gap:6px;margin:12px 0 10px;max-width:420px}
.sday{display:flex;flex-direction:column;align-items:center;gap:4px;animation:rise .4s both;animation-delay:calc(var(--i) * .05s)}
.sday i{display:flex;align-items:center;justify-content:center;width:34px;height:34px;border-radius:50%;background:var(--line2);color:#fff}
.sday.on i{background:var(--accent);box-shadow:0 4px 12px rgba(var(--accent-rgb),.35);animation:pop .45s cubic-bezier(.2,.9,.3,1.5) both;animation-delay:calc(.25s + var(--i) * .07s)}
.sday.planned i{background:transparent;border:2px dashed var(--accent)}
.sday.planned i b{width:7px;height:7px;border-radius:50%;background:var(--accent)}
.sday.future:not(.planned) i{background:transparent;border:2px solid var(--line2)}
.sday.today i{outline:2px solid var(--ink);outline-offset:2px}
.sday small{font-size:11.5px;font-weight:700;color:var(--muted)}
.sday.today small{color:var(--ink)}
.sprog{display:flex;align-items:center;gap:10px;font-size:13px;font-weight:650}
.sprog .logbar{flex:1;margin:0;max-width:260px}
.sprog .logbar i{background:var(--accent)}
.smsg{margin:8px 0 0;font-size:13.5px}
.smsg.good{color:var(--good);font-weight:650}
.sstats{display:flex;gap:6px 16px;flex-wrap:wrap;margin-top:10px;font-size:13px;color:var(--muted)}
.sstats b{color:var(--ink)}
.sbadges{display:flex;gap:6px;flex-wrap:wrap;margin-top:10px}
.sbadge{display:inline-flex;align-items:center;gap:5px;padding:4px 10px;border-radius:999px;font-size:12px;font-weight:700;background:var(--line2);color:#57606A}
.sbadge.got{background:var(--accent-soft);color:var(--accent-deep)}
.sbadge.next{border:1.5px dashed var(--accent);background:transparent;color:var(--accent-deep)}
.streakmini{display:inline-flex;align-items:center;gap:3px;margin-left:6px;padding:0 6px;border-radius:999px;background:var(--accent-soft);color:var(--accent-deep);font-weight:700;font-size:11.5px;vertical-align:1px}
@keyframes flick{0%,100%{transform:scale(1) rotate(-2deg)}50%{transform:scale(1.06,1.1) rotate(2deg)}}
@keyframes flick2{0%,100%{transform:scale(1)}50%{transform:scale(.88,1.08)}}
@media (max-width:640px){
 .streak{grid-template-columns:minmax(0,1fr);gap:8px;padding:14px}
 .streakhero{flex-direction:row;justify-content:flex-start;gap:12px;min-width:0;text-align:left}
 .streakhero .sflame{width:40px;height:50px}
 .streakn{font-size:30px;margin:0}
 .sweek{max-width:none;gap:4px}
 .sday i{width:32px;height:32px}
}

/* Reschedule, cancel, requests */
.reasonchips{display:flex;gap:6px;flex-wrap:wrap;margin-bottom:8px}
.reasonchips .chip{height:30px;font-size:13px}
.reasonchips .chip[aria-pressed=true]{background:var(--ink);color:#fff;border-color:var(--ink)}
.reqs{border:1px solid #F1D99A;background:#FFFBF0;border-radius:14px;overflow:hidden;animation:rise .35s both}
.reqhead{display:flex;align-items:center;gap:8px;padding:11px 14px;font-weight:700;color:var(--warn);border-bottom:1px solid #F1D99A}
.reqrow{display:flex;gap:12px;align-items:flex-start;flex-wrap:wrap;padding:12px 14px;background:#fff}
.reqrow+.reqrow{border-top:1px solid var(--line2)}
.reqrow .acts{display:flex;gap:6px;flex-wrap:wrap;align-items:center;margin-left:auto}
.reqreason{margin-top:6px;padding:7px 10px;border-left:3px solid var(--warn);background:var(--warn-soft);border-radius:0 8px 8px 0;font-size:13.5px}
.pickclients{display:grid;grid-template-columns:repeat(auto-fill,minmax(170px,1fr));gap:6px}
.pickclient{display:flex;align-items:center;gap:8px;padding:7px 9px;border:1px solid var(--line);border-radius:10px;background:#fff;font:inherit;color:inherit;text-align:left;cursor:pointer;transition:border-color .15s,background .15s}
.pickclient>span:not(.avatar){flex:1;min-width:0;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.pickclient .avatar{flex:none}
.pickclient[aria-pressed=true]{border-color:var(--accent);background:var(--accent-tint);box-shadow:0 0 0 1px var(--accent)}
.pickclient:disabled{opacity:.5;cursor:not-allowed}
.linkbtn{border:0;background:none;padding:0;font:inherit;color:var(--accent);font-weight:600;text-decoration:underline;cursor:pointer}
.changenote{display:flex;gap:7px;align-items:flex-start;margin-top:10px;padding:8px 10px;border-radius:10px;font-size:13px}
.changenote.compact{margin-top:5px;padding:5px 8px;font-size:12.5px}
.changenote.wait{background:var(--warn-soft);color:var(--warn)}
.changenote.no{background:var(--bad-soft);color:var(--bad)}
.changenote.moved{background:var(--accent-tint);color:var(--ink)}
.changenote svg{flex:none;margin-top:2px}
.upitem{display:flex;align-items:center;gap:10px;padding:9px 0}
tr.rowoff td{color:var(--muted)}
tr.rowoff td:not(:last-child){text-decoration:line-through;text-decoration-color:rgba(0,0,0,.25)}

/* Client colours */
.lookgrid{display:grid;grid-template-columns:repeat(auto-fill,minmax(180px,1fr));gap:8px}
.lookbtn{display:flex;align-items:center;gap:10px;padding:10px 12px;border:1px solid var(--line);border-radius:12px;background:var(--surface);color:var(--ink);font:inherit;font-size:13.5px;cursor:pointer;text-align:left;transition:border-color .15s,box-shadow .15s}
.lookbtn i{flex:none;width:22px;height:22px;border-radius:50%;box-shadow:inset 0 0 0 2px rgba(255,255,255,.5)}
.lookbtn span{flex:1;min-width:0}
.lookbtn[aria-checked=true]{border-color:var(--accent);box-shadow:0 0 0 1px var(--accent);font-weight:650}
.lookbtn svg{color:var(--accent)}

/* Client profile */
.cprof{display:flex;gap:16px;align-items:center;margin-bottom:14px}
.cprofgoal{display:inline-flex;align-items:center;gap:6px;margin-top:8px;padding:5px 10px;border-radius:999px;background:var(--accent-tint);font-size:13px;font-weight:600}
.cprofgrid{display:grid;grid-template-columns:repeat(auto-fit,minmax(250px,1fr));gap:12px;align-items:start}
.cpcard{padding:14px 16px}
.cpcard h3{display:flex;align-items:center;gap:7px;margin-bottom:6px}
.cprow{display:flex;justify-content:space-between;gap:12px;padding:6px 0;border-top:1px solid var(--line2);font-size:13.5px}
.cpcard h3+.cprow{border-top:0}
.cprow span{color:var(--muted);flex:none}
.cprow b{font-weight:600;text-align:right;min-width:0;overflow-wrap:anywhere}
@media (max-width:640px){
 .cprof{gap:12px}
 .cprof h2{font-size:20px!important}
 .reqrow .acts{margin-left:0;width:100%}
 .reqrow .acts .btn{flex:1}
 .upitem{flex-wrap:wrap}
}

/* Equipment filter */
.eqchips{margin:10px 0 10px;align-items:center}
.eqchips .chip{flex:none}
.eqchips .chip[aria-pressed=true]{background:var(--ink);color:#fff;border-color:var(--ink)}
.eqchips .chip[aria-pressed=true] b{color:#fff}
.eqchips .chip.kit{border-color:rgba(var(--accent-rgb),.45);color:var(--accent);font-weight:650}
.eqchips .chip.kit[aria-pressed=true]{background:var(--accent);border-color:var(--accent);color:#fff}
.eqchips .chip.kit svg{flex:none}
.eqchips .eqclear{border-style:dashed;color:var(--muted)}
.eqsep{flex:none;width:1px;height:22px;background:var(--line);margin:0 2px}

/* Paged lists */
.pganchor{scroll-margin-top:76px}
.pager{display:flex;align-items:center;justify-content:space-between;gap:8px 12px;flex-wrap:wrap;margin-top:10px}
.pginfo{font-size:12.5px;color:var(--muted)}
.pginfo b{color:var(--ink)}
.pgbtns{display:flex;align-items:center;gap:3px;padding:3px;border:1px solid var(--line);border-radius:12px;background:var(--surface)}
.pgb{min-width:32px;height:32px;padding:0 8px;border:0;border-radius:9px;background:transparent;color:var(--ink);font:inherit;font-size:13px;font-weight:650;display:inline-flex;align-items:center;justify-content:center;cursor:pointer;transition:background .15s,color .15s}
.pgb:hover:not(:disabled){background:var(--line2)}
.pgb:disabled{opacity:.35;cursor:default}
.pgb[aria-current=page]{background:var(--ink);color:#fff}
.pgb:focus-visible{outline:2px solid var(--accent);outline-offset:1px}
.pgdots{width:20px;text-align:center;color:var(--muted)}
.pgmobile{display:none;padding:0 8px;font-size:13px;font-weight:650}
.histhead{align-items:flex-end;flex-wrap:wrap;gap:8px 12px}
.histsel{display:flex;gap:8px;flex-wrap:wrap}
.histsel .input{width:auto;min-width:150px;height:34px}
.histchips{margin:0 0 10px}
.histbody{animation:fade .25s}
@media (max-width:640px){
 .pager{justify-content:center}
 .pginfo{width:100%;text-align:center}
 .pgnum,.pgdots{display:none}
 .pgmobile{display:inline-block}
 .pgb{min-width:44px;height:38px}
 .histsel{width:100%}
 .histsel .input{flex:1;min-width:0;height:40px}
}

/* Body weight */
.wthead{display:flex;align-items:flex-end;justify-content:space-between;gap:10px 16px;flex-wrap:wrap;margin-bottom:10px}
.wthead h2{margin:0}
.wtcard{padding:14px;border-radius:18px;box-shadow:0 1px 2px rgba(31,35,40,.04),0 10px 28px -16px rgba(31,35,40,.18)}
.wttiles{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:10px;margin-bottom:6px}
.wttile{padding:11px 13px;border:1px solid var(--line2);border-radius:14px;background:var(--surface);min-width:0;animation:rise .35s both}
.wttile:nth-child(2){animation-delay:.05s}.wttile:nth-child(3){animation-delay:.1s}.wttile:nth-child(4){animation-delay:.15s}
.wttile .l{font-size:12px;color:var(--muted);font-weight:600}
.wttile .v{font-size:22px;font-weight:800;line-height:1.2;margin-top:3px;white-space:nowrap}
.wttile .v small{font-size:13px;font-weight:650;color:var(--muted);margin-left:3px}
.wttile .s{font-size:12px;color:var(--muted);margin-top:2px}
.wttile .v.good,.wtrow .chg.good{color:var(--good)}
.wttile .v.bad,.wtrow .chg.bad{color:var(--bad)}
.wtbar{height:6px;border-radius:3px;background:var(--line2);margin-top:8px;overflow:hidden}
.wtbar i{display:block;height:100%;border-radius:3px;background:linear-gradient(90deg,var(--accent),var(--good));transition:width .8s cubic-bezier(.2,.8,.2,1)}
.wtchart{height:clamp(220px,56vw,280px);margin:8px -4px 0}
.wtone{padding:28px 8px;text-align:center;font-size:13.5px}
.wtlegend{display:flex;gap:4px 14px;flex-wrap:wrap;justify-content:center;font-size:11.5px;color:var(--muted);margin:2px 0 6px}
.wtlegend span{display:inline-flex;align-items:center;gap:5px}
.wtlegend i{display:inline-block;width:14px;height:0;border-top:2.5px solid var(--accent)}
.wtlegend i.b{border-top:1.5px dashed var(--ink)}
.wtlegend i.c{border-top:1.5px dashed var(--good)}
.wtlist{margin-top:8px;padding-top:10px;border-top:1px solid var(--line2)}
.wtlist h3{margin-bottom:4px}
.wtrow{display:flex;align-items:center;gap:10px;padding:6px 0;border-top:1px solid var(--line2);font-size:13.5px}
.wtlist h3+.wtrow{border-top:0}
.wtrow .d{width:64px;flex:none;color:var(--muted)}
.wtrow b{width:70px;flex:none}
.wtrow .chg{width:78px;flex:none;font-size:12.5px;color:var(--muted);font-weight:650}
.wtrow .n{flex:1;min-width:0;color:var(--muted);font-size:12.5px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.wtrow .btn{opacity:.5;padding:0 8px}
.wtrow:hover .btn,.wtrow .btn:focus-visible{opacity:1}
.wtempty{display:flex;flex-direction:column;align-items:center;gap:8px;text-align:center;padding:28px 16px;border-radius:18px}
.wtempty-ico{width:52px;height:52px;border-radius:16px;display:inline-flex;align-items:center;justify-content:center;background:var(--accent-tint);color:var(--accent)}
.wtentry{display:flex;align-items:center;justify-content:center;gap:16px;margin:6px 0 12px}
.wtstep{width:50px;height:50px;flex:none;border-radius:50%;border:1px solid var(--line);background:var(--surface);color:var(--ink);font:inherit;font-size:26px;font-weight:600;line-height:1;cursor:pointer;transition:background .15s,transform .1s}
.wtstep:hover{background:var(--line2)}
.wtstep:active{transform:scale(.92)}
.wtinput{display:flex;align-items:baseline;gap:4px;padding:0 6px 2px;border-bottom:2.5px solid var(--accent);cursor:text}
.wtinput input{width:132px;border:0;background:transparent;font:inherit;font-size:44px;font-weight:850;font-style:italic;text-align:center;font-variant-numeric:tabular-nums;color:var(--ink);outline:none;padding:0}
.wtinput span{font-size:16px;color:var(--muted);font-weight:700}
.wtquick{display:flex;justify-content:center;gap:6px;margin-bottom:10px}
.wtquick .chip{height:30px;min-width:48px;justify-content:center;font-variant-numeric:tabular-nums}
.wtdiff{text-align:center;font-size:13px;color:var(--muted);margin-bottom:14px}
.wtdiff b{color:var(--ink)}
@media (max-width:760px){
 .wthead{align-items:stretch}
 .wthead>.row{width:100%;justify-content:space-between}
 .wttiles{grid-template-columns:repeat(2,minmax(0,1fr));gap:8px}
 .wttile{padding:10px 11px}
 .wttile .v{font-size:19px}
 .wtcard{padding:10px}
 .wtrow{gap:8px}
 .wtrow .d{width:52px}
 .wtrow b{width:62px}
 .wtrow .chg{width:64px}
 .wtrow .btn{opacity:1}
 .wtinput input{font-size:40px;width:120px}
}

/* Training calendar */
.cal2 .calbar{display:flex;align-items:flex-end;justify-content:space-between;gap:10px 16px;flex-wrap:wrap;margin-bottom:10px}
.cal2 h2{margin:0}
.calstats{display:flex;gap:6px;flex-wrap:wrap;margin-top:8px}
.cst{display:inline-flex;align-items:baseline;gap:5px;padding:4px 10px;border-radius:999px;background:var(--surface);border:1px solid var(--line2);font-size:12px;color:var(--muted);white-space:nowrap}
.cst b{font-size:14px;color:var(--ink);font-variant-numeric:tabular-nums}
.cst.ok b{color:var(--good)}
.cst.miss b{color:var(--bad)}
.cst.plan b{color:var(--accent)}
.calnav{display:flex;align-items:center;gap:2px;padding:3px;border:1px solid var(--line);border-radius:12px;background:var(--surface)}
.calicon{width:32px;height:32px;border:0;border-radius:9px;background:transparent;color:var(--ink);display:inline-flex;align-items:center;justify-content:center;cursor:pointer;transition:background .15s}
.calicon:hover{background:var(--line2)}
.calmonth{min-width:128px;text-align:center;font-size:14px;animation:fade .3s}
.calnav .btn{height:32px;border-radius:9px}
.calbody{display:grid;grid-template-columns:minmax(280px,350px) minmax(0,1fr);gap:16px;padding:14px;border:1px solid var(--line);border-radius:18px;background:var(--surface);box-shadow:0 1px 2px rgba(31,35,40,.04),0 10px 28px -16px rgba(31,35,40,.18)}
.calpane{position:relative;min-width:0}
.calwds{display:grid;grid-template-columns:repeat(7,minmax(0,1fr));margin-bottom:4px}
.calwds span{text-align:center;font-size:10.5px;font-weight:700;letter-spacing:.07em;color:var(--muted);text-transform:uppercase}
.calgrid2{display:grid;grid-template-columns:repeat(7,minmax(0,1fr));gap:3px}
.calgrid2.slide-next{animation:calNext .32s cubic-bezier(.2,.8,.2,1)}
.calgrid2.slide-prev{animation:calPrev .32s cubic-bezier(.2,.8,.2,1)}
@keyframes calNext{from{opacity:0;transform:translateX(18px)}to{opacity:1;transform:none}}
@keyframes calPrev{from{opacity:0;transform:translateX(-18px)}to{opacity:1;transform:none}}
.cd{position:relative;aspect-ratio:1;max-height:50px;min-width:0;border:0;border-radius:11px;background:transparent;font:inherit;color:inherit;cursor:pointer;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:3px;padding:0;transition:background .15s,transform .12s}
.cd:hover{background:var(--line2)}
.cd:active{transform:scale(.93)}
.cd.blank{pointer-events:none}
.cd.past .cdn{color:#8C959F}
.cd.trained{background:var(--accent-tint)}
.cd.trained:hover{background:rgba(var(--accent-rgb),.18)}
.cd:focus-visible{outline:2px solid var(--accent);outline-offset:1px}
.cdn{display:inline-flex;align-items:center;justify-content:center;width:27px;height:27px;border-radius:50%;font-size:13px;font-weight:650;font-variant-numeric:tabular-nums;transition:background .15s,color .15s}
.cd.today .cdn{box-shadow:inset 0 0 0 1.5px var(--accent);color:var(--accent);font-weight:800}
.cd.sel .cdn{background:var(--ink);color:#fff;box-shadow:none;animation:calPop .25s cubic-bezier(.2,.9,.3,1.4)}
.cd.sel.today .cdn{background:var(--accent)}
@keyframes calPop{from{transform:scale(.7)}to{transform:none}}
.cdd{display:flex;gap:2px;height:5px;align-items:center}
.cdd i{width:5px;height:5px}
.cdd em{font-style:normal;font-size:10px;line-height:5px;color:var(--muted);font-weight:800}
.cdc{position:absolute;top:3px;right:3px;min-width:15px;height:15px;padding:0 3px;border-radius:8px;background:var(--ink);color:#fff;font-size:9.5px;font-weight:700;line-height:15px;text-align:center}
.cdd i,.callegend i,.tiprow i{display:inline-block;border-radius:50%;box-sizing:border-box;flex:none}
.d-ok{background:var(--good)}
.d-miss{background:var(--bad)}
.d-off{background:#AAB1B8}
.d-plan{border:1.5px solid var(--accent);background:transparent}
.d-live{background:var(--accent);animation:pulse 1.6s infinite}
.d-log{background:var(--accent)}
.callegend{display:flex;gap:4px 12px;flex-wrap:wrap;margin-top:10px;padding-top:10px;border-top:1px solid var(--line2);font-size:11.5px;color:var(--muted)}
.callegend span{display:inline-flex;align-items:center;gap:5px}
.callegend i{width:7px;height:7px}
.caltip{position:absolute;z-index:30;width:250px;pointer-events:none}
.caltip.up{transform:translate(-50%,-100%)}
.caltip.down{transform:translate(-50%,0)}
.caltipin{background:var(--night);color:#E6EDF3;border-radius:12px;padding:10px 12px;font-size:12.5px;box-shadow:0 16px 36px -10px rgba(0,0,0,.5);border:1px solid rgba(255,255,255,.08);animation:tipIn .16s ease-out}
@keyframes tipIn{from{opacity:0;scale:.95}to{opacity:1;scale:1}}
.tiph{display:block;color:#fff;font-size:13px;margin-bottom:6px}
.tiprow{display:flex;align-items:center;gap:7px;padding:3px 0}
.tiprow .num{color:#AEB7C0;width:58px;flex:none;font-size:12px}
.tiprow i{width:7px;height:7px}
.tiprow .t{flex:1;min-width:0;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;color:#fff;font-weight:600}
.tiprow small{color:#AEB7C0;flex:none}
.tipmore{color:#AEB7C0;margin-top:3px}
.tiphint{margin-top:7px;padding-top:7px;border-top:1px solid rgba(255,255,255,.1);color:#8C959F;font-size:11.5px}
.calagenda{min-width:0;border-left:1px solid var(--line2);padding-left:16px;display:flex;flex-direction:column;max-height:400px;animation:fade .25s}
.aghead{display:flex;align-items:center;justify-content:space-between;gap:8px;padding-bottom:10px;margin-bottom:10px;border-bottom:1px solid var(--line2)}
.aghead b{display:block;font-size:16px}
.aghead span{font-size:12.5px;color:var(--muted)}
.aghead .agcount{padding:3px 9px;border-radius:999px;background:var(--line2);font-size:12px;font-weight:650;color:var(--ink)}
.aglist{overflow-y:auto;display:flex;flex-direction:column;gap:8px;padding:2px;margin:-2px;overscroll-behavior:contain}
.agitem{display:flex;gap:12px;padding:10px 12px;border:1px solid var(--line2);border-left:3px solid var(--tc,#AAB1B8);border-radius:12px;background:var(--surface);animation:rise .3s both;animation-delay:calc(var(--i) * 45ms);transition:box-shadow .15s,transform .15s}
.agitem:hover{box-shadow:0 8px 20px -12px rgba(31,35,40,.35);transform:translateY(-1px)}
.agitem.t-ok{--tc:var(--good)}
.agitem.t-miss{--tc:var(--bad)}
.agitem.t-off{--tc:#AAB1B8;background:#FBFAF8}
.agitem.t-live,.agitem.t-plan,.agitem.t-log{--tc:var(--accent)}
.agitem.t-off .agtitle b{text-decoration:line-through;text-decoration-color:rgba(0,0,0,.3);color:var(--muted)}
.agtime{width:60px;flex:none;display:flex;flex-direction:column;gap:1px}
.agtime b{font-size:13.5px}
.agtime small{font-size:11.5px;color:var(--muted)}
.agmain{min-width:0;flex:1}
.agtitle{display:flex;align-items:center;gap:7px;flex-wrap:wrap}
.agtitle b{font-size:14px;min-width:0}
.agtitle .badge{margin-left:auto}
.agsub{font-size:12.5px;color:var(--muted);margin-top:2px}
.agnote{font-size:12.5px;margin-top:7px;padding:6px 9px;border-radius:8px;background:var(--line2)}
.agacts{display:flex;gap:6px;flex-wrap:wrap;margin-top:9px}
.agempty{flex:1;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:7px;text-align:center;color:var(--muted);padding:26px 8px;font-size:13.5px}
.agempty svg{color:var(--accent);opacity:.75}
.calsheet .aglist{overflow:visible;margin:0;padding:0}
@media (max-width:760px){
 .cal2 .calbar{align-items:stretch}
 .cal2 h2{font-size:17px}
 .calstats{flex-wrap:nowrap;overflow-x:auto;scrollbar-width:none;margin-right:-14px;padding-right:14px}
 .calstats::-webkit-scrollbar{display:none}
 .calnav{width:100%}
 .calmonth{flex:1}
 .calbody{grid-template-columns:1fr;padding:10px 8px;border-radius:16px}
 .cd{max-height:none}
 .cdn{width:30px;height:30px;font-size:14px}
 .cdc{top:1px;right:1px}
 .callegend{justify-content:center}
 .agitem{padding:10px}
 .agtime{width:52px}
}

/* Admin pages */
.delta{display:inline-flex;align-items:center;gap:3px;margin-top:4px;font-size:12px;font-weight:750;flex-wrap:wrap}
.delta small{font-weight:500;color:var(--muted)}
.delta.up{color:var(--good)}
.delta.down{color:var(--bad)}
.delta.flat{color:var(--muted)}
.chips{display:flex;gap:6px;overflow-x:auto;scrollbar-width:none;margin:12px 0 4px;padding-bottom:2px}
.chips::-webkit-scrollbar{display:none}
.chip{display:inline-flex;align-items:center;gap:6px;height:34px;padding:0 12px;border-radius:999px;border:1px solid var(--line);background:#fff;color:var(--ink);font:inherit;font-size:13px;font-weight:650;white-space:nowrap;cursor:pointer;flex:none;transition:background .15s,color .15s,border-color .15s,transform .12s}
.chip:active{transform:scale(.96)}
.chip b{font-size:12px;padding:1px 7px;border-radius:999px;background:var(--line2)}
.chip[aria-pressed="true"]{background:var(--ink);border-color:var(--ink);color:#fff}
.chip[aria-pressed="true"] b{background:rgba(255,255,255,.2);color:#fff}
.chip.warn b{background:var(--warn-soft);color:var(--warn)}
.flagrow{display:flex;flex-wrap:wrap;gap:4px;margin-top:4px}
.flag{font-size:11.5px;font-weight:700;padding:1px 7px;border-radius:999px;background:var(--line2);color:#3D444D;white-space:nowrap}
.flag.overdue{background:var(--bad-soft);color:var(--bad)}
.flag.attendance{background:var(--warn-soft);color:var(--warn)}
.flag.nologin{background:var(--accent-soft);color:var(--accent-deep)}
.clientkpis{margin-bottom:14px}
.collect{padding:14px 16px;border:1px solid var(--line);border-radius:14px;background:#fff}
.overdue{margin-top:12px;border:1px solid #F3C7C2;border-radius:14px;background:#fff;overflow:hidden}
.overduehead{display:flex;align-items:center;justify-content:space-between;gap:10px;padding:11px 14px;background:var(--bad-soft);color:var(--bad);font-weight:700}
.overduerow{display:flex;align-items:center;gap:10px;padding:10px 14px;border-top:1px solid var(--line2);flex-wrap:wrap}
.overduerow small{display:block;color:var(--muted);font-size:12.5px}
.overduerow .acts{display:flex;gap:6px;margin-left:auto}
@media (max-width:640px){.overduerow .acts{width:100%}.overduerow .acts>*{flex:1}}
`;
