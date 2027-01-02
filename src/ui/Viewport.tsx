import { useEffect, useRef } from 'react'
import * as THREE from 'three'
import { OrbitControls } from 'three/addons/controls/OrbitControls.js'
import { TransformControls } from 'three/addons/controls/TransformControls.js'
import type { PrintSettings, SceneObject, Vec3 } from '../types'
import { generateModel } from '../geometry/generators'
import { buildSupportPillars } from '../geometry/orient'
import { recipeById } from '../wood/recipes'
import { generateWoodMaps } from '../wood/texture'
import { generatePatternCanvas } from '../pattern/futuristic'
import { trackShapeById } from '../track/catalog'
import { buildTrackGeometry } from '../track/geometry'

export type TransformMode = 'translate' | 'rotate' | 'scale'
export type ViewKind = 'iso' | 'front' | 'top' | 'bottom' | 'fit'

interface Props {
  lightMode?: boolean
  objects: SceneObject[]
  selectedId: string | null
  selectedIds?: string[]
  onSelect: (id: string, additive?: boolean) => void
  onDeselect?: () => void
  settings: PrintSettings
  transformMode: TransformMode
  onTransformChange: (id: string, patch: { position: Vec3; rotation: Vec3; scale: Vec3 }) => void
  viewSignal: { view: ViewKind; n: number } | null
  preview: {
    positions: Float32Array
    layerVertexCounts: number[]
    showLayer: number
    supportsGeometry: THREE.BufferGeometry | null
    showSupports: boolean
  } | null
  previewGhost: boolean
  showWorkplane?: boolean
}

/** Thicken (+) / thin (-) by offsetting the surface along its normals.
 *  Round mode uses smooth vertex normals (edges round over); sharp mode
 *  uses per-face normals so flat faces stay flat and edges stay sharp. */
function applyWallOffset(geo: THREE.BufferGeometry, mm: number, round: boolean): THREE.BufferGeometry {
  let g = geo
  if (!round) {
    g = geo.index ? geo.toNonIndexed() : geo
    g.computeVertexNormals() // face normals on a non-indexed mesh
  }
  const out = g.clone()
  const pos = out.attributes.position as THREE.BufferAttribute
  const nor = out.attributes.normal as THREE.BufferAttribute
  if (!nor) return out
  for (let i = 0; i < pos.count; i++) {
    pos.setXYZ(i, pos.getX(i) + nor.getX(i) * mm, pos.getY(i) + nor.getY(i) * mm, pos.getZ(i) + nor.getZ(i) * mm)
  }
  pos.needsUpdate = true
  out.computeBoundingBox()
  out.computeBoundingSphere()
  return out
}

/** Carved-from-one-piece wood: reproject UVs from the geometry itself so
 *  the grain is ONE continuous layout across wall, rim, floor, legs and
 *  plus bars — not a separate wrap per part. Vertical/radial surfaces get
 *  a cylindrical projection (grain bands run around the piece, v follows
 *  height); horizontal surfaces get a planar projection at the same mm
 *  scale. One canvas spans ~260 mm in both axes.
 *  Works per-face on a non-indexed copy (audit fixes): integer 3x wrap
 *  around, seam faces unwrapped so no texture smear line, one projection
 *  per triangle (no mixed-UV triangles), and the grain direction is baked
 *  in here (rotated about each projection's own centre) instead of via
 *  texture.rotation, which would drift the wall pattern. */
function applyCarvedWoodUV(geo: THREE.BufferGeometry, grainAngleDeg: number): THREE.BufferGeometry {
  const src = geo.index ? geo.toNonIndexed() : geo
  const pos = src.getAttribute('position')
  if (!pos) return src
  const uv = new Float32Array(pos.count * 2)
  const S = 260
  const REPEAT = 1 // one slice off the trunk wraps the piece: no repeated pattern
  const grainRad = (grainAngleDeg * Math.PI) / 180
  const cosG = Math.cos(grainRad)
  const sinG = Math.sin(grainRad)
  const p = (i: number) => ({ x: pos.getX(i), y: pos.getY(i), z: pos.getZ(i) })
  for (let f = 0; f + 2 < pos.count; f += 3) {
    const a = p(f)
    const b = p(f + 1)
    const c = p(f + 2)
    // Face normal from the winding — one classification per triangle.
    const ux = b.x - a.x
    const uy = b.y - a.y
    const uz = b.z - a.z
    const vx = c.x - a.x
    const vy = c.y - a.y
    const vz = c.z - a.z
    const crossZ = ux * vy - uy * vx
    const crossLen = Math.hypot(ux * vy - uy * vx, uy * vz - uz * vy, uz * vx - ux * vz) || 1
    const horizontal = Math.abs(crossZ) / crossLen > 0.7
    const tri = [a, b, c]
    const uvs: [number, number][] = tri.map((pt) => {
      if (horizontal) return [pt.x / S + 0.5, pt.y / S + 0.5]
      const ang = Math.atan2(pt.y, pt.x) / (Math.PI * 2) + 0.5
      // Trunk-slice curvature: the grain does not run in straight hoops.
      // Like a slice off a real trunk, bands sweep in long growth-ring
      // arcs — rising and falling as they go around the piece (two
      // harmonics, so the arcs are uneven, never a perfect sine).
      const arc = 0.055 * Math.sin(ang * Math.PI * 2) + 0.022 * Math.sin(ang * Math.PI * 4 + 1.3)
      return [ang * REPEAT, pt.z / S + arc]
    })
    if (!horizontal) {
      // Seam unwrap: if this face straddles the atan2 cut, shift its low-u
      // vertices up by one full repeat so interpolation stays local.
      const us = uvs.map((u) => u[0])
      if (Math.max(...us) - Math.min(...us) > REPEAT / 2) {
        const minU = Math.min(...us)
        for (const u of uvs) if (u[0] === minU || Math.abs(u[0] - minU) < REPEAT / 2) u[0] += REPEAT
      }
    }
    // Bake grain direction: rotate about the projection's own centre
    // (wall: (REPEAT/2, 0.5); floor: (0.5, 0.5)).
    const cx = horizontal ? 0.5 : REPEAT / 2
    const cy = 0.5
    for (let k = 0; k < 3; k++) {
      let [u, v] = uvs[k]
      if (grainRad !== 0) {
        const du = u - cx
        const dv = v - cy
        u = cx + du * cosG - dv * sinG
        v = cy + du * sinG + dv * cosG
      }
      uv[(f + k) * 2] = u
      uv[(f + k) * 2 + 1] = v
    }
  }
  src.setAttribute('uv', new THREE.BufferAttribute(uv, 2))
  return src
}

const geoCache = new Map<string, THREE.BufferGeometry>()

export function getObjectGeometry(obj: SceneObject): THREE.BufferGeometry {
  const bevelKey = obj.bevel ? `${obj.bevel.pxpy},${obj.bevel.nxpy},${obj.bevel.nxny},${obj.bevel.pxny}` : 'std'
  const holesKey = obj.potHoles ? `${obj.potHoles.enabled ? 1 : 0}:${obj.potHoles.bands}:${obj.potHoles.perBand}:${obj.potHoles.diaMm}:${obj.potHoles.shape ?? 'legacy-tall'}` : 'def'
  const potHeightKey = obj.potHeightMm ?? 0
  const key = obj.kind === 'track' ? `track:${obj.trackShapeId}:${bevelKey}:${obj.thicknessMm ?? 0}:${obj.thickenRound ? 'round' : 'sharp'}` : `${obj.kind}:${obj.seed}:${obj.potVariant ?? 0}:${holesKey}:${potHeightKey}:${obj.grainAngleDeg ?? 0}:${obj.thicknessMm ?? 0}:${obj.thickenRound ? 'round' : 'sharp'}`
  let g = geoCache.get(key)
  if (!g) {
    g = obj.kind === 'track' && obj.trackShapeId
      ? buildTrackGeometry(trackShapeById(obj.trackShapeId), obj.bevel)
      : generateModel(obj.kind, obj.seed, obj.potVariant ?? 0, obj.potHoles, obj.potHeightMm).geometry
    if (obj.kind === 'flower-pot' || obj.kind === 'flower-pot-cover') g = applyCarvedWoodUV(g, obj.grainAngleDeg ?? 0)
    const t = obj.thicknessMm ?? 0
    if (t !== 0) g = applyWallOffset(g, t, !!obj.thickenRound)
    geoCache.set(key, g)
  }
  return g
}

export function registerUploadedGeometry(obj: SceneObject, geometry: THREE.BufferGeometry): void {
  geoCache.set(`${obj.kind}:${obj.seed}`, geometry)
}

function buildMaterial(obj: SceneObject): THREE.Material {
  if (obj.colorPattern && obj.colorPattern !== 'wood') {
    // PETG/PLA patterns: color canvas, with optional physical relief —
    // flat (color only), low (subtle bump), high (strong bump).
    const canvas = generatePatternCanvas(obj.colorPattern, obj.seed, 1024)
    const tex = new THREE.CanvasTexture(canvas)
    tex.colorSpace = THREE.SRGBColorSpace
    tex.wrapS = THREE.RepeatWrapping
    tex.wrapT = THREE.RepeatWrapping
    tex.anisotropy = 4
    tex.center.set(0.5, 0.5)
    tex.rotation = ((obj.grainAngleDeg ?? 0) * Math.PI) / 180
    const mat = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.55, metalness: 0.05, side: THREE.DoubleSide })
    if (obj.patternRelief === 'low' || obj.patternRelief === 'high') {
      // Low = COARSE relief: the pattern is downscaled hard before becoming
      // the bump map, so only broad features remain — a 0.4 mm nozzle at
      // normal layer heights prints it cleanly. High = FINE relief: full
      // resolution detail, which a 0.4 mm nozzle smudges; it needs a
      // 0.25 mm nozzle and 0.1 mm layers or finer.
      const bumpCanvas = document.createElement('canvas')
      if (obj.patternRelief === 'low') {
        const coarse = 192
        bumpCanvas.width = coarse
        bumpCanvas.height = coarse
        const bctx = bumpCanvas.getContext('2d')!
        bctx.drawImage(canvas, 0, 0, coarse, coarse)
        // Scale back up so the texture aligns with the color map.
        const up = document.createElement('canvas')
        up.width = canvas.width
        up.height = canvas.height
        const uctx = up.getContext('2d')!
        uctx.imageSmoothingEnabled = true
        uctx.drawImage(bumpCanvas, 0, 0, up.width, up.height)
        bumpCanvas.width = up.width
        bumpCanvas.height = up.height
        bumpCanvas.getContext('2d')!.drawImage(up, 0, 0)
      } else {
        bumpCanvas.width = canvas.width
        bumpCanvas.height = canvas.height
        bumpCanvas.getContext('2d')!.drawImage(canvas, 0, 0)
      }
      const bumpTex = new THREE.CanvasTexture(bumpCanvas)
      bumpTex.wrapS = THREE.RepeatWrapping
      bumpTex.wrapT = THREE.RepeatWrapping
      mat.bumpMap = bumpTex
      mat.bumpScale = obj.patternRelief === 'low' ? 0.55 : 0.5
    }
    return mat
  }
  const recipe = recipeById(obj.recipeId)
  // Color variation is identical in every mode (1024 canvas); the modes only
  // differ in surface: full = pores+relief, simple = soft unevenness, none = flat.
  const maps = generateWoodMaps(recipe, obj.seed, { size: 1024, face: 'side', mode: obj.textureMode, density: obj.woodDensity ?? 1 })
  const sideTex = new THREE.CanvasTexture(maps.color)
  sideTex.colorSpace = THREE.SRGBColorSpace
  sideTex.wrapS = THREE.RepeatWrapping
  sideTex.wrapT = THREE.RepeatWrapping
  sideTex.anisotropy = 4
  // Adjustable grain direction: rotate the texture itself — except pots,
  // whose direction is baked into their carved UVs (rotating the texture
  // around (0.5,0.5) would drift the wall pattern, audit finding).
  const carvedPot = obj.kind === 'flower-pot' || obj.kind === 'flower-pot-cover'
  const grainRad = carvedPot ? 0 : ((obj.grainAngleDeg ?? 0) * Math.PI) / 180
  sideTex.center.set(0.5, 0.5)
  sideTex.rotation = grainRad
  const mat = new THREE.MeshStandardMaterial({
    map: sideTex,
    roughness: obj.textureMode === 'full' ? 0.58 : obj.textureMode === 'simple' ? 0.74 : 0.9,
    metalness: 0,
    // DoubleSide: one-sided culling made thin features (the 1.4 mm plus
    // bars) read as paper-thin shells from some angles in this viewer.
    // The mesh itself is watertight; this only stops the viewer lying.
    side: THREE.DoubleSide,
  })
  if (maps.bump) {
    const bumpTex = new THREE.CanvasTexture(maps.bump)
    bumpTex.wrapS = THREE.RepeatWrapping
    bumpTex.wrapT = THREE.RepeatWrapping
    bumpTex.center.set(0.5, 0.5)
    bumpTex.rotation = grainRad
    bumpTex.anisotropy = 8
    mat.bumpMap = bumpTex
    // Deliberately far apart so the modes are VISIBLE in the editor:
    // Full has deep pore relief, Simple a light touch, None (no bump) flat.
    mat.bumpScale = obj.textureMode === 'full' ? 2.4 : 0.8
  }
  return mat
}

interface Rt {
  renderer: THREE.WebGLRenderer
  scene: THREE.Scene
  camera: THREE.PerspectiveCamera
  controls: OrbitControls
  tc: TransformControls
  groups: Map<string, THREE.Group>
  raycaster: THREE.Raycaster
  pointer: THREE.Vector2
  dragging: boolean
  previewGroup: THREE.Group
  previewLine: THREE.LineSegments | null
  previewSupports: THREE.Mesh | null
  bedMat: THREE.MeshStandardMaterial
  bedGroup: THREE.Group
  dimGroup: THREE.Group
  dimBox: THREE.Box3 | null
}

export default function Viewport({ lightMode, objects, selectedId, selectedIds, onSelect, onDeselect, settings, transformMode, onTransformChange, viewSignal, preview, previewGhost, showWorkplane }: Props) {
  const mountRef = useRef<HTMLDivElement>(null)
  const rtRef = useRef<Rt | null>(null)
  const cbRef = useRef({ onSelect, onTransformChange, onDeselect })
  cbRef.current = { onSelect, onTransformChange, onDeselect }
  const propsRef = useRef({ objects, selectedId })
  propsRef.current = { objects, selectedId }
  const modeRef = useRef(transformMode)
  modeRef.current = transformMode

  useEffect(() => {
    const mount = mountRef.current
    if (!mount) return
    const renderer = new THREE.WebGLRenderer({ antialias: true })
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2))
    renderer.shadowMap.enabled = true
    renderer.shadowMap.type = THREE.PCFSoftShadowMap
    mount.appendChild(renderer.domElement)
    const scene = new THREE.Scene()
    scene.background = new THREE.Color('#0B0E12')
    scene.fog = new THREE.Fog('#0B0E12', 900, 2200)
    const camera = new THREE.PerspectiveCamera(42, 1, 1, 5000)
    camera.up.set(0, 0, 1)
    camera.position.set(290, -330, 250)
    const controls = new OrbitControls(camera, renderer.domElement)
    controls.target.set(0, 0, 20)
    controls.enableDamping = true
    controls.dampingFactor = 0.08
    // Full polar range: the user can orbit under the workplane and look up
    // (Bottom view). The bed is front-side only, so it never blocks the
    // view from below.
    controls.maxPolarAngle = Math.PI
    controls.minDistance = 60
    controls.maxDistance = 1400
    // Navigation scheme: drag = rotate view, Ctrl+drag (or right-drag) = pan
    // (move the view sideways without rotating), wheel = zoom.
    controls.mouseButtons = { LEFT: THREE.MOUSE.ROTATE, MIDDLE: THREE.MOUSE.DOLLY, RIGHT: THREE.MOUSE.PAN }
    controls.touches = { ONE: THREE.TOUCH.ROTATE, TWO: THREE.TOUCH.DOLLY_PAN }
    // Ctrl+drag pan is NATIVE to OrbitControls: LEFT=ROTATE + ctrl/meta/shift
    // held = PAN. Never mutate mouseButtons — our earlier version set
    // LEFT=PAN on Ctrl, and OrbitControls then inverted it back to ROTATE,
    // which is exactly why Ctrl+drag kept rotating. Cursor feedback only:
    const onModKey = (e: KeyboardEvent) => {
      if (e.key === 'Control' || e.key === 'Meta') renderer.domElement.style.cursor = e.type === 'keydown' ? 'move' : ''
    }
    const onBlurReset = () => { renderer.domElement.style.cursor = '' }
    window.addEventListener('keydown', onModKey)
    window.addEventListener('keyup', onModKey)
    window.addEventListener('blur', onBlurReset)

    scene.add(new THREE.HemisphereLight(0xffffff, 0x223044, 0.7))
    const dir = new THREE.DirectionalLight(0xfff2df, 2.4)
    dir.position.set(190, -140, 190)
    dir.castShadow = true
    dir.shadow.mapSize.set(2048, 2048)
    dir.shadow.camera.left = -260; dir.shadow.camera.right = 260
    dir.shadow.camera.top = 260; dir.shadow.camera.bottom = -260
    scene.add(dir)
    const fill = new THREE.DirectionalLight(0xbfd4ff, 0.55)
    fill.position.set(-220, 180, 160)
    scene.add(fill)

    // Workplane (bed plate + outline + grid) lives in one group so the
    // Workplane toggle can hide it all — handy for viewing from below.
    const bedGroup = new THREE.Group()
    scene.add(bedGroup)
    const bedMat = new THREE.MeshStandardMaterial({ color: '#171D26', roughness: 0.95 })
    const bed = new THREE.Mesh(new THREE.PlaneGeometry(420, 420), bedMat)
    bed.receiveShadow = true
    bedGroup.add(bed)
    const edge = new THREE.LineSegments(
      new THREE.EdgesGeometry(new THREE.PlaneGeometry(420, 420)),
      new THREE.LineBasicMaterial({ color: 0xe3ac6e, transparent: true, opacity: 0.55 }),
    )
    edge.position.z = 0.3
    bedGroup.add(edge)
    const grid = new THREE.GridHelper(420, 42, 0x2e3947, 0x1c232e)
    grid.rotation.x = Math.PI / 2
    grid.position.z = 0.2
    bedGroup.add(grid)
    const axes = new THREE.AxesHelper(54)
    axes.position.set(-204, -204, 1)
    scene.add(axes)

    const tc = new TransformControls(camera, renderer.domElement)
    tc.setSize(0.85)
    scene.add(tc.getHelper())
    const groups = new Map<string, THREE.Group>()
    const previewGroup = new THREE.Group()
    scene.add(previewGroup)
    const dimGroup = new THREE.Group()
    scene.add(dimGroup)
    const rt: Rt = {
      renderer, scene, camera, controls, tc, groups,
      raycaster: new THREE.Raycaster(), pointer: new THREE.Vector2(), dragging: false,
      previewGroup, previewLine: null, previewSupports: null, bedMat, bedGroup, dimGroup, dimBox: null,
    }
    rtRef.current = rt
    tc.addEventListener('dragging-changed', (e) => {
      rt.dragging = Boolean((e as unknown as { value: boolean }).value)
      controls.enabled = !rt.dragging
    })
    tc.addEventListener('objectChange', () => {
      const o = tc.object
      if (!o || !o.userData.objectId) return
      cbRef.current.onTransformChange(o.userData.objectId as string, {
        position: { x: o.position.x, y: o.position.y, z: o.position.z },
        rotation: { x: o.rotation.x, y: o.rotation.y, z: o.rotation.z },
        scale: { x: o.scale.x, y: o.scale.y, z: o.scale.z },
      })
    })
    tc.setMode(modeRef.current)

    // Dimension frame handles: drag a face handle of the selected object's
    // frame to change that dimension (width/depth/height) directly. The
    // opposite face stays anchored; scale + position update together.
    type DimDrag = {
      objId: string; axis: 'x' | 'y' | 'z'; sign: 1 | -1
      plane: THREE.Plane; startCoord: number; startWidth: number
      startScale: number; startPos: THREE.Vector3; rotation: Vec3; scale: Vec3
    }
    let dimDrag: DimDrag | null = null
    const rayFromEvent = (e: PointerEvent) => {
      const rect = renderer.domElement.getBoundingClientRect()
      rt.pointer.x = ((e.clientX - rect.left) / rect.width) * 2 - 1
      rt.pointer.y = -((e.clientY - rect.top) / rect.height) * 2 + 1
      rt.raycaster.setFromCamera(rt.pointer, camera)
      return rt.raycaster.ray
    }
    const onDimDown = (e: PointerEvent) => {
      if (e.button !== 0 || !rt.dimBox) return
      rayFromEvent(e)
      const hits = rt.raycaster.intersectObjects(dimGroup.children.filter((c) => (c as THREE.Mesh).userData.dimAxis), false)
      if (!hits.length) return
      const handle = hits[0].object as THREE.Mesh
      const { selectedId: selId, objects: objs } = propsRef.current
      const obj = objs.find((o) => o.id === selId)
      if (!obj) return
      const axis = handle.userData.dimAxis as 'x' | 'y' | 'z'
      const sign = handle.userData.dimSign as 1 | -1
      const axisVec = new THREE.Vector3(axis === 'x' ? 1 : 0, axis === 'y' ? 1 : 0, axis === 'z' ? 1 : 0)
      const camDir = camera.getWorldDirection(new THREE.Vector3())
      const normal = new THREE.Vector3().crossVectors(axisVec, new THREE.Vector3().crossVectors(camDir, axisVec))
      if (normal.length() < 0.01) return
      normal.normalize()
      const plane = new THREE.Plane().setFromNormalAndCoplanarPoint(normal, handle.getWorldPosition(new THREE.Vector3()))
      const startPoint = new THREE.Vector3()
      if (!rt.raycaster.ray.intersectPlane(plane, startPoint)) return
      const size = rt.dimBox.getSize(new THREE.Vector3())
      dimDrag = {
        objId: obj.id, axis, sign, plane,
        startCoord: startPoint[axis],
        startWidth: Math.max(1, size[axis]),
        startScale: obj.scale[axis],
        startPos: new THREE.Vector3(obj.position.x, obj.position.y, obj.position.z),
        rotation: { ...obj.rotation }, scale: { ...obj.scale },
      }
      controls.enabled = false
      tc.enabled = false
      try { renderer.domElement.setPointerCapture(e.pointerId) } catch { /* window move still works */ }
      e.preventDefault()
      e.stopPropagation()
    }
    const onDimMove = (e: PointerEvent) => {
      if (!dimDrag) return
      const ray = rayFromEvent(e)
      const point = new THREE.Vector3()
      if (!ray.intersectPlane(dimDrag.plane, point)) return
      const { axis, sign } = dimDrag
      const faceDisp = sign * (point[axis] - dimDrag.startCoord)
      const newWidth = Math.max(4, dimDrag.startWidth + faceDisp)
      const scaleAxis = Math.max(0.05, dimDrag.startScale * (newWidth / dimDrag.startWidth))
      const pos = dimDrag.startPos.clone()
      pos[axis] += sign * (faceDisp / 2)
      const scale = { ...dimDrag.scale, [axis]: scaleAxis }
      cbRef.current.onTransformChange(dimDrag.objId, {
        position: { x: pos.x, y: pos.y, z: pos.z },
        rotation: dimDrag.rotation,
        scale,
      })
    }
    const onDimUp = (e: PointerEvent) => {
      if (!dimDrag) return
      dimDrag = null
      if (e.button === 0) { controls.enabled = true; tc.enabled = true }
    }
    // Capture on the MOUNT (ancestor of the canvas) so this runs before
    // TransformControls' own canvas pointerdown and can stop it — registering
    // on the canvas itself let the gizmo grab the drag first.
    mount.addEventListener('pointerdown', onDimDown, true)
    window.addEventListener('pointermove', onDimMove)
    window.addEventListener('pointerup', onDimUp)
    window.addEventListener('pointercancel', onDimUp)

    let downAt = 0
    let downX = 0
    let downY = 0
    const onDown = (e: PointerEvent) => { downAt = performance.now(); downX = e.clientX; downY = e.clientY }
    const onClick = (e: MouseEvent) => {
      // A drag that moved is camera navigation, not a selection click.
      if (rt.dragging || performance.now() - downAt > 400) return
      if (Math.hypot(e.clientX - downX, e.clientY - downY) > 5) return
      const rect = renderer.domElement.getBoundingClientRect()
      rt.pointer.x = ((e.clientX - rect.left) / rect.width) * 2 - 1
      rt.pointer.y = -((e.clientY - rect.top) / rect.height) * 2 + 1
      rt.raycaster.setFromCamera(rt.pointer, camera)
      const meshes: THREE.Object3D[] = []
      groups.forEach((g) => g.traverse((c) => { if ((c as THREE.Mesh).isMesh) meshes.push(c) }))
      const hit = rt.raycaster.intersectObjects(meshes, false)[0]
      if (hit) {
        let o: THREE.Object3D | null = hit.object
        while (o && !o.userData.objectId) o = o.parent
        if (o) cbRef.current.onSelect(o.userData.objectId as string, e.shiftKey || e.ctrlKey || e.metaKey)
      } else {
        // Clicking empty bed deselects.
        cbRef.current.onDeselect?.()
      }
    }
    renderer.domElement.addEventListener('pointerdown', onDown)
    renderer.domElement.addEventListener('click', onClick)
    const resize = () => {
      const w = mount.clientWidth || 1
      const h = mount.clientHeight || 1
      renderer.setSize(w, h)
      camera.aspect = w / h
      camera.updateProjectionMatrix()
    }
    resize()
    const ro = new ResizeObserver(resize)
    ro.observe(mount)
    let raf = 0
    const loop = () => {
      raf = requestAnimationFrame(loop)
      controls.update()
      renderer.render(scene, camera)
    }
    loop()
    return () => {
      cancelAnimationFrame(raf)
      ro.disconnect()
      window.removeEventListener('keydown', onModKey)
      window.removeEventListener('keyup', onModKey)
      window.removeEventListener('blur', onBlurReset)
      mount.removeEventListener('pointerdown', onDimDown, true)
      window.removeEventListener('pointermove', onDimMove)
      window.removeEventListener('pointerup', onDimUp)
      window.removeEventListener('pointercancel', onDimUp)
      renderer.domElement.removeEventListener('pointerdown', onDown)
      renderer.domElement.removeEventListener('click', onClick)
      tc.detach()
      tc.dispose()
      controls.dispose()
      renderer.dispose()
      mount.removeChild(renderer.domElement)
      rtRef.current = null
    }
  }, [])

  useEffect(() => { rtRef.current?.tc.setMode(transformMode) }, [transformMode])

  useEffect(() => {
    const rt = rtRef.current
    if (rt) rt.bedGroup.visible = showWorkplane !== false
  }, [showWorkplane])

  useEffect(() => {
    const rt = rtRef.current
    if (!rt) return
    const bg = lightMode ? '#D9E1EA' : '#0B0E12'
    rt.scene.background = new THREE.Color(bg)
    rt.scene.fog = new THREE.Fog(bg, 900, 2200)
    rt.bedMat.color.set(lightMode ? '#B9C4CF' : '#171D26')
  }, [lightMode])

  useEffect(() => {
    const rt = rtRef.current
    if (!rt || !viewSignal) return
    let center = new THREE.Vector3(0, 0, 10)
    let radius = 260
    const sel = selectedId ? rt.groups.get(selectedId) : undefined
    if (viewSignal.view === 'fit' && !sel) {
      // Fit frames the whole plate: union of every object on it.
      const union = new THREE.Box3()
      rt.groups.forEach((g) => union.union(new THREE.Box3().setFromObject(g)))
      if (!union.isEmpty()) {
        center = union.getCenter(new THREE.Vector3())
        radius = Math.max(40, union.getSize(new THREE.Vector3()).length() / 2)
      }
    } else if (sel) {
      const box = new THREE.Box3().setFromObject(sel)
      if (!box.isEmpty()) {
        center = box.getCenter(new THREE.Vector3())
        radius = Math.max(40, box.getSize(new THREE.Vector3()).length() / 2)
      }
    }
    const dist = viewSignal.view === 'fit' || sel ? Math.max(170, radius * 3.1) : 560
    const dirv =
      viewSignal.view === 'front' ? new THREE.Vector3(0, -1, 0.28) :
      viewSignal.view === 'top' ? new THREE.Vector3(0.001, 0, 1) :
      viewSignal.view === 'bottom' ? new THREE.Vector3(0.45, -0.55, -1) :
      new THREE.Vector3(0.62, -0.72, 0.52)
    rt.camera.position.copy(center).addScaledVector(dirv.normalize(), dist)
    rt.controls.target.copy(center)
    rt.controls.update()
    // Only a new view signal moves the camera; changing selection must not.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [viewSignal])

  useEffect(() => {
    const rt = rtRef.current
    if (!rt) return
    if (!preview) {
      if (rt.previewLine) { rt.previewGroup.remove(rt.previewLine); rt.previewLine.geometry.dispose(); rt.previewLine = null }
      if (rt.previewSupports) { rt.previewGroup.remove(rt.previewSupports); rt.previewSupports = null }
      return
    }
    if (!rt.previewLine || rt.previewLine.userData.positions !== preview.positions) {
      if (rt.previewLine) { rt.previewGroup.remove(rt.previewLine); rt.previewLine.geometry.dispose() }
      const geo = new THREE.BufferGeometry()
      geo.setAttribute('position', new THREE.BufferAttribute(preview.positions, 3))
      const line = new THREE.LineSegments(geo, new THREE.LineBasicMaterial({ color: 0xe3ac6e, transparent: true, opacity: 0.95 }))
      line.userData.positions = preview.positions
      rt.previewGroup.add(line)
      rt.previewLine = line
    }
    // Show ONLY the selected layer's outline (crisp track cross-section,
    // grooves and all) — stacking all 60 layers read as a solid blob.
    const start = preview.layerVertexCounts.slice(0, preview.showLayer).reduce((a, b) => a + b, 0)
    rt.previewLine.geometry.setDrawRange(start, preview.layerVertexCounts[preview.showLayer] ?? 0)
    if (preview.showSupports && preview.supportsGeometry) {
      if (!rt.previewSupports || rt.previewSupports.geometry !== preview.supportsGeometry) {
        if (rt.previewSupports) rt.previewGroup.remove(rt.previewSupports)
        const sup = new THREE.Mesh(
          preview.supportsGeometry,
          new THREE.MeshStandardMaterial({ color: '#7FB069', transparent: true, opacity: 0.5, roughness: 1 }),
        )
        rt.previewGroup.add(sup)
        rt.previewSupports = sup
      }
      rt.previewSupports.visible = true
    } else if (rt.previewSupports) {
      rt.previewSupports.visible = false
    }
  }, [preview])

  useEffect(() => {
    const rt = rtRef.current
    if (!rt) return
    const seen = new Set<string>()
    for (const obj of objects) {
      seen.add(obj.id)
      let group = rt.groups.get(obj.id)
      if (!group) {
        group = new THREE.Group()
        group.userData.objectId = obj.id
        rt.groups.set(obj.id, group)
        rt.scene.add(group)
      }
      // Selection is deliberately NOT in this key: selecting a model
      // used to rebuild its mesh, regenerate its 1024px wood canvas and
      // rebuild its supports — a visible stall on every click, worst on
      // the crane. The highlight box is synced separately below.
      const cacheKey = `${obj.kind}:${obj.seed}:${obj.potVariant ?? 0}:${obj.potHoles ? `${obj.potHoles.enabled ? 1 : 0}-${obj.potHoles.bands}-${obj.potHoles.perBand}-${obj.potHoles.diaMm}-${obj.potHoles.shape ?? 'legacy-tall'}` : 'def'}:${obj.potHeightMm ?? 0}:${obj.thicknessMm ?? 0}:${obj.thickenRound ? 'r' : 's'}:${obj.recipeId}:${obj.textureMode}:${obj.grainAngleDeg ?? 0}:${obj.woodDensity ?? 1}:${obj.colorPattern ?? 'wood'}:${obj.patternRelief ?? 'flat'}:${obj.supports}:${obj.bevel ? `${obj.bevel.pxpy},${obj.bevel.nxpy},${obj.bevel.nxny},${obj.bevel.pxny}` : ''}:${settings.overhangAngleDeg}`
      if (group.userData.cacheKey !== cacheKey) {
        while (group.children.length) {
          const child = group.children.pop() as THREE.Mesh
          group.remove(child)
          if (child.geometry && child.userData.ownGeometry) child.geometry.dispose()
          const m = child.material as THREE.Material | THREE.Material[]
          if (Array.isArray(m)) m.forEach((x) => x.dispose())
          else m?.dispose()
        }
        const geo = getObjectGeometry(obj)
        const mesh = new THREE.Mesh(geo, buildMaterial(obj))
        mesh.castShadow = true
        mesh.receiveShadow = true
        mesh.userData.objectId = obj.id
        group.add(mesh)
        if (obj.supports) {
          const supGeo = buildSupportPillars(geo, undefined, settings.overhangAngleDeg, { zGapMm: settings.supportZGapMm, oversizeMm: settings.supportOversizeMm })
          if (supGeo.getAttribute('position')?.count) {
            const sup = new THREE.Mesh(
              supGeo,
              new THREE.MeshStandardMaterial({ color: '#E3AC6E', transparent: true, opacity: 0.45, roughness: 1 }),
            )
            sup.userData.objectId = obj.id
            sup.userData.ownGeometry = true
            group.add(sup)
          }
        }
        group.userData.cacheKey = cacheKey
      }
      // Selection highlight, synced without touching the mesh: primary
      // selection gold, other multi-selected objects steel blue.
      {
        const want = obj.id === selectedId || (selectedIds ?? []).includes(obj.id)
        const existing = group.children.find((c) => c.userData.isSelHelper) as THREE.Line | undefined
        if (want && !existing && group.children[0]) {
          const helper = new THREE.Box3Helper(new THREE.Box3().setFromObject(group.children[0]), new THREE.Color(obj.id === selectedId ? '#E3AC6E' : '#7FA8C9'))
          helper.userData.objectId = obj.id
          helper.userData.isSelHelper = true
          group.add(helper)
        } else if (!want && existing) {
          group.remove(existing)
          ;(existing.material as THREE.Material).dispose()
          existing.geometry.dispose()
        } else if (want && existing) {
          ;(existing.material as THREE.LineBasicMaterial).color.set(obj.id === selectedId ? '#E3AC6E' : '#7FA8C9')
        }
      }
      if (!rt.dragging) {
        group.position.set(obj.position.x, obj.position.y, obj.position.z)
        group.rotation.set(obj.rotation.x, obj.rotation.y, obj.rotation.z)
        // Negative scale is the Mirror tools: keep the sign, guard only zero.
        group.scale.set(obj.scale.x || 1, obj.scale.y || 1, obj.scale.z || 1)
      }
      group.visible = obj.visible
      const mainMesh = group.children[0]
      if (mainMesh) mainMesh.visible = obj.visible && !(preview && !previewGhost && obj.id === selectedId)
    }
    for (const [id, group] of [...rt.groups.entries()]) {
      if (!seen.has(id)) {
        if (rt.tc.object === group) rt.tc.detach()
        rt.scene.remove(group)
        rt.groups.delete(id)
      }
    }
    const selGroup = selectedId ? rt.groups.get(selectedId) : undefined
    if (selGroup && !preview) {
      if (rt.tc.object !== selGroup) rt.tc.attach(selGroup)
    } else if (rt.tc.object) rt.tc.detach()
    // Dimension frame + drag handles around the selected object.
    while (rt.dimGroup.children.length) rt.dimGroup.remove(rt.dimGroup.children[0])
    rt.dimBox = null
    if (selGroup && !preview) {
      const box = new THREE.Box3().setFromObject(selGroup)
      if (isFinite(box.min.x)) {
        rt.dimBox = box
        rt.dimGroup.add(new THREE.Box3Helper(box, new THREE.Color('#F2C230')))
        const center = box.getCenter(new THREE.Vector3())
        const size = box.getSize(new THREE.Vector3())
        const r = Math.max(3.5, Math.min(9, Math.max(size.x, size.y, size.z) * 0.028))
        const colors = { x: '#E86A5A', y: '#7BC47F', z: '#5AA0E8' } as const
        for (const axis of ['x', 'y', 'z'] as const) {
          for (const sign of [1, -1] as const) {
            const pos = center.clone()
            pos[axis] = sign > 0 ? box.max[axis] : box.min[axis]
            const handle = new THREE.Mesh(
              new THREE.SphereGeometry(r, 14, 10),
              new THREE.MeshBasicMaterial({ color: colors[axis], depthTest: false, transparent: true, opacity: 0.95 }),
            )
            handle.position.copy(pos)
            handle.renderOrder = 30
            handle.userData.dimAxis = axis
            handle.userData.dimSign = sign
            rt.dimGroup.add(handle)
          }
        }
      }
    }
  }, [objects, selectedId, preview, previewGhost, settings])

  return <div ref={mountRef} style={{ width: '100%', height: '100%' }} />
}
