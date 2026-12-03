// WA Transport — OTP codes and session tokens.
// OTP codes are stored only as a SHA-256 hash, never in plain text, and are
// never logged. Sessions are random tokens stored server-side; the token the
// client holds is useless without the matching server-side record.

const crypto = require('crypto');

const OTP_TTL_MS = 10 * 60 * 1000; // 10 minutes
const OTP_MAX_ATTEMPTS = 5;
const SESSION_TTL_MS = 7 * 24 * 60 * 60 * 1000; // 7 days
const OWNER_SESSION_TTL_MS = 12 * 60 * 60 * 1000; // 12 hours

function newOtpCode() {
  return String(crypto.randomInt(0, 1000000)).padStart(6, '0');
}

function hashCode(code) {
  return crypto.createHash('sha256').update(String(code)).digest('hex');
}

function newToken() {
  return crypto.randomBytes(32).toString('hex');
}

function timingSafeEqual(a, b) {
  const ha = crypto.createHash('sha256').update(String(a)).digest();
  const hb = crypto.createHash('sha256').update(String(b)).digest();
  return crypto.timingSafeEqual(ha, hb);
}

function isValidEmail(email) {
  return typeof email === 'string' && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim());
}

module.exports = {
  OTP_TTL_MS, OTP_MAX_ATTEMPTS, SESSION_TTL_MS, OWNER_SESSION_TTL_MS,
  newOtpCode, hashCode, newToken, timingSafeEqual, isValidEmail,
};
