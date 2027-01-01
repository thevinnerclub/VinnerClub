// A plain-text version of an HTML email, for the text/plain half of multipart/alternative. Used when the
// template did not write its own text (server/mailer.js layout), so the two always say the same thing.
const ENT = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' };
const decode = (s) =>
    s
        .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
        .replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16)))
        .replace(/&([a-z]+);/gi, (m, n) => ENT[n.toLowerCase()] ?? m);

export const htmlToText = (html) => {
    let h = String(html ?? '')
        .replace(/<head[\s\S]*?<\/head>/gi, '')
        .replace(/<(style|script)[\s\S]*?<\/\1>/gi, '')
        .replace(/<img[^>]*>/gi, '')
        .replace(/<a\s[^>]*href="([^"]*)"[^>]*>([\s\S]*?)<\/a>/gi, (_, href, label) => {
            const l = label.replace(/<[^>]+>/g, '').trim();
            const u = decode(href);
            return !l || l === u ? u : `${l}: ${u}`;
        })
        .replace(/<li[^>]*>/gi, '\n- ')
        .replace(/<\/t[dh]>\s*<t[dh][^>]*>/gi, ': ')
        .replace(/<br\s*\/?>/gi, '\n')
        .replace(/<\/(p|div|h[1-6]|tr|ul|ol|table)>/gi, '\n\n')
        .replace(/<[^>]+>/g, '');
    h = decode(h)
        .split('\n')
        .map((l) => l.replace(/[ \t]+/g, ' ').trim())
        .join('\n')
        .replace(/\n{3,}/g, '\n\n')
        .trim();
    return h;
};
