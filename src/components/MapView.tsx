import { useEffect, useRef } from 'react'
import L from 'leaflet'
import 'leaflet/dist/leaflet.css'
import { MAP_IMAGE, MAP_SIZE, type Place } from '../lib/wikimap'
import type { Point } from '../lib/types'

// map pixel (x right, y down) <-> Leaflet CRS.Simple latlng
const toLL = ([x, y]: Point): L.LatLngExpression => [MAP_SIZE - y, x]
const toPx = (ll: L.LatLng): Point => [Math.round(ll.lng), Math.round(MAP_SIZE - ll.lat)]

interface Props {
  route: Point[]
  places: Place[]
  editable?: boolean
  onChange?: (route: Point[]) => void
  height?: number
}

export default function MapView({ route, places, editable, onChange, height = 520 }: Props) {
  const el = useRef<HTMLDivElement>(null)
  const map = useRef<L.Map | null>(null)
  const routeLayer = useRef<L.LayerGroup | null>(null)
  const placesLayer = useRef<L.LayerGroup | null>(null)
  const cb = useRef({ route, onChange, editable })
  cb.current = { route, onChange, editable }

  useEffect(() => {
    const m = L.map(el.current!, { crs: L.CRS.Simple, minZoom: -2, maxZoom: 2, zoomSnap: 0.25, attributionControl: false })
    const bounds: L.LatLngBoundsExpression = [[0, 0], [MAP_SIZE, MAP_SIZE]]
    L.imageOverlay(MAP_IMAGE, bounds).addTo(m)
    m.fitBounds(bounds)
    m.setMaxBounds(L.latLngBounds([[-500, -500], [MAP_SIZE + 500, MAP_SIZE + 500]]))
    placesLayer.current = L.layerGroup().addTo(m)
    routeLayer.current = L.layerGroup().addTo(m)
    m.on('click', e => {
      const { editable, onChange, route } = cb.current
      if (editable && onChange) onChange([...route, toPx(e.latlng)])
    })
    map.current = m
    return () => { m.remove(); map.current = null }
  }, [])

  // Place labels and town outlines from the wiki
  useEffect(() => {
    const g = placesLayer.current
    if (!g) return
    g.clearLayers()
    for (const p of places) {
      if (p.polygon) {
        L.polygon(p.polygon.map(toLL), { color: '#2ecc71', weight: 1, fillOpacity: 0.05, interactive: false }).addTo(g)
        L.marker(toLL(p.point), {
          interactive: false,
          icon: L.divIcon({ className: 'place-label', html: p.name, iconSize: [0, 0] }),
        }).addTo(g)
      } else {
        L.circleMarker(toLL(p.point), { radius: 4, color: '#4c9be8', weight: 1, fillOpacity: 0.8 })
          .bindTooltip(`${p.name}${p.address ? ' · ' + p.address : ''}`)
          .on('click', e => {
            L.DomEvent.stopPropagation(e)
            const { editable, onChange, route } = cb.current
            if (editable && onChange) onChange([...route, p.point])
          })
          .addTo(g)
      }
    }
  }, [places])

  // Route
  useEffect(() => {
    const g = routeLayer.current
    if (!g) return
    g.clearLayers()
    if (route.length > 1) L.polyline(route.map(toLL), { color: '#2ecc71', weight: 4, opacity: 0.9 }).addTo(g)
    route.forEach((pt, i) => {
      const first = i === 0, last = i === route.length - 1 && route.length > 1
      const mk = L.circleMarker(toLL(pt), {
        radius: first || last ? 8 : 5,
        color: '#07140d', weight: 2,
        fillColor: first ? '#2ecc71' : last ? '#e5534b' : '#e3b341', fillOpacity: 1,
      }).bindTooltip(first ? 'Старт' : last ? 'Финиш' : `Точка ${i + 1}`)
      if (editable) {
        mk.on('contextmenu', e => {
          L.DomEvent.stopPropagation(e)
          cb.current.onChange?.(cb.current.route.filter((_, j) => j !== i))
        })
      }
      mk.addTo(g)
    })
  }, [route, editable])

  return <div ref={el} className="map" style={{ height }} />
}
