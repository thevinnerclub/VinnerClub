// A client's app colours: how Vinner looks for them (only they see it). Opened from the account menu
// (side menu on laptops, More sheet on phones), not from My profile, because it's about the app, not them.
import { useEffect, useState } from 'react';
import { DEFAULT_THEME } from '../fun/appTheme';
import { lookChoices, lookSwatch } from '../fun/clientLook';
import { lookOf } from '../data';
import { useStore } from '../store';
import { Icon, Modal } from '../ui';

export const openMyColours = () => window.dispatchEvent(new Event('vinner-my-colours'));

/** Whether this client may pick colours (Navin can turn it off in Settings). */
export const useCanPickColours = () => {
    const { state, role } = useStore();
    return role.kind === 'client' && lookOf(state).allowOwnColours;
};

export const MyColoursHost = ({ clientId }: { clientId: string }) => {
    const { state, update, notify } = useStore();
    const [open, setOpen] = useState(false);
    useEffect(() => {
        const f = () => setOpen(true);
        window.addEventListener('vinner-my-colours', f);
        return () => window.removeEventListener('vinner-my-colours', f);
    }, []);
    const c = state.clients.find((x) => x.id === clientId);
    if (!open || !c) return null;
    const look = lookOf(state);
    const before = c.look;
    const pick = (id: string) => update((s) => ({ ...s, clients: s.clients.map((x) => (x.id === c.id ? { ...x, look: id === 'auto' ? undefined : id } : x)) }));
    return (
        <Modal
            title="App colours"
            onClose={() => setOpen(false)}
            footer={
                <>
                    {(c.look ?? 'auto') !== 'auto' && (
                        <button className="btn ghost" style={{ marginRight: 'auto' }} onClick={() => (pick('auto'), notify('Back to the default colours'))}>
                            <Icon name="repeat" size={14} /> Default
                        </button>
                    )}
                    <button className="btn primary" onClick={() => (setOpen(false), c.look !== before && notify('Colours saved'))}>
                        Done
                    </button>
                </>
            }
        >
            <p className="muted" style={{ margin: '0 0 12px', fontSize: 13.5 }}>
                Pick how Vinner looks for you. It changes straight away, and only you see it.
            </p>
            <div className="lookgrid" role="radiogroup" aria-label="App colours">
                {lookChoices(c.gender, look).map((l) => {
                    const on = (c.look ?? 'auto') === l.id;
                    return (
                        <button key={l.id} role="radio" aria-checked={on} className="lookbtn" onClick={() => pick(l.id)}>
                            <i style={{ background: lookSwatch(l.id, c.gender, state.theme ?? DEFAULT_THEME, look) }} />
                            <span>{l.name}</span>
                            {on && <Icon name="check" size={14} />}
                        </button>
                    );
                })}
            </div>
        </Modal>
    );
};
