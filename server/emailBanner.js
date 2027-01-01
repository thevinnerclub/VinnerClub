// The Vinner banner at the top of every HTML email: the "Logo, wide, dark" asset from the logo kit
// (src/brandKit.js), exported as public/email/vinner-banner.png (1200x400, shown at 560 wide so it is sharp on
// retina screens). Mail apps fetch it from the site, so the address is built from VINNER_PUBLIC_URL (it will
// change with the domain). The image is navy, so it looks the same in light and dark mode.
// Without a public address (or on localhost, where no mail app can reach it) a plain "Vinner" header is used.
const NAVY = '#0B1122';
const PATH = '/email/vinner-banner.png';
const W = 560;
const H = 187;

const bannerUrl = (base) => {
    const u = String(base ?? '').trim().replace(/\/+$/, '');
    if (!/^https?:\/\/[^\s"'<>]+$/i.test(u)) return '';
    if (/^https?:\/\/(localhost|127\.|0\.0\.0\.0|\[::1\])/i.test(u)) return '';
    return u + PATH;
};

/** The header block. base: the site address (VINNER_PUBLIC_URL). */
export const bannerHtml = (base) => {
    const src = bannerUrl(base);
    const img = src
        ? `<img src="${src}" alt="Vinner Club" width="${W}" height="${H}" style="display:block;width:100%;max-width:${W}px;height:auto;border:0;outline:none;text-decoration:none;border-radius:16px 16px 0 0;background:${NAVY};color:#fff;font-size:22px;font-weight:800">`
        : `<div style="padding:26px 22px;font-size:26px;font-weight:800;color:#fff;font-family:Arial,Helvetica,sans-serif">Vinner Club</div>`;
    return `<div style="background:${NAVY};border-radius:16px 16px 0 0;line-height:0;font-size:0">${img}</div>`;
};
