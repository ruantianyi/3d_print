import type * as THREE from 'three'
import { SPEED_MODE_FACTOR } from '../printer'
import type { PrintSettings } from '../types'

interface Pt { x: number; y: number; z: number }
interface Tri { a: Pt; b: Pt; c: Pt }
interface Seg { x1: number; y1: number; x2: number; y2: number }

function readTriangles(geometry: THREE.BufferGeometry): Tri[] {
  const pos = geometry.getAttribute('position')
  if (!pos) return []
  const tris: Tri[] = []
  const index = geometry.getIndex()
  const pt = (i: number): Pt => ({ x: pos.getX(i), y: pos.getY(i), z: pos.getZ(i) })
  const push = (i0: number, i1: number, i2: number) => tris.push({ a: pt(i0), b: pt(i1), c: pt(i2) })
  if (index) {
    for (let i = 0; i + 2 < index.count; i += 3) push(index.getX(i), index.getX(i + 1), index.getX(i + 2))
  } else {
    for (let i = 0; i + 2 < pos.count; i += 3) push(i, i + 1, i + 2)
  }
  return tris
}

function sliceLayer(tris: Tri[], z: number): Seg[] {
  const segs: Seg[] = []
  const edges: Array<[Pt, Pt]> = []
  for (const t of tris) {
    edges.length = 0
    edges.push([t.a, t.b], [t.b, t.c], [t.c, t.a])
    const pts: Array<{ x: number; y: number }> = []
    for (const [p, q] of edges) {
      const dp = p.z - z
      const dq = q.z - z
      if ((dp < 0 && dq > 0) || (dp > 0 && dq < 0)) {
        const f = dp / (dp - dq)
        pts.push({ x: p.x + (q.x - p.x) * f, y: p.y + (q.y - p.y) * f })
      }
    }
    if (pts.length === 2) {
      const [p, q] = pts
      if (Math.hypot(q.x - p.x, q.y - p.y) > 1e-9) segs.push({ x1: p.x, y1: p.y, x2: q.x, y2: q.y })
    }
  }
  return segs
}

function chainSegments(segs: Seg[]): Array<Array<{ x: number; y: number }>> {
  const TOL = 1e-3
  const used = new Array<boolean>(segs.length).fill(false)
  const loops: Array<Array<{ x: number; y: number }>> = []
  const dist = (ax: number, ay: number, bx: number, by: number) => Math.hypot(ax - bx, ay - by)
  for (let s = 0; s < segs.length; s++) {
    if (used[s]) continue
    used[s] = true
    const first = segs[s]
    const chain: Array<{ x: number; y: number }> = [
      { x: first.x1, y: first.y1 },
      { x: first.x2, y: first.y2 },
    ]
    let extended = true
    while (extended) {
      extended = false
      const end = chain[chain.length - 1]
      let best = -1
      let bestDist = Infinity
      let bestFlip = false
      for (let i = 0; i < segs.length; i++) {
        if (used[i]) continue
        const seg = segs[i]
        const d1 = dist(end.x, end.y, seg.x1, seg.y1)
        const d2 = dist(end.x, end.y, seg.x2, seg.y2)
        if (d1 < bestDist) { bestDist = d1; best = i; bestFlip = false }
        if (d2 < bestDist) { bestDist = d2; best = i; bestFlip = true }
      }
      if (best >= 0 && bestDist <= Math.max(TOL, 0.01)) {
        used[best] = true
        const seg = segs[best]
        chain.push(bestFlip ? { x: seg.x1, y: seg.y1 } : { x: seg.x2, y: seg.y2 })
        extended = true
      }
    }
    if (chain.length >= 2) loops.push(chain)
  }
  return loops
}

type Loop = Array<{ x: number; y: number }>

/** Offset a closed polygon loop inward (negative dist = outward).
 *  Miter joins along the angle bisector; used for extra wall loops,
 *  brim rings, and keeping infill inside the innermost wall. */
function offsetLoop(loop: Loop, dist: number): Loop {
  const pts = loop.slice()
  if (pts.length > 1 && Math.hypot(pts[0].x - pts[pts.length - 1].x, pts[0].y - pts[pts.length - 1].y) < 5) pts.pop()
  if (pts.length < 3 || dist === 0) return pts
  // Signed area: positive = CCW, inward is to the right of travel... use
  // centroid test instead: shrink toward centroid for inward offsets.
  let area = 0
  for (let i = 0; i < pts.length; i++) {
    const a = pts[i], b = pts[(i + 1) % pts.length]
    area += a.x * b.y - b.x * a.y
  }
  const inwardSign = area > 0 ? -1 : 1 // for CCW, inward normal is (dy,-dx) normalized
  const out: Loop = []
  for (let i = 0; i < pts.length; i++) {
    const prev = pts[(i - 1 + pts.length) % pts.length]
    const cur = pts[i]
    const next = pts[(i + 1) % pts.length]
    const e1 = { x: cur.x - prev.x, y: cur.y - prev.y }
    const e2 = { x: next.x - cur.x, y: next.y - cur.y }
    const n1 = { x: e1.y * inwardSign, y: -e1.x * inwardSign }
    const n2 = { x: e2.y * inwardSign, y: -e2.x * inwardSign }
    const l1 = Math.hypot(n1.x, n1.y) || 1
    const l2 = Math.hypot(n2.x, n2.y) || 1
    let nx = n1.x / l1 + n2.x / l2
    let ny = n1.y / l1 + n2.y / l2
    const nl = Math.hypot(nx, ny)
    if (nl < 1e-6) { nx = n1.x / l1; ny = n1.y / l1 } else { nx /= nl; ny /= nl }
    const miter = Math.min(3, 1 / Math.max(0.35, Math.abs(nx * (n1.x / l1) + ny * (n1.y / l1))))
    out.push({ x: cur.x + nx * dist * miter, y: cur.y + ny * dist * miter })
  }
  return out
}

/** Scan-line infill clipped inside the layer loops. Spacing follows the
 *  plastic percentage: 100% = solid lines one line-width apart. */
function infillSegments(loops: Loop[], layer: number, s: PrintSettings): Seg[] {
  const pct = Math.max(0, Math.min(100, s.infillPct))
  if (pct <= 0 || loops.length === 0) return []
  const lw = s.lineWidthMm > 0 ? s.lineWidthMm : 0.42
  const angles: number[] = s.infillPattern === 'grid' ? [0, 90] : s.infillPattern === 'cross' ? [45, -45] : [layer % 2 === 0 ? 45 : -45]
  const spacing = (lw * 100) / Math.max(1, pct) * (angles.length > 1 ? 2 : 1)
  const out: Seg[] = []
  for (const ang of angles) {
    const th = (ang * Math.PI) / 180
    const cos = Math.cos(th), sin = Math.sin(th)
    // Rotate loops into scan frame (u along lines, v across).
    const rot = loops.map((loop) => loop.map((p) => ({ u: p.x * cos + p.y * sin, v: -p.x * sin + p.y * cos, x: p.x, y: p.y })))
    let vMin = Infinity, vMax = -Infinity
    for (const loop of rot) for (const p of loop) { vMin = Math.min(vMin, p.v); vMax = Math.max(vMax, p.v) }
    for (let v = Math.ceil(vMin / spacing) * spacing; v <= vMax; v += spacing) {
      const hits: number[] = []
      for (const loop of rot) {
        for (let i = 0; i + 1 < loop.length; i++) {
          const a = loop[i], b = loop[i + 1]
          if ((a.v < v && b.v >= v) || (b.v < v && a.v >= v)) {
            hits.push(a.u + ((b.u - a.u) * (v - a.v)) / (b.v - a.v))
          }
        }
      }
      hits.sort((a, b) => a - b)
      for (let i = 0; i + 1 < hits.length; i += 2) {
        const u1 = hits[i], u2 = hits[i + 1]
        if (u2 - u1 < 0.4) continue
        out.push({
          x1: u1 * cos - v * sin, y1: u1 * sin + v * cos,
          x2: u2 * cos - v * sin, y2: u2 * sin + v * cos,
        })
      }
    }
  }
  return out
}

export function generateGCode(
  geometry: THREE.BufferGeometry,
  s: PrintSettings,
  printerName: string,
  supportsGeometry?: THREE.BufferGeometry | null,
  supportFilament?: { name: string; hex: string; nozzleC: number } | null,
): string {
  const tris = readTriangles(geometry)
  const supportTris = supportsGeometry ? readTriangles(supportsGeometry) : []
  const feed = Math.round(s.speedMmS * (SPEED_MODE_FACTOR[s.speedMode] ?? 1) * 60)
  const lines: string[] = []
  lines.push(';KobraWoodStudio')
  lines.push(`;printer ${printerName}`)
  lines.push(`;nozzle_diameter ${s.nozzleMm}mm`)
  lines.push(`;speed_mode ${s.speedMode} x${SPEED_MODE_FACTOR[s.speedMode] ?? 1} (M220 baked in below)`)
  lines.push(`;filament ${s.filamentId}`)
  lines.push(`;nozzleC ${s.nozzleC}`)
  lines.push(`;bedC ${s.bedC}`)
  lines.push(`;wallCount ${s.wallCount}`)
  lines.push(`;infillPct ${s.infillPct} ; percent printed in plastic, rest is air`)
  lines.push(`;infillPattern ${s.infillPattern}`)
  lines.push(`;overhangAngleDeg ${s.overhangAngleDeg} ; supports under surfaces past this angle`)
  lines.push(`;supports ${supportTris.length > 0 ? 'on (geometry included)' : 'off'}`)
  if (supportFilament) lines.push(`;supportFilament ${supportFilament.name} ${supportFilament.hex} nozzle=${supportFilament.nozzleC}C ; opposite-material supports release cleanly`)
  // Kobra 3 Max V2 start command: heats, homes, levels and primes on the printer.
  lines.push(`G9111 bedTemp=${s.bedC} extruderTemp=${s.nozzleC}`)
  lines.push(`M220 S${Math.round((SPEED_MODE_FACTOR[s.speedMode] ?? 1) * 100)} ; speed mode baked in — no printer change needed`)
  lines.push('M117')
  lines.push('M83 ; relative extrusion, as used by the Kobra profile')
  lines.push('G92 E0')
  let printedMaxZ = 0
  if (tris.length > 0) {
    let minZ = Infinity
    let maxZ = -Infinity
    for (const t of tris) {
      for (const p of [t.a, t.b, t.c]) {
        if (p.z < minZ) minZ = p.z
        if (p.z > maxZ) maxZ = p.z
      }
    }
    printedMaxZ = maxZ
    const lh = s.layerHeightMm > 0 ? s.layerHeightMm : 0.2
    const lw = s.lineWidthMm > 0 ? s.lineWidthMm : 0.42
    const filArea = Math.PI * Math.pow(1.75 / 2, 2)
    const layerCount = Math.max(0, Math.ceil((maxZ - minZ) / lh))
    for (let layer = 0; layer < layerCount; layer++) {
      const z = minZ + (layer + 0.5) * lh
      if (z > maxZ) break
      const loops = chainSegments(sliceLayer(tris, z))
      const supportLoops = supportTris.length ? chainSegments(sliceLayer(supportTris, z)) : []
      if (loops.length === 0 && supportLoops.length === 0) continue
      lines.push(`;LAYER:${layer}`)
      lines.push(`;Z:${z.toFixed(3)}`)
      lines.push(`G0 Z${z.toFixed(3)} F${feed}`)
      const emitSeg = (x1: number, y1: number, x2: number, y2: number) => {
        lines.push(`G0 X${(x1 + 210).toFixed(3)} Y${(y1 + 210).toFixed(3)} F${feed}`)
        const len = Math.hypot(x2 - x1, y2 - y1)
        if (len > 1e-9) {
          const e = (len * lh * lw) / filArea
          lines.push(`G1 X${(x2 + 210).toFixed(3)} Y${(y2 + 210).toFixed(3)} E${e.toFixed(5)} F${feed}`)
        }
      }
      const wallCount = Math.max(1, Math.round(s.wallCount))
      const innerLoops = wallCount > 1 ? loops.map((l) => offsetLoop(l, lw * wallCount)) : loops
      for (const seg of infillSegments(innerLoops, layer, s)) emitSeg(seg.x1, seg.y1, seg.x2, seg.y2)
      if (supportLoops.length) {
        if (supportFilament) lines.push(`M104 S${supportFilament.nozzleC} ; support filament temperature`)
        lines.push(';SUPPORT')
        for (const seg of supportLoops.flatMap((loop) => {
          const segs: Seg[] = []
          for (let i = 0; i + 1 < loop.length; i++) segs.push({ x1: loop[i].x, y1: loop[i].y, x2: loop[i + 1].x, y2: loop[i + 1].y })
          return segs
        })) emitSeg(seg.x1, seg.y1, seg.x2, seg.y2)
        if (supportFilament) lines.push(`M104 S${s.nozzleC} ; back to model temperature`)
      }
      const emitLoop = (loop: Loop) => {
        if (loop.length < 2) return
        const start = loop[0]
        lines.push(`G0 X${(start.x + 210).toFixed(3)} Y${(start.y + 210).toFixed(3)} F${feed}`)
        let prev = start
        const emitTo = (p: { x: number; y: number }) => {
          const len = Math.hypot(p.x - prev.x, p.y - prev.y)
          if (len > 1e-9) {
            const e = (len * lh * lw) / filArea
            lines.push(`G1 X${(p.x + 210).toFixed(3)} Y${(p.y + 210).toFixed(3)} E${e.toFixed(5)} F${feed}`)
          }
          prev = p
        }
        for (let i = 1; i < loop.length; i++) emitTo(loop[i])
        const closeDist = Math.hypot(start.x - prev.x, start.y - prev.y)
        if (closeDist > 1e-4 && closeDist < 5) emitTo(start)
      }
      // Brim: expanding rings around the part on the first layer only.
      if (layer === 0 && s.brim) {
        lines.push(';BRIM')
        for (const loop of loops) {
          for (let d = 5; d >= lw; d -= lw) emitLoop(offsetLoop(loop, -d))
        }
      }
      // Walls: the sliced loop plus (wallCount - 1) inward offsets.
      for (const loop of loops) {
        emitLoop(loop)
        for (let w = 1; w < wallCount; w++) emitLoop(offsetLoop(loop, lw * w))
      }
    }
  }
  lines.push('M400')
  lines.push('G92 E0')
  lines.push('G1 E-2 F3600')
  if (printedMaxZ < 499) lines.push(`G1 Z${Math.min(500, printedMaxZ + 2).toFixed(3)} F900`)
  lines.push('G1 X420 Y420 F12000')
  lines.push('M140 S0')
  lines.push('M104 S0')
  lines.push('M107')
  lines.push('M84')
  return lines.join('\n') + '\n'
}
