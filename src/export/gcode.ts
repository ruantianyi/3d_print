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
function infillSegments(loops: Loop[], layer: number, s: PrintSettings, solid = false, pctOverride?: number): Seg[] {
  const pct = solid ? 100 : Math.max(0, Math.min(100, pctOverride ?? s.infillPct))
  if (pct <= 0 || loops.length === 0) return []
  const lw = s.lineWidthMm > 0 ? s.lineWidthMm : 0.42
  const angles: number[] = solid ? [layer % 2 === 0 ? 45 : -45] : s.infillPattern === 'grid' ? [0, 90] : s.infillPattern === 'cross' ? [45, -45] : [layer % 2 === 0 ? 45 : -45]
  const spacing = (lw * 100) / Math.max(1, pct) * (angles.length > 1 ? 2 : 1)
  const out: Seg[] = []
  for (const ang of angles) {
    const th = (ang * Math.PI) / 180
    const cos = Math.cos(th), sin = Math.sin(th)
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
  colorAt?: (x: number, y: number, z: number) => number
  role?: 'model' | 'support'
  /** Bed sheet: sliced 100% solid so the bed's unevenness stays in the sheet. */
  sheet?: boolean
}

interface PreparedPart {
  tris: Tri[]
  minZ: number
  maxZ: number
  part: GCodePart
}

const BOTTOM_SHELL = 3
const TOP_SHELL = 4
const MIN_RUN_MM = 14 // painted runs shorter than this merge into a neighbour
const MAX_CHANGES = 6 // max ACE swaps per outer-wall loop (each swap ~1 min)

export function generateGCode(
  parts: GCodePart[],
  s: PrintSettings,
  printerName: string,
  slotTemps: Record<number, number>,
  initialSlot: number,
): string {
  const prepared: PreparedPart[] = parts.map((part) => {
    const tris = readTriangles(part.geometry)
    let minZ = Infinity, maxZ = -Infinity
    for (const t of tris) for (const p of [t.a, t.b, t.c]) { if (p.z < minZ) minZ = p.z; if (p.z > maxZ) maxZ = p.z }
    return { tris, minZ, maxZ, part }
  }).filter((p) => p.tris.length > 0)
  const models = prepared.filter((p) => (p.part.role ?? 'model') === 'model')
  const supports = prepared.filter((p) => p.part.role === 'support')
  const feed = Math.round(s.speedMmS * (SPEED_MODE_FACTOR[s.speedMode] ?? 1) * 60)
  const outerFeed = Math.round(feed * 0.7)
  const firstFeed = Math.min(feed, 1500)
  const lines: string[] = []
  lines.push(';KobraWoodStudio — USB print file: plug in and print, no slicing needed')
  lines.push(`;printer ${printerName}`)
  lines.push(`;nozzle_diameter ${s.nozzleMm}mm (swap the physical nozzle to match)`)
  lines.push(`;speed_mode ${s.speedMode} x${SPEED_MODE_FACTOR[s.speedMode] ?? 1} baked into feed rates`)
  lines.push(`;layer_height ${s.layerHeightMm}mm ; line_width ${s.lineWidthMm}mm ; walls ${s.wallCount}`)
  lines.push(`;infill ${s.infillPct}% ${s.infillPattern} ; percent printed in plastic, rest is air`)
  lines.push(`;ACE slots 1-8 = PLA Gold/Earth Brown/Skin/Brown | PETG Green/Blue/Black/White (T0-T7)`)
  lines.push(';color painting: outer wall only (sampled from the on-screen layout); inner walls, infill and top/bottom insides print in the interior slot — the visible surface carries the pattern')
  lines.push(`;ironing ${s.ironing} ; slow low-flow smoothing passes over exposed top surfaces, baked in`)
  lines.push(`;overhangAngleDeg ${s.overhangAngleDeg} ; supports under surfaces past this angle`)
  // Kobra 3 Max V2 start command: heats (initial slot), homes, levels, primes.
  lines.push(`G9111 bedTemp=${s.bedC} extruderTemp=${slotTemps[initialSlot] ?? s.nozzleC}`)
  lines.push(`T${initialSlot} ; load ACE slot ${initialSlot + 1}`)
  lines.push('M220 S100 ; speed mode is baked into the feed rates above')
  lines.push('M117')
  lines.push('M83 ; relative extrusion, as used by the Kobra profile')
  lines.push('G92 E0')
  lines.push('M107 ; fan off for the first layer')

  let curSlot = initialSlot
  let retracted = false
  let curX = 0, curY = 0
  const lh = s.layerHeightMm > 0 ? s.layerHeightMm : 0.2
  const lw = s.lineWidthMm > 0 ? s.lineWidthMm : 0.42
  const filArea = Math.PI * Math.pow(1.75 / 2, 2)
  // Bead cross-section = rectangle plus the rounded bead cap (a pure
  // rectangle over-extrudes ~11% at 0.42 × 0.2 mm).
  const beadArea = (lw - lh) * lh + Math.PI * Math.pow(lh / 2, 2)
  const eFor = (len: number) => (len * beadArea) / filArea

  const retract = () => { if (!retracted) { lines.push('G1 E-0.8 F2400 ; retract'); retracted = true } }
  const deretract = () => { if (retracted) { lines.push('G1 E0.8 F1800 ; deretract'); retracted = false } }
  const travelTo = (x: number, y: number, zTop: number) => {
    const d = Math.hypot(x - curX, y - curY)
    if (d > 4) retract() // short hops (infill spacing) don't need a retract
    if (d > 15) lines.push(`G0 Z${(zTop + 0.2).toFixed(3)} F${feed} ; z-hop`)
    lines.push(`G0 X${(x + 210).toFixed(3)} Y${(y + 210).toFixed(3)} F${feed}`)
    if (d > 15) lines.push(`G0 Z${zTop.toFixed(3)} F${feed}`)
    curX = x; curY = y
  }
  const extrudeTo = (x: number, y: number, f: number, eScale = 1) => {
    deretract()
    const len = Math.hypot(x - curX, y - curY)
    if (len > 1e-9) lines.push(`G1 X${(x + 210).toFixed(3)} Y${(y + 210).toFixed(3)} E${(eFor(len) * eScale).toFixed(5)} F${f}`)
    curX = x; curY = y
  }
  const ensureSlot = (slot: number) => {
    if (slot === curSlot || slot < 0) return
    retract()
    lines.push(`;ACE_CHANGE to slot ${slot + 1}`)
    lines.push(`T${slot} ; ACE tool change — the unit unloads, loads, flushes and wipes itself`)
    lines.push('M400')
    const t = slotTemps[slot]
    if (t) lines.push(`M109 S${t} ; wait for slot ${slot + 1} temperature`)
    curSlot = slot
    retracted = false // the ACE primes the new filament during its change cycle
  }
  const emitLoop = (loop: Loop, zTop: number, f: number) => {
    if (loop.length < 2) return
    travelTo(loop[0].x, loop[0].y, zTop)
    for (let i = 1; i < loop.length; i++) extrudeTo(loop[i].x, loop[i].y, f)
    const d0 = Math.hypot(loop[0].x - curX, loop[0].y - curY)
    if (d0 > 1e-4 && d0 < 5) extrudeTo(loop[0].x, loop[0].y, f)
  }
  const emitSeg = (seg: Seg, zTop: number, f: number, eScale = 1) => {
    travelTo(seg.x1, seg.y1, zTop)
    extrudeTo(seg.x2, seg.y2, f, eScale)
  }
  /** Ray-cast point-in-loop test (iron exposure check). */
  const insideAnyLoop = (x: number, y: number, loops: Loop[]): boolean => {
    for (const loop of loops) {
      let inside = false
      for (let i = 0, j = loop.length - 1; i < loop.length; j = i++) {
        const a = loop[i], b = loop[j]
        if ((a.y > y) !== (b.y > y) && x < ((b.x - a.x) * (y - a.y)) / (b.y - a.y) + a.x) inside = !inside
      }
      if (inside) return true
    }
    return false
  }
  /** Outer wall with wood painting: split into same-slot runs (sampling the
   *  layout at each segment midpoint); runs shorter than MIN_RUN_MM merge
   *  into the previous run so ACE changes stay bounded. */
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
    // Smooth the painting: an ACE swap takes ~a minute, so speckle from the
    // canvas must not become tool changes. Merge the shortest run into its
    // longer neighbour until every run is ≥ MIN_RUN_MM and the loop needs
    // at most MAX_CHANGES swaps. The grain bands survive — they're wide.
    const runLen = (r: { pts: Loop }) => { let l = 0; for (let k = 1; k < r.pts.length; k++) l += Math.hypot(r.pts[k].x - r.pts[k - 1].x, r.pts[k].y - r.pts[k - 1].y); return l }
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
    const modelSlices: Array<Array<{ pp: PreparedPart; loops: Loop[] }>> = []
    for (let l = 0; l < layerCount; l++) {
      const zl = minZ + (l + 0.5) * lh
      modelSlices.push(models.map((pp) => ({ pp, loops: chainSegments(sliceLayer(pp.tris, zl)) })).filter((x) => x.loops.length))
    }
    for (let layer = 0; layer < layerCount; layer++) {
      const zSlice = minZ + (layer + 0.5) * lh
      if (zSlice > maxZ) break
      const zTop = Math.min(maxZ, minZ + (layer + 1) * lh)
      // Slice everything first so empty layers emit nothing.
      const slicedSupports = supports.map((pp) => ({ pp, loops: chainSegments(sliceLayer(pp.tris, zSlice)) })).filter((x) => x.loops.length)
      const slicedModels = modelSlices[layer] ?? []
      if (!slicedSupports.length && !slicedModels.length) continue
      lines.push(`;LAYER:${layer}`)
      lines.push(`;Z:${zTop.toFixed(3)}`)
      lines.push(layer === 1 ? 'M106 S120 ; fan ramps up' : layer === 3 ? 'M106 S255 ; full part cooling' : '')
      if (lines[lines.length - 1] === '') lines.pop()
      lines.push(`G0 Z${zTop.toFixed(3)} F${feed}`)
      layerChangeBudget = MAX_CHANGES
      const layerFeed = layer === 0 ? firstFeed : feed
      // Supports and bed sheet first (support slot), then each model.
      for (const { pp, loops } of slicedSupports) {
        ensureSlot(pp.part.baseSlot)
        lines.push(';SUPPORT')
        // Solid sheet layers and a dense interface at the support top;
        // sparse grid inside otherwise (never hollow single-wall tubes).
        const isSheet = pp.part.sheet === true
        const nearTop = zSlice >= pp.maxZ - 2 * lh - 1e-6
        const supInfill = infillSegments(loops, layer, s, isSheet || nearTop, 15)
        for (const seg of supInfill) emitSeg(seg, zTop, layerFeed)
        for (const loop of loops) emitLoop(loop, zTop, layerFeed)
      }
      for (const { pp, loops } of slicedModels) {
        const interiorSlot = pp.part.interiorSlot ?? pp.part.baseSlot
        ensureSlot(interiorSlot)
        const solid = zTop <= pp.minZ + BOTTOM_SHELL * lh + 1e-6 || zSlice >= pp.maxZ - TOP_SHELL * lh - 1e-6
        const topSolid = zSlice >= pp.maxZ - TOP_SHELL * lh - 1e-6
        const innerClip = wallCount > 1 ? loops.map((l) => offsetLoop(l, lw * wallCount)) : loops
        const infillSegs = infillSegments(innerClip, layer, s, solid)
        for (const seg of infillSegs) emitSeg(seg, zTop, layerFeed)
        // Inner walls first, outer wall last (best surface finish).
        for (const loop of loops) {
          for (let w = wallCount - 1; w >= 1; w--) emitLoop(offsetLoop(loop, lw * w), zTop, layerFeed)
        }
        if (layer === 0 && s.brim) {
          lines.push(';BRIM')
          for (const loop of loops) for (let d = 5; d >= lw; d -= lw) emitLoop(offsetLoop(loop, -d), zTop, layerFeed)
        }
        for (const loop of loops) emitColoredLoop(pp, loop, zSlice, zTop, layer === 0 ? layerFeed : outerFeed)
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
            const nextClip = wallCount > 1 ? next.loops.map((l) => offsetLoop(l, lw * wallCount)) : next.loops
            ironSegs = infillSegs.filter((seg) => !insideAnyLoop((seg.x1 + seg.x2) / 2, (seg.y1 + seg.y2) / 2, nextClip))
          }
          if (ironSegs.length) {
            ensureSlot(interiorSlot)
            lines.push(`;IRONING ${ironSegs.length} passes`)
            for (const seg of ironSegs) emitSeg(seg, zTop, ironFeed, 0.12)
          }
        }
      }
    }
  }
  retract()
  lines.push('M400')
  lines.push('G92 E0 ; zero the extruder')
  lines.push('G1 E-2 F3600')
  if (printedMaxZ < 499) lines.push(`G1 Z${Math.min(500, printedMaxZ + 2).toFixed(3)} F900 ; move print head further up`)
  lines.push('G1 X420 Y420 F12000 ; present print')
  lines.push('M140 S0 ; turn off heatbed')
  lines.push('M104 S0 ; turn off temperature')
  lines.push('M107 ; turn off fan')
  lines.push('M220 S100 ; restore speed')
  lines.push('M84 ; disable motors')
  return lines.join('\n') + '\n'
}
