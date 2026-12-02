import { useEffect, useRef, useState } from 'react'
import { L, baseLayers, houseIcon } from './leafletSetup.js'
import { embedUrl, parseLocation } from './googleMaps.js'
import { cityCenters } from './data.js'

// Admin-only tool to pin the exact house, using both maps:
// - Leaflet: tap the map or drag the pin for a precise position, or use the phone's GPS at the house.
// - Google Maps: paste a Google Maps link / the numbers, and "Compare with Google" to check the pin
//   against Google's pictures and place names (often more recent and better labelled in Cameroon).
export default function LocationPicker({ value, onChange, city }) {
  const box = useRef(null)
  const map = useRef(null)
  const marker = useRef(null)
  const layers = useRef(null)
  const [view, setView] = useState('satellite')
  const [compare, setCompare] = useState(false)
  const [text, setText] = useState('')
  const [note, setNote] = useState('')
  const changeRef = useRef(onChange)
  changeRef.current = onChange
  const start = value || cityCenters[city] || { lat: 5.96, lng: 10.15 }

  const place = (point, zoom) => {
    const instance = map.current
    if (!instance) return
    if (!marker.current) {
      marker.current = L.marker([point.lat, point.lng], { icon: houseIcon, draggable: true }).addTo(instance)
      marker.current.on('dragend', () => {
        const at = marker.current.getLatLng()
        changeRef.current({ lat: Math.round(at.lat * 1e6) / 1e6, lng: Math.round(at.lng * 1e6) / 1e6 })
      })
    } else {
      marker.current.setLatLng([point.lat, point.lng])
    }
    if (zoom) instance.setView([point.lat, point.lng], zoom)
  }

  useEffect(() => {
    const instance = L.map(box.current, { scrollWheelZoom: true }).setView([start.lat, start.lng], value ? 18 : 14)
    layers.current = baseLayers()
    layers.current.satellite.addTo(instance)
    instance.on('click', (event) => {
      changeRef.current({ lat: Math.round(event.latlng.lat * 1e6) / 1e6, lng: Math.round(event.latlng.lng * 1e6) / 1e6 })
    })
    map.current = instance
    if (value) place(value)
    return () => { instance.remove(); map.current = null; marker.current = null }
  }, [])

  useEffect(() => {
    if (value) place(value, marker.current ? undefined : 18)
    else if (marker.current) { marker.current.remove(); marker.current = null }
  }, [value?.lat, value?.lng])

  useEffect(() => {
    if (!value && city && cityCenters[city] && map.current) map.current.setView([cityCenters[city].lat, cityCenters[city].lng], 14)
  }, [city])

  const switchView = (next) => {
    if (next === view || !map.current) return
    map.current.removeLayer(layers.current[view])
    layers.current[next].addTo(map.current)
    setView(next)
  }

  const usePasted = () => {
    const parsed = parseLocation(text)
    if (!parsed) return
    if (parsed.error) { setNote(parsed.error); return }
    setNote('Pin placed from Google Maps. Drag it if it needs a small correction.')
    onChange(parsed)
    place(parsed, 18)
  }

  const useGps = () => {
    if (!('geolocation' in navigator)) { setNote('This browser cannot read your location.'); return }
    setNote('Reading your phone’s GPS…')
    navigator.geolocation.getCurrentPosition((position) => {
      const point = { lat: Math.round(position.coords.latitude * 1e6) / 1e6, lng: Math.round(position.coords.longitude * 1e6) / 1e6 }
      onChange(point)
      place(point, 18)
      setNote(`Pin placed at your position (accurate to about ${Math.round(position.coords.accuracy)} m). Drag it onto the roof of the house if needed.`)
    }, () => setNote('Your location could not be read. Allow location access, turn on GPS and try again.'), { enableHighAccuracy: true, timeout: 25000, maximumAge: 0 })
  }

  const centre = value || start
  return <div className="location-picker">
    <div className="picker-tools">
      <div className="segmented" role="group" aria-label="Map style">
        <button type="button" className={view === 'satellite' ? 'selected' : ''} onClick={() => switchView('satellite')}>Satellite</button>
        <button type="button" className={view === 'street' ? 'selected' : ''} onClick={() => switchView('street')}>Map</button>
      </div>
      <button type="button" className="secondary" onClick={useGps}>I am at the house: use my location</button>
      <button type="button" className={compare ? 'primary' : 'secondary'} aria-pressed={compare} onClick={() => setCompare(!compare)}>{compare ? 'Hide Google' : 'Compare with Google'}</button>
    </div>
    <div ref={box} className="picker-canvas" aria-label="Tap the map to place the house pin" />
    {compare ? <div className="picker-google">
      <iframe key={`${centre.lat},${centre.lng}`} title="Google satellite view of the pin" loading="lazy" referrerPolicy="no-referrer-when-downgrade"
        src={value ? embedUrl({ q: `${value.lat},${value.lng}`, zoom: 19, satellite: true }) : embedUrl({ center: `${centre.lat},${centre.lng}`, zoom: 16, satellite: true })} />
      <small>Google’s view of the same spot{value ? ' (red pin)' : ''}. If the house looks different here, trust the newer picture and drag the pin above. <a href={`https://www.google.com/maps/@${centre.lat},${centre.lng},19z/data=!3m1!1e3`} target="_blank" rel="noreferrer">Open in Google Maps</a></small>
    </div> : null}
    <div className="picker-paste">
      <input value={text} onChange={(event) => setText(event.target.value)} onKeyDown={(event) => { if (event.key === 'Enter') { event.preventDefault(); usePasted() } }} placeholder="Or paste a Google Maps link or the numbers (press and hold on the house in Google Maps)" aria-label="Google Maps link or location numbers" />
      <button type="button" className="secondary" onClick={usePasted}>Place pin</button>
    </div>
    <p className="picker-note">{note || (value ? 'Pin set. Drag it or tap elsewhere to adjust.' : 'Tap the house on the map to drop the pin.')}{value ? <> <button type="button" className="text-button danger" onClick={() => { onChange(null); setNote('Pin removed. The listing will show the neighbourhood only.') }}>Remove pin</button></> : null}</p>
  </div>
}
