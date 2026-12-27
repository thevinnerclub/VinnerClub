// Small PDF writer with no dependencies: A4 pages in the built-in Helvetica fonts (WinAnsi), text, lines,
// rectangles (optionally rounded) and circles. The result is a real PDF file that can be downloaded,
// previewed, or attached to an email or WhatsApp message. Coordinates are in points from the top left.

// Glyph widths (1/1000 em) for characters 32 to 126
const REG = [278,278,355,556,556,889,667,191,333,333,389,584,278,333,278,278,556,556,556,556,556,556,556,556,556,556,278,278,584,584,584,556,1015,667,667,722,722,667,611,778,722,278,500,667,556,833,722,778,667,778,722,667,611,722,667,944,667,667,611,278,278,278,469,556,333,556,556,500,556,556,278,556,556,222,222,500,222,833,556,556,556,556,333,500,278,556,500,722,500,500,500,334,260,334,584];
const BOLD = [278,333,474,556,556,889,722,238,333,333,389,584,278,333,278,278,556,556,556,556,556,556,556,556,556,556,333,333,584,584,584,611,975,722,722,722,722,667,611,778,722,278,556,722,611,833,722,778,667,778,722,667,611,722,667,944,667,667,611,333,278,333,584,556,333,556,611,556,611,556,333,611,611,278,278,556,278,889,611,611,611,611,389,556,333,611,556,778,556,556,500,389,280,389,584];
// Characters outside ASCII that the fonts have: code point -> [WinAnsi byte, regular width, bold width]
const SPECIAL = {
    0x2022: [0x95, 350, 350], 0x2013: [0x96, 556, 556], 0x2014: [0x97, 1000, 1000], 0x2018: [0x91, 222, 278], 0x2019: [0x92, 222, 278],
    0x201c: [0x93, 333, 500], 0x201d: [0x94, 333, 500], 0x2026: [0x85, 1000, 1000], 0xb7: [0xb7, 278, 278], 0xd7: [0xd7, 584, 584],
    0xb0: [0xb0, 400, 400], 0xb1: [0xb1, 584, 584], 0xa9: [0xa9, 737, 737], 0xe9: [0xe9, 556, 556],
};
const SUBS = { '\u20B9': 'Rs ', '\u2192': '->', '\u2212': '-', '\u00A0': ' ', '\u202F': ' ', '\u2009': ' ', '\u2713': '', '\u2714': '' };

const glyphs = (str) => {
    const out = [];
    for (const ch of String(str == null ? '' : str)) {
        if (SUBS[ch] !== undefined) {
            for (const c of SUBS[ch]) out.push([c.charCodeAt(0), REG[c.charCodeAt(0) - 32], BOLD[c.charCodeAt(0) - 32]]);
            continue;
        }
        const cp = ch.codePointAt(0);
        if (cp >= 32 && cp <= 126) out.push([cp, REG[cp - 32], BOLD[cp - 32]]);
        else if (SPECIAL[cp]) out.push(SPECIAL[cp]);
        else if (cp >= 0xa0 && cp <= 0xff) out.push([cp, 556, 556]);
        else if (cp === 9 || cp === 10 || cp === 13) out.push([32, 278, 278]);
        else if (cp > 0xffff || (cp >= 0x2600 && cp <= 0x27bf) || cp === 0xfe0f || cp === 0x200d) continue; // emoji
        else out.push([63, 556, 611]);
    }
    return out;
};
const gw = (g, bold) => g.reduce((a, x) => a + (bold ? x[2] : x[1]), 0);
const lit = (g) => '(' + g.map(([b]) => (b === 40 || b === 41 || b === 92 ? '\\' + String.fromCharCode(b) : b < 32 || b > 126 ? '\\' + b.toString(8).padStart(3, '0') : String.fromCharCode(b))).join('') + ')';
const asciiLit = (s) => lit(glyphs(s));
const n2 = (v) => (Math.round(v * 100) / 100).toString();
const rgb = (hex) => {
    const h = /^#?([0-9a-f]{6})$/i.exec(String(hex || ''));
    const v = h ? parseInt(h[1], 16) : 0;
    return [(v >> 16) & 255, (v >> 8) & 255, v & 255].map((c) => (Math.round((c / 255) * 1000) / 1000).toString()).join(' ');
};
const K = 0.5523;

export class PdfDoc {
    constructor(meta = {}) {
        this.W = 595.28;
        this.H = 841.89;
        this.meta = meta;
        this.pages = [];
        this.ops = [];
        this.addPage();
    }
    addPage() {
        this.ops = [];
        this.pages.push(this.ops);
        return this.pages.length;
    }
    usePage(i) {
        this.ops = this.pages[i];
    }
    get pageCount() {
        return this.pages.length;
    }
    width(t, size = 10, bold = false) {
        return (gw(glyphs(t), bold) * size) / 1000;
    }
    /** Draws one line of text with its baseline at y. Returns the width drawn. */
    text(t, x, y, o = {}) {
        const size = o.size || 10;
        const bold = !!o.bold;
        let g = glyphs(t);
        if (o.maxWidth && (gw(g, bold) * size) / 1000 > o.maxWidth) {
            const ell = glyphs('\u2026');
            while (g.length && ((gw(g, bold) + gw(ell, bold)) * size) / 1000 > o.maxWidth) g = g.slice(0, -1);
            g = g.concat(ell);
        }
        if (!g.length) return 0;
        const w = (gw(g, bold) * size) / 1000 + (o.spacing ? o.spacing * (g.length - 1) : 0);
        const x0 = o.align === 'right' ? x - w : o.align === 'center' ? x - w / 2 : x;
        this.ops.push(
            'BT',
            `/${bold ? 'F2' : 'F1'} ${n2(size)} Tf`,
            `${rgb(o.color || '#1F2328')} rg`,
            o.spacing ? `${n2(o.spacing)} Tc` : '0 Tc',
            `${n2(x0)} ${n2(this.H - y)} Td`,
            `${lit(g)} Tj`,
            'ET',
        );
        return w;
    }
    /** Splits text into lines no wider than maxW. */
    wrap(t, size, bold, maxW) {
        const out = [];
        for (const para of String(t == null ? '' : t).split(/\n/)) {
            let line = '';
            for (const word of para.split(/\s+/).filter(Boolean)) {
                const tryLine = line ? `${line} ${word}` : word;
                if (this.width(tryLine, size, bold) <= maxW) line = tryLine;
                else {
                    if (line) out.push(line);
                    let w = word;
                    while (this.width(w, size, bold) > maxW && w.length > 1) {
                        let k = w.length - 1;
                        while (k > 1 && this.width(w.slice(0, k), size, bold) > maxW) k--;
                        out.push(w.slice(0, k));
                        w = w.slice(k);
                    }
                    line = w;
                }
            }
            out.push(line);
        }
        return out;
    }
    /** Wrapped text from y (first baseline). Returns the y below the last line. */
    paragraph(t, x, y, maxW, o = {}) {
        const size = o.size || 10;
        const lh = o.lh || size * 1.4;
        const lines = this.wrap(t, size, !!o.bold, maxW);
        lines.forEach((l, i) => this.text(l, x, y + i * lh, o));
        return y + lines.length * lh;
    }
    paint(o) {
        const f = o.fill ? `${rgb(o.fill)} rg ` : '';
        const s = o.stroke ? `${rgb(o.stroke)} RG ${n2(o.lw || 1)} w ` : '';
        return { pre: f + s, op: o.fill && o.stroke ? 'B' : o.fill ? 'f' : 'S' };
    }
    rect(x, y, w, h, o = {}) {
        if (w <= 0 || h <= 0) return;
        const p = this.paint(o);
        const r = Math.min(o.r || 0, w / 2, h / 2);
        const Y = (v) => n2(this.H - v);
        let path;
        if (!r) path = `${n2(x)} ${Y(y + h)} ${n2(w)} ${n2(h)} re`;
        else {
            const k = r * K;
            path = [
                `${n2(x + r)} ${Y(y)} m`,
                `${n2(x + w - r)} ${Y(y)} l`,
                `${n2(x + w - r + k)} ${Y(y)} ${n2(x + w)} ${Y(y + r - k)} ${n2(x + w)} ${Y(y + r)} c`,
                `${n2(x + w)} ${Y(y + h - r)} l`,
                `${n2(x + w)} ${Y(y + h - r + k)} ${n2(x + w - r + k)} ${Y(y + h)} ${n2(x + w - r)} ${Y(y + h)} c`,
                `${n2(x + r)} ${Y(y + h)} l`,
                `${n2(x + r - k)} ${Y(y + h)} ${n2(x)} ${Y(y + h - r + k)} ${n2(x)} ${Y(y + h - r)} c`,
                `${n2(x)} ${Y(y + r)} l`,
                `${n2(x)} ${Y(y + r - k)} ${n2(x + r - k)} ${Y(y)} ${n2(x + r)} ${Y(y)} c`,
                'h',
            ].join(' ');
        }
        this.ops.push(`q ${p.pre}${path} ${p.op} Q`);
    }
    line(x1, y1, x2, y2, o = {}) {
        const dash = o.dash ? `[${o.dash.join(' ')}] 0 d ` : '';
        this.ops.push(`q ${rgb(o.color || '#1F2328')} RG ${n2(o.lw || 1)} w ${o.cap ? '1 J ' : ''}${dash}${n2(x1)} ${n2(this.H - y1)} m ${n2(x2)} ${n2(this.H - y2)} l S Q`);
    }
    circle(cx, cy, r, o = {}) {
        const p = this.paint(o);
        const k = r * K;
        const X = n2;
        const Y = (v) => n2(this.H - v);
        const path = [
            `${X(cx + r)} ${Y(cy)} m`,
            `${X(cx + r)} ${Y(cy - k)} ${X(cx + k)} ${Y(cy - r)} ${X(cx)} ${Y(cy - r)} c`,
            `${X(cx - k)} ${Y(cy - r)} ${X(cx - r)} ${Y(cy - k)} ${X(cx - r)} ${Y(cy)} c`,
            `${X(cx - r)} ${Y(cy + k)} ${X(cx - k)} ${Y(cy + r)} ${X(cx)} ${Y(cy + r)} c`,
            `${X(cx + k)} ${Y(cy + r)} ${X(cx + r)} ${Y(cy + k)} ${X(cx + r)} ${Y(cy)} c`,
            'h',
        ].join(' ');
        this.ops.push(`q ${p.pre}${path} ${p.op} Q`);
    }
    /** A filled and/or stroked polygon through [x, y] points. */
    poly(pts, o = {}) {
        if (!pts || pts.length < 3) return;
        const p = this.paint(o);
        const join = o.stroke ? '1 j ' : '';
        const path = pts.map(([x, y], i) => `${n2(x)} ${n2(this.H - y)} ${i ? 'l' : 'm'}`).join(' ') + ' h';
        this.ops.push(`q ${join}${p.pre}${path} ${p.op} Q`);
    }
    /** The finished file. */
    bytes() {
        const objs = [];
        const n = this.pages.length;
        const kids = this.pages.map((_, i) => `${6 + i * 2} 0 R`).join(' ');
        const d = new Date();
        const pad = (v) => String(v).padStart(2, '0');
        const stamp = `D:${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}${pad(d.getHours())}${pad(d.getMinutes())}${pad(d.getSeconds())}`;
        objs.push('<< /Type /Catalog /Pages 2 0 R >>');
        objs.push(`<< /Type /Pages /Kids [${kids}] /Count ${n} >>`);
        objs.push('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>');
        objs.push('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>');
        objs.push(`<< /Title ${asciiLit(this.meta.title || 'Vinner')} /Author ${asciiLit(this.meta.author || 'Vinner')} /Producer (Vinner) /CreationDate (${stamp}) >>`);
        this.pages.forEach((ops, i) => {
            const content = ops.join('\n');
            objs.push(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${this.W} ${this.H}] /Resources << /Font << /F1 3 0 R /F2 4 0 R >> >> /Contents ${7 + i * 2} 0 R >>`);
            objs.push(`<< /Length ${content.length} >>\nstream\n${content}\nendstream`);
        });
        let out = '%PDF-1.4\n%\xE2\xE3\xCF\xD3\n';
        const offs = [];
        objs.forEach((o, i) => {
            offs.push(out.length);
            out += `${i + 1} 0 obj\n${o}\nendobj\n`;
        });
        const xref = out.length;
        out += `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n` + offs.map((o) => `${String(o).padStart(10, '0')} 00000 n \n`).join('');
        out += `trailer\n<< /Size ${objs.length + 1} /Root 1 0 R /Info 5 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
        const u8 = new Uint8Array(out.length);
        for (let i = 0; i < out.length; i++) u8[i] = out.charCodeAt(i) & 255;
        return u8.buffer;
    }
}
