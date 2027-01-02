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

// Triangle data is cached per geometry instance: the studio calls
// overhangRatio during renders (footer + Inspector), and rebuilding
// a Vector3-per-triangle array for a feather-scale mesh on every
// render was a real stall. Geometries are immutable once built, so
// the cache is safe; WeakMap lets replaced geometries be collected.
const triCache = new WeakMap<THREE.BufferGeometry, ReturnType<typeof triangleData>>()
function cachedTriangles(geometry: THREE.BufferGeometry): ReturnType<typeof triangleData> {
  let t = triCache.get(geometry)
  if (!t) { t = triangleData(geometry); triCache.set(geometry, t) }
  return t
}
const overhangCache = new WeakMap<THREE.BufferGeometry, Map<number, number>>()
export function overhangRatio(geometry: THREE.BufferGeometry, angleDeg = 60): number {
  let byAngle = overhangCache.get(geometry)
  if (!byAngle) { byAngle = new Map(); overhangCache.set(geometry, byAngle) }
  const hit = byAngle.get(angleDeg)
  if (hit !== undefined) return hit
  const tris = cachedTriangles(geometry)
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
  const ratio = counted === 0 ? 0 : overhang / counted
  byAngle.set(angleDeg, ratio)
  return ratio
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
  const parts: THREE.BufferGeometry[] = []
  // --- Stability bracing (any design) --------------------------------
  // Overhang pillars carry weight, but a thin strand that rises far
  // from the bed (crane legs, a vase neck, any tall thin wall) can
  // flex and sway as the nozzle drags across its top layers, even
  // though it needs no overhang support at all. Detect such strands
  // on the same 10 mm grid: band the part into 5 mm Z slices; a
  // column reaching >=35 mm with a band above ~25 mm whose 3x3
  // neighbourhood holds <=3 occupied cells is a thin strand. Each
  // strand gets a grounded brace pillar in a neighbouring cell that
  // is empty at every band up to the brace top, plus an arm reaching
  // to 0.4 mm from the strand near the top — close enough to stop
  // sway, never touching (supports are the opposite material and do
  // not bond, so the arm is a bumper, not a joint).
  {
    const BAND = 5
    const bandCells = new Map<number, Set<string>>()
    const colTop = new Map<string, number>()
    let cxSum = 0, cySum = 0, cN = 0
    // Occupancy from VERTICES, not triangle centroids: a smooth thin
    // tube's triangles are each <1 mm2, so an area filter would make
    // exactly the strands we hunt for invisible.
    const posAttr = geometry.getAttribute('position')
    for (let vi = 0; posAttr && vi < posAttr.count; vi++) {
      const vx = posAttr.getX(vi), vy = posAttr.getY(vi), vz = posAttr.getZ(vi)
      const gx = Math.round(vx / 10) * 10
      const gy = Math.round(vy / 10) * 10
      const key = `${gx},${gy}`
      const band = Math.max(0, Math.floor(vz / BAND))
      let set = bandCells.get(band)
      if (!set) { set = new Set(); bandCells.set(band, set) }
      set.add(key)
      if (vz > (colTop.get(key) ?? 0)) colTop.set(key, vz)
      cxSum += vx; cySum += vy; cN++
    }
    const partCx = cN ? cxSum / cN : 0, partCy = cN ? cySum / cN : 0
    // Per-band connected components + run lengths: a straight thin
    // WALL (storage box, pot rim) must not read as a strand. A strand
    // is isolated in its band: small component (<=6 cells), and the
    // occupied run through it is <=2 cells along BOTH axes.
    const bandCompSize = new Map<string, number>() // "band|key" -> size
    for (const [band, set] of bandCells) {
      const seen = new Set<string>()
      for (const start of set) {
        if (seen.has(start)) continue
        const comp: string[] = []
        const stack = [start]
        seen.add(start)
        while (stack.length) {
          const cur = stack.pop()!
          comp.push(cur)
          const [x, y] = cur.split(',').map(Number)
          for (const [dx, dy] of [[10, 0], [-10, 0], [0, 10], [0, -10]]) {
            const nk = `${x + dx},${y + dy}`
            if (set.has(nk) && !seen.has(nk)) { seen.add(nk); stack.push(nk) }
          }
        }
        for (const c of comp) bandCompSize.set(`${band}|${c}`, comp.length)
      }
    }
    const runLen = (set: Set<string>, gx: number, gy: number, dx: number, dy: number) => {
      let n = 1
      for (let s = 1; set.has(`${gx + dx * s},${gy + dy * s}`); s++) n++
      for (let s = 1; set.has(`${gx - dx * s},${gy - dy * s}`); s++) n++
      return n
    }
    const usedBraceCells = new Set<string>()
    let braces = 0
    for (const [key, top] of colTop) {
      if (braces >= 24 || top < 35) continue
      const [gx, gy] = key.split(',').map(Number)
      // Highest thin band of this column.
      let thinTopZ = -1
      for (const [band, set] of bandCells) {
        if (band * BAND < 25 || !set.has(key)) continue
        if ((bandCompSize.get(`${band}|${key}`) ?? 99) > 6) continue
        if (runLen(set, gx, gy, 10, 0) > 2 || runLen(set, gx, gy, 0, 10) > 2) continue
        if ((band + 1) * BAND > thinTopZ) thinTopZ = (band + 1) * BAND
      }
      if (thinTopZ < 0) continue
      const braceTop = Math.min(top - 4, thinTopZ + 2, 70) // a brace taller than ~70mm would sway itself
      if (braceTop < 25) continue
      // Find an empty neighbour cell (empty at EVERY band up to the
      // brace top, so the pillar can never intersect the part),
      // preferring the side away from the part's centre.
      let best: { x: number; y: number; score: number } | null = null
      for (let dx = -10; dx <= 10; dx += 10) for (let dy = -10; dy <= 10; dy += 10) {
        if (dx === 0 && dy === 0) continue
        const bx = gx + dx, by = gy + dy, bkey = `${bx},${by}`
        if (usedBraceCells.has(bkey)) continue
        let empty = true
        for (const [band, set] of bandCells) { if (band * BAND <= braceTop && set.has(bkey)) { empty = false; break } }
        if (!empty) continue
        const score = Math.hypot(bx - partCx, by - partCy)
        if (!best || score > best.score) best = { x: bx, y: by, score }
      }
      if (!best) continue
      usedBraceCells.add(`${best.x},${best.y}`)
      braces++
      const colH = Math.max(0.2, braceTop - 2)
      const column = new THREE.BoxGeometry(4, 4, colH)
      column.translate(best.x, best.y, 1 + colH / 2)
      parts.push(column)
      const foot = new THREE.BoxGeometry(7, 7, 1)
      foot.translate(best.x, best.y, 0.5)
      parts.push(foot)
      const cap = new THREE.BoxGeometry(7, 7, 1)
      cap.translate(best.x, best.y, braceTop - 0.5)
      parts.push(cap)
      // Arm: from the pillar toward the strand, stopping 0.3 mm short
      // of the strand's MEASURED surface at that height (a fixed
      // cell-based reach would bury the arm in a thick strand or
      // leave it dangling short of a thin one).
      const dir = new THREE.Vector2(gx - best.x, gy - best.y)
      dir.normalize()
      const armZ = braceTop - 3
      let scx = 0, scy = 0, sn = 0
      const colVerts: Array<[number, number]> = []
      for (let vi = 0; posAttr && vi < posAttr.count; vi++) {
        if (Math.abs(posAttr.getZ(vi) - armZ) > 6) continue
        if (Math.round(posAttr.getX(vi) / 10) * 10 !== gx || Math.round(posAttr.getY(vi) / 10) * 10 !== gy) continue
        colVerts.push([posAttr.getX(vi), posAttr.getY(vi)])
        scx += posAttr.getX(vi); scy += posAttr.getY(vi); sn++
      }
      if (sn > 0) {
        const ccx = scx / sn, ccy = scy / sn
        let rDir = 0
        for (const [vx, vy] of colVerts) rDir = Math.max(rDir, (ccx - vx) * dir.x + (ccy - vy) * dir.y)
        const endX = ccx - dir.x * (rDir + 0.3), endY = ccy - dir.y * (rDir + 0.3)
        const armLen = (endX - best.x) * dir.x + (endY - best.y) * dir.y - 2 // 2 = pillar half-width
        if (armLen >= 2) {
          const arm = new THREE.BoxGeometry(armLen, 3, 2.2)
          arm.rotateZ(Math.atan2(dir.y, dir.x))
          arm.translate(best.x + dir.x * (2 + armLen / 2), best.y + dir.y * (2 + armLen / 2), armZ)
          parts.push(arm)
        }
      }
    }
  }
  if (parts.length === 0) return new THREE.BufferGeometry()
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
