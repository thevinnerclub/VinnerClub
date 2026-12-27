// Shared look for the bigger cards on Settings > General (emails, Google Calendar): padded card, a header
// with an icon and a status badge, switch rows, callouts and name chips.
import type { ReactNode } from 'react';
import { Icon } from '../ui';

export const Switch = ({ on, disabled, onChange, label }: { on: boolean; disabled?: boolean; onChange: (v: boolean) => void; label: string }) => (
    <span className={`setswitch${on ? ' on' : ''}${disabled ? ' off' : ''}`}>
        <input type="checkbox" role="switch" aria-label={label} checked={on} disabled={disabled} onChange={(e) => onChange(e.target.checked)} />
        <i aria-hidden />
    </span>
);

export type Tone = 'good' | 'warn' | 'bad' | 'muted';
export const CardHead = ({ icon, title, sub, status, tone }: { icon: ReactNode; title: string; sub: string; status?: string; tone?: Tone }) => (
    <div className="xshead">
        <span className="xsicon" aria-hidden>
            {icon}
        </span>
        <div className="xstitle">
            <h3>{title}</h3>
            <small>{sub}</small>
        </div>
        {status && <span className={`xspill ${tone ?? 'muted'}`}>{status}</span>}
    </div>
);

export const SwitchRow = ({ on, set, label, sub, disabled, extra }: { on: boolean; set: (v: boolean) => void; label: string; sub?: string; disabled?: boolean; extra?: ReactNode }) => (
    <label className={`xsrow${disabled ? ' dim' : ''}`}>
        <span className="xsrowtx">
            <b>{label}</b>
            {sub && <small>{sub}</small>}
        </span>
        {extra}
        <Switch on={on} disabled={disabled} onChange={set} label={label} />
    </label>
);

export const Callout = ({ tone = 'warn', icon = 'flame', children }: { tone?: Tone; icon?: string; children: ReactNode }) => (
    <div className={`xscall ${tone}`}>
        <Icon name={icon} size={15} />
        <div>{children}</div>
    </div>
);

export const setCardCss = `
.xscard{display:flex;flex-direction:column;gap:14px;padding:18px 20px;margin:0 0 16px;border-radius:18px!important;box-shadow:0 2px 12px rgba(10,14,30,.04)}
.xscard:hover{transform:none!important;box-shadow:0 2px 12px rgba(10,14,30,.04)!important}
.xscard.on{border-color:color-mix(in srgb,var(--good) 35%,var(--line))}
.xshead{display:flex;align-items:center;gap:12px}
.xsicon{width:42px;height:42px;flex:none;border-radius:12px;display:grid;place-items:center}
.xstitle{display:flex;flex-direction:column;gap:2px;flex:1;min-width:0}
.xstitle h3{margin:0;font-size:16.5px}
.xstitle small{font-size:13px;color:var(--muted)}
.xspill{flex:none;font-size:12px;font-weight:800;padding:4px 10px;border-radius:99px;white-space:nowrap}
.xspill.good{background:color-mix(in srgb,var(--good) 14%,transparent);color:var(--good)}
.xspill.warn{background:color-mix(in srgb,#F59E0B 18%,transparent);color:#9A6700}
.xspill.bad{background:color-mix(in srgb,var(--bad) 12%,transparent);color:var(--bad)}
.xspill.muted{background:var(--line2);color:var(--muted)}
.xscall{display:flex;gap:10px;align-items:flex-start;padding:11px 13px;border-radius:12px;font-size:13.5px;line-height:1.45}
.xscall>svg{flex:none;margin-top:2px}
.xscall.warn{background:color-mix(in srgb,#F59E0B 11%,transparent)}
.xscall.warn>svg{color:#B45309}
.xscall.bad{background:color-mix(in srgb,var(--bad) 9%,transparent)}
.xscall.bad>svg{color:var(--bad)}
.xscall.good{background:color-mix(in srgb,var(--good) 10%,transparent)}
.xscall.good>svg{color:var(--good)}
.xscall.muted{background:var(--line2)}
.xscall p{margin:4px 0 0}
.xsmaster{padding:12px 14px;border-radius:14px;background:var(--line2)}
.xsgroups{display:grid;grid-template-columns:repeat(auto-fit,minmax(280px,1fr));gap:12px}
.xsgroup{border:1px solid var(--line);border-radius:14px;padding:4px 14px}
.xsgroup>small{display:block;font-size:11px;font-weight:800;letter-spacing:.07em;text-transform:uppercase;color:var(--muted);padding:10px 0 2px}
.xsrow{display:flex;align-items:center;gap:12px;padding:11px 0;border-top:1px solid var(--line2);cursor:pointer}
.xsgroup>small+.xsrow,.xsmaster.xsrow{border-top:0}
.xsrow.dim{opacity:.5;cursor:default}
.xsrowtx{display:flex;flex-direction:column;gap:2px;flex:1;min-width:0}
.xsrowtx b{font-size:14px}
.xsrowtx small{font-size:12.5px;color:var(--muted)}
.xsrow select{width:auto;flex:none;height:32px;font-size:13px}
.setswitch.off{opacity:.6}
.xswho{display:flex;flex-direction:column;gap:8px}
.xswho>b{font-size:13px}
.xschips{display:flex;gap:6px;flex-wrap:wrap}
.xschip{display:inline-flex;align-items:center;gap:5px;font-size:12.5px;font-weight:650;padding:4px 10px;border-radius:99px;background:var(--line2)}
.xschip.good{background:color-mix(in srgb,var(--good) 12%,transparent);color:var(--good)}
.xschip.warn{background:color-mix(in srgb,#F59E0B 14%,transparent);color:#9A6700}
.xswho>small{font-size:12.5px;color:var(--muted)}
.xsfoot{display:flex;gap:8px;flex-wrap:wrap;align-items:center;padding-top:12px;border-top:1px solid var(--line2)}
.xsfoot .sp{flex:1}
.xssteps{margin:0;padding:0;list-style:none;display:flex;flex-direction:column;gap:8px;counter-reset:xs}
.xssteps li{display:flex;gap:10px;align-items:flex-start;font-size:13.5px;line-height:1.5;counter-increment:xs}
.xssteps li::before{content:counter(xs);flex:none;width:24px;height:24px;border-radius:50%;display:grid;place-items:center;font-size:12px;font-weight:800;background:color-mix(in srgb,var(--accent) 14%,transparent);color:var(--accent)}
.xscode{display:inline-flex;align-items:center;gap:6px;max-width:100%;font-family:var(--mono,ui-monospace,monospace);font-size:12px;padding:3px 4px 3px 8px;border-radius:7px;background:var(--line2);overflow-wrap:anywhere;margin:2px 0}
.xscode button{border:0;background:var(--surface);border-radius:5px;padding:2px 6px;font:inherit;font-size:11px;cursor:pointer;color:var(--accent);flex:none}
.xsdetails summary{cursor:pointer;font-weight:700;font-size:13.5px;padding:4px 0;list-style:none;display:flex;align-items:center;gap:6px}
.xsdetails summary::-webkit-details-marker{display:none}
.xsdetails summary::after{content:'▾';font-size:11px;color:var(--muted)}
.xsdetails[open] summary::after{content:'▴'}
.xsdetails>div{padding-top:8px}
.xslog ul{list-style:none;margin:6px 0 0;padding:0;display:flex;flex-direction:column;gap:6px}
.xslog li{display:flex;flex-direction:column;padding:8px 12px;border-radius:10px;background:var(--line2);font-size:13px}
.xslog li small{font-size:12px;color:var(--muted);overflow-wrap:anywhere}
.xslog li.bad{background:color-mix(in srgb,var(--bad) 9%,transparent)}
@media (max-width:640px){.xscard{padding:14px 14px}.xshead{flex-wrap:wrap}.xspill{order:3}.xsgroup{padding:2px 12px}}
`;

/** Text in a code box with a Copy button. */
export const Code = ({ text, onCopied }: { text: string; onCopied?: () => void }) => (
    <span className="xscode">
        <span>{text}</span>
        <button type="button" onClick={() => void navigator.clipboard?.writeText(text).then(() => onCopied?.())}>
            Copy
        </button>
    </span>
);
