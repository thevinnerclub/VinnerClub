// Phone layer for the signed-in app, loaded after every other style so it wins.
// Mostly the client's My sessions page: a compact banner, a one-row stats strip, a small "now playing"
// workout card, full-width actions and stats rows that scroll sideways instead of wrapping.
export const phoneCss = `
/* Inside the phone apps: no "install the app" offers */
.vinner-app .install,.vinner-app .vinnergetapp{display:none!important}
/* No exercise cards on phones (sign-in page) */
@media (max-width:860px){.rclogin{display:none!important}}
/* On short pages the one-column grid stretched its rows, so the phone header grew to fill the screen */
@media (max-width:860px){
.layout{align-content:start;grid-auto-rows:auto}
.layout>.mhead{align-self:start;height:auto;min-height:0}
}
.pageload{display:flex;flex-direction:column;gap:12px;padding:8px 0;min-height:40vh}
.pageload i{display:block;height:84px;border-radius:16px;background:linear-gradient(90deg,var(--line2) 0%,color-mix(in srgb,var(--line2) 55%,#fff) 50%,var(--line2) 100%);background-size:200% 100%;animation:plShim 1.2s ease-in-out infinite}
.pageload i:first-child{height:120px}
.pageload.dark{position:fixed;inset:0;min-height:0;padding:0;background:#14181C}
@keyframes plShim{from{background-position:100% 0}to{background-position:-100% 0}}
.mbrand{display:inline-flex;align-items:center;gap:8px;min-width:0;margin:0;padding:0;border:0;background:none;box-shadow:none;color:#fff;font:inherit;cursor:pointer;-webkit-appearance:none;appearance:none}
.mbrand b{color:#fff;font-size:21px;font-style:italic;font-weight:850;letter-spacing:-.03em}
.mbrand:focus-visible{outline:2px solid var(--energy);outline-offset:3px;border-radius:8px}

@media (max-width:560px){
 /* Banner */
 .hero.hero2{padding:16px 16px 18px;border-radius:20px;gap:0}
 .hero2 .kick{font-size:12px;padding-right:34px}
 .hero2 .herotitle{font-size:23px!important;line-height:1.15;margin:4px 0 4px!important}
 .hero2 .herosub{font-size:13.5px}
 .hero2 .heroquote{display:none}
 .hero2 .herocd{flex-wrap:nowrap;justify-content:space-between;gap:8px;margin-top:12px;padding:8px 8px 8px 12px;border-radius:14px;background:rgba(255,255,255,.06);border:1px solid rgba(255,255,255,.08)}
 .hero2 .herocd.due{display:inline-flex;padding:7px 12px;background:var(--accent);border:0}
 .hero2 .herocdlabel{font-size:12.5px;line-height:1.25;max-width:8em}
 .hero2 .herotile{min-width:44px;padding:5px 6px 4px}
 .hero2 .herochips{flex-wrap:nowrap;overflow-x:auto;gap:6px;margin:12px -16px 0;padding:0 16px 2px;scroll-snap-type:x proximity;scrollbar-width:none;
  -webkit-mask-image:linear-gradient(90deg,transparent,#000 14px,#000 calc(100% - 14px),transparent);mask-image:linear-gradient(90deg,transparent,#000 14px,#000 calc(100% - 14px),transparent)}
 .hero2 .herochips::-webkit-scrollbar{display:none}
 .hero2 .herochip{flex:none;scroll-snap-align:start;font-size:12.5px;padding:6px 10px}

 /* Workout card: a compact "now playing" strip */
 .heroscene.hascard{width:100%;margin:14px 0 0}
 .rcard{width:100%;display:grid;grid-template-columns:92px minmax(0,1fr);grid-template-rows:auto auto auto;column-gap:12px;row-gap:0;padding:10px 12px 12px;border-radius:18px}
 .rcard .rchead{grid-column:1 / -1;grid-row:1;padding-bottom:10px}
 .rcard .rcstage{grid-column:1;grid-row:2;align-self:start;width:92px;aspect-ratio:1;border-radius:14px}
 .rcard .rcinfo{grid-column:2;grid-row:2;padding:2px 0 0;min-width:0}
 .rcard .rcctrl{grid-column:1 / -1;grid-row:3;margin-top:10px}
 .rcard .rcbars,.rcard .rckind,.rcard .rctempo{display:none}
 .rcard .rcfocus{inset:0}
 .rcard .rcdial{width:80px}
 .rcard .rcdial circle{stroke-width:7}
 .rcard .rccore b{font-size:17px}
 .rcard .rccore small{font-size:10px}
 .rcard .rcflash{width:44px;height:44px;margin:-22px 0 0 -22px}
 .rcard .rcname{font-size:15.5px;white-space:normal;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical}
 .rcard .rcmus{font-size:12px}
 .rcard .rccue{display:-webkit-box;-webkit-line-clamp:2;min-height:0;margin-top:3px;font-size:12px}
 .rcard .rcbtn{width:34px;height:34px}
 .rcard .rcbtn.rcplay{width:38px;height:38px}
 .rcard .rcnext{display:flex;flex:1;min-width:0;padding:6px 10px}
 .rcard .rcnext span{max-width:none}

 /* Next session card */
 .nextacts{display:grid!important;grid-template-columns:1fr 1fr;gap:8px}
 .nextacts .btn{width:100%;justify-content:center;height:44px}
 .nextacts .btn.primary{grid-column:1 / -1;height:48px;font-size:15px}
 .nextacts>.muted{grid-column:1 / -1;text-align:center}
 .planrow{flex-wrap:nowrap!important;gap:10px}
 .planrow>span:first-child{min-width:0}
 .planrow .num{flex:none;white-space:nowrap;font-size:12px!important}

 /* Streak card: badges and stats in one swipeable row */
 .streak .sbadges{flex-wrap:nowrap;overflow-x:auto;scrollbar-width:none;margin-right:-14px;padding-right:14px}
 .streak .sbadges::-webkit-scrollbar{display:none}
 .streak .sbadges>*{flex:none}
 .streak .sstats{gap:4px 12px;font-size:12.5px}

 /* Less clutter */
 .arrtoggle{margin:-2px 0 6px}
 .arrtoggle .btn{height:28px;font-size:12.5px}
}
@media (max-width:380px){
 .hero2 .herotitle{font-size:21px!important}
 .hero2 .herocdlabel{display:none}
 .hero2 .herocd{justify-content:center}
 .rcard{grid-template-columns:80px minmax(0,1fr)}
 .rcard .rcstage{width:80px}
 .rcard .rcdial{width:70px}
 .rcard .rccore b{font-size:15px}
}

/* ---------- Live session screen on a phone (class set by CallRoom) ---------- */
.callconn{display:inline-block;width:8px;height:8px;margin-right:7px;border-radius:50%;background:#E3B341;vertical-align:1px}
.callconn.on{background:#3FB950;box-shadow:0 0 0 0 rgba(63,185,80,.6);animation:rcPulse 1.8s ease-out infinite}
.callwaitav{display:inline-flex;border-radius:50%}
.callwaitav.pulse{animation:callWaitPulse 2s ease-out infinite}
@keyframes callWaitPulse{0%{box-shadow:0 0 0 0 rgba(var(--energy-rgb),.55)}100%{box-shadow:0 0 0 18px rgba(var(--energy-rgb),0)}}
.callwait .rcwait{margin:6px auto 4px}
.callroom.phone{background:#0E1114}
.callroom.phone .callhead{position:absolute;top:0;left:0;right:0;z-index:5;padding:calc(10px + env(safe-area-inset-top)) 14px 26px;background:linear-gradient(rgba(0,0,0,.62),transparent);pointer-events:none}
.callroom.phone .callhead b{display:block;font-size:15px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.callroom.phone .callsub{font-size:12px;font-variant-numeric:tabular-nums}
.callroom.phone .callnotes{position:absolute;z-index:5;top:calc(56px + env(safe-area-inset-top));left:10px;right:calc(min(26vw,112px) + 22px);display:flex;flex-direction:column;align-items:flex-start;gap:6px;pointer-events:none}
.callroom.phone .talkbanner{margin:0;padding:7px 11px;border-radius:12px;font-size:12.5px;line-height:1.35;background:rgba(28,33,38,.9);-webkit-backdrop-filter:blur(8px);backdrop-filter:blur(8px);animation:rise .25s both}
.callroom.phone .talkbanner.hand{background:rgba(58,47,18,.94)}
.callroom.phone .callstage{flex:1 1 auto;min-height:30dvh;overflow:hidden}
.callroom.phone .callwait{width:100%;max-width:none;max-height:100%;overflow-y:auto;padding:calc(62px + env(safe-area-inset-top)) 16px 16px;gap:4px}
.callroom.phone .callwait p{margin:6px 0;font-size:15px}
.callroom.phone .pip{top:calc(54px + env(safe-area-inset-top));right:10px;bottom:auto;z-index:4;width:min(26vw,112px);border-radius:14px;border:2px solid rgba(255,255,255,.35);box-shadow:0 8px 20px rgba(0,0,0,.45);cursor:pointer;transition:width .25s cubic-bezier(.2,.8,.2,1),border-radius .25s}
.callroom.phone .pip.mini{width:54px;aspect-ratio:1;border-radius:50%}
.callroom.phone .pip.mini .pipoff{font-size:0}
.callfit{position:absolute;z-index:4;left:10px;bottom:10px;width:36px;height:36px;padding:0;border-radius:50%;border:1px solid rgba(255,255,255,.2);display:grid;place-items:center;background:rgba(0,0,0,.5);color:#fff;cursor:pointer}
.callroom.phone .calldock{flex:none;min-height:0;position:relative;z-index:3}
.callroom.phone .chatpeek{top:calc(56px + env(safe-area-inset-top));bottom:auto;left:10px;right:10px;transform:none;max-width:none}
.callroom.phone .callbar{justify-content:space-around;gap:2px;padding:8px 4px calc(8px + env(safe-area-inset-bottom));background:#0E1114;border-top:1px solid rgba(255,255,255,.06)}
.callroom.phone .callctl{min-width:0;flex:1;max-width:76px;gap:4px}
.callroom.phone .callctl span{display:block;max-width:100%;font-size:10.5px;color:#AEB7C0;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.callroom.phone .callbtn{width:48px;height:48px}

/* The workout, docked under the video */
.wflow.dock{position:relative;left:auto;right:auto;top:auto;width:auto;max-height:none;margin:0;gap:9px;padding:14px 14px 10px;border-radius:22px 22px 0 0;border:0;border-top:1px solid rgba(255,255,255,.1);
 background:linear-gradient(180deg,#1E242A,#161A1F);box-shadow:0 -14px 30px -18px rgba(0,0,0,.8);-webkit-backdrop-filter:none;backdrop-filter:none;animation:wfDockIn .35s cubic-bezier(.2,.8,.2,1) both}
.wflow.dock::before{content:'';position:absolute;top:6px;left:50%;width:36px;height:4px;margin-left:-18px;border-radius:2px;background:rgba(255,255,255,.18)}
.wflow.dock.open{max-height:48dvh;overflow-y:auto}
.wflow.dock .wfhead{min-height:24px}
.wflow.dock .wfk{font-size:11.5px}
.wflow.dock .wfex{font-size:20px;letter-spacing:-.01em}
.wflow.dock .wfplanline{font-size:13px}
.wflow.dock .wftoday{font-size:13px}
.wflow.dock .wfbars{margin-top:8px}
.wflow.dock .wfbars i{height:9px;max-width:none}
.wflow.dock .wfbtn{height:50px}
.wflow.dock .wfbtn.main{height:58px;border-radius:16px;font-size:17px}
.wflow.dock .wfchip{height:36px;padding:0 14px;font-size:13.5px}
.wflow.dock .wfrestpick{gap:8px}
.wflow.dock .wfskip{padding:6px 0;font-size:13.5px}
.wflow.dock .wfgif{width:64px;height:64px;border-radius:14px}
.wflow.dock.open .wfgif{width:84px;height:84px}
.wflow.dock .wfrest{padding:12px 14px;gap:14px;border-radius:18px}
.wflow.dock .wfring{width:76px;height:76px}
.wflow.dock .wfrestt b{font-size:38px;font-variant-numeric:tabular-nums}
.wflow.dock .wfrestbtns{flex-direction:row}
.wflow.dock .wfrestbtns .wfbtn{height:44px;padding:0 14px;font-size:14px}
.wflow.dock.resting .wfnow{opacity:.75}
.wfupnext{font-size:12.5px;color:#AEB7C0;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.wfupnext b{color:#E6EDF3;font-weight:650;margin-left:4px}
.wflow.dock .wfnote{min-height:0}
.wflow.dock .wfnote:empty{display:none}
.wflow.dock.finished{padding:16px}
@keyframes wfDockIn{from{transform:translateY(24px);opacity:0}to{transform:none;opacity:1}}

/* Phone turned sideways: video on the left, workout on the right */
@media (orientation:landscape) and (max-height:500px){
 .callroom.phone.hasdock{display:grid;grid-template-columns:minmax(0,1fr) min(340px,44vw);grid-template-rows:minmax(0,1fr) auto}
 .callroom.phone.hasdock .callhead{right:min(340px,44vw)}
 .callroom.phone.hasdock .callstage{grid-column:1;grid-row:1;min-height:0}
 .callroom.phone.hasdock .calldock{grid-column:2;grid-row:1 / 3;overflow-y:auto;background:#161A1F}
 .callroom.phone.hasdock .wflow.dock{min-height:100%;border-radius:0;border-top:0;border-left:1px solid rgba(255,255,255,.08);padding-top:calc(12px + env(safe-area-inset-top))}
 .callroom.phone.hasdock .wflow.dock::before{display:none}
 .callroom.phone.hasdock .wflow.dock.open{max-height:none}
 .callroom.phone.hasdock .callbar{grid-column:1;grid-row:2}
 .callroom.phone .callctl span{display:none}
 .callroom.phone .callbar{padding-top:6px;padding-bottom:calc(6px + env(safe-area-inset-bottom))}
 .callroom.phone .callbtn{width:44px;height:44px}
}
@media (prefers-reduced-motion:reduce){.wflow.dock,.callwaitav.pulse,.callconn.on{animation:none}}

/* Bars at the bottom of a phone: toasts sit above them instead of on top */
@media (max-width:860px){
 .icbar{bottom:calc(82px + env(safe-area-inset-bottom))}
 body:has(.joinbar) .toast,body:has(.icbar) .toast{bottom:calc(152px + env(safe-area-inset-bottom))!important}
}

/* Waiting room before the coach connects */
.callwait.lobby{width:100%;max-width:440px;margin:0 auto;display:flex;flex-direction:column;align-items:center;gap:10px;text-align:center}
.lbpair{display:flex;align-items:center;justify-content:center;gap:10px;margin-bottom:6px}
.lbme,.lbcoach{position:relative;display:flex;flex-direction:column;align-items:center;gap:6px}
.lbme small,.lbcoach small{font-size:12px;font-weight:650;color:#AEB7C0}
.lbme>video,.lbme>.avatar{width:84px!important;height:84px!important;border-radius:50%;object-fit:cover;box-shadow:0 0 0 3px rgba(255,255,255,.14)}
.lbme>video{display:block}
.lbcoach .avatar{width:84px!important;height:84px!important;font-size:30px!important;box-shadow:0 0 0 3px rgba(var(--energy-rgb),.55)}
.lbcoach.pulse .avatar{animation:callWaitPulse 2s ease-out infinite}
.lblink{display:flex;gap:6px;margin-top:-20px}
.lblink i{width:7px;height:7px;border-radius:50%;background:var(--energy);opacity:.25;animation:lbDot 1.2s ease-in-out infinite}
.lblink i:nth-child(2){animation-delay:.2s}.lblink i:nth-child(3){animation-delay:.4s}
.lblink.off i{animation:none;background:#5C6670;opacity:.6}
.lbtitle{margin:4px 0 0;font-size:21px;font-weight:850;letter-spacing:-.01em;color:#fff}
.callwait .lbsub{margin:0;font-size:13.5px;color:#AEB7C0}
.lbchecks{display:flex;flex-wrap:wrap;justify-content:center;gap:6px;margin:4px 0 6px}
.lbchk{display:inline-flex;align-items:center;gap:6px;height:32px;padding:0 12px;border-radius:999px;border:1px solid rgba(255,255,255,.12);background:rgba(255,255,255,.05);color:#E6EDF3;font:inherit;font-size:12.5px;font-weight:650}
button.lbchk{cursor:pointer}
button.lbchk:disabled{cursor:default}
.lbchk.ok{border-color:rgba(63,185,80,.45);color:#7EE787}
.lbchk.warn{border-color:rgba(227,179,65,.5);color:#F2CC60}
.lbspin{width:12px;height:12px;border-radius:50%;border:2px solid rgba(255,255,255,.2);border-top-color:var(--energy);animation:lbSpin .8s linear infinite}
.callwait.lobby .rcwait{width:100%;margin:6px 0 2px}
.callwait.lobby .waitquote{max-width:340px;font-size:13.5px}
.callroom.phone .callwait.lobby{max-width:none;justify-content:flex-start;padding:calc(64px + env(safe-area-inset-top)) 16px 16px}
.callroom.phone .callwait.lobby.over{justify-content:center}
@keyframes lbDot{0%,100%{opacity:.25;transform:scale(.8)}50%{opacity:1;transform:scale(1.15)}}
@keyframes lbSpin{to{transform:rotate(360deg)}}
@media (max-height:640px){.lbme>video,.lbme>.avatar,.lbcoach .avatar{width:64px!important;height:64px!important}.callwait.lobby .waitquote{display:none}}
@media (prefers-reduced-motion:reduce){.lblink i,.lbspin,.lbcoach.pulse .avatar{animation:none}}
`;
