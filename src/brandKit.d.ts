export declare const FONT: string;
export declare const NAVY: string;
export declare const esc: (s: unknown) => string;
export declare const textW: (s: string, size: number, weight?: number) => number;
export declare const wrap: (text: string, maxW: number, size: number, weight?: number, maxLines?: number) => string[];
export interface LogoAsset { id: string; title: string; use: string; w: number; h: number; svgOk: boolean; pdf?: boolean; hl?: string }
export declare const LOGOS: LogoAsset[];
export interface BrandCtx { coach?: string; title?: string; phone?: string; email?: string; location?: string; site?: string }
export declare const logoSvg: (id: string, ctx?: BrandCtx) => string;
export interface PosterFields { eyebrow: string; headline: string; sub: string; bullets: string; cta: string; badge?: string; showContact?: boolean }
export interface PosterTemplate extends PosterFields { id: string; title: string }
export declare const POSTERS: PosterTemplate[];
export declare const posterSvg: (fmt: 'post' | 'story', f: PosterFields, ctx?: BrandCtx) => string;
export declare const svgToPng: (svg: string, w: number, h: number) => Promise<Blob>;
export declare const svgUrl: (svg: string) => string;
export declare const saveBlob: (blob: Blob, name: string) => void;
export declare const makeZip: (files: Array<{ name: string; data: Uint8Array }>) => Blob;
export declare const achievementSvg: (fmt: 'post' | 'story', a: { big: string; unit: string; title: string; emoji?: string }, who?: { first?: string; coach?: string; site?: string; date?: string }) => string;
