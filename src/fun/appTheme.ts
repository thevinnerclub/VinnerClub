// Portal theme chosen by the admin: one accent colour (buttons, highlights, charts) and one dark
// chrome colour (sidebar, banners, phone bars). Every other shade is worked out from those two, and
// adjusted where needed so text stays readable (WCAG AA, 4.5:1).

export interface AppTheme {
    /** Main accent: buttons, active states, charts. White text sits on it. */
    accent: string;
    /** Brighter partner of the accent for glows and dark backgrounds. Worked out when unset. */
    energy?: string;
    /** Dark chrome: sidebar, hero banners, phone header and tab bar. */
    chrome: string;
}

export interface ThemeColors {
    accent: string;
    accentHover: string;
    accentSoft: string;
    accentTint: string;
    accentDeep: string;
    accentDeeper: string;
    energy: string;
    energyLight: string;
    night: string;
    night2: string;
    night3: string;
    /** True when the picked accent was darkened to keep white text readable. */
    adjusted: boolean;
}

export const ACCENTS: Array<{ name: string; accent: string; energy: string }> = [
    { name: 'Signal orange', accent: '#C2410C', energy: '#F97316' },
    { name: 'Power red', accent: '#B91C1C', energy: '#EF4444' },
    { name: 'Hot pink', accent: '#BE185D', energy: '#EC4899' },
    { name: 'Royal purple', accent: '#7E22CE', energy: '#A855F7' },
    { name: 'Electric blue', accent: '#1D4ED8', energy: '#3B82F6' },
    { name: 'Ocean teal', accent: '#0F766E', energy: '#14B8A6' },
    { name: 'Court green', accent: '#15803D', energy: '#22C55E' },
    { name: 'Gold medal', accent: '#A16207', energy: '#EAB308' },
];

export const CHROMES: Array<{ name: string; color: string }> = [
    { name: 'Charcoal', color: '#14181C' },
    { name: 'Midnight navy', color: '#0B1730' },
    { name: 'Forest', color: '#0C1F17' },
    { name: 'Plum', color: '#1E1026' },
    { name: 'Espresso', color: '#1C130E' },
    { name: 'Pure black', color: '#050505' },
];

export const DEFAULT_THEME: AppTheme = { accent: ACCENTS[0].accent, energy: ACCENTS[0].energy, chrome: CHROMES[0].color };

// ---- colour maths ----
type RGB = [number, number, number];

export const normalizeHex = (v: string): string | null => {
    const s = v.trim().replace(/^#?/, '#');
    if (/^#[0-9a-f]{6}$/i.test(s)) return s.toUpperCase();
    if (/^#[0-9a-f]{3}$/i.test(s)) return `#${s[1]}${s[1]}${s[2]}${s[2]}${s[3]}${s[3]}`.toUpperCase();
    return null;
};

const rgb = (hex: string): RGB => {
    const h = normalizeHex(hex) ?? '#000000';
    return [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];
};
const hexOf = ([r, g, b]: RGB) =>
    `#${[r, g, b].map((x) => Math.round(Math.max(0, Math.min(255, x))).toString(16).padStart(2, '0')).join('')}`.toUpperCase();

/** Blend a toward b by t (0..1). */
export const mix = (a: string, b: string, t: number) => {
    const x = rgb(a);
    const y = rgb(b);
    return hexOf([x[0] + (y[0] - x[0]) * t, x[1] + (y[1] - x[1]) * t, x[2] + (y[2] - x[2]) * t]);
};

const lum = (hex: string) => {
    const [r, g, b] = rgb(hex).map((c) => {
        const v = c / 255;
        return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
    });
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};

export const contrast = (a: string, b: string) => {
    const [hi, lo] = [lum(a), lum(b)].sort((x, y) => y - x);
    return (hi + 0.05) / (lo + 0.05);
};

/** Move c toward `toward` in small steps until it reaches `ratio` contrast against bg. */
const until = (c: string, bg: string, toward: string, ratio = 4.5) => {
    let x = c;
    for (let i = 0; i < 30 && contrast(x, bg) < ratio; i++) x = mix(x, toward, 0.07);
    return x;
};

const toHsl = (hex: string): [number, number, number] => {
    const [r, g, b] = rgb(hex).map((v) => v / 255);
    const max = Math.max(r, g, b);
    const min = Math.min(r, g, b);
    const l = (max + min) / 2;
    if (max === min) return [0, 0, l];
    const d = max - min;
    const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
    const h = max === r ? (g - b) / d + (g < b ? 6 : 0) : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
    return [h / 6, s, l];
};

const fromHsl = (h: number, s: number, l: number) => {
    if (!s) return hexOf([l * 255, l * 255, l * 255]);
    const q = l < 0.5 ? l * (1 + s) : l + s - l * s;
    const p = 2 * l - q;
    const f = (t: number) => {
        const u = t < 0 ? t + 1 : t > 1 ? t - 1 : t;
        return u < 1 / 6 ? p + (q - p) * 6 * u : u < 1 / 2 ? q : u < 2 / 3 ? p + (q - p) * (2 / 3 - u) * 6 : p;
    };
    return hexOf([f(h + 1 / 3) * 255, f(h) * 255, f(h - 1 / 3) * 255]);
};

const triplet = (hex: string) => rgb(hex).join(',');

export const deriveTheme = (t: AppTheme): ThemeColors => {
    const picked = normalizeHex(t.accent) ?? DEFAULT_THEME.accent;
    const accent = until(picked, '#FFFFFF', '#000000');
    const night = normalizeHex(t.chrome) ?? DEFAULT_THEME.chrome;
    const [h, s, l] = toHsl(accent);
    const energy0 = normalizeHex(t.energy ?? '') ?? fromHsl(h, Math.min(1, s * 1.05), Math.min(0.6, l + 0.14));
    const energy = until(energy0, night, '#FFFFFF'); // badges put dark text on it, and it glows on the chrome
    const accentSoft = mix(accent, '#FFFFFF', 0.88);
    return {
        accent,
        accentHover: mix(accent, '#000000', 0.13),
        accentSoft,
        accentTint: mix(accent, '#FFFFFF', 0.95),
        accentDeep: until(mix(accent, '#000000', 0.25), accentSoft, '#000000'),
        accentDeeper: until(mix(accent, '#000000', 0.42), accentSoft, '#000000', 6),
        energy,
        energyLight: until(mix(energy, '#FFFFFF', 0.5), night, '#FFFFFF'),
        night,
        night2: mix(night, '#FFFFFF', 0.06),
        night3: mix(night, '#FFFFFF', 0.11),
        adjusted: accent !== picked,
    };
};

/** CSS variables for the theme; injected after the base styles so they override them. */
export const themeVarsCss = (c: ThemeColors) => `:root{
--accent:${c.accent};--accent-hover:${c.accentHover};--accent-soft:${c.accentSoft};--accent-tint:${c.accentTint};
--accent-deep:${c.accentDeep};--accent-deeper:${c.accentDeeper};--accent-rgb:${triplet(c.accent)};
--energy:${c.energy};--energy-light:${c.energyLight};--energy-rgb:${triplet(c.energy)};
--night:${c.night};--night2:${c.night2};--night3:${c.night3}}`;

export const themeName = (t: AppTheme) => {
    const a = ACCENTS.find((x) => x.accent === normalizeHex(t.accent))?.name ?? 'Custom colour';
    const c = CHROMES.find((x) => x.color === normalizeHex(t.chrome))?.name ?? 'custom';
    return `${a} on ${c.toLowerCase()}`;
};
