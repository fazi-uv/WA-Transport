import { useState } from 'react'
import CustomerApp from './customer/CustomerApp'
import DriverApp from './driver/DriverApp'
import AdminPanel from './admin/AdminPanel'
import { isMockMode } from './api'
import './index.css'

type Mode = 'customer' | 'driver' | 'admin'

const MODES: { id: Mode; label: string; icon: string }[] = [
  { id: 'customer', label: 'Customer', icon: '🚕' },
  { id: 'driver', label: 'Driver', icon: '🧑‍✈️' },
  { id: 'admin', label: 'Admin', icon: '🔐' },
]

export default function App() {
  const [mode, setMode] = useState<Mode>('customer')
  return (
    <div className="app">
      <header className="topbar">
        <div className="brand">
          <span className="logo">WA</span>
          <div><strong>WA Transport</strong><small>Rides across Sydney · NSW</small></div>
        </div>
      </header>
      <main>
        {mode === 'customer' && <CustomerApp />}
        {mode === 'driver' && <DriverApp />}
        {mode === 'admin' && <AdminPanel />}
      </main>
      <footer>
        WA Transport · Launch city: Sydney, NSW · wa-transport.com.au
        {isMockMode && ' · Demo mode — backend (Render) not connected yet; bookings and OTP use local demo data.'}
      </footer>
      <nav className="bottom-nav" aria-label="Choose your side of the app">
        {MODES.map((m) => (
          <button key={m.id} className={mode === m.id ? 'active' : ''} onClick={() => setMode(m.id)} aria-current={mode === m.id ? 'page' : undefined}>
            <span className="nav-ic" aria-hidden="true">{m.icon}</span>
            <span>{m.label}</span>
          </button>
        ))}
      </nav>
    </div>
  )
}
