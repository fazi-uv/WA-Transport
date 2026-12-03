// Driver side: approval-first onboarding, go-online home, Available Rides
// board, job requests, job flow, earnings, NSW documents.
// A driver does NOT sign in directly: first they apply with name, mobile,
// licence number + licence photo. The owner reviews it; ONLY after approval
// does the driver get an OTP (email). Pending / rejected = no code, no account.
// TESTING ONLY (3 Dec 2026, owner asked): OTP is OFF for now — "skip code"
// buttons go straight to the driver board so the rest can be tested.
// Remove them (and this note) before real launch.
import { useEffect, useState } from 'react'
import { SAMPLE_DRIVER, SYDNEY_PLACES, aud, type AvailableRide } from '../data'
import { demoApproveDriverApplication, fetchAvailableRides, getDriverApplicationStatus, isMockMode, requestOtp, submitDriverApplication, verifyOtp } from '../api'
import MapView from '../components/MapView'
import ChatBox from '../components/ChatBox'
import OtpInput from '../components/OtpInput'

type Stage = 'apply' | 'pending' | 'otp' | 'home'
type Tab = 'board' | 'requests' | 'earnings' | 'documents'

export default function DriverApp() {
  const [stage, setStage] = useState<Stage>('apply')
  // --- application form (all four fields are required) ---
  const [fullName, setFullName] = useState('')
  const [email, setEmail] = useState('')
  const [mobile, setMobile] = useState('')
  const [licenceNumber, setLicenceNumber] = useState('')
  const [licencePhoto, setLicencePhoto] = useState('')
  const [licencePhotoName, setLicencePhotoName] = useState('')
  const [applicationId, setApplicationId] = useState('')
  const [appStatus, setAppStatus] = useState('')
  const [statusEmail, setStatusEmail] = useState('')
  const [busy, setBusy] = useState(false)
  // --- OTP (approved drivers only) ---
  const [otp, setOtp] = useState('')
  const [otpSent, setOtpSent] = useState(false)
  const [error, setError] = useState('')
  const [online, setOnline] = useState(true)
  const [tab, setTab] = useState<Tab>('board')
  const [accepted, setAccepted] = useState<AvailableRide | null>(null)
  const [jobState, setJobState] = useState<'to-pickup' | 'on-trip' | 'done'>('to-pickup')
  const [chatOpen, setChatOpen] = useState(false)
  const [locPermission, setLocPermission] = useState<'unknown' | 'granted' | 'denied'>('unknown')
  // Real rides only — loaded from the backend. In demo/mock mode this stays
  // empty on purpose: no fake/sample rides are ever shown on the board.
  const [rides, setRides] = useState<AvailableRide[]>([])
  const [ridesLoading, setRidesLoading] = useState(false)
  useEffect(() => {
    if (stage !== 'home') return
    if (isMockMode) { setRides([]); return }
    setRidesLoading(true)
    fetchAvailableRides()
      .then((list) => setRides(list))
      .finally(() => setRidesLoading(false))
  }, [stage])

  const onPhotoPicked = (file: File | undefined) => {
    setError('')
    if (!file) return
    if (!file.type.startsWith('image/')) { setError('Licence photo must be an image (JPG, PNG or WebP).'); return }
    if (file.size > 5 * 1024 * 1024) { setError('Licence photo must be under 5 MB.'); return }
    const reader = new FileReader()
    reader.onload = () => {
      setLicencePhoto(String(reader.result || ''))
      setLicencePhotoName(file.name)
    }
    reader.readAsDataURL(file)
  }

  const submitApplication = async () => {
    if (!fullName.trim() || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || !mobile.trim() || !licenceNumber.trim() || !licencePhoto) {
      setError('Fill in all four: full name, email, mobile number, licence number — and attach a photo of your licence.')
      return
    }
    setError('')
    setBusy(true)
    const r = await submitDriverApplication({ name: fullName.trim(), email: email.trim(), mobile: mobile.trim(), licenceNumber: licenceNumber.trim(), licencePhoto })
    setBusy(false)
    if (!r.ok) { setError(r.error || 'Could not submit your application. Try again.'); return }
    setApplicationId(r.applicationId || '')
    setAppStatus('pending')
    setStage('pending')
  }

  const checkStatus = async (checkEmail: string) => {
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(checkEmail)) { setError('Enter a valid email address to check your application.'); return }
    setError('')
    setBusy(true)
    const r = await getDriverApplicationStatus(checkEmail.trim())
    setBusy(false)
    if (!r.ok) { setError(r.error || 'Could not check your application. Try again.'); return }
    if (r.status === 'approved') {
      setEmail(checkEmail.trim())
      setAppStatus('approved')
      setStage('otp')
    } else if (r.status === 'pending') {
      setEmail(checkEmail.trim())
      setApplicationId(r.applicationId || '')
      setAppStatus('pending')
      setStage('pending')
    } else if (r.status === 'rejected') {
      setError('Your application was not approved. You can apply again below with your licence details.')
    } else {
      setError('No application found for that email — apply below to get started.')
    }
  }

  const sendOtp = async () => {
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) { setError('Enter a valid email address.'); return }
    setError('')
    setBusy(true)
    // Driver OTP is gated on the backend: only an APPROVED application gets a code.
    const r = await requestOtp(email, 'driver')
    setBusy(false)
    if (!r.ok) {
      if (r.driverStatus === 'pending') { setAppStatus('pending'); setStage('pending') }
      setError(r.error || 'Could not send the code. Try again.')
      return
    }
    setOtpSent(true)
  }
  const doVerify = async () => {
    if (otp.length !== 6) return
    if (await verifyOtp(email, otp)) setStage('home')
    else setError('That code didn’t match. Try again or resend it.')
  }

  const requestLocation = () => {
    if (!navigator.geolocation) { setLocPermission('denied'); return }
    navigator.geolocation.getCurrentPosition(
      () => setLocPermission('granted'),
      () => setLocPermission('denied'),
      { timeout: 8000 },
    )
  }

  const accept = (ride: AvailableRide) => {
    setAccepted(ride)
    setJobState('to-pickup')
    setTab('board')
  }

  // --- before approval: application form, then "under review" ---
  if (stage === 'apply') {
    return (
      <div className="panel narrow">
        <h2>Drive with WA Transport</h2>
        <p className="muted">Drivers are approved first — there is no direct sign-in here. Apply with your licence details, the owner reviews your application, and only after approval do you get a sign-in code by email.</p>
        <div className="field"><label>Full name (as on your licence)</label>
          <input value={fullName} onChange={(e) => setFullName(e.target.value)} placeholder="e.g. Ahmed Khan" />
        </div>
        <div className="field"><label>Email</label>
          <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="driver@example.com" />
        </div>
        <div className="field"><label>Mobile number</label>
          <input type="tel" value={mobile} onChange={(e) => setMobile(e.target.value)} placeholder="04XX XXX XXX" />
        </div>
        <div className="field"><label>Driving licence number</label>
          <input value={licenceNumber} onChange={(e) => setLicenceNumber(e.target.value)} placeholder="Your NSW licence number" />
        </div>
        <div className="field"><label>Photo of your driving licence</label>
          <input type="file" accept="image/*" onChange={(e) => onPhotoPicked(e.target.files?.[0])} />
          {licencePhotoName && <p className="muted">Attached: {licencePhotoName}</p>}
          {licencePhoto && <img src={licencePhoto} alt="Licence preview" style={{ maxWidth: '100%', borderRadius: 8, marginTop: 8 }} />}
          <p className="muted">JPG, PNG or WebP, under 5 MB. Only the owner sees this photo.</p>
        </div>
        {error && <p className="error">{error}</p>}
        <button className="btn primary block" disabled={busy} onClick={submitApplication}>{busy ? 'Submitting…' : 'Submit my application'}</button>
        <button className="link-btn" onClick={() => setStage('home')}>Testing only — skip sign-in &amp; preview driver board</button>
        <p className="note">Testing only: OTP is off for now. Turn it back on before real launch.</p>
        <hr />
        <p className="muted">Already applied? Check your application status:</p>
        <div className="field"><label>Your email</label>
          <input type="email" value={statusEmail} onChange={(e) => setStatusEmail(e.target.value)} placeholder="driver@example.com" />
        </div>
        <button className="btn ghost block" disabled={busy} onClick={() => checkStatus(statusEmail)}>Check my application</button>
      </div>
    )
  }

  if (stage === 'pending') {
    return (
      <div className="panel narrow">
        <h2>Application under review</h2>
        <p>Thanks, {fullName || 'driver'} — your application{applicationId ? ` (${applicationId})` : ''} has been submitted and is waiting for the owner to review it.</p>
        <p className="muted">You’ll get your sign-in code by email only after approval. No code is sent while your application is under review, and a rejected application gets no code at all.</p>
        {appStatus && <p className="muted">Status: <strong>{appStatus}</strong></p>}
        {error && <p className="error">{error}</p>}
        <button className="btn primary block" disabled={busy} onClick={() => checkStatus(email)}>Check if I’m approved yet</button>
        <button className="link-btn" onClick={() => setStage('apply')}>Back to the application form</button>
        {isMockMode && (
          <p className="note">Demo mode — no backend yet. <button className="link-btn" onClick={() => { demoApproveDriverApplication(); setStage('otp') }}>Simulate owner approval</button> to preview the sign-in step.</p>
        )}
      </div>
    )
  }

  // --- approved drivers only: email OTP sign-in ---
  if (stage === 'otp') {
    return (
      <div className="panel narrow">
        <h2>Driver sign-in — approved ✓</h2>
        <p className="muted">Your application was approved. Sign in with the 6-digit code sent to your email.</p>
        {!otpSent ? (
          <>
            <div className="field"><label>Driver email</label>
              <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="driver@example.com" />
            </div>
            {error && <p className="error">{error}</p>}
            <button className="btn primary block" disabled={busy} onClick={sendOtp}>{busy ? 'Sending…' : 'Send me the code'}</button>
            <button className="link-btn" onClick={() => setStage('home')}>Testing only — skip code &amp; go online</button>
          </>
        ) : (
          <>
            <p>Code sent to <strong>{email}</strong></p>
            <OtpInput value={otp} onChange={(v) => { setOtp(v); setError('') }} />
            {isMockMode && <p className="note">Demo mode — any 6 digits will verify. The backend will send the real code by email.</p>}
            {error && <p className="error">{error}</p>}
            <button className="btn primary block" disabled={otp.length !== 6} onClick={doVerify}>Verify &amp; go online</button>
            <button className="link-btn" onClick={() => setStage('home')}>Testing only — skip code &amp; go online</button>
            <button className="link-btn" onClick={sendOtp}>Resend code</button>
          </>
        )}
      </div>
    )
  }

  return (
    <div className="panel">
      <div className="driver-head">
        <div><h2>Hi, {SAMPLE_DRIVER.name}</h2><p className="muted">{SAMPLE_DRIVER.car} · {SAMPLE_DRIVER.plate} · ★ {SAMPLE_DRIVER.rating}</p></div>
        <button className={online ? 'btn online' : 'btn ghost'} onClick={() => setOnline((v) => !v)}>
          {online ? '● Online — receiving rides' : '○ Go online'}
        </button>
      </div>

      {locPermission === 'unknown' && (
        <div className="notice">📍 WA Transport needs your live location while you’re online so riders can see you coming.
          <button className="btn primary" onClick={requestLocation}>Share my live location</button>
        </div>
      )}
      {locPermission === 'granted' && <p className="ok">✓ Live location sharing is on — only while you’re online.</p>}
      {locPermission === 'denied' && <p className="error">Location was not shared. Riders won’t see you on the map until you allow it.</p>}

      <MapView from={SYDNEY_PLACES[0]} to={SYDNEY_PLACES[2]} />
      <p className="muted">{ridesLoading ? 'Checking for live rides…' : rides.length > 0 ? `Sydney demand right now: ${rides.length} ride${rides.length === 1 ? '' : 's'} waiting` : 'No rides waiting right now — real bookings will appear here as soon as a customer books.'}</p>

      {accepted && (
        <div className="job-card">
          <h3>Your active job — {accepted.id}</h3>
          <p><strong>{accepted.pickup} → {accepted.dropoff}</strong> · {accepted.km} km · {accepted.min} min · Rider {accepted.rider}</p>
          <p>You earn <strong>{aud(accepted.earn)}</strong> (fare {aud(accepted.fare)})</p>
          <div className="btn-row">
            {jobState === 'to-pickup' && <button className="btn primary" onClick={() => setJobState('on-trip')}>I’ve arrived — start trip</button>}
            {jobState === 'on-trip' && <button className="btn primary" onClick={() => setJobState('done')}>Drop-off done — complete job</button>}
            {jobState === 'done' && <button className="btn ghost" onClick={() => { setAccepted(null); setJobState('to-pickup') }}>Done ✓ — back to the board</button>}
            <button className="btn secondary" onClick={() => setChatOpen((v) => !v)}>{chatOpen ? 'Hide chat' : `💬 Chat with ${accepted.rider}`}</button>
          </div>
          {chatOpen && <ChatBox peerName={accepted.rider} initial={[{ id: 'd1', from: 'them', text: 'Hi! I’m at the main entrance, wearing a blue jacket.', time: '2:01 pm' }]} />}
        </div>
      )}

      <div className="tabs">
        {(['board', 'requests', 'earnings', 'documents'] as Tab[]).map((t) => (
          <button key={t} className={tab === t ? 'tab active' : 'tab'} onClick={() => setTab(t)}>
            {t === 'board' ? 'Available Rides' : t === 'requests' ? 'Job Requests' : t === 'earnings' ? 'Earnings' : 'Documents'}
          </button>
        ))}
      </div>

      {tab === 'board' && (
        <div>
          <h3>Available Rides — pick any ride you want</h3>
          <p className="muted">Only real, live rides in Sydney appear on this board — no sample or fake rides. Accept whichever suits you — then you’ll see the rider’s pickup point and live location.</p>
          {!online && <p className="error">You’re offline. Go online to accept rides.</p>}
          {ridesLoading && <p className="muted">Checking for live rides…</p>}
          {!ridesLoading && rides.length === 0 && (
            <div className="notice">No rides available right now. As soon as a real customer books a ride in Sydney, it will show up here automatically. {isMockMode && 'The backend is not connected yet, so no live rides can arrive until then.'}</div>
          )}
          {rides.map((r) => (
            <div key={r.id} className="ride-row">
              <div><strong>{r.pickup} → {r.dropoff}</strong><br /><span className="muted">{r.km} km · {r.min} min · Rider {r.rider} · {r.requestedAgo}</span></div>
              <div className="ride-earn"><b>You earn {aud(r.earn)}</b><span className="muted">fare {aud(r.fare)}</span></div>
              <button className="btn primary" disabled={!online || accepted?.id === r.id} onClick={() => accept(r)}>
                {accepted?.id === r.id ? 'Accepted ✓' : 'Accept ride'}
              </button>
            </div>
          ))}
        </div>
      )}

      {tab === 'requests' && (
        <div>
          <h3>Job requests pushed to you</h3>
          {rides.length === 0 && <p className="muted">No job requests right now — only real bookings will appear here.</p>}
          {rides.slice(0, 3).map((r) => (
            <div key={r.id} className="ride-row">
              <div><strong>{r.pickup} → {r.dropoff}</strong><br /><span className="muted">{r.rider} · {r.requestedAgo}</span></div>
              <b>{aud(r.earn)}</b>
              <button className="btn primary" disabled={!online} onClick={() => accept(r)}>Accept</button>
            </div>
          ))}
        </div>
      )}

      {tab === 'earnings' && (
        <div>
          <h3>Earnings</h3>
          <div className="earn-grid">
            <div className="earn-card"><span>Today</span><b>$0.00</b><small>0 trips</small></div>
            <div className="earn-card"><span>This week</span><b>$0.00</b><small>0 trips</small></div>
            <div className="earn-card"><span>This month</span><b>$0.00</b><small>0 trips</small></div>
          </div>
          <p className="muted">No real trips yet — earnings here only count real completed rides, never sample figures. Payouts go to your Australian bank account weekly. Tips are yours in full.</p>
        </div>
      )}

      {tab === 'documents' && (
        <div>
          <h3>NSW documents &amp; profile</h3>
          {[
            ['NSW Driver Licence', 'Verified ✓', 'Expires 14 Mar 2028'],
            ['NSW Driver Authority (DA)', 'Verified ✓', 'Expires 02 Jul 2027'],
            ['Vehicle registration — CT·27·WA', 'Verified ✓', 'Expires 19 Nov 2027'],
            ['Vehicle inspection', 'Verified ✓', 'Done 03 Oct 2026'],
            ['Working With Children Check', 'Not required', 'Rideshare only'],
          ].map(([name, status, detail]) => (
            <div key={name} className="ride-row"><div><strong>{name}</strong><br /><span className="muted">{detail}</span></div><span className="badge">{status}</span></div>
          ))}
        </div>
      )}
    </div>
  )
}
