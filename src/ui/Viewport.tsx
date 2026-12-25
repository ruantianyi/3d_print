import { useEffect, useRef } from 'react'
import * as THREE from 'three'
import { OrbitControls } from 'three/addons/controls/OrbitControls.js'
import type { PrintSettings, SceneObject } from '../types'
import { generateModel } from '../geometry/generators'
import { buildSupportPillars } from '../geometry/orient'
import { recipeById } from '../wood/recipes'
import { baseHex, generateWoodCanvas } from '../wood/texture'

interface Props {
  objects: SceneObject[]
  selectedId: string | null
  onSelect: (id: string) => void
  settings: PrintSettings
}

const geoCache = new Map<string, THREE.BufferGeometry>()

export function getObjectGeometry(obj: SceneObject): THREE.BufferGeometry {
  const key = `${obj.kind}:${obj.seed}`
  let g = geoCache.get(key)
  if (!g) {
    g = generateModel(obj.kind, obj.seed).geometry
    geoCache.set(key, g)
  }
  return g
}

export function registerUploadedGeometry(obj: SceneObject, geometry: THREE.BufferGeometry): void {
  geoCache.set(`${obj.kind}:${obj.seed}`, geometry)
}

function buildMaterial(obj: SceneObject): THREE.Material {
  const recipe = recipeById(obj.recipeId)
  if (obj.textureMode === 'none') {
    return new THREE.MeshStandardMaterial({ color: baseHex(recipe), roughness: 0.85, metalness: 0 })
  }
  const size = obj.textureMode === 'full' ? 1024 : 512
  const sideCanvas = generateWoodCanvas(recipe, obj.seed, { size, face: 'side', mode: obj.textureMode })
  const sideTex = new THREE.CanvasTexture(sideCanvas)
  sideTex.colorSpace = THREE.SRGBColorSpace
  sideTex.wrapS = THREE.RepeatWrapping
  sideTex.wrapT = THREE.RepeatWrapping
  sideTex.anisotropy = 4
  const mat = new THREE.MeshStandardMaterial({
    map: sideTex,
    roughness: obj.textureMode === 'full' ? 0.72 : 0.8,
    metalness: 0,
  })
  if (obj.textureMode === 'full') {
    const bumpTex = new THREE.CanvasTexture(sideCanvas)
    bumpTex.wrapS = THREE.RepeatWrapping
    bumpTex.wrapT = THREE.RepeatWrapping
    mat.bumpMap = bumpTex
    mat.bumpScale = 0.7
  }
  return mat
}

export default function Viewport({ objects, selectedId, onSelect }: Props) {
  const mountRef = useRef<HTMLDivElement>(null)
  const stateRef = useRef<{
    renderer: THREE.WebGLRenderer
    scene: THREE.Scene
    groups: Map<string, THREE.Group>
    raycaster: THREE.Raycaster
    pointer: THREE.Vector2
  } | null>(null)
  const cbRef = useRef(onSelect)
  cbRef.current = onSelect

  useEffect(() => {
    const mount = mountRef.current
    if (!mount) return
    const renderer = new THREE.WebGLRenderer({ antialias: true })
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2))
    mount.appendChild(renderer.domElement)
    const scene = new THREE.Scene()
    scene.background = new THREE.Color('#0B0E12')
    const camera = new THREE.PerspectiveCamera(45, 1, 1, 5000)
    camera.up.set(0, 0, 1)
    camera.position.set(400, -300, 240)
    const controls = new OrbitControls(camera, renderer.domElement)
    controls.target.set(160, 0, 20)
    scene.add(new THREE.HemisphereLight(0xffffff, 0x223044, 1.1))
    const dir = new THREE.DirectionalLight(0xffffff, 2.2)
    dir.position.set(180, -120, 320)
    scene.add(dir)
    const bed = new THREE.Mesh(
      new THREE.PlaneGeometry(420, 420),
      new THREE.MeshStandardMaterial({ color: '#161B22', roughness: 1 }),
    )
    scene.add(bed)
    const grid = new THREE.GridHelper(420, 42, 0x2a3442, 0x1c232e)
    grid.rotation.x = Math.PI / 2
    grid.position.z = 0.2
    scene.add(grid)
    const groups = new Map<string, THREE.Group>()
    const raycaster = new THREE.Raycaster()
    const pointer = new THREE.Vector2()
    stateRef.current = { renderer, scene, groups, raycaster, pointer }

    const onClick = (e: MouseEvent) => {
      const rect = renderer.domElement.getBoundingClientRect()
      pointer.x = ((e.clientX - rect.left) / rect.width) * 2 - 1
      pointer.y = -((e.clientY - rect.top) / rect.height) * 2 + 1
      raycaster.setFromCamera(pointer, camera)
      const meshes: THREE.Object3D[] = []
      groups.forEach((g) => g.traverse((c) => { if ((c as THREE.Mesh).isMesh) meshes.push(c) }))
      const hit = raycaster.intersectObjects(meshes, false)[0]
      if (hit) {
        let o: THREE.Object3D | null = hit.object
        while (o && !o.userData.objectId) o = o.parent
        if (o) cbRef.current(o.userData.objectId as string)
      }
    }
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
      renderer.domElement.removeEventListener('click', onClick)
      controls.dispose()
      renderer.dispose()
      mount.removeChild(renderer.domElement)
      stateRef.current = null
    }
  }, [])

  useEffect(() => {
    const st = stateRef.current
    if (!st) return
    const seen = new Set<string>()
    for (const obj of objects) {
      seen.add(obj.id)
      let group = st.groups.get(obj.id)
      if (!group) {
        group = new THREE.Group()
        group.userData.objectId = obj.id
        st.groups.set(obj.id, group)
        st.scene.add(group)
      }
      const cacheKey = `${obj.kind}:${obj.seed}:${obj.recipeId}:${obj.textureMode}:${obj.supports}:${obj.id === selectedId}`
      if (group.userData.cacheKey !== cacheKey) {
        while (group.children.length) {
          const child = group.children.pop() as THREE.Mesh
          group.remove(child)
          child.geometry?.dispose()
          const m = child.material as THREE.Material | THREE.Material[]
          if (Array.isArray(m)) m.forEach((x) => x.dispose())
          else m?.dispose()
        }
        const geo = getObjectGeometry(obj)
        const mesh = new THREE.Mesh(geo, buildMaterial(obj))
        mesh.userData.objectId = obj.id
        group.add(mesh)
        if (obj.supports) {
          const supGeo = buildSupportPillars(geo)
          if (supGeo.getAttribute('position')?.count) {
            const sup = new THREE.Mesh(
              supGeo,
              new THREE.MeshStandardMaterial({ color: '#E3AC6E', transparent: true, opacity: 0.45, roughness: 1 }),
            )
            sup.userData.objectId = obj.id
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
      group.position.set(obj.position.x, obj.position.y, obj.position.z)
      group.rotation.set(obj.rotation.x, obj.rotation.y, obj.rotation.z)
      group.scale.set(obj.scale.x, obj.scale.y, obj.scale.z)
      group.visible = obj.visible
    }
    for (const [id, group] of [...st.groups.entries()]) {
      if (!seen.has(id)) {
        st.scene.remove(group)
        st.groups.delete(id)
      }
    }
  }, [objects, selectedId])

  return <div ref={mountRef} style={{ width: '100%', height: '100%' }} />
}
