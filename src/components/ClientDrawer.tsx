// The client window: one panel for seeing a client and editing them (no second window on top).
// Desktop: slides in from the right. Phone: full screen. Drawn on the page itself, so nothing crops it.
// Other windows it opens (exercises, sign-in, link…) appear above it.
import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { callOf, relationLabel, telHref, waHref, waOf, type Client } from '../data';
import { genderLabel } from '../fun/clientLook';
import { useStore } from '../store';
import { Avatar, Icon, inr } from '../ui';
import { ClientDetail, type DetailActions } from './ClientDetail';
import { ClientForm } from './ClientForm';
import { linkedTo } from './ClientLink';


export const ClientDrawer = ({
    c,
    mode,
    setMode,
    flags,
    flagLabel,
    index,
    total,
    onPrev,
    onNext,
    onClose,
    onCreated,
    act,
}: {
    /** null: adding a new client. */
    c: Client | null;
    mode: 'view' | 'edit';
    setMode: (m: 'view' | 'edit') => void;
    flags: string[];
    flagLabel: Record<string, string>;
    index: number;
    total: number;
    onPrev: () => void;
    onNext: () => void;
    onClose: () => void;
    onCreated: (id: string) => void;
    act: DetailActions;
}) => {
    const { state } = useStore();
    const editing = mode === 'edit' || !c;
    const partner = c ? linkedTo(state, c) : undefined;
    const sheet = useRef<HTMLElement>(null);
    const body = useRef<HTMLDivElement>(null);
    const cancelRef = useRef<(() => void) | null>(null);
    const [more, setMore] = useState(false);
    const keys = useRef({ onPrev, onNext, onClose, editing });
    keys.current = { onPrev, onNext, onClose, editing };
    const leaveEdit = () => (cancelRef.current ? cancelRef.current() : c ? setMode('view') : onClose());
    const leaveRef = useRef(leaveEdit);
    leaveRef.current = leaveEdit;

    useEffect(() => {
        const prev = document.body.style.overflow;
        document.body.style.overflow = 'hidden';
        return () => {
            document.body.style.overflow = prev;
        };
    }, []);
    useEffect(() => {
        body.current?.scrollTo({ top: 0 });
        setMore(false);
        sheet.current?.focus({ preventScroll: true });
    }, [c?.id, mode]);
    useEffect(() => {
        const f = (e: KeyboardEvent) => {
            // only when no other window is open over this one
            if (document.querySelector('.modalback')) return;
            const t = e.target as HTMLElement;
            if (e.key === 'Escape') {
                e.preventDefault();
                if (keys.current.editing) leaveRef.current();
                else keys.current.onClose();
                return;
            }
            if (keys.current.editing || t.closest('input,textarea,select')) return;
            if (e.key === 'ArrowLeft') keys.current.onPrev();
            else if (e.key === 'ArrowRight') keys.current.onNext();
        };
        window.addEventListener('keydown', f);
        return () => window.removeEventListener('keydown', f);
    }, []);
    const run = (f: () => void) => () => {
        setMore(false);
        f();
    };

    return createPortal(
        <div className="xcdwback" onMouseDown={(e) => e.target === e.currentTarget && (editing ? leaveEdit() : onClose())}>
            <aside className={`xcdw${editing ? ' editing' : ''}`} role="dialog" aria-modal="true" aria-label={c ? c.name : 'New client'} ref={sheet} tabIndex={-1}>
                <header className="xcdwhead">
                    {editing ? (
                        <>
                            <button className="xcdwbtn" onClick={leaveEdit} aria-label={c ? 'Back to details' : 'Close'} title="Back (Esc)">
                                <Icon name={c ? 'back' : 'x'} size={17} />
                            </button>
                            <div className="xcdwwho">
                                <span className="xcdwkick">{c ? 'Editing' : 'New client'}</span>
                                <h2>{c ? c.name : 'Add a client'}</h2>
                            </div>
                        </>
                    ) : (
                        <>
                            <Avatar name={c!.name} size={52} preview />
                            <div className="xcdwwho">
                                <h2>{c!.name}</h2>
                                <span className="xcdwmeta">
                                    {c!.gender && c!.gender !== 'unspecified' ? `${genderLabel(c!.gender)} · ` : ''}
                                    {c!.level} · {c!.plan} · {inr(c!.monthlyFee)}/mo
                                </span>
                                {(flags.length > 0 || partner) && (
                                    <div className="xcdwtags">
                                        {partner && (
                                            <button className="xcdchip acc" onClick={act.link}>
                                                <Icon name="link" size={11} /> {relationLabel(c!.link?.relation)} of {partner.name.split(' ')[0]}
                                            </button>
                                        )}
                                        {flags.map((f) => (
                                            <span key={f} className={`flag ${f}`}>{flagLabel[f]}</span>
                                        ))}
                                    </div>
                                )}
                            </div>
                        </>
                    )}
                    <div className="xcdwtools">
                        {!editing && (
                            <>
                                <a className="xcdwbtn hide-s" href={telHref(callOf(c!))} aria-label={`Call ${c!.name}`} title="Call"><Icon name="phone" size={16} /></a>
                                <a className="xcdwbtn hide-s" href={waHref(waOf(c!))} target="_blank" rel="noopener noreferrer" aria-label={`WhatsApp ${c!.name}`} title="WhatsApp"><Icon name="chat" size={16} /></a>
                                {total > 1 && (
                                    <span className="xcdwnav">
                                        <button className="xcdwbtn" onClick={onPrev} aria-label="Previous client" title="Previous (←)"><Icon name="left" size={16} /></button>
                                        <span className="xcdwpos">{index + 1}/{total}</span>
                                        <button className="xcdwbtn" onClick={onNext} aria-label="Next client" title="Next (→)"><Icon name="right" size={16} /></button>
                                    </span>
                                )}
                            </>
                        )}
                        <button className="xcdwbtn" onClick={editing ? leaveEdit : onClose} aria-label="Close" title="Close (Esc)">
                            <Icon name="x" size={16} />
                        </button>
                    </div>
                </header>

                <div className="xcdwbody" ref={body}>
                    {editing ? (
                        <ClientForm
                            key={c?.id ?? 'new'}
                            variant="panel"
                            initial={c ?? undefined}
                            cancelRef={cancelRef}
                            onSaved={(id) => (c ? undefined : onCreated(id))}
                            onClose={() => {
                                cancelRef.current = null;
                                if (c) setMode('view');
                                else onClose();
                            }}
                        />
                    ) : (
                        <div className="xcdwview">
                            <ClientDetail c={c!} act={act} actions={false} />
                        </div>
                    )}
                </div>

                {!editing && (
                    <footer className="xcdwfoot">
                        <button className="btn primary" onClick={() => setMode('edit')}>
                            <Icon name="edit" size={15} /> Edit details
                        </button>
                        <button className="btn" onClick={act.book}>
                            <Icon name="plus" size={15} /> <span className="hide-xs">Schedule </span>session
                        </button>
                        <span className="xcdwmorewrap">
                            <button className="btn" aria-expanded={more} aria-haspopup="menu" onClick={() => setMore((m) => !m)}>
                                <Icon name="more" size={15} /> More
                            </button>
                            {more && (
                                <>
                                    <span className="xcdwmenuback" onMouseDown={() => setMore(false)} />
                                    <div className="xcdwmenu" role="menu">
                                        <button role="menuitem" onClick={run(act.program)}><Icon name="dumbbell" size={15} /> Exercises ({(c!.program ?? []).length})</button>
                                        <button role="menuitem" onClick={run(act.rules)}><Icon name="trendup" size={15} /> Progression</button>
                                        <button role="menuitem" onClick={run(act.login)}><Icon name="lock" size={15} /> {c!.login ? 'Sign-in and password' : 'Create a sign-in'}</button>
                                        <button role="menuitem" onClick={run(act.link)}><Icon name="link" size={15} /> {partner ? 'Linked client' : 'Link a partner'}</button>
                                        <button role="menuitem" onClick={run(act.schedulePdf)}><Icon name="send" size={15} /> Send schedule PDF</button>
                                        <button role="menuitem" onClick={run(act.analytics)}><Icon name="chart" size={15} /> Analytics</button>
                                        <hr />
                                        <button role="menuitem" className="danger" onClick={run(act.remove)}><Icon name="trash" size={15} /> Remove client</button>
                                    </div>
                                </>
                            )}
                        </span>
                    </footer>
                )}
            </aside>
        </div>,
        document.body,
    );
};

export const drawerCss = `
@keyframes cdwIn{from{transform:translateX(40px);opacity:0}to{transform:none;opacity:1}}
@keyframes cdwUp{from{transform:translateY(30px);opacity:0}to{transform:none;opacity:1}}
@keyframes cdwFade{from{opacity:0}to{opacity:1}}
.xcdwback{position:fixed;inset:0;z-index:45;background:rgba(15,18,22,.5);animation:cdwFade .15s;display:flex;justify-content:flex-end}
.xcdw{position:relative;width:min(800px,100vw);height:100%;max-height:100dvh;display:flex;flex-direction:column;background:var(--bg,#F7F5F0);box-shadow:-20px 0 60px rgba(0,0,0,.25);animation:cdwIn .22s cubic-bezier(.2,.8,.2,1);outline:none;min-width:0}
.xcdwhead{flex:none;display:flex;gap:14px;align-items:flex-start;padding:16px 18px 14px;background:var(--surface,#fff);border-bottom:1px solid var(--line);min-width:0}
.xcdw.editing .xcdwhead{align-items:center}
.xcdwwho{flex:1;min-width:0;display:flex;flex-direction:column;gap:3px}
.xcdwwho h2{margin:0;font-size:21px;line-height:1.2;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.xcdwkick{font-size:11.5px;font-weight:700;letter-spacing:.06em;text-transform:uppercase;color:var(--energy,#C2410C)}
.xcdwmeta{font-size:13.5px;color:var(--muted);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.xcdwtags{display:flex;flex-wrap:wrap;gap:5px;margin-top:5px;align-items:center}
.xcdwtags .flag{display:inline-flex;align-items:center;height:22px;line-height:1}
.xcdwtools{display:flex;gap:6px;align-items:center;flex:none}
.xcdwnav{display:inline-flex;gap:4px;align-items:center;margin-left:4px;padding-left:8px;border-left:1px solid var(--line2)}
.xcdwpos{font-size:12.5px;color:var(--muted);font-variant-numeric:tabular-nums;min-width:30px;text-align:center}
.xcdwbtn{width:36px;height:36px;border-radius:10px;border:1px solid var(--line);background:var(--surface,#fff);color:inherit;display:grid;place-items:center;cursor:pointer;text-decoration:none;flex:none}
.xcdwbtn:hover{border-color:var(--accent);color:var(--accent)}
.xcdwbody{flex:1;min-height:0;overflow-y:auto;overflow-x:hidden;overscroll-behavior:contain;-webkit-overflow-scrolling:touch}
.xcdwview{padding:16px 18px 20px}
.xcdwfoot{flex:none;display:flex;gap:8px;align-items:center;padding:12px 18px calc(12px + env(safe-area-inset-bottom));background:var(--surface,#fff);border-top:1px solid var(--line)}
.xcdwmorewrap{position:relative;margin-left:auto}
.xcdwmenuback{position:fixed;inset:0;z-index:1}
.xcdwmenu{position:absolute;right:0;bottom:calc(100% + 8px);z-index:2;min-width:230px;padding:6px;border-radius:14px;background:var(--surface,#fff);border:1px solid var(--line);box-shadow:0 16px 40px rgba(0,0,0,.2);display:flex;flex-direction:column;animation:cdwUp .15s}
.xcdwmenu button{display:flex;gap:10px;align-items:center;width:100%;padding:10px 12px;border:0;border-radius:9px;background:none;font:inherit;font-size:14px;color:inherit;text-align:left;cursor:pointer}
.xcdwmenu button:hover{background:var(--line2)}
.xcdwmenu button.danger{color:var(--bad)}
.xcdwmenu hr{border:0;border-top:1px solid var(--line2);margin:4px 2px}
@media (max-width:640px){
 .xcdwback{align-items:stretch}
 .xcdw{width:100vw;box-shadow:none;animation:cdwUp .22s cubic-bezier(.2,.8,.2,1)}
 .xcdwhead{padding:calc(10px + env(safe-area-inset-top)) 12px 12px;gap:10px}
 .xcdwwho h2{font-size:18px}
 .xcdwmeta{font-size:12.5px;white-space:normal}
 .hide-s{display:none!important}
 .xcdwpos{display:none}
 .xcdwnav{padding-left:0;border-left:0;margin-left:0}
 .xcdwview{padding:12px}
 .xcdwfoot{padding:10px 12px calc(10px + env(safe-area-inset-bottom))}
 .xcdwfoot>.btn{flex:1;justify-content:center}
 .xcdwmorewrap{margin-left:0}
 .xcdwmenu{position:fixed;left:8px;right:8px;bottom:calc(70px + env(safe-area-inset-bottom));min-width:0}
}
@media (max-width:380px){.hide-xs{display:none}}
`;
