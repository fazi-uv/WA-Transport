import { useState } from 'react'
import CustomerApp from './customer/CustomerApp'
import DriverApp from './driver/DriverApp'
import AdminPanel from './admin/AdminPanel'
import { isMockMode } from './api'
import './index.css'

type Mode = 'customer' | 'driver' | 'admin'

export default function App() {
  const [mode, setMode] = useState<Mode>('customer')
  return (
    <div className="app">
      <header className="topbar">
        <div className="brand">
          <span className="logo">WA</span>
          <div><strong>WA Transport</strong><small>Rides across Sydney · NSW</small></div>
        </div>
        <nav className="mode-switch" aria-label="Choose your side of the app">
          <button className={mode === 'customer' ? 'active' : ''} onClick={() => setMode('customer')}>🚕 Customer</button>
          <button className={mode === 'driver' ? 'active' : ''} onClick={() => setMode('driver')}>🧑‍✈️ Driver</button>
          <button className={mode === 'admin' ? 'active' : ''} onClick={() => setMode('admin')}>🔐 Admin Panel</button>
        </nav>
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
    </div>
  )
}
