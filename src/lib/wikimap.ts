// Data from the server wiki map (https://wiki.greentech-rp.com/pages/map.html).
// A copy saved on our site (public/map, see scripts/snapshot-wiki.mjs) is used first, so the map
// still works when the wiki is down; without the copy everything is read live from the wiki.
// The map is a single 3072×3072 image; places are in map pixel coordinates (y grows down).
import type { Point } from './types'

export const WIKI = 'https://wiki.greentech-rp.com'
export const MAP_IMAGE = `${WIKI}/images/map/map.png`
export const MAP_IMAGE_LOCAL = './map/map.png'

/** Label that says nothing about the place (old waybills saved while the wiki was down) */
export const isGenericLabel = (s: string | null | undefined) => !s?.trim() || s.trim() === 'Точка на карте'

/** Vehicle photo: our saved copy first, the wiki as the fallback */
export function vehiclePhoto(url?: string) {
  const m = url?.match(/wiki\.greentech-rp\.com\/images\/vehicles\/(\d+)\.png/)
  return m ? [`./map/vehicles/${m[1]}.png`, url!] : url ? [url] : []
}
export const MAP_SIZE = 3072

export interface Place { name: string; kind: string; point: Point; address?: string; polygon?: Point[] }

const KIND: Record<string, string> = {
  GOVERNMENT_INSTITUTIONS: 'Учреждение', JOBS: 'Работа', CAR_DEALERSHIPS: 'Автосалон',
  FISHING_SPOTS: 'Рыбалка', OTHER_PLACES: 'Место',
}
const TOWN: Record<string, string> = {
  city: 'Город', town: 'ПГТ', village: 'Село', hamlet: 'Деревня', settlement: 'Посёлок',
  station: 'Станция', suburb: 'Пригород',
}

let promise: Promise<Place[]> | null = null

function centroid(pts: Point[]): Point {
  const x = pts.reduce((a, p) => a + p[0], 0) / pts.length
  const y = pts.reduce((a, p) => a + p[1], 0) / pts.length
  return [Math.round(x), Math.round(y)]
}

/**
 * Loads the wiki's map-data.js inside a sandboxed iframe (opaque origin, so the
 * third-party script cannot touch our session) and receives the places via postMessage.
 */
export function loadPlaces(): Promise<Place[]> {
  if (promise) return promise
  promise = fetch('./map/places.json', { cache: 'no-cache' })
    .then(r => (r.ok ? r.json() : null))
    .catch(() => null)
    .then((saved: Place[] | null) => (Array.isArray(saved) && saved.length ? saved : loadFromWiki()))
  return promise
}

function loadFromWiki(): Promise<Place[]> {
  return new Promise<Place[]>(resolve => {
    const frame = document.createElement('iframe')
    frame.setAttribute('sandbox', 'allow-scripts')
    frame.style.display = 'none'
    const src = `${WIKI}/data/map-data.js?d=${new Date().toISOString().slice(0, 10)}`
    frame.srcdoc = `<script src="${src}"></` + `script><script>
      const pick = n => { try { return eval('typeof ' + n + ' !== "undefined" ? ' + n + ' : []') } catch (e) { return [] } };
      const names = ['CITIES_POLYGONS', ${Object.keys(KIND).map(k => `'${k}'`).join(',')}];
      const out = {}; for (const n of names) out[n] = pick(n);
      parent.postMessage({ gdWiki: JSON.parse(JSON.stringify(out)) }, '*');
    </` + `script>`
    const done = (places: Place[]) => { window.removeEventListener('message', onMsg); frame.remove(); resolve(places) }
    const timer = setTimeout(() => done([]), 15000)
    function onMsg(e: MessageEvent) {
      if (e.source !== frame.contentWindow || !e.data?.gdWiki) return
      clearTimeout(timer)
      type Raw = { name: string; type?: string; points?: Point[]; coords?: Point; address?: string }
      const data = e.data.gdWiki as Record<string, Raw[]>
      const out: Place[] = []
      for (const c of data.CITIES_POLYGONS ?? []) {
        if (c.points?.length) out.push({ name: c.name, kind: TOWN[c.type ?? ''] ?? 'Населённый пункт', point: centroid(c.points), polygon: c.points })
      }
      for (const key of Object.keys(KIND)) {
        for (const p of data[key] ?? []) if (p.coords) out.push({ name: p.name, kind: KIND[key], point: p.coords, address: p.address })
      }
      done(out)
    }
    window.addEventListener('message', onMsg)
    document.body.appendChild(frame)
  })
}

function inPolygon([x, y]: Point, poly: Point[]) {
  let inside = false
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, yi] = poly[i], [xj, yj] = poly[j]
    if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside
  }
  return inside
}

/** Human-readable name for a map point: nearby place, the town it is in, or "near <town>" */
export function placeName(p: Point, places: Place[]): string {
  let best: Place | null = null, bd = Infinity
  for (const pl of places) {
    if (pl.polygon) continue
    const d = Math.hypot(pl.point[0] - p[0], pl.point[1] - p[1])
    if (d < bd) { bd = d; best = pl }
  }
  const town = places.find(pl => pl.polygon && inPolygon(p, pl.polygon))
  if (best && bd < 45) return town && !best.name.includes(town.name) ? `${town.name}, ${best.name}` : best.name
  if (town) return town.name
  let near: Place | null = null, nd = Infinity
  for (const pl of places) {
    if (!pl.polygon) continue
    const d = Math.hypot(pl.point[0] - p[0], pl.point[1] - p[1])
    if (d < nd) { nd = d; near = pl }
  }
  return near ? `Трасса, около: ${near.name}` : ''
}
