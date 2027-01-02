import type * as THREE from 'three'
import { ACE_SLOT_ORDER, SPEED_MODE_FACTOR, filamentById } from '../printer'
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
  let area = 0
  for (let i = 0; i < pts.length; i++) {
    const a = pts[i], b = pts[(i + 1) % pts.length]
    area += a.x * b.y - b.x * a.y
  }
  const inwardSign = area > 0 ? -1 : 1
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
 *  plastic percentage: 100% = solid lines one line-width apart. Solid shell
 *  layers (top/bottom) pass solid=true for a fully dense fill. */
function infillSegments(loops: Loop[], layer: number, s: PrintSettings, solid = false, pctOverride?: number, monotonic = false, balance?: { cx: number; cy: number; sx: number; sy: number; ballast?: { x: number; y: number; r: number } } | null): Seg[] {
  const pct = solid ? 100 : Math.max(0, Math.min(100, pctOverride ?? s.infillPct))
  if (pct <= 0 || loops.length === 0) return []
  const lw = s.lineWidthMm > 0 ? s.lineWidthMm : 0.42
  // Top surfaces print monotonic (one direction) for an even sheen.
  const angles: number[] = solid ? (monotonic ? [45] : [layer % 2 === 0 ? 45 : -45]) : s.infillPattern === 'grid' ? [0, 90] : s.infillPattern === 'cross' ? [45, -45] : [layer % 2 === 0 ? 45 : -45]
  const spacing = (lw * 100) / Math.max(1, pct) * (angles.length > 1 ? 2 : 1)
  const out: Seg[] = []
  let rowFlip = false
  for (const ang of angles) {
    const th = (ang * Math.PI) / 180
    const cos = Math.cos(th), sin = Math.sin(th)
    const rot = loops.map((loop) => loop.map((p) => ({ u: p.x * cos + p.y * sin, v: -p.x * sin + p.y * cos, x: p.x, y: p.y })))
    let vMin = Infinity, vMax = -Infinity, uMin = Infinity, uMax = -Infinity
    for (const loop of rot) for (const p of loop) { vMin = Math.min(vMin, p.v); vMax = Math.max(vMax, p.v); uMin = Math.min(uMin, p.u); uMax = Math.max(uMax, p.u) }
    // Balanced infill: row spacing is modulated by the density weight
    // at the row's centre, w = clamp(1 + s.(p - c), 0.25, 3), so more
    // plastic lands where the centre of mass needs it. With two fill
    // directions each carries half the density, hence the x2 factor.
    const wAtRow = (v: number) => {
      if (!balance) return 1
      const uMid = (uMin + uMax) / 2
      const xc = uMid * cos - v * sin, yc = uMid * sin + v * cos
      // Ballast keel: rows through the ballast disc print solid
      // (weight 10 x the light average = ~100% at a 10% base).
      if (balance.ballast && Math.hypot(xc - balance.ballast.x, yc - balance.ballast.y) <= balance.ballast.r) return 10
      const f = angles.length > 1 ? 2 : 1
      return Math.max(0.15, Math.min(6, 1 + f * (balance.sx * (xc - balance.cx) + balance.sy * (yc - balance.cy))))
    }
    for (let v = Math.ceil(vMin / spacing) * spacing; v <= vMax; v += balance ? spacing / wAtRow(v) : spacing) {
      const hits: number[] = []
      for (const loop of rot) {
        // Edges wrap (last -> first): sliced loops are not explicitly
        // closed, and dropping the closing edge makes scan lines pair
        // crossings across cavities — fill would span hollow interiors.
        for (let i = 0; i < loop.length; i++) {
          const a = loop[i], b = loop[(i + 1) % loop.length]
          if ((a.v < v && b.v >= v) || (b.v < v && a.v >= v)) {
            hits.push(a.u + ((b.u - a.u) * (v - a.v)) / (b.v - a.v))
          }
        }
      }
      hits.sort((a, b) => a - b)
      // Serpentine: alternate each row's direction so consecutive lines
      // connect end-to-end (short hop, no retract) instead of jumping
      // back across the part for every line.
      rowFlip = !rowFlip
      for (let i = 0; i + 1 < hits.length; i += 2) {
        const u1 = hits[i], u2 = hits[i + 1]
        if (u2 - u1 < 0.4) continue
        const seg = {
          x1: u1 * cos - v * sin, y1: u1 * sin + v * cos,
          x2: u2 * cos - v * sin, y2: u2 * sin + v * cos,
        }
        out.push(rowFlip ? { x1: seg.x2, y1: seg.y2, x2: seg.x1, y2: seg.y1 } : seg)
      }
    }
  }
  return out
}

/** Greedy nearest-neighbour ordering of loose segments (segments may be
 *  flipped). Scan-line fill on a ring shape yields a left-band and a
 *  right-band segment per row; emitting them in scan order crosses the
 *  full diameter twice per row (tens of metres of travel per layer on a
 *  big pot). Chaining nearest-first sweeps up one side and down the
 *  other, so consecutive segments start a few mm from the last end. */
function orderSegments(segs: Seg[]): Seg[] {
  if (segs.length < 3) return segs
  const pool = segs.slice()
  const out: Seg[] = [pool.shift()!]
  let cx = out[0].x2, cy = out[0].y2
  while (pool.length) {
    let best = 0, bestD = Infinity, flip = false
    for (let i = 0; i < pool.length; i++) {
      const s = pool[i]
      const d1 = (s.x1 - cx) * (s.x1 - cx) + (s.y1 - cy) * (s.y1 - cy)
      const d2 = (s.x2 - cx) * (s.x2 - cx) + (s.y2 - cy) * (s.y2 - cy)
      if (d1 < bestD) { bestD = d1; best = i; flip = false }
      if (d2 < bestD) { bestD = d2; best = i; flip = true }
    }
    const s = pool.splice(best, 1)[0]
    const seg = flip ? { x1: s.x2, y1: s.y2, x2: s.x1, y2: s.y1 } : s
    out.push(seg)
    cx = seg.x2; cy = seg.y2
  }
  return out
}

/** Rotate a closed loop so it starts at its back-most point (max Y):
 *  the seam hides at the back, matching the slicer profile. */
function seamAtBack(loop: Loop): Loop {
  if (loop.length < 3) return loop
  let best = 0
  for (let i = 1; i < loop.length; i++) if (loop[i].y > loop[best].y) best = i
  if (best === 0) return loop
  return [...loop.slice(best), ...loop.slice(0, best)]
}

/** One export part: model geometry with its ACE slots, or support/sheet
 *  geometry printed in the support slot. colorAt returns the global ACE
 *  slot (0-based) for the outer wall at a point — wood painting. */
export interface GCodePart {
  geometry: THREE.BufferGeometry
  baseSlot: number
  /** Slot for everything under the patterned outer skin (infill, inner
   *  walls, solid insides). Defaults to baseSlot. */
  interiorSlot?: number
  /** Auto interior: the fill of each layer prints in that layer's own
   *  dominant ring color (whatever the rest of the layer is using), so
   *  the interior never causes a swap of its own. interiorSlot is then
   *  only the fallback for layers with no ring color. */
  interiorAuto?: boolean
  /** Balanced infill target (crane): grade this part's sparse infill
   *  density so the whole plate's centre of mass lands on (x, y) — the
   *  middle of the feet — at a light avgPct average density. */
  balanceTarget?: { x: number; y: number; avgPct: number }
  colorAt?: (x: number, y: number, z: number) => number
  role?: 'model' | 'support'
  /** Bed sheet: sliced 100% solid so the bed's unevenness stays in the sheet. */
  sheet?: boolean
  /** Legacy per-model support-body color. Low-waste bodies now always
   *  print in the layer's own color, so this is ignored by the slicer;
   *  kept for call-site compatibility. */
  bodyColorSlot?: number
}

interface PreparedPart {
  tris: Tri[]
  minZ: number
  maxZ: number
  part: GCodePart
  // Band-mode state: current ring color + hysteresis (candidate/streak).
  bandSlot?: number
  bandCand?: number
  bandStreak?: number
  // Balanced infill: density gradient for this part (see below).
  balance?: { cx: number; cy: number; sx: number; sy: number; avgPct: number; ballast?: { x: number; y: number; r: number } }
}

const BOTTOM_SHELL = 3
const TOP_SHELL = 4
const MIN_RUN_MM = 20 // painted runs shorter than this merge into a neighbour
const MAX_CHANGES = 3 // max ACE swaps per outer-wall loop (each swap ~75 s + ~0.35 g purge)

export async function generateGCode(
  parts: GCodePart[],
  s: PrintSettings,
  printerName: string,
  slotTemps: Record<number, number>,
  initialSlot: number,
  onProgress?: (fraction: number) => void,
  stats?: { swaps: number; timeSec?: number; gramsBySlot?: number[]; totalG?: number; wasteG?: number; supportG?: number; measuredCom?: { x: number; y: number } | null },
): Promise<Blob> {
  const prepared: PreparedPart[] = []
  for (const part of parts) {
    const tris = readTriangles(part.geometry)
    let minZ = Infinity, maxZ = -Infinity
    for (const t of tris) for (const p of [t.a, t.b, t.c]) { if (p.z < minZ) minZ = p.z; if (p.z > maxZ) maxZ = p.z }
    if (tris.length > 0) prepared.push({ tris, minZ, maxZ, part })
    await new Promise((r) => setTimeout(r, 0)) // yield between parts so big plates never lock the page here
  }
  // Time-sliced yielding for the long loops below: an 8-layer block of
  // dense crane cross-sections can take 0.6-2.5 s in a browser, which
  // still reads as a frozen page. Yield whenever ~50 ms of work has
  // accumulated, so input/rendering gets a turn at least ~20x/second.
  let lastYieldAt = performance.now()
  const maybeYield = async () => {
    if (performance.now() - lastYieldAt >= 50) {
      await new Promise((r) => setTimeout(r, 0))
      lastYieldAt = performance.now()
    }
  }
  const models = prepared.filter((p) => (p.part.role ?? 'model') === 'model')
  const supports = prepared.filter((p) => p.part.role === 'support')
  // --- Balanced infill (centre-of-mass targeting) ---------------------
  // For the one part carrying a balanceTarget, grade its sparse infill
  // density with w(p) = 1 + s.(p - c) so the WHOLE plate's centre of
  // mass lands on the target (middle of the feet) at a light average
  // density. Math (exact for a linear weight): a density weight w over
  // a volume keeps its mass and moves its centroid by s * Var(axis).
  // Only the infill fraction of the part's mass obeys the gradient
  // (walls/shells are uniform), and only this part of the assembly is
  // graded, so the slope is overdriven by 1/(fAssembly * fInfill).
  // Slopes clamp so w stays within [0.25, 3] across the part.
  let balanceNote = ''
  let balanceTargetUsed: { x: number; y: number; avgPct: number } | null = null
  {
    const balParts = models.filter((p) => p.part.balanceTarget)
    if (balParts.length) {
      const target = balParts[0].part.balanceTarget!
      const densityOf = (slot: number) => (filamentById(ACE_SLOT_ORDER[slot] ?? '')?.material === 'PETG' ? 1.27 : 1.24)
      const lwB = s.lineWidthMm > 0 ? s.lineWidthMm : 0.42
      // Per part: solid volume moments + estimated PRINTED mass. The
      // printed mass is not the solid mass: walls/shells print solid,
      // the interior prints at the infill percentage. Estimating both
      // is what makes the centre-of-mass prediction match the part
      // that comes off the plate (a solid-volume model overstates how
      // much mass the gradient can move, because feathers and thin
      // features are all wall, no infill).
      interface PM { cx: number; cy: number; varX: number; varY: number; mass: number; infillMass: number; minX: number; maxX: number; minY: number; maxY: number }
      const measures = new Map<PreparedPart, PM>()
      for (const pp of models) {
        let V = 0, mx = 0, my = 0, mxx = 0, myy = 0, area = 0
        let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity
        for (const t of pp.tris) {
          const [a, b, c] = [t.a, t.b, t.c]
          const v = (a.x * (b.y * c.z - b.z * c.y) - a.y * (b.x * c.z - b.z * c.x) + a.z * (b.x * c.y - b.y * c.x)) / 6
          V += v
          mx += (v * (a.x + b.x + c.x)) / 4; my += (v * (a.y + b.y + c.y)) / 4
          mxx += (v / 10) * (a.x * a.x + b.x * b.x + c.x * c.x + a.x * b.x + b.x * c.x + c.x * a.x)
          myy += (v / 10) * (a.y * a.y + b.y * b.y + c.y * c.y + a.y * b.y + b.y * c.y + c.y * a.y)
          const ux = b.x - a.x, uy = b.y - a.y, uz = b.z - a.z, vx = c.x - a.x, vy = c.y - a.y, vz = c.z - a.z
          area += 0.5 * Math.hypot(uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx)
          for (const p of [a, b, c]) { minX = Math.min(minX, p.x); maxX = Math.max(maxX, p.x); minY = Math.min(minY, p.y); maxY = Math.max(maxY, p.y) }
        }
        const cx = mx / V, cy = my / V
        const wallVol = area * s.wallCount * lwB
        const interiorVol = Math.max(0, Math.abs(V) - wallVol)
        const pct = pp.part.balanceTarget ? pp.part.balanceTarget.avgPct : s.infillPct
        const dens = densityOf(pp.part.baseSlot)
        measures.set(pp, {
          cx, cy, varX: Math.max(1, mxx / V - cx * cx), varY: Math.max(1, myy / V - cy * cy),
          mass: (wallVol + interiorVol * pct / 100) * dens,
          infillMass: interiorVol * pct / 100 * dens,
          minX, maxX, minY, maxY,
        })
      }
      const totalMass = [...measures.values()].reduce((a, m) => a + m.mass, 0)
      const asmCx = [...measures.values()].reduce((a, m) => a + m.mass * m.cx, 0) / totalMass
      const asmCy = [...measures.values()].reduce((a, m) => a + m.mass * m.cy, 0) / totalMass
      // One global linear weight field over the graded parts. Shifting
      // the assembly by D needs slope s with D = s * S / M, where S is
      // the graded infill's mass-weighted variance sum (exact for a
      // linear weight; rows clamp w to [0.25, 3] individually).
      const slopeFor = (delta: number, axis: 'x' | 'y') => {
        let S = 0
        for (const pp of balParts) { const m = measures.get(pp)!; S += m.infillMass * (axis === 'x' ? m.varX : m.varY) }
        return S > 0 ? (delta * totalMass) / S : 0
      }
      const clampSlope = (raw: number, c: number, min: number, max: number) => {
        const lo = Math.max(1, c - min), hi = Math.max(1, max - c)
        return raw >= 0 ? Math.min(raw, 2 / hi, 3 / lo) : Math.max(raw, -2 / lo, -3 / hi)
      }
      let gxMin = Infinity, gxMax = -Infinity, gyMin = Infinity, gyMax = -Infinity
      for (const pp of balParts) { const m = measures.get(pp)!; gxMin = Math.min(gxMin, m.minX); gxMax = Math.max(gxMax, m.maxX); gyMin = Math.min(gyMin, m.minY); gyMax = Math.max(gyMax, m.maxY) }
      const sx = clampSlope(slopeFor(target.x - asmCx, 'x'), asmCx, gxMin, gxMax)
      const sy = clampSlope(slopeFor(target.y - asmCy, 'y'), asmCy, gyMin, gyMax)
      // Predicted printed centre of mass: graded parts' infill follows
      // the clamped weight (sampled at tetra centroids); walls and
      // ungraded parts keep their measured centroids. A linear grade
      // alone moves little mass at a light average, so when the
      // residual is still >0.6 mm the solver adds a hidden solid
      // BALLAST keel inside the largest graded part, on the target
      // side, and grows it until the prediction lands on target.
      const weightAt = (px: number, py: number, ballast?: { x: number; y: number; r: number }) => {
        if (ballast && Math.hypot(px - ballast.x, py - ballast.y) <= ballast.r) return 10
        return Math.max(0.15, Math.min(6, 1 + sx * (px - asmCx) + sy * (py - asmCy)))
      }
      const predict = (ballast?: { x: number; y: number; r: number }, ballastPart?: PreparedPart) => {
        let pmx = 0, pmy = 0, tm = 0
        for (const [pp, m] of measures) {
          let pcx = m.cx, pcy = m.cy, mass = m.mass
          if (pp.part.balanceTarget && pp.tris.length) {
            let sw = 0, swx = 0, swy = 0
            for (const t of pp.tris) {
              const v = Math.abs((t.a.x * (t.b.y * t.c.z - t.b.z * t.c.y) - t.a.y * (t.b.x * t.c.z - t.b.z * t.c.x) + t.a.z * (t.b.x * t.c.y - t.b.y * t.c.x)) / 6)
              const px = (t.a.x + t.b.x + t.c.x) / 4, py = (t.a.y + t.b.y + t.c.y) / 4
              const w = weightAt(px, py, pp === ballastPart ? ballast : undefined)
              sw += v; swx += v * w * px; swy += v * w * py
            }
            if (sw > 0) {
              const fInf = m.mass > 0 ? m.infillMass / m.mass : 0
              pcx = m.cx + fInf * (swx / sw - m.cx)
              pcy = m.cy + fInf * (swy / sw - m.cy)
            }
          }
          pmx += mass * pcx; pmy += mass * pcy; tm += mass
        }
        // Ballast adds real mass (solid where the base is light):
        // estimate it from the disc area x graded height and fold it in.
        if (ballast && ballastPart) {
          const height = Math.max(10, (ballastPart.maxZ - ballastPart.minZ) * 0.7)
          const extraG = Math.PI * ballast.r * ballast.r * height * 0.45 * (1 - target.avgPct / 100) * densityOf(ballastPart.part.baseSlot) / 1000
          pmx += extraG * ballast.x; pmy += extraG * ballast.y; tm += extraG
        }
        return { x: pmx / tm, y: pmy / tm }
      }
      let pred = predict()
      let ballast: { x: number; y: number; r: number } | undefined
      let ballastPart: PreparedPart | undefined
      const resid = () => Math.hypot(target.x - pred.x, target.y - pred.y)
      if (resid() > 0.6) {
        ballastPart = balParts.reduce((a, b) => (measures.get(a)!.mass >= measures.get(b)!.mass ? a : b))
        const dx = target.x - asmCx, dy = target.y - asmCy
        const dl = Math.max(1e-6, Math.hypot(dx, dy))
        const reachX = dx > 0 ? gxMax - asmCx : asmCx - gxMin, reachY = dy > 0 ? gyMax - asmCy : asmCy - gyMin
        const reach = Math.max(8, Math.min(Math.abs(dx) > 0.01 ? reachX : 30, Math.abs(dy) > 0.01 ? reachY : 30) * 0.55)
        let r = 3
        for (let iter = 0; iter < 8 && resid() > 0.6 && r <= 19; iter++) {
          ballast = { x: asmCx + (dx / dl) * reach, y: asmCy + (dy / dl) * reach, r }
          pred = predict(ballast, ballastPart)
          r *= 1.35
        }
      }
      balanceTargetUsed = target
      for (const pp of balParts) pp.balance = { cx: asmCx, cy: asmCy, sx, sy, avgPct: pp.part.balanceTarget!.avgPct, ballast: pp === ballastPart ? ballast : undefined }
      balanceNote = `;balanced infill: light ${target.avgPct}% average, density graded (slope ${sx.toFixed(3)}, ${sy.toFixed(3)}/mm)${ballast ? ` + solid ballast keel r=${ballast.r.toFixed(0)}mm inside the body` : ''} — predicted printed centre of mass (${pred.x.toFixed(1)}, ${pred.y.toFixed(1)}) vs solver aim point (${target.x.toFixed(1)}, ${target.y.toFixed(1)}) (the export loop re-aims until the MEASURED centre of mass sits in the middle of the feet/claw area)`
    }
  }
  await new Promise((r) => setTimeout(r, 0))
  lastYieldAt = performance.now()
  let feed = Math.round(s.speedMmS * (SPEED_MODE_FACTOR[s.speedMode] ?? 1) * 60)
  let outerFeed = Math.round(feed * 0.7)
  let firstFeed = Math.min(feed, 1500)
  // Color-blend budget for gradient routing (see the swap section for
  // the full model). Computed here because the header prints it. The
  // melt zone is ~35 mm3 for every nozzle size (bore + nozzle cone;
  // geometry barely changes it) — what scales the blend PATH is the
  // bead area from the actual line width / layer height settings.
  const gradientBeadArea = (s.lineWidthMm - s.layerHeightMm) * s.layerHeightMm + Math.PI * Math.pow(s.layerHeightMm / 2, 2)
  const meltMm3 = 35
  const GRADIENT_PATH_MM = Math.round((0.55 * meltMm3) / Math.max(0.01, gradientBeadArea))
  // STANDARD-mode ACE swap waste model (measured on ACE Pro systems):
  // the filament column between cutter and nozzle tip is ~70 mm ≈
  // 168 mm3, plus ~35 mm3 of melt — ~200 mm3 must be displaced before
  // any washout, and a full dark->light clear takes ~450-650 mm3 total
  // at flush multiplier 1.0. Per swap: 200 mm3 + up to 400 mm3 scaled
  // by how much LIGHTER the new color is (pigment direction matters,
  // nozzle size does not). Grams use the purged (old) filament's
  // density. LOW-waste mode does not use this model: the old filament
  // is cut and retracted, so only the routed melt blend can waste —
  // see ensureSlot.
  const slotLuminance = ACE_SLOT_ORDER.map((id) => {
    const hex = filamentById(id)?.hex ?? '#808080'
    const r = parseInt(hex.slice(1, 3), 16), g = parseInt(hex.slice(3, 5), 16), b = parseInt(hex.slice(5, 7), 16)
    return 0.2126 * r + 0.7152 * g + 0.0722 * b
  })
  const purgeMm3For = (fromSlot: number, toSlot: number) => 200 + 400 * Math.max(0, (slotLuminance[toSlot] ?? 0) - (slotLuminance[fromSlot] ?? 0)) / 255
  // Hotend volumetric limit (~15 mm3/s, Kobra-class): never command a
  // feed whose bead flow exceeds it, whatever nozzle is fitted.
  const flowCapFeed = Math.round((15 / Math.max(0.01, gradientBeadArea)) * 60)
  if (feed > flowCapFeed) { feed = flowCapFeed; outerFeed = Math.round(feed * 0.7); firstFeed = Math.min(feed, 1500) }
  const lines: string[] = []
  lines.push(';KobraWoodStudio — USB print file: plug in and print, no slicing needed')
  lines.push(`;printer ${printerName}`)
  lines.push(`;nozzle_diameter ${s.nozzleMm}mm (swap the physical nozzle to match)`)
  lines.push(`;speed_mode ${s.speedMode} x${SPEED_MODE_FACTOR[s.speedMode] ?? 1} baked into feed rates`)
  lines.push(`;layer_height ${s.layerHeightMm}mm ; line_width ${s.lineWidthMm}mm ; walls ${s.wallCount}`)
  lines.push(`;infill ${s.infillPct}% ${s.infillPattern} ; percent printed in plastic, rest is air`)
  if (balanceNote) lines.push(balanceNote)
  lines.push(`;ACE slots 1-8 = PLA Gold/Earth Brown/Skin/Brown | PETG Green/Water Blue/Black/White (T0-T7)`)
  lines.push(`;color painting (${s.colorStrategy}): ${s.colorStrategy === 'bands' ? 'one dominant color per layer ring; hidden fill follows the band; visible top/bottom faces use the interior slot' : 'color runs around each ring; insides use the interior slot'} — sampled from the on-screen layout`)
  lines.push(`;interior: ${s.interiorFilamentId === 'auto' ? 'auto — each layer fill prints in the same color as the rest of that layer (no interior swaps)' : 'fixed slot (see interiorSlot per part)'}`)
  lines.push(`;waste_mode ${s.wasteMode}${s.wasteMode === 'low' ? ' ; support bodies print in the layer color, only each support top layer uses the opposite material' : s.wasteMode === 'none' ? ' ; one filament for everything, zero swaps (pattern survives as texture only)' : ' ; supports print fully in the support filament'}`)
  lines.push(s.wasteMode === 'low' ? ';ACE swap math (low waste): the old filament is cut and retracted back into the ACE, so the ~70mm column is NOT purged through the nozzle — only the melt-zone blend (~35mm3) can become waste, and it is routed into hidden fill, onto a support, or along the border between the two colours; any unrouted leftover is flushed, with total purge capped at half the printed filament; swap ~75s' : ';ACE swap math: cutter-to-nozzle column ~70mm (~168mm3) + melt ~35mm3 stale per change; purge estimated at flush multiplier 1.0 (200mm3 displacement + up to 400mm3 dark-to-light washout); swap ~75s')
  lines.push(`;color swaps: the blend after a change (~${GRADIENT_PATH_MM}mm of line for this nozzle/line/layer — melt-zone washout) is routed first into hidden fill, then onto a support loop, then along the border between the two colors; only a leftover with no sink is dumped at the waste corner (low waste). No-waste mode never swaps, so no blend exists.`)
  lines.push(`;ironing ${s.ironing} ; slow low-flow smoothing passes over exposed top surfaces, baked in`)
  lines.push(';bridging automatic: spans over air print slower with full fan; short layers slow down (min layer time 8s); small details slow down; top finish is monotonic')
  lines.push(`;overhangAngleDeg ${s.overhangAngleDeg} ; supports under surfaces past this angle`)
  // Kobra 3 Max V2 start command: heats (initial slot), homes, levels, primes.
  lines.push(`G9111 bedTemp=${s.bedC} extruderTemp=${slotTemps[initialSlot] ?? s.nozzleC}`)
  lines.push(`T${initialSlot} ; load ACE slot ${initialSlot + 1}`)
  lines.push('M220 S100 ; speed mode is baked into the feed rates above')
  lines.push('M117')
  lines.push('M83 ; relative extrusion, as used by the Kobra profile')
  lines.push('G92 E0')
  lines.push('M107 ; fan off for the first layer')
  lines.push('M204 S5000 ; pin planner accel to the estimate assumption (Klipper single accel; no M201 in Klipper)')

  let curSlot = initialSlot
  let retracted = false
  let curX = 0, curY = 0
  // Estimate accumulators: filament extruded per ACE slot (filament mm),
  // support extrusion, and simulated move time (trapezoid approximation).
  const slotFilamentMm = new Array<number>(8).fill(0)
  const supportMmBySlot = new Array<number>(8).fill(0)
  let timeSec = 150 // heat-soak, homing, leveling and priming at start
  let curRole: 'model' | 'support' = 'model'
  let lastDirX = 0, lastDirY = 0
  const addMoveTime = (dist: number, feedMmMin: number, dirX = 0, dirY = 0) => {
    if (dist <= 0 || feedMmMin <= 0) return
    const v = feedMmMin / 60
    // Near-collinear continuation (curves, infill rows) cruises — charging
    // a full accel cycle per segment would overestimate time several-fold.
    const cos = dirX * lastDirX + dirY * lastDirY
    if ((dirX !== 0 || dirY !== 0) && cos > 0.94) { timeSec += dist / v; lastDirX = dirX; lastDirY = dirY; return }
    const a = 5000 // one pinned accel for print and travel (M204 S5000 emitted below); Klipper has a single accel
    timeSec += dist > (v * v) / a ? dist / v + v / a : 2 * Math.sqrt(dist / a)
    if (dirX !== 0 || dirY !== 0) { lastDirX = dirX; lastDirY = dirY }
  }
  // Z motion is capped far below the XY feed on this machine (15 mm/s),
  // so timing a 0.2 mm hop at the XY feed would understate it ~2.6x.
  const addZTime = (dist: number) => {
    if (dist <= 0) return
    const v = Math.min(feed / 60, 15)
    const a = 1500
    timeSec += dist > (v * v) / a ? dist / v + v / a : 2 * Math.sqrt(dist / a)
  }
  const lh = s.layerHeightMm > 0 ? s.layerHeightMm : 0.2
  const lw = s.lineWidthMm > 0 ? s.lineWidthMm : 0.42
  const filArea = Math.PI * Math.pow(1.75 / 2, 2)
  // Bead cross-section = rectangle plus the rounded bead cap (a pure
  // rectangle over-extrudes ~11% at 0.42 × 0.2 mm).
  const beadArea = (lw - lh) * lh + Math.PI * Math.pow(lh / 2, 2)
  const eFor = (len: number) => (len * beadArea) / filArea

  const retract = () => { if (!retracted) { lines.push('G1 E-0.8 F2400 ; retract'); retracted = true; timeSec += 0.8 / (2400 / 60) } } // E-only moves take real time
  const deretract = () => { if (retracted) { lines.push('G1 E0.8 F1800 ; deretract'); retracted = false; timeSec += 0.8 / (1800 / 60) } }
  const travelTo = (x: number, y: number, zTop: number) => {
    const d = Math.hypot(x - curX, y - curY)
    if (d > 4) retract() // short hops (infill spacing) don't need a retract
    if (d > 15) { lines.push(`G0 Z${(zTop + 0.2).toFixed(3)} F${feed} ; z-hop`); addZTime(0.2) }
    lines.push(`G0 X${(x + 210).toFixed(2)} Y${(y + 210).toFixed(2)} F${feed}`)
    addMoveTime(d, feed, d > 0 ? (x - curX) / d : 0, d > 0 ? (y - curY) / d : 0)
    if (d > 15) { lines.push(`G0 Z${zTop.toFixed(3)} F${feed}`); addZTime(0.2) }
    curX = x; curY = y
  }
  const extrudeTo = (x: number, y: number, f: number, eScale = 1) => {
    deretract()
    const len = Math.hypot(x - curX, y - curY)
    if (len > 1e-9) {
      const midX = (curX + x) / 2, midY = (curY + y) / 2
      lines.push(`G1 X${(x + 210).toFixed(2)} Y${(y + 210).toFixed(2)} E${(eFor(len) * eScale).toFixed(4)} F${f}`)
      const filMm = eFor(len) * eScale
      if (curRole === 'model' && !comExclude && curSlot >= 0) {
        const g = filMm * (filamentById(ACE_SLOT_ORDER[curSlot] ?? '')?.material === 'PETG' ? 1.27 : 1.24)
        comGX += g * midX; comGY += g * midY; comG += g
      }
      if (gradLeftMm > 0) gradLeftMm = Math.max(0, gradLeftMm - len) // this stretch of line carries the blend
      if (curSlot >= 0 && curSlot < 8) slotFilamentMm[curSlot] += filMm
      if (curRole === 'support' && curSlot >= 0 && curSlot < 8) supportMmBySlot[curSlot] += filMm
      addMoveTime(len, f, (x - curX) / len, (y - curY) / len)
    }
    curX = x; curY = y
  }
  let swapCount = 0
  const slotDensity = (slot: number) => (filamentById(ACE_SLOT_ORDER[slot] ?? '')?.material === 'PETG' ? 1.27 : 1.24)
  const printedGramsSoFar = () => slotFilamentMm.reduce((a, mm, i) => a + (mm * filArea * slotDensity(i)) / 1000, 0)
  // --- Color-blend (gradient) routing ---------------------------------
  // Swap math (measured ACE Pro behavior): the cutter sits ~70 mm of
  // filament above the nozzle tip, so ~168 mm3 of old filament plus
  // ~35 mm3 of melt (~200 mm3) is stale at every change; the ACE then
  // purges through the nozzle (flush multiplier 1.0 assumed). What
  // still shows on the part is the diluted washout tail of that melt:
  // GRADIENT_PATH_MM of bead at the base rate, scaled UP when the new
  // color is lighter than the old (dark->light blends show longest),
  // down when darker. The budget persists across layers and models
  // until real extrusion consumes it; every swap resets it.
  const GRADIENT_ABSORB_MM = 50 // sandwiched runs shorter than this never earn two swaps
  // Measured centre of mass of the printed MODEL parts, accumulated
  // from this file's own extrusion (segment mass x midpoint). This is
  // the ground truth the balanced-infill prediction is checked
  // against — the prediction is only a model, this is arithmetic.
  let comGX = 0, comGY = 0, comG = 0
  let comExclude = false // brim and waste-corner purge are not part of the finished print
  let gradLeftMm = 0 // bead-path mm after the last swap that still shows the blend
  let purgeLineMm = 0 // bead mm dumped to the waste corner (low-waste fallback)
  let purgeGrams = 0 // ACE-side purge waste, from the per-swap volume model
  let sinkLoops: Loop[] = [] // this layer's support loops — a free blend sink
  /** Returns true when a tool change actually happened. Callers use it
   *  to route the first extrusion after a swap along a border (below). */
  const ensureSlot = (slot: number): boolean => {
    if (slot === curSlot || slot < 0) return false
    swapCount++
    timeSec += 75 // one ACE unload/load/flush cycle (ACE 2 Pro class, incl. purge time)
    const lumDelta = (slotLuminance[slot] ?? 0) - (slotLuminance[curSlot] ?? 0)
    const newBlendMm = GRADIENT_PATH_MM * Math.min(2.2, Math.max(0.5, 1 + 1.2 * lumDelta / 255))
    if (s.wasteMode === 'low') {
      // Low waste: the ACE cuts and retracts the old filament back into
      // the unit, so the ~70 mm column is NOT purged through the nozzle —
      // only the melt-zone blend can become waste, and this generator
      // routes that blend into hidden fill, onto supports, or along the
      // border between the two colours (extrudeTo consumes gradLeftMm as
      // it prints). Charge as waste only a leftover blend that never
      // found a sink, and never let the running purge total exceed half
      // the filament printed so far: past that cap the blend rides
      // forward onto the next border instead of being flushed, so the
      // finished file's purge is always <= half its printed filament.
      let carried = false
      if (gradLeftMm > 0) {
        const leftoverG = (gradLeftMm * beadArea * slotDensity(curSlot)) / 1000
        if (purgeGrams + leftoverG <= 0.5 * Math.max(1, printedGramsSoFar())) purgeGrams += leftoverG
        else carried = true
      }
      gradLeftMm = carried ? Math.max(gradLeftMm, newBlendMm) : newBlendMm
    } else if (s.wasteMode === 'standard') {
      purgeGrams += (purgeMm3For(curSlot, slot) * slotDensity(curSlot)) / 1000
      gradLeftMm = newBlendMm
    } // no-waste mode never swaps, so no blend exists there
    retract()
    lines.push(`;ACE_CHANGE to slot ${slot + 1}`)
    lines.push(`T${slot} ; ACE tool change — the unit unloads, loads, flushes and wipes itself`)
    lines.push('M400')
    const t = slotTemps[slot]
    if (t) lines.push(`M109 S${t} ; wait for slot ${slot + 1} temperature`)
    curSlot = slot
    retracted = false // the ACE primes the new filament during its change cycle
    return true
  }
  /** Blend sink: re-trace the longest support loop of this layer with
   *  the new filament. Supports are discarded, so the blend is
   *  invisible — and supports already stand at this Z, unlike a purge
   *  line floating in air. Returns false when no support stands here. */
  const dumpGradientToSupport = (zTop: number, f: number): boolean => {
    if (gradLeftMm <= 0 || !sinkLoops.length) return false
    let best = sinkLoops[0], bestLen = -1
    for (const loop of sinkLoops) { let l = 0; for (let k = 1; k < loop.length; k++) l += Math.hypot(loop[k].x - loop[k - 1].x, loop[k].y - loop[k - 1].y); if (l > bestLen) { bestLen = l; best = loop } }
    lines.push(`;GRADIENT_TO_SUPPORT blend routed onto a support loop (${Math.round(Math.min(gradLeftMm, bestLen))}mm of it)`)
    const role = curRole
    curRole = 'support'
    emitLoop(best, zTop, f)
    curRole = role
    return true
  }
  /** Blend fallback (low waste only): dump the leftover blend as a
   *  prime line in the front-left waste corner. Layer 0 only — higher
   *  layers have no bed to purge onto, so there the budget rides to
   *  the next hidden sink instead of stringing in mid-air. */
  const purgeGradientCorner = (zTop: number, f: number) => {
    if (gradLeftMm <= 0 || s.wasteMode !== 'low') return
    lines.push(`;GRADIENT_PURGE dumping ${Math.round(gradLeftMm)}mm of color blend to the waste corner, not the part`)
    comExclude = true
    let left = gradLeftMm, x = -206, y = -206
    while (left > 0) {
      const segLen = Math.min(56, left)
      emitSeg({ x1: x, y1: y, x2: x + segLen, y2: y }, zTop, f)
      purgeLineMm += segLen
      left -= segLen
      y += 2.2
      const back = Math.min(56, left)
      if (back > 0) { emitSeg({ x1: x + segLen, y1: y, x2: x + segLen - back, y2: y }, zTop, f); purgeLineMm += back; left -= back; y += 2.2 }
    }
    comExclude = false
  }
  const emitLoop = (loop: Loop, zTop: number, f: number) => {
    if (loop.length < 2) return
    // Small details (short loops) print slower, like a slicer's
    // small-perimeter speed — tiny features need time to cool and stick.
    let per = 0
    for (let i = 1; i < loop.length; i++) per += Math.hypot(loop[i].x - loop[i - 1].x, loop[i].y - loop[i - 1].y)
    const ff = per > 0 && per < 50 ? Math.round(f * 0.55) : f
    travelTo(loop[0].x, loop[0].y, zTop)
    for (let i = 1; i < loop.length; i++) extrudeTo(loop[i].x, loop[i].y, ff)
    const d0 = Math.hypot(loop[0].x - curX, loop[0].y - curY)
    if (d0 > 1e-4 && d0 < 5) extrudeTo(loop[0].x, loop[0].y, ff)
  }
  const emitSeg = (seg: Seg, zTop: number, f: number, eScale = 1) => {
    travelTo(seg.x1, seg.y1, zTop)
    extrudeTo(seg.x2, seg.y2, f, eScale)
  }
  /** Material test with hole parity: a point is inside material when an
   *  odd number of loops contain it (islands add, holes subtract). Used for
   *  bridge detection (air below?) and iron exposure (covered above?). */
  /** Containment depth per loop (0 = outer contour, 1 = hole, ...). Holes
   *  must offset opposite to outers, or walls/fill leak into the void. */
  const loopDepths = (loops: Loop[]): number[] => loops.map((l) => loops.reduce((n, o) => n + (o !== l && insideMaterial(l[0].x, l[0].y, [o]) ? 1 : 0), 0))
  const offsetForDepth = (loops: Loop[], dist: number): Loop[] => {
    const d = loopDepths(loops)
    return loops.map((l, i) => offsetLoop(l, (d[i] % 2 === 0 ? 1 : -1) * dist))
  }
  const insideMaterial = (x: number, y: number, loops: Loop[]): boolean => {
    let count = 0
    for (const loop of loops) {
      let inside = false
      for (let i = 0, j = loop.length - 1; i < loop.length; j = i++) {
        const a = loop[i], b = loop[j]
        if ((a.y > y) !== (b.y > y) && x < ((b.x - a.x) * (y - a.y)) / (b.y - a.y) + a.x) inside = !inside
      }
      if (inside) count++
    }
    return count % 2 === 1
  }
  /** Outer wall with wood painting: split into same-slot runs (sampling the
   *  layout at each segment midpoint); runs shorter than MIN_RUN_MM merge
   *  into the previous run so ACE changes stay bounded. */
  /** Dominant (most-covered) slot around this layer's rings, with
   *  3-layer hysteresis so bands change cleanly instead of flickering:
   *  a new color must win 3 layers in a row before the ring switches. */
  const bandSlotFor = (pp: PreparedPart, loops: Loop[], z: number): number => {
    if (!pp.part.colorAt) return pp.part.baseSlot
    const totals = new Map<number, number>()
    for (const loop of loops) {
      for (let i = 0; i < loop.length; i++) {
        const a = loop[i], b = loop[(i + 1) % loop.length]
        const len = Math.hypot(b.x - a.x, b.y - a.y)
        if (len < 1e-6) continue
        const slot = pp.part.colorAt((a.x + b.x) / 2, (a.y + b.y) / 2, z)
        totals.set(slot, (totals.get(slot) ?? 0) + len)
      }
    }
    let dom = pp.part.baseSlot, best = -1
    for (const [slot, l] of totals) if (l > best) { best = l; dom = slot }
    if (pp.bandSlot === undefined || pp.bandSlot < 0) { pp.bandSlot = dom; return dom }
    if (dom === pp.bandSlot) { pp.bandCand = -1; pp.bandStreak = 0; return pp.bandSlot }
    if (pp.bandCand === dom) pp.bandStreak = (pp.bandStreak ?? 0) + 1
    else { pp.bandCand = dom; pp.bandStreak = 1 }
    if ((pp.bandStreak ?? 0) >= 3) { pp.bandSlot = dom; pp.bandCand = -1; pp.bandStreak = 0 }
    return pp.bandSlot
  }

  let layerChangeBudget = MAX_CHANGES
  const emitColoredLoop = (pp: PreparedPart, loop: Loop, z: number, zTop: number, f: number) => {
    const pts = loop.slice()
    if (pts.length > 1 && Math.hypot(pts[0].x - pts[pts.length - 1].x, pts[0].y - pts[pts.length - 1].y) < 5) pts.pop()
    if (pts.length < 2 || !pp.part.colorAt) { emitLoop(seamAtBack(loop), zTop, f); return }
    // Small loops (holes, lettering, details under ~120 mm around) print in
    // the base slot: painting them would cost more swaps than they're worth.
    let perimeter = 0
    for (let i = 0; i < pts.length; i++) { const a = pts[i], b = pts[(i + 1) % pts.length]; perimeter += Math.hypot(b.x - a.x, b.y - a.y) }
    if (perimeter < 120 || layerChangeBudget <= 0) { emitLoop(seamAtBack(loop), zTop, f); return }
    const runs: Array<{ slot: number; pts: Loop }> = []
    for (let i = 0; i < pts.length; i++) {
      const a = pts[i], b = pts[(i + 1) % pts.length]
      const slot = pp.part.colorAt((a.x + b.x) / 2, (a.y + b.y) / 2, z)
      const last = runs[runs.length - 1]
      if (last && last.slot === slot) last.pts.push(b)
      else runs.push({ slot, pts: [a, b] })
    }
    // Majority rule first: if one slot covers ≥70% of the ring, the whole
    // ring prints in it. Wood bands are strata — the majority flips only
    // when a band boundary passes, so most layers need zero swaps.
    {
      const totals = new Map<number, number>()
      let total = 0
      for (const r of runs) { let l = 0; for (let k = 1; k < r.pts.length; k++) l += Math.hypot(r.pts[k].x - r.pts[k - 1].x, r.pts[k].y - r.pts[k - 1].y); totals.set(r.slot, (totals.get(r.slot) ?? 0) + l); total += l }
      let bestSlot = -1, bestLen = 0
      for (const [slot, l] of totals) if (l > bestLen) { bestLen = l; bestSlot = slot }
      if (bestSlot >= 0 && total > 0 && bestLen / total >= 0.7) {
        for (const r of runs) r.slot = bestSlot
        for (let i = runs.length - 1; i > 0; i--) { runs[i - 1].pts.push(...runs[i].pts.slice(1)); runs.splice(i, 1) }
      }
    }
    // Smooth the painting: an ACE swap takes ~a minute, so speckle from the
    // canvas must not become tool changes. Merge the shortest run into its
    // longer neighbour until every run is ≥ MIN_RUN_MM and the loop needs
    // at most MAX_CHANGES swaps. The grain bands survive — they're wide.
    const runLen = (r: { pts: Loop }) => { let l = 0; for (let k = 1; k < r.pts.length; k++) l += Math.hypot(r.pts[k].x - r.pts[k - 1].x, r.pts[k].y - r.pts[k - 1].y); return l }
    // Tiny-color edge case (A-B-A): a run of B sandwiched between two
    // runs of A, shorter than the blend budget, would cost two swaps
    // and never print a single pure millimeter — the cutter may even
    // cycle before B reaches the nozzle. Print it in A instead: zero
    // swaps, zero blend, and a <50 mm border stretch is invisible.
    if (runs.length > 2) {
      for (let i = 0; i < runs.length; i++) {
        const prev = runs[(i - 1 + runs.length) % runs.length], next = runs[(i + 1) % runs.length]
        if (prev.slot === next.slot && prev.slot !== runs[i].slot && runLen(runs[i]) < GRADIENT_ABSORB_MM) runs[i].slot = prev.slot
      }
      for (let i = runs.length - 1; i > 0; i--) {
        if (runs[i].slot === runs[i - 1].slot) { runs[i - 1].pts.push(...runs[i].pts.slice(1)); runs.splice(i, 1) }
      }
    }
    const maxRuns = Math.max(1, Math.min(MAX_CHANGES, layerChangeBudget))
    while (runs.length > 1) {
      let shortest = 0, shortestLen = Infinity
      for (let i = 0; i < runs.length; i++) { const l = runLen(runs[i]); if (l < shortestLen) { shortestLen = l; shortest = i } }
      if (shortestLen >= MIN_RUN_MM && runs.length <= maxRuns) break
      const prev = (shortest - 1 + runs.length) % runs.length
      const next = (shortest + 1) % runs.length
      const into = runLen(runs[prev]) >= runLen(runs[next]) ? prev : next
      if (into === prev) runs[prev].pts.push(...runs[shortest].pts.slice(1))
      else runs[next].pts.unshift(...runs[shortest].pts.slice(0, -1))
      runs.splice(shortest, 1)
      // Neighbours of the same slot now touch: join them.
      for (let i = 0; i < runs.length; i++) {
        const j = (i + 1) % runs.length
        if (j !== i && runs[j].slot === runs[i].slot && runs.length > 1) {
          if (j === 0) { runs[i].pts.push(...runs[0].pts.slice(1)); runs.splice(0, 1) }
          else { runs[i].pts.push(...runs[j].pts.slice(1)); runs.splice(j, 1) }
          break
        }
      }
    }
    layerChangeBudget -= runs.length
    for (const run of runs) {
      ensureSlot(run.slot)
      travelTo(run.pts[0].x, run.pts[0].y, zTop)
      for (let k = 1; k < run.pts.length; k++) extrudeTo(run.pts[k].x, run.pts[k].y, f)
    }
  }

  let printedMaxZ = 0
  let minZ = Infinity, maxZ = -Infinity
  // Layer grid spans the union of model + support + bed sheet, so a sheet
  // under a lifted model is actually sliced and printed first.
  for (const p of prepared) { minZ = Math.min(minZ, p.minZ); maxZ = Math.max(maxZ, p.maxZ) }
  if (models.length > 0) {
    printedMaxZ = maxZ
    const layerCount = Math.max(0, Math.ceil((maxZ - minZ) / lh))
    const wallCount = Math.max(1, Math.round(s.wallCount))
    const ironFeed = Math.round(10 * 60 * (SPEED_MODE_FACTOR[s.speedMode] ?? 1))
    // Pre-slice every layer's model loops: ironing needs next-layer lookahead.
    // Yields to the browser every few layers so the page stays alive and
    // the export progress bar can move (this is the slow part).
    const modelSlices: Array<Array<{ pp: PreparedPart; loops: Loop[] }>> = []
    const supportSlices: Array<Array<{ pp: PreparedPart; loops: Loop[] }>> = []
    for (let l = 0; l < layerCount; l++) {
      const zl = minZ + (l + 0.5) * lh
      modelSlices.push(models.map((pp) => ({ pp, loops: chainSegments(sliceLayer(pp.tris, zl)) })).filter((x) => x.loops.length))
      supportSlices.push(supports.map((pp) => ({ pp, loops: chainSegments(sliceLayer(pp.tris, zl)) })).filter((x) => x.loops.length))
      if (l % 8 === 0) onProgress?.((l / Math.max(1, layerCount)) * 0.6)
      await maybeYield()
    }
    for (let layer = 0; layer < layerCount; layer++) {
      const zSlice = minZ + (layer + 0.5) * lh
      if (zSlice > maxZ) break
      if (layer % 8 === 0) onProgress?.(0.6 + (layer / Math.max(1, layerCount)) * 0.4)
      await maybeYield()
      const zTop = Math.min(maxZ, minZ + (layer + 1) * lh)
      // Slice everything first so empty layers emit nothing.
      const slicedSupports = supportSlices[layer] ?? []
      const slicedModels = modelSlices[layer] ?? []
      if (!slicedSupports.length && !slicedModels.length) continue
      lines.push(`;LAYER:${layer}`)
      lines.push(`;Z:${zTop.toFixed(3)}`)
      const layerStartIdx = lines.length
      const layerTimeStart = timeSec
      const layerSwapStart = swapCount
      const fanLevel = layer === 0 ? 0 : layer < 3 ? 120 : 255
      lines.push(layer === 1 ? 'M106 S120 ; fan ramps up' : layer === 3 ? 'M106 S255 ; full part cooling' : '')
      if (lines[lines.length - 1] === '') lines.pop()
      lines.push(`G0 Z${zTop.toFixed(3)} F${feed}`)
      addZTime(lh)
      layerChangeBudget = MAX_CHANGES
      const layerFeed = layer === 0 ? firstFeed : feed
      // Plan each model's slots for this layer FIRST (support bodies in
      // low-waste mode print in the layer's own color — the first
      // model's fill slot for this layer).
      const plans = slicedModels.map(({ pp, loops }) => {
        const interiorSlot = pp.part.interiorSlot ?? pp.part.baseSlot
        const bandSlot = s.colorStrategy === 'bands' || pp.part.interiorAuto ? bandSlotFor(pp, loops, zSlice) : pp.part.baseSlot
        const solidVis = zTop <= pp.minZ + BOTTOM_SHELL * lh + 1e-6 || zSlice >= pp.maxZ - TOP_SHELL * lh - 1e-6
        const fillSlot = pp.part.interiorAuto ? bandSlot : s.colorStrategy === 'bands' ? (solidVis ? interiorSlot : bandSlot) : interiorSlot
        return { pp, loops, interiorSlot, bandSlot, fillSlot }
      })
      const layerColorSlot = plans[0]?.fillSlot ?? initialSlot
      // Supports and bed sheet first, then each model. Low waste: support
      // BODIES print in the layer's own color (no swaps, no purge); only
      // each pillar's OWN topmost layer uses the opposite material, so
      // the part snaps off cleanly. Tops are detected per loop: a loop
      // is at its top when no loop of the same support part on the next
      // layer covers its centre (the old whole-part maxZ test left every
      // shorter pillar without an interface layer, so it could fuse).
      // All bodies print before all tops, so the slot changes at most
      // twice per layer no matter how many pillars there are. The bed
      // sheet always uses its chosen slot; standard: all support slot.
      const supportGroups = slicedSupports.map(({ pp, loops }) => {
        const next = (supportSlices[layer + 1] ?? []).find((x) => x.pp === pp)
        const topLoops = loops.filter((loop) => {
          if (!next) return true
          let cx = 0, cy = 0
          for (const p of loop) { cx += p.x; cy += p.y }
          cx /= Math.max(1, loop.length); cy /= Math.max(1, loop.length)
          return !next.loops.some((nl) => insideMaterial(cx, cy, [nl]))
        })
        const topSet = new Set(topLoops)
        return { pp, topLoops, bodyLoops: loops.filter((l) => !topSet.has(l)) }
      })
      // Blend sink for this layer: supports stand at this Z and are
      // discarded later, so a swap's gradient can be dumped onto them.
      sinkLoops = supportGroups.flatMap((g) => (g.bodyLoops.length ? g.bodyLoops : g.topLoops))
      const supportSlotFor = (pp: PreparedPart, top: boolean) => pp.part.sheet === true || s.wasteMode === 'standard' ? pp.part.baseSlot
        : s.wasteMode === 'none' ? layerColorSlot
        : top ? pp.part.baseSlot : layerColorSlot // low: bodies in the layer's own color (one swap regime for the whole layer, any number of models)
      for (const which of ['body', 'top'] as const) {
        for (const g of supportGroups) {
          const loopsG = which === 'body' ? g.bodyLoops : g.topLoops
          if (!loopsG.length) continue
          curRole = 'support'
          const supSwapped = ensureSlot(supportSlotFor(g.pp, which === 'top'))
          lines.push(';SUPPORT')
          // Solid sheet layers and a dense interface at each pillar top;
          // sparse grid inside otherwise (never hollow single-wall tubes).
          const dense = g.pp.part.sheet === true || which === 'top'
          const supInfill = infillSegments(loopsG, layer, s, dense, 15)
          // Right after a swap, run the border loops first so the short
          // colour-blend stretch lies along the edge, not across the fill.
          if (supSwapped) {
            for (const loop of loopsG) emitLoop(loop, zTop, layerFeed)
            for (const seg of orderSegments(supInfill)) emitSeg(seg, zTop, layerFeed)
          } else {
            for (const seg of orderSegments(supInfill)) emitSeg(seg, zTop, layerFeed)
            for (const loop of loopsG) emitLoop(loop, zTop, layerFeed)
          }
        }
      }
      curRole = 'model'
      for (const { pp, loops, bandSlot, fillSlot } of plans) {
        // Gradient routing: when the fill starts with a colour swap, the
        // walls (the border) print BEFORE the open fill, so the short
        // blend stretch right after the change lies along the edge of
        // the part instead of streaking across a face. Painted outer
        // runs already follow the ring. When nothing swapped — or the
        // part has no loops to border with — emission keeps its normal
        // fill-then-walls order.
        const fillSwapped = ensureSlot(fillSlot)
        const solid = zTop <= pp.minZ + BOTTOM_SHELL * lh + 1e-6 || zSlice >= pp.maxZ - TOP_SHELL * lh - 1e-6
        const topSolid = zSlice >= pp.maxZ - TOP_SHELL * lh - 1e-6
        const innerClip = wallCount > 1 ? offsetForDepth(loops, lw * wallCount) : loops
        const depths = loopDepths(loops)
        // Fill must stay inside the part: overlapping contours (floor slab
        // + walls in one slice) can pair crossings into stray lines outside
        // the profile — drop any segment whose midpoint is outside.
        const ownSupport = offsetForDepth(loops, -0.3)
        const infillSegs = infillSegments(innerClip, layer, s, solid, !solid && pp.balance ? pp.balance.avgPct : undefined, topSolid, !solid && pp.balance ? pp.balance : null)
          .filter((seg) => insideMaterial((seg.x1 + seg.x2) / 2, (seg.y1 + seg.y2) / 2, ownSupport))
        // Bridging: fill whose midpoint had air below last layer spans
        // between walls — print it slower with the fan full, then restore.
        const prevEntry = layer > 0 ? (modelSlices[layer - 1] ?? []).find((x) => x.pp === pp) : undefined
        let bridgeSegs: Seg[] = []
        let normalSegs = infillSegs
        if (prevEntry && prevEntry.loops.length && zSlice - lh >= pp.minZ - 1e-6) {
          // "Below" = previous layer's full loops (walls included), with
          // hole parity, widened 0.3 mm so boundary-touching fill counts
          // as supported. A widening wall is supported; a span of 3 mm+
          // across a hole or opening is a bridge.
          const prevSupport = offsetForDepth(prevEntry.loops, -0.3)
          const segLen = (seg: Seg) => Math.hypot(seg.x2 - seg.x1, seg.y2 - seg.y1)
          bridgeSegs = infillSegs.filter((seg) => segLen(seg) >= 3 && !insideMaterial((seg.x1 + seg.x2) / 2, (seg.y1 + seg.y2) / 2, prevSupport))
          if (bridgeSegs.length) normalSegs = infillSegs.filter((seg) => segLen(seg) < 3 || insideMaterial((seg.x1 + seg.x2) / 2, (seg.y1 + seg.y2) / 2, prevSupport))
          else bridgeSegs = []
        }
        const emitFill = () => {
          for (const seg of orderSegments(normalSegs)) emitSeg(seg, zTop, layerFeed)
          if (bridgeSegs.length) {
            lines.push(`;BRIDGE ${bridgeSegs.length} spans over air`)
            lines.push('M106 S255 ; bridge fan full')
            const bridgeFeed = Math.min(layerFeed, Math.round(30 * 60 * (SPEED_MODE_FACTOR[s.speedMode] ?? 1)))
            for (const seg of orderSegments(bridgeSegs)) emitSeg(seg, zTop, bridgeFeed)
            lines.push(`M106 S${fanLevel} ; fan back to layer level`)
          }
        }
        const emitWalls = () => {
          // Inner walls first, outer wall last (best surface finish).
          // Holes offset outward (their walls grow into the material,
          // not the void). On layer 0 with a blend pending, the brim
          // (discarded) prints FIRST so the blend lands on the brim,
          // not on the visible bottom walls.
          const brimFirst = layer === 0 && s.brim && gradLeftMm > 0
          const emitBrim = () => {
            lines.push(';BRIM')
            loops.forEach((loop, li) => { if (depths[li] % 2 === 0) for (let d = 5; d >= lw; d -= lw) emitLoop(offsetLoop(loop, -d), zTop, layerFeed) })
          }
          if (brimFirst) { comExclude = true; emitBrim(); comExclude = false }
          loops.forEach((loop, li) => {
            const sign = depths[li] % 2 === 0 ? 1 : -1
            for (let w = wallCount - 1; w >= 1; w--) emitLoop(offsetLoop(loop, sign * lw * w), zTop, layerFeed)
          })
          if (layer === 0 && s.brim && !brimFirst) { comExclude = true; emitBrim(); comExclude = false }
          if (s.colorStrategy === 'bands') {
            ensureSlot(bandSlot)
            for (const loop of loops) emitLoop(seamAtBack(loop), zTop, layer === 0 ? layerFeed : outerFeed)
          } else {
            for (const loop of loops) emitColoredLoop(pp, loop, zSlice, zTop, layer === 0 ? layerFeed : outerFeed)
          }
        }
        // Gradient routing priority: (1) hidden fill of this layer,
        // (1b) a support loop of this layer, (2) the wall border,
        // (3) low-waste leftover dumped at the layer-0 waste corner.
        // With no blend pending, keep the normal order (fill first;
        // walls first right after a fill swap so seams hide).
        if (gradLeftMm > 0 && infillSegs.length && !solid) { emitFill(); emitWalls() }
        else if (gradLeftMm > 0) {
          if (sinkLoops.length) dumpGradientToSupport(zTop, layerFeed)
          else if (layer === 0) purgeGradientCorner(zTop, layerFeed)
          if (loops.length) { emitWalls(); emitFill() } else { emitFill() }
        }
        else if (fillSwapped && loops.length) { emitWalls(); emitFill() } else { emitFill(); emitWalls() }
        // Ironing: slow, low-flow passes over exposed top surfaces, in the
        // interior color, right after the layer prints (nozzle still at
        // this layer's top). 'top' = final surface only; 'exposed' = any
        // top-shell layer whose fill stays uncovered by the next layer.
        if (s.ironing !== 'off' && topSolid && infillSegs.length) {
          const next = (modelSlices[layer + 1] ?? []).find((x) => x.pp === pp)
          const isFinalTop = !next || next.loops.length === 0
          let ironSegs: Seg[] = []
          if (isFinalTop) ironSegs = infillSegs
          else if (s.ironing === 'exposed') {
            const nextClip = wallCount > 1 ? offsetForDepth(next.loops, lw * wallCount) : next.loops
            ironSegs = infillSegs.filter((seg) => !insideMaterial((seg.x1 + seg.x2) / 2, (seg.y1 + seg.y2) / 2, nextClip))
          }
          if (ironSegs.length) {
            // Ironing never swaps: a swap here would stretch the blend
            // across the most visible face at 0.12 flow. Iron in the
            // slot already loaded (dump any pending blend onto a
            // support first when one stands on this layer).
            if (gradLeftMm > 0 && sinkLoops.length) dumpGradientToSupport(zTop, layerFeed)
            lines.push(`;IRONING ${ironSegs.length} passes`)
            for (const seg of orderSegments(ironSegs)) emitSeg(seg, zTop, ironFeed, 0.12)
          }
        }
      }
      // Minimum layer time (8 s): a layer that would finish faster gets
      // every feed in it scaled down (extrusion amounts unchanged), so
      // small tops and details cool instead of melting.
      if (layer > 0) {
        let est = 0, px = 0, py = 0, has = false
        for (let li = layerStartIdx; li < lines.length; li++) {
          const mv = lines[li].match(/^G[01]\s+(.+)/)
          if (!mv) continue
          const fx = mv[1].match(/X(-?[\d.]+)/), fy = mv[1].match(/Y(-?[\d.]+)/), ff = mv[1].match(/F(\d+(?:\.\d+)?)/)
          const nx = fx ? parseFloat(fx[1]) : px, ny = fy ? parseFloat(fy[1]) : py
          if (has && ff) est += Math.hypot(nx - px, ny - py) / (parseFloat(ff[1]) / 60)
          px = nx; py = ny; has = true
        }
        if (est > 0.1 && est < 8) {
          const factor = Math.max(0.35, est / 8)
          for (let li = layerStartIdx; li < lines.length; li++) {
            lines[li] = lines[li].replace(/F(\d+(?:\.\d+)?)/, (_m, v: string) => `F${Math.max(60, Math.round(parseFloat(v) * factor))}`)
          }
          lines.push(`;MIN_LAYER_TIME slowed x${factor.toFixed(2)} (was ~${est.toFixed(1)}s)`)
          // Every feed in this layer was scaled by `factor`, so the
          // estimator's charge for the layer scales by 1/factor (exactly
          // ~8 s unclamped, est/0.35 when the 0.35 floor binds). ACE swap
          // seconds are not feed-scaled and are excluded before dividing.
          const swapSec = 75 * (swapCount - layerSwapStart)
          timeSec = layerTimeStart + swapSec + (timeSec - layerTimeStart - swapSec) / factor
        }
      }
    }
  }
  // Accurate totals from the actual emitted moves: filament per slot
  // (length x density), support share, purge waste, and simulated time.
  const filAreaMm2 = Math.PI * Math.pow(1.75 / 2, 2)
  const gramsOf = (slot: number, mm: number) => {
    const f = filamentById(ACE_SLOT_ORDER[slot] ?? '')
    const density = f && f.material === 'PETG' ? 1.27 : 1.24
    return (mm * filAreaMm2 * density) / 1000
  }
  const gramsBySlot = slotFilamentMm.map((mm, i) => gramsOf(i, mm))
  const totalG = gramsBySlot.reduce((a, b) => a + b, 0)
  const supportG = supportMmBySlot.reduce((a, mm, i) => a + gramsOf(i, mm), 0)
  const wasteG = Math.round(purgeGrams)
  const fmtTime = (sec: number) => { const h = Math.floor(sec / 3600), m = Math.round((sec % 3600) / 60); return h > 0 ? `${h}h ${String(m).padStart(2, '0')}m` : `${m}m` }
  if (stats) {
    stats.swaps = swapCount
    stats.timeSec = Math.round(timeSec)
    stats.gramsBySlot = gramsBySlot.map((g) => Math.round(g))
    stats.totalG = Math.round(totalG)
    stats.wasteG = wasteG
    stats.supportG = Math.round(supportG)
  }
  lines.push(`;ESTIMATE print time ~${fmtTime(timeSec)} (simulated moves + ${swapCount} ACE swaps at ~75s)`)
  slotFilamentMm.forEach((mm, i) => {
    if (mm <= 0) return
    const f = filamentById(ACE_SLOT_ORDER[i])
    lines.push(`;ESTIMATE filament ACE slot ${i + 1} ${f ? `${f.brand} ${f.name} ${f.material}` : ''}: ${Math.round(gramsOf(i, mm))} g (${(mm / 1000).toFixed(1)} m)`)
  })
  lines.push(`;ESTIMATE total filament ${Math.round(totalG)} g (supports ${Math.round(supportG)} g of it) ; purge waste ~${wasteG} g (${swapCount} swaps; ${s.wasteMode === 'low' ? 'low-waste: each swap blend is routed into fill/support/border, only unrouted leftover flushes, total purge capped at half the printed filament' : 'ACE flush at 1.0x: ~200mm3 stale cutter-to-nozzle column + washout per swap'})${purgeLineMm > 0 ? ` ; plus ${Math.round(purgeLineMm)}mm of blend dumped at the waste corner (counted in the slot grams above)` : ''}`)
  if (balanceTargetUsed && comG > 0) {
    const mx = comGX / comG, my = comGY / comG
    lines.push(`;balanced infill MEASURED from this file's extrusion: centre of mass of the printed parts (${mx.toFixed(1)}, ${my.toFixed(1)}) vs solver aim point (${balanceTargetUsed.x.toFixed(1)}, ${balanceTargetUsed.y.toFixed(1)}) — offset ${Math.hypot(mx - balanceTargetUsed.x, my - balanceTargetUsed.y).toFixed(1)}mm (supports, brim and purge excluded; they are removed after printing)`)
    if (stats) stats.measuredCom = { x: mx, y: my }
  }
  lines.push(`;filament_swaps ${swapCount}`)
  retract()
  lines.push('M400')
  lines.push('G92 E0 ; zero the extruder')
  lines.push('G1 E-2 F3600')
  if (printedMaxZ < 499) lines.push(`G1 Z${Math.min(500, printedMaxZ + 2).toFixed(3)} F900 ; move print head further up`)
  lines.push('G0 X420 Y420 F12000 ; present print')
  lines.push('M140 S0 ; turn off heatbed')
  lines.push('M104 S0 ; turn off temperature')
  lines.push('M107 ; turn off fan')
  lines.push('M220 S100 ; restore speed')
  lines.push('M84 ; disable motors')
  // Assemble as chunked Blob parts: one giant joined string hits the
  // browser's max string length on big plates ("Invalid string length").
  const blobParts: string[] = []
  const CHUNK = 50000
  for (let i = 0; i < lines.length; i += CHUNK) {
    blobParts.push(lines.slice(i, i + CHUNK).join('\n') + (i + CHUNK < lines.length ? '\n' : ''))
  }
  return new Blob(blobParts, { type: 'text/plain' })
}
