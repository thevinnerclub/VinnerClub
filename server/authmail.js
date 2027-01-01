// The sign-in emails (password reset and email confirmation codes) in the Vinner look: dark header with the HX
// mark, white card, orange accent (same colours as server/mailer.js). Each returns { subject, html, text }:
// the plain-text part is sent along for mail apps that don't show HTML. Every value is escaped here.
const esc = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
const first = (n) => String(n ?? '').trim().split(/\s+/)[0] || 'there';
const ACCENT = '#EA580C';
const FONT = "Arial,Helvetica,sans-serif";

/** Only http(s) links go into an email. */
const safeUrl = (u) => (/^https?:\/\/[^\s"'<>]+$/i.test(String(u ?? '')) ? String(u) : '');

const shell = ({ preheader, title, intro, code, minutes, link, linkLabel, foot }) => `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(title)}</title></head>
<body style="margin:0;background:#F2F4F6;font-family:${FONT};color:#14181C">
<div style="display:none;max-height:0;overflow:hidden;opacity:0;color:#F2F4F6">${esc(preheader)}</div>
<div style="max-width:560px;margin:0 auto;padding:24px 14px">
<div style="background:#14181C;border-radius:16px 16px 0 0;padding:18px 22px;color:#fff"><span style="display:inline-block;background:#232A31;border-radius:8px;padding:4px 8px;font-weight:900">H<span style="color:${ACCENT}">X</span></span> <b style="font-size:16px;margin-left:6px">Vinner</b></div>
<div style="background:#fff;border-radius:0 0 16px 16px;padding:26px 22px">
<h1 style="font-size:21px;line-height:1.25;margin:0 0 10px">${esc(title)}</h1>
<p style="font-size:15px;line-height:1.5;margin:0 0 16px;color:#333">${intro}</p>
<div style="background:#F6F7F8;border:1px solid #E3E7EA;border-radius:14px;padding:16px 10px;text-align:center;margin:0 0 6px"><div style="font-size:12px;color:#6B7680;letter-spacing:1px;text-transform:uppercase;margin:0 0 6px">Your code</div><div style="font-size:34px;letter-spacing:8px;font-weight:800;color:#14181C">${esc(code)}</div></div>
<p style="font-size:13px;color:#6B7680;margin:8px 0 0;text-align:center">Works for ${minutes} minutes and only once.</p>
${link ? `<p style="font-size:14px;color:#333;margin:22px 0 0">Or skip the code and use the button:</p><p style="margin:10px 0 6px"><a href="${esc(link)}" style="display:inline-block;background:${ACCENT};color:#fff;text-decoration:none;font-weight:700;padding:12px 20px;border-radius:12px">${esc(linkLabel)}</a></p><p style="font-size:12px;color:#8A949E;word-break:break-all;margin:6px 0 0">If the button does not work, copy this address into your browser:<br>${esc(link)}</p>` : ''}
<p style="font-size:13px;color:#6B7680;line-height:1.5;margin:20px 0 0">${foot}</p>
</div>
<p style="font-size:11.5px;color:#8A949E;text-align:center;line-height:1.5;margin:14px 0 0">Vinner will never ask you for this code or your password by phone, chat or reply. Nobody at Vinner needs it.</p>
</div></body></html>`;

/** Password reset: a 6-digit code, plus a one-time link when the site address is known. */
export const resetEmail = ({ name, code, minutes = 10, link = '' }) => {
    const url = safeUrl(link);
    const subject = `${code} is your Vinner password code`;
    const html = shell({
        preheader: `Your Vinner password code is ${code}`,
        title: 'Reset your Vinner password',
        intro: `Hi ${esc(first(name))}, use this code in Vinner to choose a new password.`,
        code,
        minutes,
        link: url,
        linkLabel: 'Choose a new password',
        foot: "Didn't ask for this? Ignore this email. Your password stays as it is.",
    });
    const text = [
        'Reset your Vinner password',
        '',
        `Hi ${first(name)}, use this code in Vinner to choose a new password:`,
        '',
        `    ${code}`,
        '',
        `It works for ${minutes} minutes and only once.`,
        ...(url ? ['', 'Or open this link to choose a new password:', url] : []),
        '',
        "Didn't ask for this? Ignore this email. Your password stays as it is.",
        'Vinner never asks for this code or your password by phone, chat or reply.',
    ].join('\n');
    return { subject, html, text };
};

/** Client email confirmation: a 6-digit code. */
export const verifyEmail = ({ name, email, coach, code, minutes = 10 }) => {
    const subject = `${code} is your Vinner code`;
    const html = shell({
        preheader: `Your Vinner confirmation code is ${code}`,
        title: 'Confirm your email',
        intro: `Hi ${esc(first(name))}, enter this code in Vinner to confirm <b>${esc(email)}</b> is yours. Once confirmed, your sessions with ${esc(coach)} can show up in your calendar and you get emails from Vinner.`,
        code,
        minutes,
        link: '',
        linkLabel: '',
        foot: "Didn't ask for this? Ignore this email.",
    });
    const text = [
        'Confirm your email for Vinner',
        '',
        `Hi ${first(name)}, enter this code in Vinner to confirm ${email} is yours:`,
        '',
        `    ${code}`,
        '',
        `It works for ${minutes} minutes and only once. Once confirmed, your sessions with ${coach} can show up in your calendar and you get emails from Vinner.`,
        '',
        "Didn't ask for this? Ignore this email.",
        'Vinner never asks for this code or your password by phone, chat or reply.',
    ].join('\n');
    return { subject, html, text };
};
