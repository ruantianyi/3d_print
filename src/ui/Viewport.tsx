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
export type ViewKind = 'iso' | 'front' | 'top' | 'fit'

interface Props {
  lightMode?: boolean
  objects: SceneObject[]
  selectedId: string | null
  onSelect: (id: string) => void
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
}

const geoCache = new Map<string, THREE.BufferGeometry>()

export function getObjectGeometry(obj: SceneObject): THREE.BufferGeometry {
  const bevelKey = obj.bevel ? `${obj.bevel.pxpy},${obj.bevel.nxpy},${obj.bevel.nxny},${obj.bevel.pxny}` : 'std'
  const key = obj.kind === 'track' ? `track:${obj.trackShapeId}:${bevelKey}` : `${obj.kind}:${obj.seed}:${obj.potVariant ?? 0}`
  let g = geoCache.get(key)
  if (!g) {
    g = obj.kind === 'track' && obj.trackShapeId
      ? buildTrackGeometry(trackShapeById(obj.trackShapeId), obj.bevel)
      : generateModel(obj.kind, obj.seed, obj.potVariant ?? 0).geometry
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
    const mat = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.55, metalness: 0.05 })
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
  const maps = generateWoodMaps(recipe, obj.seed, { size: 1024, face: 'side', mode: obj.textureMode })
  const sideTex = new THREE.CanvasTexture(maps.color)
  sideTex.colorSpace = THREE.SRGBColorSpace
  sideTex.wrapS = THREE.RepeatWrapping
  sideTex.wrapT = THREE.RepeatWrapping
  sideTex.anisotropy = 4
  // Adjustable grain direction: rotate the texture itself.
  const grainRad = ((obj.grainAngleDeg ?? 0) * Math.PI) / 180
  sideTex.center.set(0.5, 0.5)
  sideTex.rotation = grainRad
  const mat = new THREE.MeshStandardMaterial({
    map: sideTex,
    roughness: obj.textureMode === 'full' ? 0.58 : obj.textureMode === 'simple' ? 0.74 : 0.9,
    metalness: 0,
  })
  if (maps.bump) {
    const bumpTex = new THREE.CanvasTexture(maps.bump)
    bumpTex.wrapS = THREE.RepeatWrapping
    bumpTex.wrapT = THREE.RepeatWrapping
    bumpTex.center.set(0.5, 0.5)
    bumpTex.rotation = grainRad
    mat.bumpMap = bumpTex
    // Deliberately far apart so the modes are VISIBLE in the editor:
    // Full has deep pore relief, Simple a light touch, None (no bump) flat.
    mat.bumpScale = obj.textureMode === 'full' ? 2.4 : 0.45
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
}

export default function Viewport({ lightMode, objects, selectedId, onSelect, settings, transformMode, onTransformChange, viewSignal, preview, previewGhost }: Props) {
  const mountRef = useRef<HTMLDivElement>(null)
  const rtRef = useRef<Rt | null>(null)
  const cbRef = useRef({ onSelect, onTransformChange })
  cbRef.current = { onSelect, onTransformChange }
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
    controls.maxPolarAngle = Math.PI * 0.52
    controls.minDistance = 60
    controls.maxDistance = 1400
    // Navigation scheme: drag = rotate view, Ctrl+drag (or right-drag) = pan
    // (move the view sideways without rotating), wheel = zoom.
    controls.mouseButtons = { LEFT: THREE.MOUSE.ROTATE, MIDDLE: THREE.MOUSE.DOLLY, RIGHT: THREE.MOUSE.PAN }
    controls.touches = { ONE: THREE.TOUCH.ROTATE, TWO: THREE.TOUCH.DOLLY_PAN }
    const setLeftDragPans = (pan: boolean) => {
      if (controls.mouseButtons) controls.mouseButtons.LEFT = pan ? THREE.MOUSE.PAN : THREE.MOUSE.ROTATE
      renderer.domElement.style.cursor = pan ? 'move' : ''
    }
    const onCtrlDown = (e: KeyboardEvent) => { if (e.key === 'Control' || e.key === 'Meta') setLeftDragPans(true) }
    const onCtrlUp = (e: KeyboardEvent) => { if (e.key === 'Control' || e.key === 'Meta') setLeftDragPans(false) }
    // Capture on the mount runs before OrbitControls sees the pointerdown,
    // so Ctrl held at drag-start switches this drag to pan.
    const onDownCapture = (e: PointerEvent) => { if (e.button === 0) setLeftDragPans(e.ctrlKey || e.metaKey) }
    const onUpRestore = (e: PointerEvent) => { if (e.button === 0 && !e.ctrlKey && !e.metaKey) setLeftDragPans(false) }
    window.addEventListener('keydown', onCtrlDown)
    window.addEventListener('keyup', onCtrlUp)
    window.addEventListener('pointerup', onUpRestore)
    mount.addEventListener('pointerdown', onDownCapture, true)
    // Bulletproof Ctrl+drag pan: while Ctrl is held we pan the camera
    // MANUALLY and OrbitControls is disabled, so rotation cannot happen no
    // matter how the controls' internal button mapping behaves.
    let ctrlPan: { x: number; y: number } | null = null
    const onCtrlPanDown = (e: PointerEvent) => {
      if (e.button !== 0 || !(e.ctrlKey || e.metaKey)) return
      ctrlPan = { x: e.clientX, y: e.clientY }
      controls.enabled = false
      tc.enabled = false
      renderer.domElement.style.cursor = 'move'
      e.preventDefault()
      e.stopPropagation()
    }
    const onCtrlPanMove = (e: PointerEvent) => {
      if (!ctrlPan) return
      const dx = e.clientX - ctrlPan.x
      const dy = e.clientY - ctrlPan.y
      ctrlPan = { x: e.clientX, y: e.clientY }
      const dist = camera.position.distanceTo(controls.target)
      const s = dist * 0.0016
      const right = new THREE.Vector3().setFromMatrixColumn(camera.matrix, 0)
      const up = new THREE.Vector3().setFromMatrixColumn(camera.matrix, 1)
      const offset = right.multiplyScalar(-dx * s).add(up.multiplyScalar(dy * s))
      camera.position.add(offset)
      controls.target.add(offset)
    }
    const onCtrlPanUp = (e: PointerEvent) => {
      if (!ctrlPan) return
      ctrlPan = null
      if (e.button === 0) {
        controls.enabled = true
        tc.enabled = true
        renderer.domElement.style.cursor = ''
      }
    }
    mount.addEventListener('pointerdown', onCtrlPanDown, true)
    window.addEventListener('pointermove', onCtrlPanMove)
    window.addEventListener('pointerup', onCtrlPanUp)

    scene.add(new THREE.HemisphereLight(0xffffff, 0x223044, 1.15))
    const dir = new THREE.DirectionalLight(0xfff2df, 2.4)
    dir.position.set(190, -140, 330)
    dir.castShadow = true
    dir.shadow.mapSize.set(2048, 2048)
    dir.shadow.camera.left = -260; dir.shadow.camera.right = 260
    dir.shadow.camera.top = 260; dir.shadow.camera.bottom = -260
    scene.add(dir)
    const fill = new THREE.DirectionalLight(0xbfd4ff, 0.55)
    fill.position.set(-220, 180, 160)
    scene.add(fill)

    const bedMat = new THREE.MeshStandardMaterial({ color: '#171D26', roughness: 0.95 })
    const bed = new THREE.Mesh(new THREE.PlaneGeometry(420, 420), bedMat)
    bed.receiveShadow = true
    scene.add(bed)
    const edge = new THREE.LineSegments(
      new THREE.EdgesGeometry(new THREE.PlaneGeometry(420, 420)),
      new THREE.LineBasicMaterial({ color: 0xe3ac6e, transparent: true, opacity: 0.55 }),
    )
    edge.position.z = 0.3
    scene.add(edge)
    const grid = new THREE.GridHelper(420, 42, 0x2e3947, 0x1c232e)
    grid.rotation.x = Math.PI / 2
    grid.position.z = 0.2
    scene.add(grid)
    const axes = new THREE.AxesHelper(54)
    axes.position.set(-204, -204, 1)
    scene.add(axes)

    const tc = new TransformControls(camera, renderer.domElement)
    tc.setSize(0.85)
    scene.add(tc.getHelper())
    const groups = new Map<string, THREE.Group>()
    const previewGroup = new THREE.Group()
    scene.add(previewGroup)
    const rt: Rt = {
      renderer, scene, camera, controls, tc, groups,
      raycaster: new THREE.Raycaster(), pointer: new THREE.Vector2(), dragging: false,
      previewGroup, previewLine: null, previewSupports: null, bedMat,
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
        if (o) cbRef.current.onSelect(o.userData.objectId as string)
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
      window.removeEventListener('keydown', onCtrlDown)
      window.removeEventListener('keyup', onCtrlUp)
      window.removeEventListener('pointerup', onUpRestore)
      mount.removeEventListener('pointerdown', onDownCapture, true)
      mount.removeEventListener('pointerdown', onCtrlPanDown, true)
      window.removeEventListener('pointermove', onCtrlPanMove)
      window.removeEventListener('pointerup', onCtrlPanUp)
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
    if (sel) {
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
      new THREE.Vector3(0.62, -0.72, 0.52)
    rt.camera.position.copy(center).addScaledVector(dirv.normalize(), dist)
    rt.controls.target.copy(center)
    rt.controls.update()
  }, [viewSignal, selectedId])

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
      const cacheKey = `${obj.kind}:${obj.seed}:${obj.potVariant ?? 0}:${obj.recipeId}:${obj.textureMode}:${obj.grainAngleDeg ?? 0}:${obj.colorPattern ?? 'wood'}:${obj.patternRelief ?? 'flat'}:${obj.supports}:${obj.id === selectedId}:${obj.bevel ? `${obj.bevel.pxpy},${obj.bevel.nxpy},${obj.bevel.nxny},${obj.bevel.pxny}` : ''}:${settings.overhangAngleDeg}`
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
        if (obj.id === selectedId) {
          const box = new THREE.Box3().setFromObject(mesh)
          const helper = new THREE.Box3Helper(box, new THREE.Color('#E3AC6E'))
          helper.userData.objectId = obj.id
          group.add(helper)
        }
        group.userData.cacheKey = cacheKey
      }
      if (!rt.dragging) {
        group.position.set(obj.position.x, obj.position.y, obj.position.z)
        group.rotation.set(obj.rotation.x, obj.rotation.y, obj.rotation.z)
        group.scale.set(Math.max(0.05, obj.scale.x), Math.max(0.05, obj.scale.y), Math.max(0.05, obj.scale.z))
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
  }, [objects, selectedId, preview, previewGhost, settings])

  return <div ref={mountRef} style={{ width: '100%', height: '100%' }} />
}
