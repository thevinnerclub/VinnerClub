// Private chat between Navin and one client during a live session. Messages go only to the other person
// in this trainer + client call room; other clients in the class never see them.
import { useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent } from 'react';
import { useNow } from '../store';
import { Icon } from '../ui';
import { useCalls, type ChatMsg } from './CallProvider';

const QUICK = {
    client: ["Can't hear you", 'Can you repeat that?', 'Too heavy', 'Need a short break', 'Done ✓'],
    trainer: ['Great form! 💪', 'Slow it down', 'Last set, push!', 'Take 60 s rest', 'Check your posture'],
};
const hm = (t: number) => new Date(t).toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit' });

const Tick = ({ m }: { m: ChatMsg }) =>
    m.status === 'delivered' ? (
        <span className="ctick ok" aria-label="Received">
            ✓✓
        </span>
    ) : m.status === 'sent' ? (
        <span className="ctick" aria-label="Sent">
            ✓
        </span>
    ) : (
        <span className="ctick wait" aria-label="Waiting to send">
            <Icon name="clock" size={11} />
        </span>
    );

export const ChatPanel = ({
    room,
    other,
    as,
    connected,
    onClose,
    dark = false,
    autoFocus = false,
}: {
    room: string;
    /** The other person's first name. */
    other: string;
    as: 'trainer' | 'client';
    connected: boolean;
    onClose?: () => void;
    dark?: boolean;
    autoFocus?: boolean;
}) => {
    const calls = useCalls();
    useNow(1000);
    const [text, setText] = useState('');
    const listRef = useRef<HTMLDivElement>(null);
    const inputRef = useRef<HTMLInputElement>(null);
    const msgs = calls.chatFor(room);
    const typing = calls.isTyping(room);

    useEffect(() => {
        calls.setChatOpen(room, true);
        return () => calls.setChatOpen(room, false);
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [room]);
    useEffect(() => {
        if (autoFocus && window.matchMedia?.('(hover: hover)').matches) inputRef.current?.focus();
    }, [autoFocus]);
    // Mark new messages read while the chat is on screen
    const unread = calls.chatUnread(room);
    useEffect(() => {
        if (unread) calls.setChatOpen(room, true);
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [unread, room]);
    useLayoutEffect(() => {
        const el = listRef.current;
        if (el) el.scrollTop = el.scrollHeight;
    }, [msgs.length, typing]);

    const send = (t = text) => {
        if (!t.trim()) return;
        calls.sendChat(room, t);
        setText('');
        inputRef.current?.focus();
    };
    const onKey = (e: KeyboardEvent<HTMLInputElement>) => {
        if (e.key === 'Enter' && !e.shiftKey) {
            e.preventDefault();
            send();
        } else if (e.key === 'Escape' && onClose) onClose();
    };

    return (
        <section className={`chat${dark ? ' dark' : ''}`} aria-label={`Private chat with ${other}`}>
            <div className="chathead">
                <span className="chatlock" aria-hidden>
                    <Icon name="lock" size={14} />
                </span>
                <div style={{ minWidth: 0, flex: 1 }}>
                    <b>Private chat with {other}</b>
                    <small>Only you and {other} can see this</small>
                </div>
                {onClose && (
                    <button className="chatx" aria-label="Close chat" onClick={onClose}>
                        <Icon name="x" size={16} />
                    </button>
                )}
            </div>
            <div className="chatlist" ref={listRef} role="log" aria-live="polite">
                {!msgs.length && (
                    <div className="chatempty">
                        <Icon name="chat" size={22} />
                        <span>{as === 'client' ? `Ask ${other} anything without interrupting the class.` : `Send ${other} a quick cue. No one else in the class sees it.`}</span>
                    </div>
                )}
                {msgs.map((m, i) => {
                    const prev = msgs[i - 1];
                    const gap = !prev || prev.mine !== m.mine || m.at - prev.at > 120000;
                    return (
                        <div key={m.id} className={`cmsg${m.mine ? ' mine' : ''}${gap ? ' gap' : ''}`}>
                            <div className="cbub">{m.text}</div>
                            {(gap || i === msgs.length - 1) && (
                                <div className="cmeta">
                                    {hm(m.at)}
                                    {m.mine && <Tick m={m} />}
                                </div>
                            )}
                        </div>
                    );
                })}
                {typing && (
                    <div className="cmsg gap">
                        <div className="cbub ctyping" aria-label={`${other} is typing`}>
                            <i />
                            <i />
                            <i />
                        </div>
                    </div>
                )}
            </div>
            {!connected && <div className="chatnote">{other} isn't connected right now. Messages send when they join.</div>}
            <div className="chatquick" role="group" aria-label="Quick messages">
                {QUICK[as].map((q) => (
                    <button key={q} type="button" className="chatchip" onClick={() => send(q)}>
                        {q}
                    </button>
                ))}
            </div>
            <div className="chatin">
                <input
                    ref={inputRef}
                    value={text}
                    maxLength={500}
                    placeholder={`Message ${other}`}
                    aria-label={`Message ${other}`}
                    enterKeyHint="send"
                    onChange={(e) => {
                        setText(e.target.value);
                        if (e.target.value) calls.sendTyping(room);
                    }}
                    onKeyDown={onKey}
                />
                <button className="chatsend" aria-label="Send" disabled={!text.trim()} onClick={() => send()}>
                    <Icon name="send" size={18} />
                </button>
            </div>
        </section>
    );
};

export const chatCss = `
.chat{display:flex;flex-direction:column;min-height:0;background:var(--surface);color:var(--ink);border:1px solid var(--line2);border-radius:14px;overflow:hidden}
.chathead{display:flex;align-items:center;gap:9px;padding:10px 12px;border-bottom:1px solid var(--line2)}
.chathead b{display:block;font-size:13.5px}
.chathead small{display:block;font-size:11.5px;color:var(--muted)}
.chatlock{flex:none;width:28px;height:28px;border-radius:9px;display:inline-flex;align-items:center;justify-content:center;background:var(--accent-tint);color:var(--accent)}
.chatx{flex:none;width:30px;height:30px;border-radius:50%;border:0;background:var(--line2);color:inherit;display:inline-flex;align-items:center;justify-content:center;cursor:pointer}
.chatlist{flex:1;min-height:120px;max-height:260px;overflow-y:auto;overscroll-behavior:contain;padding:10px 12px;display:flex;flex-direction:column;gap:2px}
.chatempty{margin:auto;display:flex;flex-direction:column;align-items:center;gap:6px;text-align:center;color:var(--muted);font-size:12.5px;padding:10px}
.chatempty svg{color:var(--accent)}
.cmsg{display:flex;flex-direction:column;align-items:flex-start;max-width:85%;animation:cIn .2s ease-out}
.cmsg.mine{align-self:flex-end;align-items:flex-end}
.cmsg.gap{margin-top:6px}
@keyframes cIn{from{opacity:0;transform:translateY(6px)}to{opacity:1;transform:none}}
.cbub{padding:7px 11px;border-radius:14px 14px 14px 4px;background:var(--line2);font-size:13.5px;line-height:1.35;white-space:pre-wrap;overflow-wrap:anywhere}
.cmsg.mine .cbub{border-radius:14px 14px 4px 14px;background:var(--accent);color:#fff}
.cmeta{display:flex;align-items:center;gap:4px;font-size:10.5px;color:var(--muted);margin:2px 4px 0}
.ctick{font-size:10.5px;letter-spacing:-2px;color:var(--muted)}
.ctick.ok{color:var(--good)}
.ctick.wait{display:inline-flex;letter-spacing:0}
.ctyping{display:inline-flex;gap:3px;padding:10px 12px}
.ctyping i{width:6px;height:6px;border-radius:50%;background:var(--muted);animation:cDot 1.2s infinite}
.ctyping i:nth-child(2){animation-delay:.15s}.ctyping i:nth-child(3){animation-delay:.3s}
@keyframes cDot{0%,60%,100%{opacity:.3;transform:none}30%{opacity:1;transform:translateY(-3px)}}
.chatnote{font-size:12px;color:var(--warn);background:var(--warn-soft);padding:6px 12px}
.chatquick{display:flex;gap:6px;overflow-x:auto;scrollbar-width:none;padding:8px 10px 0}
.chatquick::-webkit-scrollbar{display:none}
.chatchip{flex:none;height:28px;padding:0 10px;border-radius:999px;border:1px solid var(--line);background:transparent;color:inherit;font:inherit;font-size:12.5px;cursor:pointer;white-space:nowrap}
.chatchip:hover{border-color:var(--accent);color:var(--accent)}
.chatin{display:flex;gap:6px;padding:8px 10px 10px}
.chatin input{flex:1;min-width:0;height:38px;padding:0 12px;border-radius:999px;border:1px solid var(--line);background:var(--bg);color:inherit;font:inherit;font-size:14px;outline:none}
.chatin input:focus{border-color:var(--accent);box-shadow:0 0 0 2px rgba(var(--accent-rgb),.2)}
.chatsend{flex:none;width:38px;height:38px;border-radius:50%;border:0;background:var(--accent);color:#fff;display:inline-flex;align-items:center;justify-content:center;cursor:pointer;transition:transform .1s,opacity .15s}
.chatsend:disabled{opacity:.4;cursor:default}
.chatsend:not(:disabled):active{transform:scale(.9)}
/* Dark version, on the client's call screen */
.chat.dark{background:#1C2228;color:#E6EDF3;border-color:rgba(255,255,255,.08)}
.chat.dark .chathead,.chat.dark .chatin{border-color:rgba(255,255,255,.08)}
.chat.dark .chathead small,.chat.dark .cmeta,.chat.dark .chatempty{color:#9DA7B1}
.chat.dark .chatlock{background:rgba(var(--energy-rgb),.16);color:var(--energy)}
.chat.dark .chatx{background:#2F363D}
.chat.dark .cbub{background:#2F363D}
.chat.dark .chatchip{border-color:rgba(255,255,255,.16)}
.chat.dark .chatin input{background:#14181C;border-color:rgba(255,255,255,.14)}
.chat.dark .chatnote{background:#3A2F12;color:#FCE7B2}
/* Panel on Navin's control room */
.panelsec .chat{margin-top:6px}
/* Drawer on the client's call screen */
.chatdrawer{position:absolute;z-index:6;right:14px;top:64px;bottom:96px;width:min(360px,calc(100% - 28px));display:flex;flex-direction:column;animation:cDrawer .22s cubic-bezier(.2,.8,.2,1)}
.chatdrawer .chat{flex:1;box-shadow:0 18px 44px -12px rgba(0,0,0,.6)}
.chatdrawer .chatlist{max-height:none}
@keyframes cDrawer{from{opacity:0;transform:translateX(20px)}to{opacity:1;transform:none}}
.chatpeek{position:absolute;z-index:5;left:50%;bottom:104px;transform:translateX(-50%);max-width:min(420px,calc(100% - 28px));display:flex;align-items:center;gap:8px;padding:9px 14px;border:0;border-radius:16px;background:#fff;color:#1F2328;font:inherit;font-size:14px;text-align:left;cursor:pointer;box-shadow:0 14px 34px -8px rgba(0,0,0,.55);animation:cPeek .25s cubic-bezier(.2,.9,.3,1.3)}
.chatpeek b{flex:none}
.chatpeek span{min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
@keyframes cPeek{from{opacity:0;transform:translate(-50%,10px) scale(.96)}to{opacity:1;transform:translateX(-50%)}}
.callbtn{position:relative}
.callbadge{position:absolute;top:-2px;right:-2px;min-width:18px;height:18px;padding:0 5px;border-radius:9px;background:var(--energy);color:#14181C;font-size:11px;font-weight:800;line-height:18px;text-align:center;border:2px solid #14181C;box-sizing:content-box}
.vchip.chat{background:var(--accent);color:#fff}
@media (max-width:640px){
 .chatdrawer{left:0;right:0;top:auto;bottom:0;width:auto;height:min(72dvh,560px);animation:cSheet .26s cubic-bezier(.2,.8,.2,1)}
 .chatdrawer .chat{border-radius:20px 20px 0 0;padding-bottom:env(safe-area-inset-bottom)}
 .chatin input{font-size:16px;height:42px}
 .chatsend{width:42px;height:42px}
 .chatpeek{bottom:96px}
}
@keyframes cSheet{from{transform:translateY(100%)}to{transform:none}}
`;
