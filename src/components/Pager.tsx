// Short pages instead of endless lists: "1–8 of 64" with previous/next and page numbers.
import { useEffect, useState, type RefObject } from 'react';
import { Icon } from '../ui';

export interface Paged<T> {
    page: number;
    pages: number;
    size: number;
    total: number;
    items: T[];
    setPage: (n: number) => void;
}

/** Splits a list into pages; goes back to page 1 whenever resetKey changes (for example a filter). */
export const usePager = <T,>(all: T[], size: number, resetKey = ''): Paged<T> => {
    const [page, setPage] = useState(0);
    useEffect(() => setPage(0), [resetKey]);
    const pages = Math.max(1, Math.ceil(all.length / size));
    const p = Math.min(page, pages - 1);
    return { page: p, pages, size, total: all.length, items: all.slice(p * size, p * size + size), setPage };
};

/** Page numbers to show: all of them when few, else first, last and the ones around the current page. */
const pageList = (page: number, pages: number): Array<number | '…'> => {
    if (pages <= 7) return Array.from({ length: pages }, (_, i) => i);
    const set = new Set([0, pages - 1, page - 1, page, page + 1].filter((n) => n >= 0 && n < pages));
    if (page <= 2) [1, 2, 3].forEach((n) => set.add(n));
    if (page >= pages - 3) [pages - 4, pages - 3, pages - 2].forEach((n) => set.add(n));
    const nums = [...set].sort((a, b) => a - b);
    const out: Array<number | '…'> = [];
    nums.forEach((n, i) => {
        if (i && n - nums[i - 1] > 1) out.push('…');
        out.push(n);
    });
    return out;
};

export const Pager = <T,>({ pager, noun, anchor }: { pager: Paged<T>; noun: string; anchor?: RefObject<HTMLElement | null> }) => {
    const { page, pages, size, total, setPage } = pager;
    if (!total) return null;
    if (total <= size)
        return (
            <div className="pager">
                <span className="pginfo">
                    {total} {noun}
                </span>
            </div>
        );
    const go = (n: number) => {
        setPage(n);
        // Keep the top of the list in view when the page above was scrolled past
        const el = anchor?.current;
        if (el && el.getBoundingClientRect().top < 64) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
    };
    return (
        <nav className="pager" aria-label={`Pages of ${noun}`}>
            <span className="pginfo">
                <b className="num">
                    {page * size + 1}–{Math.min(total, (page + 1) * size)}
                </b>{' '}
                of <b className="num">{total}</b> {noun}
            </span>
            <div className="pgbtns">
                <button className="pgb" disabled={page === 0} onClick={() => go(page - 1)} aria-label="Previous page">
                    <Icon name="left" size={15} />
                </button>
                {pageList(page, pages).map((n, i) =>
                    n === '…' ? (
                        <span key={`e${i}`} className="pgdots" aria-hidden>
                            …
                        </span>
                    ) : (
                        <button key={n} className="pgb num pgnum" aria-current={n === page ? 'page' : undefined} aria-label={`Page ${n + 1}`} onClick={() => go(n)}>
                            {n + 1}
                        </button>
                    ),
                )}
                <span className="pgmobile num" aria-hidden>
                    {page + 1} / {pages}
                </span>
                <button className="pgb" disabled={page >= pages - 1} onClick={() => go(page + 1)} aria-label="Next page">
                    <Icon name="right" size={15} />
                </button>
            </div>
        </nav>
    );
};
