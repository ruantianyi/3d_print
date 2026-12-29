import { useEffect, useMemo, useRef, useState } from 'react'
import * as THREE from 'three'
import { DEFAULT_PRINT_SETTINGS, type ModelKind, type PrintSettings, type SceneObject, type TextureMode } from './types'
import { PRINTER, filamentById, oppositeSupportFilamentId } from './printer'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { FLOWER_POT_VARIANTS, FLOWER_STAND_VARIANTS, MODEL_CATALOG, generateModel } from './geometry/generators'
import { autoOrient, buildSupportPillars, layFlat, makeSupportFree, overhangRatio } from './geometry/orient'
import { expectedTrackSize, measureGeometry, sliceModel, verifyDimensions } from './print/preview'
import PreviewPanel from './ui/PreviewPanel'
import { importSTL } from './geometry/stl-import'
import { recipeById } from './wood/recipes'
import { exportSTL } from './export/stl'
import { generateGCode } from './export/gcode'
import { export3MF } from './export/threemf'
import { downloadBlob } from './export/download'
import { executeTool, type StudioActions } from './ai/tools'
import Viewport, { getObjectGeometry, registerUploadedGeometry, type TransformMode, type ViewKind } from './ui/Viewport'
import LibraryPanel from './ui/LibraryPanel'
import TrackLibrary from './ui/TrackLibrary'
import { TRACK_SHAPES, trackShapeById, type TrackShape } from './track/catalog'
import { PATTERNS } from './pattern/futuristic'
import InspectorPanel from './ui/InspectorPanel'
import ChatPanel from './ui/ChatPanel'

let nextId = 1

function makeObject(kind: ModelKind, seed = 7): SceneObject {
  const cat = MODEL_CATALOG.find((m) => m.kind === kind)
  const id = `obj-${nextId++}`
  return {
    id,
    name: `${cat?.label ?? kind}${id.replace('obj-', ' ')}`,
    kind,
    seed,
    recipeId: cat?.defaultRecipeId ?? 'red-oak',
    // Never black by default: everything starts in light Red Oak wood so it
    // is visible on the dark bed. Black-based patterns are opt-in only.
    colorPattern: 'wood',
    textureMode: 'full',
    position: { x: 0, y: 0, z: 0 },
    rotation: { x: 0, y: 0, z: 0 },
    scale: { x: 1, y: 1, z: 1 },
    supports: false,
    visible: true,
  }
}

function transformedGeometry(obj: SceneObject): THREE.BufferGeometry {
  let geo = getObjectGeometry(obj).clone()
  if (obj.textureMode === 'none') geo = makeSupportFree(geo)
  const m = new THREE.Matrix4().compose(
    new THREE.Vector3(obj.position.x, obj.position.y, obj.position.z),
    new THREE.Quaternion().setFromEuler(new THREE.Euler(obj.rotation.x, obj.rotation.y, obj.rotation.z)),
    new THREE.Vector3(obj.scale.x, obj.scale.y, obj.scale.z),
  )
  geo.applyMatrix4(m)
  return geo
}

interface DesignSnapshot { objects: SceneObject[]; settings: PrintSettings; selectedId: string | null }
const AUTOSAVE_KEY = 'kws-autosave-v1'
const DESIGNS_KEY = 'kws-designs-v1'
function loadJson<T>(key: string): T | null {
  try { const raw = localStorage.getItem(key); return raw ? (JSON.parse(raw) as T) : null } catch { return null }
}
function validObjects(v: unknown): SceneObject[] | null {
  if (!Array.isArray(v)) return null
  const ok = v.filter((o) => o && typeof o.id === 'string' && typeof o.kind === 'string' && o.position && o.rotation && o.scale) as SceneObject[]
  return ok
}

export default function App() {
  const [savedAt, setSavedAt] = useState<string>('')
  const [designName, setDesignName] = useState<string>(() => loadJson<{ designName?: string }>(AUTOSAVE_KEY)?.designName || 'Untitled design')
  const [designList, setDesignList] = useState<string[]>(() => {
    const d = loadJson<Record<string, unknown>>(DESIGNS_KEY)
    const cur = loadJson<{ designName?: string }>(AUTOSAVE_KEY)?.designName || 'Untitled design'
    const names = d ? Object.keys(d) : []
    return names.includes(cur) ? names : [cur, ...names]
  })
  const [objects, setObjects] = useState<SceneObject[]>(() => {
    const snap = loadJson<DesignSnapshot & { designName?: string }>(AUTOSAVE_KEY)
    const loaded = snap ? validObjects(snap.objects) : null
    if (loaded) {
      const maxId = loaded.reduce((m, o) => Math.max(m, Number(String(o.id).replace('obj-', '')) || 0), 0)
      nextId = Math.max(nextId, maxId + 1)
      return loaded
    }
    return [makeObject('test-tile', 7)]
  })
  const [selectedId, setSelectedId] = useState<string | null>(() => loadJson<DesignSnapshot>(AUTOSAVE_KEY)?.selectedId ?? 'obj-1')
  const [settings, setSettings] = useState<PrintSettings>(() => ({ ...DEFAULT_PRINT_SETTINGS, ...(loadJson<DesignSnapshot>(AUTOSAVE_KEY)?.settings ?? {}) }))
  const [chatOpen, setChatOpen] = useState(false)
  const [lightMode, setLightMode] = useState<boolean>(() => {
    if (new URLSearchParams(window.location.search).get('light') === '1') return true
    try { return localStorage.getItem('kws-light') === '1' } catch { return false }
  })
  useEffect(() => {
    document.body.classList.toggle('light', lightMode)
    try { localStorage.setItem('kws-light', lightMode ? '1' : '0') } catch { /* file:// may restrict */ }
  }, [lightMode])
  const [banner, setBanner] = useState('')
  const [leftTab, setLeftTab] = useState<'studio' | 'tracks'>(() => (new URLSearchParams(window.location.search).get('tab') === 'tracks' ? 'tracks' : 'studio'))
  const [viewMode, setViewMode] = useState<'model' | 'preview'>(() => (new URLSearchParams(window.location.search).get('preview') === '1' ? 'preview' : 'model'))
  const [previewLayer, setPreviewLayer] = useState<number | null>(null)
  const [showPreviewSupports, setShowPreviewSupports] = useState(true)
  const [previewGhost, setPreviewGhost] = useState(false)
  const [transformMode, setTransformMode] = useState<TransformMode>('translate')
  const [viewSignal, setViewSignal] = useState<{ view: ViewKind; n: number } | null>(null)
  const goView = (view: ViewKind) => setViewSignal((s) => ({ view, n: (s?.n ?? 0) + 1 }))
  const selected = objects.find((o) => o.id === selectedId) ?? null
  const objectsRef = useRef(objects)
  objectsRef.current = objects
  const selectedRef = useRef(selectedId)
  selectedRef.current = selectedId
  const settingsRef = useRef(settings)
  settingsRef.current = settings

  const [selectedIds, setSelectedIds] = useState<string[]>([])
  const [fitArmed, setFitArmed] = useState(false)
  const [fitFirstKey, setFitFirstKey] = useState<string | null>(null)
  const [groupPickMode, setGroupPickMode] = useState(false)

  /** Group button behavior: with 2+ already selected, group immediately.
   *  With 0-1 selected, enter picking mode: user clicks every object they
   *  want, then clicks Done to create the group. */
  const onGroupButton = () => {
    if (selectedIds.length >= 2) { makeGroupFromSelected(); return }
    setGroupPickMode(true)
    setSelectedIds(selectedId ? [selectedId] : [])
    setBanner('Picking group members: click every object you want in the group (click again to remove one), then press Done — group them.')
  }
  const finishGroupPick = () => {
    if (selectedIds.length >= 2) {
      makeGroupFromSelected()
    } else {
      setBanner('A group needs at least 2 objects — keep clicking, or Cancel.')
      return
    }
    setGroupPickMode(false)
  }

  const patchObject = (id: string, patch: Partial<SceneObject>) =>
    setObjects((os) => {
      const src = os.find((o) => o.id === id)
      // Grouped objects follow position moves together.
      const dx = src && patch.position ? patch.position.x - src.position.x : 0
      const dy = src && patch.position ? patch.position.y - src.position.y : 0
      const dz = src && patch.position ? patch.position.z - src.position.z : 0
      return os.map((o) => {
        if (o.id === id) return { ...o, ...patch }
        if (src?.groupId && o.groupId === src.groupId && patch.position) {
          return { ...o, position: { x: o.position.x + dx, y: o.position.y + dy, z: o.position.z + dz } }
        }
        return o
      })
    })
  const patchSettings = (patch: Partial<PrintSettings>) => setSettings((s) => ({ ...s, ...patch }))

  const groupKeyOf = (o: SceneObject) => o.groupId ?? o.id
  const makeGroupFromSelected = () => {
    const ids = selectedIds.length ? selectedIds : (selectedId ? [selectedId] : [])
    if (ids.length < 2) { setBanner('Shift+click at least 2 objects to make a group first.'); return }
    const gid = `group-${nextId++}`
    setObjects((os) => os.map((o) => (ids.includes(o.id) ? { ...o, groupId: gid } : o)))
    setBanner(`Grouped ${ids.length} objects — they now move and auto-fit together.`)
  }
  const ungroupSelected = () => {
    if (!selected) return
    const key = groupKeyOf(selected)
    setObjects((os) => os.map((o) => (groupKeyOf(o) === key ? { ...o, groupId: undefined } : o)))
  }

  /** Move every member of group B by a Z-rotation about a pivot + translation.
   *  Rotating about the pivot keeps the pivot (the connector port) fixed;
   *  then translate by (to - pivot) so the port lands exactly on target. */
  const moveGroup = (members: SceneObject[], deltaDeg: number, pivot: { x: number; y: number }, to: { x: number; y: number }) => {
    const rad = (deltaDeg * Math.PI) / 180
    const cos = Math.cos(rad)
    const sin = Math.sin(rad)
    setObjects((os) => os.map((o) => {
      if (!members.some((m) => m.id === o.id)) return o
      const px = o.position.x - pivot.x
      const py = o.position.y - pivot.y
      return {
        ...o,
        position: { x: pivot.x + px * cos - py * sin + (to.x - pivot.x), y: pivot.y + px * sin + py * cos + (to.y - pivot.y), z: o.position.z },
        rotation: { ...o.rotation, z: o.rotation.z + rad }, // rotation stored in radians
      }
    }))
  }

  const portWorld = (o: SceneObject, port: { x: number; y: number; headingDeg: number }) => {
    // SceneObject.rotation is RADIANS; port headings are DEGREES. Convert.
    const rad = o.rotation.z
    const lx = port.x * o.scale.x
    const ly = port.y * o.scale.y
    return {
      x: o.position.x + lx * Math.cos(rad) - ly * Math.sin(rad),
      y: o.position.y + lx * Math.sin(rad) + ly * Math.cos(rad),
      headingDeg: port.headingDeg + (o.rotation.z * 180) / Math.PI,
    }
  }
  const normDeg = (d: number) => ((d % 360) + 540) % 360 - 180

  /** Auto-fit: mate group B onto group A as well as possible. Track ports
   *  mate exactly (with the smallest rotation needed); a pot seats into its
   *  stand; anything else stacks centered on top. Minor centering/rotation
   *  adjustments are part of the fit. */
  const fitGroups = (keyA: string, keyB: string) => {
    const all = objectsRef.current
    const A = all.filter((o) => groupKeyOf(o) === keyA)
    const B = all.filter((o) => groupKeyOf(o) === keyB)
    if (!A.length || !B.length || keyA === keyB) return
    // Track <-> track: exact port mating.
    let best: { aObj: SceneObject; bObj: SceneObject; aPort: { x: number; y: number; headingDeg: number; gender: string }; bPort: { x: number; y: number; headingDeg: number; gender: string }; delta: number; dist: number } | null = null
    for (const a of A) {
      if (a.kind !== 'track' || !a.trackShapeId) continue
      for (const b of B) {
        if (b.kind !== 'track' || !b.trackShapeId) continue
        for (const pa of trackShapeById(a.trackShapeId).ports) {
          for (const pb of trackShapeById(b.trackShapeId).ports) {
            if (pa.gender === pb.gender) continue
            const aw = portWorld(a, pa)
            const bw = portWorld(b, pb)
            const delta = normDeg(aw.headingDeg + 180 - bw.headingDeg)
            const dist = Math.hypot(aw.x - bw.x, aw.y - bw.y)
            const score = Math.abs(delta) * 10 + dist
            if (!best || score < Math.abs(best.delta) * 10 + best.dist) best = { aObj: a, bObj: b, aPort: pa, bPort: pb, delta, dist }
          }
        }
      }
    }
    if (best) {
      const picked: NonNullable<typeof best> = best
      const aw = portWorld(picked.aObj, picked.aPort)
      const bw = portWorld(picked.bObj, picked.bPort)
      moveGroup(B, picked.delta, { x: bw.x, y: bw.y }, { x: aw.x, y: aw.y })
      setBanner(`Auto-fit: mated ${picked.bObj.name} to ${picked.aObj.name} at their connectors (rotated ${picked.delta.toFixed(1)}°, moved ${picked.dist.toFixed(0)} mm). Fit is exact at the ports.`)
      return
    }
    // Pot <-> stand: seat centered, pot at stand-top height.
    const pot = [...A, ...B].find((o) => o.kind === 'flower-pot')
    const stand = [...A, ...B].find((o) => o.kind === 'flower-pot-cover')
    if (pot && stand) {
      const sv = FLOWER_STAND_VARIANTS[stand.potVariant ?? 0]
      const standTop = (sv.pedestal ? 8 : 0) + sv.baseH
      const potInB = B.some((o) => o.id === pot.id)
      const standInB = B.some((o) => o.id === stand.id)
      const dx = pot.position.x - stand.position.x
      const dy = pot.position.y - stand.position.y
      setObjects((os) => os.map((o) => {
        if (standInB && B.some((m) => m.id === o.id)) {
          // Move the stand (group B) under the pot, then seat the pot.
          return { ...o, position: { x: o.position.x + dx, y: o.position.y + dy, z: o.position.z } }
        }
        if (potInB && B.some((m) => m.id === o.id)) {
          return { ...o, position: { x: o.position.x - dx, y: o.position.y - dy, z: o.position.z } }
        }
        return o
      }))
      setObjects((os) => os.map((o) => (o.id === pot.id ? { ...o, position: { ...o.position, z: stand.position.z + standTop } } : o)))
      setBanner(`Auto-fit: ${pot.name} seated in ${stand.name} (centered, pot base at stand top ${standTop} mm, pegs in the drainage holes).`)
      return
    }
    // Generic: center B on A and stack it on top of A.
    const boxOf = (o: SceneObject) => {
      const g = transformedGeometry(o)
      g.computeBoundingBox()
      const bb = g.boundingBox!
      return { cx: (bb.min.x + bb.max.x) / 2, cy: (bb.min.y + bb.max.y) / 2, top: bb.max.z, bottom: bb.min.z }
    }
    const aBox = boxOf(A[0])
    const bBoxes = B.map(boxOf)
    const bCx = bBoxes.reduce((s, b) => s + b.cx, 0) / bBoxes.length
    const bCy = bBoxes.reduce((s, b) => s + b.cy, 0) / bBoxes.length
    const bBottom = Math.min(...bBoxes.map((b) => b.bottom))
    const dx = aBox.cx - bCx
    const dy = aBox.cy - bCy
    const dz = aBox.top - bBottom
    setObjects((os) => os.map((o) => (B.some((m) => m.id === o.id) ? { ...o, position: { x: o.position.x + dx, y: o.position.y + dy, z: o.position.z + dz } } : o)))
    setBanner(`Auto-fit: centered and stacked ${B[0].name} on ${A[0].name}. (Exact connector mating works for tracks and pot+stand; other shapes stack centered.)`)
  }

  const handleSelect = (id: string, additive?: boolean) => {
    const obj = objectsRef.current.find((o) => o.id === id)
    if (!obj) return
    if (groupPickMode) {
      // Picking group members: every click toggles that object in/out.
      setSelectedId(id)
      setSelectedIds((ids) => (ids.includes(id) ? ids.filter((x) => x !== id) : [...ids, id]))
      return
    }
    if (fitArmed) {
      const key = groupKeyOf(obj)
      if (!fitFirstKey) {
        setFitFirstKey(key)
        setSelectedId(id)
        setBanner(`Auto-fit: first picked ${obj.name}${obj.groupId ? ' (whole group)' : ''}. Now click the object or group to fit onto it.`)
      } else if (key !== fitFirstKey) {
        fitGroups(fitFirstKey, key)
        setFitArmed(false)
        setFitFirstKey(null)
        setSelectedId(id)
      }
      return
    }
    setSelectedId(id)
    if (additive) {
      setSelectedIds((ids) => (ids.includes(id) ? ids.filter((x) => x !== id) : [...ids, id]))
    } else {
      setSelectedIds([id])
    }
  }

  const deleteSelected = () => {
    const id = selectedRef.current
    if (!id) return
    setObjects((os) => os.filter((o) => o.id !== id))
    setSelectedId(null)
    setSelectedIds([])
  }
  // Delete / Backspace removes the selected model — but never while typing
  // in a field (there Backspace is just text editing).
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Delete' && e.key !== 'Backspace') return
      const t = e.target as HTMLElement | null
      if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT' || t.isContentEditable)) return
      if (!selectedRef.current) return
      e.preventDefault()
      deleteSelected()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // Supports are always the opposite material (PLA<->PETG don't stick):
  // auto-correct the support filament whenever the part filament changes.
  useEffect(() => {
    const fixed = oppositeSupportFilamentId(settings.filamentId, settings.supportFilamentId)
    if (fixed !== settings.supportFilamentId) patchSettings({ supportFilamentId: fixed })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [settings.filamentId, settings.supportFilamentId])

  // AUTOSAVE: every change writes itself to this browser (current design +
  // the named design library). No save button, nothing to lose on refresh.
  useEffect(() => {
    const snap: DesignSnapshot & { designName: string } = { designName, objects, settings, selectedId }
    try {
      localStorage.setItem(AUTOSAVE_KEY, JSON.stringify(snap))
      const all = loadJson<Record<string, DesignSnapshot>>(DESIGNS_KEY) ?? {}
      all[designName] = { objects, settings, selectedId }
      localStorage.setItem(DESIGNS_KEY, JSON.stringify(all))
      setSavedAt(new Date().toLocaleTimeString())
    } catch { /* storage full/blocked: keep working in-memory */ }
  }, [objects, settings, selectedId, designName])

  const newDesign = () => {
    const all = loadJson<Record<string, DesignSnapshot>>(DESIGNS_KEY) ?? {}
    let n = designList.length + 1
    let name = `Untitled design ${n}`
    while (all[name] || designList.includes(name)) { n += 1; name = `Untitled design ${n}` }
    const obj = makeObject('test-tile', 7)
    setObjects([obj])
    setSelectedId(obj.id)
    setSettings(DEFAULT_PRINT_SETTINGS)
    setDesignName(name)
    setDesignList((l) => [...l, name])
  }
  const switchDesign = (name: string) => {
    const all = loadJson<Record<string, DesignSnapshot>>(DESIGNS_KEY) ?? {}
    const snap = all[name]
    setDesignName(name)
    if (snap) {
      const loaded = validObjects(snap.objects) ?? []
      const maxId = loaded.reduce((m, o) => Math.max(m, Number(String(o.id).replace('obj-', '')) || 0), 0)
      nextId = Math.max(nextId, maxId + 1)
      setObjects(loaded)
      setSelectedId(snap.selectedId)
      setSettings({ ...DEFAULT_PRINT_SETTINGS, ...snap.settings })
    }
  }
  const deleteDesign = () => {
    if (designList.length <= 1) return
    try {
      const all = loadJson<Record<string, DesignSnapshot>>(DESIGNS_KEY) ?? {}
      delete all[designName]
      localStorage.setItem(DESIGNS_KEY, JSON.stringify(all))
    } catch { /* ignore */ }
    const rest = designList.filter((d) => d !== designName)
    setDesignList(rest)
    switchDesign(rest[0])
  }
  const renameDesign = (name: string) => {
    const trimmed = name.trim()
    if (!trimmed || trimmed === designName) return
    try {
      const all = loadJson<Record<string, DesignSnapshot>>(DESIGNS_KEY) ?? {}
      if (all[designName]) { all[trimmed] = all[designName]; delete all[designName] }
      localStorage.setItem(DESIGNS_KEY, JSON.stringify(all))
    } catch { /* ignore */ }
    setDesignList((l) => l.map((d) => (d === designName ? trimmed : d)))
    setDesignName(trimmed)
  }

  const addModel = (kind: ModelKind) => {
    const obj = makeObject(kind, Math.floor(Math.random() * 100000) + 1)
    // Spread new models so they do not stack exactly on top of each other.
    obj.position = { x: (objectsRef.current.length % 3) * 110 - 110, y: Math.floor(objectsRef.current.length / 3) * 110 - 55, z: 0 }
    setObjects((os) => [...os, obj])
    setSelectedId(obj.id)
    return obj
  }

  const addTrackShape = (shape: TrackShape) => {
    const obj: SceneObject = {
      id: `obj-${nextId++}`, name: shape.name, kind: 'track', trackShapeId: shape.id,
      bevel: shape.supporter ? { pxpy: 2.5, nxpy: 2.5, nxny: 2.5, pxny: 2.5 } : undefined,
      seed: Math.floor(Math.random() * 100000) + 1, recipeId: 'red-oak', textureMode: 'full',
      position: { x: (objectsRef.current.length % 3) * 150 - 150, y: Math.floor(objectsRef.current.length / 3) * 130 - 65, z: 0 },
      rotation: { x: 0, y: 0, z: 0 }, scale: { x: 1, y: 1, z: 1 }, supports: false, visible: true,
    }
    setObjects((os) => [...os, obj])
    setSelectedId(obj.id)
    return obj
  }
  useEffect(() => {
    const onErr = (e: ErrorEvent) => setBanner(`Runtime error: ${e.message}`)
    window.addEventListener('error', onErr)
    return () => window.removeEventListener('error', onErr)
  }, [])

  const deepLinkDone = useRef(false)
  useEffect(() => {
    if (deepLinkDone.current) return
    deepLinkDone.current = true
    const params = new URLSearchParams(window.location.search)
    const add = params.get('add')
    let targetId: string | null = null
    if (add) {
      if (MODEL_CATALOG.some((m) => m.kind === add)) {
        targetId = addModel(add as ModelKind).id
      } else {
        try { targetId = addTrackShape(trackShapeById(add)).id } catch { setBanner(`Unknown shape in link: ${add}`) }
      }
    }
    if (params.get('supports') === '1') {
      const id = targetId ?? selectedRef.current
      if (id) patchObject(id, { supports: true })
    }
    const tex = params.get('tex')
    if (tex === 'full' || tex === 'simple' || tex === 'none') {
      const id = targetId ?? selectedRef.current
      if (id) patchObject(id, { textureMode: tex })
    }
    const pattern = params.get('pattern')
    if (pattern === 'wood' || PATTERNS.some((pat) => pat.id === pattern)) {
      const id = targetId ?? selectedRef.current
      if (id) patchObject(id, { colorPattern: pattern as SceneObject['colorPattern'] })
    }
    const relief = params.get('relief')
    if (relief === 'flat' || relief === 'low' || relief === 'high') {
      const id = targetId ?? selectedRef.current
      if (id) patchObject(id, { patternRelief: relief })
    }
    const variant = params.get('variant')
    if (variant !== null && Number.isFinite(Number(variant))) {
      const id = targetId ?? selectedRef.current
      if (id) patchObject(id, { potVariant: Math.max(0, Math.min(FLOWER_POT_VARIANTS.length - 1, Math.floor(Number(variant)))) })
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const doLayFlat = (id: string) => {
    const obj = objectsRef.current.find((o) => o.id === id)
    if (!obj) return
    const e = layFlat(getObjectGeometry(obj))
    patchObject(id, { rotation: { x: e.x, y: e.y, z: e.z } })
  }
  const doAutoOrient = (id: string) => {
    const obj = objectsRef.current.find((o) => o.id === id)
    if (!obj) return
    const r = autoOrient(getObjectGeometry(obj))
    patchObject(id, { rotation: { x: r.rotation.x, y: r.rotation.y, z: r.rotation.z } })
  }

  const doExport = (format: 'stl' | '3mf' | 'gcode') => {
    const obj = objectsRef.current.find((o) => o.id === selectedRef.current) ?? objectsRef.current[0]
    if (!obj) { setBanner('Nothing to export yet — generate a model first.'); return }
    const s = settingsRef.current
    const geo = transformedGeometry(obj)
    const safe = obj.name.replace(/[^a-z0-9]+/gi, '-').toLowerCase()
    // Supports are generated from the overhang angle the printer can handle
    // and travel inside the exported file (G-code layers + 3MF object).
    // Wood texture never triggers them: it is surface-only, and the support
    // generator ignores texture-scale faces at the 60° limit.
    const supportOpts = { zGapMm: s.supportZGapMm, oversizeMm: s.supportOversizeMm }
    let supportsGeo: THREE.BufferGeometry | null = null
    if (s.supports || obj.supports) {
      const sg = buildSupportPillars(geo, undefined, s.overhangAngleDeg, supportOpts)
      if (sg.getAttribute('position')?.count) supportsGeo = sg
    }
    // Optional thin bed sheet: a sacrificial first layer so bed unevenness
    // stays on the sheet instead of printing into the part's bottom face.
    let sheetGeo: THREE.BufferGeometry | null = null
    let modelGeo = geo
    if (s.bedSheet) {
      geo.computeBoundingBox()
      const bb = geo.boundingBox!
      const t = Math.max(0.2, s.bedSheetThicknessMm)
      sheetGeo = new THREE.BoxGeometry(bb.max.x - bb.min.x + 6, bb.max.y - bb.min.y + 6, t)
      sheetGeo.translate((bb.min.x + bb.max.x) / 2, (bb.min.y + bb.max.y) / 2, t / 2)
      modelGeo = geo.clone()
      modelGeo.translate(0, 0, t)
    }
    const supFil = filamentById(s.supportFilamentId)
    if (format === 'stl') {
      // STL is single-material: export the model at its true height (no sheet
      // lift) and say so, instead of silently dropping supports/sheet.
      downloadBlob(exportSTL(geo, obj.name, s), `${safe}.stl`)
      if (supportsGeo || sheetGeo) setBanner('STL exported: model only, at its true height. STL cannot carry separate support material — use Export 3MF or G-code for the print-ready file with opposite-material supports and bed sheet included.')
    }
    else if (format === 'gcode') {
      const combined = [supportsGeo, sheetGeo].filter(Boolean) as THREE.BufferGeometry[]
      const supGeo = combined.length ? (combined.length === 1 ? combined[0] : (mergeGeometries(combined, false) ?? combined[0])) : null
      downloadBlob(new Blob([generateGCode(modelGeo, s, PRINTER.name, supGeo, supportsGeo || sheetGeo ? { name: `${supFil.brand} ${supFil.name} ${supFil.material}`, hex: supFil.hex, nozzleC: supFil.nozzleC } : null)], { type: 'text/plain' }), `${safe}.gcode`)
    } else {
      const recipe = recipeById(obj.recipeId)
      const objs: Parameters<typeof export3MF>[0] = [{ name: obj.name, geometry: modelGeo, recipe, settings: s, seed: obj.seed, textureMode: obj.textureMode, role: 'model' }]
      if (supportsGeo) objs.push({ name: `${obj.name} — supports (${supFil.brand} ${supFil.name})`, geometry: supportsGeo, recipe, settings: s, seed: obj.seed, textureMode: obj.textureMode, role: 'support' })
      if (sheetGeo) objs.push({ name: `${obj.name} — bed sheet (${supFil.brand} ${supFil.name})`, geometry: sheetGeo, recipe, settings: s, seed: obj.seed, textureMode: obj.textureMode, role: 'support' })
      void export3MF(objs)
        .then((b) => { downloadBlob(b, `${safe}.3mf`); setBanner(`Exported print-ready 3MF: ${safe}.3mf (settings, filaments, supports embedded — nothing to change on the printer)`) })
        .catch((e) => setBanner(`3MF export failed: ${e instanceof Error ? e.message : String(e)}`))
    }
  }

  const actions: StudioActions = useMemo(() => ({
    addModel: (kind) => { addModel(kind) },
    setRecipe: (id, recipeId) => patchObject(id === '__selected__' ? (selectedRef.current ?? '') : id, { recipeId }),
    setTextureMode: (id, m: TextureMode) => patchObject(id === '__selected__' ? (selectedRef.current ?? '') : id, { textureMode: m }),
    setColorPattern: (id, pattern) => patchObject(id === '__selected__' ? (selectedRef.current ?? '') : id, { colorPattern: pattern }),
    setPatternRelief: (id, relief) => patchObject(id === '__selected__' ? (selectedRef.current ?? '') : id, { patternRelief: relief }),
    regenerate: (id) => patchObject(id === '__selected__' ? (selectedRef.current ?? '') : id, { seed: Math.floor(Math.random() * 1000000000) }),
    autoOrient: (id) => doAutoOrient(id === '__selected__' ? (selectedRef.current ?? '') : id),
    setSupports: (id, on) => patchObject(id === '__selected__' ? (selectedRef.current ?? '') : id, { supports: on }),
    setPrint: (patch) => patchSettings(patch),
    exportSelected: (format) => doExport(format),
    select: (id) => setSelectedId(id),
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }), [])

  const onTool = (tool: string, args: Record<string, unknown>) => {
    const normalized = { ...args }
    if (!normalized.objectId && selectedRef.current) normalized.objectId = '__selected__'
    return executeTool(tool, normalized, actions)
  }

  const onUploadStl = (file: File) => {
    void file.arrayBuffer().then((buf) => {
      try {
        const geo = importSTL(buf)
        const obj = makeObject('nameplate', Math.floor(Math.random() * 100000) + 500000)
        obj.name = file.name.replace(/\.stl$/i, '')
        registerUploadedGeometry(obj, geo)
        setObjects((os) => [...os, obj])
        setSelectedId(obj.id)
      } catch (e) {
        setBanner(`Could not load ${file.name}: ${e instanceof Error ? e.message : String(e)}`)
      }
    })
  }

  const overhang = selected ? Math.round(overhangRatio(getObjectGeometry(selected), settings.overhangAngleDeg) * 100) : 0

  const previewData = useMemo(() => {
    if (viewMode !== 'preview' || !selected) return null
    const geo = transformedGeometry(selected)
    const sliced = sliceModel(geo, settings.layerHeightMm)
    const total = sliced.layers.reduce((a, l) => a + l.positions.length, 0)
    const positions = new Float32Array(total)
    let off = 0
    for (const l of sliced.layers) { positions.set(l.positions, off); off += l.positions.length }
    const measurement = measureGeometry(geo)
    const expected = selected.kind === 'track' && selected.trackShapeId ? expectedTrackSize(trackShapeById(selected.trackShapeId)) : undefined
    const checks = verifyDimensions(measurement, { expected, layerCount: sliced.layers.length, overhangPct: overhang, brim: settings.brim })
    let supportsGeometry: THREE.BufferGeometry | null = null
    if (settings.supports || selected.supports) {
      const sg = buildSupportPillars(geo, undefined, settings.overhangAngleDeg, { zGapMm: settings.supportZGapMm, oversizeMm: settings.supportOversizeMm })
      if (sg.getAttribute('position')?.count) supportsGeometry = sg
    }
    if (settings.bedSheet) {
      geo.computeBoundingBox()
      const bb = geo.boundingBox!
      const t = Math.max(0.2, settings.bedSheetThicknessMm)
      const sheet = new THREE.BoxGeometry(bb.max.x - bb.min.x + 6, bb.max.y - bb.min.y + 6, t)
      sheet.translate((bb.min.x + bb.max.x) / 2, (bb.min.y + bb.max.y) / 2, t / 2)
      supportsGeometry = supportsGeometry ? (mergeGeometries([supportsGeometry, sheet], false) ?? sheet) : sheet
    }
    return { sliced, positions, measurement, expected, checks, supportsGeometry }
  }, [viewMode, selected, settings, overhang])
  const previewShowLayer = previewData ? Math.min(previewLayer ?? previewData.sliced.layers.length - 1, previewData.sliced.layers.length - 1) : 0
  // Silence unused warning path: generateModel is used by Viewport cache; keep import tree-shake friendly.
  void generateModel

  return (
    <div className="app">
      <header className="topbar">
        <h1>Kobra Wood Studio — Anycubic Kobra 3 Max V2</h1>
        <button onClick={() => addModel('test-tile')}>Add Test Tile A</button>
        <button onClick={() => setObjects([])}>Clear plate</button>
        <button className="primary" onClick={() => doExport('3mf')} disabled={!selected}>Export 3MF</button>
        <button className={fitArmed ? 'primary' : ''} onClick={() => { setFitArmed((v) => !v); setFitFirstKey(null); setBanner(fitArmed ? 'Auto-fit cancelled.' : 'Auto-fit: click the first object (or any member of a group), then click the second to fit onto it.') }}>Auto-fit</button>
        <div className="spacer" />
        <span className="note">420 × 420 × 500 mm · ACE 4 slots</span>
        <button onClick={() => setLightMode((v) => !v)}>{lightMode ? 'Dark mode' : 'Light mode'}</button>
        <button className={chatOpen ? 'primary' : ''} onClick={() => setChatOpen((v) => !v)}>AI Chat</button>
      </header>
      {banner && <div className="banner">{banner} <button onClick={() => setBanner('')}>Dismiss</button></div>}
      <div className="main">
        <div style={{ display: 'flex', flexDirection: 'column', minHeight: 0, background: 'var(--panel)', borderRight: '1px solid var(--border)' }}>
          <div style={{ padding: '10px 10px 0' }}>
            <label style={{ marginTop: 0 }}>Design (autosaves{savedAt ? ` · saved ${savedAt}` : ''})</label>
            <input key={designName} defaultValue={designName} onBlur={(e) => renameDesign(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') renameDesign((e.target as HTMLInputElement).value) }} aria-label="Design name" />
            <div className="row" style={{ marginTop: 6 }}>
              <select value={designName} onChange={(e) => switchDesign(e.target.value)} aria-label="Open design">
                {designList.map((d) => <option key={d} value={d}>{d}</option>)}
              </select>
            </div>
            <div className="row" style={{ marginTop: 6 }}>
              <button className="primary" onClick={newDesign}>New design</button>
              <button onClick={deleteDesign} disabled={designList.length <= 1}>Delete</button>
            </div>
          </div>
          <div className="seg" style={{ margin: 10, alignSelf: 'flex-start' }} role="group" aria-label="Library">
            <button className={leftTab === 'studio' ? 'on' : ''} onClick={() => setLeftTab('studio')}>Models & Wood</button>
            <button className={leftTab === 'tracks' ? 'on' : ''} onClick={() => setLeftTab('tracks')}>Tracks ({TRACK_SHAPES.length})</button>
          </div>
          <div style={{ overflowY: 'auto', minHeight: 0 }}>
            {leftTab === 'studio' ? (
              <LibraryPanel
                onAdd={addModel}
                onApplyRecipe={(rid) => { if (selectedId) patchObject(selectedId, { recipeId: rid }) }}
                onApplySolid={(fid) => patchSettings({ filamentId: fid })}
                selectedRecipeId={selected?.recipeId ?? null}
              />
            ) : (
              <TrackLibrary onAddTrack={addTrackShape} />
            )}
          </div>
        </div>
        <div className="viewport-wrap">
          <Viewport lightMode={lightMode} objects={objects} selectedId={selectedId} selectedIds={selectedIds} onSelect={handleSelect} settings={settings} transformMode={transformMode} onTransformChange={(id, patch) => patchObject(id, patch)} viewSignal={viewSignal}
            preview={previewData ? { positions: previewData.positions, layerVertexCounts: previewData.sliced.layers.map((l) => l.vertexCount), showLayer: Math.max(0, previewShowLayer), supportsGeometry: previewData.supportsGeometry, showSupports: showPreviewSupports } : null}
            previewGhost={previewGhost} />
          <div className="hud hud-tc">
            <div className="seg" role="group" aria-label="View mode">
              <button className={viewMode === 'model' ? 'on' : ''} onClick={() => setViewMode('model')}>Model</button>
              <button className={viewMode === 'preview' ? 'on' : ''} onClick={() => setViewMode('preview')}>Print preview</button>
            </div>
          </div>
          {viewMode === 'preview' && previewData && (
            <div className="hud hud-bc">
              <span>Layer {previewShowLayer + 1}/{previewData.sliced.layers.length}</span>
              <input type="range" min={0} max={Math.max(0, previewData.sliced.layers.length - 1)} value={previewShowLayer} onChange={(e) => setPreviewLayer(Number(e.target.value))} style={{ width: 240 }} />
              <span>Z {previewData.sliced.layers[previewShowLayer]?.z.toFixed(2) ?? '0'} mm</span>
              <label style={{ margin: 0, display: 'inline' }}><input type="checkbox" checked={showPreviewSupports} onChange={(e) => setShowPreviewSupports(e.target.checked)} /> Supports</label>
            </div>
          )}
          <div className="hud hud-tl">
            <div className="seg" role="group" aria-label="Transform mode">
              <button className={transformMode === 'translate' ? 'on' : ''} onClick={() => setTransformMode('translate')}>Move</button>
              <button className={transformMode === 'rotate' ? 'on' : ''} onClick={() => setTransformMode('rotate')}>Rotate</button>
              <button className={transformMode === 'scale' ? 'on' : ''} onClick={() => setTransformMode('scale')}>Scale</button>
            </div>
          </div>
          <div className="hud hud-tr">
            <div className="seg" role="group" aria-label="Camera view">
              <button onClick={() => goView('iso')}>Iso</button>
              <button onClick={() => goView('front')}>Front</button>
              <button onClick={() => goView('top')}>Top</button>
              <button onClick={() => goView('fit')}>Fit model</button>
            </div>
          </div>
          <div className="hud hud-bl">Drag = rotate view · Ctrl+drag = move view · Scroll = zoom · Drag frame handles (colored balls) = resize · Drag gizmo arrows = move model · Shift+click = multi-select</div>
          {selected && <div className="hud hud-br">{selected.name} · {selected.kind} · seed {selected.seed}</div>}
          {chatOpen && <ChatPanel onTool={onTool} onUploadStl={onUploadStl} onStorageError={setBanner} />}
        </div>
        <div style={{ overflowY: 'auto', minHeight: 0 }}>
          {viewMode === 'preview' && previewData && selected && (
            <PreviewPanel
              name={selected.name}
              measurement={previewData.measurement}
              checks={previewData.checks}
              layerCount={previewData.sliced.layers.length}
              layerHeightMm={settings.layerHeightMm}
              currentLayer={previewShowLayer}
              showSupports={showPreviewSupports}
              onShowSupports={setShowPreviewSupports}
              supportsAvailable={Boolean(previewData.supportsGeometry)}
              ghost={previewGhost}
              onGhost={setPreviewGhost}
            />
          )}
          <InspectorPanel
          obj={selected}
          settings={settings}
          onPatchObject={patchObject}
          onPatchSettings={patchSettings}
          onLayFlat={doLayFlat}
          onAutoOrient={doAutoOrient}
          onExport={doExport}
          onDelete={(id) => { setObjects((os) => os.filter((o) => o.id !== id)); if (selectedId === id) setSelectedId(null) }}
          onDuplicate={(id) => {
            const src = objectsRef.current.find((o) => o.id === id)
            if (!src) return
            const copy: SceneObject = { ...src, id: `obj-${nextId++}`, name: `${src.name} copy`, groupId: undefined, position: { ...src.position, x: src.position.x + 40, y: src.position.y + 40 } }
            setObjects((os) => [...os, copy])
            setSelectedId(copy.id)
          }}
          onCenter={(id) => patchObject(id, { position: { x: 0, y: 0, z: objectsRef.current.find((o) => o.id === id)?.position.z ?? 0 } })}
          onDrop={(id) => patchObject(id, { position: { x: objectsRef.current.find((o) => o.id === id)?.position.x ?? 0, y: objectsRef.current.find((o) => o.id === id)?.position.y ?? 0, z: 0 } })}
          onResetTransform={(id) => patchObject(id, { position: { x: 0, y: 0, z: 0 }, rotation: { x: 0, y: 0, z: 0 }, scale: { x: 1, y: 1, z: 1 } })}
          selectedCount={selectedIds.length}
          groupSize={selected?.groupId ? objects.filter((o) => o.groupId === selected.groupId).length : 1}
          onMakeGroup={onGroupButton}
          onUngroup={ungroupSelected}
          groupPickMode={groupPickMode}
          onFinishGroupPick={finishGroupPick}
          onCancelGroupPick={() => { setGroupPickMode(false); setBanner('Group picking cancelled.') }}
          />
        </div>
      </div>
      <footer className="statusbar">
        <span>{PRINTER.name}</span>
        <span>Bed 420×420×500 mm</span>
        <span>{selected ? `${selected.name} · overhang ${overhang}% · seed ${selected.seed}` : 'No selection'}</span>
        <span>{objects.length} model(s) on plate</span>
        <span>Exports embed temps + recipe + seed</span>
      </footer>
    </div>
  )
}
