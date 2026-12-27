// Styles for AdminAnalytics.tsx, kept separate so the page itself can load later.
export const adminAnalyticsCss = `
.aa{display:flex;flex-direction:column;gap:16px}
.aa .arrblk>.section,.aa .arrblk>.cal2{padding-top:0;border-bottom:0}
.aahead{display:flex;align-items:flex-end;justify-content:space-between;gap:12px 24px;flex-wrap:wrap}
.aaclaim{min-width:0;flex:1 1 420px}
.aakick{font-size:12px;font-weight:700;color:var(--accent)}
.aaclaim h2{margin:4px 0 0;font-size:clamp(20px,2.2vw,27px);line-height:1.2;font-weight:800;letter-spacing:-.015em}
.aaclaim p{margin:6px 0 0;color:var(--muted);font-size:14px}
.aactl{display:flex;gap:8px;align-items:flex-end;flex-wrap:wrap}
.aakpis{display:grid;grid-template-columns:repeat(6,minmax(0,1fr));gap:12px}
.aak{position:relative;min-width:0;display:flex;flex-direction:column;gap:5px;padding:14px 16px;border:1px solid var(--line);border-radius:16px;background:var(--surface);animation:rise .4s both;animation-delay:calc(var(--i) * 70ms);transition:transform .2s,box-shadow .2s}
.aak:hover{transform:translateY(-2px);box-shadow:0 12px 26px -16px rgba(31,35,40,.4)}
.aak .l{display:flex;align-items:center;gap:6px;font-size:12.5px;font-weight:600;color:var(--muted)}
.aak .v{font-size:clamp(22px,2.1vw,30px);font-weight:800;line-height:1.1;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.aak .v small{font-size:.55em;color:var(--muted);font-weight:700;margin-left:2px}
.aak .ctx{font-size:12px;color:var(--muted)}
.aak .delta{align-self:flex-start}
.aak.hero{grid-column:span 2;background:var(--night);border-color:transparent;color:#fff;overflow:hidden}
.aak.hero::after{content:'';position:absolute;right:-40px;top:-40px;width:160px;height:160px;border-radius:50%;background:radial-gradient(circle,rgba(var(--energy-rgb),.25),transparent 70%);pointer-events:none}
.aak.hero .l{color:#AEB7C0}
.aak.hero .ctx{color:#C9D1D9}
.aaherorow{display:flex;align-items:baseline;gap:12px;flex-wrap:wrap}
.aak.hero .v{font-size:clamp(34px,3.4vw,46px)}
.aaspark{display:block;width:100%;height:28px;margin-top:auto}
.aak.hero .aaspark{height:38px}
.aaspark.sm{width:84px;height:24px;margin:0}
.aadot{display:inline-block;flex:none;width:8px;height:8px;border-radius:50%}
.aabar{position:relative;display:block;height:7px;border-radius:4px;background:var(--line2);margin-top:4px}
.aabar i{display:block;height:100%;border-radius:4px;transition:width .6s cubic-bezier(.2,.8,.2,1)}
.aabar b{position:absolute;top:-3px;width:2px;height:13px;border-radius:1px;background:var(--ink);opacity:.55}
.aabar.sm{width:90px;margin:0}
.aalead{display:grid;grid-template-columns:minmax(0,8fr) minmax(270px,4fr);gap:16px}
.aacard{padding:16px 18px;border-radius:16px;min-width:0;animation:rise .45s both}
.aacardhead{display:flex;justify-content:space-between;align-items:flex-start;gap:10px;flex-wrap:wrap;margin-bottom:8px}
.aacardhead h3{font-size:15.5px;margin:0}
.aacardhead .muted{font-size:12.5px}
.aalegend{display:flex;gap:4px 12px;flex-wrap:wrap;font-size:12px;color:var(--muted)}
.aalegend span{display:inline-flex;align-items:center;gap:5px}
.aalegend i{display:inline-block;width:9px;height:9px;border-radius:50%}
.aalegend i.ghost{width:16px;height:0;border-radius:0;border-top:2px dashed #8C959F}
.aalegend.sm{justify-content:center;margin-top:4px}
.aafield{display:flex;flex-direction:column}
.aafieldplot{position:relative;flex:1;min-height:340px;height:clamp(340px,34vw,440px)}
.aabub{cursor:pointer;transition:opacity .2s}
.aabub circle{transition:r .2s}
.aaq{position:absolute;z-index:1;font-size:11px;font-weight:750;letter-spacing:.04em;text-transform:uppercase;pointer-events:none}
.aaq.tr{top:38px;right:32px;color:#1E7B34;opacity:.7}
.aaq.bl{bottom:52px;left:58px;color:#B42318;opacity:.6}
.aatip{display:flex;flex-direction:column;gap:3px;padding:10px 12px;border-radius:12px;background:var(--night);color:#E6EDF3;font-size:12.5px;box-shadow:0 14px 30px -12px rgba(0,0,0,.5);max-width:240px}
.aatip b{color:#fff;font-size:13.5px}
.aatip span{display:flex;align-items:center;gap:6px}
.aatip i{width:8px;height:8px;border-radius:50%}
.aatip small{color:#AEB7C0}
.aaside{display:flex;flex-direction:column;gap:6px}
.aaonrack b{font-size:40px;font-weight:800;line-height:1}
.aaonrack small{font-size:15px;color:var(--muted);font-weight:700}
.aaonrack span{display:block;font-size:13px;color:var(--muted);margin-top:2px}
.aatrack{display:flex;gap:3px;height:8px;margin:6px 0 8px;border-radius:4px;overflow:hidden}
.aatrack i{display:block;height:100%}
.aaside-row{display:flex;flex-direction:column;gap:3px;width:100%;padding:9px 10px;border:1px solid var(--line2);border-radius:12px;background:var(--surface);color:inherit;font:inherit;text-align:left;cursor:pointer;transition:opacity .2s,border-color .2s,box-shadow .2s}
.aaside-row:hover,.aaside-row.lit{border-color:var(--accent);box-shadow:0 6px 16px -10px rgba(0,0,0,.35)}
.aaside-row.dim,.aatable tr.dim{opacity:.32}
.aatable tr.lit td{background:var(--accent-tint)}
.aaside-k{display:flex;align-items:center;gap:5px;font-size:11.5px;font-weight:650;color:var(--muted)}
.aaside-v{display:flex;align-items:center;gap:7px;min-width:0;font-size:13.5px}
.aaside-v b{min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.aaside-v em{margin-left:auto;font-style:normal;font-weight:700;font-size:12.5px;color:var(--muted)}
.aaside-h{display:flex;align-items:center;gap:6px;margin-top:8px;font-size:12.5px;font-weight:750;color:var(--ink)}
.aaside-h svg{color:var(--accent)}
.aareason{font-size:12px;color:var(--muted)}
.aaside-ok{display:flex;align-items:center;gap:7px;padding:10px;border-radius:12px;background:var(--good-soft);color:var(--good);font-size:13px}
.aarest{font-size:12px;color:var(--muted);margin-top:4px}
.aarow{display:grid;grid-template-columns:minmax(0,7fr) minmax(0,5fr);gap:16px}
.aatrend{height:clamp(230px,22vw,290px)}
.aamix{display:flex;align-items:center;gap:16px}
.aadonut{position:relative;flex:none;width:clamp(150px,14vw,190px);aspect-ratio:1}
.aadonutc{position:absolute;inset:0;display:flex;flex-direction:column;align-items:center;justify-content:center;pointer-events:none}
.aadonutc b{font-size:24px;font-weight:800}
.aadonutc span{font-size:11.5px;color:var(--muted)}
.aamixrows{flex:1;min-width:0;display:flex;flex-direction:column;gap:8px}
.aamixrow{display:grid;grid-template-columns:10px minmax(0,1fr) auto;column-gap:8px;align-items:center;font-size:13.5px}
.aamixrow i{width:10px;height:10px;border-radius:3px}
.aamixrow b{font-size:14px}
.aamixrow small{grid-column:2 / -1;font-size:11.5px;color:var(--muted)}
.aasort{display:inline-flex;align-items:center;gap:4px;border:0;background:none;padding:0;font:inherit;font-weight:inherit;color:inherit;cursor:pointer}
.aasort.on{color:var(--accent)}
.aasess,.aarate{display:flex;align-items:center;gap:10px}
.aarate em{font-style:normal;font-weight:700;font-size:13px}
.aastreak{display:inline-flex;align-items:center;gap:4px;font-weight:650}
.aastreak svg{color:var(--energy)}
.aastatus{display:inline-flex;align-items:center;gap:6px;white-space:nowrap;font-size:13px;font-weight:600}
.aatable tr{transition:opacity .2s}
.aaheatcard{animation-delay:.1s}
.aawhen{display:grid;grid-template-columns:minmax(0,1fr) 260px;gap:28px;align-items:start;margin-top:10px}
.aaheatwrap{min-width:0}
.aaheat{display:grid;grid-template-columns:44px repeat(6,minmax(0,1fr)) 96px;gap:6px;align-items:center}
.aahrow{display:contents}
.aahc{display:flex;align-items:center;font-size:12.5px;font-weight:650;color:var(--muted)}
.aahc.aaday{height:40px}
.aahc.top{flex-direction:column;align-items:center;justify-content:flex-end;gap:1px;padding-bottom:4px;text-align:center}
.aahc.top b{font-size:12px;color:var(--ink);font-weight:700}
.aahc.top small{font-size:10.5px;font-weight:500;color:var(--muted);white-space:nowrap}
.aahc.aaday.hot{color:var(--accent);font-weight:800}
.aacell{display:flex;align-items:center;justify-content:center;height:40px;border-radius:10px;font-size:13px;font-weight:750;font-variant-numeric:tabular-nums;transition:transform .15s,box-shadow .15s;cursor:default}
.aacell.zero{background:var(--line2);opacity:.55}
.aacell:not(.zero):hover{transform:scale(1.07);box-shadow:0 6px 14px -8px rgba(0,0,0,.45)}
.aacell.peak{box-shadow:0 0 0 2.5px var(--surface),0 0 0 4.5px var(--ink)}
.aatot{display:flex;align-items:center;gap:8px;height:40px;padding-left:6px}
.aatot i{display:block;height:8px;min-width:4px;border-radius:4px;background:rgba(var(--accent-rgb),.45);flex:0 0 auto;max-width:56px}
.aatot b{font-size:12.5px;font-weight:700}
.aacoltot{display:flex;flex-direction:column;align-items:center;justify-content:flex-end;gap:3px;height:52px;padding-top:6px;border-top:1px solid var(--line2)}
.aacoltot i{display:block;width:44%;max-width:40px;min-height:4px;border-radius:5px 5px 2px 2px;background:rgba(var(--accent-rgb),.45);max-height:30px}
.aacoltot b{font-size:12px;font-weight:700}
.aaramp{display:flex;align-items:center;gap:8px;margin:12px 0 0 50px;font-size:11.5px;color:var(--muted)}
.aaramp i{width:120px;height:8px;border-radius:4px;background:linear-gradient(90deg,rgba(var(--accent-rgb),.14),rgba(var(--accent-rgb),1))}
.aawhenside{display:grid;grid-template-columns:1fr 1fr;gap:10px}
.aawstat{display:flex;flex-direction:column;gap:2px;padding:12px 14px;min-height:92px;border-radius:14px;background:var(--bg);border:1px solid var(--line2)}
.aawstat span{font-size:11.5px;font-weight:650;color:var(--muted)}
.aawstat b{font-size:17px;font-weight:800;line-height:1.2}
.aawstat small{font-size:11.5px;color:var(--muted)}
@media (max-width:1180px){.aawhen{grid-template-columns:minmax(0,1fr)}.aawhenside{grid-template-columns:repeat(4,minmax(0,1fr))}}
@media (max-width:760px){
 .aaheat{grid-template-columns:32px repeat(6,minmax(0,1fr)) 30px;gap:3px}
 .aahc.aaday,.aatot{height:30px}
 .aahc.top small{display:none}
 .aahc.top b{font-size:10.5px}
 .aacell{height:30px;font-size:11.5px;border-radius:7px}
 .aatot i{display:none}
 .aacoltot{height:38px}
 .aaramp{margin-left:35px}
 .aawhenside{grid-template-columns:1fr 1fr}
}
@media (max-width:1180px){
 .aakpis{grid-template-columns:repeat(4,minmax(0,1fr))}
 .aak.hero{grid-column:span 4}
 .aalead,.aarow{grid-template-columns:minmax(0,1fr)}
}
@media (max-width:760px){
 .aakpis{grid-template-columns:repeat(2,minmax(0,1fr));gap:8px}
 .aak.hero{grid-column:span 2}
 .aak{padding:12px}
 .aafieldplot{min-height:300px;height:300px}
 .aaq{display:none}
 .aamix{flex-direction:column;align-items:stretch}
 .aadonut{align-self:center}
 .aaspark.sm{width:64px}
 .aabar.sm{width:64px}
}
@media (prefers-reduced-motion:reduce){.aak,.aacard{animation:none}}
`;
