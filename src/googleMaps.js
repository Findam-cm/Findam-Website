// Google Maps for Findam. Uses the Maps Embed API when VITE_GOOGLE_MAPS_API_KEY is set,
// and Google's keyless embed otherwise, so a map always shows.
export const MAPS_KEY = (import.meta.env.VITE_GOOGLE_MAPS_API_KEY || '').trim()

// mode: 'place' (q), 'view' (center + zoom, no pin), 'directions' (origin -> destination).
export function embedUrl({ q, center, zoom = 16, satellite = false, origin, destination, travel = 'driving' }) {
  if (MAPS_KEY) {
    const params = new URLSearchParams({ key: MAPS_KEY, language: 'en', region: 'CM' })
    if (satellite) params.set('maptype', 'satellite')
    if (origin && destination) {
      params.set('origin', origin)
      params.set('destination', destination)
      params.set('mode', travel)
      return `https://www.google.com/maps/embed/v1/directions?${params}`
    }
    if (q) {
      params.set('q', q)
      params.set('zoom', String(zoom))
      return `https://www.google.com/maps/embed/v1/place?${params}`
    }
    params.set('center', center)
    params.set('zoom', String(zoom))
    return `https://www.google.com/maps/embed/v1/view?${params}`
  }
  const params = new URLSearchParams({ output: 'embed', hl: 'en', z: String(zoom), t: satellite ? 'k' : 'm' })
  if (origin && destination) {
    params.set('saddr', origin)
    params.set('daddr', destination)
    params.set('dirflg', travel === 'walking' ? 'w' : 'd')
  } else params.set(q ? 'q' : 'll', q || center)
  return `https://maps.google.com/maps?${params}`
}

// Opens Google Maps (app on phones) with turn-by-turn directions; no origin = "from my location".
export function directionsLink(destination, origin, travel = 'driving') {
  const params = new URLSearchParams({ api: '1', destination, travelmode: travel })
  if (origin) params.set('origin', origin)
  return `https://www.google.com/maps/dir/?${params}`
}

// Reads a Google Maps link, "lat, lng" numbers or degrees-minutes-seconds pasted by an admin.
export function parseLocation(text) {
  const value = String(text || '').trim()
  if (!value) return null
  if (/goo\.gl|maps\.app/i.test(value)) return { error: 'Short share links cannot be read. Open the link, then copy the long address from the browser bar, or press and hold on the house in Google Maps and copy the numbers.' }
  const pick = (re) => { const m = value.match(re); return m ? { lat: Number(m[1]), lng: Number(m[2]) } : null }
  const dms = value.match(/(\d+)°\s*(\d+)['′]\s*([\d.]+)["″]?\s*([NS])[\s,]+(\d+)°\s*(\d+)['′]\s*([\d.]+)["″]?\s*([EW])/i)
  if (dms) {
    const lat = (Number(dms[1]) + Number(dms[2]) / 60 + Number(dms[3]) / 3600) * (/s/i.test(dms[4]) ? -1 : 1)
    const lng = (Number(dms[5]) + Number(dms[6]) / 60 + Number(dms[7]) / 3600) * (/w/i.test(dms[8]) ? -1 : 1)
    return check({ lat, lng })
  }
  const point = pick(/!3d(-?\d+\.\d+)!4d(-?\d+\.\d+)/)
    || pick(/[?&](?:q|query|ll|destination|center)=(-?\d+\.\d+)(?:,|%2C)\s*(-?\d+\.\d+)/i)
    || pick(/@(-?\d+\.\d+),(-?\d+\.\d+)/)
    || pick(/^(-?\d+(?:\.\d+)?)\s*[,;\s]\s*(-?\d+(?:\.\d+)?)$/)
  return point ? check(point) : { error: 'That could not be read. Paste two numbers like 5.9597, 10.1461 or a full Google Maps link.' }
}

function check(point) {
  if (point.lat < 1.6 || point.lat > 13.2 || point.lng < 8.3 || point.lng > 16.3) return { error: 'That point is outside Cameroon. Check that the first number is the latitude.' }
  return { lat: Math.round(point.lat * 1e6) / 1e6, lng: Math.round(point.lng * 1e6) / 1e6 }
}
