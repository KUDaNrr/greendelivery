// Rebuilds src/lib/roads-data.ts when the server map changes.
// Run in the browser console on https://wiki.greentech-rp.com (same origin as the map image),
// then paste the printed string into ROADS_B64.
//
// 1. Road pixels = yellow/orange main roads, grey streets, white roads (map colours).
// 2. Downsample ×2, close small gaps, drop specks, thin to a 1px skeleton (Zhang–Suen).
// 3. Bridge dead ends to nearby roads (gaps under labels), cut the skeleton into
//    junction-to-junction segments, prune short spurs, simplify (RDP).
// 4. Encode: varint zigzag deltas — nodes, then edges [a, b, main?, inner points].
(async () => {
  const img = new Image(); img.src = '/images/map/map.png'; await img.decode()
  const W = img.width, S = 2, w = W / S
  const cv = document.createElement('canvas'); cv.width = cv.height = W
  const cx = cv.getContext('2d'); cx.drawImage(img, 0, 0); const d = cx.getImageData(0, 0, W, W).data
  const yellow = (r, g, b) => r > 225 && g > 175 && b < 170
  const isRoad = (r, g, b) => (yellow(r, g, b) && r >= g - 15)
    || (Math.abs(r - g) < 10 && Math.abs(r - b) < 14 && r >= 188 && r <= 228)
    || (r >= 246 && g >= 246 && b >= 240)
  let M = new Uint8Array(w * w)
  for (let y = 0; y < w; y++) for (let x = 0; x < w; x++) {
    let c = 0
    for (let dy = 0; dy < S; dy++) for (let dx = 0; dx < S; dx++) { const i = ((y * S + dy) * W + x * S + dx) * 4; if (isRoad(d[i], d[i + 1], d[i + 2])) c++ }
    M[y * w + x] = c >= 2 ? 1 : 0
  }
  const morph = (A, dil) => { const B = new Uint8Array(w * w)
    for (let y = 1; y < w - 1; y++) for (let x = 1; x < w - 1; x++) { const i = y * w + x; let v = dil ? 0 : 1
      for (let k = -1; k <= 1; k++) for (let j = -1; j <= 1; j++) { const a = A[i + k * w + j]; if (dil && a) v = 1; if (!dil && !a) v = 0 }
      B[i] = v } return B }
  M = morph(morph(M, true), false)
  const lab = new Int32Array(w * w).fill(-1), st = []
  for (let s = 0; s < w * w; s++) if (M[s] && lab[s] < 0) {
    const comp = []; st.push(s); lab[s] = s
    while (st.length) { const p = st.pop(); comp.push(p); const x = p % w, y = (p / w) | 0
      for (let k = -1; k <= 1; k++) for (let j = -1; j <= 1; j++) { const xx = x + j, yy = y + k; if (xx < 0 || yy < 0 || xx >= w || yy >= w) continue; const q = yy * w + xx; if (M[q] && lab[q] < 0) { lab[q] = s; st.push(q) } } }
    if (comp.length < 400) for (const p of comp) M[p] = 0
  }
  const K = M.slice(); let changed = true
  while (changed) { changed = false
    for (const step of [0, 1]) { const del = []
      for (let y = 1; y < w - 1; y++) for (let x = 1; x < w - 1; x++) { const i = y * w + x; if (!K[i]) continue
        const P = [K[i - w], K[i - w + 1], K[i + 1], K[i + w + 1], K[i + w], K[i + w - 1], K[i - 1], K[i - w - 1]]
        let B = 0; for (const v of P) B += v; if (B < 2 || B > 6) continue
        let A = 0; for (let k = 0; k < 8; k++) if (!P[k] && P[(k + 1) % 8]) A++; if (A !== 1) continue
        if (step === 0 ? (P[0] * P[2] * P[4] || P[2] * P[4] * P[6]) : (P[0] * P[2] * P[6] || P[0] * P[4] * P[6])) continue
        del.push(i) }
      if (del.length) { changed = true; for (const i of del) K[i] = 0 } } }

  const N8 = [-w - 1, -w, -w + 1, -1, 1, w - 1, w, w + 1]
  const deg = i => { let c = 0; for (const o of N8) if (K[i + o]) c++; return c }
  const R = 7
  const near = i => { const seen = new Set([i]); let fr = [i]; for (let s = 0; s < 12; s++) { const nf = []; for (const p of fr) for (const o of N8) { const q = p + o; if (K[q] && !seen.has(q)) { seen.add(q); nf.push(q) } } fr = nf } return seen }
  const ends = []; for (let i = w; i < w * w - w; i++) if (K[i] && deg(i) === 1) ends.push(i)
  for (const e of ends) { const own = near(e), ex = e % w, ey = (e / w) | 0; let best = -1, bd = 1e9
    for (let dy = -R; dy <= R; dy++) for (let dx = -R; dx <= R; dx++) { const x = ex + dx, y = ey + dy; if (x < 1 || y < 1 || x >= w - 1 || y >= w - 1) continue; const q = y * w + x; if (!K[q] || own.has(q)) continue; const dd = dx * dx + dy * dy; if (dd < bd) { bd = dd; best = q } }
    if (best >= 0 && bd <= R * R) { const bx = best % w, by = (best / w) | 0, n = Math.max(Math.abs(bx - ex), Math.abs(by - ey))
      for (let s = 1; s < n; s++) K[Math.round(ey + (by - ey) * s / n) * w + Math.round(ex + (bx - ex) * s / n)] = 1 } }
  const isNode = new Uint8Array(w * w); for (let i = w; i < w * w - w; i++) if (K[i] && deg(i) !== 2) isNode[i] = 1
  const nodeId = new Int32Array(w * w).fill(-1), nodes = []
  for (let i = 0; i < w * w; i++) if (isNode[i] && nodeId[i] < 0) { const id = nodes.length, s2 = [i], mem = []; nodeId[i] = id
    while (s2.length) { const p = s2.pop(); mem.push(p); for (const o of N8) { const q = p + o; if (isNode[q] && nodeId[q] < 0) { nodeId[q] = id; s2.push(q) } } }
    let sx = 0, sy = 0; for (const p of mem) { sx += p % w; sy += (p / w) | 0 } nodes.push({ x: sx / mem.length, y: sy / mem.length, mem }) }
  const used = new Uint8Array(w * w), edges = []
  for (let id = 0; id < nodes.length; id++) for (const s of nodes[id].mem) for (const o of N8) { const q = s + o; if (!K[q] || isNode[q] || used[q]) continue
    const path = [[nodes[id].x, nodes[id].y]]; let prev = s, cur = q, end = -1
    for (;;) { used[cur] = 1; path.push([cur % w, (cur / w) | 0]); let nx = -1
      for (const o2 of N8) { const r = cur + o2; if (r === prev || !K[r]) continue; if (isNode[r]) { if (nodeId[r] !== id || path.length > 3) end = nodeId[r]; continue } if (!used[r]) { nx = r; break } }
      if (nx < 0) break; prev = cur; cur = nx }
    if (end < 0) for (const o2 of N8) { const r = cur + o2; if (isNode[r]) { end = nodeId[r]; break } }
    if (end < 0) continue; path.push([nodes[end].x, nodes[end].y]); edges.push({ a: id, b: end, path }) }
  const len = p => { let L = 0; for (let k = 1; k < p.length; k++) L += Math.hypot(p[k][0] - p[k - 1][0], p[k][1] - p[k - 1][1]); return L }
  let E = edges.filter(e => !(e.a === e.b && len(e.path) < 10))
  for (let it = 0; it < 3; it++) { const dg = new Map(); for (const e of E) { dg.set(e.a, (dg.get(e.a) || 0) + 1); dg.set(e.b, (dg.get(e.b) || 0) + 1) }
    E = E.filter(e => !((dg.get(e.a) === 1 || dg.get(e.b) === 1) && len(e.path) < 8)) }
  const rdp = (pts, eps) => { if (pts.length < 3) return pts; const [ax, ay] = pts[0], [bx, by] = pts[pts.length - 1]; const L = Math.hypot(bx - ax, by - ay) || 1; let mi = -1, md = 0
    for (let k = 1; k < pts.length - 1; k++) { const dd = Math.abs((bx - ax) * (ay - pts[k][1]) - (ax - pts[k][0]) * (by - ay)) / L; if (dd > md) { md = dd; mi = k } }
    if (md <= eps) return [pts[0], pts[pts.length - 1]]; return [...rdp(pts.slice(0, mi + 1), eps).slice(0, -1), ...rdp(pts.slice(mi), eps)] }
  const idx = new Map(), N = [], OUT = []
  const nid = i => { if (!idx.has(i)) { idx.set(i, N.length); N.push([Math.round(nodes[i].x * 2 + 1), Math.round(nodes[i].y * 2 + 1)]) } return idx.get(i) }
  const yAt = (x, y) => { const i = (Math.min(W - 1, Math.max(0, y)) * W + Math.min(W - 1, Math.max(0, x))) * 4; return yellow(d[i], d[i + 1], d[i + 2]) }
  for (const e of E) { const a = nid(e.a), b = nid(e.b)
    const pts = rdp(e.path, 0.9).map(([x, y]) => [Math.round(x * 2 + 1), Math.round(y * 2 + 1)]); pts[0] = N[a]; pts[pts.length - 1] = N[b]
    let yc = 0, n = 0
    for (let k = 1; k < pts.length; k++) { const [x0, y0] = pts[k - 1], [x1, y1] = pts[k]; const L = Math.max(1, Math.round(Math.hypot(x1 - x0, y1 - y0) / 3))
      for (let s = 0; s <= L; s++) { n++; if (yAt(Math.round(x0 + (x1 - x0) * s / L), Math.round(y0 + (y1 - y0) * s / L))) yc++ } }
    OUT.push([a, b, yc / n > 0.6 ? 1 : 0, ...pts.slice(1, -1).flat()]) }
  const bytes = []; const vu = v => { while (v > 127) { bytes.push((v & 127) | 128); v >>>= 7 } bytes.push(v) }; const vz = v => vu(v < 0 ? (-v << 1) - 1 : v << 1)
  vu(N.length); let px = 0, py = 0; for (const [x, y] of N) { vz(x - px); vz(y - py); px = x; py = y }
  vu(OUT.length); let pa = 0
  for (const e of OUT) { vz(e[0] - pa); pa = e[0]; vz(e[1] - e[0]); vu(e[2]); const m = (e.length - 3) / 2; vu(m); let [lx, ly] = N[e[0]]
    for (let k = 0; k < m; k++) { vz(e[3 + 2 * k] - lx); vz(e[4 + 2 * k] - ly); lx = e[3 + 2 * k]; ly = e[4 + 2 * k] } }
  let s = ''; for (const c of bytes) s += String.fromCharCode(c)
  console.log(`${N.length} junctions, ${OUT.length} segments`); console.log(btoa(s))
})()
