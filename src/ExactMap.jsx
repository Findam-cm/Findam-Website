import { useEffect, useRef, useState } from 'react'
import { L, baseLayers, formatDistance, formatMinutes, houseIcon, roadRoute, youIcon } from './leafletSetup.js'
import { directionsLink, embedUrl } from './googleMaps.js'

// Map of an unlocked home, using both map services for what each does best:
// - Leaflet (Map / Satellite): our own house pin, the route drawn on the page with distance and
//   travel times, and no coordinates shown to the visitor.
// - Google Maps: local street names, shops and landmarks Cameroonians know, and turn-by-turn
//   navigation in the Google Maps app.
// If the Leaflet map pictures cannot load, it switches to Google by itself.
export default function ExactMap({ lat, lng, title }) {
  const box = useRef(null)
  const map = useRef(null)
  const layers = useRef(null)
  const route = useRef(null)
  const [view, setView] = useState('map')
  const [from, setFrom] = useState(null)
  const [travel, setTravel] = useState('driving')
  const [status, setStatus] = useState('')
  const [summary, setSummary] = useState(null)
  const house = `${lat},${lng}`

  useEffect(() => {
    const instance = L.map(box.current, { scrollWheelZoom: false, tap: true }).setView([lat, lng], 17)
    layers.current = baseLayers(() => { setView('google'); setStatus('The map pictures could not load, so Google Maps is shown.') })
    layers.current.street.addTo(instance)
    L.marker([lat, lng], { icon: houseIcon, keyboard: false, title }).addTo(instance)
    map.current = instance
    const resize = () => instance.invalidateSize()
    window.addEventListener('resize', resize)
    return () => { window.removeEventListener('resize', resize); instance.remove(); map.current = null }
  }, [lat, lng, title])

  const switchView = (next) => {
    const instance = map.current
    if (!instance || next === view) return
    const leafletNow = view === 'map' ? 'street' : view === 'satellite' ? 'satellite' : null
    const leafletNext = next === 'map' ? 'street' : next === 'satellite' ? 'satellite' : null
    if (leafletNow && leafletNext) {
      instance.removeLayer(layers.current[leafletNow])
      layers.current[leafletNext].addTo(instance)
    }
    setView(next)
    if (leafletNext) window.setTimeout(() => instance.invalidateSize(), 50)
  }

  const drawRoute = async (start) => {
    const instance = map.current
    if (!instance) return
    route.current?.remove()
    const group = L.featureGroup([L.marker(start, { icon: youIcon, title: 'You are here' })])
    setStatus('Drawing the route…')
    const best = await roadRoute(start, [lat, lng])
    if (best) {
      L.geoJSON(best.geometry, { style: { color: '#ff7119', weight: 6, opacity: 0.9 } }).addTo(group)
      setSummary({ distance: formatDistance(best.distance), drive: formatMinutes(best.duration), walk: formatMinutes(best.distance / 1.25) })
      setStatus('')
    } else {
      L.polyline([start, [lat, lng]], { color: '#ff7119', weight: 4, dashArray: '8 8' }).addTo(group)
      setSummary({ distance: formatDistance(instance.distance(start, [lat, lng])), straight: true })
      setStatus('The road route could not be drawn here. Use “Navigate with Google Maps” for the full route.')
    }
    group.addTo(instance)
    route.current = group
    instance.fitBounds(group.getBounds().extend([lat, lng]), { padding: [40, 40] })
  }

  const directions = () => {
    if (!('geolocation' in navigator)) { setStatus('Your browser cannot share your location. Use “Navigate with Google Maps” instead.'); return }
    setStatus('Finding your location…')
    setSummary(null)
    navigator.geolocation.getCurrentPosition((position) => {
      const start = [position.coords.latitude, position.coords.longitude]
      setFrom(`${start[0].toFixed(6)},${start[1].toFixed(6)}`)
      drawRoute(start)
    }, (error) => {
      setStatus(error.code === 1 ? 'Allow location access in your browser to see directions from where you are.' : 'Your location could not be found. Try again outside or with GPS on.')
    }, { enableHighAccuracy: true, timeout: 20000, maximumAge: 60000 })
  }

  const recenter = () => { switchView(view === 'google' ? 'map' : view); map.current?.setView([lat, lng], 17) }
  const google = view === 'google'

  return <div className="exact-map">
    <div className="exact-map-tools">
      <div className="segmented" role="group" aria-label="Map">
        <button type="button" className={view === 'map' ? 'selected' : ''} aria-pressed={view === 'map'} onClick={() => switchView('map')}>Map</button>
        <button type="button" className={view === 'satellite' ? 'selected' : ''} aria-pressed={view === 'satellite'} onClick={() => switchView('satellite')}>Satellite</button>
        <button type="button" className={google ? 'selected' : ''} aria-pressed={google} onClick={() => switchView('google')}>Google</button>
      </div>
      {google && from ? <div className="segmented" role="group" aria-label="How you are travelling">
        <button type="button" className={travel === 'driving' ? 'selected' : ''} aria-pressed={travel === 'driving'} onClick={() => setTravel('driving')}>Car / taxi</button>
        <button type="button" className={travel === 'walking' ? 'selected' : ''} aria-pressed={travel === 'walking'} onClick={() => setTravel('walking')}>Walking</button>
      </div> : null}
      <button type="button" className="secondary" onClick={recenter}>Show the house</button>
      <button type="button" className="primary" onClick={directions}>Directions from my location</button>
      <a className="secondary" href={directionsLink(house, from || '', travel)} target="_blank" rel="noreferrer">Navigate with Google Maps</a>
    </div>
    <div className="exact-map-stage">
      <div ref={box} className="exact-map-canvas" role="region" aria-label={`Map showing ${title}`} hidden={google} />
      {google ? <iframe key={`${from}-${travel}`} className="exact-map-canvas" title={from ? `Google directions to ${title}` : `Google map of ${title}`} loading="lazy" allowFullScreen referrerPolicy="no-referrer-when-downgrade"
        src={from ? embedUrl({ origin: from, destination: house, travel }) : embedUrl({ q: house, zoom: 17 })} /> : null}
    </div>
    {summary ? <p className="route-summary"><b>{summary.distance}</b>{summary.straight ? ' in a straight line' : <> by road · about {summary.drive} by car or taxi · about {summary.walk} on foot</>}</p> : null}
    <p className="map-hint">{google ? 'Google view: local street names, shops and landmarks.' : 'Tip: “Google” shows local landmarks; “Navigate with Google Maps” gives turn-by-turn directions.'}</p>
    {status ? <p className="map-status" role="status">{status}</p> : null}
  </div>
}
