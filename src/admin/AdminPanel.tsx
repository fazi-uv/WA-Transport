// Owner-only Admin Panel — separate from customer/driver sign-in.
// Owner logs in with email + password. That password is NEVER checked in this
// frontend: it is verified only by the Node.js backend (POST /api/admin/login)
// which issues a short-lived owner session. PUT /api/admin/fares accepts only
// that session. No demo credentials ship in this page.
// Demo mode (no backend yet): any email + password opens a clearly-labelled
// DEMO preview of the panel so the owner can see the fare controls.
// The panel also reviews driver applications: drivers apply first (name,
// mobile, licence number, licence photo) and only an APPROVED driver can
// request an OTP — the owner approves or rejects each application here.
import { useEffect, useState } from 'react'
import { DEFAULT_FARES, RIDE_CLASSES, aud, calcFare, loadFares, saveFares, type FareRates, type RideClass } from '../data'
import { API_URL, adminApi, adminLogin, fetchLicencePhotoUrl, isMockMode, listDriverApplications, reviewDriverApplication, type DriverApplicationDto } from '../api'

export default function AdminPanel() {
  const [authed, setAuthed] = useState(false)
  const [demo, setDemo] = useState(false)
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState('')
  const [fares, setFares] = useState<Record<RideClass, FareRates>>(loadFares)
  const [savedMsg, setSavedMsg] = useState('')
  const [panelTab, setPanelTab] = useState<'fares' | 'drivers'>('fares')
  const [applications, setApplications] = useState<DriverApplicationDto[]>([])
  const [appsLoading, setAppsLoading] = useState(false)
  const [appsError, setAppsError] = useState('')
  const [appFilter, setAppFilter] = useState<'pending' | 'approved' | 'rejected' | 'all'>('pending')
  const [photoUrl, setPhotoUrl] = useState('')
  const [photoFor, setPhotoFor] = useState('')

  const login = async () => {
    setError('')
    if (!email || !password) { setError('Enter your owner email and password.'); return }
    if (isMockMode) {
      // Demo preview only — no credential is checked or stored here.
      setAuthed(true); setDemo(true); return
    }
    if (await adminLogin(email, password)) setAuthed(true)
    else setError('Owner login failed. Check your email and password, or reset them on the backend.')
  }

  const save = async () => {
    saveFares(fares)
    if (API_URL) {
      // Owner token is sent — the backend accepts only the owner session.
      await adminApi('/api/admin/fares', { method: 'PUT', body: JSON.stringify({ fares }) })
    }
    setSavedMsg('Fares saved — new prices apply to every new booking straight away.')
  }

  const loadApplications = async (filter: typeof appFilter) => {
    setAppsLoading(true)
    setAppsError('')
    const list = await listDriverApplications(filter === 'all' ? undefined : filter)
    // Pending first, then newest.
    const order = { pending: 0, approved: 1, rejected: 2 } as const
    list.sort((a, b) => order[a.status] - order[b.status] || (a.createdAt < b.createdAt ? 1 : -1))
    setApplications(list)
    setAppsLoading(false)
  }

  useEffect(() => {
    if (authed && panelTab === 'drivers') void loadApplications(appFilter)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [authed, panelTab, appFilter])

  const review = async (id: string, decision: 'approved' | 'rejected') => {
    const r = await reviewDriverApplication(id, decision)
    if (!r.ok) { setAppsError(r.error || 'Could not save the decision. Try again.'); return }
    await loadApplications(appFilter)
  }

  const viewPhoto = async (id: string) => {
    setPhotoUrl('')
    setPhotoFor(id)
    const url = await fetchLicencePhotoUrl(id)
    if (url) setPhotoUrl(url)
    else setAppsError('Could not load that licence photo.')
  }

  const reset = () => { setFares({ ...DEFAULT_FARES }); setSavedMsg('Fares reset to the launch defaults.') }

  if (!authed) {
    return (
      <div className="panel narrow">
        <h2>Owner Admin Panel</h2>
        <p className="muted">Owner login only. Drivers and customers cannot open this panel — it uses a separate email + password, not the email OTP.</p>
        <div className="field"><label>Owner email</label>
          <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="owner@wa-transport.com.au" />
        </div>
        <div className="field"><label>Owner password</label>
          <input type="password" value={password} onChange={(e) => setPassword(e.target.value)} placeholder="Your owner password" />
        </div>
        {error && <p className="error">{error}</p>}
        <button className="btn primary block" onClick={login}>Log in as owner</button>
        {isMockMode && <p className="note">Demo mode — the backend isn’t connected yet, so this opens a clearly-labelled demo preview. No password is checked or stored in the browser; the real check happens on the backend.</p>}
      </div>
    )
  }

  const example = { km: 10, min: 20 }
  const pendingCount = applications.filter((a) => a.status === 'pending').length
  return (
    <div className="panel">
      <div className="row-between"><h2>Owner Admin Panel</h2>{demo && <span className="badge warn">DEMO — backend not connected</span>}</div>
      <div className="tabs">
        <button className={panelTab === 'fares' ? 'tab active' : 'tab'} onClick={() => setPanelTab('fares')}>Fare settings</button>
        <button className={panelTab === 'drivers' ? 'tab active' : 'tab'} onClick={() => setPanelTab('drivers')}>
          Driver applications{pendingCount > 0 ? ` (${pendingCount} pending)` : ''}
        </button>
      </div>
      {panelTab === 'fares' && (<>
      <h2>Fare settings</h2>
      <p className="muted">Change the fare for any ride class. Fare = base + km × per-km + min × per-minute, with a $9 minimum. Changes apply to every new booking straight away.</p>
      {savedMsg && <p className="ok">✓ {savedMsg}</p>}
      <table className="fare-table">
        <thead><tr><th>Ride class</th><th>Base fare</th><th>Per km</th><th>Per minute</th><th>Example: {example.km} km / {example.min} min</th></tr></thead>
        <tbody>
          {RIDE_CLASSES.map((c) => (
            <tr key={c.id}>
              <td><strong>{c.id}</strong></td>
              {(['base', 'perKm', 'perMin'] as const).map((k) => (
                <td key={k}>
                  <input className="num" type="number" min="0" step="0.05" value={fares[c.id][k]}
                    onChange={(e) => setFares((f) => ({ ...f, [c.id]: { ...f[c.id], [k]: Math.max(0, Number(e.target.value) || 0) } }))}
                    aria-label={`${c.id} ${k}`} />
                </td>
              ))}
              <td><strong>{aud(calcFare(fares[c.id], example.km, example.min))}</strong></td>
            </tr>
          ))}
        </tbody>
      </table>
      <div className="btn-row">
        <button className="btn primary" onClick={save}>Save fares</button>
        <button className="btn ghost" onClick={reset}>Reset to defaults</button>
      </div>
      <h3>How fares work</h3>
      <ul className="muted">
        <li>Minimum fare on every ride: $9.</li>
        <li>Customers see the new price on the booking screen before they request a ride.</li>
        <li>Only the owner can change fares — drivers and customers never see this panel.</li>
      </ul>
      </>)}
      {panelTab === 'drivers' && (
        <div>
          <h2>Driver applications</h2>
          <p className="muted">Drivers apply first — no direct sign-in. Review each application (name, mobile, licence number, licence photo), then approve or reject it. Only an approved driver gets a sign-in code by email; a pending or rejected driver gets no code at all.</p>
          {demo && <p className="note">Demo mode — the backend isn’t connected yet, so no real applications can arrive until then.</p>}
          <div className="btn-row">
            {(['pending', 'approved', 'rejected', 'all'] as const).map((f) => (
              <button key={f} className={appFilter === f ? 'btn primary' : 'btn ghost'} onClick={() => setAppFilter(f)}>
                {f === 'all' ? 'All' : f[0].toUpperCase() + f.slice(1)}
              </button>
            ))}
            <button className="btn ghost" onClick={() => void loadApplications(appFilter)}>Refresh</button>
          </div>
          {appsError && <p className="error">{appsError}</p>}
          {appsLoading && <p className="muted">Loading applications…</p>}
          {!appsLoading && applications.length === 0 && (
            <p className="muted">No {appFilter === 'all' ? '' : `${appFilter} `}applications right now. New driver applications will appear here as soon as someone applies.</p>
          )}
          {applications.map((a) => (
            <div key={a.id} className="ride-row">
              <div>
                <strong>{a.name}</strong> <span className="badge">{a.status}</span><br />
                <span className="muted">{a.email} · {a.mobile} · Licence {a.licenceNumber}</span><br />
                <span className="muted">{a.id} · applied {new Date(a.createdAt).toLocaleString()}</span>
                {a.reviewNote && <><br /><span className="muted">Note: {a.reviewNote}</span></>}
              </div>
              <div className="btn-row">
                {a.hasLicencePhoto && <button className="btn ghost" onClick={() => void viewPhoto(a.id)}>View licence photo</button>}
                {a.status !== 'approved' && <button className="btn primary" onClick={() => void review(a.id, 'approved')}>Approve</button>}
                {a.status !== 'rejected' && <button className="btn secondary" onClick={() => void review(a.id, 'rejected')}>Reject</button>}
              </div>
            </div>
          ))}
          {photoFor && (
            <div className="notice">
              <strong>Licence photo — {photoFor}</strong>
              {photoUrl
                ? <img src={photoUrl} alt="Driving licence" style={{ maxWidth: '100%', borderRadius: 8, marginTop: 8 }} />
                : <p className="muted">Loading photo…</p>}
              <button className="btn ghost" onClick={() => { setPhotoFor(''); setPhotoUrl('') }}>Close photo</button>
            </div>
          )}
        </div>
      )}
    </div>
  )
}
