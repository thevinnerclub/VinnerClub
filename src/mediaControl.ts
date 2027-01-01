// Keeps pages with many exercise animations smooth:
// - while the page scrolls, nothing new starts and running animations pause (they resume ~200 ms after
//   scrolling stops); html gets .vinner-scrolling so hover effects don't fire under the moving pointer
// - one shared IntersectionObserver tells each animation whether it is on screen
// - at most a few animations play at once (fewer on phones); the rest show their still picture
import { useEffect, useRef, useState, useSyncExternalStore } from 'react';

// ---- scrolling ----
let scrolling = false;
let timer = 0;
const subs = new Set<() => void>();
const emit = () => subs.forEach((f) => f());
const onScroll = () => {
    if (!scrolling) {
        scrolling = true;
        document.documentElement.classList.add('vinner-scrolling');
        emit();
    }
    window.clearTimeout(timer);
    timer = window.setTimeout(() => {
        scrolling = false;
        document.documentElement.classList.remove('vinner-scrolling');
        emit();
    }, 200);
};
let listening = false;
const listen = () => {
    if (listening || typeof window === 'undefined') return;
    listening = true;
    // capture: also catches scrolling inside panels, sheets and windows
    document.addEventListener('scroll', onScroll, { capture: true, passive: true });
    window.addEventListener('wheel', onScroll, { passive: true });
    window.addEventListener('touchmove', onScroll, { passive: true });
};
export const isScrolling = () => scrolling;
export const useScrolling = () =>
    useSyncExternalStore(
        (f) => {
            listen();
            subs.add(f);
            return () => subs.delete(f);
        },
        () => scrolling,
        () => false,
    );

// ---- on screen ----
type Cb = (visible: boolean) => void;
const cbs = new WeakMap<Element, Cb>();
let io: IntersectionObserver | null = null;
const observer = () => {
    if (io || typeof IntersectionObserver === 'undefined') return io;
    io = new IntersectionObserver(
        (entries) => {
            for (const e of entries) cbs.get(e.target)?.(e.isIntersecting && e.intersectionRatio >= 0.35);
        },
        { threshold: [0, 0.35, 0.7] },
    );
    return io;
};
/** Whether the element is (mostly) on screen. Without IntersectionObserver: always true. */
export const useOnScreen = <T extends Element>() => {
    const ref = useRef<T | null>(null);
    const [on, setOn] = useState(typeof IntersectionObserver === 'undefined');
    useEffect(() => {
        const el = ref.current;
        const o = observer();
        if (!el || !o) return;
        cbs.set(el, setOn);
        o.observe(el);
        return () => {
            o.unobserve(el);
            cbs.delete(el);
        };
    }, []);
    return [ref, on] as const;
};

// ---- how many play at once ----
const phone = () => typeof window !== 'undefined' && typeof window.matchMedia === 'function' && window.matchMedia('(hover: none), (max-width: 760px)').matches;
const MAX = () => (phone() ? 3 : 6);
const playing = new Set<symbol>();
const waiting: Array<{ id: symbol; wake: () => void }> = [];
const slotSubs = new Set<() => void>();
/** Ask to play: true when allowed now; otherwise `wake` is called when a slot frees up. */
const take = (id: symbol, wake: () => void) => {
    if (playing.has(id)) return true;
    if (playing.size < MAX()) {
        playing.add(id);
        return true;
    }
    if (!waiting.some((w) => w.id === id)) waiting.push({ id, wake });
    return false;
};
const give = (id: symbol) => {
    const i = waiting.findIndex((w) => w.id === id);
    if (i >= 0) waiting.splice(i, 1);
    if (!playing.delete(id)) return;
    const next = waiting.shift();
    next?.wake();
    slotSubs.forEach((f) => f());
};
/** One play slot while `want` is true. Returns whether this animation may play. */
export const usePlaySlot = (want: boolean) => {
    const id = useRef(Symbol('anim')).current;
    const [got, setGot] = useState(false);
    const [tick, setTick] = useState(0);
    useEffect(() => {
        if (!want) {
            give(id);
            setGot(false);
            return;
        }
        setGot(take(id, () => setTick((t) => t + 1)));
    }, [want, tick, id]);
    useEffect(() => () => give(id), [id]);
    return want && got;
};
