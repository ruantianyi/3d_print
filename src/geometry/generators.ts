import * as THREE from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import type { ModelKind } from '../types'
import { mulberry32 } from '../wood/rng'

export interface GeneratedModel {
  geometry: THREE.BufferGeometry
  label: string
  defaultRecipeId: string
}

export const MODEL_CATALOG: { kind: ModelKind; label: string; defaultRecipeId: string }[] = [
  { kind: 'test-tile', label: 'Test Tile A', defaultRecipeId: 'red-oak' },
  { kind: 'vase', label: 'Vase', defaultRecipeId: 'golden-teak' },
  { kind: 'storage-box', label: 'Storage Box', defaultRecipeId: 'warm-honey-oak' },
  { kind: 'coaster', label: 'Coaster', defaultRecipeId: 'dark-oak' },
  { kind: 'phone-stand', label: 'Phone Stand', defaultRecipeId: 'american-cherry' },
  { kind: 'planter', label: 'Planter', defaultRecipeId: 'nordic-ash' },
  { kind: 'flower-pot', label: 'Flower Pot 10in x 12in', defaultRecipeId: 'red-oak' },
  { kind: 'flower-pot-cover', label: 'Flower Pot Bottom Cap (leak-proof)', defaultRecipeId: 'red-oak' },
  { kind: 'wall-hook', label: 'Wall Hook', defaultRecipeId: 'smoked-oak' },
  { kind: 'nameplate', label: 'Nameplate', defaultRecipeId: 'pale-pine' },
]

function finish(geometry: THREE.BufferGeometry): THREE.BufferGeometry {
  geometry.computeBoundingBox()
  const bb = geometry.boundingBox
  if (bb) {
    const cx = (bb.min.x + bb.max.x) / 2
    const cy = (bb.min.y + bb.max.y) / 2
    geometry.translate(-cx, -cy, -bb.min.z)
  }
  geometry.computeVertexNormals()
  geometry.computeBoundingBox()
  geometry.computeBoundingSphere()
  return geometry
}

function merged(parts: THREE.BufferGeometry[]): THREE.BufferGeometry {
  const mergedGeo = mergeGeometries(parts, false)
  if (mergedGeo) return mergedGeo
  // Fallback: return the first part if merging fails.
  return parts[0]
}

function box(w: number, d: number, h: number, x: number, y: number, z: number): THREE.BufferGeometry {
  const g = new THREE.BoxGeometry(w, d, h)
  g.translate(x, y, z)
  return g
}

function makeTestTile(): THREE.BufferGeometry {
  return finish(box(60, 60, 6, 0, 0, 3))
}

function makeVase(seed: number): THREE.BufferGeometry {
  const rng = mulberry32(seed)
  const points: THREE.Vector2[] = []
  const height = 90
  const steps = 14
  const phase1 = rng() * Math.PI * 2
  const phase2 = rng() * Math.PI * 2
  const wobble1 = 1.5 + rng() * 2.5
  const wobble2 = 1 + rng() * 2
  points.push(new THREE.Vector2(0, 0))
  points.push(new THREE.Vector2(24, 0))
  for (let i = 1; i <= steps; i++) {
    const t = i / steps
    const y = t * height
    // Base profile bulges low, narrows near the neck, flares slightly at rim.
    const base = 26 + 7 * Math.sin(t * Math.PI * 0.85) - 6 * t
    const wavy = Math.sin(t * Math.PI * 3 + phase1) * wobble1 + Math.sin(t * Math.PI * 5 + phase2) * wobble2
    const r = Math.max(18, Math.min(34, base + wavy))
    points.push(new THREE.Vector2(r, y))
  }
  points.push(new THREE.Vector2(0, height))
  const geo = new THREE.LatheGeometry(points, 48)
  // Lathe is Y-up; rotate so +Y becomes +Z.
  geo.rotateX(Math.PI / 2)
  return finish(geo)
}

function makeStorageBox(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [
    box(100, 70, 3, 0, 0, 1.5), // floor
    box(100, 3, 45, 0, 33.5, 22.5), // back wall
    box(100, 3, 45, 0, -33.5, 22.5), // front wall
    box(3, 64, 45, 48.5, 0, 22.5), // right wall
    box(3, 64, 45, -48.5, 0, 22.5), // left wall
  ]
  return finish(merged(parts))
}

function makeCoaster(): THREE.BufferGeometry {
  const disc = new THREE.CylinderGeometry(45, 45, 5, 48)
  disc.rotateX(Math.PI / 2)
  disc.translate(0, 0, 2.5)
  const rim = new THREE.TorusGeometry(43, 2, 12, 64)
  rim.translate(0, 0, 5)
  return finish(merged([disc, rim]))
}

function makePhoneStand(): THREE.BufferGeometry {
  const shape = new THREE.Shape()
  // Profile in (x = front-back, y = height); extrusion becomes depth (width).
  shape.moveTo(0, 0)
  shape.lineTo(70, 0)
  shape.lineTo(70, 10)
  shape.lineTo(24, 58)
  shape.lineTo(14, 58)
  shape.lineTo(12, 18)
  shape.lineTo(6, 18)
  shape.lineTo(6, 8)
  shape.lineTo(0, 8)
  shape.closePath()
  const geo = new THREE.ExtrudeGeometry(shape, { depth: 70, bevelEnabled: false })
  // Shape Y -> Z, extrusion Z -> -Y.
  geo.rotateX(Math.PI / 2)
  return finish(geo)
}

function makePlanter(): THREE.BufferGeometry {
  const geo = new THREE.CylinderGeometry(42, 34, 80, 48)
  geo.rotateX(Math.PI / 2)
  geo.translate(0, 0, 40)
  return finish(geo)
}

/** Flower pot: 10 in (254 mm) top diameter x 12 in (304.8 mm) tall.
 *  Real drainage holes through the floor; the matching bottom cover below
 *  plugs them. All dimensions in mm. */
export const FLOWER_POT = {
  topR: 127, // 10 in diameter
  bottomR: 110,
  height: 304.8, // 12 in
  wall: 4,
  floorBottom: 6,
  floorTop: 14,
  holeR: 9, // 18 mm drainage holes
}
/** Drainage hole centers (x, y): one center + six on a 55 mm ring. */
export const FLOWER_POT_HOLES: { x: number; y: number }[] = [
  { x: 0, y: 0 },
  ...Array.from({ length: 6 }, (_, i) => {
    const a = (i / 6) * Math.PI * 2
    return { x: Math.cos(a) * 55, y: Math.sin(a) * 55 }
  }),
]

/** 20 flower pot shapes. ALL share the same interface: 254 mm (10 in) top
 *  diameter, 220 mm bottom, same floor/hole layout — so one bottom cap fits
 *  every shape. Profiles are [radiusMm, zMm] outer-silhouette points from
 *  the body base (z=2, on top of the legs) to the rim. Max radius 127. */
export interface PotVariant { name: string; height: number; profile: [number, number][]; faceted?: boolean }
const prof = (height: number, pts: [number, number][]): [number, number][] =>
  pts.map(([r, f]) => [r, 2 + f * (height - 2)] as [number, number])
export const FLOWER_POT_VARIANTS: PotVariant[] = [
  { name: '1. Classic Taper (10x12in)', height: 304.8, profile: prof(304.8, [[110, 0], [127, 1]]) },
  { name: '2. Straight Cylinder', height: 280, profile: prof(280, [[110, 0], [126, 0.08], [127, 0.2], [127, 1]]) },
  { name: '3. Bulbous', height: 260, profile: prof(260, [[110, 0], [118, 0.25], [127, 0.55], [124, 0.85], [118, 1]]) },
  { name: '4. Urn', height: 270, profile: prof(270, [[110, 0], [122, 0.2], [127, 0.45], [116, 0.75], [112, 0.9], [120, 1]]) },
  { name: '5. Flared Rim', height: 290, profile: prof(290, [[110, 0], [118, 0.5], [120, 0.8], [127, 1]]) },
  { name: '6. Low Wide Bowl', height: 170, profile: prof(170, [[110, 0], [124, 0.4], [127, 1]]) },
  { name: '7. Tall Tower', height: 340, profile: prof(340, [[110, 0], [120, 0.5], [127, 1]]) },
  { name: '8. Hourglass', height: 280, profile: prof(280, [[110, 0], [124, 0.25], [104, 0.52], [124, 0.8], [127, 1]]) },
  { name: '9. Stepped Terraces', height: 270, profile: prof(270, [[110, 0], [113, 0.18], [116, 0.2], [116, 0.38], [120, 0.4], [120, 0.58], [123, 0.6], [123, 0.78], [127, 0.8], [127, 1]]) },
  { name: '10. Thick Rim Band', height: 280, profile: prof(280, [[110, 0], [114, 0.4], [115, 0.78], [127, 0.84], [127, 1]]) },
  { name: '11. Barrel', height: 260, profile: prof(260, [[110, 0], [124, 0.3], [127, 0.55], [122, 0.85], [116, 1]]) },
  { name: '12. Faceted (18 sides)', height: 280, faceted: true, profile: prof(280, [[110, 0], [127, 1]]) },
  { name: '13. Short Cone', height: 220, profile: prof(220, [[110, 0], [127, 1]]) },
  { name: '14. Trumpet Flare', height: 280, profile: prof(280, [[110, 0], [112, 0.45], [118, 0.75], [127, 1]]) },
  { name: '15. Chalice', height: 290, profile: prof(290, [[110, 0], [104, 0.18], [112, 0.4], [126, 0.75], [127, 1]]) },
  { name: '16. Ringed Ribs', height: 280, profile: prof(280, [[110, 0], [118, 0.12], [114, 0.2], [120, 0.32], [116, 0.4], [122, 0.52], [118, 0.6], [124, 0.72], [120, 0.8], [127, 0.92], [127, 1]]) },
  { name: '17. Minimal Low', height: 150, profile: prof(150, [[110, 0], [121, 0.5], [127, 1]]) },
  { name: '18. Deep Bucket', height: 320, profile: prof(320, [[110, 0], [116, 0.4], [122, 0.75], [127, 1]]) },
  { name: '19. Tulip', height: 270, profile: prof(270, [[110, 0], [120, 0.3], [112, 0.55], [118, 0.8], [127, 1]]) },
  { name: '20. Gentle Bell', height: 250, profile: prof(250, [[110, 0], [113, 0.3], [120, 0.65], [127, 1]]) },
]

function makeFlowerPot(variantIdx = 0): THREE.BufferGeometry {
  const P = FLOWER_POT
  const v = FLOWER_POT_VARIANTS[Math.max(0, Math.min(FLOWER_POT_VARIANTS.length - 1, variantIdx))]
  const innerBottomR = P.bottomR - P.wall
  const bodyZ = 2 // body sits on 2 mm legs
  const outer = v.profile.map(([r, z]) => new THREE.Vector2(r, z))
  const rimR = v.profile[v.profile.length - 1][0]
  // Smooth the silhouette (except faceted/stepped keep their points).
  const smooth = v.faceted || v.name.includes('Stepped') || v.name.includes('Ribs')
    ? outer
    : new THREE.SplineCurve(outer).getPoints(36)
  const profile = [
    ...smooth,
    new THREE.Vector2(rimR - P.wall, v.height),
    new THREE.Vector2(innerBottomR, bodyZ + P.floorTop),
    new THREE.Vector2(innerBottomR, bodyZ),
    new THREE.Vector2(P.bottomR, bodyZ),
  ]
  const wall = new THREE.LatheGeometry(profile, v.faceted ? 18 : 72)
  wall.rotateX(Math.PI / 2)
  const shape = new THREE.Shape()
  shape.absarc(0, 0, innerBottomR, 0, Math.PI * 2, false)
  for (const h of FLOWER_POT_HOLES) {
    const hole = new THREE.Path()
    hole.absarc(h.x, h.y, P.holeR, 0, Math.PI * 2, true)
    shape.holes.push(hole)
  }
  const floor = new THREE.ExtrudeGeometry(shape, { depth: P.floorTop - P.floorBottom, bevelEnabled: false, curveSegments: 48 })
  floor.translate(0, 0, bodyZ + P.floorBottom)
  const parts: THREE.BufferGeometry[] = [wall, floor]
  // Four 2 mm legs elevate the pot slightly; it stands on these, not the cap.
  for (let i = 0; i < 4; i++) {
    const a = Math.PI / 4 + (i * Math.PI) / 2
    const leg = new THREE.CylinderGeometry(10, 11, 2, 24)
    leg.rotateX(Math.PI / 2)
    leg.translate(Math.cos(a) * 88, Math.sin(a) * 88, 1)
    parts.push(leg)
  }
  return finish(merged(parts))
}

/** Leak-proof bottom cap: tight disc + pegs that plug every drainage hole,
 *  plus a sealing ridge that presses against the floor underside. Fits very
 *  well (0.5 mm diametral on the disc, 0.6 mm on pegs) yet pulls off by hand.
 *  One cap fits all 20 pot shapes — the bottom interface never changes. */
function makeFlowerPotCover(): THREE.BufferGeometry {
  const P = FLOWER_POT
  const innerBottomR = P.bottomR - P.wall
  const disc = new THREE.CylinderGeometry(innerBottomR - 0.25, innerBottomR - 0.25, 5.2, 72)
  disc.rotateX(Math.PI / 2)
  disc.translate(0, 0, 2.6)
  const parts: THREE.BufferGeometry[] = [disc]
  const ridge = new THREE.TorusGeometry(86, 1.3, 10, 72)
  ridge.translate(0, 0, 5.2)
  parts.push(ridge)
  for (const h of FLOWER_POT_HOLES) {
    const peg = new THREE.CylinderGeometry(P.holeR - 0.3, P.holeR - 0.3, 6, 32)
    peg.rotateX(Math.PI / 2)
    peg.translate(h.x, h.y, 5.2 + 3)
    parts.push(peg)
  }
  // Finger tab to pull the cap off.
  const tab = box(34, 14, 3, 0, 0, 1.5)
  parts.push(tab)
  return finish(merged(parts))
}

function makeWallHook(): THREE.BufferGeometry {
  const shape = new THREE.Shape()
  // Rounded L / J hook profile in (x = out from wall, y = height).
  shape.moveTo(0, 0)
  shape.lineTo(12, 0)
  shape.lineTo(12, 34)
  shape.quadraticCurveTo(12, 48, 26, 50)
  shape.quadraticCurveTo(38, 51, 38, 40)
  shape.lineTo(38, 34)
  shape.quadraticCurveTo(38, 28, 32, 28)
  shape.quadraticCurveTo(24, 28, 24, 42)
  shape.lineTo(24, 70)
  shape.lineTo(0, 70)
  shape.closePath()
  const geo = new THREE.ExtrudeGeometry(shape, { depth: 18, bevelEnabled: false })
  geo.rotateX(Math.PI / 2)
  return finish(geo)
}

function makeNameplate(): THREE.BufferGeometry {
  return finish(box(110, 36, 4, 0, 0, 2))
}

export function generateModel(kind: ModelKind, seed: number, potVariant = 0): GeneratedModel {
  const entry = MODEL_CATALOG.find((m) => m.kind === kind)
  const label = entry ? entry.label : kind
  const defaultRecipeId = entry ? entry.defaultRecipeId : 'red-oak'
  let geometry: THREE.BufferGeometry
  switch (kind) {
    case 'test-tile':
      geometry = makeTestTile()
      break
    case 'vase':
      geometry = makeVase(seed)
      break
    case 'storage-box':
      geometry = makeStorageBox()
      break
    case 'coaster':
      geometry = makeCoaster()
      break
    case 'phone-stand':
      geometry = makePhoneStand()
      break
    case 'planter':
      geometry = makePlanter()
      break
    case 'flower-pot':
      geometry = makeFlowerPot(potVariant)
      break
    case 'flower-pot-cover':
      geometry = makeFlowerPotCover()
      break
    case 'wall-hook':
      geometry = makeWallHook()
      break
    case 'nameplate':
      geometry = makeNameplate()
      break
    default:
      geometry = makeTestTile()
      break
  }
  return { geometry, label, defaultRecipeId }
}
