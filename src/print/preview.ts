import * as THREE from 'three'
import { PRINTER } from '../printer'
import { TRACK_PROFILE, sampleBranch, type TrackShape } from '../track/catalog'

export interface LayerSlice {
  z: number
  positions: Float32Array // line segment endpoint pairs, bed coords (mm)
  vertexCount: number
}

export interface SlicedModel {
  layers: LayerSlice[]
  layerHeightMm: number
  totalVertices: number
}

interface Pt { x: number; y: number; z: number }

export function sliceModel(geometry: THREE.BufferGeometry, layerHeightMm: number): SlicedModel {
  const pos = geometry.getAttribute('position')
  const lh = layerHeightMm > 0 ? layerHeightMm : 0.2
  if (!pos || pos.count === 0) return { layers: [], layerHeightMm: lh, totalVertices: 0 }
  geometry.computeBoundingBox()
  const bb = geometry.boundingBox!
  const tris: Pt[][] = []
  const index = geometry.getIndex()
  const pt = (i: number): Pt => ({ x: pos.getX(i), y: pos.getY(i), z: pos.getZ(i) })
  if (index) {
    for (let i = 0; i + 2 < index.count; i += 3) tris.push([pt(index.getX(i)), pt(index.getX(i + 1)), pt(index.getX(i + 2))])
  } else {
    for (let i = 0; i + 2 < pos.count; i += 3) tris.push([pt(i), pt(i + 1), pt(i + 2)])
  }
  const layers: LayerSlice[] = []
  let totalVertices = 0
  const count = Math.max(1, Math.ceil((bb.max.z - bb.min.z) / lh))
  for (let li = 0; li < count; li++) {
    const z = bb.min.z + (li + 0.5) * lh
    if (z > bb.max.z) break
    const out: number[] = []
    for (const [a, b, c] of tris) {
      const pts: { x: number; y: number }[] = []
      for (const [p, q] of [[a, b], [b, c], [c, a]] as [Pt, Pt][]) {
        const dp = p.z - z
        const dq = q.z - z
        if ((dp < 0 && dq > 0) || (dp > 0 && dq < 0)) {
          const f = dp / (dp - dq)
          pts.push({ x: p.x + (q.x - p.x) * f, y: p.y + (q.y - p.y) * f })
        }
      }
      if (pts.length === 2) out.push(pts[0].x, pts[0].y, z, pts[1].x, pts[1].y, z)
    }
    const positions = new Float32Array(out)
    totalVertices += positions.length / 3
    layers.push({ z, positions, vertexCount: positions.length / 3 })
  }
  return { layers, layerHeightMm: lh, totalVertices }
}

export interface Measurement {
  sizeMm: { x: number; y: number; z: number }
  minMm: { x: number; y: number; z: number }
  maxMm: { x: number; y: number; z: number }
  triangles: number
  vertices: number
  hasNaN: boolean
  volumeCm3: number
  /** Volume-weighted center of mass (mm, bed coords). */
  centroid: { x: number; y: number; z: number }
  /** Bottom-contact footprint bounds (first ~0.6 mm of the part). */
  footprint: { minX: number; maxX: number; minY: number; maxY: number }
}

export function measureGeometry(geometry: THREE.BufferGeometry): Measurement {
  const pos = geometry.getAttribute('position')
  geometry.computeBoundingBox()
  const bb = geometry.boundingBox ?? new THREE.Box3()
  let hasNaN = false
  if (pos) {
    for (let i = 0; i < pos.count; i++) {
      if (!Number.isFinite(pos.getX(i)) || !Number.isFinite(pos.getY(i)) || !Number.isFinite(pos.getZ(i))) { hasNaN = true; break }
    }
  }
  const index = geometry.getIndex()
  let volume = 0
  let cx = 0, cy = 0, cz = 0
  if (pos) {
    const tri = (a: number, b: number, c: number) => {
      const ax = pos.getX(a), ay = pos.getY(a), az = pos.getZ(a)
      const bx = pos.getX(b), by = pos.getY(b), bz = pos.getZ(b)
      const px = pos.getX(c), py = pos.getY(c), pz = pos.getZ(c)
      const v = (ax * (by * pz - bz * py) - ay * (bx * pz - bz * px) + az * (bx * py - by * px)) / 6
      cx += ((ax + bx + px) / 4) * v
      cy += ((ay + by + py) / 4) * v
      cz += ((az + bz + pz) / 4) * v
      return v
    }
    if (index) for (let i = 0; i + 2 < index.count; i += 3) volume += tri(index.getX(i), index.getX(i + 1), index.getX(i + 2))
    else for (let i = 0; i + 2 < pos.count; i += 3) volume += tri(i, i + 1, i + 2)
  }
  const centroid = volume !== 0
    ? { x: cx / volume, y: cy / volume, z: cz / volume }
    : { x: (bb.min.x + bb.max.x) / 2, y: (bb.min.y + bb.max.y) / 2, z: (bb.min.z + bb.max.z) / 2 }
  let fp = { minX: bb.min.x, maxX: bb.max.x, minY: bb.min.y, maxY: bb.max.y }
  if (pos) {
    let found = false
    const f = { minX: Infinity, maxX: -Infinity, minY: Infinity, maxY: -Infinity }
    for (let i = 0; i < pos.count; i++) {
      if (pos.getZ(i) <= bb.min.z + 0.6) {
        found = true
        f.minX = Math.min(f.minX, pos.getX(i)); f.maxX = Math.max(f.maxX, pos.getX(i))
        f.minY = Math.min(f.minY, pos.getY(i)); f.maxY = Math.max(f.maxY, pos.getY(i))
      }
    }
    if (found) fp = f
  }
  return {
    sizeMm: { x: bb.max.x - bb.min.x, y: bb.max.y - bb.min.y, z: bb.max.z - bb.min.z },
    minMm: { x: bb.min.x, y: bb.min.y, z: bb.min.z },
    maxMm: { x: bb.max.x, y: bb.max.y, z: bb.max.z },
    triangles: index ? index.count / 3 : (pos ? pos.count / 3 : 0),
    vertices: pos ? pos.count : 0,
    hasNaN,
    volumeCm3: Math.abs(volume) / 1000,
    centroid,
    footprint: fp,
  }
}

export interface DimCheck { label: string; ok: boolean; detail: string }

export function expectedTrackSize(shape: TrackShape): { x: number; y: number; z: number } {
  let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity, maxZ = 0
  for (const b of shape.branches) {
    for (const p of sampleBranch(b)) {
      minX = Math.min(minX, p.x); maxX = Math.max(maxX, p.x)
      minY = Math.min(minY, p.y); maxY = Math.max(maxY, p.y)
      maxZ = Math.max(maxZ, p.z)
    }
  }
  // Centerline bounds + full track width across, profile height on top of any rise.
  return { x: (maxX - minX) + TRACK_PROFILE.widthMm, y: (maxY - minY) + TRACK_PROFILE.widthMm, z: maxZ + TRACK_PROFILE.heightMm }
}

/** Toppling risk from a bounding box, same rule as the stability check:
 *  height more than ~4x the narrowest base dimension on a bedslinger. */
export function toppleRisk(geometry: THREE.BufferGeometry): { risky: boolean; slender: number } {
  geometry.computeBoundingBox()
  const bb = geometry.boundingBox!
  const w = Math.max(0.1, bb.max.x - bb.min.x)
  const d = Math.max(0.1, bb.max.y - bb.min.y)
  const slender = (bb.max.z - bb.min.z) / Math.min(w, d)
  return { risky: slender > 4, slender }
}

export function verifyDimensions(
  m: Measurement,
  opts: { expected?: { x: number; y: number; z: number }; layerCount: number; overhangPct: number; brim?: boolean },
): DimCheck[] {
  const bed = PRINTER.bedMm
  const checks: DimCheck[] = []
  checks.push({ label: 'Geometry valid (no NaN)', ok: !m.hasNaN && m.triangles > 0, detail: `${Math.round(m.triangles)} triangles, ${m.vertices} vertices` })
  checks.push({ label: 'Sits on build plate (Z = 0)', ok: Math.abs(m.minMm.z) < 0.6, detail: `bottom at ${m.minMm.z.toFixed(2)} mm` })
  checks.push({
    label: `Fits bed ${bed.x}×${bed.y} mm`,
    ok: m.sizeMm.x <= bed.x && m.sizeMm.y <= bed.y,
    detail: `footprint ${m.sizeMm.x.toFixed(1)} × ${m.sizeMm.y.toFixed(1)} mm`,
  })
  checks.push({ label: `Within build height ${bed.z} mm`, ok: m.sizeMm.z <= bed.z, detail: `height ${m.sizeMm.z.toFixed(1)} mm` })
  checks.push({ label: 'Layers sliced', ok: opts.layerCount > 0, detail: `${opts.layerCount} layers` })
  checks.push({
    label: 'Overhang under 30% (else enable supports)',
    ok: opts.overhangPct < 30,
    detail: `${opts.overhangPct}% of faces past the support angle`,
  })
  // Toppling: center of mass must project inside the footprint with margin,
  // and tall-thin parts (height > ~4x narrowest base) topple on bedslingers.
  {
    const fpW = Math.max(0.1, m.footprint.maxX - m.footprint.minX)
    const fpD = Math.max(0.1, m.footprint.maxY - m.footprint.minY)
    const margin = Math.min(
      m.centroid.x - m.footprint.minX, m.footprint.maxX - m.centroid.x,
      m.centroid.y - m.footprint.minY, m.footprint.maxY - m.centroid.y,
    )
    const slender = m.sizeMm.z / Math.min(fpW, fpD)
    const risky = margin < 3 || slender > 4
    checks.push({
      label: "Stability — won't topple over",
      ok: !risky || (opts.brim === true && margin >= 3),
      detail: risky
        ? `center of mass ${margin.toFixed(1)} mm from footprint edge, height is ${slender.toFixed(1)}x the narrow base${opts.brim ? ' (brim on helps)' : ' — turn Brim on, widen/reorient the base, or slow down'}`
        : `center of mass ${margin.toFixed(1)} mm inside footprint, height ${slender.toFixed(1)}x base width`,
    })
  }
  if (opts.expected) {
    const e = opts.expected
    const close = (a: number, b: number) => Math.abs(a - b) <= Math.max(14, b * 0.18)
    checks.push({
      label: 'Matches blueprint size',
      ok: close(m.sizeMm.x, e.x) && close(m.sizeMm.y, e.y) && Math.abs(m.sizeMm.z - e.z) <= 3.5,
      detail: `measured ${m.sizeMm.x.toFixed(0)}×${m.sizeMm.y.toFixed(0)}×${m.sizeMm.z.toFixed(0)} vs blueprint ${e.x.toFixed(0)}×${e.y.toFixed(0)}×${e.z.toFixed(0)} mm`,
    })
    checks.push({
      label: `Profile height = ${TRACK_PROFILE.heightMm} mm (+rise)`,
      ok: Math.abs(m.sizeMm.z - e.z) <= 3.5,
      detail: `track body ${TRACK_PROFILE.widthMm} wide × ${TRACK_PROFILE.heightMm} tall, grooves ${TRACK_PROFILE.grooveWidthMm}×${TRACK_PROFILE.grooveDepthMm} @ ${TRACK_PROFILE.grooveCentersMm}`,
    })
  }
  return checks
}
