// Customer side: welcome → email OTP → booking → finding driver → live trip → receipt.
// TESTING ONLY (3 Dec 2026, owner asked): OTP is OFF for now — a "skip code"
// button on the sign-in screen goes straight to booking so the rest can be
// tested. Remove it (and this note) before real launch.
import { useEffect, useMemo, useRef, useState } from 'react'
import { DEFAULT_FARES, RIDE_CLASSES, SAMPLE_DRIVER, SYDNEY_PLACES, aud, calcFare, estimateRoute, loadFares, normaliseAuMobile, validateAuMobile, type Place, type RideClass } from '../data'
import { isMockMode, requestOtp, verifyOtp } from '../api'
import { suggestPlaces } from '../maps'
import MapView from '../components/MapView'
import ChatBox from '../components/ChatBox'
import OtpInput from '../components/OtpInput'

type Stage = 'welcome' | 'auth' | 'booking' | 'finding' | 'trip' | 'receipt'
type Tab = 'book' | 'rides' | 'payments' | 'profile'

const PAST_RIDES = [
  { id: 'WT-1031', date: '28 Nov 2026', from: 'Circular Quay', to: 'Bondi Beach', fare: 24.6, cls: 'Standard', driver: 'Daniel M.' },
  { id: 'WT-1024', date: '25 Nov 2026', from: 'Sydney Airport (SYD)', to: 'Parramatta', fare: 38.2, cls: 'Comfort', driver: 'Priya K.' },
  { id: 'WT-1018', date: '21 Nov 2026', from: 'Surry Hills', to: 'Manly Beach', fare: 31.9, cls: 'Standard', driver: 'Daniel M.' },
]

function PlaceField({ label, value, onPick, placeholder }: { label: string; value: Place | null; onPick: (p: Place) => void; placeholder: string }) {
  const [text, setText] = useState('')
  const [sugs, setSugs] = useState<Place[]>([])
  const [open, setOpen] = useState(false)
  useEffect(() => { setText(value ? value.name : '') }, [value])
  const onChange = async (t: string) => {
    setText(t)
    if (t.trim().length < 2) { setSugs([]); setOpen(false); return }
    setSugs(await suggestPlaces(t))
    setOpen(true)
  }
  return (
    <div className="field">
      <label>{label}</label>
      <input value={text} placeholder={placeholder} onChange={(e) => onChange(e.target.value)} onFocus={() => sugs.length && setOpen(true)} autoComplete="off" />
      {open && sugs.length > 0 && (
        <ul className="suggest">
          {sugs.map((s) => (
            <li key={s.name} onClick={() => { onPick(s); setOpen(false) }}>
              <strong>{s.name}</strong><span>{s.address}</span>
            </li>
          ))}
        </ul>
      )}
      {open && sugs.length === 0 && text.trim().length >= 2 && <div className="suggest-empty">No Sydney match — try a suburb or landmark.</div>}
    </div>
  )
}

export default function CustomerApp() {
  const [stage, setStage] = useState<Stage>('welcome')
  const [tab, setTab] = useState<Tab>('book')
  const [email, setEmail] = useState('')
  const [otp, setOtp] = useState('')
  const [otpSent, setOtpSent] = useState(false)
  const [otpError, setOtpError] = useState('')
  const [otpNote, setOtpNote] = useState('')
  const [pickup, setPickup] = useState<Place | null>(SYDNEY_PLACES[1])
  const [dropoff, setDropoff] = useState<Place | null>(SYDNEY_PLACES[2])
  const [rideClass, setRideClass] = useState<RideClass>('Standard')
  const [mobile, setMobile] = useState('')
  const [mobileTouched, setMobileTouched] = useState(false)
  const [fares] = useState(loadFares)
  const [findingMsg, setFindingMsg] = useState('Finding your driver…')
  const [tripProgress, setTripProgress] = useState(0)
  const [tip, setTip] = useState(0)
  const [rating, setRating] = useState(0)
  const [chatOpen, setChatOpen] = useState(false)
  const timer = useRef<number | undefined>(undefined)

  const route = useMemo(() => (pickup && dropoff ? estimateRoute(pickup, dropoff) : null), [pickup, dropoff])
  const fare = useMemo(() => (route ? calcFare(fares[rideClass], route.km, route.min) : 0), [route, fares, rideClass])
  const mobileError = mobileTouched ? validateAuMobile(mobile) : null
  const canRequest = !!pickup && !!dropoff && !!route && !validateAuMobile(mobile)

  useEffect(() => () => window.clearInterval(timer.current), [])

  const sendOtp = async () => {
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) { setOtpError('Enter a valid email address.'); return }
    setOtpError('')
    await requestOtp(email)
    setOtpSent(true)
    setOtpNote(isMockMode ? 'Demo mode — no email is sent yet. Any 6 digits will verify (the backend will send the real code).' : 'We emailed you a 6-digit code. It expires in 10 minutes.')
  }

  const doVerify = async () => {
    if (otp.length !== 6) return
    const ok = await verifyOtp(email, otp)
    if (ok) setStage('booking')
    else setOtpError('That code didn’t match. Check your email and try again, or resend the code.')
  }

  const requestRide = () => {
    setMobileTouched(true)
    if (!canRequest) return
    setStage('finding')
    setFindingMsg('Finding your driver…')
    window.setTimeout(() => setFindingMsg('Driver found — Daniel is on his way to you.'), 2600)
    window.setTimeout(() => { setStage('trip'); setTripProgress(0) }, 4200)
  }

  useEffect(() => {
    if (stage !== 'trip') return
    timer.current = window.setInterval(() => {
      setTripProgress((p) => {
        if (p >= 100) { window.clearInterval(timer.current); return 100 }
        return p + 4
      })
    }, 600)
    return () => window.clearInterval(timer.current)
  }, [stage])

  const finishTrip = () => setStage('receipt')

  if (stage === 'welcome') {
    return (
      <div className="panel hero">
        <h1>Your ride across Sydney, in minutes.</h1>
        <p>Book a car from Circular Quay to Bondi, the Airport to Parramatta — anywhere in Sydney. Drivers see every available ride and pick yours up.</p>
        <div className="hero-cta">
          <button className="btn primary big" onClick={() => setStage('auth')}>Book a ride</button>
          <button className="btn ghost big" onClick={() => setStage('auth')}>Sign in</button>
        </div>
        <div className="hero-stats"><span>★ 4.9 rider rating</span><span>·</span><span>Sydney launch city</span><span>·</span><span>From $9</span></div>
        <MapView />
      </div>
    )
  }

  if (stage === 'auth') {
    return (
      <div className="panel narrow">
        <h2>Sign in with email</h2>
        <p className="muted">We’ll email you a 6-digit code — no password, no SMS.</p>
        {!otpSent ? (
          <>
            <div className="field"><label>Email address</label>
              <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="you@example.com" />
            </div>
            {otpError && <p className="error">{otpError}</p>}
            <button className="btn primary block" onClick={sendOtp}>Send me the code</button>
            <button className="link-btn" onClick={() => setStage('booking')}>Testing only — skip code &amp; continue</button>
            <p className="note">Testing only: OTP is off for now. Turn it back on before real launch.</p>
            <button className="link-btn" onClick={() => setStage('welcome')}>← Back</button>
          </>
        ) : (
          <>
            <p>Code sent to <strong>{email}</strong></p>
            <OtpInput value={otp} onChange={(v) => { setOtp(v); setOtpError('') }} />
            {otpNote && <p className="note">{otpNote}</p>}
            {otpError && <p className="error">{otpError}</p>}
            <button className="btn primary block" disabled={otp.length !== 6} onClick={doVerify}>Verify &amp; continue</button>
            <button className="link-btn" onClick={() => setStage('booking')}>Testing only — skip code &amp; continue</button>
            <div className="row-between">
              <button className="link-btn" onClick={sendOtp}>Resend code</button>
              <button className="link-btn" onClick={() => { setOtpSent(false); setOtp('') }}>Use a different email</button>
            </div>
          </>
        )}
      </div>
    )
  }

  if (stage === 'finding') {
    return (
      <div className="panel narrow center">
        <div className="spinner" aria-label="Searching" />
        <h2>{findingMsg}</h2>
        <p className="muted">{pickup?.name} → {dropoff?.name} · {rideClass} · {aud(fare)}</p>
        <p>Driver will call <strong>{normaliseAuMobile(mobile)}</strong></p>
      </div>
    )
  }

  if (stage === 'trip') {
    return (
      <div className="panel">
        <h2>Your driver is on the way</h2>
        <div className="driver-card">
          <div className="avatar">DM</div>
          <div><strong>{SAMPLE_DRIVER.name}</strong> ★ {SAMPLE_DRIVER.rating} · {SAMPLE_DRIVER.trips} trips<br />{SAMPLE_DRIVER.car} · NSW plate {SAMPLE_DRIVER.plate}</div>
          <div className="eta">ETA {SAMPLE_DRIVER.etaMin} min</div>
        </div>
        <MapView from={pickup ?? undefined} to={dropoff ?? undefined} driverAt={pickup ?? undefined} />
        <div className="progress"><div style={{ width: `${tripProgress}%` }} /></div>
        <p className="muted">Trip progress: {tripProgress}% · {pickup?.name} → {dropoff?.name}</p>
        <div className="btn-row">
          <button className="btn secondary" onClick={() => setChatOpen((v) => !v)}>{chatOpen ? 'Hide chat' : '💬 Chat with driver'}</button>
          <a className="btn ghost" href={`tel:${SAMPLE_DRIVER.phone}`}>📞 Call driver</a>
          <button className="btn primary" onClick={finishTrip}>I’ve arrived — finish trip</button>
        </div>
        {chatOpen && <ChatBox peerName={SAMPLE_DRIVER.name} initial={[{ id: 'c1', from: 'them', text: 'Hi! I’m Daniel, I’ll pick you up at the main entrance.', time: '2:04 pm' }]} />}
      </div>
    )
  }

  if (stage === 'receipt') {
    const total = fare + tip
    return (
      <div className="panel narrow">
        <h2>Thanks for riding with WA Transport</h2>
        <div className="receipt">
          <div className="row-between"><span>{pickup?.name} → {dropoff?.name}</span><span>{route?.km} km · {route?.min} min</span></div>
          <div className="row-between"><span>{rideClass} fare</span><span>{aud(fare)}</span></div>
          <div className="row-between"><span>Base fare</span><span>{aud(fares[rideClass].base)}</span></div>
          <div className="row-between"><span>Distance ({route?.km} km × {aud(fares[rideClass].perKm)})</span><span>{aud((route?.km ?? 0) * fares[rideClass].perKm)}</span></div>
          <div className="row-between"><span>Time ({route?.min} min × {aud(fares[rideClass].perMin)})</span><span>{aud((route?.min ?? 0) * fares[rideClass].perMin)}</span></div>
          <div className="row-between"><span>Tip</span><span>{aud(tip)}</span></div>
          <div className="row-between total"><span>Total charged</span><span>{aud(total)}</span></div>
          <p className="muted">Paid with Visa •• 4242 · Receipt WT-1042</p>
        </div>
        <h3>Rate {SAMPLE_DRIVER.name}</h3>
        <div className="stars">{[1, 2, 3, 4, 5].map((s) => (
          <button key={s} className={s <= rating ? 'star on' : 'star'} onClick={() => setRating(s)} aria-label={`${s} star${s > 1 ? 's' : ''}`}>★</button>
        ))}</div>
        <h3>Add a tip</h3>
        <div className="btn-row">{[0, 2, 5, 10].map((t) => (
          <button key={t} className={tip === t ? 'btn primary' : 'btn ghost'} onClick={() => setTip(t)}>{t === 0 ? 'No tip' : aud(t)}</button>
        ))}</div>
        <button className="btn primary block" onClick={() => { setStage('booking'); setTab('book'); setTip(0); setRating(0) }}>Book another ride</button>
      </div>
    )
  }

  // stage === 'booking'
  return (
    <div className="panel">
      <div className="tabs">
        {(['book', 'rides', 'payments', 'profile'] as Tab[]).map((t) => (
          <button key={t} className={tab === t ? 'tab active' : 'tab'} onClick={() => setTab(t)}>
            {t === 'book' ? 'Book a ride' : t === 'rides' ? 'My Rides' : t === 'payments' ? 'Payments' : 'Profile'}
          </button>
        ))}
      </div>

      {tab === 'book' && (
        <div className="book-grid">
          <div>
            <h2 className="sheet-title">Where are you going?</h2>
            <p><span className="avail"><i />Drivers near you · Available now</span></p>
            <PlaceField label="Pickup" value={pickup} onPick={setPickup} placeholder="Where from? e.g. Circular Quay" />
            <PlaceField label="Drop-off" value={dropoff} onPick={setDropoff} placeholder="Where to? e.g. Bondi Beach" />
            {route && <p className="route-line">🛣️ {route.km} km · about {route.min} min · Sydney</p>}
            <div className="field">
              <label>Your mobile — required (the driver will call this number)</label>
              <input value={mobile} onChange={(e) => { setMobile(e.target.value); setMobileTouched(true) }} placeholder="+61 4XX XXX XXX" inputMode="tel" />
              {mobileError && <p className="error">{mobileError}</p>}
              {!mobileError && mobile && <p className="ok">✓ {normaliseAuMobile(mobile)}</p>}
            </div>
            <h3>Choose a ride</h3>
            <div className="classes">
              {RIDE_CLASSES.map((c) => {
                const f = route ? calcFare(fares[c.id], route.km, route.min) : 0
                return (
                  <button key={c.id} className={rideClass === c.id ? 'class-card selected' : 'class-card'} onClick={() => setRideClass(c.id)}>
                    <span className="car-photo"><img src={c.photo} alt={`${c.id} — ${c.blurb}`} loading="lazy" /></span>
                    <span className="nm"><b>{c.id}</b><small>{c.blurb} · {c.seats}</small></span>
                    <span className="fare">{route ? aud(f) : '—'}<span className="eta">{c.eta}</span></span>
                  </button>
                )
              })}
            </div>
            <button className="btn primary block big" disabled={!canRequest} onClick={requestRide}>
              Request {rideClass} · {route ? aud(fare) : ''}
            </button>
            {!canRequest && <p className="error">Add a pickup, drop-off and a valid Australian mobile to request a ride.</p>}
          </div>
          <MapView from={pickup ?? undefined} to={dropoff ?? undefined} />
        </div>
      )}

      {tab === 'rides' && (
        <div>
          <h3>My Rides</h3>
          {PAST_RIDES.map((r) => (
            <div key={r.id} className="ride-row">
              <div><strong>{r.from} → {r.to}</strong><br /><span className="muted">{r.date} · {r.cls} · Driver {r.driver}</span></div>
              <b>{aud(r.fare)}</b>
            </div>
          ))}
          <p className="muted">Live rides appear here once the backend is connected. No sample rides are shown — only real bookings.</p>
        </div>
      )}

      {tab === 'payments' && (
        <div>
          <h3>Payments</h3>
          <div className="ride-row"><div><strong>Visa •• 4242</strong><br /><span className="muted">Default · expires 08/28</span></div><span className="badge">Default</span></div>
          <div className="ride-row"><div><strong>Mastercard •• 5588</strong><br /><span className="muted">Expires 03/27</span></div></div>
          <button className="btn secondary">+ Add a payment method</button>
          <p className="muted">Payments are processed by Stripe (Australia) when the backend goes live. Cash is not taken in the car.</p>
        </div>
      )}

      {tab === 'profile' && (
        <div>
          <h3>Profile</h3>
          <p><strong>Email:</strong> {email || 'Not signed in'}</p>
          <p><strong>Mobile:</strong> {mobile ? normaliseAuMobile(mobile) : 'Not set'}</p>
          <p><strong>Home city:</strong> Sydney, NSW</p>
          <p className="muted">Signed in by email OTP. Live location is only shared during an active ride, and only with your permission.</p>
          <button className="btn ghost" onClick={() => setStage('welcome')}>Sign out</button>
        </div>
      )}
    </div>
  )
}
