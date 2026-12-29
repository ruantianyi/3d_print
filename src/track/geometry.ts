import * as THREE from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { FIT, TRACK_PROFILE, sampleBranch, type TrackShape } from './catalog'

// Cross-section (u = across, v = up), 40 wide × 12 tall, grooves 6×3 at ±13 centers.
// Bevel ONLY along the long sides (1.25 mm outer, ~0.9 mm groove shoulders).
// The last 3 mm at each end stay SQUARE (PROFILE_SQUARE) so two pieces meet
// flush with no step for the train to bump over — like real BRIO.
// Underside has two 2 mm stacking insets (u ±10..16) that locate on support ridges.
const P = TRACK_PROFILE
const GC = P.grooveCentersMm / 2
const GW = P.grooveWidthMm / 2
const CH = P.chamferMm // 1.25 outer chamfer
const IN = P.undersideInsetDepthMm // 2 mm stacking insets underneath
const PROFILE: [number, number][] = [
  [-(20 - CH), 0], [-16, 0], [-16, IN], [-10, IN], [-10, 0], [10, 0], [10, IN], [16, IN], [16, 0], [20 - CH, 0],
  [20, CH], [20, 12 - CH], [20 - CH, 12],
  [GC + GW + 0.9, 12], [GC + GW, 11.1], [GC + GW, 9], [GC - GW, 9], [GC - GW, 11.1], [GC - GW - 0.9, 12],
  [-(GC - GW - 0.9), 12], [-(GC - GW), 11.1], [-(GC - GW), 9], [-(GC + GW), 9], [-(GC + GW), 11.1], [-(GC + GW + 0.9), 12],
  [-(20 - CH), 12], [-20, 12 - CH], [-20, CH],
]
const PROFILE_SQUARE: [number, number][] = [
  [-20, 0], [-16, 0], [-16, IN], [-10, IN], [-10, 0], [10, 0], [10, IN], [16, IN], [16, 0], [20, 0],
  [20, 0], [20, 12], [20, 12],
  [16, 12], [16, 12], [16, 9], [10, 9], [10, 12], [10, 12],
  [-10, 12], [-10, 12], [-10, 9], [-16, 9], [-16, 12], [-16, 12],
  [-20, 12], [-20, 12], [-20, 0],
]

function sweep(
  pts: { x: number; y: number; z: number; headingDeg: number }[],
  socketStart = false,
  socketEnd = false,
): THREE.BufferGeometry {
  const verts: number[] = []
  const uvs: number[] = []
  const idx: number[] = []
  const n = PROFILE.length
  const pushV = (x: number, y: number, z: number) => { verts.push(x, y, z); uvs.push(0, 0); return verts.length / 3 - 1 }
  // Expand stations so bevel blend is 0 (square) at both ends, 1 after 3 mm.
  const cum: number[] = [0]
  for (let i = 1; i < pts.length; i++) cum.push(cum[i - 1] + Math.hypot(pts[i].x - pts[i - 1].x, pts[i].y - pts[i - 1].y))
  const totalLen = cum[cum.length - 1] || 0
  const fade = Math.min(3, totalLen / 2)
  const atDist = (d: number) => {
    let i = 1
    while (i < cum.length - 1 && cum[i] < d) i++
    const segLen = (cum[i] - cum[i - 1]) || 1
    const f = Math.min(1, Math.max(0, (d - cum[i - 1]) / segLen))
    const a = pts[i - 1], b = pts[i]
    return { x: a.x + (b.x - a.x) * f, y: a.y + (b.y - a.y) * f, z: a.z + (b.z - a.z) * f, headingDeg: a.headingDeg }
  }
  const distSet = new Set<number>([0, totalLen, ...cum])
  if (fade > 0) { distSet.add(fade); distSet.add(totalLen - fade) }
  const stations = [...distSet].sort((a, b) => a - b).map((d) => ({
    ...atDist(d),
    d,
    blend: totalLen === 0 ? 0 : Math.min(1, Math.max(0, Math.min(d, totalLen - d) / (fade || 1))),
  }))
  let traveled = 0
  stations.forEach((p, i) => {
    traveled = p.d
    void i
    const h = (p.headingDeg * Math.PI) / 180
    const nx = -Math.sin(h)
    const ny = Math.cos(h)
    for (let j = 0; j < PROFILE.length; j++) {
      const [bu, bv] = PROFILE[j]
      const [su, sv] = PROFILE_SQUARE[j]
      const u = su + (bu - su) * p.blend
      const v = sv + (bv - sv) * p.blend
      verts.push(p.x + nx * u, p.y + ny * u, Math.max(0, p.z) + v)
      uvs.push(traveled / 60, (u + 20) / 40)
    }
    if (i > 0) {
      const a = (i - 1) * n
      const b = i * n
      for (let j = 0; j < n; j++) {
        const j2 = (j + 1) % n
        idx.push(a + j, b + j2, b + j, a + j, a + j2, b + j2)
      }
    }
  })
  // End caps (fan, or oval socket recess 16×9 mm, 7 mm deep at female ends).
  // inward: +1 at the start (tube goes into +tangent), -1 at the end.
  const cap = (ring: number, flip: boolean, socket: boolean, pt: { x: number; y: number; z: number; headingDeg: number }, inwardSign = 1) => {
    if (!socket) {
      const base = verts.length / 3
      let cx = 0, cy = 0, cz = 0
      for (let j = 0; j < n; j++) { cx += verts[(ring + j) * 3]; cy += verts[(ring + j) * 3 + 1]; cz += verts[(ring + j) * 3 + 2] }
      verts.push(cx / n, cy / n, cz / n)
      uvs.push(0.5, 0.5)
      for (let j = 0; j < n; j++) {
        const j2 = (j + 1) % n
        if (flip) idx.push(base, ring + j2, ring + j)
        else idx.push(base, ring + j, ring + j2)
      }
      return
    }
    const h = (pt.headingDeg * Math.PI) / 180
    const tx = Math.cos(h), ty = Math.sin(h)
    const nx = -ty, ny = tx
    const inward = inwardSign
    const HN = 20
    // Two-zone socket: narrow elliptical throat at the face (for the neck,
    // least play) blending into a FULL-HEIGHT pocket (0..12 mm) with a
    // near-rectangular section, shaped for the flat full-height peg head.
    const sectionAt = (depth: number, a: number): { u: number; v: number } => {
      const c = Math.cos(a)
      const s = Math.sin(a)
      const eu = (FIT.socketThroatWidthMm / 2) * c
      const ev = 6 + (FIT.socketHeightMm / 2) * s
      const ru = (FIT.socketPocketWidthMm / 2) * Math.sign(c) * Math.pow(Math.abs(c), 0.4)
      const rv = 6 + 6 * Math.sign(s) * Math.pow(Math.abs(s), 0.4)
      const f = Math.min(1, Math.max(0, depth / 3))
      return { u: eu + (ru - eu) * f, v: ev + (rv - ev) * f }
    }
    const holeAt = (depth: number) => {
      const ringIdx: number[] = []
      for (let j = 0; j < HN; j++) {
        const a = (j / HN) * Math.PI * 2
        const { u, v } = sectionAt(depth, a)
        ringIdx.push(pushV(pt.x + tx * depth * inward + nx * u, pt.y + ty * depth * inward + ny * u, Math.max(0, pt.z) + v))
      }
      return ringIdx
    }
    const outer = holeAt(0)
    const mid = holeAt(3)
    const inner = holeAt(FIT.socketDepthMm)
    // Bridge profile loop -> hole loop (nearest-index mapping is approximate but watertight).
    for (let j = 0; j < n; j++) {
      const j2 = (j + 1) % n
      const hj = outer[Math.floor((j / n) * HN)]
      const hj2 = outer[Math.floor((j2 / n) * HN)]
      if (flip) idx.push(ring + j, hj, hj2, ring + j, hj2, ring + j2)
      else idx.push(ring + j, hj2, hj, ring + j, ring + j2, hj2)
    }
    const tube = (r1: number[], r2: number[]) => {
      for (let j = 0; j < HN; j++) {
        const j2 = (j + 1) % HN
        if (flip) idx.push(r1[j], r2[j], r2[j2], r1[j], r2[j2], r1[j2])
        else idx.push(r1[j], r2[j2], r2[j], r1[j], r1[j2], r2[j2])
      }
    }
    tube(outer, mid)
    tube(mid, inner)
    const center = pushV(pt.x + tx * FIT.socketDepthMm * inward, pt.y + ty * FIT.socketDepthMm * inward, Math.max(0, pt.z) + 6)
    for (let j = 0; j < HN; j++) {
      const j2 = (j + 1) % HN
      if (flip) idx.push(center, inner[j], inner[j2])
      else idx.push(center, inner[j2], inner[j])
    }
  }
  cap(0, false, socketStart, stations[0], 1)
  cap((stations.length - 1) * n, true, socketEnd, stations[stations.length - 1], -1)
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(verts, 3))
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2))
  g.setIndex(idx)
  g.computeVertexNormals()
  return g
}

function pegAt(x: number, y: number, headingDeg: number, out: boolean): THREE.BufferGeometry {
  // Subtle printed fit (see FIT): head 11.2 in an 11.9 pocket (0.7 total),
  // neck 6.8 in a 7.3 throat (0.5 total) — head/neck get the least play.
  const h = (headingDeg * Math.PI) / 180
  const dirx = Math.cos(h) * (out ? 1 : -1)
  const diry = Math.sin(h) * (out ? 1 : -1)
  const neck = new THREE.CylinderGeometry(FIT.pegNeckDiameterMm / 2, FIT.pegNeckDiameterMm / 2, P.pegNeckMm, 12)
  neck.rotateZ(Math.PI / 2)
  neck.rotateZ(h + (out ? 0 : Math.PI))
  neck.translate(x + dirx * (P.pegNeckMm / 2), y + diry * (P.pegNeckMm / 2), 6)
  // Flat full-height head: a vertical puck, NOT a round ball. From the top it
  // is exactly the same Ø11.2 circle as before, but its sides are flat and
  // sharp-edged and it spans the whole track height (z 0..12) — far more
  // stable in the matching full-height socket pocket than a mid-height ball.
  const head = new THREE.CylinderGeometry(FIT.pegHeadDiameterMm / 2, FIT.pegHeadDiameterMm / 2, P.heightMm, 24)
  head.rotateX(Math.PI / 2)
  head.translate(x + dirx * (P.pegNeckMm + 2.5), y + diry * (P.pegNeckMm + 2.5), P.heightMm / 2)
  return mergeGeometries([neck, head]) ?? neck
}

export interface EdgeBevel { pxpy: number; nxpy: number; nxny: number; pxny: number }
export const DEFAULT_BEVEL: EdgeBevel = { pxpy: 2.5, nxpy: 2.5, nxny: 2.5, pxny: 2.5 }

/** Prism with individually beveled VERTICAL edges only.
 *  Top and bottom edges stay sharp (they are the contact faces). */
function beveledPrism(tx: number, wy: number, height: number, bevel: EdgeBevel): THREE.BufferGeometry {
  const hx = tx / 2
  const hy = wy / 2
  const clampB = (b: number) => Math.max(0, Math.min(b, hx * 0.9, hy * 0.9))
  const corners: { into: [number, number]; out: [number, number] }[] = [
    { into: [hx - clampB(bevel.pxny), -hy], out: [hx, -hy + clampB(bevel.pxny)] }, // SE (+x,-y)
    { into: [hx, hy - clampB(bevel.pxpy)], out: [hx - clampB(bevel.pxpy), hy] }, // NE (+x,+y)
    { into: [-hx + clampB(bevel.nxpy), hy], out: [-hx, hy - clampB(bevel.nxpy)] }, // NW (-x,+y)
    { into: [-hx, -hy + clampB(bevel.nxny)], out: [-hx + clampB(bevel.nxny), -hy] }, // SW (-x,-y)
  ]
  const profile: [number, number][] = []
  for (const c of corners) {
    if (c.into[0] === c.out[0] && c.into[1] === c.out[1]) profile.push(c.into)
    else profile.push(c.into, c.out)
  }
  // Dedupe consecutive duplicates (zero bevel emits the corner twice via neighbours).
  const pts = profile.filter((p, i) => i === 0 || p[0] !== profile[i - 1][0] || p[1] !== profile[i - 1][1])
  const verts: number[] = []
  const uvs: number[] = []
  const idx: number[] = []
  const n = pts.length
  let perim = 0
  const perims: number[] = [0]
  for (let i = 1; i <= n; i++) {
    const a = pts[i - 1], b = pts[i % n]
    perim += Math.hypot(b[0] - a[0], b[1] - a[1])
    perims.push(perim)
  }
  for (const z of [0, height]) {
    pts.forEach(([x, y], i) => { verts.push(x, y, z); uvs.push(perims[i] / 60, z / 12) })
  }
  for (let j = 0; j < n; j++) {
    const j2 = (j + 1) % n
    idx.push(j, j2, j + n, j2, j2 + n, j + n)
  }
  const capFan = (ringStart: number, z: number, flip: boolean) => {
    const center = verts.length / 3
    verts.push(0, 0, z); uvs.push(0.5, 0.5)
    for (let j = 0; j < n; j++) {
      const j2 = (j + 1) % n
      if (flip) idx.push(center, ringStart + j, ringStart + j2)
      else idx.push(center, ringStart + j2, ringStart + j)
    }
  }
  capFan(0, 0, true)
  capFan(n, height, false)
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(verts, 3))
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2))
  g.setIndex(idx)
  g.computeVertexNormals()
  return g
}

export function buildTrackGeometry(shape: TrackShape, bevel: EdgeBevel = DEFAULT_BEVEL): THREE.BufferGeometry {
  if (shape.supporter) {
    const s = shape.supporter
    const bodyTop = s.heightMm - s.ridgeHeightMm
    const body = beveledPrism(s.thicknessMm, s.widthMm, bodyTop, bevel)
    const parts: THREE.BufferGeometry[] = [body]
    // Slim locating ridges in the valley (enter the track's underside insets).
    for (const side of [-1, 1]) {
      const ridge = new THREE.BoxGeometry(s.thicknessMm, s.ridgeWidthMm, s.ridgeHeightMm)
      ridge.translate(0, side * (s.ridgeCentersMm / 2), bodyTop + s.ridgeHeightMm / 2)
      parts.push(ridge)
    }
    // Valley lips: inner faces at ±valleyWidth/2 (42 mm) so the 40 mm track
    // drops in with ~1 mm wiggle per side instead of an exact fit.
    const lipWidth = (s.widthMm - s.valleyWidthMm) / 2
    for (const side of [-1, 1]) {
      const lip = new THREE.BoxGeometry(s.thicknessMm, lipWidth, s.ridgeHeightMm)
      lip.translate(0, side * (s.valleyWidthMm / 2 + lipWidth / 2), bodyTop + s.ridgeHeightMm / 2)
      parts.push(lip)
    }
    const merged = mergeGeometries(parts) ?? body
    merged.computeVertexNormals()
    return merged
  }
  const parts: THREE.BufferGeometry[] = []
  for (const branch of shape.branches) {
    const pts = sampleBranch(branch)
    if (pts.length >= 2) parts.push(sweep(pts, branch.startGender === 'female', branch.endGender === 'female'))
    // Male pegs protrude at male ports; female ends stay open (slicer/print shows socket face).
    const endPt = pts[pts.length - 1]
    if (branch.endGender === 'male' && endPt) parts.push(pegAt(endPt.x, endPt.y, endPt.headingDeg, true))
    const startPt = pts[0]
    if (branch.startGender === 'male' && startPt) {
      parts.push(pegAt(startPt.x, startPt.y, startPt.headingDeg, false))
    }
  }
  // Buffer stops get a raised block at the dead end.
  if (shape.code === 'R') {
    const b = shape.branches[0]
    const pts = sampleBranch(b)
    const e = pts[pts.length - 1]
    if (e) {
      const block = new THREE.BoxGeometry(30, 10, 16)
      const h = (e.headingDeg * Math.PI) / 180
      block.rotateZ(h)
      block.translate(e.x - Math.cos(h) * 4, e.y - Math.sin(h) * 4, 14)
      parts.push(block)
    }
  }
  const merged = parts.length === 1 ? parts[0] : mergeGeometries(parts)
  const g = merged ?? new THREE.BufferGeometry()
  g.computeBoundingBox()
  const bb = g.boundingBox
  if (bb) g.translate(0, 0, -bb.min.z)
  g.computeVertexNormals()
  return g
}
