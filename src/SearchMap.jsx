import { Suspense, lazy, useEffect, useState } from 'react'
import { directionsLink, embedUrl } from './googleMaps.js'
import { authHeadersFor } from './Refer.jsx'

const HomesMap = lazy(() => import('./HomesMap.jsx'))
const CAMEROON = '5.7,10.8'

function placeLabel(city, query) {
  const trimmed = query.trim()
  if (trimmed && city) return `${trimmed}, ${city}, Cameroon`
  if (trimmed) return `${trimmed}, Cameroon`
  if (city) return `${city}, Cameroon`
  return ''
}

function embedSrc(place, origin, mode) {
  if (place && origin) return embedUrl({ origin, destination: place, travel: mode })
  if (place) return embedUrl({ q: place, zoom: 14 })
  return embedUrl({ center: CAMEROON, zoom: 6 })
}

// Two maps that complement each other:
// - "Your unlocked homes" (Leaflet): the homes this member unlocked with a paid pass, together on one
//   map, tap to open. Locked homes are never placed on a map.
// - "Google Maps": finds the neighbourhood by name (public), shows local landmarks, and draws a route
//   from any place you type (Leaflet cannot look places up by name).
// If the Leaflet map pictures fail to load, Google is shown instead.
export default function SearchMap({ city, query, compact = false, listings = [], points, onOpen, member, unlockedCount = 0 }) {
  const [place, setPlace] = useState(() => placeLabel(city || '', query || ''))
  const [originInput, setOriginInput] = useState('')
  const [origin, setOrigin] = useState('')
  const [mode, setMode] = useState('driving')
  const [fetched, setFetched] = useState([])
  const [note, setNote] = useState('')

  // Positions of the member's unlocked homes (never of locked ones).
  useEffect(() => {
    if (points || !member?.token || !unlockedCount) { setFetched([]); return undefined }
    let ignore = false
    fetch('/api/unlocked-locations', { headers: authHeadersFor(member) })
      .then((response) => (response.ok ? response.json() : { homes: [] }))
      .then((data) => { if (!ignore) setFetched(data.homes || []) })
      .catch(() => {})
    return () => { ignore = true }
  }, [member?.token, unlockedCount, Boolean(points)])

  const inResults = new Set(listings.map((item) => String(item.id)))
  const placed = points || fetched.filter((item) => inResults.has(String(item.id)))
  const [tab, setTab] = useState(points?.length ? 'homes' : 'google')
  useEffect(() => { if (!points && fetched.length && tab === 'google' && !origin) setTab('homes') }, [fetched.length])

  useEffect(() => {
    const timer = window.setTimeout(() => setPlace(placeLabel(city || '', query || '')), 400)
    return () => window.clearTimeout(timer)
  }, [city, query])

  useEffect(() => {
    const timer = window.setTimeout(() => setOrigin(originInput.trim()), 400)
    return () => window.clearTimeout(timer)
  }, [originInput])

  const heading = compact ? 'Property location' : 'Map of your search'
  const routing = Boolean(place && origin)
  const google = tab === 'google' || !placed.length

  return (
    <section className={`search-map${compact ? ' compact' : ''}${routing && google ? ' routing' : ''}`} aria-label={heading}>
      <div className="search-map-head">
        <h2>{heading}</h2>
        {placed.length ? <div className="segmented map-tabs" role="tablist" aria-label="Map">
          <button type="button" role="tab" aria-selected={!google} className={!google ? 'selected' : ''} onClick={() => setTab('homes')}>{compact ? 'This home' : `Your unlocked homes (${placed.length})`}</button>
          <button type="button" role="tab" aria-selected={google} className={google ? 'selected' : ''} onClick={() => setTab('google')}>Google Maps</button>
        </div> : null}
        {google && routing && <p>Route from {origin} to {place}</p>}
        {google && place && !routing && <p>Showing {place}</p>}
        {google && !place && <p>Showing Cameroon</p>}
      </div>
      {google && place && (
        <form className="route-bar" onSubmit={(event) => { event.preventDefault(); setOrigin(originInput.trim()) }}>
          <label htmlFor={compact ? 'route-origin-property' : 'route-origin-search'}>
            Start from
            <input
              id={compact ? 'route-origin-property' : 'route-origin-search'}
              value={originInput}
              onChange={(event) => setOriginInput(event.target.value)}
              placeholder="e.g. Mile 17, Buea"
              autoComplete="off"
            />
          </label>
          <div className="route-modes" role="group" aria-label="How you are travelling">
            <button type="button" className={mode === 'driving' ? 'selected' : ''} aria-pressed={mode === 'driving'} onClick={() => setMode('driving')}>Driving</button>
            <button type="button" className={mode === 'walking' ? 'selected' : ''} aria-pressed={mode === 'walking'} onClick={() => setMode('walking')}>Walking</button>
          </div>
          <a className="primary route-open" href={directionsLink(place, origin, mode)} target="_blank" rel="noreferrer">Open turn-by-turn</a>
        </form>
      )}
      {google ? (
        <iframe
          className="search-map-canvas"
          title={routing ? `Directions to ${place}` : heading}
          loading="lazy"
          allowFullScreen
          referrerPolicy="no-referrer-when-downgrade"
          src={embedSrc(place, origin, mode)}
        />
      ) : (
        <Suspense fallback={<div className="search-map-canvas map-loading" role="status">Loading the map…</div>}>
          <HomesMap listings={placed} city={city} compact={compact} onOpen={onOpen} onTrouble={() => { setTab('google'); setNote('The map pictures could not load, so Google Maps is shown.') }} />
        </Suspense>
      )}
      {note ? <p className="map-status" role="status">{note}</p> : null}
      <p className="search-map-note">
        {google
          ? (routing
            ? 'The route ends at the neighbourhood centre. Open turn-by-turn for the full drive or walk. Leave the start blank to use your location in Google Maps.'
            : `Google Maps shows the neighbourhood by name; it does not show where any home is.${compact ? '' : ' Homes appear on the map only after you unlock them with an access pass.'} Enter where you are coming from to draw the route.`)
          : compact
            ? 'The circle shows the area of this home. Switch to Google Maps for local landmarks and a route.'
            : 'These are the homes you unlocked with your access pass. Tap one to open it. Locked homes are not shown on any map.'}
        {' '}Map data © OpenStreetMap, Esri and Google.
      </p>
    </section>
  )
}
