// WA Transport — driver onboarding (approval-first).
//
// Faraz's rule (3 Dec 2026): a person who wants to drive does NOT get a
// direct account and does NOT get an OTP at signup. First they apply with
//   full name, mobile number, driving licence number, licence photo
// The owner reviews the application; ONLY after approval does the driver get
// an OTP (same rules as customers: 6-digit, server-side verify, 10-min
// expiry, single-use, wrong OTP = no access). Rejected = no OTP, no account.
//
// Licence photos are stored as files in server/uploads/ (UPLOADS_DIR env
// override). That folder is NOT in the repo (see .gitignore) and is never
// served publicly — only the owner can fetch a photo, via an authenticated
// admin endpoint. NOTE: Render's disk is ephemeral, so photos stored there
// are lost on a redeploy/restart. That is acceptable for launch; move to
// cloud storage (e.g. S3 / Cloudflare R2) before relying on it long-term.

const fs = require('fs');
const path = require('path');

const MAX_PHOTO_BYTES = 5 * 1024 * 1024; // 5 MB
const ALLOWED_PHOTO_TYPES = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
};

function uploadsDir() {
  return process.env.UPLOADS_DIR || path.join(__dirname, 'uploads');
}

function ensureUploadsDir() {
  fs.mkdirSync(uploadsDir(), { recursive: true });
}

/** Parse a "data:image/...;base64,..." licence photo. Returns { ok, mime, ext, buffer } or { ok: false, error }. */
function parseLicencePhoto(input) {
  if (typeof input !== 'string' || !input.startsWith('data:image/')) {
    return { ok: false, error: 'A photo of your driving licence is required.' };
  }
  const match = /^data:(image\/[a-z]+);base64,([A-Za-z0-9+/=]+)$/.exec(input.trim());
  if (!match) return { ok: false, error: 'That licence photo could not be read. Upload a JPG, PNG or WebP photo.' };
  const mime = match[1].toLowerCase();
  const ext = ALLOWED_PHOTO_TYPES[mime];
  if (!ext) return { ok: false, error: 'Licence photo must be a JPG, PNG or WebP image.' };
  const buffer = Buffer.from(match[2], 'base64');
  if (buffer.length === 0 || buffer.length > MAX_PHOTO_BYTES) {
    return { ok: false, error: 'Licence photo must be under 5 MB.' };
  }
  return { ok: true, mime, ext, buffer };
}

/** Validate the four required application fields. Returns { ok, value } or { ok: false, error }. */
function validateApplication(body, validateAuMobile, isValidEmail) {
  const name = typeof body?.name === 'string' ? body.name.trim() : '';
  const email = typeof body?.email === 'string' ? body.email.trim().toLowerCase() : '';
  const licenceNumber = typeof body?.licenceNumber === 'string'
    ? body.licenceNumber.trim().toUpperCase().replace(/[\s-]/g, '') : '';
  if (name.length < 2 || name.length > 80) {
    return { ok: false, error: 'Enter your full name as it appears on your licence.' };
  }
  if (!isValidEmail(email)) return { ok: false, error: 'Enter a valid email address.' };
  const mobile = validateAuMobile(body?.mobile);
  if (!mobile) return { ok: false, error: 'Enter a valid Australian mobile number (04XX XXX XXX).' };
  if (!/^[A-Z0-9]{4,20}$/.test(licenceNumber)) {
    return { ok: false, error: 'Enter your driving licence number (letters and numbers only).' };
  }
  const photo = parseLicencePhoto(body?.licencePhoto);
  if (!photo.ok) return photo;
  return { ok: true, value: { name, email, mobile, licenceNumber }, photo };
}

/** Save a parsed licence photo to disk. Returns { path, mime }. */
function saveLicencePhoto(applicationId, parsed) {
  ensureUploadsDir();
  const filename = `${applicationId}.${parsed.ext}`;
  const filePath = path.join(uploadsDir(), filename);
  fs.writeFileSync(filePath, parsed.buffer);
  return { path: filePath, mime: parsed.mime };
}

/** Public view of an application — never includes the photo file path. */
function publicApplication(app) {
  if (!app) return null;
  return {
    id: app.id, name: app.name, email: app.email, mobile: app.mobile,
    licenceNumber: app.licenceNumber, status: app.status,
    hasLicencePhoto: Boolean(app.licencePhotoPath),
    createdAt: app.createdAt, reviewedAt: app.reviewedAt || null,
    reviewNote: app.reviewNote || null,
  };
}

module.exports = {
  MAX_PHOTO_BYTES, ALLOWED_PHOTO_TYPES, uploadsDir,
  parseLicencePhoto, validateApplication, saveLicencePhoto, publicApplication,
};
