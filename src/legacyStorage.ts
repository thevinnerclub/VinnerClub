// Vinner used to be called Hybrix. Browser storage saved under the old "hybrix-" names is moved to the "vinner-" names once,
// before anything reads it, so nobody is signed out and no saved data (layouts, drafts, cached state) is lost.
const OLD = 'hybrix-';
const NEW = 'vinner-';
const move = (store: Storage) => {
    const old: string[] = [];
    for (let i = 0; i < store.length; i++) {
        const k = store.key(i);
        if (k && k.startsWith(OLD)) old.push(k);
    }
    for (const k of old) {
        const next = NEW + k.slice(OLD.length);
        const v = store.getItem(k);
        if (v !== null && store.getItem(next) === null) store.setItem(next, v);
        store.removeItem(k);
    }
};
try {
    move(window.localStorage);
    move(window.sessionStorage);
} catch {
    // storage is blocked here; nothing was saved to move
}
export {};