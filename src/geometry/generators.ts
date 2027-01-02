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
  { kind: 'flexi-dragon', label: 'Flexi Dragon (print-in-place, 1 color)', defaultRecipeId: 'solid-petg-green' },
  { kind: 'flexi-snake', label: 'Flexi Snake (print-in-place, 1 color)', defaultRecipeId: 'solid-petg-green' },
  { kind: 'flexi-lizard', label: 'Flexi Lizard (print-in-place, 1 color)', defaultRecipeId: 'solid-petg-green' },
  { kind: 'flexi-shark', label: 'Flexi Shark (print-in-place, 1 color)', defaultRecipeId: 'solid-petg-blue' },
  { kind: 'flexi-stego', label: 'Flexi Stegosaurus (print-in-place, 1 color)', defaultRecipeId: 'solid-petg-green' },
  { kind: 'flexi-axolotl', label: 'Flexi Axolotl (print-in-place, 1 color)', defaultRecipeId: 'solid-petg-white' },
  { kind: 'flexi-turtle', label: 'Flexi Turtle (print-in-place, 1 color)', defaultRecipeId: 'solid-petg-green' },
  { kind: 'flexi-frog', label: 'Flexi Frog (print-in-place, 1 color)', defaultRecipeId: 'solid-petg-green' },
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
// One design in six colour parts (white body/head/wings, black neck/
// legs/bill, water-blue crown, green wing & tail tips + leg bands —
// nothing green on the head), all built in ONE shared bird frame
// (+X forward, Z up) and finished with the same translation, so the
// parts register exactly when spawned at one plate position as a
// group. Dimensions follow the agent-checked spec: body 60x33x36,
// S-neck max 27° off vertical, one-piece lofted bill pitched 18°
// down, tail drooped at the 60° support limit, feet staggered for
// balance and centred under the measured centre of mass.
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

/** Smooth tube along a Catmull-Rom path through `pts`, with the
 *  radius at each control point taken from `radii` (interpolated along
 *  the path). This is how the crane legs get an elongated ankle
 *  knuckle instead of a sphere blob: the radius just swells gently
 *  where the joint is, over several millimetres of leg. */
function profiledLimb(pts: THREE.Vector3[], radii: number[], radialSegs = 20, samples = 28): THREE.BufferGeometry {
  const curve = new THREE.CatmullRomCurve3(pts, false, 'catmullrom', 0.35)
  const centers = curve.getSpacedPoints(samples)
  const posArr: number[] = []
  const idx: number[] = []
  let n1 = new THREE.Vector3(1, 0, 0)
  for (let i = 0; i <= samples; i++) {
    const c = centers[i]
    const tan = curve.getTangentAt(i / samples).normalize()
    n1 = n1.clone().addScaledVector(tan, -n1.dot(tan))
    if (n1.lengthSq() < 1e-6) n1 = new THREE.Vector3(0, 1, 0).addScaledVector(tan, -tan.y)
    n1.normalize()
    const n2 = new THREE.Vector3().crossVectors(tan, n1).normalize()
    const f = (i / samples) * (radii.length - 1)
    const i0 = Math.min(radii.length - 2, Math.floor(f)), fr = f - i0
    const r = radii[i0] * (1 - fr) + radii[i0 + 1] * fr
    for (let j = 0; j <= radialSegs; j++) {
      const a = (j / radialSegs) * Math.PI * 2
      const v = c.clone().addScaledVector(n1, Math.cos(a) * r).addScaledVector(n2, Math.sin(a) * r)
      posArr.push(v.x, v.y, v.z)
      if (i < samples && j < radialSegs) {
        const a0 = i * (radialSegs + 1) + j, b0 = a0 + radialSegs + 1
        idx.push(a0, a0 + 1, b0, a0 + 1, b0 + 1, b0)
      }
    }
  }
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(posArr, 3))
  g.setAttribute('uv', new THREE.Float32BufferAttribute(new Array((posArr.length / 3) * 2).fill(0), 2))
  g.setIndex(idx)
  g.computeVertexNormals()
  return g
}

/** Lofted rings along a spine: each entry is [x, z, halfWidthY,
 *  halfDepthZ] in beak-local space (+X forward, Z up). A gentle ridge
 *  is raised along the top (culmen) of every ring. One continuous
 *  surface — no seams, no separate tip piece to detach. */
function loftedBill(spine: Array<[number, number, number, number]>): THREE.BufferGeometry {
  const radialSegs = 20, posArr: number[] = [], idx: number[] = []
  for (let i = 0; i < spine.length; i++) {
    const [x, z, ry, rz] = spine[i]
    const t = spine.length > 1 ? i / (spine.length - 1) : 0
    for (let j = 0; j <= radialSegs; j++) {
      const a = (j / radialSegs) * Math.PI * 2
      const sy = Math.cos(a), sz = Math.sin(a)
      const ridge = sz > 0 ? 0.5 * Math.pow(sz, 6) * (1 - t * 0.7) : 0
      const px = x, py = sy * ry, pz = z + sz * rz + ridge
      posArr.push(px, py, pz)
      if (i < spine.length - 1 && j < radialSegs) {
        const a0 = i * (radialSegs + 1) + j, b0 = a0 + radialSegs + 1
        idx.push(a0, a0 + 1, b0, a0 + 1, b0 + 1, b0)
      }
    }
  }
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(posArr, 3))
  g.setAttribute('uv', new THREE.Float32BufferAttribute(new Array((posArr.length / 3) * 2).fill(0), 2))
  g.setIndex(idx)
  g.computeVertexNormals()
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
  const shaft = new THREE.CylinderGeometry(Math.max(0.35, thick * 0.2), Math.max(0.42, thick * 0.28), len * 0.96, 8)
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

/** Shared leg frame for one side (s = +1 left, -1 right): where the
 *  feathered thigh sits, where the foot lands, and where the green
 *  leg band goes. Legs drop almost straight down (feet at y ±11,
 *  not splayed), with a slight fore/aft stagger for balance. */
function craneLegFrame(s: number) {
  const fx = (s > 0 ? 2 : -2) + CRANE_LEG_DX
  return {
    fx,
    thighTop: new THREE.Vector3(fx - 1, s * 7, 71),
    thighBase: new THREE.Vector3(fx - 0.5, s * 8.5, 57),
    foot: new THREE.Vector3(fx + 1, s * 11, 4.5),
    band: new THREE.Vector3(fx + 0.8, s * 11, 10),
  }
}

function makeCraneBody(): THREE.BufferGeometry {
  // WHITE parts: body, head, white nape stripe, body covert shingles,
  // the feathered thighs, and the wings' white flight feathers
  // (primaries) + covert rows.
  const parts: THREE.BufferGeometry[] = []
  parts.push(ellipsoid(30, 16.5, 18, 0, 0, 78, 7)) // body, breast down 7°
  parts.push(ellipsoid(9.5, 6, 6.5, 37, 0, 143.4, 10)) // head, top at z=150
  // Feathered thighs (white, like the real bird): short, thicker
  // segments that leave the belly fluff and hand over to the bare
  // scaled leg in the black part. Same leg frame as the legs part.
  for (const s of [1, -1]) {
    const f = craneLegFrame(s)
    parts.push(limb(f.thighTop.x, f.thighTop.y, f.thighTop.z, f.thighBase.x, f.thighBase.y, f.thighBase.z, 4.4, 3.3))
  }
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
  // Wing secondaries (inner flight feathers, black). The primary
  // tips are GREEN now and live in the green-accent part.
  for (const s of [1, -1]) {
    const A = new THREE.Vector3(7, s * 11, 91), B = new THREE.Vector3(-13, s * 40, 103)
    for (let i = 0; i <= 3; i++) {
      const t = i / 8
      const base = A.clone().lerp(B, t)
      parts.push(featherAt(20 + t * 14, 6.2, 1.7, base.x, base.y, base.z, s * (158 - 20 * t), -(9 + 5 * t), s * 14))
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
  const g = new THREE.CylinderGeometry(0.3, r, len, 12, 6)
  g.translate(0, len / 2, 0)
  const pos = g.attributes.position
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i)
    const t = y / len
    const ang = Math.atan2(z, x)
    const groove = 1 - 0.17 * Math.pow(Math.max(0, Math.cos(3 * ang)), 6) * Math.sin(Math.PI * Math.min(1, t * 1.25))
    pos.setXYZ(i, x * groove, y, z * groove - t * t * len * 0.16)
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
    plate.scale(1.55, 1.75, 0.7)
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
    plate.scale(1.5, 1.6, 0.7)
    plate.translate(p.x, p.y, p.z + r * 0.8)
    parts.push(plate)
  }
  const clawLen = 4.2
  const clawDir = dir.clone(); clawDir.z = Math.min(clawDir.z, -0.12); clawDir.normalize()
  parts.push(aimGeo(clawGeo(clawLen, r * 0.62), to.clone(), to.clone().addScaledVector(clawDir, clawLen)))
}

// Whole-leg fore/aft shift, tuned on the real mesh: at -5 mm the
// centre of mass (-5.4, 0, 82.8) projects within ~1 mm of the toe
// polygon's centre, with ~16+ mm to the closest edge (~11° tip margin).
const CRANE_LEG_DX = -5

function makeCraneLegs(): THREE.BufferGeometry {
  // BLACK bare legs: one smooth profiled tube per leg — feathered
  // thigh (white part) -> tibiotarsus -> ankle -> long tarsus -> foot.
  // The ankle (intertarsal joint, the backward-bending "knee" of a
  // crane) is an elongated radius swell in the tube profile, NOT a
  // sphere. Legs drop nearly straight down; scute scales run down the
  // front of both bare segments; the foot is three forward toes with
  // grooved claws plus a small raised hallux.
  const parts: THREE.BufferGeometry[] = []
  for (const s of [1, -1]) {
    const f = craneLegFrame(s)
    // The tibiotarsus slants down-FORWARD out of the thigh, then the
    // ankle (intertarsal joint) juts BACKWARD — the visible rearward
    // kink every crane leg has — and the long tarsus drops from the
    // ankle down-forward to the foot. The kink is in the path itself,
    // with only a gentle elongated radius swell at the joint.
    const path = [
      new THREE.Vector3(f.fx - 0.5, s * 8.5, 60),
      new THREE.Vector3(f.fx - 1.6, s * 9.5, 47),
      new THREE.Vector3(f.fx - 3.0, s * 10, 36),
      new THREE.Vector3(f.fx - 3.4, s * 10.5, 30), // ankle: rearward kink + gentle swell (radius 3.35 below)
      new THREE.Vector3(f.fx - 1.6, s * 11, 22),
      new THREE.Vector3(f.fx + 0.2, s * 11, 12),
      f.foot.clone(),
    ]
    parts.push(profiledLimb(path, [3.0, 2.65, 2.8, 3.35, 2.55, 2.4, 2.75]))
    legScales(path[0], path[3], 2.85, parts)
    legScales(path[3], path[6], 2.5, parts)
    // Foot pad where the toes meet, then the toes themselves.
    parts.push(ellipsoid(5.2, 4.4, 1.8, f.foot.x, s * 11, 2.3))
    const base = new THREE.Vector3(f.foot.x, s * 11, 3.4)
    craneToe(base, new THREE.Vector3(f.foot.x + 21, s * 11, 1.55), 1.5, parts) // middle toe
    craneToe(base, new THREE.Vector3(f.foot.x + 15.5, s * 11 - s * 10, 1.55), 1.35, parts) // inner toe
    craneToe(base, new THREE.Vector3(f.foot.x + 15.5, s * 11 + s * 10, 1.55), 1.35, parts) // outer toe
    craneToe(base, new THREE.Vector3(f.foot.x - 9, s * 11, 2.6), 1.15, parts) // back toe: small, elevated hallux (does not touch the ground)
  }
  return craneFinish(merged(parts))
}

function makeCraneBeak(): THREE.BufferGeometry {
  // The bill as ONE lofted surface (black — nothing green on the
  // head): deep and narrow at the base, tapering to a fine point,
  // with a gentle downward curve and the culmen ridge raised into
  // the loft itself. No base cone + separate tip + box ridge, so
  // there are no seams to look broken. Pitched 18° down at the head;
  // the preset's supports cover the underside.
  const bill = loftedBill([
    [0, 0, 2.4, 2.9],
    [5, -0.4, 2.0, 2.5],
    [10, -1.1, 1.55, 1.95],
    [15, -2.1, 1.05, 1.4],
    [17.5, -2.7, 0.72, 0.98],
    [19.5, -3.3, 0.45, 0.62],
  ])
  bill.rotateY(18 * DEG) // + pitch = tip dips down
  bill.translate(43.5, 0, 142.5) // base embedded in the head front
  return craneFinish(bill)
}

/** Flexi Dino (~109 mm): UNIQUE biped design — an articulated spine
 *  of 12 closed torus links (R 4.0, tube 1.2, x-stretch 1.25, pitch
 *  8.0. Clearance math (verified by measurement): the binding
 *  crossing is a flat link's right spine point vs the standing
 *  link's bottom spine point, both at z = tube: clearance =
 *  P - SX*R - 2*T = 8.0 - 5.0 - 2.4 = 0.60 mm. (At pitch 6.8 that
 *  was -0.4 mm — the links interpenetrated and fused.) Every link touches the bed (flat links
 *  centre z = tube; standing "wheel" links centre z = R + tube).
 *  Chunky pelvis and chest segments flare from their wheel tops,
 *  dorsal plates swallow their wheel tops, hind legs with feet and
 *  toes stand on the bed, tiny arms, big head with jaw and teeth bumps
 *  welded to the last link, tapering tail welded to the first.
 *  Agent-verified single component, nothing floating, no supports. */
function makeFlexiDino(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = []
  const R = 4.0, TUBE = 1.2, SX = 1.25, P = 8.0, N = 12
  const linkX = (i: number) => i * P
  for (let i = 0; i < N; i++) {
    const link = new THREE.TorusGeometry(R, TUBE, 14, 40)
    link.scale(SX, 1, 1)
    if (i % 2 === 0) { link.rotateX(Math.PI / 2); link.translate(linkX(i), 0, R + TUBE) } // standing wheel, bottom on bed
    else link.translate(linkX(i), 0, TUBE) // flat, underside on bed
    parts.push(link)
  }
  const px = linkX(4) // pelvis over standing link 4
  parts.push(ellipsoid(1.5, 1.5, 2.0, px, 0, 8.5))
  parts.push(ellipsoid(3.2, 2.8, 2.8, px, 0, 10.5))
  parts.push(ellipsoid(4.5, 4.0, 3.0, px, 0, 12.5))
  const cx = linkX(8) // chest over standing link 8
  parts.push(ellipsoid(1.5, 1.5, 2.0, cx, 0, 8.5))
  parts.push(ellipsoid(2.8, 2.5, 2.5, cx, 0, 10.2))
  parts.push(ellipsoid(3.4, 3.0, 2.6, cx, 0, 11.8))
  for (const i of [0, 2, 6, 10]) { // dorsal plates swallowing their wheel tops + spike tips
    parts.push(ellipsoid(1.8, 1.3, 4.5, linkX(i), 0, 11.5))
    const spike = new THREE.CylinderGeometry(0.05, 0.9, 2.2, 10)
    spike.translate(linkX(i), 0, 16.6)
    parts.push(spike)
  }
  for (const s of [1, -1]) { // chunky hind legs, feet and toes on the bed
    parts.push(limb(px, s * 2.0, 9.5, px + 1.0, s * 7.2, 3.5, 2.4, 1.8))
    parts.push(limb(px + 1.0, s * 7.2, 3.5, px + 1.8, s * 8.0, 1.5, 1.8, 1.3))
    parts.push(ellipsoid(3.4, 2.3, 1.3, px + 3.3, s * 8.0, 1.3))
    for (const t of [-1.6, 0, 1.6]) parts.push(ball(0.85, px + 7.0, s * 8.0 + t, 0.85))
    parts.push(limb(cx + 1.0, s * 2.2, 10.5, cx + 2.6, s * 3.0, 7.8, 0.9, 0.7)) // tiny arms
    parts.push(ball(1.0, cx + 2.8, s * 3.0, 7.5))
  }
  parts.push(ellipsoid(7.5, 5.5, 4.5, 92.7, 0, 4.5)) // big skull, chin on the bed, welded to last link
  const snout = new THREE.CylinderGeometry(1.6, 2.6, 7, 16)
  snout.rotateZ(-Math.PI / 2); snout.rotateY(8 * Math.PI / 180); snout.translate(100.7, 0, 5.5)
  parts.push(snout)
  parts.push(ellipsoid(4.5, 2.8, 1.4, 99.7, 0, 1.4)) // lower jaw on the bed
  for (const s of [1, -1]) {
    for (const tx of [100.7, 102.3, 103.9]) parts.push(ball(0.6, tx, s * 1.3, 4.5)) // upper teeth
    for (const tx of [101.5, 103.1]) parts.push(ball(0.6, tx, s * 1.3, 2.6)) // lower teeth
    parts.push(ball(1.1, 94.7, s * 3.9, 7.0)) // eyes
    const brow = new THREE.CylinderGeometry(0.05, 0.8, 2.0, 8)
    brow.translate(93.7, s * 2.2, 9.5)
    parts.push(brow)
  }
  parts.push(limb(2, 0, 8, -9, 0, 3.5, 2.0, 1.3)) // tapering tail welded to the first segment
  parts.push(limb(-8, 0, 3.8, -16, 0, 1.0, 1.3, 0.5))
  parts.push(ball(0.9, -16.3, 0, 0.9))
  return finish(merged(parts))
}

/** Small closed ring link for the flexi toys' appendage chains
 *  (turtle flippers/neck, frog knees, dragon wings): centreline R 4,
 *  tube 1.6, chained at 3.8 mm pitch = 0.6 mm surface clearance. */
function flexiRing(plane: 'XY' | 'YZ' | 'XZ', x: number, y: number, z: number): THREE.BufferGeometry {
  const g = new THREE.TorusGeometry(4, 1.6, 16, 28)
  if (plane === 'YZ') g.rotateY(Math.PI / 2)
  else if (plane === 'XZ') g.rotateX(Math.PI / 2)
  g.translate(x, y, z)
  return g
}

/** Flexi Dragon (~62 mm): UNIQUE mechanism — a triangular-ZIGZAG
 *  serpentine spine of 8 closed torus links (R 2.6, tube 1.0, edges
 *  alternating 0°/100°; flat links centre z = tube, standing links
 *  centre z = R + tube, every link on the bed; same-plane gap 0.64,
 *  adjacent ~0.66 — a straight alternating row cannot satisfy both,
 *  the zigzag can). Shingle segments weld 1.2 mm over the standing
 *  links, spine spikes sunk 1.3 mm, ARTICULATED WINGS: 3 flattened
 *  feathers per side chained by 2 captive collar rings (hole 1.75,
 *  neck 1.15, clearance 0.60, stop bulbs prevent escape), horned head
 *  welded to the last link, legs with toe balls sunk into feet on the
 *  bed, finned tail welded to the first link. Agent-verified single
 *  component, nothing floating, no supports. */
function makeFlexiDragon(): THREE.BufferGeometry {
  const T = 1.0, R = 2.6, L = 6.1, BETA = 100 * Math.PI / 180, NLINK = 8, OX = 16, OY = 6
  const TANG = BETA / 2, D2 = 2 * L * Math.cos(BETA / 2)
  const SEG_RX = (D2 - 0.6) / 2, SEG_RY = 2.6, SEG_RZ = 2.2, SEG_CZ = 8.2, SEG_TOP = 10.4
  const WR = 2.75, WT = 1.0, WNECK = (WR - WT) - 0.6, WZ = WR + WT
  const parts: THREE.BufferGeometry[] = []
  const ell = (rx: number, ry: number, rz: number, x: number, y: number, z: number, rotZ = 0) => {
    const g = new THREE.SphereGeometry(1, 28, 20); g.scale(rx, ry, rz); if (rotZ) g.rotateZ(rotZ); g.translate(x, y, z); return g
  }
  const capLimb = (ax: number, ay: number, az: number, bx: number, by: number, bz: number, ra: number, rb: number) => {
    const a = new THREE.Vector3(ax, ay, az), b = new THREE.Vector3(bx, by, bz), dir = b.clone().sub(a), len = dir.length()
    const cyl = new THREE.CylinderGeometry(rb, ra, len, 16, 1)
    cyl.translate(0, len / 2, 0)
    cyl.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize()))
    cyl.translate(ax, ay, az)
    return merged([cyl, ball(ra, ax, ay, az), ball(rb, bx, by, bz)])
  }
  const stationPos = (i: number): [number, number] => {
    let x = OX, y = OY
    for (let k = 0; k < i; k++) { const d = k % 2 === 0 ? 0 : BETA; x += L * Math.cos(d); y += L * Math.sin(d) }
    return [x, y]
  }
  for (let i = 0; i < NLINK; i++) { // zigzag spine links, all on the bed
    const [x, y] = stationPos(i)
    const g = new THREE.TorusGeometry(R, T, 14, 36)
    if (i % 2 === 0) { g.translate(x, y, T) } else { g.rotateX(Math.PI / 2); g.rotateZ(TANG); g.translate(x, y, R + T) }
    parts.push(g)
  }
  for (let i = 1; i < NLINK; i += 2) { // shingle segments + spikes on standing links
    const [x, y] = stationPos(i)
    parts.push(ell(SEG_RX, SEG_RY, SEG_RZ, x, y, SEG_CZ, TANG))
    const spike = new THREE.ConeGeometry(0.95, 3.6, 14)
    spike.rotateX(Math.PI / 2); spike.translate(x, y, SEG_TOP - 1.3 + 1.8)
    parts.push(spike)
  }
  const buildWing = (segX: number, segY: number, psi: number) => {
    const ux = Math.cos(psi), uy = Math.sin(psi)
    const at = (s: number): [number, number] => [segX + ux * s, segY + uy * s]
    const [shx, shy] = at(-1.0), [fbx, fby] = at(4.5)
    parts.push(capLimb(shx, shy, 8.0, fbx, fby, WZ, 1.8, 1.8)) // shoulder
    const rot = psi - Math.PI / 2
    const [f1x, f1y] = at(8.0), [f2x, f2y] = at(23.1), [f3x, f3y] = at(36.1)
    parts.push(ell(2.4, 5.5, 0.95, f1x, f1y, WZ, rot))
    parts.push(ell(2.2, 5.0, 0.9, f2x, f2y, WZ, rot))
    parts.push(ell(2.0, 4.2, 0.85, f3x, f3y, WZ, rot))
    for (const [j, bulbR, ballR] of [[16.8, 2.3, 2.1], [30.6, 2.2, 2.0]] as Array<[number, number, number]>) {
      const [jx, jy] = at(j), [pbx, pby] = at(j - 2.9), [nbx, nby] = at(j + 2.9)
      parts.push(ball(bulbR, pbx, pby, WZ)) // stop bulb (captive)
      parts.push(ball(ballR, nbx, nby, WZ)) // stop ball (captive)
      parts.push(capLimb(pbx, pby, WZ, nbx, nby, WZ, WNECK, WNECK)) // neck through the ring
      const ring = new THREE.TorusGeometry(WR, WT, 12, 30)
      ring.rotateX(Math.PI / 2); ring.rotateZ(psi + Math.PI / 2); ring.translate(jx, jy, WZ)
      parts.push(ring)
    }
  }
  const [wx, wy] = stationPos(3)
  buildWing(wx, wy, TANG + Math.PI / 2)
  buildWing(wx, wy, TANG - Math.PI / 2)
  const buildLeg = (segX: number, segY: number, side: 1 | -1) => {
    const tx = Math.cos(TANG), ty = Math.sin(TANG), px = -ty * side, py = tx * side
    const hip: [number, number, number] = [segX + px * 1.5, segY + py * 1.5, 7.0]
    const knee: [number, number, number] = [segX + px * 5.0 + tx * 1.0, segY + py * 5.0 + ty * 1.0, 3.0]
    const foot: [number, number, number] = [segX + px * 7.4 + tx * 2.2, segY + py * 7.4 + ty * 2.2, 0.9]
    parts.push(capLimb(hip[0], hip[1], hip[2], knee[0], knee[1], knee[2], 1.4, 1.3))
    parts.push(ball(1.5, knee[0], knee[1], knee[2]))
    parts.push(capLimb(knee[0], knee[1], knee[2], foot[0], foot[1], foot[2] + 0.35, 1.1, 1.0))
    parts.push(ell(2.0, 2.6, 0.9, foot[0], foot[1], foot[2], TANG - Math.PI / 2))
    for (let k = -1; k <= 1; k++) parts.push(ball(1.2, foot[0] + tx * 1.7 + px * k * 1.2, foot[1] + ty * 1.7 + py * k * 1.2, 1.2))
  }
  const [r1x, r1y] = stationPos(1), [f5x, f5y] = stationPos(5)
  buildLeg(r1x, r1y, 1); buildLeg(r1x, r1y, -1); buildLeg(f5x, f5y, 1); buildLeg(f5x, f5y, -1)
  const [lx, ly] = stationPos(NLINK - 1) // horned head welded to the last link
  const skull: [number, number, number] = [lx + 3.2, ly, 6.8]
  parts.push(ell(4.5, 3.4, 2.7, skull[0], skull[1], skull[2]))
  parts.push(ell(2.8, 2.3, 1.9, skull[0] + 4.4, skull[1], 6.0))
  for (const sd of [1, -1]) {
    parts.push(ball(1.2, skull[0] + 1.5, skull[1] + sd * 2.0, 8.6))
    const horn = new THREE.ConeGeometry(1.0, 4.2, 12)
    horn.rotateX(Math.PI / 2); horn.rotateY(-0.55); horn.translate(skull[0] - 1.8, skull[1] + sd * 1.6, 8.7)
    parts.push(horn)
    const frill = new THREE.ConeGeometry(1.3, 3.0, 12)
    frill.scale(1, 1, 0.55)
    if (sd > 0) frill.rotateX(-0.35); else { frill.rotateZ(Math.PI); frill.rotateX(0.35) }
    frill.translate(skull[0] - 0.5, skull[1] + sd * 3.8, 7.0)
    parts.push(frill)
  }
  const [x0, y0] = stationPos(0) // finned tail welded to the first link
  parts.push(capLimb(x0 + 2.5, y0, 2.4, x0 - 8.0, y0, 1.6, 2.3, 1.5))
  parts.push(capLimb(x0 - 7.0, y0, 1.6, x0 - 16.0, y0, 0.9, 1.5, 0.4))
  parts.push(ell(3.2, 0.75, 2.4, x0 - 6.5, y0, 3.4))
  parts.push(ell(2.0, 0.6, 1.6, x0 - 11.0, y0, 2.6))
  return finish(merged(parts))
}

/** Flexi Snake (~145 mm): UNIQUE mechanism — NO chain spine. Six
 *  flattened shingle segments (18 x 16 x 8 mm, bellies 0.15 mm off the
 *  bed, 0.6 mm surface gap between neighbours so they never fuse)
 *  articulate over hidden flat pin rings: each pin sits under a joint,
 *  welded ~1.3 mm into the REAR segment's belly, while the front
 *  segment's lip rides over it with ~0.7 mm clearance — the joint can
 *  yaw and pitch a little but cannot pull apart. Wide flat head with
 *  sunk eyes and a forked tongue on the bed; pointed tail welded into
 *  the first segment. One colour, no supports, nothing floating. */
function makeFlexiSnake(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = []
  const RX = 9, RY = 8, RZ = 4, CZ = RZ + 0.15, PITCH = RX * 2 + 0.6, N = 6
  for (let i = 0; i < N; i++) parts.push(ellipsoid(RX, RY, RZ, i * PITCH, 0, CZ))
  for (let i = 0; i < N - 1; i++) {
    const pin = new THREE.TorusGeometry(3.4, 1.2, 14, 28)
    pin.translate((i * PITCH + (i + 1) * PITCH) / 2 - 3.5, 0, 1.2) // welded to rear segment only; front lip rides over it
    parts.push(pin)
  }
  const headCX = (N - 1) * PITCH + RX + 6
  parts.push(ellipsoid(11, 12, 3, headCX, 0, 3.15)) // wide flat head, welded to last segment
  parts.push(ball(2.2, headCX - 2, 5, 5.8)) // eyes, sunk into the head
  parts.push(ball(2.2, headCX - 2, -5, 5.8))
  for (const s of [1, -1]) { // forked tongue, prongs resting on the bed, bases inside the head
    const prong = new THREE.BoxGeometry(10, 1.6, 1.6)
    prong.rotateZ(s * 0.21)
    prong.translate(headCX + 7.5 + 4.9, s * (1.2 + 1.0), 0.8)
    parts.push(prong)
  }
  const tail = new THREE.CylinderGeometry(0.05, 3.2, 18.4, 20) // pointed tail from inside segment 0 down to the bed
  tail.translate(0, 9.2, 0)
  const dir = new THREE.Vector3(-18, 0, -3.7).normalize()
  tail.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir))
  tail.translate(-2, 0, 4.0)
  parts.push(tail)
  return finish(merged(parts))
}

/** Flexi Lizard (~144 mm): UNIQUE design — a LOW flat body of 9
 *  concentric captive link pairs (a flat torus + a standing torus
 *  sharing one centre, every link on the bed; within-pair clearance
 *  0.60 mm), welded into ONE rigid low body by slugs between pairs
 *  (measured: at this size the pairs cannot thread into a spine
 *  chain, so the spine is rigid and the flex lives in the legs —
 *  each leg is
 *  a thigh bulb + thin neck through a captive closed knee ring
 *  (0.55-0.60 mm clearances) with the shin welded to the ring, feet on
 *  the bed with toes sunk in. Blunt head welded to the last pair,
 *  upright crest spikes sunk 1.6 mm into the loop tops, 3-segment
 *  tapering tail. Agent-verified single component, nothing floating. */
function makeFlexiLizard(): THREE.BufferGeometry {
  const T = 1.0, R_F = 2.8, SX_F = 1.6, R_S = 1.56, P = 12.78, N_PAIRS = 9
  const R_K = 1.9, T_K = 0.8
  const parts: THREE.BufferGeometry[] = []
  const xf = (g: THREE.BufferGeometry, s: [number, number, number] | null, q: THREE.Quaternion | null, t: [number, number, number]) => {
    const m = new THREE.Matrix4().compose(new THREE.Vector3(...t), q ?? new THREE.Quaternion(), new THREE.Vector3(...(s ?? [1, 1, 1])))
    const c = g.clone(); c.applyMatrix4(m); return c
  }
  const qTo = (a: THREE.Vector3, b: THREE.Vector3) => new THREE.Quaternion().setFromUnitVectors(a.clone().normalize(), b.clone().normalize())
  const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z)
  for (let i = 0; i < N_PAIRS; i++) { // captive link pairs, both on the bed
    parts.push(xf(new THREE.TorusGeometry(R_F, T, 14, 40), [SX_F, 1, 1], null, [i * P, 0, T]))
    parts.push(xf(new THREE.TorusGeometry(R_S, T, 12, 32), null, new THREE.Quaternion().setFromEuler(new THREE.Euler(Math.PI / 2, 0, 0)), [i * P, 0, R_S + T]))
  }
  const buildLeg = (xp: number, side: 1 | -1, front: boolean) => {
    const H = V(xp, side * 2.6, 1.6), K = V(xp + (front ? 0.8 : -0.8), side * 6.6, 3.0), F = V(xp + (front ? 3.2 : -3.2), side * 11.0, 0.8)
    const t1 = K.clone().sub(H).normalize(), toF = F.clone().sub(K)
    const bulbC = K.clone().addScaledVector(t1, -(1.0 + 3.2))
    parts.push(xf(new THREE.SphereGeometry(1, 20, 14), [3.2, 1.35, 1.35], qTo(V(1, 0, 0), t1), [bulbC.x, bulbC.y, bulbC.z])) // thigh bulb
    const tipT = K.clone().addScaledVector(t1, 1.6)
    const neckC = tipT.clone().addScaledVector(t1, -1.75)
    parts.push(xf(new THREE.CapsuleGeometry(0.5, 2.5, 4, 10), null, qTo(V(0, 1, 0), t1), [neckC.x, neckC.y, neckC.z])) // neck through the ring (0.6 clear)
    parts.push(xf(new THREE.SphereGeometry(1.15, 14, 10), null, null, [tipT.x, tipT.y, tipT.z])) // tip ball traps the ring
    parts.push(xf(new THREE.TorusGeometry(R_K, T_K, 12, 28), null, qTo(V(0, 0, 1), t1), [K.x, K.y, K.z])) // captive knee ring
    const e = toF.clone().addScaledVector(t1, -toF.dot(t1)).normalize()
    const blobC = K.clone().addScaledVector(e, R_K)
    parts.push(xf(new THREE.SphereGeometry(1.0, 14, 10), null, null, [blobC.x, blobC.y, blobC.z])) // weld blob: shin fused to ring
    const w = blobC.clone().sub(F).normalize()
    const shinC = blobC.clone().addScaledVector(w, -(2.6 - 0.5))
    parts.push(xf(new THREE.SphereGeometry(1, 18, 12), [2.6, 1.25, 1.1], qTo(V(1, 0, 0), w), [shinC.x, shinC.y, shinC.z])) // shin
    parts.push(xf(new THREE.SphereGeometry(1, 18, 12), [2.4, 1.7, 0.8], null, [F.x, F.y, F.z])) // foot on the bed
    for (let ti = -1; ti <= 1; ti++) parts.push(xf(new THREE.ConeGeometry(0.55, 2.4, 10), null, new THREE.Quaternion().setFromEuler(new THREE.Euler(0, 0, -Math.PI / 2)), [F.x + 2.0, F.y + ti * 0.8, 0.55])) // toes sunk into foot
  }
  for (let i = 0; i < N_PAIRS - 1; i++) parts.push(box(7, 4.6, 2.4, (i + 0.5) * P, 0, 1.7)) // weld slugs: pairs + slugs = one rigid low body
  buildLeg(2 * P, 1, true); buildLeg(2 * P, -1, true); buildLeg(6 * P, 1, false); buildLeg(6 * P, -1, false)
  const xLast = (N_PAIRS - 1) * P
  parts.push(xf(new THREE.SphereGeometry(1, 24, 16), [4.6, 3.4, 2.0], null, [xLast + 6.4, 0, 2.0])) // blunt head
  for (const s of [1, -1]) parts.push(xf(new THREE.SphereGeometry(0.95, 14, 10), null, null, [xLast + 7.3, s * 1.6, 3.5])) // eyes
  const topZ = 2 * (R_S + T)
  for (let i = 0; i < N_PAIRS; i++) parts.push(xf(new THREE.ConeGeometry(0.8, 3.4, 12), null, new THREE.Quaternion().setFromEuler(new THREE.Euler(Math.PI / 2, 0, 0)), [i * P, 0, topZ - 1.6 + 1.7])) // crest spikes sunk into loop tops
  const tailSegs: Array<[number, number, number, number, number]> = [[3, -9, 2.0, 1.5, 2.0], [-7, -19, 1.5, 1.0, 1.5], [-17, -31, 0.9, 0.12, 0.9]]
  for (const [x0, x1, r0, r1, z] of tailSegs) parts.push(xf(new THREE.CylinderGeometry(r1, r0, Math.abs(x1 - x0), 14), null, new THREE.Quaternion().setFromEuler(new THREE.Euler(0, 0, Math.PI / 2)), [(x0 + x1) / 2, 0, z]))
  return finish(merged(parts))
}

/** Flexi Shark (~112 mm): UNIQUE mechanism — side-to-side swimming
 *  flex. Seven tall narrow vertebrae (taller than wide) joined by
 *  vertical-pin hinges that yaw laterally but barely pitch: each hinge
 *  is 3 flat closed torus eyes stacked with a captured vertical pin
 *  (bottom+top eyes bridged to the front segment, middle eye to the
 *  rear; clearances 0.5-0.6 mm, bottom eye and pin foot on the bed).
 *  Head welded 4.25 mm onto vertebra 0, dorsal fin root sunk 2.8 mm,
 *  pectoral roots sunk ~1.7 mm, forked tail welded to the last
 *  vertebra. Agent-verified single component, nothing floating. */
function makeFlexiShark(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = []
  const SEG_PITCH = 11.0, NECK_L = 4.0, DORSAL_L = 10.5, EYE_R = 2.0, EYE_TUBE = 0.9, PIN_R = 0.6
  const flatEye = (x: number, z: number) => { const g = new THREE.TorusGeometry(EYE_R, EYE_TUBE, 12, 24); g.translate(x, 0, z); return g }
  const pin = (x: number) => { const g = new THREE.CylinderGeometry(PIN_R, PIN_R, 6.4, 12); g.rotateX(Math.PI / 2); g.translate(x, 0, 3.2); return g }
  const pinCap = (x: number) => { const g = new THREE.CylinderGeometry(1.7, 1.7, 0.8, 16); g.rotateX(Math.PI / 2); g.translate(x, 0, 7.3); return g }
  parts.push(ellipsoid(13, 8, 9.5, 13, 0, 9.5)) // head, bottom on the bed
  const segX: number[] = []
  for (let i = 0; i < 7; i++) {
    const x = 27 + SEG_PITCH * i
    segX.push(x)
    const W = 13 - (i * 7) / 6, H = 22 - (i * 10) / 6
    parts.push(ellipsoid(DORSAL_L / 2, W / 2, (H - 6) / 2, x, 0, (H + 6) / 2)) // dorsal capsule, z 6..H
    parts.push(box(NECK_L, 5.0, 8.0, x, 0, 4.0)) // neck, z 0..8, welded into dorsal
  }
  for (let g = 0; g < 6; g++) { // lateral pin hinges
    const xg = segX[g] + SEG_PITCH / 2
    parts.push(flatEye(xg, 0.9)); parts.push(flatEye(xg, 3.2)); parts.push(flatEye(xg, 5.5))
    parts.push(box(3.0, 1.6, 1.2, xg - 3.5, 0, 0.9)); parts.push(box(3.0, 1.6, 1.2, xg - 3.5, 0, 5.5)); parts.push(box(3.0, 1.6, 1.2, xg + 3.5, 0, 3.2))
    parts.push(pin(xg)); parts.push(pinCap(xg))
  }
  parts.push(ball(1.6, 11, 6.8, 12)); parts.push(ball(1.6, 11, -6.8, 12)) // eyes sunk into head
  for (const [gx, gy] of [[17, 7.3], [19, 6.8], [21, 6.0]] as Array<[number, number]>) { // gill bars, ends sunk in head
    parts.push(box(0.8, 1.2, 6, gx, gy, 8)); parts.push(box(0.8, 1.2, 6, gx, -gy, 8))
  }
  { const fin = new THREE.ConeGeometry(4, 13, 4); fin.rotateX(Math.PI / 2); fin.scale(1, 0.25, 1); fin.rotateY((15 * Math.PI) / 180); fin.translate(60.5, 0, 20.5); parts.push(fin) } // dorsal fin
  for (const s of [1, -1]) { const fin = new THREE.BoxGeometry(5, 8, 1.6); fin.rotateX((-s * 26 * Math.PI) / 180); fin.translate(20, s * 7, 2.5); parts.push(fin) } // pectoral fins, tips to bed
  parts.push(box(11, 4.4, 10, 98.5, 0, 5)) // tail peduncle welded into vertebra 6
  { const lobe = new THREE.ConeGeometry(5.5, 24, 4); lobe.rotateX(Math.PI / 2); lobe.scale(1, 0.3, 1); lobe.rotateY((30 * Math.PI) / 180); lobe.translate(106, 0, 17); parts.push(lobe) } // upper tail lobe
  { const lobe = new THREE.ConeGeometry(3.5, 10, 4); lobe.rotateX(-Math.PI / 2); lobe.scale(1, 0.35, 1); lobe.rotateY((-25 * Math.PI) / 180); lobe.translate(102, 0, 5); parts.push(lobe) } // lower tail lobe
  return finish(merged(parts))
}

/** Flexi Stegosaurus (~53 mm long): UNIQUE design — a LOW WIDE
 *  four-legged stance. A short chain of 8 closed torus links (R 4.5,
 *  tube 1.7, pitch 4.0 along Y, alternating vertical XZ/YZ planes,
 *  every link bottom on the bed; adjacent tube gap 0.6 mm) is carried
 *  low beside 4 chunky column legs (welded 2.5 mm into the link
 *  tubes) with wide foot pads on the bed. Two staggered rows of big
 *  back plates (roots sunk 3.0 mm), a small low head with its belly
 *  on the bed welded to the front link, and a tail with 4 spikes
 *  sunk into it. Agent-verified single component, nothing floating,
 *  one colour, no supports. */
function makeFlexiStego(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = []
  const R = 4.5, TUBE = 1.7, PITCH = 4.0, ZC = R + TUBE, NLINK = 8, BODY_TOP = 2 * (R + TUBE)
  for (let i = 0; i < NLINK; i++) { // body chain along Y, every link on the bed
    const g = new THREE.TorusGeometry(R, TUBE, 16, 32)
    if (i % 2 === 0) g.rotateX(Math.PI / 2); else g.rotateY(Math.PI / 2)
    g.translate(0, i * PITCH, ZC)
    parts.push(g)
  }
  for (const yl of [2 * PITCH, 6 * PITCH]) { // 4 column legs + foot pads
    for (const s of [1, -1]) {
      parts.push(box(5.5, 5, 7, s * 7, yl, 3.5))
      parts.push(box(8, 8, 1.5, s * 7, yl, 0.75))
    }
  }
  for (const py of [2, 10, 18, 26]) parts.push(ellipsoid(0.9, 3, 5, -2.2, py, BODY_TOP - 3.0 + 5)) // back plates row 1
  for (const py of [6, 14, 22]) parts.push(ellipsoid(0.9, 3, 5, 2.2, py, BODY_TOP - 3.0 + 5)) // back plates row 2
  const headY = 7 * PITCH + 5 // small low head, belly on the bed
  parts.push(ellipsoid(4, 5, 3.5, 0, headY, 3.5))
  parts.push(ellipsoid(2, 2, 2, 0, headY + 4, 3))
  parts.push(ball(1.6, -2, headY + 2, 6))
  parts.push(ball(1.6, 2, headY + 2, 6))
  const tailBase = new THREE.Vector3(0, 5, 6.2), tailTip = new THREE.Vector3(0, -14, 0.8) // tapered tail
  const tailDir = tailTip.clone().sub(tailBase), tailLen = tailDir.length()
  const tail = new THREE.CylinderGeometry(0.08, 4.5, tailLen, 20, 1)
  tail.translate(0, tailLen / 2, 0)
  tail.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), tailDir.clone().normalize()))
  tail.translate(tailBase.x, tailBase.y, tailBase.z)
  parts.push(tail)
  for (const [s, r, h, tilt] of [[0.1, 1.6, 6, -20], [0.28, 1.5, 5.5, -20], [0.46, 1.3, 5, -25], [0.64, 1.1, 4.5, -25]] as Array<[number, number, number, number]>) { // 4 tail spikes, bases sunk
    const spike = new THREE.ConeGeometry(r, h, 16)
    spike.translate(0, h / 2 - 1.5, 0)
    spike.rotateX((tilt * Math.PI) / 180)
    spike.translate(0, tailBase.y + (tailTip.y - tailBase.y) * s, tailBase.z + (tailTip.z - tailBase.z) * s)
    parts.push(spike)
  }
  return finish(merged(parts))
}

/** Flexi Axolotl (~140 mm): UNIQUE mechanism — a short chain of 6
 *  closed torus links (R 5, tube 1.6, x-stretch 1.25, pitch 10.1;
 *  binding clearance P - SX*R - 2T = 0.65 mm — an earlier R9/tube5
 *  version could not physically thread: its 8 mm hole was smaller
 *  than its 10 mm tube, so the links interpenetrated and fused).
 *  Every link touches the bed. A HUGE wide flat head (60 mm, ~43% of
 *  the length) welded onto the last link, 3 gill stalks per side
 *  welded into the head with feather fronds overlapping the stalk
 *  ends, a big vertical tail paddle strut-welded to the first link,
 *  and 4 tiny legs with feet and toes on the bed. One colour, no
 *  supports, nothing floating. */
function makeFlexiAxolotl(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = []
  const R = 5, T = 1.6, PITCH = 10.1
  for (let i = 0; i < 6; i++) {
    const link = new THREE.TorusGeometry(R, T, 18, 40)
    link.scale(1.25, 1, 1)
    if (i % 2 === 1) { link.rotateX(Math.PI / 2); link.translate(i * PITCH, 0, R + T) }
    else link.translate(i * PITCH, 0, T)
    parts.push(link)
  }
  parts.push(ellipsoid(30, 23, 5, 70.5, 0, 5)) // huge head, bottom on the bed, welded onto last link
  for (const s of [1, -1]) parts.push(ball(3, 82, 10 * s, 9)) // eyes sunk into the head
  for (const s of [1, -1]) { // gill stalks + feather fronds
    for (const gx of [48, 55, 62]) {
      const dl = Math.sqrt(0.25 * 0.25 + 1 + 0.3 * 0.3)
      const dx = -0.25 / dl, dy = s / dl, dz = 0.3 / dl, L = 14
      const ex = gx + dx * L, ey = 12 * s + dy * L, ez = 6 + dz * L
      parts.push(limb(gx, 12 * s, 6, ex, ey, ez, 2.6, 2.0)) // stalk, root inside the head
      const frond = new THREE.SphereGeometry(1, 20, 14) // frond overlapping the stalk end by ~3 mm
      frond.scale(5, 3, 1.4)
      frond.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(1, 0, 0), new THREE.Vector3(dx, dy, dz).normalize()))
      frond.translate(ex + dx * 2, ey + dy * 2, ez + dz * 2)
      parts.push(frond)
    }
  }
  parts.push(ellipsoid(15, 2, 13, -20, 0, 13)) // vertical tail paddle
  parts.push(limb(-14, 0, 10, -4, 0, 3, 2.5, 2.5)) // paddle strut welded to first link's tube
  for (const s of [1, -1]) { // front legs: hip inside head, foot on the bed
    parts.push(limb(80, 12 * s, 7, 88, 14 * s, 3.2, 3, 3))
    parts.push(ellipsoid(5, 4, 2.2, 88, 14 * s, 2.2))
    parts.push(ball(1.8, 92, 14 * s, 1.8)); parts.push(ball(1.8, 91, 17 * s, 1.8)); parts.push(ball(1.8, 91, 11 * s, 1.8))
  }
  for (const s of [1, -1]) { // rear legs: strut from link 0's tube, foot on the bed
    parts.push(limb(0, 5 * s, 2.5, 2, 14 * s, 3.2, 3, 3))
    parts.push(ellipsoid(5, 4, 2.2, 2, 16 * s, 2.2))
    parts.push(ball(1.8, 6, 16 * s, 1.8)); parts.push(ball(1.8, 5, 19 * s, 1.8)); parts.push(ball(1.8, 5, 13 * s, 1.8))
  }
  return finish(merged(parts))
}

/** Flexi Turtle (~145 mm): UNIQUE mechanism — the body is NOT a
 *  segmented chain. One rigid domed shell (dome + rim skirt + scute
 *  bumps, all welded, rim on the bed); flex only in the appendages:
 *  head on a 2-link neck chain and four flippers each on a shoulder
 *  link (flexiRing, 0.6 mm clearance). Verified as one connected
 *  component with no floating islands. */
function makeFlexiTurtle(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = []
  const rim = new THREE.CylinderGeometry(0.9, 1, 5, 48)
  rim.rotateX(Math.PI / 2); rim.scale(41, 51, 1); rim.translate(0, 0, 2.5)
  parts.push(rim)
  const belly = new THREE.CylinderGeometry(1, 1, 8, 40)
  belly.rotateX(Math.PI / 2); belly.scale(33, 43, 1); belly.translate(0, 0, 4)
  parts.push(belly)
  const dome = new THREE.SphereGeometry(1, 56, 28, 0, Math.PI * 2, 0, Math.PI / 2)
  dome.rotateX(Math.PI / 2); dome.scale(35, 45, 26); dome.translate(0, 0, 3)
  parts.push(dome)
  const domeZ = (x: number, y: number) => 3 + 26 * Math.sqrt(Math.max(0.05, 1 - (x / 35) ** 2 - (y / 45) ** 2))
  for (const [sx, sy] of [[0, 20], [0, -5], [0, -30], [-16, 8], [16, 8], [-15, -18], [15, -18]] as Array<[number, number]>) {
    const g = new THREE.SphereGeometry(7, 20, 14)
    g.scale(1, 1, 0.38); g.translate(sx, sy, domeZ(sx, sy) - 1)
    parts.push(g)
  }
  for (const deg of [0, 72, 108, 180, 252, 288]) {
    const t = (deg * Math.PI) / 180
    parts.push(ball(2.5, 39.8 * Math.cos(t), 49.5 * Math.sin(t), 3))
  }
  const tail = new THREE.ConeGeometry(5, 12, 20)
  tail.rotateX(Math.PI); tail.translate(0, -54, 4)
  parts.push(tail)
  // Neck chain along +Y at z=9: shell eye, 2 free links, head eye.
  parts.push(flexiRing('YZ', 0, 46, 9))
  parts.push(flexiRing('XY', 0, 49.8, 9))
  parts.push(flexiRing('YZ', 0, 53.6, 9))
  parts.push(flexiRing('XY', 0, 57.4, 9))
  parts.push(box(3.2, 8, 3.2, 0, 64, 9)) // head tab, welded to head
  parts.push(ellipsoid(8.5, 8.5, 8.5, 0, 74, 8.5)) // head
  parts.push(ball(5, 0, 80.5, 6.5)) // snout
  parts.push(ball(2.5, -4, 76, 14))
  parts.push(ball(2.5, 4, 76, 14))
  // Flippers: shoulder eye tab-welded to shell, 1 free link, paddle eye.
  for (const s of [1, -1]) {
    for (const front of [true, false]) {
      const yF = front ? 28 : -28
      parts.push(flexiRing('XY', s * 34, yF, 6))
      parts.push(flexiRing('XZ', s * 37.8, yF, 6))
      parts.push(flexiRing('XY', s * 41.6, yF, 6))
      parts.push(box(7.5, 4, 3.2, s * 26.75, yF, 6)) // shoulder tab
      parts.push(front ? ellipsoid(13, 8, 3.5, s * 59, yF, 4) : ellipsoid(11, 7, 3.5, s * 57, yF, 4)) // paddle
      const tx = front ? s * 66 : s * 63
      for (const o of (front ? [-4, 0, 4] : [-3.5, 0, 3.5])) parts.push(ball(3.2, tx, yF + o, 2.5)) // toes sunk into paddle
    }
  }
  return finish(merged(parts))
}

/** Flexi Frog (~90 mm): UNIQUE mechanism — NOT a chain spine. One
 *  rigid squat body (wide body + head + muzzle + eye domes on stalks,
 *  all welded, belly near the bed); the flex is in the hind legs: each
 *  is a thigh welded to the body plus a free shank, joined by ONE
 *  captive closed torus knee ring (R 4.8, tube 1.6, hole 3.2; thigh
 *  clearance ~0.6 mm at the bore entry). The shank carries a 3.4 mm
 *  stop ball — bigger than the hole — plus a knob collar on the far
 *  side, so it wiggles but physically cannot pull out (an earlier
 *  version measured 1.07 mm clearance and the shank lifted straight
 *  out). Front legs are single
 *  welded segments with toe balls sunk into them. One colour, no
 *  supports, nothing floating. */
function makeFlexiFrog(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = []
  parts.push(ellipsoid(26, 34, 14, 0, -6, 14.5)) // squat wide body, belly at z 0.5
  parts.push(ellipsoid(24, 16, 12, 0, 26, 17)) // wide head
  parts.push(ellipsoid(13, 7, 6, 0, 38, 12)) // muzzle
  for (const s of [1, -1]) {
    parts.push(ball(5.5, 12 * s, 30, 26)) // eye stalk
    parts.push(ball(7, 12 * s, 30, 31.5)) // eye dome
    parts.push(ellipsoid(7.5, 26, 5.5, 25 * s, -6, 6.1)) // thigh, welded to body
    parts.push(ball(5.5, 25 * s, 12, 6.1)) // thigh knob collar
    const ring = new THREE.TorusGeometry(4.8, 1.6, 20, 48) // captive knee ring, bottom on the bed
    ring.rotateX(Math.PI / 2)
    ring.translate(25 * s, 20, 6.4)
    parts.push(ring)
    parts.push(ball(5.5, 25 * s, 27, 6.1)) // shank knob collar
    parts.push(ball(3.4, 25 * s, 23.6, 6.1)) // stop ball: bigger than the 3.2 hole, shank cannot pull out
    parts.push(ellipsoid(6.5, 14, 5, 25 * s, 37, 6.1)) // free shank (captive)
    parts.push(ball(3.6, 25 * s, 46, 3.6)) // hind toes on the bed
    parts.push(ball(3.6, 25 * s - 5.5, 44, 3.6))
    parts.push(ball(3.6, 25 * s + 5.5, 44, 3.6))
    parts.push(limb(15 * s, 32, 11, 15 * s, 32, 4.8, 4.8, 4.8)) // front leg down to the bed
    parts.push(ball(3.2, 15 * s, 38, 3.2)) // front toes
    parts.push(ball(3.2, 15 * s - 3.4, 38, 3.2))
    parts.push(ball(3.2, 15 * s + 3.4, 38, 3.2))
  }
  return finish(merged(parts))
}

function makeCraneCrown(): THREE.BufferGeometry {
  // The bare crown-and-forehead patch — in life it is BIG, wrapping
  // from the forehead over the crown (normally red; per the user's
  // rule it is water blue here, with NO green anywhere on the head).
  return craneFinish(merged([ellipsoid(7.0, 4.8, 1.8, 36.8, 0, 148.7, 14)]))
}

function makeCraneAccent(): THREE.BufferGeometry {
  // GREEN accents, kept OFF the head: the tips of the white primary
  // flight feathers, the tips of the black tail plume, and a slim
  // band around each tarsus just above the foot.
  const parts: THREE.BufferGeometry[] = []
  for (const s of [1, -1]) {
    const A = new THREE.Vector3(7, s * 11, 91), B = new THREE.Vector3(-13, s * 40, 103)
    for (let i = 4; i <= 8; i++) {
      const t = i / 8
      const base = A.clone().lerp(B, t)
      const rz = s * (158 - 20 * t), ry = -(9 + 5 * t), rx = s * 14
      const len = 20 + t * 14
      const tip = base.clone().addScaledVector(featherDir(rz, ry, rx), len - 6.5)
      parts.push(featherAt(7.5, 5.6, 1.6, tip.x, tip.y, tip.z, rz, ry, rx))
    }
    const band = new THREE.TorusGeometry(2.6, 0.7, 10, 24)
    const f = craneLegFrame(s)
    band.translate(f.band.x, f.band.y, f.band.z)
    parts.push(band)
  }
  for (let i = 0; i < 7; i++) {
    const fan = -27 + i * 9
    const rz = 180 + fan, ry = -54, rx = fan * 0.4
    const len = 23 + (i % 3) * 1.5
    const base = new THREE.Vector3(-23, fan * 0.16, 93)
    const tip = base.clone().addScaledVector(featherDir(rz, ry, rx), len - 6)
    parts.push(featherAt(7, 5.8, 1.5, tip.x, tip.y, tip.z, rz, ry, rx))
  }
  return craneFinish(merged(parts))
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
    case 'flexi-dragon':
      geometry = makeFlexiDragon()
      break
    case 'flexi-snake':
      geometry = makeFlexiSnake()
      break
    case 'flexi-lizard':
      geometry = makeFlexiLizard()
      break
    case 'flexi-shark':
      geometry = makeFlexiShark()
      break
    case 'flexi-stego':
      geometry = makeFlexiStego()
      break
    case 'flexi-axolotl':
      geometry = makeFlexiAxolotl()
      break
    case 'flexi-turtle':
      geometry = makeFlexiTurtle()
      break
    case 'flexi-frog':
      geometry = makeFlexiFrog()
      break
    default:
      geometry = makeTestTile()
      break
  }
  return { geometry, label, defaultRecipeId }
}
