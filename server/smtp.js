// Email over SMTP (Gmail: smtp.gmail.com, port 465, an app password).
//   SMTP_HOST  SMTP_PORT  SMTP_USER  SMTP_PASS (secret)  OFFICIAL_EMAIL (where replies go, defaults to SMTP_USER)
// The From address is ALWAYS the signed-in SMTP_USER: Gmail rewrites any other From address, and a From that does
// not match the signing domain fails DMARC and lands in spam. OFFICIAL_EMAIL is only the Reply-To.
import { randomUUID } from 'node:crypto';
import nodemailer from 'nodemailer';
import { htmlToText } from './emailText.js';

export const FROM_NAME = 'Vinner Club';
const fileName = (n) => String(n ?? '').replace(/[^A-Za-z0-9._-]+/g, '-').replace(/^[-.]+|[-.]+$/g, '').slice(0, 100) || 'Vinner-document.pdf';

export function createSmtp(env = {}, log = console) {
    const host = String(env.SMTP_HOST ?? '').trim();
    const user = String(env.SMTP_USER ?? '').trim();
    const pass = String(env.SMTP_PASS ?? '').replace(/\s+/g, ''); // Google shows app passwords in groups of 4
    const port = Number(env.SMTP_PORT) || 465;
    const official = String(env.OFFICIAL_EMAIL ?? '').trim();
    const replyTo = official || user;
    const domain = user.split('@')[1] || 'localhost';
    const configured = !!(host && user && pass);
    let transport = null;
    const get = () =>
        (transport ??= nodemailer.createTransport({ host, port, secure: port === 465, auth: { user, pass }, connectionTimeout: 10000, greetingTimeout: 10000, socketTimeout: 20000 }));
    /** The message as nodemailer takes it. Exported through `build` so tests can check it without sending. */
    const build = (to, subject, html, attachments, text) => ({
        from: { name: FROM_NAME, address: user },
        replyTo: { name: FROM_NAME, address: replyTo },
        to,
        subject,
        messageId: `<${randomUUID()}@${domain}>`,
        date: new Date(),
        html,
        text: String(text ?? '').trim() || htmlToText(html),
        attachments: attachments?.map((a) => ({ filename: fileName(a.filename), contentType: a.type || 'application/pdf', content: Buffer.from(a.data) })),
    });
    return {
        configured,
        /** The address mail is sent from (the signed-in SMTP_USER). */
        from: user,
        replyTo,
        build,
        /** Send one HTML email, with a plain-text part. attachments: [{ filename, type, data }] */
        async send(to, subject, html, attachments, text) {
            if (!configured) throw Object.assign(new Error('SMTP is not set up.'), { code: 'no_mail' });
            const info = await get().sendMail(build(to, subject, html, attachments, text));
            log.info?.('[vinner] smtp sent', info.messageId); // never the body: it may hold a code
            return info;
        },
        verify: () => get().verify(),
    };
}
