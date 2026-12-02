import { useEffect, useRef } from 'react'
import { L, baseLayers, houseIcon } from './leafletSetup.js'
import { priceLine } from './price.js'
import { cityCenters } from './data.js'

// Leaflet map of several homes at once (Google's embed can only show one place). It only ever
// receives homes the member has unlocked with a paid pass; tapping one opens it.
export default function HomesMap({ listings, city, compact, onOpen, onTrouble }) {
  const box = useRef(null)
  const map = useRef(null)
  const group = useRef(null)

  useEffect(() => {
    const centre = cityCenters[city] || { lat: 5.2, lng: 10.6 }
    const instance = L.map(box.current, { scrollWheelZoom: false, tap: true }).setView([centre.lat, centre.lng], cityCenters[city] ? 13 : 7)
    baseLayers(onTrouble).street.addTo(instance)
    group.current = L.featureGroup().addTo(instance)
    map.current = instance
    const resize = () => instance.invalidateSize()
    window.addEventListener('resize', resize)
    return () => { window.removeEventListener('resize', resize); instance.remove(); map.current = null }
  }, [])

  useEffect(() => {
    const instance = map.current
    if (!instance) return
    group.current.clearLayers()
    const placed = (listings || []).filter((item) => Number.isFinite(item.lat) && Number.isFinite(item.lng))
    for (const item of placed) {
      // Exact pin: the house itself. Otherwise the neighbourhood position as a small area.
      const circle = item.exact
        ? L.marker([item.lat, item.lng], { icon: houseIcon, title: item.title })
        : L.circle([item.lat, item.lng], { radius: 250, color: '#ff7119', weight: 2, fillColor: '#ff7119', fillOpacity: compact ? 0.18 : 0.25 })
      const card = document.createElement('div')
      card.className = 'map-popup'
      const title = document.createElement('b')
      title.textContent = item.title
      const place = document.createElement('span')
      place.textContent = `${item.neighbourhood}, ${item.city} · ${priceLine(item)}`
      card.append(title, place)
      if (!compact) {
        const link = document.createElement('a')
        link.href = `/homes/${encodeURIComponent(item.id)}`
        link.textContent = 'Open this home'
        link.addEventListener('click', (event) => { if (onOpen) { event.preventDefault(); onOpen(item) } })
        card.append(link)
      }
      circle.bindPopup(card)
      circle.addTo(group.current)
    }
    if (placed.length) instance.fitBounds(group.current.getBounds(), { padding: [30, 30], maxZoom: compact ? 15 : 14 })
  }, [listings, compact])

  return <div ref={box} className="search-map-canvas homes-map" role="region" aria-label={compact ? 'Area of this home' : 'Your unlocked homes on the map'} />
}
