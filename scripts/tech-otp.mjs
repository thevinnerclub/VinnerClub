// Test helper: sign in as the technical admin the way the app does. Password, then the code that was emailed.
// The mail is read from the captured mailbox and removed from it, so tests that count mails are not disturbed.
import assert from 'node:assert/strict';

/** The 6-digit code in one of our code emails. */
export const codeIn = (m) => /letter-spacing:8px[^>]*>(\d{6})</.exec(m.html)?.[1];

/**
 * call(method, path, body, token, ip) answers { status, body }. mails is the array the mock transport pushes
 * { to, subject, html } into. Returns the session token.
 */
export async function techSignIn(call, mails, { username = 'amit', password, remember, ip } = {}) {
    const before = mails.length;
    const first = await call('POST', '/api/auth/login', { username, password, ...(remember === undefined ? {} : { remember }) }, null, ip);
    assert.equal(first.status, 200, `tech password step answered ${first.status}`);
    assert.equal(first.body.otpRequired, true);
    assert(!first.body.token, 'no token before the code');
    assert(mails.length > before, 'a code email was sent');
    const idx = mails.length - 1;
    const code = codeIn(mails[idx]);
    assert(code, 'the email holds a 6-digit code');
    mails.splice(idx, 1);
    const second = await call('POST', '/api/auth/login/otp', { challenge: first.body.challenge, code, ...(remember === undefined ? {} : { remember }) }, null, ip);
    assert.equal(second.status, 200, `tech code step answered ${second.status}`);
    assert(second.body.token);
    return second.body.token;
}
