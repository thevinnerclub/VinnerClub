import { bannerHtml } from './emailBanner.js';
// The sign-in emails (password reset and email confirmation codes) in the Vinner look: Vinner banner
// header, white card, orange accent (same colours as server/mailer.js). Each returns { subject, html, text }:
// the plain-text part is sent along for mail apps that don't show HTML. Every value is escaped here.
const esc = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
const first = (n) => String(n ?? '').trim().split(/\s+/)[0] || 'there';
const ACCENT = '#EA580C';
const FONT = "Arial,Helvetica,sans-serif";

/** Only http(s) links go into an email. */
const safeUrl = (u) => (/^https?:\/\/[^\s"'<>]+$/i.test(String(u ?? '')) ? String(u) : '');

const shell = ({ base, preheader, title, intro, code, minutes, link, linkLabel, foot, extra = '', linkLead = 'Or skip the code and use the button:', safety = 'Vinner will never ask you for this code or your password by phone, chat or reply. Nobody at Vinner needs it.' }) => `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(title)}</title></head>
<body style="margin:0;background:#F2F4F6;font-family:${FONT};color:#14181C">
<div style="max-width:560px;margin:0 auto;padding:24px 14px">
${bannerHtml(base)}
<div style="background:#fff;border-radius:0 0 16px 16px;padding:26px 22px">
<h1 style="font-size:21px;line-height:1.25;margin:0 0 10px">${esc(title)}</h1>
<p style="font-size:15px;line-height:1.5;margin:0 0 16px;color:#333">${intro}</p>
${code === undefined ? '' : `<div style="background:#F6F7F8;border:1px solid #E3E7EA;border-radius:14px;padding:16px 10px;text-align:center;margin:0 0 6px"><div style="font-size:12px;color:#6B7680;letter-spacing:1px;text-transform:uppercase;margin:0 0 6px">Your code</div><div style="font-size:34px;letter-spacing:8px;font-weight:800;color:#14181C">${esc(code)}</div></div>
<p style="font-size:13px;color:#6B7680;margin:8px 0 0;text-align:center">Works for ${minutes} minutes and only once.</p>
`}${extra}${link ? `<p style="font-size:14px;color:#333;margin:22px 0 0">${esc(linkLead)}</p><p style="margin:10px 0 6px"><a href="${esc(link)}" style="display:inline-block;background:${ACCENT};color:#fff;text-decoration:none;font-weight:700;padding:12px 20px;border-radius:12px">${esc(linkLabel)}</a></p><p style="font-size:12px;color:#8A949E;word-break:break-all;margin:6px 0 0">If the button does not work, copy this address into your browser:<br>${esc(link)}</p>` : ''}
<p style="font-size:13px;color:#6B7680;line-height:1.5;margin:20px 0 0">${foot}</p>
</div>
<p style="font-size:11.5px;color:#8A949E;text-align:center;line-height:1.5;margin:14px 0 0">${esc(safety)}</p>
</div></body></html>`;

/** Password reset: a 6-digit code, plus a one-time link when the site address is known. */
export const resetEmail = ({ name, code, minutes = 10, link = '', base = '' }) => {
    const url = safeUrl(link);
    const subject = `${code} is your Vinner password code`;
    const html = shell({
        base,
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
export const verifyEmail = ({ name, email, coach, code, minutes = 10, base = '' }) => {
    const subject = `${code} is your Vinner code`;
    const html = shell({
        base,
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

/** The sign-in code for the technical admin: sent to VINNER_TECH_EMAIL after the password was right. device: { browser, os } families only. */
export const techOtpEmail = ({ name, code, minutes = 10, device = {}, base = '' }) => {
    const where = [device.browser, device.os].filter((x) => x && x !== 'other').join(' on ');
    const subject = `${code} is your Vinner admin sign-in code`;
    const html = shell({
        base,
        preheader: `Your Vinner admin sign-in code is ${code}`,
        title: 'Your admin sign-in code',
        intro: `Hi ${esc(first(name))}, someone entered your Vinner technical admin password${where ? ` from ${esc(where)}` : ''}. Enter this code to finish signing in.`,
        code,
        minutes,
        link: '',
        linkLabel: '',
        foot: "Wasn't you? Do not share this code. Your password alone cannot sign in, but change it soon. The session you open lasts 1 day.",
    });
    const text = [
        'Your Vinner admin sign-in code',
        '',
        `Hi ${first(name)}, someone entered your Vinner technical admin password${where ? ` from ${where}` : ''}. Enter this code to finish signing in:`,
        '',
        `    ${code}`,
        '',
        `It works for ${minutes} minutes and only once. The session you open lasts 1 day.`,
        '',
        "Wasn't you? Do not share this code. Your password alone cannot sign in, but change it soon.",
        'Vinner never asks for this code or your password by phone, chat or reply.',
    ].join('\n');
    return { subject, html, text };
};

/** A client invite: a one-use link, three steps and the expiry. The temporary password is never part of it: the coach sends it separately. */
export const inviteEmail = ({ name, coach, link, hours = 72, username = '', base = '' }) => {
    const url = safeUrl(link);
    const who = String(coach ?? '').trim() || 'your coach';
    const days = hours % 24 === 0 ? `${hours / 24} days` : `${hours} hours`;
    const steps = ['Open the link and enter the temporary password from ' + who + '.', 'Choose your own new password.', 'Add your details so your coach can plan for you.'];
    const list = steps.map((s, i) => `<tr><td style="vertical-align:top;padding:4px 10px 4px 0"><span style="display:inline-block;width:22px;height:22px;line-height:22px;text-align:center;border-radius:11px;background:${ACCENT};color:#fff;font-size:12px;font-weight:700">${i + 1}</span></td><td style="font-size:14px;line-height:1.5;color:#333;padding:4px 0">${esc(s)}</td></tr>`).join('');
    const user = String(username ?? '').trim();
    const extra = `<table role="presentation" style="border-collapse:collapse;margin:0 0 6px">${list}</table>${user ? `<p style="font-size:14px;color:#333;margin:12px 0 0">Your username: <b>${esc(user)}</b></p>` : ''}<p style="font-size:13px;color:#6B7680;margin:12px 0 0">Your temporary password comes separately from ${esc(who)}. It is not in this email.</p>`;
    const html = shell({
        base,
        preheader: `${who} invited you to Vinner`,
        title: `${who} invited you to Vinner`,
        intro: `Hi ${esc(first(name))}, your coach has set up your Vinner account. Follow these steps to get started.`,
        extra,
        link: url,
        linkLabel: 'Open Vinner',
        linkLead: 'Start here:',
        foot: `This link works once and expires in ${esc(days)}. Need a new one? Ask ${esc(who)}.`,
    });
    const text = [
        'Welcome to Vinner',
        '',
        `Hi ${first(name)}, ${who} set up your Vinner account.`,
        '',
        ...steps.map((s, i) => `${i + 1}. ${s}`),
        ...(url ? ['', 'Your link (works once):', url] : []),
        ...(user ? ['', `Your username: ${user}`] : []),
        '',
        `Your temporary password comes separately from ${who}. It is not in this email.`,
        `The link expires in ${days}. Need a new one? Ask ${who}.`,
        'Vinner never asks for this code or your password by phone, chat or reply.',
    ].join('\n');
    return { subject: `${who} invited you to Vinner`, html, text };
};
/** A client PDF (invoice, schedule, session or timing report) sent by the coach. message: the coach's own text, plain; the PDF is attached. */
export const documentEmail = ({ name, coach, title, message = '', filename = 'document.pdf', kb = 0, base = '' }) => {
    const who = String(coach ?? '').trim() || 'your coach';
    const note = String(message ?? '').trim();
    const intro = note
        ? note
            .split(/\n{2,}/)
            .map((p) => esc(p).replace(/\n/g, '<br>'))
            .join('<br><br>')
        : `Hi ${esc(first(name))}, ${esc(who)} sent you a document from Vinner. It is attached to this email.`;
    const size = kb ? `, ${kb} KB` : '';
    const extra = `<div style="background:#F6F7F8;border:1px solid #E3E7EA;border-radius:14px;padding:12px 14px;margin:0 0 6px;font-size:14px;color:#14181C"><span style="display:inline-block;background:${ACCENT};color:#fff;font-size:11px;font-weight:800;letter-spacing:1px;padding:3px 7px;border-radius:6px;margin-right:8px">PDF</span><b>${esc(filename)}</b><span style="color:#6B7680">${esc(size)}</span></div>`;
    const html = shell({
        base,
        preheader: `${title} from ${who}`,
        title,
        intro,
        extra,
        link: '',
        linkLabel: '',
        foot: `The PDF is attached to this email. Questions? Ask ${esc(who)}.`,
        safety: 'You got this email because your coach at Vinner sent it to the address saved on your profile.',
    });
    const text = [title, '', note || `Hi ${first(name)}, ${who} sent you a document from Vinner. It is attached to this email.`, '', `Attached: ${filename}${size}`, '', `Questions? Ask ${who}.`].join('\n');
    return { subject: title, html, text };
};
const fmtSize = (bytes) => (bytes >= 1048576 ? `${(bytes / 1048576).toFixed(1)} MB` : bytes > 0 ? `${Math.max(1, Math.round(bytes / 1024))} KB` : '');
const fmtIst = (iso) => {
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return '';
    return `${new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Kolkata', day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false }).format(d)} IST`;
};
/** The finished Android app: a download link plus the build facts. Never attached (Gmail blocks .apk and caps mail at 25 MB). */
export const apkEmail = ({ name = 'Vinner', version, build, commit = '', builtAt = '', size = 0, signing = '', link, expiresDays = 30, base = '' }) => {
    const url = safeUrl(link);
    const sha = /^[0-9a-f]{7,40}$/i.test(String(commit)) ? String(commit).slice(0, 7) : '';
    const rows = [
        ['Version', String(version ?? '')],
        ['Build number', String(build ?? '')],
        ['Commit', sha],
        ['Built', fmtIst(builtAt)],
        ['Size', fmtSize(size)],
        ['Signing', signing === 'signed' ? 'Signed' : signing === 'debug' ? 'Debug (test build)' : ''],
    ].filter((r) => r[1]);
    const table = `<table role="presentation" style="border-collapse:collapse;width:100%;background:#F6F7F8;border:1px solid #E3E7EA;border-radius:14px;margin:0 0 6px">${rows.map(([k, v]) => `<tr><td style="font-size:13px;color:#6B7680;padding:7px 12px;width:38%">${esc(k)}</td><td style="font-size:14px;color:#14181C;padding:7px 12px;font-weight:700">${esc(v)}</td></tr>`).join('')}</table>`;
    const title = `${name} Android app ${version} (build ${build}) is ready`;
    const html = shell({
        base,
        preheader: title,
        title,
        intro: `A new ${esc(name)} Android app was built. Open the link on an Android phone to download and install it. The file is not attached to this email because mail services block .apk files.`,
        extra: table,
        link: url,
        linkLabel: 'Download the Android app',
        linkLead: 'Download it here:',
        foot: `The link works for ${esc(expiresDays)} days. On the phone you may need to allow installs from your browser once.`,
        safety: 'You got this email because an Android app build finished at Vinner, or the technical admin sent it to you.',
    });
    const text = [
        title,
        '',
        `A new ${name} Android app was built. Open the link on an Android phone to download and install it. The file is not attached because mail services block .apk files.`,
        '',
        ...rows.map(([k, v]) => `${k}: ${v}`),
        ...(url ? ['', 'Download the Android app:', url] : []),
        '',
        `The link works for ${expiresDays} days. On the phone you may need to allow installs from your browser once.`,
    ].join('\n');
    return { subject: title, html, text };
};
