// Vinner brand kit: logos, profile pictures, letterhead and document headers, and ready-made posts and
// stories, all drawn as SVG from the same shapes as the app logo (src/brand.tsx). The page turns them into
// PNG files in the browser. Original artwork; text uses the device's own system font.

const HEX = 'M59 32 45.5 55.38H18.5L5 32 18.5 8.62H45.5Z';
const LEFT = 'M14 17H23.5L36.6 47H27.4Z';
const BOLT = 'M41.5 15H51L36.6 47H27.4Z';
const SKEW = 'matrix(1 0 -0.176 1 5.632 0)';
export const FONT = "system-ui,-apple-system,'Segoe UI',Roboto,'Helvetica Neue',Arial,sans-serif";
export const NAVY = '#0B1122';
const ORANGE = '#FF6A1F';

export const esc = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

let seq = 0;
const nid = () => `k${(seq = (seq + 1) % 1e6)}`;

/** Shared gradients for one SVG. */
const defs = (id) => `<defs>
<linearGradient id="${id}p" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#22325F"/><stop offset="1" stop-color="#0A0F1F"/></linearGradient>
<linearGradient id="${id}b" x1="28" y1="48" x2="50" y2="12" gradientUnits="userSpaceOnUse"><stop offset="0" stop-color="#FF4A1C"/><stop offset="1" stop-color="#FFB224"/></linearGradient>
<linearGradient id="${id}o" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#FF4A1C"/><stop offset="1" stop-color="#FFB224"/></linearGradient>
<linearGradient id="${id}w" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#FFFFFF"/><stop offset="1" stop-color="#D3DCEE"/></linearGradient>
<radialGradient id="${id}bg" cx=".5" cy=".36" r=".8"><stop offset="0" stop-color="#1C2A55"/><stop offset="1" stop-color="${NAVY}"/></radialGradient>
<radialGradient id="${id}glow" cx=".85" cy=".05" r=".7"><stop offset="0" stop-color="#FF6A1F" stop-opacity=".32"/><stop offset="1" stop-color="#FF6A1F" stop-opacity="0"/></radialGradient>
</defs>`;

/** The mark in a 64 box, placed at x,y with the given size. `plain`: white plate edge for light backgrounds. */
const mark = (id, x, y, size, o = {}) =>
    `<g transform="translate(${x} ${y}) scale(${size / 64})">` +
    (o.edge ? `<path d="${HEX}" fill="none" stroke="url(#${id}o)" stroke-width="1.6" stroke-linejoin="round" transform="translate(32 32) scale(1.08) translate(-32 -32)"/>` : '') +
    `<path d="${HEX}" fill="url(#${id}p)" stroke="url(#${id}p)" stroke-width="5" stroke-linejoin="round"/>` +
    `<path d="${HEX}" fill="none" stroke="#FFFFFF" stroke-opacity=".1" stroke-width="1.1" stroke-linejoin="round"/>` +
    `<g transform="${SKEW}"><path d="${LEFT}" fill="url(#${id}w)" stroke="url(#${id}w)" stroke-width="1.4" stroke-linejoin="round"/>` +
    `<path d="${BOLT}" fill="none" stroke="${NAVY}" stroke-width="3.2" stroke-linejoin="round"/><path d="${BOLT}" fill="url(#${id}b)" stroke="url(#${id}b)" stroke-width="1.2" stroke-linejoin="round"/></g></g>`;

// Rough text width for a bold sans font, so headlines wrap before they run off the page.
const W_NARROW = new Set('iljtfrI!|.,:;\'" ()[]1');
const W_WIDE = new Set('mwMW@%');
export const textW = (s, size, weight = 800) => {
    let w = 0;
    for (const ch of String(s)) {
        if (ch === ' ') w += 0.28;
        else if (W_NARROW.has(ch)) w += 0.32;
        else if (W_WIDE.has(ch)) w += 0.88;
        else if (ch >= 'A' && ch <= 'Z') w += 0.68;
        else if (ch >= '0' && ch <= '9') w += 0.58;
        else w += 0.56;
    }
    return w * size * (weight >= 700 ? 1.04 : 0.96);
};
export const wrap = (text, maxW, size, weight = 800, maxLines = 6) => {
    const out = [];
    for (const para of String(text ?? '').split('\n')) {
        const words = para.split(/\s+/).filter(Boolean);
        let line = '';
        for (const w of words) {
            const t = line ? `${line} ${w}` : w;
            if (textW(t, size, weight) <= maxW || !line) line = t;
            else {
                out.push(line);
                line = w;
            }
        }
        if (line) out.push(line);
    }
    if (out.length > maxLines) {
        const kept = out.slice(0, maxLines);
        kept[maxLines - 1] = `${kept[maxLines - 1].replace(/[.,;:!?]?$/, '')}…`;
        return kept;
    }
    return out;
};

/** "Vinner" set in the slant of the mark, with an orange r. */
const wordmark = (id, x, y, size, color = '#FFFFFF', anchor = 'start') =>
    `<text x="${x}" y="${y}" font-family="${FONT}" font-size="${size}" font-weight="850" letter-spacing="${-0.035 * size}" fill="${color}" text-anchor="${anchor}" transform="skewX(-10)">Vinne<tspan fill="url(#${id}o)">r</tspan></text>`;
// skewX in SVG skews around the origin, so shift x to compensate (tan 10° ≈ 0.176)
const wm = (id, x, y, size, color, anchor) => wordmark(id, x + y * 0.176, y, size, color, anchor);

const svg = (w, h, body) => `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">${body}</svg>`;
const T = (x, y, size, text, o = {}) =>
    `<text x="${x}" y="${y}" font-family="${FONT}" font-size="${size}" font-weight="${o.weight ?? 500}" fill="${o.fill ?? '#FFFFFF'}"${o.anchor ? ` text-anchor="${o.anchor}"` : ''}${o.ls ? ` letter-spacing="${o.ls}"` : ''}${o.opacity ? ` fill-opacity="${o.opacity}"` : ''}>${esc(text)}</text>`;

const hexOutline = (cx, cy, r, stroke, sw, op) => {
    const pts = [0, 1, 2, 3, 4, 5].map((i) => {
        const a = (Math.PI / 3) * i;
        return `${(cx + r * Math.cos(a)).toFixed(1)},${(cy + r * Math.sin(a)).toFixed(1)}`;
    });
    return `<polygon points="${pts.join(' ')}" fill="none" stroke="${stroke}" stroke-width="${sw}" stroke-opacity="${op}" stroke-linejoin="round"/>`;
};

// ---------------- Logos ----------------

export const LOGOS = [
    { id: 'mark', title: 'Logo mark', use: 'The symbol alone, see-through background. For anywhere small.', w: 1024, h: 1024, svgOk: true },
    { id: 'dp', title: 'WhatsApp / Instagram profile photo', use: 'Fits the round crop. Set it as your display picture.', w: 1080, h: 1080, svgOk: true },
    { id: 'icon', title: 'App icon', use: 'Rounded tile, like the phone icon.', w: 1024, h: 1024, svgOk: true },
    { id: 'wide-dark', title: 'Logo, wide, dark', use: 'Banners, video thumbnails, website header.', w: 1800, h: 600, svgOk: true },
    { id: 'wide-light', title: 'Logo, wide, light', use: 'On white: documents, printouts, posters.', w: 1800, h: 600, svgOk: true },
    { id: 'stacked', title: 'Logo, stacked', use: 'Square posts and T-shirt prints.', w: 1200, h: 1200, svgOk: true },
    { id: 'cover', title: 'Profile cover / banner', use: 'Facebook, YouTube, LinkedIn or WhatsApp business cover.', w: 1640, h: 624, svgOk: true },
    { id: 'invoice', title: 'Invoice and document header', use: 'Top strip for invoices, receipts and plans you send.', w: 1600, h: 300, svgOk: true },
    { id: 'letterhead', title: 'Letterhead (A4)', use: 'Print or write on it. PDF for printing, PNG for sharing.', w: 1240, h: 1754, svgOk: false, pdf: true },
    { id: 'hl-plans', title: 'Instagram highlight: Plans', use: 'Cover for a story highlight.', w: 1080, h: 1080, svgOk: true, hl: 'PLANS' },
    { id: 'hl-live', title: 'Instagram highlight: Live', use: 'Cover for a story highlight.', w: 1080, h: 1080, svgOk: true, hl: 'LIVE' },
    { id: 'hl-results', title: 'Instagram highlight: Results', use: 'Cover for a story highlight.', w: 1080, h: 1080, svgOk: true, hl: 'RESULTS' },
    { id: 'hl-tips', title: 'Instagram highlight: Tips', use: 'Cover for a story highlight.', w: 1080, h: 1080, svgOk: true, hl: 'TIPS' },
];

const TAG = 'STRENGTH · CONDITIONING · HYBRID';

/** One logo asset as an SVG string. ctx: { coach, title, phone, email, location, site } */
export const logoSvg = (id, ctx = {}) => {
    const k = nid();
    const d = defs(k);
    switch (id) {
        case 'mark':
            return svg(1024, 1024, d + mark(k, 64, 64, 896));
        case 'icon':
            return svg(1024, 1024, d + `<rect width="1024" height="1024" rx="225" fill="url(#${k}bg)"/>` + mark(k, 182, 182, 660, { edge: true }));
        case 'dp':
            return svg(1080, 1080, d + `<rect width="1080" height="1080" fill="url(#${k}bg)"/><rect width="1080" height="1080" fill="url(#${k}glow)"/>` + hexOutline(540, 540, 470, ORANGE, 3, 0.18) + mark(k, 250, 250, 580, { edge: true }));
        case 'wide-dark':
        case 'wide-light': {
            const light = id === 'wide-light';
            const bg = light ? `<rect width="1800" height="600" fill="#FFFFFF"/>` : `<rect width="1800" height="600" fill="url(#${k}bg)"/><rect width="1800" height="600" fill="url(#${k}glow)"/>`;
            return svg(1800, 600, d + bg + mark(k, 210, 130, 340) + wm(k, 600, 360, 230, light ? NAVY : '#FFFFFF') + T(612, 440, 38, TAG, { weight: 700, fill: light ? '#5B6B8C' : '#8FA0C4', ls: 9 }));
        }
        case 'stacked':
            return svg(1200, 1200, d + `<rect width="1200" height="1200" fill="url(#${k}bg)"/><rect width="1200" height="1200" fill="url(#${k}glow)"/>` + mark(k, 360, 190, 480, { edge: true }) + wm(k, 560, 860, 200, '#FFFFFF', 'middle') + T(600, 950, 34, TAG, { weight: 700, fill: '#8FA0C4', ls: 8, anchor: 'middle' }));
        case 'cover': {
            const vinner = [hexOutline(1380, 140, 260, ORANGE, 3, 0.22), hexOutline(1560, 520, 200, '#FFFFFF', 2, 0.08), hexOutline(1180, 600, 140, ORANGE, 2, 0.14)].join('');
            const who = [ctx.coach && `Coach ${ctx.coach}`, ctx.location].filter(Boolean).join(' · ');
            return svg(1640, 624, d + `<rect width="1640" height="624" fill="url(#${k}bg)"/><rect width="1640" height="624" fill="url(#${k}glow)"/>` + vinner + mark(k, 120, 172, 280) + wm(k, 440, 330, 150, '#FFFFFF') + T(450, 395, 30, TAG, { weight: 700, fill: '#8FA0C4', ls: 7 }) + (who ? T(450, 455, 30, who, { weight: 600, fill: '#FFFFFF', opacity: 0.85 }) : ''));
        }
        case 'invoice': {
            const right = [ctx.coach, [ctx.phone, ctx.email].filter(Boolean).join('  ·  '), ctx.location].filter(Boolean);
            return svg(1600, 300, d + `<rect width="1600" height="300" fill="${NAVY}"/><rect y="288" width="1600" height="12" fill="url(#${k}o)"/>` + mark(k, 70, 64, 160) + wm(k, 262, 165, 92, '#FFFFFF') + T(268, 210, 22, TAG, { weight: 700, fill: '#8FA0C4', ls: 5 }) + right.map((l, i) => T(1530, 120 + i * 42, i ? 25 : 34, l, { weight: i ? 500 : 750, fill: i ? '#AFBAD0' : '#FFFFFF', anchor: 'end' })).join(''));
        }
        case 'letterhead': {
            const foot = [ctx.phone, ctx.email, ctx.location, ctx.site].filter(Boolean).join('   ·   ');
            return svg(1240, 1754, d + `<rect width="1240" height="1754" fill="#FFFFFF"/><rect width="1240" height="230" fill="${NAVY}"/><rect y="230" width="1240" height="8" fill="url(#${k}o)"/>` + mark(k, 70, 55, 120) + wm(k, 214, 130, 66, '#FFFFFF') + T(218, 168, 17, TAG, { weight: 700, fill: '#8FA0C4', ls: 4 }) + (ctx.coach ? T(1170, 118, 30, ctx.coach, { weight: 750, anchor: 'end' }) : '') + (ctx.title ? T(1170, 155, 20, ctx.title, { fill: '#AFBAD0', anchor: 'end' }) : '') + `<g opacity=".05">${mark(k, 840, 1300, 330)}</g><rect x="70" y="1640" width="1100" height="2" fill="#E6E2DA"/>` + T(620, 1690, 19, foot, { fill: '#5B6577', anchor: 'middle' }));
        }
        default: {
            const a = LOGOS.find((x) => x.id === id);
            if (a?.hl)
                return svg(1080, 1080, d + `<rect width="1080" height="1080" fill="url(#${k}bg)"/><rect width="1080" height="1080" fill="url(#${k}glow)"/>` + mark(k, 360, 250, 360, { edge: true }) + T(540, 790, 92, a.hl, { weight: 850, anchor: 'middle', ls: 10 }) + `<rect x="440" y="830" width="200" height="10" rx="5" fill="url(#${k}o)"/>`);
            return svg(64, 64, d + mark(k, 0, 0, 64));
        }
    }
};

// ---------------- Posts and stories ----------------

export const POSTERS = [
    { id: 'batch', title: 'New batch', eyebrow: 'NEW BATCH', headline: 'Live coaching starts Monday', sub: 'Strength, conditioning and hybrid training, live online with Coach {coach}.', bullets: 'Small groups, real feedback\nTrain from home on any device\nA plan built for your goal', cta: 'Book your spot' },
    { id: 'offer', title: 'Offer', eyebrow: 'NEW YEAR OFFER', headline: 'Your first session is free', sub: 'Start the year strong. Only a few spots this month.', bullets: 'Live 1-on-1 or small group\nNo gym needed\nCancel anytime', cta: 'Claim your free session', badge: 'FREE' },
    { id: 'plans', title: 'Plans and prices', eyebrow: 'PLANS', headline: 'Pick your plan', sub: 'Live online coaching with Coach {coach}. Custom plans too.', bullets: '{plans}', cta: 'Join today' },
    { id: 'trial', title: 'Train from home', eyebrow: 'TRAIN FROM HOME', headline: 'No gym? No problem.', sub: 'Live sessions on your phone. Your coach sees your form and corrects it in real time.', bullets: 'Strength and conditioning\nFat loss and fitness\nMobility and pain-free movement', cta: 'Message for a free chat' },
    { id: 'quote', title: 'Motivation', eyebrow: 'DAILY FUEL', headline: 'Discipline is choosing what you want most over what you want now.', sub: '— Coach {coach}', bullets: '', cta: 'Train with me' },
    { id: 'result', title: 'Client result', eyebrow: 'CLIENT WIN', headline: '“Lost 6 kg in 12 weeks and lifting heavier than ever.”', sub: '— Client name, City', bullets: 'Your results could be next.', cta: 'Start your journey' },
];

/**
 * A post (1080×1080) or story (1080×1920).
 * f: { eyebrow, headline, sub, bullets, cta, badge?, showContact }  ctx: { coach, phone, site, location }
 */
export const posterSvg = (fmt, f, ctx = {}) => {
    const story = fmt === 'story';
    const W = 1080;
    const H = story ? 1920 : 1080;
    const pad = story ? 96 : 84;
    const maxW = W - pad * 2;
    const allBullets = String(f.bullets ?? '')
        .split('\n')
        .map((x) => x.trim())
        .filter(Boolean)
        .slice(0, story ? 7 : 5);
    const contact = f.showContact !== false ? [ctx.phone && `WhatsApp ${ctx.phone}`, ctx.site].filter(Boolean) : [];
    const cs = story ? 34 : 26;
    const ctaS = story ? 42 : 30;
    const top = story ? 150 : 76;
    const brandH = story ? 96 : 74;
    const bottom = H - (story ? 230 : 76); // baseline of the last contact line
    const contactTop = bottom - Math.max(0, contact.length - 1) * cs * 1.45 - cs;
    const ctaH = f.cta ? ctaS * 1.9 : 0;

    // The middle block (eyebrow, headline, sub, bullets), laid out from y = 0; returns its height
    const block = (k, hsMax, nb) => {
        let out = '';
        let y = 0;
        if (f.eyebrow) {
            const es = story ? 30 : 26;
            const ew = textW(f.eyebrow, es, 800) + 0.1 * es * f.eyebrow.length + 44;
            out += `<rect x="${pad}" y="0" width="${ew}" height="${es * 2}" rx="${es}" fill="url(#${k}o)"/>` + T(pad + 22, es * 1.36, es, f.eyebrow, { weight: 800, fill: NAVY, ls: es * 0.1 });
            y = es * 2 + (story ? 36 : 26);
        }
        const room = maxW - (f.badge ? 230 : 0);
        let hs = hsMax;
        let lines = wrap(f.headline, room, hs, 850, 8);
        while ((lines.length > (story ? 5 : 3) || lines.some((l) => textW(l, hs, 850) > room * 1.02)) && hs > 48) {
            hs -= 4;
            lines = wrap(f.headline, room, hs, 850, 8);
        }
        lines = lines.slice(0, story ? 6 : 4);
        const lh = hs * 1.08;
        const hTop = y;
        lines.forEach((l, i) => {
            const by = y + hs * 0.86 + i * lh;
            const last = i === lines.length - 1 && lines.length > 1;
            out += `<text x="${pad + by * 0.176}" y="${by}" transform="skewX(-10)" font-family="${FONT}" font-size="${hs}" font-weight="850" letter-spacing="${-0.03 * hs}" fill="${last ? `url(#${k}o)` : '#FFFFFF'}">${esc(l)}</text>`;
        });
        y += lines.length * lh + (story ? 28 : 16);
        if (f.badge) {
            const bx = W - pad - 100;
            const by = hTop + 40;
            out += `<g transform="rotate(-12 ${bx} ${by})"><circle cx="${bx}" cy="${by}" r="96" fill="url(#${k}o)"/><circle cx="${bx}" cy="${by}" r="80" fill="none" stroke="${NAVY}" stroke-width="3" stroke-dasharray="6 8"/>${T(bx, by + 18, 52, f.badge, { weight: 900, fill: NAVY, anchor: 'middle' })}</g>`;
        }
        if (f.sub) {
            const ss = story ? 40 : 30;
            const sl = wrap(f.sub, maxW, ss, 500, 4);
            sl.forEach((l, i) => (out += T(pad, y + ss + i * ss * 1.35, ss, l, { fill: '#C9D3E6' })));
            y += ss * 0.3 + sl.length * ss * 1.35 + (story ? 44 : 26);
        }
        const bl = allBullets.slice(0, nb);
        if (bl.length) {
            const bs = story ? 40 : 30;
            const rowH = bs * 1.6;
            const gap = story ? 22 : 12;
            bl.forEach((b, i) => {
                const ry = y + i * (rowH + gap);
                const cy = ry + rowH / 2;
                const [name, price] = b.split(' | ');
                out += `<rect x="${pad}" y="${ry}" width="${maxW}" height="${rowH}" rx="${rowH / 2}" fill="#FFFFFF" fill-opacity=".08"/>`;
                const cx = pad + rowH / 2;
                out += `<circle cx="${cx}" cy="${cy}" r="${bs * 0.42}" fill="url(#${k}o)"/><path d="M${cx - bs * 0.2} ${cy} l${bs * 0.14} ${bs * 0.14} l${bs * 0.26} -${bs * 0.28}" fill="none" stroke="${NAVY}" stroke-width="${bs * 0.11}" stroke-linecap="round" stroke-linejoin="round"/>`;
                const nameW = maxW - rowH - bs * 0.8 - (price ? textW(price, bs, 800) + 36 : 0);
                out += T(pad + rowH + bs * 0.1, cy + bs * 0.35, bs, wrap(name, nameW, bs, 650, 1)[0] || '', { weight: 650 });
                if (price) out += T(W - pad - bs * 0.7, cy + bs * 0.35, bs, price, { weight: 800, fill: '#FFB224', anchor: 'end' });
            });
            y += bl.length * (rowH + gap) - gap;
        }
        return { out, h: y };
    };

    const k = nid();
    const startY = top + brandH + (story ? 120 : 52);
    const ctaGap = story ? 80 : 40;
    // Room for the block: from startY to the CTA (post: CTA follows the block)
    const limit = contactTop - (story ? 60 : 34) - ctaH - ctaGap;
    let hsMax = story ? (String(f.headline ?? '').length > 60 ? 88 : 116) : String(f.headline ?? '').length > 60 ? 62 : String(f.headline ?? '').length > 34 ? 76 : 88;
    let nb = allBullets.length;
    let b = block(k, hsMax, nb);
    while (startY + b.h > limit && (nb > 0 || hsMax > 48)) {
        if (hsMax > (story ? 80 : 60)) hsMax -= 6;
        else if (nb > 0) nb -= 1;
        else hsMax -= 4;
        b = block(k, hsMax, nb);
    }
    // Stories: centre the block in the free space
    const by0 = story ? startY + Math.max(0, (limit - startY - b.h) / 2) : startY;

    let body = defs(k);
    body += `<rect width="${W}" height="${H}" fill="url(#${k}bg)"/><rect width="${W}" height="${H}" fill="url(#${k}glow)"/>`;
    body += hexOutline(W - 90, story ? 330 : 150, story ? 320 : 240, ORANGE, 4, 0.2) + hexOutline(110, H - (story ? 260 : 120), story ? 220 : 150, '#FFFFFF', 3, 0.06);
    body += `<g opacity=".05">${[0, 1, 2, 3, 4, 5, 6].map((i) => `<rect x="${i * 180 - 200}" y="-100" width="60" height="${H + 400}" fill="#FFFFFF" transform="rotate(20 ${i * 180} 0)"/>`).join('')}</g>`;
    body += mark(k, pad, top, brandH) + wm(k, pad + brandH * 1.22, top + brandH * 0.74, brandH * 0.64, '#FFFFFF');
    body += `<g transform="translate(0 ${by0.toFixed(1)})">${b.out}</g>`;
    if (f.cta) {
        const cw = textW(f.cta, ctaS, 800) + ctaS * 3;
        const ctaTop = story ? contactTop - (story ? 60 : 34) - ctaH : by0 + b.h + ctaGap;
        body += `<rect x="${pad}" y="${ctaTop}" width="${cw}" height="${ctaH}" rx="${ctaH / 2}" fill="url(#${k}o)"/>` + T(pad + ctaS * 1.1, ctaTop + ctaH / 2 + ctaS * 0.36, ctaS, `${f.cta}  →`, { weight: 800, fill: NAVY });
    }
    contact.forEach((c, i) => (body += T(pad, bottom - (contact.length - 1 - i) * cs * 1.45, cs, c, { weight: i ? 500 : 700, fill: i ? '#8FA0C4' : '#FFFFFF' })));
    if (ctx.coach) body += T(W - pad, bottom, story ? 30 : 24, `Coach ${ctx.coach}${ctx.location ? ` · ${ctx.location}` : ''}`, { weight: 600, fill: '#8FA0C4', anchor: 'end' });
    return svg(W, H, body);
};


// ---------------- Achievement cards (clients share these) ----------------

/**
 * A client's achievement as an Instagram / WhatsApp story (1080×1920) or square post (1080×1080).
 * a: { big, unit, title, emoji }  who: { first, coach, site, date }
 */
export const achievementSvg = (fmt, a, who = {}) => {
    const k = nid();
    const story = fmt === 'story';
    const W = 1080;
    const H = story ? 1920 : 1080;
    const cx = W / 2;
    let b = defs(k);
    b += `<radialGradient id="${k}spot" cx=".5" cy="${story ? 0.42 : 0.45}" r=".55"><stop offset="0" stop-color="#FF6A1F" stop-opacity=".35"/><stop offset="1" stop-color="#FF6A1F" stop-opacity="0"/></radialGradient>`;
    b += `<rect width="${W}" height="${H}" fill="url(#${k}bg)"/><rect width="${W}" height="${H}" fill="url(#${k}spot)"/>`;
    b += `<g opacity=".05">${[0, 1, 2, 3, 4, 5, 6].map((i) => `<rect x="${i * 180 - 200}" y="-100" width="60" height="${H + 400}" fill="#FFFFFF" transform="rotate(20 ${i * 180} 0)"/>`).join('')}</g>`;
    // confetti dots
    const dots = [[0.12, 0.2], [0.85, 0.17], [0.2, 0.62], [0.9, 0.55], [0.08, 0.42], [0.78, 0.72], [0.3, 0.12], [0.68, 0.3]];
    b += dots.map(([x, y], i) => `<rect x="${x * W}" y="${y * H}" width="${14 + (i % 3) * 6}" height="${8 + (i % 2) * 6}" rx="3" fill="${i % 2 ? '#FFB224' : '#FF4A1C'}" opacity=".75" transform="rotate(${i * 37} ${x * W} ${y * H})"/>`).join('');
    // brand row
    const top = story ? 140 : 70;
    const bs = story ? 84 : 66;
    b += mark(k, cx - bs * 1.9, top, bs) + wm(k, cx - bs * 0.62, top + bs * 0.74, bs * 0.64, '#FFFFFF');
    // kicker
    const ky = story ? 420 : 200;
    const kick = 'ACHIEVEMENT UNLOCKED';
    const ks = story ? 30 : 24;
    const kw = textW(kick, ks, 800) + ks * 0.12 * kick.length + 48;
    b += `<rect x="${cx - kw / 2}" y="${ky - ks * 1.35}" width="${kw}" height="${ks * 2}" rx="${ks}" fill="url(#${k}o)"/>` + T(cx, ky, ks, kick, { weight: 850, fill: NAVY, anchor: 'middle', ls: ks * 0.12 });
    // badge: hexagon with the big number
    const r = story ? 280 : 175;
    const hy = story ? 820 : 455;
    const hexPts = (rr) => [0, 1, 2, 3, 4, 5].map((i) => { const ang = (Math.PI / 3) * i + Math.PI / 6; return `${(cx + rr * Math.cos(ang)).toFixed(1)},${(hy + rr * Math.sin(ang)).toFixed(1)}`; }).join(' ');
    b += `<polygon points="${hexPts(r + 26)}" fill="none" stroke="url(#${k}o)" stroke-width="${story ? 14 : 10}" stroke-linejoin="round"/>`;
    b += `<polygon points="${hexPts(r)}" fill="url(#${k}p)" stroke="#FFFFFF" stroke-opacity=".08" stroke-width="3" stroke-linejoin="round"/>`;
    const big = String(a.big ?? '');
    let fs = story ? 200 : 132;
    while (textW(big, fs, 900) > r * 1.55 && fs > 60) fs -= 8;
    b += `<text x="${cx + (hy + fs * 0.1) * 0.176}" y="${hy + fs * 0.1}" transform="skewX(-10)" font-family="${FONT}" font-size="${fs}" font-weight="900" letter-spacing="${-0.04 * fs}" fill="#FFFFFF" text-anchor="middle">${esc(big)}</text>`;
    const us = story ? 30 : 23;
    const ul = wrap(a.unit ?? '', r * 1.5, us, 800, 2);
    ul.forEach((l, i) => (b += T(cx, hy + fs * 0.1 + us * 2 + i * us * 1.3, us, l, { weight: 800, fill: '#FFB224', anchor: 'middle', ls: us * 0.12 })));
    if (a.emoji) b += `<text x="${cx + r * 0.78}" y="${hy - r * 0.62}" font-size="${story ? 110 : 80}" text-anchor="middle">${esc(a.emoji)}</text>`;
    // title + who
    const ty = hy + r + (story ? 200 : 100);
    const tsz = story ? 66 : 46;
    const tl = wrap(a.title ?? '', W - 160, tsz, 850, 2);
    tl.forEach((l, i) => (b += `<text x="${cx + (ty + i * tsz * 1.1) * 0.176}" y="${ty + i * tsz * 1.1}" transform="skewX(-10)" font-family="${FONT}" font-size="${tsz}" font-weight="850" letter-spacing="${-0.025 * tsz}" fill="#FFFFFF" text-anchor="middle">${esc(l)}</text>`));
    const line = [who.first ? `${who.first} is training with` : 'Training with', who.coach ? `Coach ${who.coach}` : 'Vinner'].join(' ');
    b += T(cx, ty + tl.length * tsz * 1.1 + (story ? 40 : 26), story ? 36 : 27, line, { weight: 600, fill: '#C9D3E6', anchor: 'middle' });
    if (who.date) b += T(cx, ty + tl.length * tsz * 1.1 + (story ? 96 : 66), story ? 28 : 22, who.date, { weight: 600, fill: '#8FA0C4', anchor: 'middle' });
    // footer
    const fy = H - (story ? 200 : 70);
    b += T(cx, fy - (story ? 54 : 40), story ? 34 : 26, 'Train live with your coach on Vinner', { weight: 750, fill: '#FFFFFF', anchor: 'middle' });
    if (who.site) b += T(cx, fy, story ? 30 : 23, who.site, { weight: 600, fill: '#FFB224', anchor: 'middle' });
    if (story) b += T(cx, fy + 60, 26, '#VinnerStrong', { weight: 700, fill: '#8FA0C4', anchor: 'middle', ls: 2 });
    return svg(W, H, b);
};

// ---------------- Files ----------------

/** SVG to PNG in the browser. */
export const svgToPng = (svgText, w, h) =>
    new Promise((resolve, reject) => {
        const img = new Image();
        img.onload = () => {
            try {
                const c = document.createElement('canvas');
                c.width = w;
                c.height = h;
                const g = c.getContext('2d');
                g.drawImage(img, 0, 0, w, h);
                c.toBlob((b) => (b ? resolve(b) : reject(new Error("Couldn't make the picture."))), 'image/png');
            } catch (e) {
                reject(e);
            }
        };
        img.onerror = () => reject(new Error("Couldn't draw the picture."));
        img.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svgText)}`;
    });

export const svgUrl = (svgText) => `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svgText)}`;

export const saveBlob = (blob, name) => {
    // Phone apps: the share sheet saves it (see src/native.ts)
    if (typeof window !== 'undefined' && window.vinnerNative) {
        void window.vinnerNative.saveFile(blob, name).catch(() => undefined);
        return;
    }
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = name;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 4000);
};

// A plain .zip (stored, no compression; PNGs are compressed already)
const CRC = (() => {
    const t = new Uint32Array(256);
    for (let n = 0; n < 256; n++) {
        let c = n;
        for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
        t[n] = c >>> 0;
    }
    return t;
})();
const crc32 = (u8) => {
    let c = 0xffffffff;
    for (let i = 0; i < u8.length; i++) c = CRC[(c ^ u8[i]) & 255] ^ (c >>> 8);
    return (c ^ 0xffffffff) >>> 0;
};
/** files: [{ name, data: Uint8Array }] -> Blob */
export const makeZip = (files) => {
    const enc = new TextEncoder();
    const parts = [];
    const central = [];
    let offset = 0;
    const d = new Date();
    const time = (d.getHours() << 11) | (d.getMinutes() << 5) | (d.getSeconds() >> 1);
    const date = ((d.getFullYear() - 1980) << 9) | ((d.getMonth() + 1) << 5) | d.getDate();
    for (const f of files) {
        const name = enc.encode(f.name);
        const crc = crc32(f.data);
        const head = new DataView(new ArrayBuffer(30));
        head.setUint32(0, 0x04034b50, true);
        head.setUint16(4, 20, true);
        head.setUint16(6, 0x0800, true);
        head.setUint16(8, 0, true);
        head.setUint16(10, time, true);
        head.setUint16(12, date, true);
        head.setUint32(14, crc, true);
        head.setUint32(18, f.data.length, true);
        head.setUint32(22, f.data.length, true);
        head.setUint16(26, name.length, true);
        head.setUint16(28, 0, true);
        parts.push(new Uint8Array(head.buffer), name, f.data);
        const cen = new DataView(new ArrayBuffer(46));
        cen.setUint32(0, 0x02014b50, true);
        cen.setUint16(4, 20, true);
        cen.setUint16(6, 20, true);
        cen.setUint16(8, 0x0800, true);
        cen.setUint16(10, 0, true);
        cen.setUint16(12, time, true);
        cen.setUint16(14, date, true);
        cen.setUint32(16, crc, true);
        cen.setUint32(20, f.data.length, true);
        cen.setUint32(24, f.data.length, true);
        cen.setUint16(28, name.length, true);
        cen.setUint32(42, offset, true);
        central.push(new Uint8Array(cen.buffer), name);
        offset += 30 + name.length + f.data.length;
    }
    const cenSize = central.reduce((a, p) => a + p.length, 0);
    const end = new DataView(new ArrayBuffer(22));
    end.setUint32(0, 0x06054b50, true);
    end.setUint16(8, files.length, true);
    end.setUint16(10, files.length, true);
    end.setUint32(12, cenSize, true);
    end.setUint32(16, offset, true);
    return new Blob([...parts, ...central, new Uint8Array(end.buffer)], { type: 'application/zip' });
};
