// WA Transport — backend API (Node.js + Express).
// Sydney ride app. Frontend (React/Vite) lives in the repo root and deploys
// to Cloudflare Pages; this server/ folder deploys to Render as a Web Service
// with root directory "server".
//
// Email direction (do not mix up):
//   OUTBOUND OTP mail: Gmail SMTP only (SMTP_USER / SMTP_PASS / SMTP_FROM).
//   Cloudflare Email Routing is INBOUND ONLY — it forwards incoming mail to
//   an inbox and cannot send OTPs, so it is never used for sending.
//   Later: Amazon SES/SNS, created by the owner when ready.
// No secret is hardcoded anywhere in this repo. Everything sensitive comes
// from Render environment variables (see server/.env.example).

const express = require('express');
const cors = require('cors');
const fs = require('fs');
const { createStore } = require('./store');
const { isConfigured, getEmailSender, sendOtpEmail } = require('./mail');
const {
  validateApplication, saveLicencePhoto, publicApplication, uploadsDir,
} = require('./drivers');
const {
  OTP_TTL_MS, OTP_MAX_ATTEMPTS, SESSION_TTL_MS, OWNER_SESSION_TTL_MS,
  newOtpCode, hashCode, newToken, timingSafeEqual, isValidEmail,
} = require('./auth');
const {
  RIDE_CLASSES, DEFAULT_FARES, calcFare, calcEarn, validateFares, validateAuMobile,
} = require('./fares');

const PORT = Number(process.env.PORT || 3001);
const app = express();
// 8 MB body limit: a driver application carries a licence photo (max 5 MB).
// The photo itself is size-checked again in drivers.js.
app.use(express.json({ limit: '8mb' }));

// CORS: only the WA Transport frontend origins, plus localhost for dev.
const allowedOrigins = (process.env.CORS_ORIGINS || 'https://wa-transport-nextjs.pages.dev,https://watransport.com.au,https://www.watransport.com.au,http://localhost:5173,http://localhost:3000')
  .split(',').map((s) => s.trim()).filter(Boolean);
app.use(cors({
  origin(origin, cb) {
    if (!origin || allowedOrigins.includes(origin)) return cb(null, true);
    return cb(null, false);
  },
}));

// --- tiny in-memory rate limiter (per key, per window) ---
const hits = new Map();
function rateLimit(key, max, windowMs) {
  const now = Date.now();
  const list = (hits.get(key) || []).filter((t) => now - t < windowMs);
  list.push(now);
  hits.set(key, list);
  return list.length <= max;
}

let store; // set in start()
let storageKind = 'memory';

function publicRide(ride) {
  if (!ride) return null;
  const requestedAgo = timeAgo(ride.createdAt);
  return {
    id: ride.id, pickup: ride.pickup, dropoff: ride.dropoff,
    km: ride.km, min: ride.min, fare: ride.fare, earn: ride.earn,
    rider: ride.riderName || 'Rider', riderEmail: ride.riderEmail,
    riderMobile: ride.riderMobile, rideClass: ride.rideClass,
    status: ride.status, driverEmail: ride.driverEmail || null,
    driverName: ride.driverName || null, createdAt: ride.createdAt,
    requestedAgo,
  };
}

function timeAgo(iso) {
  const s = Math.max(0, Math.floor((Date.now() - new Date(iso).getTime()) / 1000));
  if (s < 60) return 'just now';
  const m = Math.floor(s / 60);
  if (m < 60) return `${m} min ago`;
  const h = Math.floor(m / 60);
  return `${h} hr ago`;
}

function isParticipant(ride, session) {
  return ride.riderEmail === session.email || ride.driverEmail === session.email;
}

// --- auth middleware: Bearer token issued by OTP verify / admin login ---
async function requireAuth(req, res, next) {
  const token = (req.headers.authorization || '').replace(/^Bearer\s+/i, '');
  if (!token) return res.status(401).json({ ok: false, error: 'Sign in first.' });
  const session = await store.getSession(token);
  if (!session || new Date(session.expiresAt).getTime() < Date.now()) {
    if (session) await store.deleteSession(token);
    return res.status(401).json({ ok: false, error: 'Session expired. Sign in again.' });
  }
  req.session = session;
  req.token = token;
  next();
}
function requireRole(role) {
  return (req, res, next) => {
    if (req.session.role !== role) return res.status(403).json({ ok: false, error: 'Not allowed.' });
    next();
  };
}

// ---------------------------------------------------------------- health
app.get('/api/health', (req, res) => {
  res.json({
    ok: true,
    service: 'wa-transport-api',
    storage: storageKind,
    emailConfigured: isConfigured(),
    // Outbound mail: Brevo HTTP API when BREVO_API_KEY is set, Gmail SMTP
    // as fallback. Cloudflare Email Routing is inbound forwarding only
    // and cannot send OTPs.
    emailSender: getEmailSender(),
    time: new Date().toISOString(),
  });
});

app.get('/', (req, res) => {
  res.json({ ok: true, service: 'wa-transport-api', docs: 'GET /api/health — endpoints under /api/auth, /api/drivers, /api/rides, /api/fares, /api/admin' });
});

// ---------------------------------------------------------------- OTP auth
// POST /api/auth/request-otp { email, role? } — role: 'customer' | 'driver'
// DRIVER GATE (Faraz's rule, 3 Dec 2026): drivers get NO OTP until the owner
// has approved their licence application. A pending / rejected / missing
// application gets a clear "under review / not approved" answer and NO code
// is sent. Customers are unaffected — direct email OTP as before.
app.post('/api/auth/request-otp', async (req, res) => {
  const email = String(req.body?.email || '').trim().toLowerCase();
  const role = req.body?.role === 'driver' ? 'driver' : 'customer';
  if (!isValidEmail(email)) return res.json({ ok: false, error: 'Enter a valid email address.' });
  if (role === 'driver') {
    const latest = await store.getLatestDriverApplication(email);
    const approved = await store.getApprovedDriverApplication(email);
    if (!approved) {
      if (!latest) {
        return res.json({ ok: false, driverStatus: 'none', error: 'Drivers need approval first. Apply with your name, mobile, licence number and a photo of your licence — the owner reviews it before any sign-in code is sent.' });
      }
      if (latest.status === 'pending') {
        return res.json({ ok: false, driverStatus: 'pending', error: 'Your driver application is still under review. You’ll get your sign-in code by email after the owner approves it.' });
      }
      return res.json({ ok: false, driverStatus: 'rejected', error: 'Your driver application was not approved, so no sign-in code can be sent. Contact the owner if you think this is a mistake.' });
    }
  }
  if (!rateLimit(`otp:${email}`, 5, 60 * 1000)) {
    return res.json({ ok: false, error: 'Too many codes requested. Wait a minute and try again.' });
  }
  if (!isConfigured()) {
    return res.json({ ok: false, error: 'Email sending is not set up yet. The owner needs to add the email details (Brevo API key or Gmail SMTP) in Render.' });
  }
  const code = newOtpCode();
  await store.saveOtp(email, {
    codeHash: hashCode(code), role,
    expiresAt: new Date(Date.now() + OTP_TTL_MS).toISOString(), attempts: 0,
  });
  const result = await sendOtpEmail(email, code);
  if (!result.sent) {
    await store.deleteOtp(email);
    return res.json({ ok: false, error: result.error });
  }
  res.json({ ok: true, emailSent: true });
});

// POST /api/auth/verify-otp { email, code } -> { ok, token, role, email }
app.post('/api/auth/verify-otp', async (req, res) => {
  const email = String(req.body?.email || '').trim().toLowerCase();
  const code = String(req.body?.code || '').trim();
  if (!isValidEmail(email) || !/^\d{6}$/.test(code)) {
    return res.json({ ok: false, error: 'Enter the 6-digit code from your email.' });
  }
  const record = await store.getOtp(email);
  if (!record) return res.json({ ok: false, error: 'No code was requested for this email, or it expired. Request a new one.' });
  if (new Date(record.expiresAt).getTime() < Date.now()) {
    await store.deleteOtp(email);
    return res.json({ ok: false, error: 'That code expired. Request a new one.' });
  }
  if (record.attempts >= OTP_MAX_ATTEMPTS) {
    await store.deleteOtp(email);
    return res.json({ ok: false, error: 'Too many wrong attempts. Request a new code.' });
  }
  if (hashCode(code) !== record.codeHash) {
    await store.saveOtp(email, { ...record, attempts: record.attempts + 1 });
    return res.json({ ok: false, error: 'That code didn’t match. Check your email and try again.' });
  }
  // Driver re-check: approval must still hold at verify time. If the owner
  // rejected the application after the code was sent, the code is dead.
  if (record.role === 'driver' && !(await store.getApprovedDriverApplication(email))) {
    await store.deleteOtp(email);
    return res.json({ ok: false, error: 'Your driver application is no longer approved, so this code cannot be used.' });
  }
  await store.deleteOtp(email);
  const token = newToken();
  const session = {
    email, role: record.role || 'customer',
    expiresAt: new Date(Date.now() + SESSION_TTL_MS).toISOString(),
  };
  await store.saveSession(token, session);
  res.json({ ok: true, token, role: session.role, email });
});

// POST /api/auth/logout
app.post('/api/auth/logout', requireAuth, async (req, res) => {
  await store.deleteSession(req.token);
  res.json({ ok: true });
});

// ---------------------------------------------------------------- driver onboarding
// Approval-first: no direct driver account, no OTP at signup. The applicant
// submits name + mobile + licence number + licence photo; the owner reviews;
// only an APPROVED driver can request an OTP (see the gate above).
// POST /api/drivers/apply { name, email, mobile, licenceNumber, licencePhoto }
app.post('/api/drivers/apply', async (req, res) => {
  const checked = validateApplication(req.body || {}, validateAuMobile, isValidEmail);
  if (!checked.ok) return res.status(400).json({ ok: false, error: checked.error });
  const { name, email, mobile, licenceNumber } = checked.value;
  if (!rateLimit(`apply:${email}`, 5, 60 * 60 * 1000)) {
    return res.json({ ok: false, error: 'Too many applications from this email. Try again later.' });
  }
  const latest = await store.getLatestDriverApplication(email);
  if (latest && latest.status === 'pending') {
    return res.json({ ok: false, status: 'pending', applicationId: latest.id, error: 'You already have an application under review. Wait for the owner’s decision — no new application is needed.' });
  }
  if (latest && latest.status === 'approved') {
    return res.json({ ok: false, status: 'approved', applicationId: latest.id, error: 'Your application is already approved. Request your sign-in code instead of applying again.' });
  }
  const { key, n } = await store.nextDriverSeq();
  const id = `DA-${key}-${String(n).padStart(4, '0')}`;
  const now = new Date().toISOString();
  let photo;
  try {
    photo = saveLicencePhoto(id, checked.photo);
  } catch (err) {
    console.error('[wa-transport] licence photo save failed:', err && err.message ? err.message : err);
    return res.status(500).json({ ok: false, error: 'Could not save your licence photo. Try again.' });
  }
  const app = {
    id, name, email, mobile, licenceNumber,
    licencePhotoPath: photo.path, licencePhotoMime: photo.mime,
    status: 'pending', createdAt: now, updatedAt: now,
    reviewedAt: null, reviewNote: null,
  };
  await store.createDriverApplication(app);
  res.status(201).json({ ok: true, applicationId: id, status: 'pending' });
});

// GET /api/drivers/status?email= — a driver checks their own application.
app.get('/api/drivers/status', async (req, res) => {
  const email = String(req.query?.email || '').trim().toLowerCase();
  if (!isValidEmail(email)) return res.json({ ok: false, error: 'Enter a valid email address.' });
  const latest = await store.getLatestDriverApplication(email);
  if (!latest) return res.json({ ok: true, status: 'none' });
  res.json({ ok: true, status: latest.status, applicationId: latest.id, reviewedAt: latest.reviewedAt || null });
});

// ---------------------------------------------------------------- fares
// GET /api/fares — current owner-set fares (public, read-only).
app.get('/api/fares', async (req, res) => {
  res.json({ ok: true, fares: await store.getFares(), minFare: 9 });
});

// ---------------------------------------------------------------- rides
// POST /api/rides — customer books a ride. Contact number is compulsory.
app.post('/api/rides', requireAuth, async (req, res) => {
  const { pickup, dropoff, rideClass, km, min, mobile, riderName } = req.body || {};
  if (typeof pickup !== 'string' || !pickup.trim()) return res.status(400).json({ ok: false, error: 'Pickup is required.' });
  if (typeof dropoff !== 'string' || !dropoff.trim()) return res.status(400).json({ ok: false, error: 'Drop-off is required.' });
  if (!RIDE_CLASSES.includes(rideClass)) return res.status(400).json({ ok: false, error: 'Ride class must be Standard, Comfort, XL or Premium.' });
  const kmNum = Number(km);
  const minNum = Number(min);
  if (!Number.isFinite(kmNum) || kmNum <= 0 || !Number.isFinite(minNum) || minNum <= 0) {
    return res.status(400).json({ ok: false, error: 'Distance and time are required.' });
  }
  const riderMobile = validateAuMobile(mobile);
  if (!riderMobile) return res.status(400).json({ ok: false, error: 'A valid Australian mobile is required — the driver needs it to reach you.' });

  const fares = await store.getFares();
  const fare = calcFare(fares[rideClass], kmNum, minNum);
  const { key, n } = await store.nextRideSeq();
  const id = `WT-${key}-${String(n).padStart(4, '0')}`;
  const now = new Date().toISOString();
  const ride = {
    id, pickup: pickup.trim(), dropoff: dropoff.trim(), rideClass,
    km: Math.round(kmNum * 10) / 10, min: Math.round(minNum),
    fare, earn: calcEarn(fare),
    riderEmail: req.session.email,
    riderName: typeof riderName === 'string' && riderName.trim() ? riderName.trim().slice(0, 60) : req.session.email.split('@')[0],
    riderMobile, status: 'requested',
    driverEmail: null, driverName: null,
    createdAt: now, updatedAt: now,
  };
  await store.createRide(ride);
  res.status(201).json({ ok: true, ride: publicRide(ride) });
});

// GET /api/rides/available — drivers' board. REAL rides only: only rides a
// real customer booked, status 'requested'. Empty until someone books.
app.get('/api/rides/available', requireAuth, requireRole('driver'), async (req, res) => {
  const rides = await store.listAvailable();
  res.json(rides.map(publicRide));
});

// GET /api/rides/mine — my rides, customer or driver.
app.get('/api/rides/mine', requireAuth, async (req, res) => {
  const rides = await store.listMine(req.session.email);
  res.json(rides.map(publicRide));
});

// GET /api/rides/:id — only the rider or the assigned driver.
app.get('/api/rides/:id', requireAuth, async (req, res) => {
  const ride = await store.getRide(req.params.id);
  if (!ride) return res.status(404).json({ ok: false, error: 'Ride not found.' });
  if (!isParticipant(ride, req.session) && req.session.role !== 'owner') {
    return res.status(403).json({ ok: false, error: 'Not your ride.' });
  }
  res.json({ ok: true, ride: publicRide(ride) });
});

// POST /api/rides/:id/accept — any driver can pick any requested ride.
app.post('/api/rides/:id/accept', requireAuth, requireRole('driver'), async (req, res) => {
  const ride = await store.getRide(req.params.id);
  if (!ride) return res.status(404).json({ ok: false, error: 'Ride not found.' });
  if (ride.status !== 'requested') {
    return res.status(409).json({ ok: false, error: `This ride is no longer available (status: ${ride.status}).` });
  }
  const driverName = typeof req.body?.driverName === 'string' && req.body.driverName.trim()
    ? req.body.driverName.trim().slice(0, 60) : req.session.email.split('@')[0];
  const updated = await store.updateRide(ride.id, { status: 'accepted', driverEmail: req.session.email, driverName });
  res.json({ ok: true, ride: publicRide(updated) });
});

// POST /api/rides/:id/status — driver moves the ride along.
const NEXT_STATUS = {
  accepted: ['en_route', 'cancelled'],
  en_route: ['arrived', 'cancelled'],
  arrived: ['in_progress', 'cancelled'],
  in_progress: ['completed'],
  completed: [],
  cancelled: [],
};
app.post('/api/rides/:id/status', requireAuth, async (req, res) => {
  const ride = await store.getRide(req.params.id);
  if (!ride) return res.status(404).json({ ok: false, error: 'Ride not found.' });
  if (!isParticipant(ride, req.session)) return res.status(403).json({ ok: false, error: 'Not your ride.' });
  const next = req.body?.status;
  if (req.session.role === 'customer' && next !== 'cancelled') {
    return res.status(403).json({ ok: false, error: 'Only the driver updates trip progress. You can cancel the ride.' });
  }
  if (!NEXT_STATUS[ride.status]?.includes(next)) {
    return res.status(409).json({ ok: false, error: `Cannot move a ${ride.status} ride to ${next || 'that status'}.` });
  }
  const updated = await store.updateRide(ride.id, { status: next });
  res.json({ ok: true, ride: publicRide(updated) });
});

// Private chat — only the matched customer and driver, per ride.
// GET /api/rides/:id/chat, POST /api/rides/:id/chat { text }
app.get('/api/rides/:id/chat', requireAuth, async (req, res) => {
  const ride = await store.getRide(req.params.id);
  if (!ride) return res.status(404).json({ ok: false, error: 'Ride not found.' });
  if (!isParticipant(ride, req.session)) return res.status(403).json({ ok: false, error: 'This chat is private to the matched customer and driver.' });
  res.json(await store.listMessages(ride.id));
});

app.post('/api/rides/:id/chat', requireAuth, async (req, res) => {
  const ride = await store.getRide(req.params.id);
  if (!ride) return res.status(404).json({ ok: false, error: 'Ride not found.' });
  if (!isParticipant(ride, req.session)) return res.status(403).json({ ok: false, error: 'This chat is private to the matched customer and driver.' });
  const text = String(req.body?.text || '').trim();
  if (!text || text.length > 1000) return res.status(400).json({ ok: false, error: 'Message must be 1–1000 characters.' });
  const msg = {
    id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    from: req.session.email, role: req.session.role,
    text, createdAt: new Date().toISOString(),
  };
  await store.addMessage(ride.id, msg);
  res.status(201).json({ ok: true, message: msg });
});

// ---------------------------------------------------------------- owner admin
// POST /api/admin/login { email, password } — checked ONLY here, against
// ADMIN_EMAIL / ADMIN_PASSWORD env vars. No default password exists: if the
// env vars are not set, login always fails.
app.post('/api/admin/login', async (req, res) => {
  const email = String(req.body?.email || '').trim().toLowerCase();
  const password = String(req.body?.password || '');
  const adminEmail = (process.env.ADMIN_EMAIL || '').trim().toLowerCase();
  const adminPassword = process.env.ADMIN_PASSWORD || '';
  if (!adminEmail || !adminPassword) {
    return res.status(503).json({ ok: false, error: 'Owner login is not set up yet. Set ADMIN_EMAIL and ADMIN_PASSWORD in Render.' });
  }
  if (email !== adminEmail || !timingSafeEqual(password, adminPassword)) {
    return res.json({ ok: false, error: 'Owner login failed. Check your email and password.' });
  }
  const token = newToken();
  await store.saveSession(token, {
    email, role: 'owner',
    expiresAt: new Date(Date.now() + OWNER_SESSION_TTL_MS).toISOString(),
  });
  res.json({ ok: true, token, role: 'owner', email });
});

// GET /api/admin/fares, PUT /api/admin/fares { fares } — owner only.
app.get('/api/admin/fares', requireAuth, requireRole('owner'), async (req, res) => {
  res.json({ ok: true, fares: await store.getFares() });
});

app.put('/api/admin/fares', requireAuth, requireRole('owner'), async (req, res) => {
  const fares = validateFares(req.body?.fares);
  if (!fares) return res.status(400).json({ ok: false, error: 'Fares must include base, perKm and perMin (numbers ≥ 0) for Standard, Comfort, XL and Premium.' });
  await store.setFares(fares);
  res.json({ ok: true, fares });
});

// --- driver applications review (owner only) ---
// GET /api/admin/drivers?status=pending|approved|rejected — newest first.
app.get('/api/admin/drivers', requireAuth, requireRole('owner'), async (req, res) => {
  const status = ['pending', 'approved', 'rejected'].includes(String(req.query?.status || ''))
    ? String(req.query.status) : undefined;
  const list = await store.listDriverApplications(status);
  res.json({ ok: true, applications: list.map(publicApplication) });
});

// GET /api/admin/drivers/:id — one application (owner only).
app.get('/api/admin/drivers/:id', requireAuth, requireRole('owner'), async (req, res) => {
  const app = await store.getDriverApplication(req.params.id);
  if (!app) return res.status(404).json({ ok: false, error: 'Application not found.' });
  res.json({ ok: true, application: publicApplication(app) });
});

// GET /api/admin/drivers/:id/photo — the licence photo, owner only.
// The photo is never served publicly; it lives in server/uploads/.
app.get('/api/admin/drivers/:id/photo', requireAuth, requireRole('owner'), async (req, res) => {
  const app = await store.getDriverApplication(req.params.id);
  if (!app) return res.status(404).json({ ok: false, error: 'Application not found.' });
  if (!app.licencePhotoPath) return res.status(404).json({ ok: false, error: 'No licence photo saved for this application.' });
  const filePath = app.licencePhotoPath;
  // Safety: the stored path must stay inside the uploads folder.
  const base = uploadsDir();
  if (!filePath.startsWith(base)) return res.status(403).json({ ok: false, error: 'Photo unavailable.' });
  if (!fs.existsSync(filePath)) {
    return res.status(410).json({ ok: false, error: 'Licence photo is no longer on this server (uploads are lost on a Render redeploy — ask the driver to re-apply with the photo).' });
  }
  res.type(app.licencePhotoMime || 'image/jpeg');
  res.sendFile(filePath);
});

// POST /api/admin/drivers/:id/approve — owner approves; the driver can now
// request an OTP. Approving a rejected application re-opens it.
app.post('/api/admin/drivers/:id/approve', requireAuth, requireRole('owner'), async (req, res) => {
  const app = await store.getDriverApplication(req.params.id);
  if (!app) return res.status(404).json({ ok: false, error: 'Application not found.' });
  const updated = await store.updateDriverApplication(app.id, {
    status: 'approved', reviewedAt: new Date().toISOString(),
    reviewNote: typeof req.body?.note === 'string' ? req.body.note.trim().slice(0, 200) : null,
  });
  res.json({ ok: true, application: publicApplication(updated) });
});

// POST /api/admin/drivers/:id/reject — owner rejects; no OTP, no account.
app.post('/api/admin/drivers/:id/reject', requireAuth, requireRole('owner'), async (req, res) => {
  const app = await store.getDriverApplication(req.params.id);
  if (!app) return res.status(404).json({ ok: false, error: 'Application not found.' });
  const updated = await store.updateDriverApplication(app.id, {
    status: 'rejected', reviewedAt: new Date().toISOString(),
    reviewNote: typeof req.body?.note === 'string' ? req.body.note.trim().slice(0, 200) : null,
  });
  res.json({ ok: true, application: publicApplication(updated) });
});

app.use((req, res) => res.status(404).json({ ok: false, error: 'Not found.' }));
app.use((err, req, res, next) => {
  console.error('[wa-transport] error:', err && err.message ? err.message : err);
  res.status(500).json({ ok: false, error: 'Something went wrong. Try again.' });
});

async function start() {
  try {
    const created = await createStore();
    store = created.store;
    storageKind = created.kind;
  } catch (err) {
    console.error('[wa-transport] MongoDB connect failed, falling back to memory:', err && err.message ? err.message : err);
    delete process.env.MONGODB_URI;
    const created = await createStore();
    store = created.store;
    storageKind = 'memory';
  }
  app.listen(PORT, () => {
    console.log(`[wa-transport] API listening on port ${PORT} (storage: ${storageKind}, email: ${isConfigured() ? `${getEmailSender()} configured` : 'NOT configured — OTP will not send'})`);
  });
}

if (require.main === module) start();
module.exports = { app };
