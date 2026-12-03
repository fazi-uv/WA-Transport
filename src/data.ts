// WA Transport — shared data, fares and Sydney mock data.
// Fares: fare = base + km x perKm + min x perMin, $9 minimum. Owner-changeable
// in the Admin Panel; defaults below are the launch defaults.

export interface FareRates { base: number; perKm: number; perMin: number }
export type RideClass = 'Standard' | 'Comfort' | 'XL' | 'Premium'

export const RIDE_CLASSES: { id: RideClass; blurb: string; seats: string; eta: string; photo: string }[] = [
  { id: 'Standard', blurb: 'Affordable, everyday rides', seats: '4 seats', eta: '3 min away', photo: '/images/cars/car-standard.jpg' },
  { id: 'Comfort', blurb: 'Newer cars, extra legroom', seats: '4 seats', eta: '5 min away', photo: '/images/cars/car-comfort.jpg' },
  { id: 'XL', blurb: 'Room for 6 + luggage', seats: '6 seats', eta: '7 min away', photo: '/images/cars/car-xl.jpg' },
  { id: 'Premium', blurb: 'Luxury cars, top drivers', seats: '4 seats', eta: '6 min away', photo: '/images/cars/car-premium.jpg' },
]

export const DEFAULT_FARES: Record<RideClass, FareRates> = {
  Standard: { base: 3.5, perKm: 1.45, perMin: 0.35 },
  Comfort: { base: 5.0, perKm: 1.9, perMin: 0.45 },
  XL: { base: 6.5, perKm: 2.3, perMin: 0.55 },
  Premium: { base: 9.0, perKm: 3.1, perMin: 0.7 },
}

export const MIN_FARE = 9

export function calcFare(rates: FareRates, km: number, min: number): number {
  return Math.max(MIN_FARE, rates.base + km * rates.perKm + min * rates.perMin)
}

export const aud = (n: number) => `$${n.toFixed(2)}`

export interface Place { name: string; address: string; lat: number; lng: number }

export const SYDNEY_PLACES: Place[] = [
  { name: 'Sydney CBD', address: 'George St, Sydney NSW 2000', lat: -33.8688, lng: 151.2093 },
  { name: 'Circular Quay', address: 'Circular Quay, Sydney NSW 2000', lat: -33.8618, lng: 151.2110 },
  { name: 'Bondi Beach', address: 'Campbell Parade, Bondi Beach NSW 2026', lat: -33.8915, lng: 151.2767 },
  { name: 'Sydney Airport (SYD)', address: 'Sydney Airport, Mascot NSW 2020', lat: -33.9399, lng: 151.1753 },
  { name: 'Parramatta', address: 'Church St, Parramatta NSW 2150', lat: -33.8151, lng: 151.0034 },
  { name: 'Darling Harbour', address: 'Darling Harbour, Sydney NSW 2000', lat: -33.8737, lng: 151.1985 },
  { name: 'Manly Beach', address: 'The Corso, Manly NSW 2095', lat: -33.7970, lng: 151.2880 },
  { name: 'Chatswood', address: 'Victoria Ave, Chatswood NSW 2067', lat: -33.7965, lng: 151.1833 },
  { name: 'Newtown', address: 'King St, Newtown NSW 2042', lat: -33.8986, lng: 151.1783 },
  { name: 'Surry Hills', address: 'Crown St, Surry Hills NSW 2010', lat: -33.8837, lng: 151.2112 },
  { name: 'Sydney Opera House', address: 'Bennelong Point, Sydney NSW 2000', lat: -33.8568, lng: 151.2153 },
  { name: 'Randwick', address: 'Belmore Rd, Randwick NSW 2031', lat: -33.9171, lng: 151.2423 },
]

export function haversineKm(a: Place, b: Place): number {
  const R = 6371
  const dLat = ((b.lat - a.lat) * Math.PI) / 180
  const dLng = ((b.lng - a.lng) * Math.PI) / 180
  const la1 = (a.lat * Math.PI) / 180
  const la2 = (b.lat * Math.PI) / 180
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(la1) * Math.cos(la2) * Math.sin(dLng / 2) ** 2
  return 2 * R * Math.asin(Math.sqrt(h))
}

/** Road distance/time estimate from straight-line distance (Sydney driving). */
export function estimateRoute(a: Place, b: Place): { km: number; min: number } {
  const straight = haversineKm(a, b)
  const km = Math.max(1, Math.round(straight * 1.35 * 10) / 10)
  const min = Math.max(3, Math.round((km / 32) * 60))
  return { km, min }
}

export interface Driver {
  id: string; name: string; rating: number; trips: number;
  car: string; plate: string; phone: string; etaMin: number; distanceKm: number;
}

export const SAMPLE_DRIVER: Driver = {
  id: 'drv-daniel', name: 'Daniel M.', rating: 4.92, trips: 1240,
  car: 'Toyota Camry Hybrid', plate: 'CT·27·WA', phone: '+61 412 555 018', etaMin: 3, distanceKm: 1.2,
}

export interface AvailableRide {
  id: string; pickup: string; dropoff: string; km: number; min: number;
  fare: number; earn: number; rider: string; requestedAgo: string;
}

// Legacy sample data — NOT shown anywhere in the app. The driver board loads
// real rides only from GET /api/rides/available (see api.ts).
export const AVAILABLE_RIDES: AvailableRide[] = [
  { id: 'WT-1042', pickup: 'Circular Quay', dropoff: 'Bondi Beach', km: 9.8, min: 22, fare: 24.6, earn: 19.4, rider: 'Sarah', requestedAgo: '1 min ago' },
  { id: 'WT-1043', pickup: 'Sydney Airport (SYD)', dropoff: 'Sydney CBD', km: 8.4, min: 18, fare: 21.3, earn: 16.8, rider: 'James', requestedAgo: '2 min ago' },
  { id: 'WT-1044', pickup: 'Parramatta', dropoff: 'Darling Harbour', km: 21.5, min: 32, fare: 42.8, earn: 33.9, rider: 'Aisha', requestedAgo: '3 min ago' },
  { id: 'WT-1045', pickup: 'Newtown', dropoff: 'Manly Beach', km: 16.2, min: 30, fare: 35.1, earn: 27.7, rider: 'Liam', requestedAgo: '4 min ago' },
  { id: 'WT-1046', pickup: 'Chatswood', dropoff: 'Surry Hills', km: 11.7, min: 24, fare: 27.9, earn: 22.0, rider: 'Mia', requestedAgo: '6 min ago' },
  { id: 'WT-1047', pickup: 'Bondi Beach', dropoff: 'Sydney Airport (SYD)', km: 14.3, min: 26, fare: 31.4, earn: 24.8, rider: 'Noah', requestedAgo: '8 min ago' },
]

export interface ChatMessage { id: string; from: 'me' | 'them'; text: string; time: string }

export function validateAuMobile(input: string): string | null {
  const digits = input.replace(/[^0-9]/g, '')
  if (!digits) return 'Mobile number is required — the driver needs it to reach you.'
  const norm = digits.startsWith('61') ? digits.slice(2) : digits
  if (!/^4\d{8}$/.test(norm)) return 'Enter a valid Australian mobile, e.g. +61 4XX XXX XXX or 04XX XXX XXX.'
  return null
}

export function normaliseAuMobile(input: string): string {
  const digits = input.replace(/[^0-9]/g, '')
  const norm = digits.startsWith('61') ? digits.slice(2) : digits
  return `+61 ${norm.slice(0, 3)} ${norm.slice(3, 6)} ${norm.slice(6)}`
}

const FARES_KEY = 'wa-transport-fares-v1'

export function loadFares(): Record<RideClass, FareRates> {
  try {
    const raw = localStorage.getItem(FARES_KEY)
    if (raw) return { ...DEFAULT_FARES, ...JSON.parse(raw) }
  } catch { /* ignore */ }
  return { ...DEFAULT_FARES }
}

export function saveFares(fares: Record<RideClass, FareRates>) {
  try { localStorage.setItem(FARES_KEY, JSON.stringify(fares)) } catch { /* ignore */ }
}
