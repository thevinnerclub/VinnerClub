// A client's own look: gender (set by Navin), and the colours the portal uses when that client is signed in.
// Female and male clients get a different default palette; anyone can switch to the coach's colours or any
// other palette in My profile. "Not set" keeps the coach's colours.
import { ACCENTS, CHROMES, type AppTheme } from './appTheme';
import type { ClientLookSettings } from '../data';

export type Gender = 'female' | 'male' | 'unspecified';
export const GENDERS: Array<[Gender, string]> = [
    ['female', 'Female'],
    ['male', 'Male'],
    ['unspecified', 'Not set'],
];
export const genderLabel = (g?: Gender) => (g === 'female' ? 'Female' : g === 'male' ? 'Male' : 'Not set');

const chrome = (name: string) => CHROMES.find((c) => c.name === name)?.color ?? CHROMES[0].color;
const accent = (name: string) => ACCENTS.find((a) => a.name === name) ?? ACCENTS[0];
/** The dark colour that goes with each palette. */
const CHROME_FOR: Record<string, string> = {
    'Signal orange': 'Charcoal',
    'Power red': 'Charcoal',
    'Hot pink': 'Plum',
    'Royal purple': 'Plum',
    'Electric blue': 'Midnight navy',
    'Ocean teal': 'Forest',
    'Court green': 'Forest',
    'Gold medal': 'Espresso',
};
const palette = (name: string): AppTheme => {
    const a = accent(name);
    return { accent: a.accent, energy: a.energy, chrome: chrome(CHROME_FOR[a.name] ?? 'Charcoal') };
};

export const DEFAULT_LOOK: Record<Exclude<Gender, 'unspecified'>, string> = { female: 'Hot pink', male: 'Electric blue' };

/** Choices in My profile: 'auto' (default for your gender), the coach's colours, or a palette by name. */
const defaultName = (id: string) => (id === 'coach' ? "coach's colours" : id);
/** The default for a gender, from Navin's Settings. */
export const defaultLookFor = (g: Gender | undefined, s?: ClientLookSettings) =>
    g === 'female' ? s?.femaleLook ?? DEFAULT_LOOK.female : g === 'male' ? s?.maleLook ?? DEFAULT_LOOK.male : s?.otherLook ?? 'coach';
export const lookChoices = (g?: Gender, s?: ClientLookSettings) => [
    { id: 'auto', name: `Default (${defaultName(defaultLookFor(g, s))})` },
    { id: 'coach', name: "Coach's colours" },
    ...ACCENTS.map((a) => ({ id: a.name, name: a.name })),
];
export const lookSwatch = (id: string, g: Gender | undefined, coach: AppTheme, s?: ClientLookSettings) => themeFor({ gender: g, look: id }, coach, s).accent;
/** Colours for a palette name or 'coach'. */
export const paletteOrCoach = (id: string, coach: AppTheme) => (id !== 'coach' && ACCENTS.some((a) => a.name === id) ? palette(id) : coach);

/** Colours to use while this client is signed in. */
export const themeFor = (c: { gender?: Gender; look?: string }, coach: AppTheme, s?: ClientLookSettings): AppTheme => {
    const own = s?.allowOwnColours === false ? undefined : c.look;
    if (own === 'coach') return coach;
    if (own && own !== 'auto' && ACCENTS.some((a) => a.name === own)) return palette(own);
    return paletteOrCoach(defaultLookFor(c.gender, s), coach);
};
