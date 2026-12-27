// The clients list: one tidy row per client (a card on phones), linked clients grouped together, sortable.
import type { Client } from '../data';
import { relationLabel } from '../data';
import { genderLabel } from '../fun/clientLook';
import { daysAgo, nextSessionFor, statsFor } from '../metrics';
import { useStore } from '../store';
import { Avatar, fmtDay, fmtTime, Icon, inr } from '../ui';
import { linkedTo } from './ClientLink';
import { StreakMini } from './Streak';

export type SortKey = 'default' | 'name' | 'attendance' | 'next' | 'fee';
export const SORTS: Array<[SortKey, string]> = [
    ['default', 'Default order'],
    ['name', 'Name'],
    ['attendance', 'Lowest attendance'],
    ['next', 'Next session'],
    ['fee', 'Highest fee'],
];
const tone = (r: number) => (r >= 80 ? 'good' : r >= 60 ? 'warn' : 'bad');

export const ClientList = ({
    groups,
    flagsFor,
    flagLabel,
    selected,
    onOpen,
    sort,
    setSort,
    emptyText,
}: {
    groups: Client[][];
    flagsFor: (id: string) => string[];
    flagLabel: Record<string, string>;
    selected: string | null;
    onOpen: (id: string) => void;
    sort: SortKey;
    setSort: (s: SortKey) => void;
    emptyText: string;
}) => {
    const { state } = useStore();
    const info = (c: Client) => {
        const st = statsFor(state.sessions.filter((s) => s.clientId === c.id), daysAgo(30));
        const nx = nextSessionFor(state, c.id);
        return { st, nx };
    };
    const cache = new Map(groups.flat().map((c) => [c.id, info(c)]));
    const key = (c: Client): number | string => {
        const x = cache.get(c.id)!;
        if (sort === 'name') return c.name.toLowerCase();
        if (sort === 'attendance') return x.st.booked ? x.st.rate : 101;
        if (sort === 'next') return x.nx ? (x.nx.status === 'live' ? 0 : new Date(x.nx.start).getTime()) : Number.MAX_SAFE_INTEGER;
        if (sort === 'fee') return -(c.monthlyFee || 0);
        return 0;
    };
    const best = (g: Client[]) => g.map(key).sort((a, b) => (a < b ? -1 : a > b ? 1 : 0))[0];
    const ordered = sort === 'default' ? groups : [...groups].sort((a, b) => { const x = best(a); const y = best(b); return x < y ? -1 : x > y ? 1 : 0; });
    const head = (k: SortKey, label: string) => (
        <button className={`clh${sort === k ? ' on' : ''}`} onClick={() => setSort(sort === k ? 'default' : k)} aria-pressed={sort === k}>
            {label}
            {sort === k && <Icon name="right" size={11} />}
        </button>
    );

    const Row = ({ c }: { c: Client }) => {
        const { st, nx } = cache.get(c.id)!;
        const fl = flagsFor(c.id);
        const partner = linkedTo(state, c);
        return (
            <div
                className={`clrow${selected === c.id ? ' sel' : ''}`}
                role="button"
                tabIndex={0}
                id={`client-${c.id}`}
                aria-label={`Open ${c.name}`}
                onClick={() => onOpen(c.id)}
                onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && (e.preventDefault(), onOpen(c.id))}
            >
                <div className="clwho">
                    <Avatar name={c.name} size={40} preview />
                    <div className="clname">
                        <b>
                            {c.name}
                            {partner && (
                                <span className="cllink" title={`${relationLabel(c.link?.relation)} of ${partner.name}`}>
                                    <Icon name="link" size={10} /> {partner.name.split(' ')[0]}
                                </span>
                            )}
                        </b>
                        <span className="clmeta">
                            {c.gender && c.gender !== 'unspecified' ? `${genderLabel(c.gender)} · ` : ''}
                            {c.level}
                            <StreakMini clientId={c.id} />
                        </span>
                        {fl.length > 0 && (
                            <span className="clflags">
                                {fl.map((f) => (
                                    <span key={f} className={`flag ${f}`}>{flagLabel[f]}</span>
                                ))}
                            </span>
                        )}
                    </div>
                </div>
                <div className="clcell clplan">
                    <span className="cll">Plan</span>
                    <b>{inr(c.monthlyFee)}<small>/mo</small></b>
                    <span className="clsub">{c.plan}</span>
                </div>
                <div className={`clcell clatt t-${st.booked ? tone(st.rate) : 'none'}`}>
                    <span className="cll">Attendance</span>
                    <b>{st.booked ? `${st.rate}%` : '–'}</b>
                    <i className="clbar"><i style={{ width: `${st.booked ? st.rate : 0}%` }} /></i>
                    <span className="clsub">{st.booked ? `${st.attended} of ${st.booked} · 30 days` : 'No sessions yet'}</span>
                </div>
                <div className={`clcell clnext${!nx ? ' none' : nx.status === 'live' ? ' live' : ''}`}>
                    <span className="cll">Next</span>
                    {nx ? (
                        nx.status === 'live' ? (
                            <b><span className="livedot" /> Live now</b>
                        ) : (
                            <>
                                <b>{fmtDay(nx.start)}</b>
                                <span className="clsub">{fmtTime(nx.start)}</span>
                            </>
                        )
                    ) : (
                        <b>Not booked</b>
                    )}
                </div>
                <span className="clgo" aria-hidden>
                    <Icon name="right" size={16} />
                </span>
            </div>
        );
    };

    return (
        <div className="cl">
            <div className="clhead">
                {head('name', 'Client')}
                {head('fee', 'Plan')}
                {head('attendance', 'Attendance')}
                {head('next', 'Next session')}
                <span />
            </div>
            {ordered.map((g) =>
                g.length > 1 ? (
                    <div key={`g-${g[0].id}`} className="clgroup">
                        <div className="clgrouphead">
                            <Icon name="link" size={13} />
                            <b>{g.map((x) => x.name.split(' ')[0]).join(' & ')}</b>
                            <span>
                                {relationLabel(g[0].link?.relation)}
                                {g[0].link?.billTogether ? ' · one invoice' : ''} · {inr(g.reduce((a, x) => a + (x.monthlyFee || 0), 0))}/mo together
                            </span>
                        </div>
                        {g.map((c) => <Row key={c.id} c={c} />)}
                    </div>
                ) : (
                    <Row key={g[0].id} c={g[0]} />
                ),
            )}
            {!groups.length && (
                <div className="clempty">
                    <Icon name="users" size={26} />
                    <b>{emptyText}</b>
                </div>
            )}
        </div>
    );
};

export const clientListCss = `
.cl{display:flex;flex-direction:column;gap:8px}
.clhead,.clrow{display:grid;grid-template-columns:minmax(220px,2.3fr) minmax(120px,1fr) minmax(140px,1.15fr) minmax(120px,1fr) 22px;gap:14px;align-items:center}
.clhead{padding:0 16px;font-size:12px;font-weight:700;letter-spacing:.04em;text-transform:uppercase;color:var(--muted)}
.clh{border:0;background:none;padding:4px 0;font:inherit;color:inherit;text-align:left;cursor:pointer;display:inline-flex;gap:4px;align-items:center;width:fit-content;letter-spacing:inherit;text-transform:inherit}
.clh:hover,.clh.on{color:var(--ink,#1F2328)}
.clh.on svg{transform:rotate(90deg)}
.clrow{position:relative;padding:12px 16px;border-radius:14px;background:var(--surface,#fff);border:1px solid var(--line);cursor:pointer;transition:border-color .15s,box-shadow .15s,transform .15s;outline:none;min-width:0}
.clrow:hover{border-color:color-mix(in srgb,var(--accent) 45%,var(--line));box-shadow:0 6px 18px rgba(20,24,28,.07);transform:translateY(-1px)}
.clrow:focus-visible{box-shadow:0 0 0 3px rgba(var(--accent-rgb,31,111,235),.3)}
.clrow.sel{border-color:var(--accent);box-shadow:inset 3px 0 0 var(--accent)}
.clwho{display:flex;gap:12px;align-items:center;min-width:0}
.clname{display:flex;flex-direction:column;gap:2px;min-width:0}
.clname b{font-size:15px;display:flex;align-items:center;gap:6px;flex-wrap:wrap}
.cllink{display:inline-flex;align-items:center;gap:3px;font-size:11.5px;font-weight:700;padding:1px 7px;border-radius:99px;background:rgba(var(--energy-rgb,194,65,12),.1);color:var(--energy,#C2410C)}
.clmeta{font-size:12.5px;color:var(--muted);display:flex;align-items:center;gap:6px;flex-wrap:wrap}
.clflags{display:flex;flex-wrap:wrap;gap:4px;margin-top:3px}
.clflags .flag{display:inline-flex;align-items:center;height:20px;line-height:1}
.clcell{display:flex;flex-direction:column;gap:2px;min-width:0}
.clcell b{font-size:14.5px;font-weight:700;display:flex;align-items:center;gap:6px;white-space:nowrap}
.clcell b small{font-size:11.5px;font-weight:500;color:var(--muted);margin-left:1px}
.clsub{font-size:12px;color:var(--muted);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.cll{display:none}
.clbar{display:block;height:5px;border-radius:9px;background:var(--line2);overflow:hidden;max-width:140px}
.clbar>i{display:block;height:100%;border-radius:9px;background:var(--muted)}
.clatt.t-good b{color:var(--good)}.clatt.t-good .clbar>i{background:var(--good)}
.clatt.t-warn b{color:#9A6700}.clatt.t-warn .clbar>i{background:#E3B341}
.clatt.t-bad b{color:var(--bad)}.clatt.t-bad .clbar>i{background:var(--bad)}
.clnext.none b{color:var(--muted);font-weight:500}
.clnext.live b{color:var(--good)}
.clgo{color:var(--muted);display:grid;place-items:center;transition:transform .15s}
.clrow:hover .clgo{transform:translateX(2px);color:var(--accent)}
.clgroup{display:flex;flex-direction:column;gap:6px;padding:8px;border-radius:18px;background:rgba(var(--energy-rgb,194,65,12),.05);border:1px dashed color-mix(in srgb,var(--energy,#C2410C) 45%,transparent)}
.clgrouphead{display:flex;gap:6px;align-items:center;flex-wrap:wrap;padding:2px 8px 0;font-size:13px;color:var(--energy,#C2410C)}
.clgrouphead span{color:var(--muted)}
.clempty{display:flex;flex-direction:column;align-items:center;gap:8px;padding:40px 16px;border:1px dashed var(--line);border-radius:16px;color:var(--muted);text-align:center}
.cltool{display:flex;gap:10px;align-items:center;flex-wrap:wrap;margin-bottom:10px}
.clsearch{position:relative;flex:1;min-width:220px;max-width:420px}
.clsearch svg{position:absolute;left:12px;top:50%;transform:translateY(-50%);color:var(--muted);pointer-events:none}
.clsearch input{width:100%;padding-left:36px!important;box-sizing:border-box}
.clsort{width:auto!important;min-width:150px}
.cltool .cltoolend{margin-left:auto;display:flex;gap:8px;align-items:center}
.clcount{font-size:13px;color:var(--muted);margin:2px 0 10px}
@media (max-width:980px){
 .clhead,.clrow{grid-template-columns:minmax(0,2fr) minmax(0,1fr) minmax(0,1fr) minmax(0,1fr) 18px;gap:10px}
}
@media (max-width:760px){
 .clhead{display:none}
 .clrow{grid-template-columns:repeat(3,minmax(0,1fr));grid-template-areas:"who who who" "plan att next";gap:12px 10px;padding:14px}
 .clrow:hover{transform:none}
 .clwho{grid-area:who;padding-right:22px}
 .clplan{grid-area:plan}.clatt{grid-area:att}.clnext{grid-area:next}
 .clcell{padding:8px 10px;border-radius:10px;background:var(--bg,#F7F5F0)}
 .clcell b{font-size:14px}
 .cll{display:block;font-size:10.5px;font-weight:700;letter-spacing:.05em;text-transform:uppercase;color:var(--muted)}
 .clbar{max-width:none}
 .clgo{position:absolute;right:12px;top:18px}
 .clsearch{max-width:none;min-width:0;flex-basis:100%}
 .cltool .cltoolend{margin-left:0;width:100%}
 .cltool .cltoolend>.btn{flex:1;justify-content:center}
 .clsort{flex:1;min-width:0}
}
@media (max-width:420px){
 .clrow{grid-template-areas:"who who who" "att att next" "plan plan plan"}
 .clplan{flex-direction:row;align-items:baseline;gap:8px;flex-wrap:wrap}
 .clplan .cll{display:none}
}
`;
