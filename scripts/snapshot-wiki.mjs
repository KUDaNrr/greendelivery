// Saves a copy of the server wiki map into public/map/ so the site keeps working when the wiki is down:
//   map.png         the 3072×3072 map image
//   places.json     towns (with outlines) and places, same shape as Place[] in src/lib/wikimap.ts
//   vehicles/N.png  vehicle photos for the models listed in src/lib/seed.ts
// Run `node scripts/snapshot-wiki.mjs` from the repo root and commit public/map. If the wiki is unreachable,
// the old copy stays. The wiki's map-data.js is evaluated in a bare vm context (no require/process).
import fs from 'node:fs'
import vm from 'node:vm'

const WIKI = 'https://wiki.greentech-rp.com'
const OUT = 'public/map'
fs.mkdirSync(`${OUT}/vehicles`, { recursive: true })

const KIND = { GOVERNMENT_INSTITUTIONS: 'Учреждение', JOBS: 'Работа', CAR_DEALERSHIPS: 'Автосалон', FISHING_SPOTS: 'Рыбалка', OTHER_PLACES: 'Место' }
const TOWN = { city: 'Город', town: 'ПГТ', village: 'Село', hamlet: 'Деревня', settlement: 'Посёлок', station: 'Станция', suburb: 'Пригород' }

async function get(path) {
  const r = await fetch(WIKI + path, { signal: AbortSignal.timeout(60000), headers: { 'User-Agent': 'GreenDelivery map snapshot' } })
  if (!r.ok) throw new Error(`${path}: HTTP ${r.status}`)
  return r
}

async function places() {
  const js = await (await get('/data/map-data.js')).text()
  const names = ['CITIES_POLYGONS', ...Object.keys(KIND)]
  const ctx = vm.createContext({})
  vm.runInContext(js + `\n;globalThis.__out = {${names.map(n => `${n}: typeof ${n} !== 'undefined' ? ${n} : []`).join(', ')}}`, ctx, { timeout: 5000 })
  const data = JSON.parse(JSON.stringify(ctx.__out))
  const centroid = pts => [Math.round(pts.reduce((a, p) => a + p[0], 0) / pts.length), Math.round(pts.reduce((a, p) => a + p[1], 0) / pts.length)]
  const out = []
  for (const c of data.CITIES_POLYGONS ?? []) if (c.points?.length) out.push({ name: c.name, kind: TOWN[c.type] ?? 'Населённый пункт', point: centroid(c.points), polygon: c.points })
  for (const k of Object.keys(KIND)) for (const p of data[k] ?? []) if (p.coords) out.push({ name: p.name, kind: KIND[k], point: p.coords, ...(p.address ? { address: p.address } : {}) })
  if (out.length < 10) throw new Error(`only ${out.length} places`)
  fs.writeFileSync(`${OUT}/places.json`, JSON.stringify(out))
  return out.length
}

async function mapImage() {
  const png = Buffer.from(await (await get('/images/map/map.png')).arrayBuffer())
  if (png.length < 100_000 || png.subarray(1, 4).toString() !== 'PNG') throw new Error('map.png does not look like the map')
  fs.writeFileSync(`${OUT}/map.png`, png)
  return png.length
}

async function vehicles() {
  const ids = [...fs.readFileSync('src/lib/seed.ts', 'utf8').matchAll(/^\s*\[(\d{3,4}), '/gm)].map(m => m[1])
  let n = 0
  for (const id of ids) {
    const img = Buffer.from(await (await get(`/images/vehicles/${id}.png`)).arrayBuffer())
    if (img.subarray(1, 4).toString() === 'PNG') { fs.writeFileSync(`${OUT}/vehicles/${id}.png`, img); n++ }
  }
  return n
}

for (const [name, job] of [['places', places], ['map', mapImage], ['vehicles', vehicles]]) {
  try { console.log(name, 'ok:', await job()) } catch (e) { console.warn(name, 'kept the old copy:', e.message) }
}
