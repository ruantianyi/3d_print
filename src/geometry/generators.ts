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

export function generateModel(kind: ModelKind, seed: number): GeneratedModel {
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
