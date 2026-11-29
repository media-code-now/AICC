// Minimal signed-cookie session store. Sessions are HMAC-signed with a server
// secret so they cannot be forged or tampered with, but they are not persisted
// anywhere: restarting the server invalidates every session (everyone is
// signed out), and there is no server-side revocation list. This is
// appropriate for an early-stage internal tool; replace with a persisted,
// revocable session store before this protects sensitive production data.
const crypto = require('crypto');

function base64url(buffer) {
  return buffer.toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}
function fromBase64url(value) {
  return Buffer.from(String(value).replace(/-/g, '+').replace(/_/g, '/'), 'base64');
}

function createSessionStore({
  secret = process.env.SESSION_SECRET || crypto.randomBytes(32).toString('hex'),
  ttlMs = 8 * 60 * 60 * 1000
} = {}) {
  function sign(payload) {
    const body = base64url(Buffer.from(JSON.stringify({ ...payload, exp: Date.now() + ttlMs })));
    const mac = base64url(crypto.createHmac('sha256', secret).update(body).digest());
    return `${body}.${mac}`;
  }
  function verify(token) {
    if (!token || typeof token !== 'string' || !token.includes('.')) return null;
    const [body, mac] = token.split('.');
    if (!body || !mac) return null;
    const expected = base64url(crypto.createHmac('sha256', secret).update(body).digest());
    const a = Buffer.from(mac);
    const b = Buffer.from(expected);
    if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
    let payload;
    try {
      payload = JSON.parse(fromBase64url(body).toString('utf8'));
    } catch {
      return null;
    }
    if (!payload || typeof payload.exp !== 'number' || payload.exp < Date.now()) return null;
    return payload;
  }
  return { sign, verify, ttlMs };
}

function parseCookies(header) {
  const jar = {};
  if (!header) return jar;
  for (const part of String(header).split(';')) {
    const index = part.indexOf('=');
    if (index === -1) continue;
    const key = part.slice(0, index).trim();
    const value = part.slice(index + 1).trim();
    if (!key) continue;
    try {
      jar[key] = decodeURIComponent(value);
    } catch {
      jar[key] = value;
    }
  }
  return jar;
}

module.exports = { createSessionStore, parseCookies };
