export interface TextOpts { size?: number; bold?: boolean; color?: string; align?: 'left' | 'right' | 'center'; maxWidth?: number; spacing?: number; lh?: number }
export interface PaintOpts { fill?: string; stroke?: string; lw?: number; r?: number }
export declare class PdfDoc {
    constructor(meta?: { title?: string; author?: string });
    readonly W: number;
    readonly H: number;
    readonly pageCount: number;
    addPage(): number;
    usePage(i: number): void;
    width(t: string, size?: number, bold?: boolean): number;
    text(t: string, x: number, y: number, o?: TextOpts): number;
    wrap(t: string, size: number, bold: boolean, maxW: number): string[];
    paragraph(t: string, x: number, y: number, maxW: number, o?: TextOpts): number;
    rect(x: number, y: number, w: number, h: number, o?: PaintOpts): void;
    line(x1: number, y1: number, x2: number, y2: number, o?: { color?: string; lw?: number; dash?: number[]; cap?: boolean }): void;
    circle(cx: number, cy: number, r: number, o?: PaintOpts): void;
    poly(pts: Array<[number, number]>, o?: PaintOpts): void;
    bytes(): ArrayBuffer;
}
