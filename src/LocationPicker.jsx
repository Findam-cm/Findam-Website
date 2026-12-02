import { useState } from 'react'
import { embedUrl, parseLocation } from './googleMaps.js'
import { cityCenters } from './data.js'

// Admin-only tool to pin the exact house with Google Maps: paste a Google Maps link or the numbers
// (press and hold on the house in Google Maps to copy them), or use the phone's GPS at the house.
// The Google map below shows where the pin is.
export default function LocationPicker({ value, onChange, city }) {
  const [text, setText] = useState('')
  const [note, setNote] = useState('')
  const [satellite, setSatellite] = useState(true)
  const start = cityCenters[city] || { lat: 5.96, lng: 10.15 }
  const src = value
    ? embedUrl({ q: `${value.lat},${value.lng}`, zoom: 19, satellite })
    : embedUrl({ center: `${start.lat},${start.lng}`, zoom: 14, satellite })

  const usePasted = () => {
    const parsed = parseLocation(text)
    if (!parsed) return
    if (parsed.error) { setNote(parsed.error); return }
    setNote('Pin placed. Check on the map below that it sits on the right house.')
    onChange(parsed)
  }

  const useGps = () => {
    if (!('geolocation' in navigator)) { setNote('This browser cannot read your location.'); return }
    setNote('Reading your phone’s GPS…')
    navigator.geolocation.getCurrentPosition((position) => {
      onChange({ lat: Math.round(position.coords.latitude * 1e6) / 1e6, lng: Math.round(position.coords.longitude * 1e6) / 1e6 })
      setNote(`Pin placed at your position (accurate to about ${Math.round(position.coords.accuracy)} m). Check it on the map below.`)
    }, () => setNote('Your location could not be read. Allow location access, turn on GPS and try again.'), { enableHighAccuracy: true, timeout: 25000, maximumAge: 0 })
  }

  return <div className="location-picker">
    <div className="picker-tools">
      <div className="segmented" role="group" aria-label="Map style">
        <button type="button" className={satellite ? 'selected' : ''} onClick={() => setSatellite(true)}>Satellite</button>
        <button type="button" className={!satellite ? 'selected' : ''} onClick={() => setSatellite(false)}>Map</button>
      </div>
      <button type="button" className="secondary" onClick={useGps}>I am at the house: use my location</button>
      <a className="secondary" href={`https://www.google.com/maps/@${value ? `${value.lat},${value.lng},19z` : `${start.lat},${start.lng},15z`}/data=!3m1!1e3`} target="_blank" rel="noreferrer">Find the house in Google Maps</a>
    </div>
    <div className="picker-paste">
      <input value={text} onChange={(event) => setText(event.target.value)} onKeyDown={(event) => { if (event.key === 'Enter') { event.preventDefault(); usePasted() } }} placeholder="Paste a Google Maps link or the numbers, e.g. 5.9597, 10.1461" aria-label="Google Maps link or location numbers" />
      <button type="button" className="secondary" onClick={usePasted}>Place pin</button>
    </div>
    <iframe key={src} className="picker-canvas" title="Google map of the pin" loading="lazy" referrerPolicy="no-referrer-when-downgrade" src={src} />
    <p className="picker-note">{note || (value ? 'Pin set. Paste new numbers to move it.' : 'In Google Maps, press and hold on the house, copy the numbers that appear, and paste them above.')}{value ? <> <button type="button" className="text-button danger" onClick={() => { onChange(null); setNote('Pin removed. The listing will show the neighbourhood only.') }}>Remove pin</button></> : null}</p>
  </div>
}
