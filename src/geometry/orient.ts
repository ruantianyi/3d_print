import * as THREE from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'

function triangleData(geometry: THREE.BufferGeometry): { normal: THREE.Vector3; centroid: THREE.Vector3 }[] {
  const pos = geometry.getAttribute('position')
  if (!pos) return []
  const out: { normal: THREE.Vector3; centroid: THREE.Vector3 }[] = []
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
    n.normalize()
    const centroid = new THREE.Vector3().addVectors(a, b).add(c).divideScalar(3)
    out.push({ normal: n, centroid })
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

export function overhangRatio(geometry: THREE.BufferGeometry, angleDeg = 45): number {
  const tris = triangleData(geometry)
  if (tris.length === 0) return 0
  const threshold = -Math.cos((angleDeg * Math.PI) / 180)
  let overhang = 0
  for (const t of tris) {
    // Exclude the flat bottom face sitting at z=0.
    if (Math.abs(t.centroid.z) < 1e-6 && t.normal.z < 0) continue
    if (t.normal.z < threshold) overhang++
  }
  return overhang / tris.length
}

export function buildSupportPillars(geometry: THREE.BufferGeometry, maxGapMm?: number, angleDeg = 45): THREE.BufferGeometry {
  const tris = triangleData(geometry)
  const threshold = -Math.cos((angleDeg * Math.PI) / 180)
  const cells = new Map<string, { x: number; y: number; z: number }>()
  for (const t of tris) {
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
    const h = cell.z
    const pillar = new THREE.BoxGeometry(4, 4, h)
    pillar.translate(cell.x, cell.y, h / 2)
    parts.push(pillar)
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
