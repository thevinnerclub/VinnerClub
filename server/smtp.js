// Email over SMTP from the official address (Gmail: smtp.gmail.com, port 465, an app password).
//   SMTP_HOST  SMTP_PORT  SMTP_USER  SMTP_PASS (secret)  OFFICIAL_EMAIL (the From address, defaults to SMTP_USER)
import nodemailer from 'nodemailer';

export function createSmtp(env = {}, log = console) {
    const host = String(env.SMTP_HOST ?? '').trim();
    const user = String(env.SMTP_USER ?? '').trim();
    const pass = String(env.SMTP_PASS ?? '').replace(/\s+/g, ''); // Google shows app passwords in groups of 4
    const port = Number(env.SMTP_PORT) || 465;
    const from = String(env.OFFICIAL_EMAIL ?? '').trim() || user;
    const configured = !!(host && user && pass);
    let transport = null;
    const get = () =>
        (transport ??= nodemailer.createTransport({ host, port, secure: port === 465, auth: { user, pass }, connectionTimeout: 10000, greetingTimeout: 10000, socketTimeout: 20000 }));
    return {
        configured,
        from,
        /** Send one HTML email. attachments: [{ filename, type, data }] */
        async send(to, subject, html, attachments, text) {
            if (!configured) throw Object.assign(new Error('SMTP is not set up.'), { code: 'no_mail' });
            const info = await get().sendMail({
                from: { name: 'Vinner', address: from },
                to,
                subject,
                html,
                ...(text ? { text } : {}),
                attachments: attachments?.map((a) => ({ filename: a.filename, contentType: a.type, content: Buffer.from(a.data) })),
            });
            log.info?.('[vinner] smtp sent', info.messageId); // never the body: it may hold a code
            return info;
        },
        verify: () => get().verify(),
    };
}
