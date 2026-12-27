// Admin: pick the portal's colours. Changes preview live across the whole app; Cancel puts them back.
import { useEffect, useState, type CSSProperties } from 'react';
import { ACCENTS, CHROMES, DEFAULT_THEME, deriveTheme, normalizeHex, themeName, type AppTheme } from '../fun/appTheme';
import { useStore } from '../store';
import { Field, Icon, Logo, Modal } from '../ui';

const same = (a?: string, b?: string) => !!a && !!b && normalizeHex(a) === normalizeHex(b);

export const ThemeSettings = ({ onClose }: { onClose: () => void }) => {
    const { state, update, notify, previewTheme } = useStore();
    const saved = state.theme ?? DEFAULT_THEME;
    const [t, setT] = useState<AppTheme>(saved);
    const [hex, setHex] = useState(saved.accent);
    const [hexErr, setHexErr] = useState('');
    const d = deriveTheme(t);
    const preset = ACCENTS.find((a) => same(a.accent, t.accent));

    useEffect(() => () => previewTheme(null), [previewTheme]);

    const apply = (next: AppTheme) => {
        setT(next);
        previewTheme(next);
    };
    const pickAccent = (accent: string, energy?: string) => {
        setHex(accent);
        setHexErr('');
        apply({ ...t, accent, energy });
    };
    const typeHex = (v: string) => {
        setHex(v);
        const n = normalizeHex(v);
        if (n) {
            setHexErr('');
            apply({ ...t, accent: n, energy: undefined });
        } else setHexErr('Use a colour code like #2563EB.');
    };
    const close = () => {
        previewTheme(null);
        onClose();
    };
    const save = () => {
        const before = saved;
        update((s) => ({ ...s, theme: t }));
        previewTheme(null);
        notify(`Theme saved: ${themeName(t)}`, () => update((s) => ({ ...s, theme: before })));
        onClose();
    };

    return (
        <Modal
            title="Portal theme"
            onClose={close}
            footer={
                <>
                    <button
                        className="btn ghost"
                        style={{ marginRight: 'auto' }}
                        onClick={() => {
                            setHex(DEFAULT_THEME.accent);
                            setHexErr('');
                            apply(DEFAULT_THEME);
                        }}
                    >
                        Reset to Vinner orange
                    </button>
                    <button className="btn" onClick={close}>
                        Cancel
                    </button>
                    <button className="btn primary" onClick={save}>
                        Save theme
                    </button>
                </>
            }
        >
            <p className="muted" style={{ fontSize: 13, margin: '0 0 12px' }}>
                Changes show across the app straight away, so you can look around before saving. Every client sees the same colours.
            </p>

            <div className="themeprev" aria-label="Preview">
                <div className="themeprev-bar">
                    <Logo size={22} />
                    <b>Vinner</b>
                    <span className="themeprev-pill">
                        <Icon name="video" size={14} /> Live sessions
                    </span>
                    <span className="themeprev-kick">3 live</span>
                </div>
                <div className="themeprev-body">
                    <button className="btn primary" tabIndex={-1}>
                        <Icon name="play" size={14} /> Start class
                    </button>
                    <span className="badge b-acc">1:1</span>
                    <span className="sugchip up" style={{ margin: 0 }}>
                        <Icon name="trendup" size={14} /> Go up: 62.5 kg × 10
                    </span>
                </div>
            </div>

            <h3 style={{ margin: '16px 0 8px' }}>Accent colour</h3>
            <div className="swatches" role="group" aria-label="Accent colour">
                {ACCENTS.map((a) => (
                    <button
                        key={a.name}
                        className="swatch"
                        aria-pressed={preset?.name === a.name}
                        onClick={() => pickAccent(a.accent, a.energy)}
                        style={{ '--sw': a.accent, '--sw2': a.energy } as CSSProperties}
                    >
                        <i />
                        {a.name}
                    </button>
                ))}
            </div>
            <div className="row" style={{ gap: 10, marginTop: 12, alignItems: 'flex-end' }}>
                <Field label="Or any colour">
                    <input
                        type="color"
                        className="colorpick"
                        aria-label="Pick a custom accent colour"
                        value={normalizeHex(hex)?.toLowerCase() ?? t.accent.toLowerCase()}
                        onChange={(e) => typeHex(e.target.value)}
                    />
                </Field>
                <Field label="Colour code" style={{ width: 150 }}>
                    <input className="input num" value={hex} onChange={(e) => typeHex(e.target.value)} />
                </Field>
                {!preset && !hexErr && <span className="badge b-neutral">Custom</span>}
            </div>
            {hexErr && <div style={{ color: 'var(--bad)', fontSize: 13, marginTop: 6 }}>{hexErr}</div>}
            {d.adjusted && !hexErr && (
                <p className="muted" style={{ fontSize: 13, margin: '8px 0 0' }}>
                    That colour is light, so buttons use a slightly darker shade ({d.accent}) to keep white text readable.
                </p>
            )}

            <h3 style={{ margin: '16px 0 8px' }}>Sidebar and banner colour</h3>
            <div className="swatches" role="group" aria-label="Sidebar and banner colour">
                {CHROMES.map((c) => (
                    <button
                        key={c.name}
                        className="swatch chrome"
                        aria-pressed={same(c.color, t.chrome)}
                        onClick={() => apply({ ...t, chrome: c.color })}
                        style={{ '--sw': c.color, '--sw2': d.energy } as CSSProperties}
                    >
                        <i />
                        {c.name}
                    </button>
                ))}
            </div>
        </Modal>
    );
};
