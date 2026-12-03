# WA Transport — React frontend

Uber-style ride app for Sydney, Australia. Launch city: Sydney. Domain: **watransport.com.au** (Cloudflare zone, active).

- **Customer**: welcome → email OTP sign-in (6-digit code) → booking with Sydney pickup/drop-off autocomplete → 4 ride classes (Standard, Comfort, XL, Premium) → finding driver → live trip tracking → receipt with rating/tip → My Rides, Payments, Profile.
- **Driver** (separate sign-in + dashboard): go-online home with Sydney demand map, **Available Rides board** (every live ride — any driver picks any ride), job requests, job flow, earnings, NSW documents.
- **Owner Admin Panel** (separate owner email + password login — verified ONLY on the backend, never in this frontend): owner-changeable fares per class, live example fares, Save / Reset.
- **Private chat**: only the customer and the driver who accepted their ride.
- **Fares**: `fare = base + km × per-km + min × per-minute`, $9 minimum.

## Run

```bash
npm install
npm run dev     # local dev
npm run build   # production build (dist/)
```

## Configuration (.env — never commit secrets)

```bash
VITE_API_URL=                 # Node backend on Render, e.g. https://wa-transport-api.onrender.com
VITE_GOOGLE_MAPS_API_KEY=     # Maps JavaScript API + Places (AU-restricted)
```

- No `VITE_API_URL` → demo/mock mode: bookings, OTP and fares run locally (any 6 digits verify the OTP in demo mode only).
- No `VITE_GOOGLE_MAPS_API_KEY` → built-in Sydney places autocomplete + drawn map fallback.
- No API key, password or credential is hardcoded anywhere in this repo.

## Deploy

- **Cloudflare Pages** (frontend): project `wa-transport` linked to this repo, build command `npm run build`, output directory `dist`, live at `wa-transport.pages.dev`. Custom domain `watransport.com.au` (already on Cloudflare). SPA fallback is in `public/_redirects`.
- **Backend**: Node.js on Render — built separately; the frontend calls `VITE_API_URL` (`/api/auth/*`, `/api/admin/*`, `/api/rides/*`).
- **Email OTP**: sent from the owner's Gmail via Gmail SMTP on the backend (app password in Render env vars). Later: Amazon SES for email, SNS for SMS.
