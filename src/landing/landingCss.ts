// Styles for the About page. Colours come from the theme variables, so the admin's theme applies here too.
export const landingCss = `
.lp{background:var(--bg);color:var(--ink);overflow-x:hidden}
.lp a.btn{text-decoration:none}
.lpnav{position:fixed;top:0;left:0;right:0;z-index:50;display:flex;align-items:center;gap:12px;padding:16px clamp(16px,4vw,48px);color:#fff;transition:background .3s,box-shadow .3s,padding .3s}
.lpnav.solid{background:var(--night);box-shadow:0 8px 28px rgba(0,0,0,.28);padding-top:10px;padding-bottom:10px}
.lpbrand{display:inline-flex;align-items:center;gap:10px;font:inherit;font-size:23px;font-weight:850;font-style:italic;letter-spacing:-.03em;background:none;border:0;color:inherit;cursor:pointer;padding:0}
.lpbrand.small{font-size:18px;cursor:default}
.lplinks{display:flex;gap:2px;margin-left:auto}
.lplinks button{background:none;border:0;color:#C9D1D9;font:inherit;font-weight:600;padding:8px 12px;border-radius:9px;cursor:pointer;transition:color .15s,background .15s}
.lplinks button:hover{color:#fff;background:rgba(255,255,255,.08)}
.lpnavcta{margin-left:8px}

.lphero{position:relative;min-height:100vh;display:grid;grid-template-columns:minmax(0,1.1fr) minmax(0,1fr);align-items:center;gap:40px;padding:120px clamp(16px,6vw,88px) 136px;background:var(--night);color:#fff;overflow:hidden}
.lphero::before{content:'';position:absolute;inset:0;background:repeating-linear-gradient(115deg,transparent 0 22px,rgba(255,255,255,.03) 22px 44px);pointer-events:none}
.lphero::after{content:'';position:absolute;left:0;right:0;bottom:0;height:5px;background:repeating-linear-gradient(90deg,var(--energy) 0 40px,transparent 40px 58px);background-size:58px 5px;animation:lane 1s linear infinite}
.lpglow{position:absolute;width:680px;height:680px;right:-160px;top:4%;border-radius:50%;background:radial-gradient(circle,rgba(var(--energy-rgb),.3),transparent 62%);animation:lpglow 7s ease-in-out infinite;pointer-events:none}
.lphero-text{position:relative;z-index:1;min-width:0}
.lpkick{display:inline-flex;align-items:center;gap:9px;padding:7px 14px;border-radius:999px;background:rgba(255,255,255,.08);border:1px solid rgba(255,255,255,.12);color:var(--energy-light);font-weight:650;font-size:13.5px;animation:rise .6s both}
.lph1{font-size:clamp(40px,6.2vw,78px);line-height:1.02;font-weight:900;font-style:italic;letter-spacing:-.04em;margin:20px 0}
.lph1 span{display:block;animation:lpword .85s cubic-bezier(.2,.8,.2,1) both}
.lph1 span:nth-child(2){animation-delay:.12s}
.lph1 span:nth-child(3){animation-delay:.24s;color:var(--energy)}
.lpsub{font-size:clamp(16px,1.6vw,19px);line-height:1.55;color:#C9D1D9;max-width:580px;margin:0;animation:rise .7s .38s both}
.lpctas{display:flex;flex-wrap:wrap;gap:10px;margin-top:30px;animation:rise .7s .48s both}
.lp .btn.lpbtn-lg{height:52px;padding:0 22px;font-size:16px;border-radius:13px}
.lp .btn.lpghost{background:rgba(255,255,255,.08);border-color:rgba(255,255,255,.22);color:#fff}
.lp .btn.lpghost:hover{background:rgba(255,255,255,.15);border-color:rgba(255,255,255,.4)}
.lptrust{display:flex;flex-wrap:wrap;gap:20px;margin-top:30px;color:#AEB7C0;font-size:14px;animation:rise .7s .58s both}
.lptrust span{display:inline-flex;align-items:center;gap:7px}
.lptrust svg{color:var(--energy)}

.lphero-art{position:relative;z-index:1;justify-self:center;width:min(460px,78vw);aspect-ratio:1;animation:pop .9s .25s cubic-bezier(.2,.9,.3,1.2) both}
.lpring{position:absolute;inset:0;border-radius:50%;border:2px dashed rgba(var(--energy-rgb),.5);animation:lpspin 40s linear infinite}
.lpring::after{content:'';position:absolute;inset:7%;border-radius:50%;border:1px solid rgba(255,255,255,.1)}
.lpgif{position:absolute;inset:15%;border-radius:30px;overflow:hidden;background:#E8ECEF;box-shadow:0 34px 70px rgba(0,0,0,.5);animation:lpbob 5.5s ease-in-out infinite}
.lpgif img,.lpgif video{width:100%;height:100%;object-fit:cover;transform:scale(1.2)}
.lpfloat{position:absolute;display:inline-flex;align-items:center;gap:8px;padding:10px 15px;border-radius:13px;background:#fff;color:var(--ink);font-weight:750;font-size:14px;box-shadow:0 16px 34px rgba(0,0,0,.32);animation:lpfloat 4.6s ease-in-out infinite;white-space:nowrap}
.lpfloat svg{color:var(--accent)}
.lpfloat.f1{top:5%;left:-6%}
.lpfloat.f2{top:45%;right:-9%;animation-delay:-1.5s}
.lpfloat.f2 svg{color:var(--good)}
.lpfloat.f3{bottom:9%;left:0;animation-delay:-3s}
.lpfig{position:absolute;right:3%;bottom:-3%;width:112px;height:112px;border-radius:50%;background:var(--night3);display:flex;align-items:center;justify-content:center;box-shadow:0 0 0 7px var(--night)}
.lpscroll{position:absolute;left:50%;bottom:78px;transform:translateX(-50%);z-index:1;display:flex;flex-direction:column;align-items:center;gap:2px;background:none;border:0;color:#9DA7B1;font:inherit;font-size:12.5px;cursor:pointer;animation:bob 2.2s ease-in-out infinite}
.lpdown{display:inline-flex;transform:rotate(90deg)}
@media (max-height:760px){.lpscroll{display:none}}

.lpstats{position:relative;z-index:2;display:grid;grid-template-columns:repeat(4,minmax(0,1fr));width:calc(100% - 32px);max-width:1100px;margin:-54px auto 0;background:#fff;border:1px solid var(--line);border-radius:20px;box-shadow:0 24px 60px rgba(20,24,28,.14)}
.lpstat{padding:24px 18px;text-align:center;border-right:1px solid var(--line2)}
.lpstat:last-child{border-right:0}
.lpstat b{display:block;font-size:clamp(30px,3.6vw,44px);font-weight:850;color:var(--accent);letter-spacing:-.03em;line-height:1.1}
.lpstat>span{display:block;margin-top:4px;color:var(--muted);font-size:13.5px}

.lpsec{padding:100px clamp(16px,6vw,88px);max-width:1260px;margin:0 auto}
.lpsec-tight{padding-bottom:28px}
.lpsec-narrow{max-width:900px}
.lpband{background:#fff;border-top:1px solid var(--line2);border-bottom:1px solid var(--line2)}
.lphead{margin-bottom:40px}
.lpeyebrow{display:inline-flex;align-items:center;gap:8px;color:var(--accent);font-weight:750;font-size:14px}
.lpeyebrow::before{content:'';width:22px;height:3px;border-radius:2px;background:var(--energy)}
.lph2{font-size:clamp(30px,4vw,48px);font-weight:850;font-style:italic;letter-spacing:-.03em;line-height:1.08;margin:8px 0 12px}
.lplead{color:var(--muted);font-size:17px;line-height:1.55;max-width:660px;margin:0}
.lphead.light .lph2{color:#fff}
.lphead.light .lplead{color:#AEB7C0}
.lphead.light .lpeyebrow{color:var(--energy-light)}

.lp [data-reveal]{opacity:0;transform:translateY(28px);transition:opacity .75s cubic-bezier(.2,.7,.2,1),transform .75s cubic-bezier(.2,.7,.2,1);transition-delay:var(--d,0s)}
.lp [data-reveal].in{opacity:1;transform:none}

.lptrain{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:18px}
.lptcard{background:#fff;border:1px solid var(--line);border-radius:20px;padding:16px 16px 20px;transition:transform .3s cubic-bezier(.2,.8,.2,1),box-shadow .3s,opacity .75s cubic-bezier(.2,.7,.2,1)}
.lptcard:hover{transform:translateY(-8px)!important;box-shadow:0 22px 44px rgba(20,24,28,.13)}
.lptcard .exmedia{width:100%!important;height:auto!important;aspect-ratio:1;border-radius:14px;margin-bottom:16px}
.lptcard h3{font-size:20px;font-style:italic;font-weight:800;margin-bottom:6px}
.lptcard p{color:var(--muted);margin:0 0 12px;font-size:14.5px;line-height:1.5}

.lpfeats{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:18px}
.lpfeat{padding:24px;border:1px solid var(--line2);border-radius:20px;background:var(--bg);transition:transform .3s,box-shadow .3s,border-color .3s,opacity .75s}
.lpfeat:hover{transform:translateY(-6px)!important;box-shadow:0 18px 38px rgba(20,24,28,.1);border-color:var(--accent-soft)}
.lpficon{display:inline-flex;align-items:center;justify-content:center;width:52px;height:52px;border-radius:15px;background:var(--accent-soft);color:var(--accent);margin-bottom:16px;transition:transform .35s cubic-bezier(.2,.9,.3,1.4),background .3s,color .3s}
.lpfeat:hover .lpficon,.lpway:hover .lpficon{transform:rotate(-8deg) scale(1.1);background:var(--accent);color:#fff}
.lpfeat h3,.lpway h3{font-size:18.5px;font-weight:800;margin-bottom:6px}
.lpfeat p,.lpway p{color:var(--muted);margin:0;line-height:1.55}

.lpsteps{position:relative;display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:24px;list-style:none;margin:0;padding:0}
.lpsteps::before{content:'';position:absolute;top:27px;left:12%;right:12%;height:3px;border-radius:2px;background:var(--line);z-index:0}
.lpsteps::after{content:'';position:absolute;top:27px;left:12%;right:12%;height:3px;border-radius:2px;background:var(--energy);transform:scaleX(0);transform-origin:left;transition:transform 1.6s .3s cubic-bezier(.4,0,.2,1);z-index:0}
.lpsteps.in::after{transform:scaleX(1)}
.lpsteps li{position:relative;z-index:1;text-align:center;opacity:0;transform:translateY(18px);transition:opacity .6s,transform .6s;transition-delay:var(--d,0s)}
.lpsteps.in li{opacity:1;transform:none}
.lpnum{display:inline-flex;align-items:center;justify-content:center;width:56px;height:56px;border-radius:50%;background:var(--night);color:#fff;font-size:22px;font-weight:800;box-shadow:0 0 0 6px var(--bg);margin-bottom:14px}
.lpsteps li:last-child .lpnum{background:var(--accent)}
.lpsteps h3{font-size:18px;font-weight:800;margin-bottom:6px}
.lpsteps p{color:var(--muted);margin:0 auto;max-width:240px;line-height:1.5}

.lpmqband{background:var(--night);color:#fff;padding-bottom:90px;overflow:hidden}
.lpmq{overflow:hidden;-webkit-mask:linear-gradient(90deg,transparent,#000 8%,#000 92%,transparent);mask:linear-gradient(90deg,transparent,#000 8%,#000 92%,transparent)}
.lpmq-track{display:flex;gap:16px;width:max-content;animation:lpmarquee 90s linear infinite}
.lpmq:hover .lpmq-track{animation-play-state:paused}
.lpmq-item{display:flex;flex-direction:column;align-items:center;gap:10px;width:148px;padding:12px;border-radius:18px;background:var(--night2);border:1px solid rgba(255,255,255,.07);font-size:13px;color:#D0D7DE;text-align:center}
.lpmq-item .exmedia{border-radius:12px}

.lpcoach{display:grid;grid-template-columns:minmax(0,.85fr) minmax(0,1.15fr);gap:48px;align-items:start}
.lpcoachcard{position:sticky;top:96px;background:var(--night);color:#fff;border-radius:24px;padding:32px 26px;text-align:center;overflow:hidden}
.lpcoachcard::before{content:'';position:absolute;inset:0;background:repeating-linear-gradient(115deg,transparent 0 22px,rgba(255,255,255,.03) 22px 44px);pointer-events:none}
.lpcoachcard>*{position:relative}
.lpavatar{position:relative;display:inline-flex;margin-bottom:16px}
.lpavring{position:absolute;inset:-10px;border-radius:50%;border:2px dashed var(--energy);animation:lpspin 18s linear infinite}
.lpcoachcard h3{font-size:30px;font-style:italic;font-weight:850;letter-spacing:-.02em}
.lpctitle{color:var(--energy-light);font-weight:650;margin-top:2px}
.lpcmeta{color:#AEB7C0;font-size:14px;margin-top:6px}
.lpchips{display:flex;flex-wrap:wrap;justify-content:center;gap:6px;margin-top:18px}
.lpchips span{padding:6px 11px;border-radius:999px;background:rgba(255,255,255,.08);border:1px solid rgba(255,255,255,.12);font-size:13px}
.lpsocial{display:flex;flex-wrap:wrap;justify-content:center;gap:8px;margin-top:18px}
.lpsocial a{display:inline-flex;align-items:center;gap:6px;padding:7px 12px;border-radius:10px;background:var(--accent);color:#fff;text-decoration:none;font-weight:650;font-size:13.5px;transition:transform .15s,background .15s}
.lpsocial a:hover{transform:translateY(-2px);background:var(--accent-hover)}
.lpabout{font-size:17px;line-height:1.65;margin:0 0 28px;white-space:pre-wrap}
.lptimeline{list-style:none;margin:0 0 28px;padding:0 0 0 22px;border-left:3px solid var(--line)}
.lptimeline li{position:relative;padding:0 0 22px}
.lptimeline li::before{content:'';position:absolute;left:-31px;top:4px;width:15px;height:15px;border-radius:50%;background:var(--bg);border:3px solid var(--accent)}
.lptimeline li:first-child::before{background:var(--accent)}
.lptimeline span{display:block;color:var(--accent);font-weight:700;font-size:13px}
.lptimeline b{display:block;font-size:16.5px;margin-top:2px}
.lptimeline p{color:var(--muted);margin:4px 0 0;line-height:1.5}
.lpcerts{display:grid;grid-template-columns:repeat(auto-fill,minmax(230px,1fr));gap:10px}
.lpcerts>div{display:flex;gap:10px;align-items:flex-start;padding:14px;border-radius:14px;background:#fff;border:1px solid var(--line)}
.lpcerts svg{color:var(--accent);flex:none}
.lpcerts b{display:block;font-size:14px}
.lpcerts small{color:var(--muted);font-size:12.5px}

.lpways{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:18px}
.lpway{padding:28px 24px;border:1px solid var(--line2);border-radius:22px;background:var(--bg);transition:transform .3s,box-shadow .3s,opacity .75s}
.lpway:hover{transform:translateY(-6px)!important;box-shadow:0 20px 40px rgba(20,24,28,.11)}
.lpway.hot{background:var(--night);color:#fff;border-color:var(--night)}
.lpway.hot p{color:#AEB7C0}
.lpway.hot .lpficon{background:var(--accent);color:#fff}
.lpway ul{list-style:none;margin:18px 0 0;padding:0;display:flex;flex-direction:column;gap:8px}
.lpway li{display:flex;align-items:center;gap:8px;font-size:14.5px}
.lpway li svg{color:var(--good)}
.lpway.hot li svg{color:var(--energy)}

.lpbenefits{display:grid;grid-template-columns:minmax(0,1.2fr) minmax(0,.8fr);gap:48px;align-items:center}
.lpchecks{list-style:none;margin:24px 0 0;padding:0;display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:14px 24px}
.lpchecks li{display:flex;align-items:center;gap:12px;font-size:16px;font-weight:600}
.lpchecks span{display:inline-flex;align-items:center;justify-content:center;width:30px;height:30px;border-radius:50%;background:var(--good-soft);color:var(--good);flex:none}
.lpquote{position:relative;overflow:hidden;background:var(--night);color:#fff;border-radius:24px;padding:32px 28px;display:flex;flex-direction:column;align-items:flex-start;gap:14px}
.lpquote::after{content:'';position:absolute;left:0;right:0;bottom:0;height:4px;background:repeating-linear-gradient(90deg,var(--energy) 0 36px,transparent 36px 52px);background-size:52px 4px;animation:lane 1.1s linear infinite}
.lpquote q{font-size:22px;font-style:italic;font-weight:700;line-height:1.35}
.lpquote span{color:var(--energy-light);font-size:13px;font-weight:650}

.lpfaq{display:flex;flex-direction:column;gap:10px}
.lpfaq details{border:1px solid var(--line);border-radius:16px;background:var(--bg);transition:border-color .2s,box-shadow .2s}
.lpfaq details[open]{border-color:var(--accent-soft);box-shadow:0 10px 26px rgba(20,24,28,.07);background:#fff}
.lpfaq summary{display:flex;align-items:center;justify-content:space-between;gap:12px;padding:18px 20px;font-weight:700;font-size:16px;cursor:pointer;list-style:none}
.lpfaq summary::-webkit-details-marker{display:none}
.lpfaq summary:focus-visible{outline:2px solid var(--energy);outline-offset:2px;border-radius:16px}
.lpplus{display:inline-flex;align-items:center;justify-content:center;width:32px;height:32px;border-radius:50%;background:var(--accent-soft);color:var(--accent);flex:none;transition:transform .3s,background .2s,color .2s}
.lpfaq details[open] .lpplus{transform:rotate(45deg);background:var(--accent);color:#fff}
.lpfaq details p{margin:0;padding:0 20px 20px;color:var(--muted);line-height:1.6;animation:rise .35s both}

.lpcta{position:relative;overflow:hidden;background:var(--night);color:#fff;text-align:center;padding:110px clamp(16px,6vw,88px)}
.lpcta::before{content:'';position:absolute;width:760px;height:760px;left:50%;top:50%;transform:translate(-50%,-50%);border-radius:50%;background:radial-gradient(circle,rgba(var(--energy-rgb),.24),transparent 62%);animation:lpglow 7s ease-in-out infinite;pointer-events:none}
.lpcta>*{position:relative;max-width:760px;margin:0 auto}
.lpcta .lph2{color:#fff}
.lpcta p{color:#C9D1D9;font-size:17px;line-height:1.55;margin:0 auto}
.lpfoot{display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:12px;padding:22px clamp(16px,6vw,88px);background:var(--night);color:#9DA7B1;font-size:13.5px;border-top:1px solid rgba(255,255,255,.08)}
.lpfoot .lpbrand{color:#fff}
.lpfoot .btn.ghost{color:#fff}
.lpfoot .btn.ghost:hover{background:var(--night3)}

.loginback{position:absolute;top:18px;left:18px;z-index:2;display:inline-flex;align-items:center;gap:6px;background:rgba(255,255,255,.08);border:1px solid rgba(255,255,255,.16);color:#fff;border-radius:999px;padding:7px 14px;font:inherit;font-size:13.5px;font-weight:650;cursor:pointer}
.loginback:hover{background:rgba(255,255,255,.15)}
.brandbtn{background:none;border:0;color:inherit;font:inherit;cursor:pointer;text-align:left;width:100%;border-radius:10px}
.brandbtn:hover b{color:var(--energy-light)}
.mbrand{display:inline-flex;align-items:center;gap:10px;background:none;border:0;color:#fff;font:inherit;cursor:pointer;padding:0}

@keyframes lpword{from{opacity:0;transform:translateY(42%) skewY(5deg)}to{opacity:1;transform:none}}
@keyframes lpglow{0%,100%{transform:scale(1);opacity:.85}50%{transform:scale(1.12);opacity:1}}
@keyframes lpspin{to{transform:rotate(360deg)}}
@keyframes lpbob{0%,100%{transform:rotate(-4deg) translateY(0)}50%{transform:rotate(-2deg) translateY(-12px)}}
@keyframes lpfloat{0%,100%{transform:translateY(0)}50%{transform:translateY(-12px)}}
@keyframes lpmarquee{to{transform:translateX(calc(-50% - 8px))}}

@media (max-width:1000px){
 .lphero{grid-template-columns:minmax(0,1fr);text-align:center;padding-top:104px;gap:28px}
 .lphero-text{display:flex;flex-direction:column;align-items:center}
 .lpctas,.lptrust{justify-content:center}
 .lphero-art{width:min(360px,74vw)}
 .lptrain{grid-template-columns:repeat(2,minmax(0,1fr))}
 .lpfeats,.lpways{grid-template-columns:repeat(2,minmax(0,1fr))}
 .lpsteps{grid-template-columns:repeat(2,minmax(0,1fr));row-gap:36px}
 .lpsteps::before,.lpsteps::after{display:none}
 .lpcoach,.lpbenefits{grid-template-columns:minmax(0,1fr);gap:32px}
 .lpcoachcard{position:relative;top:0}
}
@media (max-width:760px){
 .lplinks{display:none}
 .lpnavcta{margin-left:auto}
 .lpstats{grid-template-columns:repeat(2,minmax(0,1fr))}
 .lpstat:nth-child(2){border-right:0}
 .lpstat:nth-child(-n+2){border-bottom:1px solid var(--line2)}
 .lpsec{padding-top:72px;padding-bottom:72px}
 .lpfeats,.lpways,.lpsteps,.lpchecks{grid-template-columns:minmax(0,1fr)}
 .lpfloat{font-size:12.5px;padding:8px 11px}
 .lpfloat.f1{left:-2%}
 .lpfloat.f2{right:-3%}
 .lpfig{width:84px;height:84px}
 .lpfig svg{width:62px;height:62px}
 .lpscroll{display:none}
 .lp .btn.lpbtn-lg{width:100%}
 .lpctas{width:100%}
}
@media (max-width:480px){.lptrain{grid-template-columns:minmax(0,1fr)}}
@media (prefers-reduced-motion:reduce){.lpmq-track{animation:none}.lpmq{overflow-x:auto}}

.lpnav{padding-top:calc(16px + env(safe-area-inset-top))}
.lpnav.solid{padding-top:calc(10px + env(safe-area-inset-top))}
.lpswipe,.lpgetapp{padding-top:0!important}
.lpgetapp:empty{display:none}
.lpsticky{display:none}
@media (max-width:760px){
 .lphero{min-height:100svh;padding-top:calc(92px + env(safe-area-inset-top));padding-bottom:88px}
 .lph1{font-size:clamp(34px,10.5vw,46px);margin:16px 0}
 .lpsub{font-size:15.5px}
 .lphero-art{width:min(320px,82vw)}
 .lptrust{gap:12px;font-size:13px}
 .lpstats{margin-top:-40px;border-radius:18px}
 .lpstat{padding:16px 10px}
 .lpstat>span{font-size:12.5px}
 .lphead{margin-bottom:22px}
 .lplead{font-size:15.5px}
 .lpswipe{display:inline-flex;align-items:center;gap:4px;margin:-8px 0 10px;color:var(--muted);font-size:13px;font-weight:650}
 .lpswipe svg{animation:lpnudge 1.4s ease-in-out infinite}
 .lphead.light+.lpswipe{color:#AEB7C0}
 .lptrain,.lpways{display:flex;gap:14px;overflow-x:auto;scroll-snap-type:x mandatory;scrollbar-width:none;margin:0 calc(-1 * clamp(16px,6vw,88px));padding:4px clamp(16px,6vw,88px) 18px}
 .lptrain::-webkit-scrollbar,.lpways::-webkit-scrollbar{display:none}
 .lptrain>*,.lpways>*{flex:0 0 80%;scroll-snap-align:center}
 .lpfeats{gap:10px}
 .lpfeat{display:grid;grid-template-columns:48px minmax(0,1fr);column-gap:14px;padding:16px}
 .lpfeat .lpficon{grid-row:1 / span 2;width:48px;height:48px;margin:0}
 .lpfeat h3{align-self:end;margin:0 0 2px}
 .lpfeat p{font-size:14px}
 .lpsteps{grid-template-columns:minmax(0,1fr);row-gap:22px}
 .lpsteps li{display:grid;grid-template-columns:56px minmax(0,1fr);column-gap:14px;text-align:left}
 .lpsteps .lpnum{grid-row:1 / span 2;margin:0}
 .lpsteps h3{align-self:end;margin:0 0 2px}
 .lpsteps p{margin:0;max-width:none}
 .lpsteps::before,.lpsteps::after{display:block;left:26px;right:auto;top:28px;bottom:28px;width:3px;height:auto}
 .lpsteps::after{transform:scaleY(0);transform-origin:top}
 .lpsteps.in::after{transform:scaleY(1)}
 .lpmqband{padding-bottom:64px}
 .lpmq-item{width:122px}
 .lpcoachcard{padding:26px 18px}
 .lpabout{font-size:16px}
 .lpchecks li{font-size:15px}
 .lpquote{padding:24px 20px}
 .lpquote q{font-size:19px}
 .lpfaq summary{padding:16px;font-size:15px}
 .lpcta{padding:72px 18px}
 .lpfoot{flex-direction:column;text-align:center;padding-bottom:calc(96px + env(safe-area-inset-bottom))}
 .lpsticky{display:flex;position:fixed;left:10px;right:10px;bottom:calc(10px + env(safe-area-inset-bottom));z-index:45;gap:8px;padding:8px;border-radius:18px;background:var(--night);box-shadow:0 14px 34px rgba(0,0,0,.35);transform:translateY(140%);transition:transform .35s cubic-bezier(.2,.8,.2,1)}
 .lpsticky.on{transform:none}
 .lp .lpsticky .btn{flex:1;height:48px;border-radius:13px;font-size:15px;padding:0 10px}
.lpsticky .btn{min-width:0;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;justify-content:center}
.lpsticky .btn.lpghost{flex:0 1 auto;padding:0 16px}
.lpnavcta{white-space:nowrap}
 .lp .lpsticky .btn.primary{flex:1.6}
}
@keyframes lpnudge{0%,100%{transform:translateX(0)}50%{transform:translateX(5px)}}
`;
