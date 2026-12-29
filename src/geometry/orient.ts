import * as THREE from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'

function triangleData(geometry: THREE.BufferGeometry): { normal: THREE.Vector3; centroid: THREE.Vector3; area: number }[] {
  const pos = geometry.getAttribute('position')
  if (!pos) return []
  const out: { normal: THREE.Vector3; centroid: THREE.Vector3; area: number }[] = []
  const a = new THREE.Vector3()
  const b = new THREE.Vector3()
  const c = new THREE.Vector3()
  const ab = new THREE.Vector3()
  const ac = new THREE.Vector3()
  const push = (i0: number, i1: number, i2: number) => {
    a.fromBufferAttribute(pos, i0)
    b.fromBufferAttribute(pos, i1)
    c.fromBufferAttribute(pos, i2)
    ab.subVectors(b, a)
    ac.subVectors(c, a)
    const n = new THREE.Vector3().crossVectors(ab, ac)
    if (n.lengthSq() === 0) return
    const area = n.length() / 2
    n.normalize()
    const centroid = new THREE.Vector3().addVectors(a, b).add(c).divideScalar(3)
    out.push({ normal: n, centroid, area })
  }
  if (geometry.index) {
    const idx = geometry.index
    for (let i = 0; i + 2 < idx.count; i += 3) push(idx.getX(i), idx.getX(i + 1), idx.getX(i + 2))
  } else {
    for (let i = 0; i + 2 < pos.count; i += 3) push(i, i + 1, i + 2)
  }
  return out
}

export function layFlat(geometry: THREE.BufferGeometry): THREE.Euler {
  const geo = geometry
  geo.computeBoundingBox()
  const bb = geo.boundingBox
  if (!bb) return new THREE.Euler(0, 0, 0)
  const size = new THREE.Vector3()
  bb.getSize(size)
  // Largest face is perpendicular to the smallest dimension.
  if (size.z <= size.x && size.z <= size.y) return new THREE.Euler(0, 0, 0)
  if (size.x <= size.y) return new THREE.Euler(0, Math.PI / 2, 0)
  return new THREE.Euler(Math.PI / 2, 0, 0)
}

export function autoOrient(geometry: THREE.BufferGeometry): { rotation: THREE.Euler; reason: string } {
  const rotation = layFlat(geometry)
  geometry.computeBoundingBox()
  const bb = geometry.boundingBox
  if (!bb) return { rotation, reason: 'Empty geometry; no rotation applied.' }
  const size = new THREE.Vector3()
  bb.getSize(size)
  if (rotation.x === 0 && rotation.y === 0 && rotation.z === 0) {
    return { rotation, reason: `Largest face already down (${size.x.toFixed(1)} x ${size.y.toFixed(1)} mm base, ${size.z.toFixed(1)} mm tall).` }
  }
  if (rotation.y !== 0) {
    return { rotation, reason: `Rotated about Y so the largest face (normal along X, thickness ${size.x.toFixed(1)} mm) faces down.` }
  }
  return { rotation, reason: `Rotated about X so the largest face (normal along Y, thickness ${size.y.toFixed(1)} mm) faces down.` }
}

/** Faces smaller than this are texture-scale detail, never support triggers.
 *  Wood texture is surface-only (canvas + ~0.5 mm bump), so at 60° it must
 *  never generate supports — only real geometry faces count. */
export const MIN_SUPPORT_FACE_AREA_MM2 = 4

function triArea(t: { area: number }): number {
  return t.area
}

export function overhangRatio(geometry: THREE.BufferGeometry, angleDeg = 60): number {
  const tris = triangleData(geometry)
  if (tris.length === 0) return 0
  const threshold = -Math.cos((angleDeg * Math.PI) / 180)
  let overhang = 0
  let counted = 0
  for (const t of tris) {
    if (triArea(t) < MIN_SUPPORT_FACE_AREA_MM2) continue
    counted++
    // Exclude the flat bottom face sitting at z=0.
    if (Math.abs(t.centroid.z) < 1e-6 && t.normal.z < 0) continue
    if (t.normal.z < threshold) overhang++
  }
  return counted === 0 ? 0 : overhang / counted
}

export interface SupportOptions {
  /** Air gap between support top and the part (mm) so it releases cleanly. */
  zGapMm?: number
  /** Support footprint is this much wider than the contact point per side (mm). */
  oversizeMm?: number
}

export function buildSupportPillars(
  geometry: THREE.BufferGeometry,
  maxGapMm?: number,
  angleDeg = 60,
  opts: SupportOptions = {},
): THREE.BufferGeometry {
  const zGap = opts.zGapMm ?? 0.2
  const oversize = opts.oversizeMm ?? 1.5
  const tris = triangleData(geometry)
  const threshold = -Math.cos((angleDeg * Math.PI) / 180)
  const cells = new Map<string, { x: number; y: number; z: number }>()
  for (const t of tris) {
    if (triArea(t) < MIN_SUPPORT_FACE_AREA_MM2) continue // texture-scale: never triggers supports
    if (Math.abs(t.centroid.z) < 1e-6 && t.normal.z < 0) continue
    if (t.normal.z >= threshold) continue
    if (t.centroid.z <= 0) continue
    if (maxGapMm !== undefined && t.centroid.z > maxGapMm) continue
    const gx = Math.round(t.centroid.x / 10) * 10
    const gy = Math.round(t.centroid.y / 10) * 10
    const key = `${gx},${gy}`
    const existing = cells.get(key)
    if (!existing || t.centroid.z > existing.z) cells.set(key, { x: gx, y: gy, z: t.centroid.z })
  }
  if (cells.size === 0) return new THREE.BufferGeometry()
  const parts: THREE.BufferGeometry[] = []
  for (const cell of cells.values()) {
    // GROUNDED ONLY: every pillar stands on the build plate (foot at z=0)
    // and grows straight up. Supports never start from a wall or branch off
    // the part — supports print in the opposite material (PLA<->PETG), which
    // does not stick to the part, so a wall-born support would fall away.
    // Stop short of the part by the Z gap so the support is never fused inside it.
    const top = Math.max(0.4, cell.z - zGap)
    const colW = 4
    const wideW = colW + oversize * 2
    const colH = Math.max(0.2, top - 2)
    const column = new THREE.BoxGeometry(colW, colW, colH)
    column.translate(cell.x, cell.y, 1 + colH / 2)
    parts.push(column)
    // Wider foot on the bed and a wider cap under the contact point: the
    // support is slightly bigger than the feet of the part above it, so it
    // carries the load (and any texture-side load) without being trapped.
    const foot = new THREE.BoxGeometry(wideW, wideW, 1)
    foot.translate(cell.x, cell.y, 0.5)
    parts.push(foot)
    const cap = new THREE.BoxGeometry(wideW, wideW, 1)
    cap.translate(cell.x, cell.y, top - 0.5)
    parts.push(cap)
  }
  const mergedGeo = mergeGeometries(parts, false)
  return mergedGeo ?? new THREE.BufferGeometry()
}

export function makeSupportFree(geometry: THREE.BufferGeometry): THREE.BufferGeometry {
  // Limitation: only flattens the bottom (min z = 0); it does not reshape steep overhang walls.
  const clone = geometry.clone()
  clone.computeBoundingBox()
  const bb = clone.boundingBox
  if (bb && bb.min.z !== 0) clone.translate(0, 0, -bb.min.z)
  clone.computeBoundingBox()
  clone.computeBoundingSphere()
  return clone
}
