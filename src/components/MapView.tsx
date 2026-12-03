// Map view: real Google Map (Directions route) when a Maps key is configured,
// otherwise a clean drawn Sydney map with the route line and pins.
import { useEffect, useRef, useState } from 'react'
import { GOOGLE_MAPS_KEY } from '../api'
import { loadGoogleMaps } from '../maps'
import type { Place } from '../data'

export default function MapView({ from, to, driverAt }: { from?: Place; to?: Place; driverAt?: Place }) {
  const ref = useRef<HTMLDivElement>(null)
  const [live, setLive] = useState(false)

  useEffect(() => {
    let cancelled = false
    loadGoogleMaps().then((ok) => {
      if (cancelled || !ok || !from || !to || !ref.current || !window.google) return
      setLive(true)
      const map = new window.google.maps.Map(ref.current, {
        center: { lat: (from.lat + to.lat) / 2, lng: (from.lng + to.lng) / 2 },
        zoom: 12, mapId: undefined, disableDefaultUI: true, zoomControl: true,
        // Dark map to match the black & yellow theme.
        styles: [
          { elementType: 'geometry', stylers: [{ color: '#1c1c1e' }] },
          { elementType: 'labels.text.stroke', stylers: [{ color: '#1c1c1e' }] },
          { elementType: 'labels.text.fill', stylers: [{ color: '#b8b8b8' }] },
          { featureType: 'road', elementType: 'geometry', stylers: [{ color: '#3a3a3a' }] },
          { featureType: 'water', elementType: 'geometry', stylers: [{ color: '#101820' }] },
        ],
      })
      const dir = new window.google.maps.DirectionsService()
      dir.route(
        { origin: { lat: from.lat, lng: from.lng }, destination: { lat: to.lat, lng: to.lng }, travelMode: window.google.maps.TravelMode.DRIVING },
        (res: any, status: string) => {
          if (status === 'OK' && res) new window.google.maps.DirectionsRenderer({ map, suppressMarkers: false }).setDirections(res)
        },
      )
      if (driverAt) {
        new window.google.maps.Marker({ position: { lat: driverAt.lat, lng: driverAt.lng }, map, title: 'Your driver' })
      }
    })
    return () => { cancelled = true }
  }, [from, to, driverAt])

  if (live && GOOGLE_MAPS_KEY) {
    return <div ref={ref} className="map live" aria-label="Live Google Map of your route" />
  }

  // Drawn fallback map (no key configured yet)
  const fx = from ? 18 + ((from.lng - 150.98) / 0.32) * 64 : 30
  const fy = from ? 12 + ((from.lat + 33.95) / 0.18) * 66 : 40
  const tx = to ? 18 + ((to.lng - 150.98) / 0.32) * 64 : 70
  const ty = to ? 12 + ((to.lat + 33.95) / 0.18) * 66 : 60
  return (
    <div className="map fallback" role="img" aria-label="Map of Sydney with your route">
      <svg viewBox="0 0 100 90" preserveAspectRatio="none">
        <path d="M0 55 Q 25 48 45 58 T 100 50" stroke="#3a3a3a" strokeWidth="5" fill="none" />
        <path d="M20 0 Q 30 35 18 90" stroke="#2e2e2e" strokeWidth="4" fill="none" />
        <path d="M55 0 Q 50 45 62 90" stroke="#2e2e2e" strokeWidth="4" fill="none" />
        <path d="M0 28 Q 50 22 100 32" stroke="#2e2e2e" strokeWidth="3" fill="none" />
        {from && to && (
          <path d={`M ${fx} ${fy} Q ${(fx + tx) / 2} ${Math.min(fy, ty) - 14} ${tx} ${ty}`} stroke="#ffd60a" strokeWidth="2.4" fill="none" strokeDasharray="5 3" />
        )}
        {from && <g><circle cx={fx} cy={fy} r="4" fill="#ffd60a" /><circle cx={fx} cy={fy} r="8" fill="#ffd60a" opacity="0.2" /></g>}
        {to && <g><circle cx={tx} cy={ty} r="4" fill="#ff5a5a" /><circle cx={tx} cy={ty} r="8" fill="#ff5a5a" opacity="0.2" /></g>}
        {driverAt && <g><circle cx={(fx + tx) / 2} cy={(fy + ty) / 2 - 6} r="5" fill="#ffd60a" stroke="#111" strokeWidth="1.5" /></g>}
      </svg>
      <div className="map-label">Sydney · NSW</div>
      {!GOOGLE_MAPS_KEY && <div className="map-note">Demo map — add a Google Maps key in .env for the live map</div>}
      {from && <div className="map-pin-a">📍 {from.name}</div>}
      {to && <div className="map-pin-b">🏁 {to.name}</div>}
    </div>
  )
}
