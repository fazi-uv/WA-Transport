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

## Endpoints

| Method & path | Auth | What it does |
|---|---|---|
| `GET /api/health` | — | `{ ok, service, storage, emailConfigured, emailSender: 'gmail-smtp' }` |
| `POST /api/auth/request-otp` | — | `{ email, role?: 'customer' \| 'driver' }` → emails a 6-digit code |
| `POST /api/auth/verify-otp` | — | `{ email, code }` → `{ ok, token, role, email }` on success only |
| `POST /api/auth/logout` | Bearer | Deletes the session |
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

Ride classes are exactly **Standard, Comfort, XL, Premium**. Fare =
`base + km × perKm + min × perMin`, $9 minimum. Driver earn = 80% of fare,
computed only from a real booked ride.

## Storage

- `MONGODB_URI` set → MongoDB, database `wa-transport` by default
  (`MONGODB_DB`), on the same Atlas account as FragrancesIN.
- Not set → in-memory store (rides reset on restart) and a warning in the log.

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
