import { createPortal } from 'react-dom';
import { Logo } from './brand';
import { useContext, useEffect, useState, type CSSProperties, type ReactNode } from 'react';
import { PhotoCtx } from './photos';

export const css = `
:root{--bg:#F7F5F0;--surface:#FFFFFF;--ink:#1F2328;--muted:#57606A;--line:#DAD6CC;--line2:#ECE8DF;
--accent:#C2410C;--accent-ink:#FFFFFF;--accent-soft:#FDEBDD;--good:#1E7B34;--good-soft:#E3F2E6;
--warn:#8A5A00;--warn-soft:#FFF1CC;--bad:#B42318;--bad-soft:#FDE7E5;
--sans:-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,Helvetica,Arial,sans-serif;
--mono:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace}
*{box-sizing:border-box}
html,body,#root{margin:0;min-height:100%}
body{background:var(--bg);color:var(--ink);font-family:var(--sans);font-size:14px;line-height:1.45}
h1,h2,h3,h4{margin:0;font-weight:650;letter-spacing:-0.01em}
h1{font-size:22px}h2{font-size:18px}h3{font-size:15px}
button{font:inherit}
.num{font-family:var(--mono);font-variant-numeric:tabular-nums}
.muted{color:var(--muted)}
.layout{display:grid;grid-template-columns:220px minmax(0,1fr);min-height:100vh}
.side{border-right:1px solid var(--line);padding:20px 14px;display:flex;flex-direction:column;gap:4px;background:var(--bg)}
.brand{display:flex;align-items:center;gap:10px;padding:0 8px 18px}
.brand b{font-size:20px;letter-spacing:-0.02em}
.navbtn{display:flex;align-items:center;gap:10px;padding:9px 10px;border:0;background:transparent;border-radius:6px;color:var(--ink);cursor:pointer;text-align:left;white-space:nowrap}
.navbtn:hover{background:var(--line2)}
.navbtn[aria-current="page"]{background:var(--surface);box-shadow:inset 3px 0 0 var(--accent);font-weight:600}
.main{padding:22px 28px 60px;min-width:0}
.topbar{display:flex;flex-wrap:wrap;align-items:flex-end;justify-content:space-between;gap:12px;padding-bottom:16px;border-bottom:1px solid var(--line);margin-bottom:20px}
.section{padding:18px 0;border-bottom:1px solid var(--line)}
.section:last-child{border-bottom:0}
.sechead{display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:10px;margin-bottom:12px}
.grid{display:grid;gap:14px}
.kpis{display:grid;grid-template-columns:repeat(auto-fit,minmax(150px,1fr));gap:0;border:1px solid var(--line);background:var(--surface);border-radius:8px}
.kpi{padding:14px 16px;border-right:1px solid var(--line2)}
.kpi:last-child{border-right:0}
.kpi .v{font-family:var(--mono);font-size:22px;font-weight:600;margin-top:2px}
.kpi .l{color:var(--muted);font-size:12.5px}
.card{background:var(--surface);border:1px solid var(--line);border-radius:8px}
.btn{display:inline-flex;align-items:center;justify-content:center;gap:6px;height:34px;padding:0 12px;border-radius:6px;border:1px solid var(--line);background:var(--surface);color:var(--ink);cursor:pointer;white-space:nowrap}
.btn:hover{border-color:#B9B3A6}
.btn.primary{background:var(--accent);border-color:var(--accent);color:var(--accent-ink)}
.btn.primary:hover{background:var(--accent-hover)}
.btn.ghost{border-color:transparent;background:transparent}
.btn.ghost:hover{background:var(--line2)}
.btn.danger{color:var(--bad)}
.btn.sm{height:28px;padding:0 9px;font-size:13px}
.btn:disabled{opacity:.55;cursor:not-allowed}
.btn.isbusy:disabled{opacity:1;cursor:progress;filter:saturate(.85)}
.vload{display:inline-flex;flex:none;line-height:0}
.busyhint{font-size:12.5px;color:var(--muted);line-height:1.35;flex-basis:100%}
.busyblock{display:flex;flex-direction:column;gap:12px;padding:6px 0}
.busytop{display:flex;align-items:center;gap:10px;color:var(--muted);font-size:14px}
.busyrows{display:flex;flex-direction:column;gap:8px}
.busyrows i{display:block;height:46px;border-radius:10px;background:linear-gradient(90deg,var(--line2) 0%,color-mix(in srgb,var(--line2) 55%,#fff) 50%,var(--line2) 100%);background-size:200% 100%;animation:busyShim 1.2s ease-in-out infinite}
@keyframes busyShim{from{background-position:100% 0}to{background-position:-100% 0}}
.busyinline{display:inline-flex;align-items:center;gap:6px;flex-wrap:wrap}
@media (prefers-reduced-motion:reduce){.busyrows i{animation:none}}
.vinner-nomotion .busyrows i{animation:none}
.field{display:flex;flex-direction:column;gap:4px;min-width:0}
.field label{font-size:12.5px;color:var(--muted);font-weight:500}
.input{height:34px;padding:0 10px;border:1px solid var(--line);border-radius:6px;background:#fff;color:var(--ink);font:inherit;min-width:0;width:100%}
textarea.input{height:auto;min-height:64px;padding:8px 10px;resize:vertical}
.input:focus,.btn:focus-visible,.navbtn:focus-visible{outline:2px solid var(--accent);outline-offset:1px}
.badge{display:inline-flex;align-items:center;gap:5px;height:22px;padding:0 8px;border-radius:999px;font-size:12px;font-weight:600;white-space:nowrap}
.b-good{background:var(--good-soft);color:var(--good)}.b-warn{background:var(--warn-soft);color:var(--warn)}
.b-bad{background:var(--bad-soft);color:var(--bad)}.b-acc{background:var(--accent-soft);color:var(--accent-deep)}
.b-neutral{background:var(--line2);color:#3D444D}
.tablewrap{overflow-x:auto;border:1px solid var(--line);border-radius:8px;background:var(--surface)}
table{border-collapse:collapse;width:100%;min-width:640px}
th{font-size:12.5px;color:var(--muted);font-weight:600;text-align:left;padding:9px 12px;border-bottom:1px solid var(--line);white-space:nowrap}
td{padding:10px 12px;border-bottom:1px solid var(--line2);vertical-align:middle}
tr:last-child td{border-bottom:0}
tr.click{cursor:pointer}tr.click:hover td{background:#FBFAF7}
.right{text-align:right}
.row{display:flex;align-items:center;gap:8px;flex-wrap:wrap}
.avatar{display:inline-flex;align-items:center;justify-content:center;border-radius:50%;background:#2B3137;color:#fff;font-weight:600;flex:none;overflow:hidden}
.avatarbtn{display:inline-flex;border-radius:50%;cursor:zoom-in;flex:none}
.avatarbtn:focus-visible{outline:2px solid var(--accent);outline-offset:2px}
.avatarbtn:hover .avatar{box-shadow:0 0 0 3px color-mix(in srgb,var(--accent) 35%,transparent)}
.vinnerlight{position:fixed;inset:0;z-index:90;display:grid;place-items:center;padding:20px;background:rgba(6,9,20,.82);backdrop-filter:blur(6px);animation:vinnerlIn .18s ease-out}
.vinnerlightin{position:relative;display:flex;flex-direction:column;align-items:center;gap:14px;max-width:min(92vw,520px)}
.vinnerlightin img{width:min(80vw,440px);height:min(80vw,440px);object-fit:cover;border-radius:24px;box-shadow:0 24px 60px rgba(0,0,0,.5);background:#111}
.vinnerlightin>b{color:#fff;font-size:17px}
.vinnerlightx{position:absolute;top:-6px;right:-6px;z-index:2;width:38px;height:38px;border-radius:50%;border:0;display:grid;place-items:center;background:rgba(255,255,255,.14);color:#fff;cursor:pointer}
.vinnerlightx:hover{background:rgba(255,255,255,.24)}
.vinnerlightacts{display:flex;gap:8px;flex-wrap:wrap;justify-content:center}
.vinnerlightacts .btn:not(.primary):not(.danger){background:rgba(255,255,255,.1);border-color:rgba(255,255,255,.18);color:#fff}
.vinnerlightacts small{flex-basis:100%;text-align:center;color:#C9D3E6;font-size:13px}
@keyframes vinnerlIn{from{opacity:0}}
.avatar>img{width:100%;height:100%;object-fit:cover;display:block}
.livedot{width:8px;height:8px;border-radius:50%;background:var(--bad);display:inline-block;animation:pulse 1.6s infinite}
@keyframes pulse{0%,100%{opacity:1}50%{opacity:.35}}
.modalback{position:fixed;inset:0;background:rgba(31,35,40,.42);display:flex;align-items:flex-start;justify-content:center;padding:40px 14px;overflow-y:auto;z-index:75}
.modal{background:var(--surface);border-radius:10px;border:1px solid var(--line);width:100%;max-width:640px;padding:20px}
.toast{position:fixed;left:50%;bottom:20px;transform:translateX(-50%);background:#1F2328;color:#fff;padding:10px 14px;border-radius:8px;display:flex;gap:14px;align-items:center;z-index:78;max-width:calc(100vw - 28px)}
.toast button{background:transparent;border:0;color:var(--energy-light);font-weight:600;cursor:pointer}
.seg{display:inline-flex;border:1px solid var(--line);border-radius:6px;overflow:hidden;background:var(--surface)}
.seg button{border:0;background:transparent;padding:6px 11px;cursor:pointer;color:var(--ink);border-right:1px solid var(--line2);white-space:nowrap}
.seg button:last-child{border-right:0}
.seg button[aria-pressed="true"]{background:var(--ink);color:#fff}
.empty{padding:22px;text-align:center;color:var(--muted)}
.split{grid-template-columns:minmax(0,2fr) minmax(0,1fr)}
.tiles{grid-template-columns:repeat(auto-fill,minmax(250px,1fr))}
.vstage{background:#23292F;color:#fff;position:relative;display:flex;align-items:center;justify-content:center;overflow:hidden}
.vstage>video{position:absolute;inset:0}
.vlabel{position:absolute;display:flex;align-items:center;gap:6px;font-size:12.5px;font-weight:600;background:rgba(20,24,28,.7);color:#fff;padding:3px 8px;border-radius:5px}
.pipoff{width:100%;height:100%;display:flex;flex-direction:column;gap:6px;align-items:center;justify-content:center;color:#C9D1D9;font-size:12.5px;background:#2B3137}
.pipoff small{font-size:11px;color:#AEB7C0}
.callcamoff{position:absolute;inset:0;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:10px;text-align:center;padding:20px;color:#fff;
 background:radial-gradient(70% 60% at 50% 45%,rgba(var(--energy-rgb),.22),transparent 70%),#14181C}
.callcamoff .avatar{box-shadow:0 0 0 4px rgba(255,255,255,.12),0 16px 40px rgba(0,0,0,.45);font-size:44px!important}
.callcamoff b{font-size:20px}
.callcamoff span{display:inline-flex;align-items:center;gap:6px;font-size:13.5px;color:#C9D1D9}
.vwait.camoff span{display:inline-flex;align-items:center;gap:5px}
.vmuted{position:absolute;left:6px;bottom:34px;z-index:3;width:28px;height:28px;border-radius:50%;display:grid;place-items:center;background:#B42318;color:#fff;box-shadow:0 2px 8px rgba(0,0,0,.4);animation:pop .25s;pointer-events:none}
.vmuted.pipmute{left:auto;bottom:5px;right:5px;width:22px;height:22px}
.classbar{display:flex;flex-wrap:wrap;align-items:center;gap:12px;justify-content:space-between;padding:12px 14px;margin-bottom:10px;background:var(--surface);border:1px solid var(--line);border-left:3px solid var(--accent);border-radius:8px}
.callroom{position:fixed;inset:0;z-index:70;background:#14181C;color:#fff;display:flex;flex-direction:column}
.callhead{padding:14px 18px;display:flex;justify-content:space-between;align-items:center;gap:12px}
.callsub{color:#C9D1D9;font-size:13px}
.callstage{position:relative;flex:1;min-height:0;display:flex;align-items:center;justify-content:center}
.callstage>video{position:absolute;inset:0;background:#14181C}
.callwait{text-align:center;padding:20px;max-width:440px;display:flex;flex-direction:column;align-items:center;gap:6px}
.callwait p{color:#E6EDF3;margin:10px 0}
.pip{position:absolute;right:14px;bottom:14px;width:min(30vw,200px);aspect-ratio:3/4;border-radius:10px;overflow:hidden;background:#2B3137;border:2px solid rgba(255,255,255,.3)}
.nowcard{position:absolute;left:14px;top:10px;background:rgba(20,24,28,.85);border:1px solid #3D454D;border-radius:8px;padding:10px 12px;display:flex;flex-direction:column;gap:2px;max-width:min(62vw,340px);font-size:13px;color:#C9D1D9}
.nowcard b{color:#fff;font-size:16px}
.callbar{display:flex;justify-content:center;gap:18px;padding:14px 14px calc(16px + env(safe-area-inset-bottom))}
.callctl{display:flex;flex-direction:column;align-items:center;gap:5px;font-size:12px;color:#C9D1D9}
.callbtn{width:52px;height:52px;border-radius:50%;border:0;display:inline-flex;align-items:center;justify-content:center;background:#2F363D;color:#fff;cursor:pointer}
.callbtn:hover{background:#3D454D}
.callbtn.off{background:#fff;color:#B42318}
.callbtn.end{background:#B42318}
.callbtn:focus-visible{outline:2px solid var(--energy-light);outline-offset:2px}
.timeline{display:grid;grid-template-columns:150px minmax(0,1fr);gap:14px;padding:10px 0}
.editrow{display:grid;gap:8px;align-items:end;padding:8px 0;border-bottom:1px solid var(--line2)}
.livegrid{display:grid;grid-template-columns:minmax(0,1fr) minmax(320px,360px);gap:14px;align-items:start}
.stage{background:#14181C;border-radius:10px;overflow:hidden;color:#fff;display:flex;flex-direction:column;min-width:0}
.stagehead{display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:6px 12px;padding:10px 14px;font-size:13px;color:#C9D1D9}
.stagehead b{color:#fff}
.talkbar{display:flex;align-items:center;flex-wrap:wrap;gap:8px;margin:0 10px 10px;padding:8px 12px;border-radius:8px;background:var(--accent);color:#fff;font-size:13.5px}
.talkbar .btn{margin-left:auto}
.talkbar.one{background:#2F363D;color:#E6EDF3}
.stagebody{padding:0 10px 10px}
.vgrid{display:grid;gap:8px;grid-template-columns:repeat(var(--cols),minmax(0,1fr))}
.vgrid.few{max-width:1100px;margin:0 auto}
.vtile{position:relative;aspect-ratio:16/9;background:#23292F;border-radius:8px;overflow:hidden;cursor:pointer;min-width:0}
.vtile.self{cursor:default}
.vtile>video{position:absolute;inset:0}
.vtile::after{content:'';position:absolute;inset:0;border-radius:8px;pointer-events:none;border:2px solid transparent;transition:border-color .15s}
.vtile.sel::after{border-color:#8B949E}
.vtile.speaking::after{border:3px solid #3FB950}
.vtile.private::after{border:3px solid var(--energy)}
.vtile.dim>video,.vtile.dim .vwait{opacity:.72}
.vwait{position:absolute;inset:0;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:8px;color:#C9D1D9;font-size:13px;text-align:center;padding:10px}
.vtop{position:absolute;top:6px;left:6px;right:6px;display:flex;gap:6px;justify-content:flex-end;flex-wrap:wrap;pointer-events:none}
.vchip{display:inline-flex;align-items:center;gap:4px;background:rgba(20,24,28,.78);color:#fff;font-size:12px;font-weight:600;padding:2px 7px;border-radius:5px}
.vchip.priv{background:var(--accent)}
.vname{position:absolute;left:6px;bottom:6px;display:flex;align-items:center;gap:5px;background:rgba(20,24,28,.78);color:#fff;font-size:12.5px;font-weight:600;padding:3px 8px;border-radius:5px;max-width:calc(100% - 118px);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.vtile.self .vname{max-width:calc(100% - 12px)}
.vactions{position:absolute;right:6px;bottom:6px;display:flex;gap:4px;opacity:0;transition:opacity .15s}
.vtile:hover .vactions,.vtile.sel .vactions,.vtile:focus-within .vactions,.vtile.private .vactions{opacity:1}
@media (hover:none){.vactions{opacity:1}}
.vbtn{width:30px;height:30px;border-radius:50%;border:0;background:rgba(20,24,28,.85);color:#fff;display:inline-flex;align-items:center;justify-content:center;cursor:pointer}
.vbtn:hover{background:#3D454D}
.vbtn.on{background:var(--accent)}
.vbtn.off{background:#fff;color:#B42318}
.vbtn:disabled{opacity:.4;cursor:not-allowed}
.vbtn:focus-visible,.vtile:focus-visible{outline:2px solid var(--energy-light);outline-offset:1px}
.spot{display:flex;flex-direction:column;gap:8px}
.spot>.vtile{width:100%;max-width:1100px;margin:0 auto}
.strip{display:flex;gap:8px;overflow-x:auto;padding-bottom:2px}
.strip>.vtile{flex:0 0 180px}
.stagebar{display:flex;justify-content:center;flex-wrap:wrap;gap:12px;padding:10px 12px 14px;border-top:1px solid #262C33}
.callbtn.sm{width:44px;height:44px}
.callbtn.on{background:var(--accent)}
.callbtn:disabled{opacity:.45;cursor:not-allowed}
.panel{padding:14px;display:flex;flex-direction:column;gap:12px}
.panelsec{border-top:1px solid var(--line2);padding-top:10px}
.scrollseg{display:flex;max-width:100%;overflow-x:auto;margin-bottom:12px;width:max-content}
.talkbanner{display:flex;align-items:center;gap:8px;margin:0 14px 8px;padding:9px 14px;border-radius:8px;background:#2F363D;color:#E6EDF3;font-size:13.5px}
.talkbanner.priv{background:var(--accent);color:#fff}
.vtile.hand::after{border:3px solid #E3B341}
.vtile.private::after{border:3px solid var(--energy)}
.vchip.hand{background:#E3B341;color:#1F2328}
.handbar{display:flex;align-items:center;flex-wrap:wrap;gap:8px 12px;margin:0 10px 10px;padding:8px 12px;border-radius:8px;background:#3A2F12;border:1px solid #E3B341;color:#FCE7B2;font-size:13.5px}
.handbar b{color:#fff}
.handchip{display:inline-flex;align-items:center;gap:6px;background:rgba(0,0,0,.28);border-radius:6px;padding:3px 4px 3px 8px;color:#fff}
.handbar .btn.ghost{color:#FCE7B2}
.handbar .btn.ghost:hover{background:rgba(255,255,255,.12)}
.handnote{background:var(--warn-soft);color:var(--warn);border-radius:8px;padding:10px 12px}
.callbtn.raised{background:#E3B341;color:#1F2328}
.talkbanner.hand{background:#3A2F12;color:#FCE7B2;border:1px solid #E3B341}
.joinstate{display:flex;align-items:center;gap:8px;margin-top:12px;padding:9px 12px;border-radius:8px;font-size:13.5px;background:var(--line2);color:#3D444D}
.joinstate.open{background:var(--good-soft);color:var(--good)}
.joinstate.over,.joinstate.ended{background:var(--bad-soft);color:var(--bad)}
.waitdot{width:8px;height:8px;border-radius:50%;background:#6E7781;flex:none;animation:pulse 1.6s infinite}
.picker{position:relative}
.pickericon{position:absolute;left:10px;top:50%;transform:translateY(-50%);color:var(--muted);display:flex;pointer-events:none}
.pickerlist{position:absolute;z-index:45;left:0;right:0;top:calc(100% + 4px);max-height:300px;overflow-y:auto;margin:0;padding:4px;list-style:none;background:#fff;border:1px solid var(--line);border-radius:8px;box-shadow:0 8px 24px rgba(31,35,40,.14)}
.pickeropt{display:flex;align-items:center;justify-content:space-between;gap:10px;padding:8px 10px;border-radius:6px;cursor:pointer}
.pickeropt[aria-selected="true"]{background:var(--accent-soft)}
.pickeropt small{display:block;color:var(--muted);font-size:12.5px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.pickerempty{padding:12px 10px;color:var(--muted)}
@media (max-width:1100px){.livegrid{grid-template-columns:minmax(0,1fr)}}
@media (max-width:640px){.vgrid{grid-template-columns:repeat(var(--cols-sm),minmax(0,1fr))}.stagebar{gap:6px}.stagebar .callctl span{display:none}.strip>.vtile{flex-basis:140px}.vname{max-width:calc(100% - 12px)}.vactions{top:6px;bottom:auto;left:6px;right:auto}.vtop{justify-content:flex-end}}
@media (max-width:860px){
 .layout{grid-template-columns:1fr}
 .split{grid-template-columns:minmax(0,1fr)}
 .timeline{grid-template-columns:1fr;gap:2px}
 .editrow{grid-template-columns:1fr !important}
 .tiles{grid-template-columns:1fr}
 .side{flex-direction:row;overflow-x:auto;border-right:0;border-bottom:1px solid var(--line);padding:10px;gap:2px;position:sticky;top:0;z-index:20}
 .brand{padding:0 10px 0 4px}
 .navbtn[aria-current="page"]{box-shadow:inset 0 -3px 0 var(--accent)}
 .side .sidefoot{display:none}
 .main{padding:16px 14px 60px}
 .kpi{border-right:0;border-bottom:1px solid var(--line2)}
}
`;

export const inr = (n: number) => '₹' + Math.round(n).toLocaleString('en-IN');
export const fmtDate = (iso: string) =>
    new Date(iso).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });
export const fmtDay = (iso: string) =>
    new Date(iso).toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short' });
export const fmtTime = (iso: string) =>
    new Date(iso).toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit' });
export const initials = (name: string) =>
    name.split(/\s+/).map((p) => p[0]).slice(0, 2).join('').toUpperCase();
export const sameDay = (a: Date, b: Date) =>
    a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();
export const clock = (ms: number) => {
    const s = Math.max(0, Math.floor(ms / 1000));
    const h = Math.floor(s / 3600);
    const m = Math.floor((s % 3600) / 60);
    const sec = s % 60;
    const pad = (n: number) => String(n).padStart(2, '0');
    return h ? `${h}:${pad(m)}:${pad(sec)}` : `${pad(m)}:${pad(sec)}`;
};

/** Initials, or the person's photo when they have one. Pass photo="" to force initials. */
/** A photo shown big over the page. Click outside, the ✕ or Esc to close. */
export const PhotoLightbox = ({ src, name, onClose, children }: { src: string; name: string; onClose: () => void; children?: ReactNode }) => {
    useEffect(() => {
        const f = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
        window.addEventListener('keydown', f);
        return () => window.removeEventListener('keydown', f);
    }, [onClose]);
    return createPortal(
        <div className="vinnerlight" role="dialog" aria-label={`${name} photo`} onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
            <div className="vinnerlightin">
                <button className="vinnerlightx" onClick={onClose} aria-label="Close">
                    <Icon name="x" size={18} />
                </button>
                <img src={src} alt={name} draggable={false} />
                <b>{name}</b>
                {children && <div className="vinnerlightacts">{children}</div>}
            </div>
        </div>,
        document.body,
    );
};

export const Avatar = ({ name, size = 32, tone, photo, preview }: { name: string; size?: number; tone?: string; photo?: string; preview?: boolean }) => {
    const photos = useContext(PhotoCtx);
    const src = photo ?? photos[name];
    const [open, setOpen] = useState(false);
    const face = (
        <span className={`avatar${preview && src ? ' canview' : ''}`} style={{ width: size, height: size, fontSize: size * 0.38, background: tone ?? '#2B3137' }} aria-hidden={!(preview && src)}>
            {src ? <img src={src} alt="" draggable={false} /> : initials(name)}
        </span>
    );
    if (!preview || !src) return face;
    // Inside clickable cards: a span with button behaviour, so the card's own click doesn't fire
    return (
        <>
            <span
                role="button"
                tabIndex={0}
                className="avatarbtn"
                aria-label={`See ${name}'s photo`}
                title="See photo"
                onClick={(e) => {
                    e.stopPropagation();
                    e.preventDefault();
                    setOpen(true);
                }}
                onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                        e.stopPropagation();
                        e.preventDefault();
                        setOpen(true);
                    }
                }}
            >
                {face}
            </span>
            {open && <PhotoLightbox src={src} name={name} onClose={() => setOpen(false)} />}
        </>
    );
};

export const Badge = ({ tone, children }: { tone: 'good' | 'warn' | 'bad' | 'acc' | 'neutral'; children: ReactNode }) => (
    <span className={`badge b-${tone}`}>{children}</span>
);

export const Field = ({ label, children, style }: { label: string; children: ReactNode; style?: CSSProperties }) => (
    <div className="field" style={style}>
        <label>{label}</label>
        {children}
    </div>
);

export const Modal = ({ title, onClose, children, footer }: { title: string; onClose: () => void; children: ReactNode; footer: ReactNode }) =>
    createPortal(
    <div className="modalback" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
        <div className="modal" role="dialog" aria-label={title}>
            <div className="sechead">
                <h2>{title}</h2>
                <button className="btn ghost sm" onClick={onClose} aria-label="Close">
                    <Icon name="x" />
                </button>
            </div>
            {children}
            <div className="row modalfoot" style={{ justifyContent: 'flex-end', marginTop: 18 }}>
                {footer}
            </div>
        </div>
    </div>,
    document.body,
    );

const paths: Record<string, ReactNode> = {
    download: <><path d="M12 4v11" /><path d="m7 10 5 5 5-5" /><path d="M5 20h14" /></>,
    image: <><rect x="3.5" y="4.5" width="17" height="15" rx="2.5" /><circle cx="9" cy="10" r="1.8" /><path d="m4 18 5-5 4 4 3-3 4 4" /></>,
    megaphone: <><path d="M4 10v4h3l7 4V6l-7 4H4Z" /><path d="M18 9.2a4 4 0 0 1 0 5.6" /><path d="M8 14.5 9.5 20h2.5" /></>,
    video: <><rect x="2.5" y="6" width="13" height="12" rx="2" /><path d="M15.5 10.5 21 7v10l-5.5-3.5" /></>,
    users: <><circle cx="9" cy="8" r="3.5" /><path d="M2.5 20c.6-3.6 3.2-5.5 6.5-5.5s5.9 1.9 6.5 5.5" /><path d="M16 4.8a3.5 3.5 0 0 1 0 6.4M18 14.8c2 .7 3.2 2.4 3.5 5.2" /></>,
    clipboard: <><rect x="5" y="4" width="14" height="17" rx="2" /><path d="M9 4h6v3H9zM8.5 11h7M8.5 15h5" /></>,
    chart: <><path d="M4 20V4M4 20h16" /><path d="M8 16v-5M12 16V8M16 16v-3" /></>,
    wallet: <><rect x="3" y="6" width="18" height="13" rx="2" /><path d="M3 10h18M16 14.5h2" /></>,
    plus: <path d="M12 5v14M5 12h14" />,
    x: <path d="M6 6l12 12M18 6 6 18" />,
    play: <path d="M8 5.5v13l10-6.5z" />,
    stop: <rect x="6.5" y="6.5" width="11" height="11" rx="1.5" />,
    left: <path d="m14.5 6-6 6 6 6" />,
    right: <path d="m9.5 6 6 6-6 6" />,
    external: <><path d="M14 4h6v6M20 4l-9 9" /><path d="M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5" /></>,
    copy: <><rect x="8" y="8" width="12" height="12" rx="2" /><path d="M16 8V5a1 1 0 0 0-1-1H5a1 1 0 0 0-1 1v10a1 1 0 0 0 1 1h3" /></>,
    edit: <path d="M4 20h4L19 9l-4-4L4 16zM13.5 6.5l4 4" />,
    trash: <path d="M5 7h14M10 7V4h4v3M7 7l1 13h8l1-13" />,
    bell: <><path d="M6 9a6 6 0 0 1 12 0c0 4.5 2 6.5 2 6.5H4S6 13.5 6 9" /><path d="M10 19a2 2 0 0 0 4 0" /></>,
    calendar: <><rect x="3.5" y="5" width="17" height="15.5" rx="2.5" /><path d="M3.5 10h17M8 3v4M16 3v4" /></>,
    clock: <><circle cx="12" cy="12" r="8.5" /><path d="M12 7.5V12l3 2" /></>,
    flame: <path d="M12 3c1 3.5 5 5.5 5 10a5 5 0 0 1-10 0c0-2.4 1.2-3.8 2.5-5 .2 1.6.9 2.6 2 3-.4-3 0-5.5.5-8z" />,
    check: <path d="m5 12.5 4.5 4.5L19 7.5" />,
    film: <><rect x="3" y="5" width="18" height="14" rx="2" /><path d="m10 9.5 4.5 2.5-4.5 2.5z" /></>,
    back: <path d="M19 12H5m6-6-6 6 6 6" />,
    user: <><circle cx="12" cy="8" r="4" /><path d="M4.5 20.5c.8-4 3.8-6 7.5-6s6.7 2 7.5 6" /></>,
    award: <><circle cx="12" cy="9" r="5.5" /><path d="m8.5 13.5-1.5 7 5-2.5 5 2.5-1.5-7" /></>,
    link: <><path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1" /><path d="M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1" /></>,
    mail: <><rect x="3" y="5.5" width="18" height="13" rx="2" /><path d="m3.5 7 8.5 6 8.5-6" /></>,
    phone: <path d="M5 4h4l2 5-2.5 1.5a11 11 0 0 0 5 5L15 13l5 2v4a1 1 0 0 1-1 1A16 16 0 0 1 4 5a1 1 0 0 1 1-1z" />,
    mic: <><rect x="9" y="3" width="6" height="11" rx="3" /><path d="M5.5 11a6.5 6.5 0 0 0 13 0M12 17.5V21" /></>,
    micoff: <><rect x="9" y="3" width="6" height="11" rx="3" /><path d="M5.5 11a6.5 6.5 0 0 0 13 0M12 17.5V21M4 4l16 16" /></>,
    volume: <><path d="M4 9.5h3.5L12 5.5v13l-4.5-4H4z" /><path d="M15.5 9a4 4 0 0 1 0 6M18 6.5a7.5 7.5 0 0 1 0 11" /></>,
    volumeoff: <><path d="M4 9.5h3.5L12 5.5v13l-4.5-4H4z" /><path d="m16 9.5 5 5M21 9.5l-5 5" /></>,
    expand: <path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5" />,
    shrink: <path d="M9 4v5H4M15 4v5h5M9 20v-5H4M15 20v-5h5" />,
    camoff: <><rect x="2.5" y="6" width="13" height="12" rx="2" /><path d="M15.5 10.5 21 7v10l-5.5-3.5M3 3l18 18" /></>,
    flip: <><path d="M4 8h11a4 4 0 0 1 4 4v1" /><path d="m16 10 3 3 3-3" /><path d="M20 17H9a4 4 0 0 1-4-4v-1" /><path d="m8 15-3-3-3 3" /></>,
    hangup: <path d="M3 14.5c5-5 13-5 18 0l-2.5 2.5-3-1.5v-2.4a10 10 0 0 0-7 0v2.4l-3 1.5z" />,
    lock: <><rect x="5" y="11" width="14" height="9.5" rx="2" /><path d="M8 11V8a4 4 0 0 1 8 0v3" /></>,
    chat: <path d="M20 12a7.5 7.5 0 0 1-11 6.6L4 20l1.4-4.6A7.5 7.5 0 1 1 20 12Z" />,
    send: <><path d="M21 3 10.5 13.5" /><path d="M21 3l-6.5 18-4-7.5L3 9.5 21 3Z" /></>,
    hand: <path d="M8 13V6a1.5 1.5 0 0 1 3 0v5M11 10.5V4.5a1.5 1.5 0 0 1 3 0v6M14 10.5V6a1.5 1.5 0 0 1 3 0v6M17 11.5a1.5 1.5 0 0 1 3 0V15a7 7 0 0 1-7 7h-.5a7 7 0 0 1-5.4-2.6L4 15.6a1.6 1.6 0 0 1 2.4-2.1L8 15" />,
    dumbbell: <path d="M6.5 6.5v11M17.5 6.5v11M3.5 9v6M20.5 9v6M6.5 12h11" />,
    search: <><circle cx="11" cy="11" r="6.5" /><path d="m16 16 4.5 4.5" /></>,
    more: <><circle cx="5" cy="12" r="1.7" fill="currentColor" /><circle cx="12" cy="12" r="1.7" fill="currentColor" /><circle cx="19" cy="12" r="1.7" fill="currentColor" /></>,
    trendup: <path d="M4 17l6-6 4 4 6-7M14 8h6v6" />,
    palette: <><path d="M12 3a9 9 0 1 0 0 18c1.4 0 2-1 2-2 0-1.4-1.2-1.6-1.2-2.8 0-1 .8-1.7 1.8-1.7H17a4 4 0 0 0 4-4C21 6.4 17 3 12 3z" /><circle cx="7.5" cy="11" r="1.2" fill="currentColor" /><circle cx="10" cy="7" r="1.2" fill="currentColor" /><circle cx="15" cy="7.5" r="1.2" fill="currentColor" /></>,
    eye: <><path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12z" /><circle cx="12" cy="12" r="3" /></>,
    eyeoff: <><path d="M10.6 5.7A9.6 9.6 0 0 1 12 5.5C18 5.5 21.5 12 21.5 12a17 17 0 0 1-2.9 3.7M6.5 6.9C3.9 8.6 2.5 12 2.5 12S6 18.5 12 18.5c1.8 0 3.3-.5 4.6-1.3" /><path d="M9.9 9.9a3 3 0 0 0 4.2 4.2M3 3l18 18" /></>,
    logout: <><path d="M14 4h4a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2h-4" /><path d="M9 8l-4 4 4 4M5 12h11" /></>,
    share: <><path d="M12 15V3M8 7l4-4 4 4" /><path d="M5 11v8a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-8" /></>,
    trenddown: <path d="M4 7l6 6 4-4 6 7M14 16h6v-6" />,
    repeat: <><path d="M17 3l3 3-3 3" /><path d="M4 11V9a3 3 0 0 1 3-3h13" /><path d="M7 21l-3-3 3-3" /><path d="M20 13v2a3 3 0 0 1-3 3H4" /></>,
    broadcast: <><circle cx="12" cy="12" r="2" /><path d="M8.5 8.5a5 5 0 0 0 0 7M15.5 8.5a5 5 0 0 1 0 7M5.6 5.6a9 9 0 0 0 0 12.8M18.4 5.6a9 9 0 0 1 0 12.8" /></>,
    pin: <path d="M9 4h6l-1 6 3 3H7l3-3zM12 13v7" />,
    grid: <><rect x="4" y="4" width="7" height="7" rx="1" /><rect x="13" y="4" width="7" height="7" rx="1" /><rect x="4" y="13" width="7" height="7" rx="1" /><rect x="13" y="13" width="7" height="7" rx="1" /></>,
    spotlight: <><rect x="3" y="4" width="18" height="11" rx="1.5" /><rect x="3" y="17" width="5" height="3" rx="1" /><rect x="9.5" y="17" width="5" height="3" rx="1" /><rect x="16" y="17" width="5" height="3" rx="1" /></>,
};

export const Icon = ({ name, size = 18 }: { name: keyof typeof paths | string; size?: number }) => (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" aria-hidden>
        {paths[name]}
    </svg>
);

// The Vinner mark lives in brand.tsx (with its intro and loading animation)
export { Logo };
