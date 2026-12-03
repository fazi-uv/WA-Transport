# WA Transport — backend API

Node.js + Express API for the Sydney ride app. The React frontend lives in the
repo root and deploys to Cloudflare Pages; this `server/` folder deploys to
Render as a Web Service (root directory `server`).

## Email — which service does what (do not mix up)

| Direction | Service | Used for |
|---|---|---|
| **Outbound** | **Gmail SMTP** (`SMTP_USER` / `SMTP_PASS` / `SMTP_FROM`) | Sending the 6-digit OTP emails. This is the ONLY sender. |
| Inbound | Cloudflare Email Routing | Forwards mail arriving at `watransport.com.au` to a real inbox. It **cannot send** OTPs and is never used for sending. |
| Later | Amazon SES (email) / SNS (SMS) | Faraz creates these himself when ready; Gmail SMTP stays until then. |

Faraz confirmed: Gmail is connected, Cloudflare is connected, and email
forwarding/Gmail next steps are handled by the assistant — do not ask him for
Gmail credentials or app passwords. They go in Render env vars only.

## OTP rules (hard requirement)

- 6-digit code sent by email via Gmail SMTP, verified **server-side only**.
- **Wrong OTP = no access.** No token is issued, so no login and no booking
  is possible. The response is a clear error (`That code didn’t match…`).
- Expires after **10 minutes**, **single-use** (deleted on success, and after
  5 wrong attempts), max **5 attempts** per code, max 5 code requests per
  minute per email.
- Codes are stored only as a SHA-256 hash and are never logged.

## Driver onboarding — approval first (Faraz's rule, 3 Dec 2026)

Drivers do **not** get a direct account and do **not** get an OTP at signup.
1. The driver applies with all four: **full name, mobile, driving licence
   number, licence photo** (JPG/PNG/WebP, max 5 MB). Anything missing is
   rejected with a clear error.
2. The application sits **pending**. The owner reviews it in the admin panel
   (`GET /api/admin/drivers`), can view the licence photo, then approves or
   rejects it.
3. **Only after approval** can the driver request an OTP — the same OTP rules
   as customers (6-digit, Gmail SMTP, server-side verify, 10-min expiry,
   single-use, wrong OTP = no access). A pending/rejected driver asking for a
   code gets `ok: false` with a "still under review / not approved" message
   and **no code is sent**. Approval is re-checked at verify time too, so a
   code sent before a rejection cannot be used.
4. Rejected = no OTP, no account. The driver may apply again.

## Endpoints

| Method & path | Auth | What it does |
|---|---|---|
| `GET /api/health` | — | `{ ok, service, storage, emailConfigured, emailSender: 'gmail-smtp' }` |
| `POST /api/auth/request-otp` | — | `{ email, role?: 'customer' \| 'driver' }` → emails a 6-digit code. **Driver role is gated: only an APPROVED driver application gets a code** |
| `POST /api/auth/verify-otp` | — | `{ email, code }` → `{ ok, token, role, email }` on success only. Driver approval is re-checked here |
| `POST /api/auth/logout` | Bearer | Deletes the session |
| `POST /api/drivers/apply` | — | Submit a driver application (name, email, mobile, licence number, licence photo as a data URL). → `{ ok, applicationId, status: 'pending' }` |
| `GET /api/drivers/status?email=` | — | A driver checks their own application: `none` / `pending` / `approved` / `rejected` |
| `GET /api/fares` | — | Current fares per ride class |
| `POST /api/rides` | Bearer (customer) | Book a ride. Mobile (AU) compulsory; fare is computed server-side |
| `GET /api/rides/available` | Bearer (driver) | **Real rides only** — rides a real customer booked, status `requested`. Empty until someone books. No fake/sample rides, no fake earnings |
| `GET /api/rides/mine` | Bearer | My rides (as rider or driver) |
| `GET /api/rides/:id` | Bearer (participant) | One ride |
| `POST /api/rides/:id/accept` | Bearer (driver) | Any driver picks any requested ride |
| `POST /api/rides/:id/status` | Bearer (participant) | `accepted → en_route → arrived → in_progress → completed` (or `cancelled`) |
| `GET/POST /api/rides/:id/chat` | Bearer (participant) | Private chat — only the matched customer and driver |
| `POST /api/admin/login` | — | Owner email + password from env vars only. No default password |
| `GET/PUT /api/admin/fares` | Bearer (owner) | Read / change fares per class (`base`, `perKm`, `perMin`) |
| `GET /api/admin/drivers?status=` | Bearer (owner) | List driver applications, newest first (pending / approved / rejected) |
| `GET /api/admin/drivers/:id` | Bearer (owner) | One application |
| `GET /api/admin/drivers/:id/photo` | Bearer (owner) | The licence photo file — owner only, never public |
| `POST /api/admin/drivers/:id/approve` | Bearer (owner) | Approve — driver can now request an OTP |
| `POST /api/admin/drivers/:id/reject` | Bearer (owner) | Reject — no OTP, no account |

Ride classes are exactly **Standard, Comfort, XL, Premium**. Fare =
`base + km × perKm + min × perMin`, $9 minimum. Driver earn = 80% of fare,
computed only from a real booked ride.

## Storage

- `MONGODB_URI` set → MongoDB, database `wa-transport` by default
  (`MONGODB_DB`), on the same Atlas account as FragrancesIN.
- Not set → in-memory store (rides reset on restart) and a warning in the log.
- Driver licence photos are saved as files in `server/uploads/` (never in
  the repo, never served publicly). **Render's disk is ephemeral** — photos
  are lost on a redeploy/restart, so move to cloud storage (S3/R2) before
  relying on them long-term.

## Run locally

```bash
cd server
npm install
npm start   # listens on $PORT (default 3001)
curl localhost:3001/api/health
```

Without SMTP configured, `request-otp` returns
`{ ok: false, error: 'Email sending is not set up yet…' }` — it never
pretends an email was sent, and no code is issued.

## Deploy on Render (browser step, after the push)

- **Service type:** Web Service · **Root directory:** `server`
- **Build command:** `npm install` · **Start command:** `npm start`
- **Environment:** `NODE_ENV=production`, `MONGODB_URI`, `MONGODB_DB=wa-transport`,
  `SMTP_USER`, `SMTP_PASS`, `SMTP_FROM`, `ADMIN_EMAIL`, `ADMIN_PASSWORD`
- `render.yaml` in the repo root is a Render Blueprint with the same settings.
- After deploy, set the frontend env var `VITE_API_URL` in Cloudflare Pages
  to the Render service URL and redeploy the frontend.
