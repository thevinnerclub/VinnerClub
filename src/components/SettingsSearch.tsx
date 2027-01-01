// Search across every Settings tab (Navin and Amit): type a word, see each tab that has it and the matching
// cards and switches. Opening a result goes to its tab, scrolls to it and highlights the words on the page.
import { useEffect, useMemo, useRef, useState, type ReactNode, type RefObject } from 'react';
import { Icon } from '../ui';
import { SETTINGS_INDEX, type SettingEntry } from './settingsIndex';
import type { SettingsTab } from './Settings';

export interface TabInfo {
    id: SettingsTab;
    label: string;
    icon: string;
    sub: string;
}
export interface Hit {
    e: SettingEntry;
    score: number;
}

// Spelling people mix up: color/colour, e-mail/email, sign in/login
const norm = (t: string) =>
    t
        .toLowerCase()
        .normalize('NFKD')
        .replace(/[\u0300-\u036f]/g, '')
        .replace(/colou?r/g, 'colour')
        .replace(/e-mail/g, 'email')
        .replace(/log ?in|sign ?in/g, 'signin')
        .replace(/[^\p{L}\p{N}]+/gu, ' ')
        .trim();
export const tokensOf = (q: string) => norm(q).split(' ').filter((x) => x.length > 0);

const wordStart = (hay: string, tok: string) => hay.startsWith(tok) || hay.includes(` ${tok}`);

/** Every entry where all the words appear (tab names count too), best first. */
export const searchSettings = (q: string, tabs: TabInfo[]): Hit[] => {
    const toks = tokensOf(q);
    if (!toks.length) return [];
    const tabOf = new Map(tabs.map((t) => [t.id, t]));
    const out: Hit[] = [];
    for (const e of SETTINGS_INDEX) {
        const tab = tabOf.get(e.tab);
        if (!tab) continue; // not a tab this person has
        const title = norm(e.title);
        const rest = norm(`${e.sub} ${e.in} ${e.kw} ${tab.label}`);
        let score = 0;
        let ok = true;
        for (const tok of toks) {
            if (wordStart(title, tok)) score += 6;
            else if (title.includes(tok)) score += 4;
            else if (wordStart(rest, tok)) score += 2;
            else if (rest.includes(tok) && tok.length > 2) score += 1;
            else {
                ok = false;
                break;
            }
        }
        if (ok) out.push({ e, score: score + (e.in ? 0 : 1) });
    }
    return out.sort((a, b) => b.score - a.score);
};

/** Highlights the words in a piece of text. */
const Marked = ({ text, toks }: { text: string; toks: string[] }) => {
    if (!toks.length || !text) return <>{text}</>;
    const low = text.toLowerCase();
    const parts: ReactNode[] = [];
    let i = 0;
    const raw = toks.map((t) => t.replace('colour', 'colo').replace('signin', 'sign'));
    while (i < text.length) {
        let best = -1;
        let len = 0;
        for (const t of raw) {
            const at = low.indexOf(t, i);
            if (at >= 0 && (best < 0 || at < best)) {
                best = at;
                len = t.length;
            }
        }
        if (best < 0) break;
        if (best > i) parts.push(text.slice(i, best));
        parts.push(<mark key={best}>{text.slice(best, best + len)}</mark>);
        i = best + len;
    }
    if (i < text.length) parts.push(text.slice(i));
    return <>{parts}</>;
};

/** The search box over the settings. "/" or Ctrl/Cmd+K jumps to it. */
export const SettingsSearchBox = ({ q, setQ, onEnter, count }: { q: string; setQ: (v: string) => void; onEnter: () => void; count: number }) => {
    const ref = useRef<HTMLInputElement>(null);
    useEffect(() => {
        const f = (e: KeyboardEvent) => {
            const t = e.target as HTMLElement | null;
            const typing = !!t?.closest('input, textarea, select, [contenteditable="true"]');
            if ((e.key === 'k' && (e.metaKey || e.ctrlKey)) || (e.key === '/' && !typing)) {
                e.preventDefault();
                ref.current?.focus();
                ref.current?.select();
            }
        };
        window.addEventListener('keydown', f);
        return () => window.removeEventListener('keydown', f);
    }, []);
    return (
        <div className="setsearch" role="search">
            <Icon name="search" size={17} />
            <input
                ref={ref}
                value={q}
                onChange={(e) => setQ(e.target.value)}
                onKeyDown={(e) => {
                    if (e.key === 'Escape') setQ('');
                    else if (e.key === 'Enter') onEnter();
                }}
                placeholder="Search all settings: colours, backup, reminders, relay…"
                aria-label="Search all settings"
                autoComplete="off"
                spellCheck={false}
            />
            {q ? (
                <>
                    <span className="setsearchn num">{count ? `${count} found` : 'No match'}</span>
                    <button className="setsearchx" onClick={() => setQ('')} aria-label="Clear search">
                        <Icon name="x" size={14} />
                    </button>
                </>
            ) : (
                <kbd className="setsearchk">/</kbd>
            )}
        </div>
    );
};

/** Results: every tab that has the words, with its matching cards and switches. */
export const SettingsResults = ({ q, hits, tabs, onOpen }: { q: string; hits: Hit[]; tabs: TabInfo[]; onOpen: (tab: SettingsTab, title?: string) => void }) => {
    const toks = tokensOf(q);
    const [only, setOnly] = useState<SettingsTab | null>(null);
    const groups = useMemo(() => tabs.map((t) => ({ t, list: hits.filter((h) => h.e.tab === t.id) })).filter((g) => g.list.length), [hits, tabs]);
    useEffect(() => setOnly(null), [q]);
    if (!groups.length)
        return (
            <div className="setnores">
                <Icon name="search" size={28} />
                <b>Nothing in Settings matches “{q.trim()}”</b>
                <span>Try a shorter word, like “colour”, “email”, “backup” or “video”.</span>
            </div>
        );
    const shown = only ? groups.filter((g) => g.t.id === only) : groups;
    return (
        <div className="setres">
            <div className="setreschips" role="group" aria-label="Tabs with results">
                <button className={!only ? 'on' : ''} onClick={() => setOnly(null)}>
                    All tabs <i className="num">{hits.length}</i>
                </button>
                {groups.map((g) => (
                    <button key={g.t.id} className={only === g.t.id ? 'on' : ''} onClick={() => setOnly(only === g.t.id ? null : g.t.id)}>
                        <Icon name={g.t.icon} size={13} /> {g.t.label} <i className="num">{g.list.length}</i>
                    </button>
                ))}
            </div>
            {shown.map(({ t, list }) => (
                <section key={t.id} className="setresg">
                    <header>
                        <span className="setresic">
                            <Icon name={t.icon} size={16} />
                        </span>
                        <div>
                            <b>{t.label}</b>
                            <small>{t.sub}</small>
                        </div>
                        <button className="btn sm" onClick={() => onOpen(t.id)}>
                            Open tab <Icon name="right" size={13} />
                        </button>
                    </header>
                    <ul>
                        {list.map(({ e }) => (
                            <li key={`${e.tab}:${e.title}`}>
                                <button onClick={() => onOpen(e.tab, e.title)}>
                                    <span className="setrest">
                                        {e.in && (
                                            <small className="setresin">
                                                <Marked text={e.in} toks={toks} /> ›
                                            </small>
                                        )}
                                        <b>
                                            <Marked text={e.title} toks={toks} />
                                        </b>
                                        {e.sub && (
                                            <small>
                                                <Marked text={e.sub} toks={toks} />
                                            </small>
                                        )}
                                    </span>
                                    <Icon name="right" size={14} />
                                </button>
                            </li>
                        ))}
                    </ul>
                </section>
            ))}
        </div>
    );
};

type Highlights = { set: (k: string, v: unknown) => void; delete: (k: string) => void };
const highlights = (): Highlights | null => {
    const c = (globalThis as unknown as { CSS?: { highlights?: Highlights } }).CSS;
    const H = (globalThis as unknown as { Highlight?: new (...r: Range[]) => unknown }).Highlight;
    return c?.highlights && H ? c.highlights : null;
};

/** Marks the searched words on the open tab (without changing the page), and scrolls to one setting. */
export const useSettingFocus = (root: RefObject<HTMLElement | null>, q: string, target: string | null, tabKey: string) => {
    const [here, setHere] = useState(0);
    useEffect(() => {
        const hl = highlights();
        const H = (globalThis as unknown as { Highlight?: new (...r: Range[]) => unknown }).Highlight;
        const toks = tokensOf(q).map((t) => t.replace('colour', 'colo').replace('signin', 'sign'));
        let timer = 0;
        const paint = () => {
            const el = root.current;
            if (!el) return;
            const ranges: Range[] = [];
            if (toks.length) {
                const walk = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
                for (let n = walk.nextNode(); n; n = walk.nextNode()) {
                    const txt = (n.nodeValue ?? '').toLowerCase();
                    if (!txt.trim() || (n.parentElement && n.parentElement.closest('script,style,.setfocusbar'))) continue;
                    for (const t of toks) {
                        if (t.length < 2) continue;
                        let at = txt.indexOf(t);
                        while (at >= 0 && ranges.length < 400) {
                            const r = document.createRange();
                            r.setStart(n, at);
                            r.setEnd(n, at + t.length);
                            ranges.push(r);
                            at = txt.indexOf(t, at + t.length);
                        }
                    }
                }
            }
            setHere(ranges.length);
            if (hl && H) {
                if (ranges.length) hl.set('vinner-setfind', new H(...ranges));
                else hl.delete('vinner-setfind');
            }
        };
        // The tab's content may still be loading: paint a few times, and again when it changes
        paint();
        const mo = new MutationObserver(() => {
            window.clearTimeout(timer);
            timer = window.setTimeout(paint, 120);
        });
        if (root.current) mo.observe(root.current, { childList: true, subtree: true, characterData: true });
        return () => {
            mo.disconnect();
            window.clearTimeout(timer);
            highlights()?.delete('vinner-setfind');
        };
    }, [q, tabKey, root]);

    // Scroll to the chosen setting and flash it
    useEffect(() => {
        if (!target) return;
        const want = target.toLowerCase();
        let tries = 0;
        let t = 0;
        const find = () => {
            const el = root.current;
            if (!el) return;
            const cands = [...el.querySelectorAll<HTMLElement>('h2,h3,h4,b,strong,label,legend,span,small')];
            const own = (x: HTMLElement) => (x.textContent ?? '').trim().toLowerCase();
            const hit = cands.find((x) => own(x) === want) ?? cands.find((x) => own(x).startsWith(want) && own(x).length < want.length + 40);
            if (!hit) {
                if (++tries < 25) t = window.setTimeout(find, 120);
                return;
            }
            const box = hit.closest<HTMLElement>('.setrow, .xsrow, label, .setsec, .xscard, section, .card') ?? hit;
            box.scrollIntoView({ behavior: 'smooth', block: 'center' });
            box.classList.remove('sethit');
            void box.offsetWidth;
            box.classList.add('sethit');
            window.setTimeout(() => box.classList.remove('sethit'), 2400);
        };
        t = window.setTimeout(find, 60);
        return () => window.clearTimeout(t);
    }, [target, tabKey, root]);
    return here;
};

export const settingsSearchCss = `
.setsearch{position:relative;display:flex;align-items:center;gap:10px;margin:0 0 16px;padding:0 12px 0 14px;height:48px;border-radius:14px;background:var(--surface);border:1px solid var(--line);box-shadow:0 4px 16px rgba(10,14,30,.05);color:var(--muted);transition:border-color .15s,box-shadow .15s}
.setsearch:focus-within{border-color:var(--accent);box-shadow:0 0 0 3px color-mix(in srgb,var(--accent) 18%,transparent)}
.setsearch input{flex:1;min-width:0;height:100%;border:0;outline:0;background:none;font:inherit;font-size:15px;color:var(--ink)}
.setsearchn{font-size:12.5px;font-weight:700;white-space:nowrap}
.setsearchx{width:28px;height:28px;display:grid;place-items:center;border:0;border-radius:50%;background:var(--line2);color:var(--ink);cursor:pointer}
.setsearchk{font:inherit;font-size:12px;font-weight:700;padding:1px 7px;border-radius:6px;border:1px solid var(--line);color:var(--muted)}
.setnav button .setnavn{margin-left:auto;min-width:20px;height:20px;padding:0 6px;border-radius:10px;display:grid;place-items:center;font-size:11.5px;font-weight:800;background:var(--accent);color:#fff}
.setnav.searching button.none{opacity:.45}
.setres{display:flex;flex-direction:column;gap:14px}
.setreschips{display:flex;gap:6px;flex-wrap:wrap}
.setreschips button{display:inline-flex;align-items:center;gap:6px;padding:6px 11px;border:1px solid var(--line);border-radius:99px;background:var(--surface);color:var(--ink);font:inherit;font-size:13px;font-weight:600;cursor:pointer}
.setreschips button.on{border-color:var(--accent);background:color-mix(in srgb,var(--accent) 10%,transparent);color:var(--accent)}
.setreschips i{font-style:normal;font-size:11.5px;font-weight:800;color:var(--muted)}
.setresg{border:1px solid var(--line);border-radius:16px;background:var(--surface);overflow:hidden}
.setresg>header{display:flex;align-items:center;gap:12px;padding:12px 14px;background:color-mix(in srgb,var(--line2) 55%,transparent);border-bottom:1px solid var(--line2)}
.setresg>header>div{flex:1;min-width:0}
.setresg>header b{display:block;font-size:15px}
.setresg>header small{display:block;font-size:12.5px;color:var(--muted);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.setresic{width:34px;height:34px;flex:none;border-radius:10px;display:grid;place-items:center;background:color-mix(in srgb,var(--accent) 12%,transparent);color:var(--accent)}
.setresg ul{list-style:none;margin:0;padding:4px}
.setresg li button{display:flex;align-items:center;gap:10px;width:100%;padding:10px 12px;border:0;border-radius:10px;background:none;color:var(--ink);font:inherit;text-align:left;cursor:pointer}
.setresg li button:hover,.setresg li button:focus-visible{background:var(--line2)}
.setresg li button>svg{flex:none;color:var(--muted)}
.setrest{flex:1;min-width:0;display:flex;flex-direction:column;gap:2px}
.setrest b{font-size:14px}
.setrest small{font-size:12.5px;color:var(--muted);line-height:1.4}
.setrest small.setresin{font-size:11.5px;font-weight:700;letter-spacing:.02em}
.setres mark{background:color-mix(in srgb,var(--energy,#F59E0B) 30%,transparent);color:inherit;border-radius:3px;padding:0 1px}
.setnores{display:flex;flex-direction:column;align-items:center;gap:6px;padding:48px 16px;text-align:center;color:var(--muted);border:1px dashed var(--line);border-radius:16px}
.setnores b{color:var(--ink);font-size:15px}
.setfocusbar{display:flex;align-items:center;gap:10px;flex-wrap:wrap;margin:0 0 14px;padding:9px 12px;border-radius:12px;background:color-mix(in srgb,var(--accent) 9%,transparent);font-size:13.5px}
.setfocusbar>span{flex:1;min-width:0}
::highlight(vinner-setfind){background-color:rgba(245,158,11,.38);color:inherit}
@keyframes sethit{0%,60%{box-shadow:0 0 0 3px color-mix(in srgb,var(--accent) 55%,transparent);background-color:color-mix(in srgb,var(--accent) 8%,transparent)}100%{box-shadow:0 0 0 0 transparent}}
.sethit{animation:sethit 2.4s ease-out;border-radius:12px}
@media (max-width:760px){.setsearch{height:44px;margin-bottom:12px}.setsearchk{display:none}.setresg>header small{display:none}}
`;
