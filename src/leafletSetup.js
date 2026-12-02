// Leaflet: the interactive part of Findam's maps (drag-and-tap pins, routes drawn on the page with
// distance and time, many homes at once, no Google quota). Google Maps complements it with local
// place names, search by name and turn-by-turn navigation (see googleMaps.js and MapHybrid.jsx).
import L from 'leaflet'
import 'leaflet/dist/leaflet.css'

export { L }

export const houseIcon = L.divIcon({
  className: 'house-pin',
  html: '<span class="house-pin-body"><span>⌂</span></span>',
  iconSize: [40, 50],
  iconAnchor: [20, 48],
})

export const youIcon = L.divIcon({ className: 'you-pin', html: '<span></span>', iconSize: [20, 20], iconAnchor: [10, 10] })

const OSM = 'https://tile.openstreetmap.org/{z}/{x}/{y}.png'
const ESRI_STREET = 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Street_Map/MapServer/tile/{z}/{y}/{x}'

// Street map (OpenStreetMap, switching to Esri's street map if OSM tiles keep failing) and satellite.
export function baseLayers(onTrouble) {
  const street = L.tileLayer(OSM, {
    maxZoom: 19,
    attribution: '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">OpenStreetMap</a>',
  })
  let errors = 0
  let switched = false
  street.on('tileerror', () => {
    errors += 1
    if (errors >= 4 && !switched) {
      switched = true
      street.setUrl(ESRI_STREET)
      street.options.attribution = 'Map &copy; Esri'
    } else if (switched && errors >= 12) onTrouble?.()
  })
  const satellite = L.layerGroup([
    L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}', { maxZoom: 19, attribution: 'Imagery &copy; Esri' }),
    L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/Reference/World_Boundaries_and_Places/MapServer/tile/{z}/{y}/{x}', { maxZoom: 19 }),
  ])
  return { street, satellite }
}

export function formatDistance(metres) {
  return metres >= 1000 ? `${(metres / 1000).toFixed(metres >= 10000 ? 0 : 1)} km` : `${Math.round(metres / 10) * 10} m`
}

export function formatMinutes(seconds) {
  const minutes = Math.max(1, Math.round(seconds / 60))
  return minutes >= 60 ? `${Math.floor(minutes / 60)} h ${minutes % 60} min` : `${minutes} min`
}

// Road route from OSRM (free); null if it cannot be loaded.
export async function roadRoute(from, to) {
  try {
    const url = `https://router.project-osrm.org/route/v1/driving/${from[1]},${from[0]};${to[1]},${to[0]}?overview=full&geometries=geojson`
    const response = await fetch(url, { signal: AbortSignal.timeout(15000) })
    const payload = await response.json()
    return response.ok && payload.routes?.[0] ? payload.routes[0] : null
  } catch {
    return null
  }
}
