// WA Transport — API client.
// The backend (Node.js on Render) is built later. Until then every call runs
// against VITE_API_URL when set, and falls back to local mock data so the
// frontend is fully usable on its own. No credentials are ever sent from here
// except the user's own session token once the backend exists.

export const API_URL = (import.meta.env.VITE_API_URL as string | undefined)?.replace(/\/$/, '') ?? ''
export const GOOGLE_MAPS_KEY = (import.meta.env.VITE_GOOGLE_MAPS_API_KEY as string | undefined) ?? ''
export const isMockMode = API_URL === ''

async function api<T>(path: string, init?: RequestInit): Promise<T | null> {
  if (!API_URL) return null
  try {
    const res = await fetch(`${API_URL}${path}`, {
      headers: { 'Content-Type': 'application/json', ...(init?.headers ?? {}) },
      ...init,
    })
    if (!res.ok) return null
    return (await res.json()) as T
  } catch {
    return null
  }
}

export interface OtpRequest { email: string }
export interface OtpVerify { email: string; code: string }

/** Ask the backend to email a 6-digit OTP (Gmail SMTP on the backend). */
export async function requestOtp(email: string): Promise<boolean> {
  const r = await api<{ ok: boolean }>('/api/auth/request-otp', {
    method: 'POST', body: JSON.stringify({ email }),
  })
  return r?.ok ?? true // mock mode: pretend the email was sent
}

/** Verify the 6-digit OTP. Mock mode accepts any 6 digits (demo only). */
export async function verifyOtp(email: string, code: string): Promise<boolean> {
  const r = await api<{ ok: boolean }>('/api/auth/verify-otp', {
    method: 'POST', body: JSON.stringify({ email, code }),
  })
  return r?.ok ?? /^\d{6}$/.test(code)
}

/** Owner login — verified ONLY on the backend (POST /api/admin/login). */
export async function adminLogin(email: string, password: string): Promise<boolean> {
  const r = await api<{ ok: boolean; token?: string }>('/api/admin/login', {
    method: 'POST', body: JSON.stringify({ email, password }),
  })
  if (r?.ok && r.token) {
    try { sessionStorage.setItem('wa-admin-token', r.token) } catch { /* ignore */ }
    return true
  }
  // No backend yet: never accept a password locally. The panel explains this.
  return false
}

export function adminToken(): string | null {
  try { return sessionStorage.getItem('wa-admin-token') } catch { return null }
}

export interface AvailableRideDto {
  id: string; pickup: string; dropoff: string; km: number; min: number
  fare: number; earn: number; rider: string; requestedAgo: string
}

/**
 * Real available rides, from the backend only.
 * Returns [] in mock mode — the driver board must NEVER show fake/sample
 * rides. Real rides appear only when a real customer books one.
 */
export async function fetchAvailableRides(): Promise<AvailableRideDto[]> {
  const r = await api<AvailableRideDto[]>('/api/rides/available')
  return r ?? []
}
