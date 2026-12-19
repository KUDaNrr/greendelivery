import { useEffect, useRef, useState } from 'react'
import L from 'leaflet'
import 'leaflet/dist/leaflet.css'
import { MAP_IMAGE, MAP_IMAGE_LOCAL, MAP_SIZE, type Place } from '../lib/wikimap'
import type { Point } from '../lib/types'

// map pixel (x right, y down) <-> Leaflet CRS.Simple latlng
const toLL = ([x, y]: Point): L.LatLngExpression => [MAP_SIZE - y, x]
const toPx = (ll: L.LatLng): Point => [Math.round(ll.lng), Math.round(MAP_SIZE - ll.lat)]

type Mode = 'auto' | 'start' | 'finish' | 'via'

interface Props {
  /** Points the user placed: start, optional intermediate points, finish */
  stops: Point[]
  /** Road route through the stops (drawn as a line) */
  route: Point[]
  places: Place[]
  editable?: boolean
  onStopsChange?: (stops: Point[]) => void
  height?: number
  /** Short hint above the map */
  hint?: string
}

/** Puts a clicked point into the stops list according to the mode */
function placeStop(stops: Point[], p: Point, mode: Mode): Point[] {
  const s = stops.slice()
  if (mode === 'start') { if (s.length) s[0] = p; else s.push(p); return s }
  if (mode === 'finish') { if (s.length >= 2) s[s.length - 1] = p; else s.push(p); return s }
  if (mode === 'via') { if (s.length >= 2) s.splice(s.length - 1, 0, p); else s.push(p); return s }
  // auto: start, then finish, then move the finish
  if (s.length < 2) s.push(p); else s[s.length - 1] = p
  return s
}

function stopIcon(kind: 'start' | 'finish' | 'via', label: string) {
  return L.divIcon({ className: `stop-pin ${kind}`, html: `<i><span>${label}</span></i>`, iconSize: [28, 28], iconAnchor: [14, 34] })
}

export default function MapView({ stops, route, places, editable, onStopsChange, height = 520, hint }: Props) {
  const el = useRef<HTMLDivElement>(null)
  const map = useRef<L.Map | null>(null)
  const routeLayer = useRef<L.LayerGroup | null>(null)
  const placesLayer = useRef<L.LayerGroup | null>(null)
  const [mode, setMode] = useState<Mode>('auto')
  const [noImage, setNoImage] = useState(false)
  const cb = useRef({ stops, onStopsChange, editable, mode })
  cb.current = { stops, onStopsChange, editable, mode }

  const put = (p: Point) => {
    const { editable, onStopsChange, stops, mode } = cb.current
    if (!editable || !onStopsChange) return
    onStopsChange(placeStop(stops, p, mode))
    if (mode !== 'via') setMode('auto')
  }
  const putRef = useRef(put)
  putRef.current = put

  useEffect(() => {
    const m = L.map(el.current!, { crs: L.CRS.Simple, minZoom: -3, maxZoom: 2, zoomSnap: 0.25, attributionControl: false })
    const bounds: L.LatLngBoundsExpression = [[0, 0], [MAP_SIZE, MAP_SIZE]]
    // Our saved copy first, then the wiki
    const overlay = L.imageOverlay(MAP_IMAGE_LOCAL, bounds).addTo(m)
    overlay.once('error', () => { overlay.once('error', () => setNoImage(true)); overlay.setUrl(MAP_IMAGE) })
    m.fitBounds(bounds)
    m.setMaxBounds(L.latLngBounds([[-500, -500], [MAP_SIZE + 500, MAP_SIZE + 500]]))
    placesLayer.current = L.layerGroup().addTo(m)
    routeLayer.current = L.layerGroup().addTo(m)
    const ro = new ResizeObserver(() => m.invalidateSize())
    ro.observe(el.current!)
    m.on('click', e => putRef.current(toPx(e.latlng)))
    map.current = m
    return () => { ro.disconnect(); m.remove(); map.current = null }
  }, [])

  // Place labels and town outlines from the wiki
  useEffect(() => {
    const g = placesLayer.current
    if (!g) return
    g.clearLayers()
    for (const p of places) {
      if (p.polygon) {
        L.polygon(p.polygon.map(toLL), { color: '#2ecc71', weight: 1, fillOpacity: 0.04, interactive: false }).addTo(g)
        L.marker(toLL(p.point), {
          interactive: false,
          icon: L.divIcon({ className: 'place-label', html: p.name, iconSize: [0, 0] }),
        }).addTo(g)
      } else {
        L.circleMarker(toLL(p.point), { radius: 4, color: '#4c9be8', weight: 1, fillOpacity: 0.8 })
          .bindTooltip(`${p.name}${p.address ? ' · ' + p.address : ''}`)
          .on('click', e => { L.DomEvent.stopPropagation(e); putRef.current(p.point) })
          .addTo(g)
      }
    }
  }, [places])

  // Route line and stop markers
  useEffect(() => {
    const g = routeLayer.current
    if (!g) return
    g.clearLayers()
    if (route.length > 1) {
      L.polyline(route.map(toLL), { color: '#07140d', weight: 8, opacity: 0.55, interactive: false }).addTo(g)
      L.polyline(route.map(toLL), { color: '#2ee88a', weight: 4.5, opacity: 0.95, interactive: false }).addTo(g)
    }
    stops.forEach((pt, i) => {
      const kind = i === 0 ? 'start' : i === stops.length - 1 ? 'finish' : 'via'
      const label = kind === 'start' ? 'А' : kind === 'finish' ? 'Б' : String(i)
      const title = kind === 'start' ? 'Старт' : kind === 'finish' ? 'Финиш' : `Через точку ${i}`
      const mk = L.marker(toLL(pt), { icon: stopIcon(kind, label), draggable: !!editable, keyboard: false })
        .bindTooltip(title + (editable ? ' · перетащите, правый клик — убрать' : ''))
      if (editable) {
        mk.on('dragend', () => {
          const s = cb.current.stops.slice(); s[i] = toPx(mk.getLatLng()); cb.current.onStopsChange?.(s)
        })
        mk.on('contextmenu', e => {
          L.DomEvent.stopPropagation(e)
          cb.current.onStopsChange?.(cb.current.stops.filter((_, j) => j !== i))
        })
      }
      mk.addTo(g)
    })
  }, [route, stops, editable])

  // Zoom out to the route whenever it does not fit the current view
  useEffect(() => {
    const m = map.current
    if (!m || route.length < 2) return
    const b = L.latLngBounds(route.map(toLL))
    const t = setTimeout(() => {
      m.invalidateSize()
      if (!m.getBounds().contains(b)) m.fitBounds(b.pad(0.2), { maxZoom: 0 })
    }, 60)
    return () => clearTimeout(t)
  }, [route])

  const tool = (m: Mode, text: string, title: string) => (
    <button type="button" className={mode === m ? 'on' : ''} title={title} onClick={() => setMode(mode === m ? 'auto' : m)}>{text}</button>
  )

  return (
    <div className="map-wrap">
      {editable && (
        <div className="map-tools">
          <div className="tabs">
            {tool('start', '🟢 Старт', 'Следующий клик поставит точку старта')}
            {tool('finish', '🔴 Финиш', 'Следующий клик поставит точку финиша')}
            {tool('via', '➕ Через точку', 'Клики добавляют промежуточные точки')}
          </div>
          <span className="muted small grow">
            {hint ?? (stops.length === 0 ? 'Кликните по карте, откуда забрать груз'
              : stops.length === 1 ? 'Теперь кликните, куда доставить'
                : 'Маршрут построен по дорогам. Точки можно перетаскивать')}
          </span>
          {stops.length > 0 && <button type="button" className="ghost" onClick={() => onStopsChange?.([])}>Сбросить точки</button>}
        </div>
      )}
      <div ref={el} className="map" style={{ height }} />
      {noImage && <div className="muted small">Картинка карты не загрузилась: вики сервера сейчас недоступна. Маршрут по дорогам всё равно строится.</div>}
    </div>
  )
}
