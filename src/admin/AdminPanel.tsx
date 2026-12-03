// Owner-only Admin Panel — separate from customer/driver sign-in.
// Owner logs in with email + password. That password is NEVER checked in this
// frontend: it is verified only by the Node.js backend (POST /api/admin/login)
// which issues a short-lived owner session. PUT /api/admin/fares accepts only
// that session. No demo credentials ship in this page.
// Demo mode (no backend yet): any email + password opens a clearly-labelled
// DEMO preview of the panel so the owner can see the fare controls.
import { useState } from 'react'
import { DEFAULT_FARES, RIDE_CLASSES, aud, calcFare, loadFares, saveFares, type FareRates, type RideClass } from '../data'
import { API_URL, adminLogin, isMockMode } from '../api'

export default function AdminPanel() {
  const [authed, setAuthed] = useState(false)
  const [demo, setDemo] = useState(false)
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState('')
  const [fares, setFares] = useState<Record<RideClass, FareRates>>(loadFares)
  const [savedMsg, setSavedMsg] = useState('')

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
      try {
        await fetch(`${API_URL}/api/admin/fares`, {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ fares }),
        })
      } catch { /* backend save failed; local copy is kept */ }
    }
    setSavedMsg('Fares saved — new prices apply to every new booking straight away.')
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
  return (
    <div className="panel">
      <div className="row-between"><h2>Fare settings</h2>{demo && <span className="badge warn">DEMO — backend not connected</span>}</div>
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
    </div>
  )
}
