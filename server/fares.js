// WA Transport — fare rules (must match the frontend in src/data.ts).
// fare = base + km x perKm + min x perMin, $9 minimum.
// Only the owner can change these, via PUT /api/admin/fares.

const RIDE_CLASSES = ['Standard', 'Comfort', 'XL', 'Premium'];
const MIN_FARE = 9;

const DEFAULT_FARES = {
  Standard: { base: 3.5, perKm: 1.45, perMin: 0.35 },
  Comfort: { base: 5.0, perKm: 1.9, perMin: 0.45 },
  XL: { base: 6.5, perKm: 2.3, perMin: 0.55 },
  Premium: { base: 9.0, perKm: 3.1, perMin: 0.7 },
};

// Driver keeps 80% of the fare. No fake earnings anywhere — this is only
// ever computed from a real booked ride.
const DRIVER_SHARE = 0.8;

function calcFare(rates, km, min) {
  const n = rates.base + km * rates.perKm + min * rates.perMin;
  return Math.round(Math.max(MIN_FARE, n) * 100) / 100;
}

function calcEarn(fare) {
  return Math.round(fare * DRIVER_SHARE * 100) / 100;
}

function validateFares(input) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) return null;
  const out = {};
  for (const cls of RIDE_CLASSES) {
    const r = input[cls];
    if (!r || typeof r !== 'object') return null;
    const base = Number(r.base);
    const perKm = Number(r.perKm);
    const perMin = Number(r.perMin);
    if (![base, perKm, perMin].every((v) => Number.isFinite(v) && v >= 0)) return null;
    out[cls] = { base, perKm, perMin };
  }
  return out;
}

function validateAuMobile(input) {
  if (typeof input !== 'string') return null;
  const digits = input.replace(/[^0-9]/g, '');
  if (!digits) return null;
  // Accept +61 4XX XXX XXX, 04XX XXX XXX, and 4XX XXX XXX.
  let norm = digits;
  if (norm.startsWith('61')) norm = norm.slice(2);
  if (norm.startsWith('0')) norm = norm.slice(1);
  if (!/^4\d{8}$/.test(norm)) return null;
  return `+61 ${norm.slice(0, 3)} ${norm.slice(3, 6)} ${norm.slice(6)}`;
}

module.exports = { RIDE_CLASSES, MIN_FARE, DEFAULT_FARES, DRIVER_SHARE, calcFare, calcEarn, validateFares, validateAuMobile };
