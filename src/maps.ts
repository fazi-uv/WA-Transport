// WA Transport — Google Maps loading + Places Autocomplete.
// Uses the Maps JavaScript API + Places library, restricted to Australia with
// a Sydney bias. If no key is configured the app falls back to the built-in
// Sydney places list and a drawn map — nothing breaks.
import { GOOGLE_MAPS_KEY } from './api'
import { SYDNEY_PLACES, type Place } from './data'

declare global {
  interface Window { google?: any; __waMapsLoaded?: boolean }
}

let loadPromise: Promise<boolean> | null = null

export function loadGoogleMaps(): Promise<boolean> {
  if (typeof window === 'undefined') return Promise.resolve(false)
  if (window.google?.maps?.places) return Promise.resolve(true)
  if (!GOOGLE_MAPS_KEY) return Promise.resolve(false)
  if (loadPromise) return loadPromise
  loadPromise = new Promise((resolve) => {
    const script = document.createElement('script')
    script.src = `https://maps.googleapis.com/maps/api/js?key=${encodeURIComponent(GOOGLE_MAPS_KEY)}&libraries=places&region=AU`
    script.async = true
    script.onload = () => resolve(!!window.google?.maps)
    script.onerror = () => resolve(false)
    document.head.appendChild(script)
  })
  return loadPromise
}

/** Live Places Autocomplete suggestions (AU only, Sydney bias). Falls back to local list. */
export async function suggestPlaces(query: string): Promise<Place[]> {
  const q = query.trim().toLowerCase()
  if (!q) return []
  const local = SYDNEY_PLACES.filter(
    (p) => p.name.toLowerCase().includes(q) || p.address.toLowerCase().includes(q),
  )
  const ok = await loadGoogleMaps()
  if (!ok || !window.google?.maps?.places) return local
  return new Promise((resolve) => {
    try {
      const svc = new window.google.maps.places.AutocompleteService()
      svc.getPlacePredictions(
        {
          input: query,
          componentRestrictions: { country: 'au' },
          locationBias: { lat: -33.8688, lng: 151.2093, radius: 50000 },
        },
        (preds: any[], status: string) => {
          if (status !== window.google.maps.places.PlacesServiceStatus.OK || !preds?.length) {
            resolve(local)
            return
          }
          const mapped: Place[] = preds.slice(0, 6).map((p: any) => {
            const hit = SYDNEY_PLACES.find((s) => p.description?.includes(s.name))
            return hit ?? { name: p.structured_formatting?.main_text ?? p.description, address: p.description, lat: -33.8688, lng: 151.2093 }
          })
          resolve(mapped)
        },
      )
    } catch {
      resolve(local)
    }
  })
}
