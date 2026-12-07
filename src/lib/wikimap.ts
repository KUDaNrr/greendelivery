// Live data from the server wiki map (https://wiki.greentech-rp.com/pages/map.html).
// The map is a single 3072×3072 image; places are in map pixel coordinates (y grows down).
import type { Point } from './types'

export const WIKI = 'https://wiki.greentech-rp.com'
export const MAP_IMAGE = `${WIKI}/images/map/map.png`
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
  promise = new Promise<Place[]>(resolve => {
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
  return promise
}
