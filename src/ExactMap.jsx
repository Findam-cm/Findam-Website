import { useState } from 'react'
import { directionsLink, embedUrl } from './googleMaps.js'

// Google map of an unlocked home with its exact pin, plus directions from the visitor's position.
export default function ExactMap({ lat, lng, title }) {
  const [satellite, setSatellite] = useState(false)
  const [from, setFrom] = useState(null)
  const [travel, setTravel] = useState('driving')
  const [status, setStatus] = useState('')
  const house = `${lat},${lng}`

  const directions = () => {
    if (!('geolocation' in navigator)) { setStatus('Your browser cannot share your location. Use “Open in Google Maps” instead.'); return }
    setStatus('Finding your location…')
    navigator.geolocation.getCurrentPosition((position) => {
      setFrom(`${position.coords.latitude.toFixed(6)},${position.coords.longitude.toFixed(6)}`)
      setStatus('')
    }, (error) => {
      setStatus(error.code === 1 ? 'Allow location access in your browser to see directions from where you are.' : 'Your location could not be found. Try again outside or with GPS on.')
    }, { enableHighAccuracy: true, timeout: 20000, maximumAge: 60000 })
  }

  const src = from
    ? embedUrl({ origin: from, destination: house, travel, satellite })
    : embedUrl({ q: house, zoom: 17, satellite })

  return <div className="exact-map">
    <div className="exact-map-tools">
      <div className="segmented" role="group" aria-label="Map style">
        <button type="button" className={!satellite ? 'selected' : ''} aria-pressed={!satellite} onClick={() => setSatellite(false)}>Map</button>
        <button type="button" className={satellite ? 'selected' : ''} aria-pressed={satellite} onClick={() => setSatellite(true)}>Satellite</button>
      </div>
      {from ? <>
        <div className="segmented" role="group" aria-label="How you are travelling">
          <button type="button" className={travel === 'driving' ? 'selected' : ''} aria-pressed={travel === 'driving'} onClick={() => setTravel('driving')}>Car / taxi</button>
          <button type="button" className={travel === 'walking' ? 'selected' : ''} aria-pressed={travel === 'walking'} onClick={() => setTravel('walking')}>Walking</button>
        </div>
        <button type="button" className="secondary" onClick={() => setFrom(null)}>Show the house</button>
      </> : <button type="button" className="primary" onClick={directions}>Directions from my location</button>}
      <a className="secondary" href={directionsLink(house, from || '', travel)} target="_blank" rel="noreferrer">Open in Google Maps</a>
    </div>
    <iframe key={src} className="exact-map-canvas" title={from ? `Directions to ${title}` : `Map showing ${title}`} loading="lazy" allowFullScreen referrerPolicy="no-referrer-when-downgrade" src={src} />
    {status ? <p className="map-status" role="status">{status}</p> : null}
  </div>
}
