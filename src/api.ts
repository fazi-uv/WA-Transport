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

export interface OtpResult { ok: boolean; error?: string; driverStatus?: string }

/**
 * Ask the backend to email a 6-digit OTP (Gmail SMTP on the backend).
 * Drivers are gated: the backend only sends a code for an APPROVED driver
 * application (pending / rejected / no application -> ok: false, no code).
 * Customers are unaffected — direct OTP as before.
 */
export async function requestOtp(email: string, role: 'customer' | 'driver' = 'customer'): Promise<OtpResult> {
  const r = await api<OtpResult>('/api/auth/request-otp', {
    method: 'POST', body: JSON.stringify({ email, role }),
  })
  return r ?? { ok: true } // mock mode: pretend the email was sent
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

/** Owner-authenticated call (admin token in the Authorization header). */
export async function adminApi<T>(path: string, init?: RequestInit): Promise<T | null> {
  const token = adminToken()
  if (!API_URL || !token) return null
  try {
    const res = await fetch(`${API_URL}${path}`, {
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}`, ...(init?.headers ?? {}) },
      ...init,
    })
    if (!res.ok) return null
    return (await res.json()) as T
  } catch {
    return null
  }
}

export interface DriverApplicationDto {
  id: string; name: string; email: string; mobile: string; licenceNumber: string
  status: 'pending' | 'approved' | 'rejected'; hasLicencePhoto: boolean
  createdAt: string; reviewedAt: string | null; reviewNote: string | null
}

export interface DriverApplicationInput {
  name: string; email: string; mobile: string; licenceNumber: string
  licencePhoto: string // data URL (JPG/PNG/WebP, max 5 MB)
}

export interface DriverApplicationResult { ok: boolean; applicationId?: string; status?: string; error?: string }

/**
 * Submit a driver application (name, mobile, licence number, licence photo).
 * No account and no OTP at this point — the owner reviews first.
 * Mock mode (no backend): stores a demo application locally.
 */
export async function submitDriverApplication(input: DriverApplicationInput): Promise<DriverApplicationResult> {
  if (!API_URL) {
    try {
      localStorage.setItem('wa-driver-application', JSON.stringify({ email: input.email, status: 'pending', applicationId: 'DA-DEMO-0001' }))
    } catch { /* ignore */ }
    return { ok: true, applicationId: 'DA-DEMO-0001', status: 'pending' }
  }
  const r = await api<DriverApplicationResult>('/api/drivers/apply', {
    method: 'POST', body: JSON.stringify(input),
  })
  return r ?? { ok: false, error: 'Could not reach the backend. Try again.' }
}

/** A driver checks their own application status. */
export async function getDriverApplicationStatus(email: string): Promise<{ ok: boolean; status?: string; applicationId?: string; error?: string }> {
  if (!API_URL) {
    try {
      const raw = localStorage.getItem('wa-driver-application')
      if (raw) {
        const saved = JSON.parse(raw)
        if (saved.email === email) return { ok: true, status: saved.status, applicationId: saved.applicationId }
      }
    } catch { /* ignore */ }
    return { ok: true, status: 'none' }
  }
  const r = await api<{ ok: boolean; status?: string; applicationId?: string; error?: string }>(`/api/drivers/status?email=${encodeURIComponent(email)}`)
  return r ?? { ok: false, error: 'Could not reach the backend. Try again.' }
}

/** Demo helper (mock mode only): mark the local demo application approved. */
export function demoApproveDriverApplication(): void {
  try {
    const raw = localStorage.getItem('wa-driver-application')
    if (raw) {
      const saved = JSON.parse(raw)
      localStorage.setItem('wa-driver-application', JSON.stringify({ ...saved, status: 'approved' }))
    }
  } catch { /* ignore */ }
}

/** Owner: list driver applications (pending first is handled by the caller). */
export async function listDriverApplications(status?: string): Promise<DriverApplicationDto[]> {
  const q = status ? `?status=${encodeURIComponent(status)}` : ''
  const r = await adminApi<{ ok: boolean; applications: DriverApplicationDto[] }>(`/api/admin/drivers${q}`)
  return r?.applications ?? []
}

/** Owner: approve or reject a driver application. */
export async function reviewDriverApplication(id: string, decision: 'approved' | 'rejected', note?: string): Promise<{ ok: boolean; error?: string }> {
  const r = await adminApi<{ ok: boolean; error?: string }>(`/api/admin/drivers/${id}/${decision === 'approved' ? 'approve' : 'reject'}`, {
    method: 'POST', body: JSON.stringify({ note: note ?? '' }),
  })
  return r ?? { ok: false, error: 'Could not reach the backend. Try again.' }
}

/** Owner: fetch a licence photo as a blob URL (owner token required). */
export async function fetchLicencePhotoUrl(id: string): Promise<string | null> {
  const token = adminToken()
  if (!API_URL || !token) return null
  try {
    const res = await fetch(`${API_URL}/api/admin/drivers/${id}/photo`, {
      headers: { Authorization: `Bearer ${token}` },
    })
    if (!res.ok) return null
    return URL.createObjectURL(await res.blob())
  } catch {
    return null
  }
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
