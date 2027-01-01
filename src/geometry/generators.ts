import * as THREE from 'three'
import { mergeGeometries, mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js'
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
  { kind: 'flower-pot', label: 'Flower Pot 10in x 10in', defaultRecipeId: 'red-oak' },
  { kind: 'flower-pot-cover', label: 'Flower Pot Stand (saucer, leak-proof)', defaultRecipeId: 'red-oak' },
  { kind: 'wall-hook', label: 'Wall Hook', defaultRecipeId: 'smoked-oak' },
  { kind: 'nameplate', label: 'Nameplate', defaultRecipeId: 'pale-pine' },
  { kind: 'crane', label: 'Red-Crowned Crane — PETG (~15 cm, 6 grouped parts)', defaultRecipeId: 'solid-petg-white' },
  { kind: 'flexi-dino', label: 'Flexi Chain Dino (print-in-place, 1 color)', defaultRecipeId: 'red-oak' },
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
  // mergeGeometries fails (returns null) when indexed and non-indexed parts
  // are mixed — e.g. a Lathe (indexed) with an Extrude floor (non-indexed),
  // which silently dropped the flower pot's floor. Normalize everything to
  // non-indexed first so every part actually lands in the result.
  const normalized = parts.map((p) => (p.index ? p.toNonIndexed() : p))
  const mergedGeo = mergeGeometries(normalized, false)
  // Weld coincident vertices back into an indexed mesh so finish()'s normal
  // recompute shades curved walls smoothly instead of faceted. Vertices with
  // different normals/UVs (hard edges, texture seams) are left unwelded.
  if (mergedGeo) return mergeVertices(mergedGeo, 1e-4)
  return normalized[0]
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

/** Flower pot templates: 10 in (254 mm) top diameter, about as tall as
 *  wide (246-258 mm by variant). Real drainage holes through the floor
 *  (plus crosses; the stand catches water, it plugs nothing). Saved pots
 *  may carry a frozen potHeightMm from older templates. All mm. */
export const FLOWER_POT = {
  topR: 127, // 10 in diameter
  bottomR: 110,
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

/** 11 pot variants (10 unique + Pot 1B). ALL share the same interface: 254 mm (10 in) top
 *  diameter, 220 mm bottom, same floor/hole layout — so one bottom cap fits
 *  every shape. Profiles are [radiusMm, zMm] outer-silhouette points from
 *  the body base (z=2, on top of the legs) to the rim. Max radius 127. */
export interface PotVariant { name: string; height: number; profile: [number, number][]; faceted?: boolean; sideHoles?: boolean }
const prof = (height: number, pts: [number, number][]): [number, number][] =>
  pts.map(([r, f]) => [r, 2 + f * (height - 2)] as [number, number])
/** 10 unique pots, numbered 1-10, each with a matching numbered stand. */
export const FLOWER_POT_VARIANTS: PotVariant[] = [
  { name: 'Pot 1 · Classic Rounded (10x10in)', height: 254, profile: prof(254, [[110, 0], [116, 0.06], [123, 0.18], [126.5, 0.32], [127, 0.45], [127, 1]]) },
  { name: 'Pot 1B · Window Holes (45 rectangular windows with plus crosses)', height: 254, sideHoles: true, profile: prof(254, [[110, 0], [116, 0.06], [123, 0.18], [126.5, 0.32], [127, 0.45], [127, 1]]) },
  { name: 'Pot 2 · Straight Cylinder', height: 250, profile: prof(250, [[110, 0], [126, 0.08], [127, 0.2], [127, 1]]) },
  { name: 'Pot 3 · Bulbous', height: 246, profile: prof(246, [[110, 0], [118, 0.25], [127, 0.55], [124, 0.85], [118, 1]]) },
  { name: 'Pot 4 · Urn', height: 252, profile: prof(252, [[110, 0], [122, 0.2], [127, 0.45], [116, 0.75], [112, 0.9], [120, 1]]) },
  { name: 'Pot 5 · Flared Rim', height: 256, profile: prof(256, [[110, 0], [118, 0.5], [120, 0.8], [127, 1]]) },
  { name: 'Pot 6 · Hourglass', height: 250, profile: prof(250, [[110, 0], [124, 0.25], [104, 0.52], [124, 0.8], [127, 1]]) },
  { name: 'Pot 7 · Stepped Terraces', height: 248, profile: prof(248, [[110, 0], [113, 0.18], [116, 0.2], [116, 0.38], [120, 0.4], [120, 0.58], [123, 0.6], [123, 0.78], [127, 0.8], [127, 1]]) },
  { name: 'Pot 8 · Faceted (18 sides)', height: 254, faceted: true, profile: prof(254, [[110, 0], [127, 1]]) },
  { name: 'Pot 9 · Chalice', height: 258, profile: prof(258, [[110, 0], [104, 0.18], [112, 0.4], [126, 0.75], [127, 1]]) },
  { name: 'Pot 10 · Ringed Ribs', height: 252, profile: prof(252, [[110, 0], [118, 0.12], [114, 0.2], [120, 0.32], [116, 0.4], [122, 0.52], [118, 0.6], [124, 0.72], [120, 0.8], [127, 0.92], [127, 1]]) },
]

export interface PotHolesSpec { enabled: boolean; bands: number; perBand: number; diaMm: number; shape?: 'window' | 'round' | 'tall' }

function makeFlowerPot(variantIdx = 0, holesSpec?: PotHolesSpec, heightOverrideMm?: number): THREE.BufferGeometry {
  const P = FLOWER_POT
  const base = FLOWER_POT_VARIANTS[Math.max(0, Math.min(FLOWER_POT_VARIANTS.length - 1, variantIdx))]
  // A saved pot may carry a frozen height (older templates were taller);
  // rescale the template profile to it so existing designs never reshape.
  const v: PotVariant = heightOverrideMm && heightOverrideMm > 40 && Math.abs(heightOverrideMm - base.height) > 0.5
    ? { ...base, height: heightOverrideMm, profile: base.profile.map(([r, z]) => [r, 2 + ((z - 2) * (heightOverrideMm - 2)) / Math.max(1, base.height - 2)] as [number, number]) }
    : base
  const innerBottomR = P.bottomR - P.wall
  const bodyZ = 2 // body sits on 2 mm legs
  const outer = v.profile.map(([r, z]) => new THREE.Vector2(r, z))
  // Slight radius decrease at the very bottom (2 mm over the lowest 6 mm)
  // so the pot drops into the stand's curved lip and seats perfectly,
  // instead of binding on a straight 110 mm cylinder.
  for (const p of outer) {
    if (p.y < bodyZ + P.floorBottom) p.x -= ((bodyZ + P.floorBottom - p.y) / P.floorBottom) * 2
  }
  const rimR = v.profile[v.profile.length - 1][0]
  // Smooth the silhouette (except faceted/stepped keep their points).
  const smooth = v.faceted || v.name.includes('Stepped') || v.name.includes('Ribs')
    ? outer
    : new THREE.SplineCurve(outer).getPoints(36).map((p) => new THREE.Vector2(Math.max(96, Math.min(127, p.x)), p.y))
  const profile = [
    ...smooth,
    new THREE.Vector2(rimR - P.wall, v.height),
    new THREE.Vector2(innerBottomR, bodyZ + P.floorTop),
    new THREE.Vector2(innerBottomR, bodyZ),
    new THREE.Vector2(P.bottomR, bodyZ),
  ]
  // Holes: explicit per-object spec wins; the Pot 1B variant defaults to
  // 3 bands x 15 holes of Ø15 mm (1.5 cm) when the user hasn't set anything.
  // Template default (Pot 1B variant, nothing set on the object): WINDOW
  // holes — rectangular openings with a plus cross, like a window pane.
  // Side holes are always windows now (never round); the round bottom
  // drainage holes are separate and stay round. An explicit spec without
  // a shape keeps the tall holes the current design already has.
  const holes: PotHolesSpec | null = holesSpec
    ? (holesSpec.enabled ? holesSpec : null)
    : (v.sideHoles ? { enabled: true, bands: 3, perBand: 15, diaMm: 15, shape: 'window' } : null)
  let wall: THREE.BufferGeometry
  if (holes) {
    // Pot 1B: same silhouette as Pot 1, but the wall is built from thin
    // stacked rings. In the 3 hole layers (15 holes each, Ø10 mm), each ring
    // is only 15 posts with Ø10 gaps between them — real through-holes.
    const radiusAt = (z: number): number => {
      for (let i = 1; i < smooth.length; i++) {
        if (z <= smooth[i].y) {
          const a = smooth[i - 1]
          const b = smooth[i]
          return a.x + ((b.x - a.x) * (z - a.y)) / Math.max(0.001, b.y - a.y)
        }
      }
      return smooth[smooth.length - 1].x
    }
    const innerAt = (z: number): number => (z <= bodyZ + P.floorTop ? innerBottomR : radiusAt(z) - P.wall)
    // The holed wall is built as ONE continuous grid mesh (rows x angle
    // columns, outer + inner surfaces, radial rims around every opening).
    // The old build stacked separate lathe sections with different segment
    // counts; their boundaries formed T-junction cracks (thousands of open
    // edges) that viewers/slicers could render as separate inner/outer
    // shells around the plus bars. A single shared-vertex grid has none.
    const bands = Math.max(1, Math.min(6, Math.round(holes.bands)))
    const perBand = Math.max(3, Math.min(40, Math.round(holes.perBand)))
    const dia = Math.max(3, Math.min(30, holes.diaMm))
    // 'tall' holes are 3x as tall as wide (Ø15 -> 45 mm); 'round' holes are
    // one diameter tall. Capped so bands never overlap. Pot height and
    // plus thickness do not change either way.
    const tall = holes.shape === 'tall' || (holesSpec !== undefined && holes.shape === undefined)
    const spacing = (0.6 * v.height) / bands
    // Holes are 80% as tall as wide (round) or 80% of 3x (tall).
    const bandH = Math.min((tall ? dia * 3 : dia) * 0.8, spacing * 0.92)
    const bandRanges: [number, number][] = []
    for (let i = 0; i < bands; i++) {
      const c = v.height * (0.25 + (0.6 * (i + 0.5)) / bands)
      bandRanges.push([c - bandH / 2, c + bandH / 2])
    }
    // Plus cross inside every hole: a very thin (1.4 mm) vertical bar at the
    // hole center plus a thin horizontal strip across the middle — big
    // enough to stop dirt escaping, thin enough to barely block air. In
    // this grid the plus is simply the cells that stay filled inside the
    // opening, so it is solid through the FULL wall thickness (outer grid
    // + inner grid + rims), thin only in side view.
    // One PLUS size for both bars: the vertical bar is exactly as wide as
    // the horizontal strip is tall (1.4 mm), so the cross is even.
    const PLUS = 1.4
    const rMidBand = radiusAt(v.height * 0.55)
    const pitch = (Math.PI * 2) / perBand
    const holeAngle = 2 * Math.asin(Math.min(0.99, dia / 2 / rMidBand))
    const plusAngle = Math.max(0.008, PLUS / rMidBand)
    // Rows: silhouette samples plus every band/strip boundary.
    const zSet = new Set<number>()
    for (const p of smooth) zSet.add(Math.max(bodyZ, Math.min(v.height, p.y)))
    zSet.add(bodyZ)
    zSet.add(v.height)
    for (const [b0, b1] of bandRanges) {
      const mid = (b0 + b1) / 2
      for (const z of [b0, mid - PLUS / 2, mid + PLUS / 2, b1]) zSet.add(Math.max(bodyZ, Math.min(v.height, z)))
    }
    const zRows = [...zSet].sort((a, b) => a - b).filter((z, i, arr) => i === 0 || z - arr[i - 1] > 0.01)
    // Columns: uniform grid PLUS the exact hole/plus edge angles per hole,
    // so openings and the 1.4 mm plus land on real vertices.
    const aSet = new Set<number>()
    const NCOL = 240
    for (let j = 0; j < NCOL; j++) aSet.add((j / NCOL) * Math.PI * 2)
    for (let k = 0; k < perBand; k++) {
      const c = k * pitch
      for (const d of [-holeAngle / 2, -plusAngle / 2, plusAngle / 2, holeAngle / 2]) {
        aSet.add(((c + d) % (Math.PI * 2) + Math.PI * 2) % (Math.PI * 2))
      }
    }
    const cols = [...aSet].sort((a, b) => a - b).filter((a, i, arr) => i === 0 || a - arr[i - 1] > 1e-5)
    const nR = zRows.length
    const nC = cols.length
    const positions: number[] = []
    const uvs: number[] = []
    const O: number[] = [] // outer vertex index [row][col]
    const I: number[] = [] // inner vertex index
    for (let i = 0; i < nR; i++) {
      const z = zRows[i]
      const ro = radiusAt(z)
      const ri = innerAt(z)
      for (let j = 0; j < nC; j++) {
        const a = cols[j]
        // uv must exist or mergeGeometries rejects the whole pot merge.
        O.push(positions.length / 3)
        positions.push(Math.cos(a) * ro, Math.sin(a) * ro, z)
        uvs.push(a / (Math.PI * 2), z / v.height)
        I.push(positions.length / 3)
        positions.push(Math.cos(a) * ri, Math.sin(a) * ri, z)
        uvs.push(a / (Math.PI * 2), z / v.height)
      }
    }
    const at = (arr: number[], i: number, j: number) => arr[i * nC + ((j % nC) + nC) % nC]
    // A cell is OPEN (a hole) when its centre is inside a band (but not in
    // the thin middle strip) and inside a hole's angular span but outside
    // the plus bar's span.
    const cellOpen = (i: number, j: number): boolean => {
      const zc = (zRows[i] + zRows[i + 1]) / 2
      const band = bandRanges.find(([b0, b1]) => zc > b0 && zc < b1)
      if (!band) return false
      const mid = (band[0] + band[1]) / 2
      if (Math.abs(zc - mid) <= PLUS / 2) return false // horizontal plus strip
      const a0 = cols[j]
      const a1 = j + 1 < nC ? cols[j + 1] : Math.PI * 2
      const ac = (a0 + a1) / 2
      const d = ((ac % pitch) + pitch) % pitch
      const dist = Math.min(d, pitch - d)
      return dist > plusAngle / 2 && dist < holeAngle / 2
    }
    const indices: number[] = []
    const quad = (a: number, b: number, c: number, d: number) => { indices.push(a, b, c, a, c, d) }
    for (let i = 0; i < nR - 1; i++) {
      for (let j = 0; j < nC; j++) {
        if (cellOpen(i, j)) continue
        // Outer surface (wound outward), inner surface (wound inward,
        // corners in proper quad order so the two triangles tile, not gap).
        quad(at(O, i, j), at(O, i, j + 1), at(O, i + 1, j + 1), at(O, i + 1, j))
        quad(at(I, i, j), at(I, i + 1, j), at(I, i + 1, j + 1), at(I, i, j + 1))
      }
    }
    // Radial rims wherever filled meets open (hole edges, plus sides,
    // ring-strip edges, and the top/bottom annulus of the wall).
    for (let i = 0; i < nR - 1; i++) {
      for (let j = 0; j < nC; j++) {
        const here = !cellOpen(i, j)
        const rim = (ni: number, nj: number, edge: 'l' | 'r' | 'b' | 't') => {
          const there = ni < 0 || ni > nR - 2 ? false : !cellOpen(ni, nj)
          // Only the filled side draws the rim (else every rim doubles).
          if (!here || there) return
          if (edge === 'l') quad(at(I, i, j), at(O, i, j), at(O, i + 1, j), at(I, i + 1, j))
          if (edge === 'r') quad(at(O, i, j + 1), at(I, i, j + 1), at(I, i + 1, j + 1), at(O, i + 1, j + 1))
          if (edge === 'b') quad(at(O, i, j), at(I, i, j), at(I, i, j + 1), at(O, i, j + 1))
          if (edge === 't') quad(at(I, i + 1, j), at(O, i + 1, j), at(O, i + 1, j + 1), at(I, i + 1, j + 1))
        }
        rim(i, j - 1, 'l')
        rim(i, j + 1, 'r')
        rim(i - 1, j, 'b')
        rim(i + 1, j, 't')
      }
    }
    const grid = new THREE.BufferGeometry()
    grid.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
    grid.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2))
    grid.setIndex(indices)
    grid.computeVertexNormals()
    wall = grid
  } else {
    wall = new THREE.LatheGeometry(profile, v.faceted ? 18 : 72)
    wall.rotateX(Math.PI / 2)
  }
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
  // Plus crosses in the bottom drainage holes too: two thin (1.4 mm) bars
  // across each hole — water flows through the four quadrants, dirt mostly
  // stays in. Bars span the hole and embed into the floor around it, and
  // run through the FULL floor thickness (their z size is the whole floor
  // depth) — thin only in plan view, never a surface decal.
  for (const h of FLOWER_POT_HOLES) {
    const fz = bodyZ + P.floorBottom + (P.floorTop - P.floorBottom) / 2
    const barA = new THREE.BoxGeometry(P.holeR * 2 + 2, 1.4, P.floorTop - P.floorBottom)
    barA.translate(h.x, h.y, fz)
    parts.push(barA)
    const barB = new THREE.BoxGeometry(1.4, P.holeR * 2 + 2, P.floorTop - P.floorBottom)
    barB.translate(h.x, h.y, fz)
    parts.push(barB)
  }
  // Four 2 mm legs elevate the pot slightly; it stands on these, not the
  // cap. Leg 0 is the KEY leg — bigger (r13) than the other three (r10) —
  // and the stand has exactly one socket that takes it, so the pot seats
  // in ONE rotational position only: snug, indexed, no hunting around.
  for (let i = 0; i < 4; i++) {
    const a = Math.PI / 4 + (i * Math.PI) / 2
    const key = i === 0
    const leg = new THREE.CylinderGeometry(key ? 13 : 10, key ? 14 : 11, 2, 24)
    leg.rotateX(Math.PI / 2)
    leg.translate(Math.cos(a) * 88, Math.sin(a) * 88, 1)
    parts.push(leg)
  }
  return finish(merged(parts))
}

/** Flower pot STAND (saucer) — same layout as before (flat basin + curved
 *  lip), reworked underneath: NO plugs. Four short riser posts (10 mm) hold
 *  the pot up by its legs, so the basin floor sits ~1 cm below the pot's
 *  bottom: water falls freely through the bottom holes (plus crosses and
 *  all) into the basin, which catches water and dirt. The lip mouth is
 *  wider than the pot's bottom (r110), leaving an air gap all around so
 *  air circulates underneath the pot. Seat the pot at basin top + 10 mm. */
export const STAND_RISER_MM = 10
/** Where the pot's leg bottoms actually sit: the socket floor, 1.2 mm
 *  below the post tops. Seat pot Z = basin top + STAND_SEAT_MM. */
export const STAND_SEAT_MM = STAND_RISER_MM - 1.2
/** Height of Cap B's anti-slide wall stops (must stay ≤ 40 mm). */
export const CAP_STOP_HEIGHT_MM = 30
/** 10 unique stands, numbered to match the pots. All share the same pot
 *  interface (tapered bottom r≈108-110, holes, legs at r=88), so any stand
 *  fits any pot — but each numbered stand is shaped for its numbered pot. */
export interface StandVariant { name: string; baseR: number; baseH: number; lipH: number; segments: number; pedestal?: boolean; doubleRidge?: boolean; capKind?: 'drain' | 'seal' }
export const FLOWER_STAND_VARIANTS: StandVariant[] = [
  { name: 'Stand 1 · Classic Saucer', baseR: 132, baseH: 5, lipH: 20, segments: 72 },
  { name: 'Stand 2 · Low Dish', baseR: 128, baseH: 3, lipH: 12, segments: 72 },
  { name: 'Stand 3 · Wide Shallow Tray', baseR: 136, baseH: 3, lipH: 14, segments: 72 },
  { name: 'Stand 4 · Tall Drip Ring', baseR: 134, baseH: 5, lipH: 28, segments: 72 },
  { name: 'Stand 5 · Flared Saucer', baseR: 130, baseH: 4, lipH: 17, segments: 72 },
  { name: 'Stand 6 · Deep Well', baseR: 131, baseH: 5, lipH: 24, segments: 72 },
  { name: 'Stand 7 · Stepped Saucer', baseR: 132, baseH: 4, lipH: 19, segments: 72, doubleRidge: true },
  { name: 'Stand 8 · Faceted Stand', baseR: 132, baseH: 5, lipH: 20, segments: 18 },
  { name: 'Stand 9 · Pedestal Saucer', baseR: 130, baseH: 4, lipH: 18, segments: 72, pedestal: true },
  { name: 'Stand 10 · Double-Ridge Saucer', baseR: 132, baseH: 5, lipH: 22, segments: 72, doubleRidge: true },
  // The two universal caps — every pot shares the same foot (bottom r110,
  // legs at r88, round bottom holes), so these fit Pots 1-10 alike.
  { name: 'Cap A · Seal (plugs the bottom holes shut)', baseR: 136, baseH: 4, lipH: 16, segments: 72, capKind: 'seal' },
  { name: 'Cap B · Keyed Catch (snug sockets, drains & catches)', baseR: 140, baseH: 5, lipH: 24, segments: 72, capKind: 'drain' },
]

/** The pot wall widens quickly above its tapered foot (worst case reaches
 *  r~124 at 20 mm up), so a straight lip would collide with it. The lip's
 *  inner radius must FLARE outward with height, staying ~2.5 mm clear of
 *  that envelope. This table is height-above-stand-top -> minimum inner r. */
const LIP_ENVELOPE: [number, number][] = [[0, 110.5], [2, 112.5], [4, 114.2], [6, 116], [8, 117.8], [10, 119.6], [14, 122.8], [18, 125.6], [22, 127.7], [30, 129.5]]
function lipInnerR(h: number): number {
  for (let i = 1; i < LIP_ENVELOPE.length; i++) {
    if (h <= LIP_ENVELOPE[i][0]) {
      const [h0, r0] = LIP_ENVELOPE[i - 1]
      const [h1, r1] = LIP_ENVELOPE[i]
      return r0 + ((r1 - r0) * (h - h0)) / (h1 - h0)
    }
  }
  return 129.5
}

function makeFlowerPotCover(variantIdx = 0): THREE.BufferGeometry {
  const P = FLOWER_POT
  const v = FLOWER_STAND_VARIANTS[Math.max(0, Math.min(FLOWER_STAND_VARIANTS.length - 1, variantIdx))]
  const parts: THREE.BufferGeometry[] = []
  const seg = v.segments
  if (v.pedestal) {
    const foot = new THREE.CylinderGeometry(v.baseR - 14, v.baseR - 8, 8, seg)
    foot.rotateX(Math.PI / 2)
    foot.translate(0, 0, 4)
    parts.push(foot)
  }
  const baseZ = v.pedestal ? 8 : 0
  const base = new THREE.CylinderGeometry(v.baseR, v.baseR, v.baseH, seg)
  base.rotateX(Math.PI / 2)
  base.translate(0, 0, baseZ + v.baseH / 2)
  parts.push(base)
  const top = baseZ + v.baseH
  const lipTop = top + v.lipH
  if (v.capKind === 'seal') {
    // Cap A · SEAL: tapered plugs rise from the basin into the pot's round
    // bottom holes and plug them shut (plug r8.7 in an r9 hole, tip r7.6
    // so it starts easily and wedges). The pot's legs stand on the basin
    // between the plugs. Nothing drains — for indoor use with no leaks.
    for (const h of FLOWER_POT_HOLES) {
      const plug = new THREE.CylinderGeometry(P.holeR - 1.4, P.holeR - 0.3, 11, 24)
      plug.rotateX(Math.PI / 2)
      plug.translate(h.x, h.y, top + 5.5)
      parts.push(plug)
    }
  }
  // Socket posts (drain caps, incl. Cap B): the pot's four legs (at r=88)
  // drop INTO shallow cups on these posts — 0.4 mm clearance, 1.2 mm deep
  // — so the pot cannot slide or rock: snug and wobble-free. The pot still
  // rides ~1 cm above the basin floor (seat = cup floor) so drainage falls
  // through freely. Socket 0 is bigger (takes the r14 key leg; the others
  // take r11), so the pot fits in exactly ONE rotational position.
  for (let i = 0; i < 4 && v.capKind !== 'seal'; i++) {
    const a = Math.PI / 4 + (i * Math.PI) / 2
    const key = i === 0
    const cupR = key ? 14.4 : 11.4
    const outerR = key ? 18 : 16
    const prof: [number, number][] = [
      [0, 0], [outerR, 0], [outerR, STAND_RISER_MM], [cupR + 1.8, STAND_RISER_MM],
      [cupR + 0.3, STAND_RISER_MM - 1.0], [cupR, STAND_SEAT_MM], [0, STAND_SEAT_MM],
    ]
    const post = new THREE.LatheGeometry(prof.map(([r, z]) => new THREE.Vector2(r, z)), 28)
    post.rotateX(Math.PI / 2)
    post.translate(Math.cos(a) * 88, Math.sin(a) * 88, top)
    parts.push(post)
  }
  if (v.capKind === 'drain') {
    // Anti-slide stops (Cap B): the socket cups are only 1.2 mm deep, so four
    // taller lugs rise from the basin and hug the pot's lower wall with
    // 0.3 mm clearance (inner face = flare envelope − 2.2 mm). The pot cannot
    // slide sideways or walk out of its sockets. 30 mm tall — under the
    // 40 mm cap — and clear of both the legs (r ≤ 102) and the lip.
    const stopH = CAP_STOP_HEIGHT_MM
    const inner: [number, number][] = []
    const outer: [number, number][] = []
    for (let h = 0; h <= stopH; h += 5) {
      inner.push([lipInnerR(h) - 2.2, h])
      outer.push([lipInnerR(h) + 2.3, h])
    }
    const prof = [...inner, ...outer.reverse()].map(([r, z]) => new THREE.Vector2(r, z))
    for (let i = 0; i < 4; i++) {
      const a = (i * Math.PI) / 2 // between the legs (legs sit at 45° diagonals)
      const stop = new THREE.LatheGeometry(prof, 10, 0, 0.55)
      stop.rotateX(Math.PI / 2)
      stop.rotateZ(a - 0.275)
      stop.translate(0, 0, top)
      parts.push(stop)
    }
  }
  // Inner lip follows the flare envelope (clear of every pot's widening
  // wall), pushed ~8 mm wider so the mouth opening is bigger than the
  // pot's bottom (r110) and air circulates underneath; outside styling
  // (plain or double-ridge) is unchanged.
  const innerPts: [number, number][] = [0, 0.3, 0.55, 0.8, 1].map((f) => [Math.min(v.baseR - 4, lipInnerR(v.lipH * f) + 8), top + v.lipH * f] as [number, number])
  const outerTopR = innerPts[innerPts.length - 1][0] + 3.5
  const lipProfile: [number, number][] = v.doubleRidge
    ? [...innerPts, [outerTopR, lipTop], [v.baseR - 1, top + v.lipH * 0.62], [v.baseR - 4.5, top + v.lipH * 0.5], [v.baseR - 1, top + v.lipH * 0.38], [v.baseR, top + v.lipH * 0.18], [v.baseR, top]]
    : [...innerPts, [outerTopR, lipTop], [v.baseR - 0.4, top + v.lipH * 0.5], [v.baseR, top + v.lipH * 0.22], [v.baseR, top]]
  const lip = new THREE.LatheGeometry(lipProfile.map(([r, z]) => new THREE.Vector2(r, z)), seg)
  lip.rotateX(Math.PI / 2)
  parts.push(lip)
  // No pegs anymore: the drainage holes stay open so water falls into the
  // basin. (The pot's own floor holes carry plus crosses to hold dirt.)
  void P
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

// --- Red-crowned crane (~150 mm, PETG) -------------------------------------
// One design in four colour parts (green body, black legs/beak, blue
// crown), all built in ONE shared bird frame (+X forward, Z up) and
// finished with the same translation, so the parts register exactly
// when spawned at one plate position as a group. Dimensions follow the
// agent-checked spec: body 60x33x36, S-neck max 27° off vertical, beak
// angled 23° down so its underside stays inside the 60° support rule,
// tail drooped 62° (the support-free limit), feet staggered for balance.
const CRANE_FRAME_CX = 11.7 // (beak tip 59.2 .. tail tip -35.8) centre

function craneFinish(geo: THREE.BufferGeometry): THREE.BufferGeometry {
  geo.translate(-CRANE_FRAME_CX, 0, 0)
  geo.computeVertexNormals()
  geo.computeBoundingBox()
  geo.computeBoundingSphere()
  return geo
}

function ellipsoid(rx: number, ry: number, rz: number, cx: number, cy: number, cz: number, pitchDeg = 0): THREE.BufferGeometry {
  const g = new THREE.SphereGeometry(1, 40, 28)
  g.scale(rx, ry, rz)
  if (pitchDeg) g.rotateY((pitchDeg * Math.PI) / 180) // + pitch = front (+X) dips down
  g.translate(cx, cy, cz)
  return g
}

function ball(r: number, cx: number, cy: number, cz: number): THREE.BufferGeometry {
  const g = new THREE.SphereGeometry(r, 24, 18)
  g.translate(cx, cy, cz)
  return g
}

/** Tapered limb between two points (r1 at a, r2 at b). */
function limb(ax: number, ay: number, az: number, bx: number, by: number, bz: number, r1: number, r2: number): THREE.BufferGeometry {
  const a = new THREE.Vector3(ax, ay, az), b = new THREE.Vector3(bx, by, bz)
  const dir = new THREE.Vector3().subVectors(b, a)
  const len = dir.length()
  const g = new THREE.CylinderGeometry(r2, r1, len, 20)
  g.translate(0, len / 2, 0)
  g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize()))
  g.translate(ax, ay, az)
  return g
}

/** One feather: a cupped, tapered vane with a raised central shaft,
 *  built along +X with its base at the origin (embed the base into the
 *  body; the pointed tip aims +X). Barb-level detail is below the
 *  0.42 mm line width, so the printable feather read comes from the
 *  shaft, the cup, the taper and the layered overlap. */
function featherGeo(len: number, wid: number, thick: number): THREE.BufferGeometry {
  const vane = new THREE.SphereGeometry(1, 20, 12)
  const pos = vane.attributes.position
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), y0 = pos.getY(i), z0 = pos.getZ(i)
    const t = (x + 1) / 2 // 0 base -> 1 tip
    const w = (1 - 0.75 * t * t) * (0.45 + 0.55 * Math.sin(Math.PI * (0.15 + 0.85 * t)))
    const y = y0 * w
    pos.setXYZ(i, x, y, z0 - y * y * 0.55 - 0.38 * t * t)
  }
  vane.computeVertexNormals()
  vane.scale(len / 2, wid / 2, thick / 2)
  vane.translate(len / 2, 0, 0)
  const shaft = new THREE.CylinderGeometry(Math.max(0.20, thick * 0.12), Math.max(0.27, thick * 0.26), len * 0.96, 8)
  shaft.rotateZ(-Math.PI / 2)
  shaft.translate(len * 0.48, 0, thick * 0.34)
  return merged([vane, shaft])
}

const DEG = Math.PI / 180
/** Feather placed by fan (rotateZ, plan), pitch (rotateY, + = tip down
 *  after fan), roll (rotateX), then translated to its base point. */
function featherAt(len: number, wid: number, thick: number, px: number, py: number, pz: number, rz: number, ry: number, rx: number): THREE.BufferGeometry {
  const f = featherGeo(len, wid, thick)
  if (rz) f.rotateZ(rz * DEG)
  if (ry) f.rotateY(ry * DEG)
  if (rx) f.rotateX(rx * DEG)
  f.translate(px, py, pz)
  return f
}

/** Direction a feather points after the same rotations (for tips). */
function featherDir(rz: number, ry: number, rx: number): THREE.Vector3 {
  const d = new THREE.Vector3(1, 0, 0)
  d.applyAxisAngle(new THREE.Vector3(0, 0, 1), rz * DEG)
  d.applyAxisAngle(new THREE.Vector3(0, 1, 0), ry * DEG)
  d.applyAxisAngle(new THREE.Vector3(1, 0, 0), rx * DEG)
  return d
}

/** Lay a small feather onto the body ellipsoid along its surface:
 *  tip pointing backward/down-slope, base sunk into the surface. */
function bodyShingle(bx: number, phiDeg: number, len: number, wid: number): THREE.BufferGeometry | null {
  const k = Math.sqrt(Math.max(0.08, 1 - (bx * bx) / 900))
  const phi = phiDeg * DEG
  const y = 16.5 * k * Math.sin(phi)
  const zTop = 18 * k * Math.cos(phi)
  if (78 + zTop < 67) return null // skip the belly underside
  const n = new THREE.Vector3(bx / 900, y / (16.5 * 16.5), zTop / (18 * 18)).normalize()
  const back = new THREE.Vector3(-1, 0, -0.18)
  const xA = back.clone().addScaledVector(n, -back.dot(n)).normalize() // tip direction (tangent)
  const zA = n.clone()
  const yA = new THREE.Vector3().crossVectors(zA, xA).normalize()
  xA.crossVectors(yA, zA).normalize()
  const f = featherGeo(len, wid, 1.15)
  const m = new THREE.Matrix4().makeBasis(xA, yA, zA)
  f.applyMatrix4(m)
  // Same 7° pitch as the body ellipsoid, around its centre (0,0,78).
  const p = new THREE.Vector3(bx, y, zTop)
  p.applyAxisAngle(new THREE.Vector3(0, 1, 0), 7 * DEG)
  const nP = n.clone().applyAxisAngle(new THREE.Vector3(0, 1, 0), 7 * DEG)
  const at = p.clone().add(new THREE.Vector3(0, 0, 78)).addScaledVector(nP, 0.05).addScaledVector(xA.clone().applyAxisAngle(new THREE.Vector3(0, 1, 0), 7 * DEG), -1.6)
  f.translate(at.x, at.y, at.z)
  return f
}

function makeCraneBody(): THREE.BufferGeometry {
  // WHITE parts: body, head, white nape stripe, body covert shingles,
  // and the wings' white flight feathers (primaries) + covert rows.
  const parts: THREE.BufferGeometry[] = []
  parts.push(ellipsoid(30, 16.5, 18, 0, 0, 78, 7)) // body, breast down 7°
  parts.push(ellipsoid(9.5, 6, 6.5, 37, 0, 143.4, 10)) // head, top at z=150
  // Feather texture over the whole body: shingled covert rows following
  // the ellipsoid (back, flanks and breast; belly skipped).
  for (const bx of [-23, -15, -7, 1, 9, 17, 23]) {
    for (const phi of [-102, -66, -30, 6, 42, 78, 108]) {
      const sh = bodyShingle(bx, phi, 9.5, 6.4)
      if (sh) parts.push(sh)
    }
  }
  // White nape stripe: flattened pads peeking behind the black neck
  // (the real bird has a white band from behind the eye down the nape).
  const neckPts: Array<[number, number, number]> = [
    [16, 72, 7.5], [26, 82, 7.0], [32, 94, 6.2], [30, 106, 5.4], [26, 118, 4.9], [28, 130, 4.5], [32, 140, 4.2],
  ]
  for (const [x, z, r] of neckPts) parts.push(ellipsoid(r * 0.98, r * 0.52, r * 0.5, x - r * 0.60, 0, z + r * 0.32))
  // Raised wings, about to take flight. Flight feathers fan along an
  // arm line from shoulder (root) to raised tip; the four OUTER flight
  // feathers are the white primaries (their black tips live in the
  // black part), the inner ones are secondaries (black part).
  for (const s of [1, -1]) {
    const A = new THREE.Vector3(7, s * 11, 91), B = new THREE.Vector3(-13, s * 40, 103)
    for (let i = 4; i <= 8; i++) {
      const t = i / 8
      const base = A.clone().lerp(B, t)
      parts.push(featherAt(20 + t * 14, 6.2, 1.7, base.x, base.y, base.z, s * (158 - 20 * t), -(9 + 5 * t), s * 14))
    }
    // Covert rows shingled over the flight-feather bases.
    for (let i = 0; i <= 6; i++) {
      const t = i / 6
      const base = new THREE.Vector3(9, s * 10, 92).lerp(new THREE.Vector3(-8, s * 34, 100), t)
      parts.push(featherAt(12 + t * 4, 5.6, 1.5, base.x, base.y, base.z + 0.9, s * (160 - 18 * t), -8, s * 14))
    }
    for (let i = 0; i <= 7; i++) {
      const t = i / 7
      const base = new THREE.Vector3(11, s * 9, 93).lerp(new THREE.Vector3(-4, s * 28, 99), t)
      parts.push(featherAt(9 + t * 3, 5.2, 1.4, base.x, base.y, base.z + 1.6, s * (162 - 16 * t), -7, s * 14))
    }
  }
  return craneFinish(merged(parts))
}

function makeCraneNeck(): THREE.BufferGeometry {
  // BLACK parts: S-neck, cheeks, eyes, the inner flight feathers
  // (secondaries), the black tips of the white primaries, and the
  // drooped tail plume (the real bird's black tertials).
  const parts: THREE.BufferGeometry[] = []
  // S-neck: tapered spans + joint spheres (max exposed tilt ~27°).
  const neck: Array<[number, number, number]> = [
    [16, 72, 7.5], [26, 82, 7.0], [32, 94, 6.2], [30, 106, 5.4], [26, 118, 4.9], [28, 130, 4.5], [32, 140, 4.2],
  ]
  for (let i = 0; i + 1 < neck.length; i++) {
    const [x1, z1, r1] = neck[i], [x2, z2, r2] = neck[i + 1]
    parts.push(limb(x1, 0, z1, x2, 0, z2, r1, r2))
  }
  for (const [x, z, r] of neck) parts.push(ball(r, x, 0, z))
  // Black cheeks and eyes on the white head (male red-crowned crane).
  for (const s of [1, -1]) {
    parts.push(ellipsoid(5.2, 1.1, 3.8, 38.5, s * 5.55, 141.8))
    parts.push(ball(1.7, 41.8, s * 5.3, 145.3))
  }
  // Wing secondaries (inner flight feathers, black) + black primary tips.
  for (const s of [1, -1]) {
    const A = new THREE.Vector3(7, s * 11, 91), B = new THREE.Vector3(-13, s * 40, 103)
    for (let i = 0; i <= 3; i++) {
      const t = i / 8
      const base = A.clone().lerp(B, t)
      parts.push(featherAt(20 + t * 14, 6.2, 1.7, base.x, base.y, base.z, s * (158 - 20 * t), -(9 + 5 * t), s * 14))
    }
    for (let i = 4; i <= 8; i++) {
      const t = i / 8
      const base = A.clone().lerp(B, t)
      const rz = s * (158 - 20 * t), ry = -(9 + 5 * t), rx = s * 14
      const len = 20 + t * 14
      const tip = base.clone().addScaledVector(featherDir(rz, ry, rx), len - 5.5)
      parts.push(featherAt(6.5, 5.4, 1.5, tip.x, tip.y, tip.z, rz, ry, rx))
    }
  }
  // Tail plume: a fanned bundle of long black feathers drooping from
  // the rear (tertiials), tips past the body, droop at the 60° limit.
  for (let i = 0; i < 7; i++) {
    const fan = -27 + i * 9
    parts.push(featherAt(23 + (i % 3) * 1.5, 6.4, 1.6, -23, fan * 0.16, 93, 180 + fan, -54, fan * 0.4))
  }
  return craneFinish(merged(parts))
}

/** A claw: tapered, down-curved cone with three longitudinal grooves
 *  displaced into its rings — toenail texture at printable scale.
 *  Built along +Y from its base; caller aims it with a quaternion. */
function clawGeo(len: number, r: number): THREE.BufferGeometry {
  const g = new THREE.CylinderGeometry(0.12, r, len, 12, 6)
  g.translate(0, len / 2, 0)
  const pos = g.attributes.position
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i)
    const t = y / len
    const ang = Math.atan2(z, x)
    const groove = 1 - 0.17 * Math.pow(Math.max(0, Math.cos(3 * ang)), 6) * Math.sin(Math.PI * Math.min(1, t * 1.25))
    pos.setXYZ(i, x * groove, y, z * groove - t * t * len * 0.24)
  }
  g.computeVertexNormals()
  return g
}

function aimGeo(g: THREE.BufferGeometry, from: THREE.Vector3, to: THREE.Vector3): THREE.BufferGeometry {
  const dir = to.clone().sub(from)
  g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.clone().normalize()))
  g.translate(from.x, from.y, from.z)
  return g
}

/** Scale (scute) plates down the front of a leg segment. */
function legScales(a: THREE.Vector3, b: THREE.Vector3, r: number, parts: THREE.BufferGeometry[]) {
  const dir = b.clone().sub(a)
  const len = dir.length(); dir.normalize()
  const out = new THREE.Vector3(1, 0, 0).addScaledVector(dir, -dir.x).normalize() // front of leg
  const side = new THREE.Vector3().crossVectors(dir, out).normalize()
  const n = Math.max(2, Math.floor(len / 3.9))
  for (let i = 1; i < n; i++) {
    const p = a.clone().addScaledVector(dir, (i / n) * len)
    const plate = new THREE.SphereGeometry(1, 12, 8)
    plate.scale(1.55, 1.75, 0.58)
    const m = new THREE.Matrix4().makeBasis(dir.clone(), side, out)
    plate.applyMatrix4(m)
    const at = p.clone().addScaledVector(out, r * 0.86)
    plate.translate(at.x, at.y, at.z)
    parts.push(plate)
  }
}

/** One toe: tapered limb + top scale plates + a grooved claw. */
function craneToe(from: THREE.Vector3, to: THREE.Vector3, r: number, parts: THREE.BufferGeometry[]) {
  parts.push(limb(from.x, from.y, from.z, to.x, to.y, to.z, r, r * 0.68))
  const dir = to.clone().sub(from); const len = dir.length(); dir.normalize()
  for (const f of [0.36, 0.68]) {
    const p = from.clone().addScaledVector(dir, len * f)
    const plate = new THREE.SphereGeometry(1, 12, 8)
    plate.scale(1.5, 1.6, 0.58)
    plate.translate(p.x, p.y, p.z + r * 0.8)
    parts.push(plate)
  }
  const clawLen = 4.2
  const clawDir = dir.clone(); clawDir.z = Math.min(clawDir.z, -0.12); clawDir.normalize()
  parts.push(aimGeo(clawGeo(clawLen, r * 0.62), to.clone(), to.clone().addScaledVector(clawDir, clawLen)))
}

// Whole-leg fore/aft shift, tuned on the real mesh: at -1 mm the
// centre of mass (-4.9, 0, 81.3) projects within ~1 mm of the toe
// polygon's centre, with ~19 mm to the closest edge (~13° tip margin).
const CRANE_LEG_DX = -1

function makeCraneLegs(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = []
  for (const s of [1, -1]) {
    const ox = s > 0 ? 3 : -3 // feet staggered 6 mm fore/aft for balance
    const hip: [number, number, number] = [ox - 2 + CRANE_LEG_DX, s * 8, 66]
    const joint: [number, number, number] = [ox + CRANE_LEG_DX, s * 15, 38]
    const ankle: [number, number, number] = [ox + 2 + CRANE_LEG_DX, s * 22, 5]
    parts.push(limb(...hip, ...joint, 3.5, 3.0))
    parts.push(limb(...joint, ...ankle, 2.75, 2.5))
    parts.push(ball(5.5, ...joint)) // intertarsal joint (the visible 'knee')
    parts.push(ball(3.5, ...hip))
    parts.push(ball(3.0, ...ankle))
    // Scute scales down the front of both leg segments.
    legScales(new THREE.Vector3(...hip), new THREE.Vector3(...joint), 3.1, parts)
    legScales(new THREE.Vector3(...joint), new THREE.Vector3(...ankle), 2.6, parts)
    // Real foot: three long forward toes fanned out, one shorter back
    // toe, every toe ending in a grooved claw. Toes rest on the bed.
    const base = new THREE.Vector3(ankle[0], s * 22, 3.6)
    craneToe(base, new THREE.Vector3(ankle[0] + 21, s * 22, 1.1), 1.5, parts) // middle toe
    craneToe(base, new THREE.Vector3(ankle[0] + 15.5, s * 22 - s * 12.5, 1.1), 1.35, parts) // inner toe
    craneToe(base, new THREE.Vector3(ankle[0] + 15.5, s * 22 + s * 12.5, 1.1), 1.35, parts) // outer toe
    craneToe(base, new THREE.Vector3(ankle[0] - 9.5, s * 22, 2.6), 1.15, parts) // back toe: small, elevated hallux (does not touch the ground)
  }
  return craneFinish(merged(parts))
}

function makeCraneBeak(): THREE.BufferGeometry {
  // Straight dagger bill (olive-green in life, so green under the
  // user's recolor rule), 23° below horizontal so its underside stays
  // inside the 60° support rule: base cone + slightly decurved tip +
  // a culmen ridge along the top.
  const dir = new THREE.Vector3(Math.cos((-23 * Math.PI) / 180), 0, Math.sin((-23 * Math.PI) / 180))
  const parts: THREE.BufferGeometry[] = []
  const base = new THREE.CylinderGeometry(1.5, 2.7, 11, 18)
  base.translate(0, 5.5, 0)
  parts.push(base)
  const tip = new THREE.CylinderGeometry(0.35, 1.5, 8.5, 16)
  tip.translate(0, 4.25, 0)
  tip.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), new THREE.Vector3(0.28, 1, -0.10).normalize())) // slight decurve
  tip.translate(0, 10.6, 0)
  parts.push(tip)
  const ridge = new THREE.BoxGeometry(0.55, 13.5, 0.5)
  ridge.translate(0, 6.4, 2.05)
  parts.push(ridge)
  const whole = merged(parts)
  whole.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir))
  whole.translate(44.5, 0, 141.5) // base embedded in the head front
  return craneFinish(whole)
}

/** Print-in-place chain dino: agent-verified link geometry — oval torus
 *  links alternating plane by 90°, topologically interlocked like a
 *  chain (union-only geometry cannot cut slots, so closed rings are
 *  the joint). Surface gaps: 0.94 mm between neighbours, 0.59 mm
 *  between same-plane links — loose, never fused. Shake it and it
 *  twists. One color, no assembly, no supports (bridging on). */
function makeFlexiDino(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = []
  const R = 4.3, TUBE = 1.4, P = 7.2, SX = 1.28, N = 14, H = R + TUBE
  for (let i = 0; i < N; i++) {
    const x = i * P
    const link = new THREE.TorusGeometry(R, TUBE, 14, 36)
    link.scale(SX, 1, 1)
    if (i % 2 === 1) link.rotateX(Math.PI / 2) // alternate plane 90°
    link.translate(x, 0, H)
    parts.push(link)
    // Body block riding each link (1.6 mm X-gap to its neighbours).
    parts.push(ellipsoid(2.8, 4.6, 2.2, x, 0, 11.6))
    parts.push(ellipsoid(1.0, 3.0, 1.9, x, 0, 13.4)) // spine plate
    if (i % 2 === 1) {
      const saddle = new THREE.BoxGeometry(5.2, 3.6, 2.4)
      saddle.translate(x, 0, 10.6)
      parts.push(saddle)
    } else {
      for (const s of [1, -1]) {
        const cheek = new THREE.BoxGeometry(5.0, 1.8, 4.8)
        cheek.translate(x, s * 3.5, 8.5)
        parts.push(cheek)
      }
    }
  }
  // Head on the last link + tail spike on the first.
  parts.push(ellipsoid(5.4, 4.6, 4.2, 99.0, 0, 10.8))
  const snout = new THREE.CylinderGeometry(1.0, 2.5, 6.5, 18)
  snout.rotateZ(-Math.PI / 2)
  snout.translate(105.8, 0, 10.2)
  parts.push(snout)
  parts.push(ellipsoid(3.8, 3.6, 1.4, 102, 0, 7.6))
  for (const s of [1, -1]) parts.push(ball(1.0, 100.5, s * 2.8, 13.8))
  const tail = new THREE.CylinderGeometry(0.5, 2.1, 9, 18)
  tail.rotateZ(Math.PI / 2)
  tail.translate(-6.2, 0, 11.2)
  parts.push(tail)
  return finish(merged(parts))
}

function makeCraneCrown(): THREE.BufferGeometry {
  // The bare crown-and-forehead patch — in life it is BIG, wrapping
  // from the forehead over the crown (normally red; here it is the
  // green replacement), sitting proud of the skull.
  return craneFinish(merged([ellipsoid(7.0, 4.8, 1.8, 36.8, 0, 148.7, 14)]))
}

function makeCraneAccent(): THREE.BufferGeometry {
  // The tiny bit of blue: a small jewel inlaid at the crown's front.
  return craneFinish(merged([ellipsoid(2.0, 1.4, 0.8, 39.5, 0, 149.9, 14)]))
}

export function generateModel(kind: ModelKind, seed: number, potVariant = 0, potHoles?: PotHolesSpec, potHeightMm?: number): GeneratedModel {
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
      geometry = makeFlowerPot(potVariant, potHoles, potHeightMm)
      break
    case 'flower-pot-cover':
      geometry = makeFlowerPotCover(potVariant)
      break
    case 'wall-hook':
      geometry = makeWallHook()
      break
    case 'nameplate':
      geometry = makeNameplate()
      break
    case 'crane':
    case 'crane-body':
      geometry = makeCraneBody()
      break
    case 'crane-neck':
      geometry = makeCraneNeck()
      break
    case 'crane-legs':
      geometry = makeCraneLegs()
      break
    case 'crane-beak':
      geometry = makeCraneBeak()
      break
    case 'crane-crown':
      geometry = makeCraneCrown()
      break
    case 'crane-accent':
      geometry = makeCraneAccent()
      break
    case 'flexi-dino':
      geometry = makeFlexiDino()
      break
    default:
      geometry = makeTestTile()
      break
  }
  return { geometry, label, defaultRecipeId }
}
