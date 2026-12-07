// Shortest routes over the road graph of the server map.
// The graph (junctions + road segments with their shape) is built from the wiki map image,
// see scripts/extract-roads.js. Routing is plain Dijkstra; a point clicked off-road is
// snapped to the nearest road and joined to it by a short straight line.
import type { Point } from './types'
import { ROADS_B64 } from './roads-data'

interface Edge { a: number; b: number; main: boolean; pts: Point[]; len: number; cost: number }
interface Graph { nodes: Point[]; edges: Edge[]; adj: number[][]; inMain: Uint8Array }

/** Side streets cost a bit more, so routes prefer main roads when the detour is small. */
const SIDE_ROAD_FACTOR = 1.15

let graph: Graph | null = null

function decode(): Graph {
  const bin = atob(ROADS_B64)
  let i = 0
  const vu = () => { let r = 0, s = 0; for (;;) { const x = bin.charCodeAt(i++); r += (x & 127) * 2 ** s; s += 7; if (x < 128) return r } }
  const vz = () => { const v = vu(); return v % 2 ? -(v + 1) / 2 : v / 2 }
  const nodes: Point[] = []
  let px = 0, py = 0
  for (let n = vu(); n > 0; n--) { px += vz(); py += vz(); nodes.push([px, py]) }
  const edges: Edge[] = []
  const adj: number[][] = nodes.map(() => [])
  let pa = 0
  for (let n = vu(); n > 0; n--) {
    const a = pa + vz(); pa = a
    const b = a + vz()
    const main = vu() === 1
    const pts: Point[] = [nodes[a]]
    let [lx, ly] = nodes[a]
    for (let m = vu(); m > 0; m--) { lx += vz(); ly += vz(); pts.push([lx, ly]) }
    pts.push(nodes[b])
    const len = polyLen(pts)
    const id = edges.length
    edges.push({ a, b, main, pts, len, cost: len * (main ? 1 : SIDE_ROAD_FACTOR) })
    adj[a].push(id)
    if (b !== a) adj[b].push(id)
  }
  // Keep routing on the largest connected network (a few tiny isolated bits exist)
  const comp = new Int32Array(nodes.length).fill(-1)
  let bestComp = -1, bestSize = 0
  for (let s = 0; s < nodes.length; s++) {
    if (comp[s] >= 0) continue
    let size = 0
    const st = [s]; comp[s] = s
    while (st.length) {
      const u = st.pop()!; size++
      for (const id of adj[u]) for (const v of [edges[id].a, edges[id].b]) if (comp[v] < 0) { comp[v] = s; st.push(v) }
    }
    if (size > bestSize) { bestSize = size; bestComp = s }
  }
  const inMain = new Uint8Array(edges.length)
  edges.forEach((e, k) => { inMain[k] = comp[e.a] === bestComp ? 1 : 0 })
  return { nodes, edges, adj, inMain }
}

export function roads(): Graph {
  if (!graph) graph = decode()
  return graph
}

export function polyLen(pts: Point[]) {
  let L = 0
  for (let k = 1; k < pts.length; k++) L += Math.hypot(pts[k][0] - pts[k - 1][0], pts[k][1] - pts[k - 1][1])
  return L
}

interface Snap { edge: number; seg: number; t: number; point: Point; dist: number; along: number }

/** Nearest point on the road network */
export function snap(p: Point): Snap | null {
  const { edges, inMain } = roads()
  let best: Snap | null = null
  for (let e = 0; e < edges.length; e++) {
    if (!inMain[e]) continue
    const pts = edges[e].pts
    let along = 0
    for (let s = 1; s < pts.length; s++) {
      const [ax, ay] = pts[s - 1], [bx, by] = pts[s]
      const dx = bx - ax, dy = by - ay, L2 = dx * dx + dy * dy
      const t = L2 ? Math.max(0, Math.min(1, ((p[0] - ax) * dx + (p[1] - ay) * dy) / L2)) : 0
      const qx = ax + dx * t, qy = ay + dy * t
      const dist = Math.hypot(p[0] - qx, p[1] - qy)
      const segLen = Math.sqrt(L2)
      if (!best || dist < best.dist) best = { edge: e, seg: s, t, point: [Math.round(qx), Math.round(qy)], dist, along: along + segLen * t }
      along += segLen
    }
  }
  return best
}

/** Part of an edge's polyline from its start to the snap point, or from the snap point to its end */
function piece(e: Edge, sn: Snap, toEnd: boolean): Point[] {
  return toEnd ? [sn.point, ...e.pts.slice(sn.seg)] : [...e.pts.slice(0, sn.seg), sn.point]
}

class Heap {
  private a: [number, number][] = []
  get size() { return this.a.length }
  push(item: [number, number]) {
    const a = this.a; a.push(item); let i = a.length - 1
    while (i > 0) { const p = (i - 1) >> 1; if (a[p][0] <= a[i][0]) break; [a[p], a[i]] = [a[i], a[p]]; i = p }
  }
  pop() {
    const a = this.a, top = a[0], last = a.pop()!
    if (a.length) {
      a[0] = last; let i = 0
      for (;;) {
        const l = 2 * i + 1, r = l + 1; let m = i
        if (l < a.length && a[l][0] < a[m][0]) m = l
        if (r < a.length && a[r][0] < a[m][0]) m = r
        if (m === i) break
        ;[a[m], a[i]] = [a[i], a[m]]; i = m
      }
    }
    return top
  }
}

/** Road path between two map points (each snapped to the nearest road) */
export function roadPath(from: Point, to: Point): Point[] | null {
  const g = roads()
  const sa = snap(from), sb = snap(to)
  if (!sa || !sb) return null
  const ea = g.edges[sa.edge], eb = g.edges[sb.edge]
  const factor = (e: Edge) => e.cost / (e.len || 1)

  // Same segment: just walk along it
  let direct: { cost: number; path: Point[] } | null = null
  if (sa.edge === sb.edge) {
    const fwd = sa.along <= sb.along
    const lo = fwd ? sa : sb, hi = fwd ? sb : sa
    const mid = ea.pts.slice(lo.seg, hi.seg)
    const path: Point[] = [lo.point, ...mid, hi.point]
    direct = { cost: Math.abs(sb.along - sa.along) * factor(ea), path: fwd ? path : path.reverse() }
  }

  // Dijkstra from the two ends of the start segment
  const n = g.nodes.length
  const dist = new Float64Array(n).fill(Infinity)
  const via = new Int32Array(n).fill(-1)        // edge used to reach the node
  const heap = new Heap()
  const startCost = [sa.along * factor(ea), (ea.len - sa.along) * factor(ea)]
  const seed = (node: number, c: number) => { if (c < dist[node]) { dist[node] = c; via[node] = -2; heap.push([c, node]) } }
  seed(ea.a, startCost[0]); seed(ea.b, startCost[1])
  const target = [eb.a, eb.b]
  const endCost = [sb.along * factor(eb), (eb.len - sb.along) * factor(eb)]
  let bestEnd = direct ? direct.cost : Infinity
  while (heap.size) {
    const [c, u] = heap.pop()
    if (c > dist[u] || c >= bestEnd) continue
    if (u === target[0]) bestEnd = Math.min(bestEnd, c + endCost[0])
    if (u === target[1]) bestEnd = Math.min(bestEnd, c + endCost[1])
    for (const id of g.adj[u]) {
      const e = g.edges[id], v = e.a === u ? e.b : e.a, nc = c + e.cost
      if (nc < dist[v]) { dist[v] = nc; via[v] = id; heap.push([nc, v]) }
    }
  }
  const viaA = dist[target[0]] + endCost[0], viaB = dist[target[1]] + endCost[1]
  if (direct && direct.cost <= Math.min(viaA, viaB)) return [from, ...direct.path, to]
  if (!isFinite(viaA) && !isFinite(viaB)) return null
  const endNode = viaA <= viaB ? target[0] : target[1]

  // Walk back from the end node to the start segment
  const chain: Point[][] = []
  let u = endNode
  while (via[u] >= 0) {
    const e = g.edges[via[u]]
    const fwd = e.b === u
    chain.push(fwd ? e.pts : [...e.pts].reverse())
    u = fwd ? e.a : e.b
  }
  chain.reverse()
  const out: Point[] = [from]
  // from the snap point to the first node
  const first = u === ea.a ? piece(ea, sa, false).reverse() : piece(ea, sa, true)
  out.push(...first)
  for (const part of chain) out.push(...part.slice(1))
  // from the last node to the snapped end point
  const last = endNode === eb.a ? piece(eb, sb, false) : piece(eb, sb, true).reverse()
  out.push(...last.slice(1), to)
  return dedupe(out)
}

function dedupe(pts: Point[]) {
  const out: Point[] = []
  for (const p of pts) { const q = out[out.length - 1]; if (!q || q[0] !== p[0] || q[1] !== p[1]) out.push(p) }
  return out
}

/** Full route through all stops (start, intermediate points, finish) */
export function buildRoute(stops: Point[]): Point[] {
  if (stops.length < 2) return stops.slice()
  const out: Point[] = []
  for (let k = 1; k < stops.length; k++) {
    const leg = roadPath(stops[k - 1], stops[k]) ?? [stops[k - 1], stops[k]]
    out.push(...(out.length ? leg.slice(1) : leg))
  }
  return dedupe(out)
}
