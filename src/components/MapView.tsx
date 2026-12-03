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
        // Clean Light map: pale green-grey land, white roads, green route.
        styles: [
          { elementType: 'geometry', stylers: [{ color: '#eef0ea' }] },
          { elementType: 'labels.text.stroke', stylers: [{ color: '#ffffff' }] },
          { elementType: 'labels.text.fill', stylers: [{ color: '#6b6f6a' }] },
          { featureType: 'road', elementType: 'geometry', stylers: [{ color: '#ffffff' }] },
          { featureType: 'water', elementType: 'geometry', stylers: [{ color: '#cfe0e8' }] },
          { featureType: 'poi.park', elementType: 'geometry', stylers: [{ color: '#b9cdb0' }] },
        ],
      })
      const dir = new window.google.maps.DirectionsService()
      dir.route(
        { origin: { lat: from.lat, lng: from.lng }, destination: { lat: to.lat, lng: to.lng }, travelMode: window.google.maps.TravelMode.DRIVING },
        (res: any, status: string) => {
          if (status === 'OK' && res) new window.google.maps.DirectionsRenderer({ map, suppressMarkers: false, polylineOptions: { strokeColor: '#166534', strokeWeight: 5 } }).setDirections(res)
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

  // Drawn fallback map (no key configured yet) — Clean Light: pale land,
  // white streets, green route line, black pickup pin, green drop-off pin.
  const fx = from ? 18 + ((from.lng - 150.98) / 0.32) * 64 : 30
  const fy = from ? 12 + ((from.lat + 33.95) / 0.18) * 66 : 40
  const tx = to ? 18 + ((to.lng - 150.98) / 0.32) * 64 : 70
  const ty = to ? 12 + ((to.lat + 33.95) / 0.18) * 66 : 60
  return (
    <div className="map fallback" role="img" aria-label="Map of Sydney with your route">
      <svg viewBox="0 0 100 90" preserveAspectRatio="none">
        <path d="M0 55 Q 25 48 45 58 T 100 50" stroke="#ffffff" strokeWidth="5" fill="none" />
        <path d="M20 0 Q 30 35 18 90" stroke="#dfe3dc" strokeWidth="4" fill="none" />
        <path d="M55 0 Q 50 45 62 90" stroke="#dfe3dc" strokeWidth="4" fill="none" />
        <path d="M0 28 Q 50 22 100 32" stroke="#dfe3dc" strokeWidth="3" fill="none" />
        {from && to && (
          <path d={`M ${fx} ${fy} Q ${(fx + tx) / 2} ${Math.min(fy, ty) - 14} ${tx} ${ty}`} stroke="#166534" strokeWidth="2.4" fill="none" strokeDasharray="5 3" />
        )}
        {from && <g><circle cx={fx} cy={fy} r="4" fill="#161616" /><circle cx={fx} cy={fy} r="8" fill="#161616" opacity="0.15" /></g>}
        {to && <g><circle cx={tx} cy={ty} r="4" fill="#166534" /><circle cx={tx} cy={ty} r="8" fill="#166534" opacity="0.15" /></g>}
        {driverAt && <g><circle cx={(fx + tx) / 2} cy={(fy + ty) / 2 - 6} r="5" fill="#166534" stroke="#fff" strokeWidth="1.5" /></g>}
      </svg>
      <div className="map-label">Sydney · NSW</div>
      {!GOOGLE_MAPS_KEY && <div className="map-note">Demo map — add a Google Maps key in .env for the live map</div>}
      {from && <div className="map-pin-a">📍 {from.name}</div>}
      {to && <div className="map-pin-b">🏁 {to.name}</div>}
    </div>
  )
}
