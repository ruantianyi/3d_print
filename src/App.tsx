import { useEffect, useMemo, useRef, useState } from 'react'
import * as THREE from 'three'
import { DEFAULT_PRINT_SETTINGS, type ModelKind, type PrintSettings, type SceneObject, type TextureMode } from './types'
import { ACE_SLOT_ORDER, PRINTER, aceLabel, aceSlotOf, filamentById, oppositeSupportFilamentId } from './printer'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { FLOWER_POT_VARIANTS, FLOWER_STAND_VARIANTS, MODEL_CATALOG, STAND_SEAT_MM, generateModel } from './geometry/generators'
import { autoOrient, buildSupportPillars, layFlat, makeSupportFree, overhangRatio } from './geometry/orient'
import { expectedTrackSize, measureGeometry, sliceModel, toppleRisk, verifyDimensions } from './print/preview'
import PreviewPanel from './ui/PreviewPanel'
import { importSTL } from './geometry/stl-import'
import { recipeById } from './wood/recipes'
import type { WoodRecipe } from './types'
import { generateWoodMaps } from './wood/texture'
import { exportSTL } from './export/stl'
import { generateGCode, type GCodePart } from './export/gcode'

function hexToRgb(hex: string): [number, number, number] {
  const n = parseInt(hex.replace('#', ''), 16)
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255]
}

/** Sample the object's own wood canvas (same layout the viewer paints) and
 *  return the ACE slot whose filament color is nearest at each point — this
 *  is how the USB G-code paints the outer wall without a slicer. Mirrors the
 *  carved-UV side projection: angle around the trunk + trunk-slice arcs. */
function makeCanvasSampler(o: SceneObject, canvas: HTMLCanvasElement, filamentIds: string[]): ((x: number, y: number, z: number) => number) | undefined {
  if (filamentIds.length <= 1) return undefined
  const size = 512
  const ctx = canvas.getContext('2d')
  if (!ctx) return undefined
  const img = ctx.getImageData(0, 0, size, size).data
  const chans = filamentIds.map((id) => ({ slot: Math.max(0, aceSlotOf(id)), rgb: hexToRgb(filamentById(id).hex) }))
  const cx = o.position.x, cy = o.position.y, baseZ = o.position.z
  const grainRad = ((o.grainAngleDeg ?? 0) * Math.PI) / 180
  const cosG = Math.cos(grainRad), sinG = Math.sin(grainRad)
  return (x: number, y: number, z: number) => {
    const ang = Math.atan2(y - cy, x - cx) / (Math.PI * 2) + 0.5
    const arc = 0.055 * Math.sin(ang * Math.PI * 2) + 0.022 * Math.sin(ang * Math.PI * 4 + 1.3)
    let u = ang
    let v = (z - baseZ) / 260 + arc
    if (grainRad !== 0) {
      const du = u - 0.5, dv = v - 0.5
      u = 0.5 + du * cosG - dv * sinG
      v = 0.5 + du * sinG + dv * cosG
    }
    const px = Math.min(size - 1, Math.max(0, Math.floor((((u % 1) + 1) % 1) * size)))
    const py = Math.min(size - 1, Math.max(0, Math.floor((1 - (((v % 1) + 1) % 1)) * size)))
    const i = (py * size + px) * 4
    const r = img[i], g = img[i + 1], b = img[i + 2]
    let best = chans[0], bestD = Infinity
    for (const c of chans) {
      const d = (r - c.rgb[0]) ** 2 + (g - c.rgb[1]) ** 2 + (b - c.rgb[2]) ** 2
      if (d < bestD) { bestD = d; best = c }
    }
    return best.slot
  }
}

/** Wood recipe painting: sample the object's own wood layout canvas. */
function makeSlotSampler(o: SceneObject, recipe: WoodRecipe): ((x: number, y: number, z: number) => number) | undefined {
  const filamentIds = recipe.channels.map((c) => c.filamentId)
  // Solid/single-colour recipes (all crane parts) print entirely in the
  // base slot; skip painting a 512x512 wood canvas only to throw it away.
  if (filamentIds.length <= 1) return undefined
  const maps = generateWoodMaps(recipe, o.seed, { size: 512, face: 'side', mode: o.textureMode, density: o.woodDensity ?? 1 })
  return makeCanvasSampler(o, maps.color, filamentIds)
}

/** Filaments a non-wood pattern prints with, base first (futuristic =
 *  black background; PLA patterns open on Skin). These are the SAME colors
 *  the viewer paints, so the exported file matches the screen. */
function patternFilamentIds(patternId: string): string[] {
  const def = PATTERNS.find((p) => p.id === patternId)
  if (!def) return []
  return def.family === 'PETG' ? ['petg-black', 'petg-green', 'petg-blue', 'petg-white'] : ['pla-skin', 'pla-gold', 'pla-yxpolyer-brown', 'pla-matte-brown']
}

/** Pattern painting: sample the pattern canvas the viewer shows. */
function makePatternSampler(o: SceneObject): ((x: number, y: number, z: number) => number) | undefined {
  if (!o.colorPattern || o.colorPattern === 'wood') return undefined
  const ids = patternFilamentIds(o.colorPattern)
  if (!ids.length) return undefined
  return makeCanvasSampler(o, generatePatternCanvas(o.colorPattern, o.seed, 512), ids)
}

/** Pattern channels with coverage MEASURED from the pattern canvas (pixel
 *  counts), so file metadata never invents proportions — a color the
 *  pattern never draws reports 0%. Null when the object uses wood. */
function patternChannelsMeasured(o: SceneObject): { filamentId: string; coverage: number }[] | null {
  if (!o.colorPattern || o.colorPattern === 'wood') return null
  const ids = patternFilamentIds(o.colorPattern)
  if (!ids.length) return null
  const size = 512 // measure at the sampler's resolution: at 96 px the thin pattern lines vanish into the background
  const ctx = generatePatternCanvas(o.colorPattern, o.seed, size).getContext('2d')
  if (!ctx) return ids.map((id, i) => ({ filamentId: id, coverage: i === 0 ? 100 : 0 }))
  const img = ctx.getImageData(0, 0, size, size).data
  const rgbs = ids.map((id) => hexToRgb(filamentById(id).hex))
  const counts = ids.map(() => 0)
  for (let p = 0; p < size * size; p++) {
    const r = img[p * 4], g = img[p * 4 + 1], b = img[p * 4 + 2]
    let best = 0, bestD = Infinity
    for (let c = 0; c < rgbs.length; c++) { const d = (r - rgbs[c][0]) ** 2 + (g - rgbs[c][1]) ** 2 + (b - rgbs[c][2]) ** 2; if (d < bestD) { bestD = d; best = c } }
    counts[best]++
  }
  return ids.map((id, i) => ({ filamentId: id, coverage: Math.round((counts[i] / (size * size)) * 100) }))
}

/** The channels an object will actually print with: its pattern filaments
 *  when a pattern is chosen, else its wood recipe channels. */
function exportChannelsOf(o: SceneObject, recipe: WoodRecipe): { filamentId: string; coverage: number }[] {
  if (o.colorPattern && o.colorPattern !== 'wood') {
    const ids = patternFilamentIds(o.colorPattern)
    if (ids.length) return ids.map((id, i) => ({ filamentId: id, coverage: i === 0 ? 70 : 10 }))
  }
  return recipe.channels
}
import { export3MF } from './export/threemf'
import { downloadBlob, pickSaveHandle, writeToHandle } from './export/download'
import { executeTool, type StudioActions } from './ai/tools'
import Viewport, { getObjectGeometry, registerUploadedGeometry, type TransformMode, type ViewKind } from './ui/Viewport'
import LibraryPanel from './ui/LibraryPanel'
import TrackLibrary from './ui/TrackLibrary'
import ToyLibrary from './ui/ToyLibrary'
import HomePage from './ui/HomePage'
import { PRESETS, CRANE_DESIGN_NAME } from './designs/presets'
import { TRACK_SHAPES, trackShapeById, type TrackShape } from './track/catalog'
import { PATTERNS, generatePatternCanvas } from './pattern/futuristic'
import ExportDialog from './ui/ExportDialog'
import InspectorPanel from './ui/InspectorPanel'
import ChatPanel from './ui/ChatPanel'

let nextId = 1

function makeObject(kind: ModelKind, seed = 7): SceneObject {
  const cat = MODEL_CATALOG.find((m) => m.kind === kind)
  const id = `obj-${nextId++}`
  return {
    // New pots carry the current template height explicitly, so a later
    // template change (or variant switch) is always a deliberate change.
    ...(kind === 'flower-pot' ? { potHeightMm: FLOWER_POT_VARIANTS[0].height } : {}),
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
  // Ungrouped 'none' parts flatten onto the bed. Grouped parts keep their
  // designed Z registration — flattening each part of an assembly (e.g.
  // the crane) individually would drop floating parts to the bed and
  // destroy the shared frame.
  if (obj.textureMode === 'none' && !obj.groupId) geo = makeSupportFree(geo)
  const m = new THREE.Matrix4().compose(
    new THREE.Vector3(obj.position.x, obj.position.y, obj.position.z),
    new THREE.Quaternion().setFromEuler(new THREE.Euler(obj.rotation.x, obj.rotation.y, obj.rotation.z)),
    new THREE.Vector3(obj.scale.x, obj.scale.y, obj.scale.z),
  )
  geo.applyMatrix4(m)
  return geo
}

/** Template heights before the pots became ~as tall as wide. Saved pots
 *  get their old height frozen in so template changes never reshape a
 *  design the user already has. Index = pot variant. */
const OLD_POT_HEIGHTS_MM = [304.8, 304.8, 280, 260, 270, 290, 280, 270, 280, 290, 280]
function freezePotHeights(objs: SceneObject[]): SceneObject[] {
  return objs.map((o) => (o.kind === 'flower-pot' && o.potHeightMm === undefined
    ? { ...o, potHeightMm: OLD_POT_HEIGHTS_MM[Math.max(0, Math.min(OLD_POT_HEIGHTS_MM.length - 1, o.potVariant ?? 0))] }
    : o))
}

interface DesignSnapshot { objects: SceneObject[]; settings: PrintSettings; selectedId: string | null }
const AUTOSAVE_KEY = 'kws-autosave-v1'
const DESIGNS_KEY = 'kws-designs-v1'
// Private version history: timestamped snapshots of every design, kept
// ONLY in this browser's localStorage (never in the repo, never
// uploaded). GitHub gets the software and the template/preset designs;
// the user's own designs and their history stay on this machine.
const HISTORY_KEY = 'kws-history-v1'
interface HistEntry { ts: number; objects: SceneObject[]; settings: PrintSettings; selectedId: string | null }
function loadHistory(): Record<string, HistEntry[]> {
  return loadJson<Record<string, HistEntry[]>>(HISTORY_KEY) ?? {}
}
function loadJson<T>(key: string): T | null {
  try { const raw = localStorage.getItem(key); return raw ? (JSON.parse(raw) as T) : null } catch { return null }
}
function validObjects(v: unknown): SceneObject[] | null {
  if (!Array.isArray(v)) return null
  const ok = v.filter((o) => o && typeof o.id === 'string' && typeof o.kind === 'string' && o.position && o.rotation && o.scale) as SceneObject[]
  return ok
}

export default function App() {
  // Per-design link endings: index.html?design=<name> opens that design
  // directly (no homepage detour), and switching designs rewrites the
  // ending so a refresh stays put. The root index.html launcher forwards
  // the query string, so these links work from either file.
  const bootDesignName = new URLSearchParams(window.location.search).get('design')
  const bootSnap = bootDesignName ? (loadJson<Record<string, DesignSnapshot>>(DESIGNS_KEY) ?? {})[bootDesignName] : undefined
  const setDesignUrl = (name: string | null) => {
    try {
      const url = new URL(window.location.href)
      if (name) url.searchParams.set('design', name); else url.searchParams.delete('design')
      window.history.replaceState(null, '', url)
    } catch { /* history may refuse on some file:// setups; ?design= links still work on load */ }
  }
  const [savedAt, setSavedAt] = useState<string>('')
  const [designName, setDesignName] = useState<string>(() => (bootDesignName && bootSnap ? bootDesignName : loadJson<{ designName?: string }>(AUTOSAVE_KEY)?.designName || 'Untitled design'))
  const [designList, setDesignList] = useState<string[]>(() => {
    const d = loadJson<Record<string, unknown>>(DESIGNS_KEY)
    const cur = loadJson<{ designName?: string }>(AUTOSAVE_KEY)?.designName || 'Untitled design'
    const names = d ? Object.keys(d) : []
    return names.includes(cur) ? names : [cur, ...names]
  })
  const [objects, setObjects] = useState<SceneObject[]>(() => {
    const snap = bootSnap ?? loadJson<DesignSnapshot & { designName?: string }>(AUTOSAVE_KEY)
    const loaded = snap ? validObjects(snap.objects) : null
    if (loaded) {
      const maxId = loaded.reduce((m, o) => Math.max(m, Number(String(o.id).replace('obj-', '')) || 0), 0)
      nextId = Math.max(nextId, maxId + 1)
      // The flower pot the user currently has open gets the side holes
      // (3 bands x 15, Ø10 mm) added automatically, once. They can change
      // or remove them in the Inspector — that choice then persists.
      let migrated = false
      return freezePotHeights(loaded).map((o) => {
        if (!migrated && o.kind === 'flower-pot' && o.potHoles === undefined) {
          migrated = true
          return { ...o, potHoles: { enabled: true, bands: 3, perBand: 15, diaMm: 15 } }
        }
        // Pots auto-upgraded last round got Ø10 holes; bump those untouched
        // defaults to the new Ø15 (1.5 cm). A diameter the user picked
        // themselves (anything else) is left alone.
        if (o.kind === 'flower-pot' && o.potHoles?.enabled && o.potHoles.bands === 3 && o.potHoles.perBand === 15 && o.potHoles.diaMm === 10) {
          return { ...o, potHoles: { ...o.potHoles, diaMm: 15 } }
        }
        return o
      })
    }
    return [makeObject('test-tile', 7)]
  })
  const [selectedId, setSelectedId] = useState<string | null>(() => bootSnap?.selectedId ?? loadJson<DesignSnapshot>(AUTOSAVE_KEY)?.selectedId ?? 'obj-1')
  const [settings, setSettings] = useState<PrintSettings>(() => ({ ...DEFAULT_PRINT_SETTINGS, ...(bootSnap?.settings ?? loadJson<DesignSnapshot>(AUTOSAVE_KEY)?.settings ?? {}) }))
  const [chatOpen, setChatOpen] = useState(false)
  const [exportOpen, setExportOpen] = useState(false)
  /** Export progress 0..1 while a file is being generated (null = idle).
   *  Generation yields to the browser, so this bar actually moves and the
   *  page never freezes. */
  const [exportPct, setExportPct] = useState<number | null>(null)
  /** Accurate print estimate for the export dialog, computed by running
   *  the real G-code generator on the current plate/settings (same code
   *  path as the export itself, so the numbers match the file footer). */
  const [exportEstimate, setExportEstimate] = useState<{ gramsBySlot: number[]; totalG: number; wasteG: number; supportG: number; swaps: number; timeSec: number } | null>(null)
  const [estimateBusy, setEstimateBusy] = useState(false)
  const [estimateError, setEstimateError] = useState<string | null>(null)
  const estimateKeyRef = useRef('')
  const estimateRunRef = useRef(0)
  const [estimatePct, setEstimatePct] = useState<number | null>(null)
  const [estimateNonce, setEstimateNonce] = useState(0)
  const estimateArmedKeyRef = useRef('')
  const estimatePendingKeyRef = useRef('')
  const [lightMode, setLightMode] = useState<boolean>(() => {
    if (new URLSearchParams(window.location.search).get('light') === '1') return true
    try { return localStorage.getItem('kws-light') === '1' } catch { return false }
  })
  useEffect(() => {
    document.body.classList.toggle('light', lightMode)
    try { localStorage.setItem('kws-light', lightMode ? '1' : '0') } catch { /* file:// may restrict */ }
  }, [lightMode])
  const [banner, setBanner] = useState('')
  // The plain link (no parameters) lands on the Designs homepage; any
  // deep link (?design=, ?add=, ?tab=…) goes straight into the studio.
  const [screen, setScreen] = useState<'home' | 'studio'>(() => {
    const q = new URLSearchParams(window.location.search)
    return q.has('design') || q.has('add') || q.has('tab') || q.has('preview') || q.has('view') || q.has('supports') || q.has('pattern') || q.has('variant') || q.has('export') ? 'studio' : 'home'
  })
  const [leftTab, setLeftTab] = useState<'studio' | 'tracks' | 'toys'>(() => { const t = new URLSearchParams(window.location.search).get('tab'); return t === 'tracks' || t === 'toys' ? t : 'studio' })
  const [viewMode, setViewMode] = useState<'model' | 'preview'>(() => (new URLSearchParams(window.location.search).get('preview') === '1' ? 'preview' : 'model'))
  const [previewLayer, setPreviewLayer] = useState<number | null>(null)
  const [showPreviewSupports, setShowPreviewSupports] = useState(true)
  const [previewGhost, setPreviewGhost] = useState(false)
  const [transformMode, setTransformMode] = useState<TransformMode>('translate')
  const [viewSignal, setViewSignal] = useState<{ view: ViewKind; n: number } | null>(null)
  const [showWorkplane, setShowWorkplane] = useState(true)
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
      if (!src) return os
      const isTransform = !!(patch.position || patch.rotation || patch.scale)
      if (!src.groupId || !isTransform) return os.map((o) => (o.id === id ? { ...o, ...patch } : o))
      // Grouped objects follow the leader's full transform: rotate/scale
      // about the leader's old position, then land on its new position.
      const newPos = patch.position ?? src.position
      const dRotZ = (patch.rotation?.z ?? src.rotation.z) - src.rotation.z
      const cos = Math.cos(dRotZ)
      const sin = Math.sin(dRotZ)
      const ratio = {
        x: (patch.scale?.x ?? src.scale.x) / (src.scale.x || 1),
        y: (patch.scale?.y ?? src.scale.y) / (src.scale.y || 1),
        z: (patch.scale?.z ?? src.scale.z) / (src.scale.z || 1),
      }
      return os.map((o) => {
        if (o.id === id) return { ...o, ...patch }
        if (o.groupId !== src.groupId) return o
        const px = (o.position.x - src.position.x) * ratio.x
        const py = (o.position.y - src.position.y) * ratio.y
        return {
          ...o,
          position: {
            x: newPos.x + px * cos - py * sin,
            y: newPos.y + px * sin + py * cos,
            z: newPos.z + (o.position.z - src.position.z) * ratio.z,
          },
          rotation: { ...o.rotation, z: o.rotation.z + dRotZ },
          scale: { x: o.scale.x * ratio.x, y: o.scale.y * ratio.y, z: o.scale.z * ratio.z },
        }
      })
    })
  const patchSettings = (patch: Partial<PrintSettings>) => setSettings((s) => ({ ...s, ...patch }))

  // Undo / redo: every objects change snapshots the previous plate.
  const pastRef = useRef<SceneObject[][]>([])
  const futureRef = useRef<SceneObject[][]>([])
  const prevObjectsRef = useRef<SceneObject[]>(objects)
  const restoringRef = useRef(false)
  const [historyTick, setHistoryTick] = useState(0)
  useEffect(() => {
    if (restoringRef.current) { restoringRef.current = false; prevObjectsRef.current = objects; return }
    if (prevObjectsRef.current !== objects) {
      pastRef.current = [...pastRef.current.slice(-59), prevObjectsRef.current]
      futureRef.current = []
      prevObjectsRef.current = objects
      setHistoryTick((t) => t + 1)
    }
  }, [objects])
  const undo = () => {
    const prev = pastRef.current[pastRef.current.length - 1]
    if (!prev) return
    pastRef.current = pastRef.current.slice(0, -1)
    futureRef.current = [...futureRef.current, objectsRef.current]
    restoringRef.current = true
    prevObjectsRef.current = prev
    setObjects(prev)
    if (selectedRef.current && !prev.some((o) => o.id === selectedRef.current)) setSelectedId(prev[0]?.id ?? null)
    setHistoryTick((t) => t + 1)
  }
  const redo = () => {
    const next = futureRef.current[futureRef.current.length - 1]
    if (!next) return
    futureRef.current = futureRef.current.slice(0, -1)
    pastRef.current = [...pastRef.current, objectsRef.current]
    restoringRef.current = true
    prevObjectsRef.current = next
    setObjects(next)
    setHistoryTick((t) => t + 1)
  }
  void historyTick

  const groupKeyOf = (o: SceneObject) => o.groupId ?? o.id
  const makeGroupFromSelected = () => {
    const ids = selectedIds.length ? selectedIds : (selectedId ? [selectedId] : [])
    if (ids.length < 2) { setBanner('Shift+click at least 2 objects to make a group first.'); return }
    const gid = `group-${nextId++}`
    setObjects((os) => os.map((o) => (ids.includes(o.id) ? { ...o, groupId: gid } : o)))
    setBanner(`Grouped ${ids.length} objects — they now move and auto-fit together.`)
  }
  const doUngroup = (match: (o: SceneObject) => boolean) => {
    const members = objects.filter(match)
    setObjects((os) => os.map((o) => (match(o) ? { ...o, groupId: undefined } : o)))
    setBanner(members.some((o) => o.kind.startsWith('crane'))
      ? 'Ungrouped. Careful: crane parts share one frame — ungrouped, each part flattens onto the bed at export and the bird will not assemble. Re-group before exporting the crane.'
      : 'Ungrouped — the objects now move and export on their own.')
  }
  const ungroupSelected = () => {
    if (!selected) return
    const key = groupKeyOf(selected)
    doUngroup((o) => groupKeyOf(o) === key)
  }
  const pickedGroupId = (() => {
    if (selectedIds.length < 2) return null
    const first = objects.find((o) => o.id === selectedIds[0])
    if (!first?.groupId) return null
    return selectedIds.every((id) => objects.find((o) => o.id === id)?.groupId === first.groupId) ? first.groupId : null
  })()
  const ungroupPicked = () => {
    if (!pickedGroupId) return
    doUngroup((o) => o.groupId === pickedGroupId)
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
      const isSeal = sv.capKind === 'seal'
      const standTop = (sv.pedestal ? 8 : 0) + sv.baseH + (isSeal ? 0 : STAND_SEAT_MM)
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
      // Align the key leg with the key socket: rotate the pot (and its
      // group, if grouped) about its own centre to the stand's rotation.
      const deltaDeg = ((stand.rotation.z - pot.rotation.z) * 180) / Math.PI
      if (!isSeal && Math.abs(deltaDeg % 360) > 0.01) {
        if (potInB) moveGroup(B, deltaDeg, { x: pot.position.x, y: pot.position.y }, { x: pot.position.x, y: pot.position.y })
        else setObjects((os) => os.map((o) => (o.id === pot.id ? { ...o, rotation: { ...o.rotation, z: stand.rotation.z } } : o)))
      }
      setBanner(isSeal
        ? `Auto-fit: ${pot.name} sealed on ${stand.name} — plugs are in the round bottom holes, legs on the basin. Nothing drains; no leaks.`
        : `Auto-fit: ${pot.name} seated in ${stand.name} — legs dropped into their sockets (the big key leg only fits the big socket, so this is the one position it seats in; no sliding or wobbling). Basin floor ~1 cm below the pot bottom, drainage holes open, water catches in the basin.`)
      return
    }
    // Generic: center B on A and stack it on top of A.
    const boxOf = (o: SceneObject) => {
      const g = transformedGeometry(o)
      g.computeBoundingBox()
      const bb = g.boundingBox!
      return { cx: (bb.min.x + bb.max.x) / 2, cy: (bb.min.y + bb.max.y) / 2, top: bb.max.z, bottom: bb.min.z, minX: bb.min.x, maxX: bb.max.x, minY: bb.min.y, maxY: bb.max.y }
    }
    // Union boxes: a group centers on its combined footprint, not an
    // unweighted average of member centers (unequal sizes would skew it).
    const unionOf = (os: SceneObject[]) => {
      const boxes = os.map(boxOf)
      return {
        cx: (Math.min(...boxes.map((b) => b.minX)) + Math.max(...boxes.map((b) => b.maxX))) / 2,
        cy: (Math.min(...boxes.map((b) => b.minY)) + Math.max(...boxes.map((b) => b.maxY))) / 2,
        top: Math.max(...boxes.map((b) => b.top)),
        bottom: Math.min(...boxes.map((b) => b.bottom)),
      }
    }
    const aBox = unionOf(A)
    const bBox = unionOf(B)
    const dx = aBox.cx - bBox.cx
    const dy = aBox.cy - bBox.cy
    const dz = aBox.top - bBox.bottom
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
      } else {
        setBanner('That is the same object/group you already picked — Auto-fit cancelled. Click Auto-fit again to start over.')
        setFitArmed(false)
        setFitFirstKey(null)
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

  const selectedIdsRef = useRef<string[]>([])
  selectedIdsRef.current = selectedIds
  const deleteSelected = () => {
    // Delete removes the whole multi-selection when there is one.
    const ids = selectedIdsRef.current.length ? selectedIdsRef.current : (selectedRef.current ? [selectedRef.current] : [])
    if (!ids.length) return
    setObjects((os) => os.filter((o) => !ids.includes(o.id)))
    setSelectedId(null)
    setSelectedIds([])
    setFitFirstKey(null)
    setFitArmed(false)
    setGroupPickMode(false)
  }
  // Delete / Backspace removes the selected model — but never while typing
  // in a field (there Backspace is just text editing).
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null
      if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT' || t.isContentEditable)) return
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') { e.preventDefault(); if (e.shiftKey) redo(); else undo(); return }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'y') { e.preventDefault(); redo(); return }
      if (e.key !== 'Delete' && e.key !== 'Backspace') return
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
  const histRef = useRef<{ name: string; ts: number; hash: string }>({ name: '', ts: 0, hash: '' })
  const appendHistory = (name: string, snap: DesignSnapshot, force = false) => {
    try {
      const ser = JSON.stringify(snap.objects) + JSON.stringify(snap.settings)
      let hash = 0
      for (let i = 0; i < ser.length; i++) hash = (hash * 31 + ser.charCodeAt(i)) | 0
      const h = `${snap.objects.length}:${hash}`
      const last = histRef.current
      const now = Date.now()
      if (!force && last.name === name && last.hash === h) return // nothing changed
      if (!force && last.name === name && now - last.ts < 20000) return // throttle: one entry per 20 s while editing
      const all = loadHistory()
      const list = all[name] ?? []
      list.push({ ts: now, objects: snap.objects, settings: snap.settings, selectedId: snap.selectedId })
      all[name] = list.slice(-40) // newest 40 versions per design
      localStorage.setItem(HISTORY_KEY, JSON.stringify(all))
      histRef.current = { name, ts: now, hash: h }
    } catch { /* history is best-effort; it must never block editing */ }
  }
  useEffect(() => {
    const snap: DesignSnapshot & { designName: string } = { designName, objects, settings, selectedId }
    try {
      localStorage.setItem(AUTOSAVE_KEY, JSON.stringify(snap))
      const all = loadJson<Record<string, DesignSnapshot>>(DESIGNS_KEY) ?? {}
      all[designName] = { objects, settings, selectedId }
      localStorage.setItem(DESIGNS_KEY, JSON.stringify(all))
      setSavedAt(new Date().toLocaleTimeString())
    } catch { /* storage full/blocked: keep working in-memory */ }
    appendHistory(designName, { objects, settings, selectedId })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [objects, settings, selectedId, designName])
  const [historyOpen, setHistoryOpen] = useState(false)
  const [histUiTick, setHistUiTick] = useState(0)
  const histList = useMemo(() => (loadHistory()[designName] ?? []).slice().reverse(), [designName, historyOpen, histUiTick, savedAt])
  const restoreHistory = (entry: HistEntry) => {
    appendHistory(designName, { objects, settings, selectedId }, true) // the pre-restore state is kept too
    const loaded = freezePotHeights(validObjects(entry.objects) ?? [])
    const maxId = loaded.reduce((m, o) => Math.max(m, Number(String(o.id).replace('obj-', '')) || 0), 0)
    nextId = Math.max(nextId, maxId + 1)
    setObjects(loaded)
    setSelectedId(entry.selectedId)
    setSettings({ ...DEFAULT_PRINT_SETTINGS, ...entry.settings })
    setHistUiTick((t) => t + 1)
    setBanner(`Restored the ${new Date(entry.ts).toLocaleString()} version of “${designName}”. The state before restoring was saved to history too.`)
  }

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
    setDesignUrl(name)
    setScreen('studio')
  }
  const switchDesign = (name: string) => {
    const all = loadJson<Record<string, DesignSnapshot>>(DESIGNS_KEY) ?? {}
    const snap = all[name]
    setDesignName(name)
    setDesignUrl(name)
    if (snap) {
      const loaded = freezePotHeights(validObjects(snap.objects) ?? [])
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
    if (designList.includes(trimmed)) { setBanner(`A design named "${trimmed}" already exists — rename not applied.`); return }
    try {
      const all = loadJson<Record<string, DesignSnapshot>>(DESIGNS_KEY) ?? {}
      if (all[designName]) { all[trimmed] = all[designName]; delete all[designName] }
      localStorage.setItem(DESIGNS_KEY, JSON.stringify(all))
      const hist = loadHistory()
      if (hist[designName]) { hist[trimmed] = hist[designName]; delete hist[designName]; localStorage.setItem(HISTORY_KEY, JSON.stringify(hist)) }
    } catch { /* ignore */ }
    setDesignList((l) => l.map((d) => (d === designName ? trimmed : d)))
    setDesignName(trimmed)
    setDesignUrl(trimmed)
  }
  /** Rename ANY design (homepage cards call this for designs that are
   *  not open). Moves the saved design and its version history to the
   *  new name; the URL follows only when it is the open design.
   *  Returns false when the name is empty or already taken. */
  const renameDesignByName = (oldName: string, name: string): boolean => {
    const trimmed = name.trim()
    if (!trimmed) return false
    if (trimmed === oldName) return true
    if (designList.includes(trimmed)) { setBanner(`A design named "${trimmed}" already exists — rename not applied.`); return false }
    try {
      const all = loadJson<Record<string, DesignSnapshot>>(DESIGNS_KEY) ?? {}
      if (all[oldName]) { all[trimmed] = all[oldName]; delete all[oldName] }
      localStorage.setItem(DESIGNS_KEY, JSON.stringify(all))
      const hist = loadHistory()
      if (hist[oldName]) { hist[trimmed] = hist[oldName]; delete hist[oldName]; localStorage.setItem(HISTORY_KEY, JSON.stringify(hist)) }
    } catch { /* ignore */ }
    setDesignList((l) => l.map((d) => (d === oldName ? trimmed : d)))
    if (oldName === designName) { setDesignName(trimmed); setDesignUrl(trimmed) }
    return true
  }
  const deleteDesignByName = (name: string) => {
    if (name === designName) { deleteDesign(); return }
    if (designList.length <= 1) return
    try {
      const all = loadJson<Record<string, DesignSnapshot>>(DESIGNS_KEY) ?? {}
      delete all[name]
      localStorage.setItem(DESIGNS_KEY, JSON.stringify(all))
    } catch { /* ignore */ }
    setDesignList((l) => l.filter((d) => d !== name))
  }

  /** Find a free spot on the plate for a new object: first grid candidate
   *  whose footprint does not overlap anything already there. Models used
   *  to spawn 110 mm apart, so big pieces (a 254 mm pot) landed INSIDE
   *  each other and clicks kept hitting the wrong object. */
  const findSpot = (obj: SceneObject): { x: number; y: number } => {
    const radiusOf = (o: SceneObject): number => {
      try {
        const bb = bboxOf(o)
        return Math.max(bb.max.x - bb.min.x, bb.max.y - bb.min.y) / 2
      } catch { return 60 }
    }
    const rNew = radiusOf({ ...obj, position: { x: 0, y: 0, z: 0 } })
    const existing = objectsRef.current.map((o) => ({ x: o.position.x, y: o.position.y, r: radiusOf(o) }))
    // Candidates nearest the plate centre first, so new models land in view.
    const candidates: { x: number; y: number }[] = []
    for (let gx = -1; gx <= 1; gx++) for (let gy = -1; gy <= 1; gy++) candidates.push({ x: gx * 150, y: gy * 150 })
    candidates.sort((a, b) => Math.hypot(a.x, a.y) - Math.hypot(b.x, b.y))
    // Never spawn hanging off the bed: a candidate must keep the whole
    // footprint inside the bed (half bed minus 5 mm margin).
    const limX = PRINTER.bedMm.x / 2 - 5, limY = PRINTER.bedMm.y / 2 - 5
    const clampX = (v: number) => (rNew >= limX ? 0 : Math.max(-(limX - rNew), Math.min(limX - rNew, v)))
    const clampY = (v: number) => (rNew >= limY ? 0 : Math.max(-(limY - rNew), Math.min(limY - rNew, v)))
    for (const { x, y } of candidates) {
      if (Math.abs(x) + rNew > limX || Math.abs(y) + rNew > limY) continue
      if (existing.every((e) => Math.hypot(x - e.x, y - e.y) > rNew + e.r - 10)) return { x, y }
    }
    // Fallback: clamped scan for the freest spot (most clearance from
    // existing objects, nearest centre on ties) — never a blind (0,0)
    // stack onto whatever already sits in the middle.
    let best = { x: clampX(0), y: clampY(0) }, bestScore = -Infinity
    for (let gx = -limX; gx <= limX; gx += 25) for (let gy = -limY; gy <= limY; gy += 25) {
      const x = clampX(gx), y = clampY(gy)
      const clearance = existing.length ? Math.min(...existing.map((e) => Math.hypot(x - e.x, y - e.y) - (rNew + e.r))) : 0
      const score = clearance * 1000 - Math.hypot(x, y)
      if (score > bestScore) { bestScore = score; best = { x, y } }
    }
    return best
  }

  // The crane's four colour parts, in their shared bird frame. Used by
  // the preset design (its OWN design) and by ?add=crane deep links.
  const buildCraneObjects = (): SceneObject[] => {
    const gid = `group-${nextId++}`
    const parts: Array<{ kind: ModelKind; name: string; recipeId: string }> = [
      { kind: 'crane-body', name: 'Crane — body, head & raised wings (white)', recipeId: 'solid-petg-white' },
      { kind: 'crane-neck', name: 'Crane — neck, face & tail plume (black)', recipeId: 'solid-petg-black' },
      { kind: 'crane-legs', name: 'Crane — legs & feet (black)', recipeId: 'solid-petg-black' },
      { kind: 'crane-beak', name: 'Crane — bill (black)', recipeId: 'solid-petg-black' },
      { kind: 'crane-crown', name: 'Crane — crown (water blue)', recipeId: 'solid-petg-blue' },
      { kind: 'crane-accent', name: 'Crane — green accents (wing & tail tips, leg bands)', recipeId: 'solid-petg-green' },
    ]
    return parts.map((part) => {
      const o = makeObject(part.kind, Math.floor(Math.random() * 100000) + 1)
      o.name = part.name
      o.recipeId = part.recipeId
      o.textureMode = 'none'
      o.groupId = gid
      return o
    })
  }

  const addCrane = () => {
    const objs = buildCraneObjects()
    const spot = findSpot(objs[0])
    for (const o of objs) o.position = { x: spot.x, y: spot.y, z: 0 }
    setObjects((os) => [...os, ...objs])
    setSelectedId(objs[0].id)
    setSelectedIds(objs.map((o) => o.id))
    setBanner('Crane added as one grouped design in true red-crowned colours: white body/head/wings, black neck, tail plume, legs and one-piece bill, the normally-red crown in water blue (no green on the head), and green only on the wing tips, tail tips and a slim band above each foot — wings raised like it is about to take flight, every feather, leg scale and claw modelled. For zero ACE swaps, print it as colour-grouped jobs (hide the other parts per export).')
    return objs[0]
  }

  const addModel = (kind: ModelKind) => {
    if (kind === 'crane') return addCrane()
    const obj = makeObject(kind, Math.floor(Math.random() * 100000) + 1)
    const spot = findSpot(obj)
    obj.position = { x: spot.x, y: spot.y, z: 0 }
    setObjects((os) => [...os, obj])
    setSelectedId(obj.id)
    setSelectedIds([obj.id])
    return obj
  }

  // Ready-made designs (homepage library). Each opens as its OWN saved
  // design — the crane and the toys are never sprinkled onto whatever
  // design happens to be open.
  const buildPresetObjects = (id: string): SceneObject[] => {
    const seed = () => Math.floor(Math.random() * 100000) + 1
    if (id === 'crane') return buildCraneObjects()
    if (id === 'flexi-dino') {
      const o = makeObject('flexi-dino', seed())
      o.name = 'Flexi Chain Dino'
      return [o]
    }
    const flexiToys: Record<string, { kind: ModelKind; name: string; recipeId: string }> = {
      'flexi-dragon': { kind: 'flexi-dragon', name: 'Flexi Dragon', recipeId: 'solid-petg-green' },
      'flexi-snake': { kind: 'flexi-snake', name: 'Flexi Snake', recipeId: 'solid-petg-green' },
      'flexi-lizard': { kind: 'flexi-lizard', name: 'Flexi Lizard', recipeId: 'solid-petg-green' },
      'flexi-shark': { kind: 'flexi-shark', name: 'Flexi Shark', recipeId: 'solid-petg-blue' },
      'flexi-stego': { kind: 'flexi-stego', name: 'Flexi Stegosaurus', recipeId: 'solid-petg-green' },
      'flexi-axolotl': { kind: 'flexi-axolotl', name: 'Flexi Axolotl', recipeId: 'solid-petg-white' },
      'flexi-turtle': { kind: 'flexi-turtle', name: 'Flexi Turtle', recipeId: 'solid-petg-green' },
      'flexi-frog': { kind: 'flexi-frog', name: 'Flexi Frog', recipeId: 'solid-petg-green' },
    }
    if (flexiToys[id]) {
      const o = makeObject(flexiToys[id].kind, seed())
      o.name = flexiToys[id].name
      o.recipeId = flexiToys[id].recipeId // one solid colour — no swaps, as promised
      return [o]
    }
    if (id === 'pot-1b' || id === 'pot-stand-3') {
      const potIdx = id === 'pot-1b' ? 1 : 3
      const pot = makeObject('flower-pot', seed())
      pot.potVariant = potIdx
      pot.potHeightMm = FLOWER_POT_VARIANTS[potIdx].height
      pot.name = id === 'pot-1b' ? 'Flower Pot 1B · Window Holes' : 'Flower Pot 3 · Bulbous'
      const covers = (id === 'pot-1b' ? [0, 1] : [1]).map((capIdx) => {
        const c = makeObject('flower-pot-cover', seed())
        c.potVariant = capIdx
        c.name = capIdx === 0 ? 'Cap A · Seal (plugs the bottom holes)' : 'Cap B · Keyed Catch (stand / saucer)'
        c.position = { x: 290, y: 0, z: 0 } // beside the pot, not inside it
        return c
      })
      return [pot, ...covers]
    }
    // tile-strata
    const tile = makeObject('test-tile', 7)
    tile.recipeId = 'strata-oak'
    tile.name = 'Test Tile A — Strata Oak'
    return [tile]
  }
  const PRESET_SETTINGS: Record<string, Partial<PrintSettings>> = {
    'flexi-dino': { supports: false }, // supports in the link gaps would fuse the chain
    'flexi-dragon': { supports: false },
    'flexi-snake': { supports: false },
    'flexi-lizard': { supports: false },
    'flexi-shark': { supports: false },
    'flexi-stego': { supports: false },
    'flexi-axolotl': { supports: false },
    'flexi-turtle': { supports: false },
    'flexi-frog': { supports: false },
    // Crane-only balance preset: a UNIFORM 15% infill (same % in every
    // part, so the mesh-measured centre of mass stays where the feet
    // were placed), 3 walls for the thin feathers, supports for the
    // raised wings/belly, brim so the toes grip.
    crane: { supports: true, brim: true, infillPct: 15, wallCount: 3 },
  }
  const openLibraryDesign = (id: string) => {
    const meta = PRESETS.find((p) => p.id === id)
    if (!meta) return
    const all = loadJson<Record<string, DesignSnapshot>>(DESIGNS_KEY) ?? {}
    if (all[meta.name]) { switchDesign(meta.name); setScreen('studio'); return } // their saved copy wins
    const objs = buildPresetObjects(id)
    setObjects(objs)
    setSelectedId(objs[0]?.id ?? null)
    setSelectedIds(objs.map((o) => o.id))
    setSettings({ ...DEFAULT_PRINT_SETTINGS, ...(PRESET_SETTINGS[id] ?? {}) })
    setDesignName(meta.name)
    setDesignList((l) => (l.includes(meta.name) ? l : [...l, meta.name]))
    setDesignUrl(meta.name)
    setScreen('studio')
    setBanner(`${meta.name} opened as its own design (it autosaves under that name). Your other designs are untouched — ⌂ Designs home lists them all.`)
  }
  // The crane also lives in My designs from the start, not only in the
  // library: seed its design once so it is there to open directly.
  const craneSeededRef = useRef(false)
  useEffect(() => {
    if (craneSeededRef.current) return
    craneSeededRef.current = true
    try {
      const all = loadJson<Record<string, DesignSnapshot>>(DESIGNS_KEY) ?? {}
      // One-time: return the crane to its ORIGINAL size — undo the
      // earlier 1.5x scale-up on the saved design (only parts still at
      // ~1.5x are divided back, so manual scales are left alone).
      try {
        if (localStorage.getItem('kws-crane-scale10-v1') !== '1') {
          const saved = all[CRANE_DESIGN_NAME]
          const unbump = (o: SceneObject): SceneObject => (o.kind.startsWith('crane') && o.scale.x > 1.4 && o.scale.x < 1.7 ? { ...o, scale: { x: o.scale.x / 1.5, y: o.scale.y / 1.5, z: o.scale.z / 1.5 } } : o)
          if (saved) {
            saved.objects = saved.objects.map(unbump)
            localStorage.setItem(DESIGNS_KEY, JSON.stringify(all))
          }
          if (designName === CRANE_DESIGN_NAME) setObjects((os) => os.map(unbump))
          localStorage.setItem('kws-crane-scale10-v1', '1')
        }
      } catch { /* ignore */ }
      const existing = all[CRANE_DESIGN_NAME]
      // One-time forced refresh of the saved crane design to the accurate
      // white/black + green-crown, raised-wings scheme (the user asked for
      // their design to be modified as well). Runs once (flag below);
      // afterwards their edits to the crane persist untouched. A crane
      // still wearing the old all-green factory colours is also refreshed
      // whenever found, since that scheme is retired.
      let schemeDone = false
      try { schemeDone = localStorage.getItem('kws-crane-scheme-v5') === '1' } catch { /* ignore */ }
      const forced = !!existing && !schemeDone
      const factoryOld = forced || (existing?.objects.some((o) => o.kind === 'crane-body' && o.recipeId === 'solid-petg-green') ?? false)
      if (!existing || factoryOld) {
        const objs = buildCraneObjects()
        all[CRANE_DESIGN_NAME] = { objects: objs, settings: existing && !forced ? existing.settings : { ...DEFAULT_PRINT_SETTINGS, ...(PRESET_SETTINGS.crane ?? {}) }, selectedId: objs[0]?.id ?? null }
        localStorage.setItem(DESIGNS_KEY, JSON.stringify(all))
        try { localStorage.setItem('kws-crane-scheme-v5', '1') } catch { /* ignore */ }
        setDesignList((l) => (l.includes(CRANE_DESIGN_NAME) ? l : [...l, CRANE_DESIGN_NAME]))
        if (factoryOld && designName === CRANE_DESIGN_NAME) {
          setObjects(objs)
          setSelectedId(objs[0]?.id ?? null)
          setSelectedIds(objs.map((o) => o.id))
          setBanner('Your crane design was rebuilt in detail: individual feathers everywhere, scaled legs, clawed toes centred under the centre of mass (mesh-checked), white body, black neck/legs, green bill, blue crown with a tiny green jewel.')
        }
      }
    } catch { /* storage unavailable: the crane still opens from the library */ }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])
  // A ?design= link opened in a browser that has no copy yet: build the
  // preset design on the spot when the name matches one, else say why.
  const bootLinkRef = useRef(false)
  useEffect(() => {
    if (bootLinkRef.current) return
    bootLinkRef.current = true
    if (!bootDesignName || bootSnap) return
    const meta = PRESETS.find((p) => p.name === bootDesignName)
    if (meta) openLibraryDesign(meta.id)
    else setBanner(`No design named “${bootDesignName}” in this browser yet — designs live in each browser's local storage, so the link only resolves where the design was made. Your designs here are on the Designs homepage (⌂).`)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])
  const homeDesigns = useMemo(() => {
    const all = loadJson<Record<string, DesignSnapshot>>(DESIGNS_KEY) ?? {}
    return designList.map((name) => {
      const objs = name === designName ? objects : (all[name]?.objects ?? [])
      return {
        name,
        count: objs.length,
        kinds: [...new Set(objs.map((o) => o.kind))].slice(0, 3),
        current: name === designName,
      }
    })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [designList, designName, objects, screen])

  const addTrackShape = (shape: TrackShape) => {
    const obj: SceneObject = {
      id: `obj-${nextId++}`, name: shape.name, kind: 'track', trackShapeId: shape.id,
      bevel: shape.supporter ? { pxpy: 2.5, nxpy: 2.5, nxny: 2.5, pxny: 2.5 } : undefined,
      seed: Math.floor(Math.random() * 100000) + 1, recipeId: 'red-oak', textureMode: 'full',
      position: { x: 0, y: 0, z: 0 },
      rotation: { x: 0, y: 0, z: 0 }, scale: { x: 1, y: 1, z: 1 }, supports: false, visible: true,
    }
    const spot = findSpot(obj)
    obj.position = { x: spot.x, y: spot.y, z: 0 }
    setObjects((os) => [...os, obj])
    setSelectedId(obj.id)
    setSelectedIds([obj.id])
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
    const viewParam = params.get('view')
    if (viewParam === 'iso' || viewParam === 'front' || viewParam === 'top' || viewParam === 'bottom' || viewParam === 'fit') goView(viewParam)
    if (params.get('workplane') === '0') setShowWorkplane(false)
    const variant = params.get('variant')
    if (variant !== null && Number.isFinite(Number(variant))) {
      const id = targetId ?? selectedRef.current
      if (id) patchObject(id, { potVariant: Math.max(0, Math.min(FLOWER_POT_VARIANTS.length - 1, Math.floor(Number(variant)))) })
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  /** World bounding box of an object as currently transformed. */
  const bboxOf = (obj: SceneObject): THREE.Box3 => {
    const g = transformedGeometry(obj)
    g.computeBoundingBox()
    return g.boundingBox!
  }
  /** Apply a new rotation, then drop so the lowest point sits on the bed. */
  const orientToBed = (id: string, rotation: { x: number; y: number; z: number }) => {
    const obj = objectsRef.current.find((o) => o.id === id)
    if (!obj) return
    const g = getObjectGeometry(obj).clone()
    const m = new THREE.Matrix4().compose(
      new THREE.Vector3(0, 0, 0),
      new THREE.Quaternion().setFromEuler(new THREE.Euler(rotation.x, rotation.y, rotation.z)),
      new THREE.Vector3(obj.scale.x, obj.scale.y, obj.scale.z),
    )
    g.applyMatrix4(m)
    g.computeBoundingBox()
    const minZ = g.boundingBox!.min.z
    // position.z becomes -minZ (geometry rotated about its own origin).
    patchObject(id, { rotation, position: { x: obj.position.x, y: obj.position.y, z: -minZ } })
  }
  const doLayFlat = (id: string) => {
    const obj = objectsRef.current.find((o) => o.id === id)
    if (!obj) return
    const e = layFlat(getObjectGeometry(obj))
    orientToBed(id, { x: e.x, y: e.y, z: e.z })
  }
  const doAutoOrient = (id: string) => {
    const obj = objectsRef.current.find((o) => o.id === id)
    if (!obj) return
    const r = autoOrient(getObjectGeometry(obj))
    orientToBed(id, { x: r.rotation.x, y: r.rotation.y, z: r.rotation.z })
  }

  /** Build the per-object export items (model + supports + bed sheet),
   *  the effective support filament and the bed-guard problems. Shared
   *  by the real export and by the in-dialog estimate, so the estimate
   *  is computed from exactly the geometry that will be exported. */
  const buildExportItems = async (s: PrintSettings) => {
    const exportObjs = objectsRef.current.filter((o) => o.visible)
    const supportOpts = { zGapMm: s.supportZGapMm, oversizeMm: s.supportOversizeMm }
    const t = Math.max(0.2, s.bedSheetThicknessMm)
    const items: Array<{ o: SceneObject; geo: THREE.BufferGeometry; modelGeo: THREE.BufferGeometry; supportsGeo: THREE.BufferGeometry | null; sheetGeo: THREE.BufferGeometry | null }> = []
    for (const o of exportObjs) {
      const geo = transformedGeometry(o)
      let supportsGeo: THREE.BufferGeometry | null = null
      if (s.supports || o.supports) {
        const sg = buildSupportPillars(geo, undefined, s.overhangAngleDeg, supportOpts)
        if (sg.getAttribute('position')?.count) supportsGeo = sg
      }
      let sheetGeo: THREE.BufferGeometry | null = null
      let modelGeo = geo
      if (s.bedSheet) {
        geo.computeBoundingBox()
        const bb = geo.boundingBox!
        sheetGeo = new THREE.BoxGeometry(bb.max.x - bb.min.x + 6, bb.max.y - bb.min.y + 6, t)
        sheetGeo.translate((bb.min.x + bb.max.x) / 2, (bb.min.y + bb.max.y) / 2, t / 2)
        modelGeo = geo.clone()
        modelGeo.translate(0, 0, t)
      }
      items.push({ o, geo, modelGeo, supportsGeo, sheetGeo })
      // Yield between objects: support generation on a multi-part plate
      // (the crane) is seconds of synchronous work per part, and running
      // it in one block froze the page when the estimate kicked in.
      await new Promise((r) => setTimeout(r, 0))
    }
    const anyRisky = items.some((i) => toppleRisk(i.geo).risky)
    const firstCh = items.length ? exportChannelsOf(items[0].o, recipeById(items[0].o.recipeId)) : []
    const modelBaseId = firstCh[0]?.filamentId ?? s.filamentId
    const effSupportId = s.supportStrategy === 'same' ? modelBaseId
      : s.supportStrategy === 'auto' && anyRisky ? modelBaseId
      : oppositeSupportFilamentId(modelBaseId, s.supportFilamentId)
    const sEff: PrintSettings = { ...s, supportFilamentId: effSupportId }
    const anySupports = items.some((i) => i.supportsGeo || i.sheetGeo)
    const problems: string[] = []
    {
      const hx = PRINTER.bedMm.x / 2, hy = PRINTER.bedMm.y / 2, hz = PRINTER.bedMm.z, EPS = 0.01
      const bed = `${PRINTER.bedMm.x}x${PRINTER.bedMm.y}x${PRINTER.bedMm.z}`
      const outside = (b: THREE.Box3) => b.min.x < -hx - EPS || b.max.x > hx + EPS || b.min.y < -hy - EPS || b.max.y > hy + EPS || b.max.z > hz + EPS
      const sunk = (b: THREE.Box3) => b.min.z < -EPS
      for (const i of items) {
        i.modelGeo.computeBoundingBox()
        const modelBad = outside(i.modelGeo.boundingBox!) || sunk(i.modelGeo.boundingBox!)
        const parts: Array<[string, THREE.BufferGeometry | null]> = [['model', i.modelGeo], ['supports', i.supportsGeo], ['bed sheet', i.sheetGeo]]
        for (const [label, g] of parts) {
          if (!g) continue
          g.computeBoundingBox()
          const b = g.boundingBox!
          if (!outside(b) && !sunk(b)) continue
          const reasons: string[] = []
          if (sunk(b)) reasons.push(`sunk below the bed (lowest point ${b.min.z.toFixed(1)} mm — lift it onto the plate, e.g. Lay flat / Auto-orient)`)
          if (outside(b)) reasons.push(label === 'model' ? `reaches outside the ${bed} bed` : `${label} reach outside the ${bed} bed`)
          const hint = label !== 'model' && !modelBad ? ` (the model itself fits — move it in from the edge, or disable/shrink the ${label})` : ''
          problems.push(`${i.o.name} — ${label}: ${reasons.join(' and ')}${hint}`)
        }
      }
    }
    return { exportObjs, items, sEff, effSupportId, anySupports, problems }
  }

  /** Build the G-code parts (ACE slots, painting, balance target) for
   *  the items from buildExportItems. Shared by export and estimate. */
  const buildGCodeParts = (s: PrintSettings, items: Array<{ o: SceneObject; geo: THREE.BufferGeometry; modelGeo: THREE.BufferGeometry; supportsGeo: THREE.BufferGeometry | null; sheetGeo: THREE.BufferGeometry | null }>, effSupportId: string) => {
    const supportSlot = Math.max(0, aceSlotOf(effSupportId))
    const slotTemps: Record<number, number> = {}
    ACE_SLOT_ORDER.forEach((id, i) => { slotTemps[i] = filamentById(id).nozzleC })
    const primarySlot = aceSlotOf(s.filamentId)
    if (primarySlot >= 0) slotTemps[primarySlot] = s.nozzleC
    let balanceTarget: { x: number; y: number; avgPct: number } | undefined
    if (s.balancedInfill) {
      const legsItem = items.find((i) => i.o.kind === 'crane-legs')
      const bodyItem = items.find((i) => i.o.kind === 'crane-body')
      if (legsItem && bodyItem && legsItem.o.groupId && legsItem.o.groupId === bodyItem.o.groupId) {
        const pos = legsItem.modelGeo.getAttribute('position')
        const pts: Array<[number, number]> = []
        if (pos) for (let vi = 0; vi < pos.count; vi++) { if (pos.getZ(vi) < 2.2) pts.push([pos.getX(vi), pos.getY(vi)]) }
        if (pts.length >= 3) {
          pts.sort((a, b) => a[0] - b[0] || a[1] - b[1])
          const cross = (o: [number, number], a: [number, number], b: [number, number]) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0])
          const lo: Array<[number, number]> = [], up: Array<[number, number]> = []
          for (const pt of pts) { while (lo.length >= 2 && cross(lo[lo.length - 2], lo[lo.length - 1], pt) <= 0) lo.pop(); lo.push(pt) }
          for (let vi = pts.length - 1; vi >= 0; vi--) { const pt = pts[vi]; while (up.length >= 2 && cross(up[up.length - 2], up[up.length - 1], pt) <= 0) up.pop(); up.push(pt) }
          const hull = lo.slice(0, -1).concat(up.slice(0, -1))
          let ax = 0, ay = 0, a2 = 0
          for (let hi = 0; hi < hull.length; hi++) { const [x1, y1] = hull[hi], [x2, y2] = hull[(hi + 1) % hull.length]; const cr = x1 * y2 - x2 * y1; ax += (x1 + x2) * cr; ay += (y1 + y2) * cr; a2 += cr }
          if (Math.abs(a2) > 1) balanceTarget = { x: ax / (3 * a2), y: ay / (3 * a2), avgPct: 10 }
        }
      }
    }
    const parts: GCodePart[] = []
    const noneBaseId = s.wasteMode === 'none' && items.length ? exportChannelsOf(items[0].o, recipeById(items[0].o.recipeId))[0]?.filamentId : undefined
    for (const i of items) {
      const recipe = recipeById(i.o.recipeId)
      const channels = noneBaseId ? [{ filamentId: noneBaseId, coverage: 100 }] : exportChannelsOf(i.o, recipe)
      const baseSlot = Math.max(0, aceSlotOf(channels[0]?.filamentId ?? s.filamentId))
      const colorAt = noneBaseId ? undefined : (i.o.colorPattern && i.o.colorPattern !== 'wood') ? makePatternSampler(i.o) : makeSlotSampler(i.o, recipe)
      const mainChannel = channels.reduce((a, b) => (b.coverage > a.coverage ? b : a), channels[0])
      let interiorSlot = mainChannel ? Math.max(0, aceSlotOf(mainChannel.filamentId)) : baseSlot
      const candId = s.interiorFilamentId === 'main' ? s.filamentId : s.interiorFilamentId
      if (!noneBaseId && candId && candId !== 'template' && candId !== 'auto') {
        if (filamentById(candId).material === filamentById(channels[0]?.filamentId ?? candId).material) interiorSlot = Math.max(0, aceSlotOf(candId))
      }
      parts.push({ geometry: i.modelGeo, baseSlot, interiorSlot, interiorAuto: s.interiorFilamentId === 'auto', colorAt, role: 'model', balanceTarget: (i.o.kind === 'crane-body' || i.o.kind === 'crane-neck') ? balanceTarget : undefined })
      if (i.supportsGeo) parts.push({ geometry: i.supportsGeo, baseSlot: noneBaseId ? Math.max(0, aceSlotOf(noneBaseId)) : supportSlot, bodyColorSlot: s.interiorFilamentId === 'auto' ? undefined : interiorSlot, role: 'support' })
      if (i.sheetGeo) parts.push({ geometry: i.sheetGeo, baseSlot: noneBaseId ? Math.max(0, aceSlotOf(noneBaseId)) : supportSlot, role: 'support', sheet: true })
    }
    const initialSlot = parts[0]?.interiorSlot ?? parts[0]?.baseSlot ?? 0
    return { parts, initialSlot, slotTemps, balanceTarget }
  }

  type GCodeStats = { swaps: number; timeSec?: number; gramsBySlot?: number[]; totalG?: number; wasteG?: number; supportG?: number; measuredCom?: { x: number; y: number } | null }
  /** Generate the final G-code, including the balanced-infill closed
   *  loop (re-aim + regenerate when the MEASURED centre of mass misses
   *  the target by more than 0.75 mm, max 2 corrections). */
  const generateFinalGCode = async (parts: GCodePart[], s: PrintSettings, slotTemps: Record<number, number>, initialSlot: number, balanceTarget: { x: number; y: number; avgPct: number } | undefined, stats: GCodeStats, onProgress?: (f: number) => void) => {
    if (!balanceTarget) return generateGCode(parts, s, PRINTER.name, slotTemps, initialSlot, onProgress, stats)
    // Closed loop on the MEASURED centre of mass: re-aim the solver in
    // damped cumulative steps (the solver's response gain is ~1.25, so
    // a full step overshoots and oscillates — 0.8 damps it), and keep
    // the BEST generation seen, never just the last one.
    let aim = balanceTarget
    let best: { blob: Blob; off: number; snap: GCodeStats } | null = null
    for (let iter = 0; iter < 4; iter++) {
      const blob = await generateGCode(parts, s, PRINTER.name, slotTemps, initialSlot, onProgress, stats)
      const m = stats.measuredCom
      if (!m) return blob
      const off = Math.hypot(m.x - balanceTarget.x, m.y - balanceTarget.y)
      if (!best || off < best.off) best = { blob, off, snap: { ...stats, gramsBySlot: stats.gramsBySlot ? [...stats.gramsBySlot] : undefined, measuredCom: m } }
      if (off <= 0.75) break
      aim = { x: aim.x + (balanceTarget.x - m.x) * 0.8, y: aim.y + (balanceTarget.y - m.y) * 0.8, avgPct: balanceTarget.avgPct }
      for (const p of parts) if (p.balanceTarget) p.balanceTarget = aim
      stats.measuredCom = null
    }
    if (best) Object.assign(stats, best.snap)
    return best ? best.blob : generateGCode(parts, s, PRINTER.name, slotTemps, initialSlot, onProgress, stats)
  }

  const doExport = async (format: 'stl' | '3mf' | 'gcode') => {
    // Export the whole plate: every VISIBLE object, each with its own
    // supports/sheet. Hidden objects are left out.
    const exportObjs = objectsRef.current.filter((o) => o.visible)
    if (!exportObjs.length) { setBanner('Nothing visible to export — unhide a model first.'); return }
    const obj = exportObjs.find((o) => o.id === selectedRef.current) ?? exportObjs[0]
    const s = settingsRef.current
    // File name: user's name (or design/object), nozzle size at the START.
    const baseName = (s.exportFileName.trim() || (exportObjs.length === 1 ? obj.name : designName)).replace(/[^a-z0-9-_]+/gi, '-').replace(/^-+|-+$/g, '').toLowerCase() || 'plate'
    const safe = `${s.nozzleMm}mm-${baseName}`
    // Supports are generated from the overhang angle the printer can handle
    // and travel inside the exported file (G-code layers + 3MF object).
    // Wood texture never triggers them: it is surface-only, and the support
    // generator ignores texture-scale faces at the 60° limit. Bed guard:
    // any geometry outside the bed or sunk below z=0 aborts the export.
    const { items, sEff, effSupportId, anySupports, problems } = await buildExportItems(s)
    if (problems.length) {
      setBanner(`Export stopped: ${problems.join('; ')}. Move/resize onto the plate first. No file was written.`)
      return
    }
    const mergeAll = (gs: THREE.BufferGeometry[]) => {
      if (gs.length === 1) return gs[0]
      // Normalize attribute sets (drop uv) so mixed geometry types merge.
      const norm = gs.map((g) => { const n = g.index ? g.toNonIndexed() : g.clone(); n.deleteAttribute('uv'); return n })
      return mergeGeometries(norm, false) ?? norm[0]
    }
    const supFil = filamentById(effSupportId)
    // Save target: the browser save picker, starting in Downloads with the
    // file name filled in (picked now, while the click still counts as a
    // user gesture). Falls back to a normal download where unavailable.
    const ext = format === 'stl' ? 'stl' : format === 'gcode' ? 'gcode' : '3mf'
    const picked = await pickSaveHandle(`${safe}.${ext}`, format === 'gcode' ? 'text/plain' : format === 'stl' ? 'model/stl' : 'model/3mf')
    if (picked === 'cancelled') { setBanner('Export cancelled — no file saved.'); return }
    const save = async (blob: Blob, name: string) => { if (picked) await writeToHandle(picked, blob); else downloadBlob(blob, name) }
    if (format === 'stl') {
      // STL is single-material: models at true height (no sheet lift), and
      // say so instead of silently dropping supports/sheet.
      await save(exportSTL(mergeAll(items.map((i) => i.geo)), `${exportObjs.length} models`, s), `${safe}.stl`)
      if (anySupports) setBanner(`STL exported: ${exportObjs.length} model(s) only, at true height. STL cannot carry separate support material — use Export 3MF or G-code for the print-ready file with opposite-material supports and bed sheet included.`)
      else setBanner(`STL exported: ${exportObjs.length} model(s).`)
    }
    else if (format === 'gcode') {
      // USB print file: every part carries its ACE slot; outer walls are
      // painted by sampling the same wood canvas the viewer shows, so the
      // printer swaps ACE filaments per color run — no slicing needed.
      const { parts, initialSlot, slotTemps, balanceTarget } = buildGCodeParts(s, items, effSupportId)
      setExportPct(0)
      try {
        const stats: GCodeStats = { swaps: 0 }
        const blob = await generateFinalGCode(parts, s, slotTemps, initialSlot, balanceTarget, stats, (f) => setExportPct(f))
        await save(blob, `${safe}.gcode`)
        const hrs = Math.floor((stats.timeSec ?? 0) / 3600), mins = Math.round(((stats.timeSec ?? 0) % 3600) / 60)
        setBanner(`G-code exported (USB print-ready): ${exportObjs.length} model(s)${anySupports ? ' with supports/sheet' : ''} — everything is in the file. Estimated print time ~${hrs > 0 ? `${hrs}h ${String(mins).padStart(2, '0')}m` : `${mins}m`}, filament ${stats.totalG ?? '?'}g${stats.supportG ? ` (supports ${stats.supportG}g)` : ''}, purge waste ${stats.wasteG ?? 0}g from ${stats.swaps} swaps.${balanceTarget && stats.measuredCom ? ` Balanced infill: centre of mass measured from the file (${stats.measuredCom.x.toFixed(1)}, ${stats.measuredCom.y.toFixed(1)}), ${Math.hypot(stats.measuredCom.x - balanceTarget.x, stats.measuredCom.y - balanceTarget.y).toFixed(1)}mm from the middle of the feet.` : ''} Full per-slot breakdown is in the file footer. Plug in the USB and print.`)
      } catch (e) {
        setBanner(`G-code export failed: ${e instanceof Error ? e.message : String(e)}${picked ? ` — the file ${safe}.gcode you picked is EMPTY (nothing was written); delete it and export again.` : ''}`)
      } finally {
        setExportPct(null)
      }
    } else {
      const objs: Parameters<typeof export3MF>[0] = []
      for (const i of items) {
        const recipe = recipeById(i.o.recipeId)
        const channels = patternChannelsMeasured(i.o) ?? exportChannelsOf(i.o, recipe)
        const exportRecipe: WoodRecipe = channels === recipe.channels ? recipe : { ...recipe, id: `pattern-${i.o.colorPattern}`, name: PATTERNS.find((p) => p.id === i.o.colorPattern)?.name ?? recipe.name, channels }
        objs.push({ name: i.o.name, geometry: i.modelGeo, recipe: exportRecipe, settings: sEff, seed: i.o.seed, textureMode: i.o.textureMode, role: 'model' })
        if (i.supportsGeo) objs.push({ name: `${i.o.name} — supports (${supFil.brand} ${supFil.name})`, geometry: i.supportsGeo, recipe, settings: sEff, seed: i.o.seed, textureMode: i.o.textureMode, role: 'support' })
        if (i.sheetGeo) objs.push({ name: `${i.o.name} — bed sheet (${supFil.brand} ${supFil.name})`, geometry: i.sheetGeo, recipe, settings: sEff, seed: i.o.seed, textureMode: i.o.textureMode, role: 'support' })
      }
      setExportPct(0.05)
      void export3MF(objs, (f) => setExportPct(0.05 + f * 0.95))
        .then(async (b) => { await save(b, `${safe}.3mf`); setBanner(`Exported 3MF: ${safe}.3mf — ${exportObjs.length} model(s) with printer settings and ACE filaments embedded. Note: waste mode and color painting are baked into G-code exports only; a 3MF opened in a slicer prints as a normal multi-filament job (prime tower, standard supports) unless you slice it there. For the low/no-waste result, export USB G-code instead.`) })
        .catch((e) => setBanner(`3MF export failed: ${e instanceof Error ? e.message : String(e)}`))
        .finally(() => setExportPct(null))
    }
  }

  // In-dialog estimate: while the export dialog is open, run the REAL
  // generator (debounced) so the panel below the export buttons shows
  // the same per-colour grams, time and waste the file footer will get.
  useEffect(() => {
    if (!exportOpen) return
    const visibleObjs = objects.filter((o) => o.visible)
    const key = JSON.stringify({ s: settings, o: visibleObjs.map((o) => [o.id, o.kind, o.recipeId, o.colorPattern, o.seed, o.textureMode, o.position, o.rotation, o.scale, o.supports, o.groupId]) })
    estimatePendingKeyRef.current = key
    if (key === estimateKeyRef.current && exportEstimate) return
    // Big plates (the crane, or many parts) used to auto-start a full
    // G-code generation 600 ms after the dialog opened and lock the
    // page. They now wait for an explicit Calculate click.
    const costly = visibleObjs.length > 3 || visibleObjs.some((o) => o.kind.startsWith('crane'))
    if (costly && estimateArmedKeyRef.current !== key) { setEstimateBusy(false); return }
    const run = ++estimateRunRef.current
    setEstimateBusy(true)
    setEstimateError(null)
    const timer = window.setTimeout(async () => {
      try {
        const sNow = settingsRef.current
        const { items, effSupportId, problems } = await buildExportItems(sNow)
        if (problems.length) {
          if (run === estimateRunRef.current) { setEstimateError(problems[0]); setEstimateBusy(false) }
          return
        }
        const { parts, initialSlot, slotTemps, balanceTarget } = buildGCodeParts(sNow, items, effSupportId)
        const stats: GCodeStats = { swaps: 0 }
        await generateFinalGCode(parts, sNow, slotTemps, initialSlot, balanceTarget, stats, (f) => { if (run === estimateRunRef.current) setEstimatePct(f) })
        if (run !== estimateRunRef.current) return
        estimateKeyRef.current = key
        setExportEstimate({ gramsBySlot: stats.gramsBySlot ?? [], totalG: stats.totalG ?? 0, wasteG: stats.wasteG ?? 0, supportG: stats.supportG ?? 0, swaps: stats.swaps, timeSec: stats.timeSec ?? 0 })
      } catch (e) {
        if (run === estimateRunRef.current) setEstimateError(e instanceof Error ? e.message : String(e))
      } finally {
        if (run === estimateRunRef.current) { setEstimateBusy(false); setEstimatePct(null) }
      }
    }, 600)
    return () => { window.clearTimeout(timer); estimateRunRef.current++; setEstimateBusy(false); setEstimatePct(null) }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [exportOpen, settings, objects, estimateNonce])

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
        registerUploadedGeometry(obj, geo) // must precede findSpot: it reads the cached geometry
        const spot = findSpot(obj)
        obj.position = { x: spot.x, y: spot.y, z: 0 }
        setObjects((os) => [...os, obj])
        setSelectedId(obj.id)
      } catch (e) {
        setBanner(`Could not load ${file.name}: ${e instanceof Error ? e.message : String(e)}`)
      }
    })
  }

  const pickStlFile = () => {
    const inp = document.createElement('input')
    inp.type = 'file'
    inp.accept = '.stl'
    inp.onchange = () => { const f = inp.files?.[0]; if (f) onUploadStl(f) }
    inp.click()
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

  if (screen === 'home') {
    return (
      <HomePage
        designs={homeDesigns}
        onOpenDesign={(name) => { if (name === designName) { setScreen('studio'); setDesignUrl(name) } else switchDesign(name); setScreen('studio') }}
        onDeleteDesign={deleteDesignByName}
        onRenameDesign={renameDesignByName}
        onNewDesign={newDesign}
        onOpenPreset={openLibraryDesign}
        onUploadStl={() => { setScreen('studio'); window.setTimeout(() => pickStlFile(), 60) }}
        lightMode={lightMode}
        onToggleLight={() => setLightMode((v) => !v)}
      />
    )
  }

  return (
    <div className="app">
      <header className="topbar">
        <h1>Kobra Wood Studio — Anycubic Kobra 3 Max V2</h1>
        <button onClick={() => { setDesignUrl(null); setScreen('home') }}>⌂ Designs home</button>
        <button onClick={() => addModel('test-tile')}>Add Test Tile A</button>
        <button onClick={() => { setObjects([]); setSelectedId(null); setSelectedIds([]); setFitArmed(false); setFitFirstKey(null); setGroupPickMode(false) }}>Clear plate</button>
        <button onClick={undo} disabled={!pastRef.current.length}>Undo (Ctrl+Z)</button>
        <button onClick={redo} disabled={!futureRef.current.length}>Redo</button>
        <button onClick={() => { setSelectedIds(objects.map((o) => o.id)); if (!selectedId && objects[0]) setSelectedId(objects[0].id) }}>Select all</button>
        <button className="primary" onClick={() => setExportOpen(true)} disabled={!objects.some((o) => o.visible)}>Export 3MF</button>
        <button className={fitArmed ? 'primary' : ''} onClick={() => { setFitArmed((v) => !v); setFitFirstKey(null); setBanner(fitArmed ? 'Auto-fit cancelled.' : 'Auto-fit: click the first object (or any member of a group), then click the second to fit onto it.') }}>Auto-fit</button>
        <div className="spacer" />
        <span className="note">420 × 420 × 500 mm · 2× ACE (8 slots)</span>
        <button onClick={() => setLightMode((v) => !v)}>{lightMode ? 'Dark mode' : 'Light mode'}</button>
        <button className={chatOpen ? 'primary' : ''} onClick={() => setChatOpen((v) => !v)}>AI Chat</button>
      </header>
      {banner && <div className="banner">{banner} <button onClick={() => setBanner('')}>Dismiss</button></div>}
      <div className="main">
        <div style={{ display: 'flex', flexDirection: 'column', minHeight: 0, background: 'var(--panel)', borderRight: '1px solid var(--border)' }}>
          <div style={{ padding: '10px 10px 0' }}>
            <label style={{ marginTop: 0 }}>Design name — rename this design (autosaves{savedAt ? ` · saved ${savedAt}` : ''})</label>
            <input key={designName} defaultValue={designName} onBlur={(e) => renameDesign(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') renameDesign((e.target as HTMLInputElement).value) }} aria-label="Design name — type a new name and press Enter to rename" />
            <p className="note" style={{ margin: '4px 0 0' }}>Type a new name and press Enter (or click away) to rename. The link, autosave and version history follow the new name.</p>
            <div className="row" style={{ marginTop: 6 }}>
              <select value={designName} onChange={(e) => switchDesign(e.target.value)} aria-label="Open design">
                {designList.map((d) => <option key={d} value={d}>{d}</option>)}
              </select>
            </div>
            <div className="row" style={{ marginTop: 6 }}>
              <button className="primary" onClick={newDesign}>New design</button>
              <button onClick={deleteDesign} disabled={designList.length <= 1}>Delete</button>
            </div>
            <div className="row" style={{ marginTop: 6 }}>
              <button onClick={() => setHistoryOpen((v) => !v)}>Version history ({histList.length})</button>
            </div>
            {historyOpen && (
              <div style={{ marginTop: 6, maxHeight: 240, overflowY: 'auto', border: '1px solid var(--border)', borderRadius: 8, padding: 8 }}>
                <p className="note" style={{ margin: '0 0 6px' }}>Snapshots of this design, newest first — stored only in this browser (never uploaded, never committed to GitHub). History survives deletions under the design's name.</p>
                {histList.length === 0 && <p className="note">No versions yet — the first snapshot lands as you edit.</p>}
                {histList.map((h, i) => (
                  <div key={h.ts} className="row" style={{ marginTop: 4, alignItems: 'center' }}>
                    <span className="note" style={{ flex: 1 }}>{new Date(h.ts).toLocaleString()} · {h.objects.length} object(s){i === 0 ? ' · latest' : ''}</span>
                    <button onClick={() => restoreHistory(h)} disabled={i === 0}>Restore</button>
                  </div>
                ))}
              </div>
            )}
          </div>
          <div className="seg" style={{ margin: 10, alignSelf: 'flex-start' }} role="group" aria-label="Library">
            <button className={leftTab === 'studio' ? 'on' : ''} onClick={() => setLeftTab('studio')}>Models & Wood</button>
            <button className={leftTab === 'tracks' ? 'on' : ''} onClick={() => setLeftTab('tracks')}>Tracks ({TRACK_SHAPES.length})</button>
            <button className={leftTab === 'toys' ? 'on' : ''} onClick={() => setLeftTab('toys')}>Flexi Toys</button>
          </div>
          <div style={{ overflowY: 'auto', minHeight: 0 }}>
            {leftTab === 'studio' ? (
              <LibraryPanel
                onAdd={(kind) => (kind === 'crane' ? openLibraryDesign('crane') : kind === 'flexi-dino' ? openLibraryDesign('flexi-dino') : addModel(kind))}
                onApplyRecipe={(rid) => { if (selectedId) patchObject(selectedId, { recipeId: rid }) }}
                onApplySolid={(fid) => patchSettings({ filamentId: fid })}
                selectedRecipeId={selected?.recipeId ?? null}
              />
            ) : leftTab === 'toys' ? (
              <ToyLibrary onAddFlexi={() => openLibraryDesign('flexi-dino')} onOpenToy={(id) => openLibraryDesign(id)} onUploadStl={pickStlFile} />
            ) : (
              <TrackLibrary onAddTrack={addTrackShape} />
            )}
          </div>
        </div>
        <div className="viewport-wrap">
          <Viewport lightMode={lightMode} objects={objects} selectedId={selectedId} selectedIds={selectedIds} onSelect={handleSelect} onDeselect={() => { if (!fitArmed && !groupPickMode) { setSelectedId(null); setSelectedIds([]) } }} settings={settings} transformMode={transformMode} onTransformChange={(id, patch) => patchObject(id, patch)} viewSignal={viewSignal} showWorkplane={showWorkplane}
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
              <button onClick={() => goView('bottom')}>Bottom</button>
              <button onClick={() => goView('fit')}>Fit model</button>
              <button className={showWorkplane ? 'on' : ''} onClick={() => setShowWorkplane((v) => !v)}>{showWorkplane ? 'Workplane on' : 'Workplane off'}</button>
            </div>
          </div>
          {groupPickMode && (
            <div className="hud hud-bc" style={{ zIndex: 45 }}>
              <b>Picking group members: {selectedIds.length} picked</b>
              <span>{selectedIds.map((id) => objects.find((o) => o.id === id)?.name).filter(Boolean).join(', ') || 'click objects in the view, or tick boxes in the Inspector list'}</span>
              <button className="primary" disabled={selectedIds.length < 2} onClick={finishGroupPick}>Done — group {selectedIds.length} objects</button>
              <button onClick={() => { setGroupPickMode(false); setBanner('Group picking cancelled.') }}>Cancel</button>
            </div>
          )}
          {!groupPickMode && selectedIds.length >= 2 && (
            <div className="hud hud-bc" style={{ zIndex: 45 }}>
              <b>{selectedIds.length} objects picked</b>
              {pickedGroupId ? (
                <button className="primary" onClick={ungroupPicked}>Ungroup these {selectedIds.length} objects</button>
              ) : (
                <button className="primary" onClick={() => makeGroupFromSelected()}>Group these {selectedIds.length} objects</button>
              )}
              <button onClick={() => setSelectedIds(selectedId ? [selectedId] : [])}>Clear picks</button>
            </div>
          )}
          <div className="hud hud-bl">Drag = rotate view · Ctrl+drag = move view · Scroll = zoom · Drag frame handles (colored balls) = resize · Drag gizmo arrows = move model · Shift+click or Ctrl+click = pick several</div>
          {selected && <div className="hud hud-br">{selected.name} · {selected.kind} · seed {selected.seed}</div>}
          {chatOpen && <ChatPanel onTool={onTool} onUploadStl={onUploadStl} onStorageError={setBanner} />}
          {exportPct !== null && (
            <div style={{ position: 'fixed', top: 64, left: '50%', transform: 'translateX(-50%)', zIndex: 200, background: 'var(--card, #fff)', border: '1px solid #ccc', borderRadius: 10, padding: '10px 16px', boxShadow: '0 6px 24px rgba(0,0,0,0.25)', minWidth: 300, pointerEvents: 'none' }}>
              <div style={{ fontWeight: 600, marginBottom: 6 }}>Exporting print file… {Math.round(exportPct * 100)}%</div>
              <div style={{ height: 10, borderRadius: 5, background: '#e5e0d8', overflow: 'hidden' }}>
                <div style={{ height: '100%', width: `${Math.round(exportPct * 100)}%`, background: '#d97b2f', transition: 'width 120ms linear' }} />
              </div>
              <div style={{ fontSize: 12, opacity: 0.75, marginTop: 4 }}>Slicing layer by layer — the page stays responsive.</div>
            </div>
          )}
          {exportOpen && (() => {
            const risky = objects.filter((o) => o.visible).map((o) => ({ o, r: toppleRisk(transformedGeometry(o)) })).filter((x) => x.r.risky)
            const note = risky.length
              ? `Tall-part warning: ${risky.map((x) => `${x.o.name} is ${x.r.slender.toFixed(1)}x taller than its narrow base`).join('; ')}. With Support material = Auto it will use SAME-material supports there (better grip); opposite material would not hold it up.`
              : null
            const seenFil = new Set<string>()
            const colorSummary: string[] = []
            for (const o of objects.filter((x) => x.visible)) {
              const r = recipeById(o.recipeId)
              const isPattern = o.colorPattern && o.colorPattern !== 'wood'
              const label = isPattern ? `${PATTERNS.find((p) => p.id === o.colorPattern)?.name ?? 'Pattern'} pattern` : r.name
              for (const c of exportChannelsOf(o, r)) {
                const key = `${o.id}:${c.filamentId}`
                if (seenFil.has(key)) continue
                seenFil.add(key)
                const f = filamentById(c.filamentId)
                colorSummary.push(`${o.name} · ${label}: ${f.brand} ${f.name} ${f.material} — ${aceLabel(c.filamentId)}`)
              }
            }
            const firstVisible = objects.find((x) => x.visible)
            const modelBaseId = firstVisible ? (exportChannelsOf(firstVisible, recipeById(firstVisible.recipeId))[0]?.filamentId ?? settings.filamentId) : settings.filamentId
            const effSupId = settings.supportStrategy === 'same' || (settings.supportStrategy === 'auto' && risky.length > 0) ? modelBaseId
              : oppositeSupportFilamentId(modelBaseId, settings.supportFilamentId)
            colorSummary.push(`Supports/sheet: ${aceLabel(effSupId)}${settings.supportStrategy === 'auto' ? ' (Auto: opposite material, same material for tall parts)' : ''}`)
            colorSummary.push(settings.interiorFilamentId === 'auto'
              ? 'Interior (under the patterned skin): Auto — each layer\'s fill prints in the same color as the rest of that layer (no interior swaps)'
              : !settings.interiorFilamentId || settings.interiorFilamentId === 'template'
              ? 'Interior (under the patterned skin): the main color — the template color (each model\'s first color above)'
              : `Interior (under the patterned skin): ${aceLabel(settings.interiorFilamentId === 'main' ? settings.filamentId : settings.interiorFilamentId)} — ${filamentById(settings.interiorFilamentId === 'main' ? settings.filamentId : settings.interiorFilamentId).brand} ${filamentById(settings.interiorFilamentId === 'main' ? settings.filamentId : settings.interiorFilamentId).name}`)
            return (
              <ExportDialog
                settings={settings}
                defaultName={(selected?.name ?? designName).replace(/[^a-z0-9-_]+/gi, '-').toLowerCase().replace(/^-+|-+$/g, '') || 'model'}
                stabilityNote={note}
                colorSummary={colorSummary}
                anyObjectSupports={objects.some((o) => o.visible && o.supports)}
                balanceAvailable={(() => { const groups = new Map<string, Set<string>>(); for (const o of objects) { if (!o.visible || !o.groupId) continue; const set = groups.get(o.groupId) ?? new Set<string>(); set.add(o.kind); groups.set(o.groupId, set) } return [...groups.values()].some((k) => k.has('crane-body') && k.has('crane-legs')) })()}
                estimate={exportEstimate}
                estimateBusy={estimateBusy}
                estimateError={estimateError}
                estimatePct={estimatePct}
                estimateCostly={objects.filter((o) => o.visible).length > 3 || objects.some((o) => o.visible && o.kind.startsWith('crane'))}
                onEstimateRequest={() => { estimateArmedKeyRef.current = estimatePendingKeyRef.current; setEstimateNonce((n) => n + 1) }}
                onPatch={patchSettings}
                onExport={(f) => { doExport(f); setExportOpen(false) }}
                onClose={() => setExportOpen(false)}
              />
            )
          })()}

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
          onOpenExport={() => setExportOpen(true)}
          onDelete={(id) => { setObjects((os) => os.filter((o) => o.id !== id)); if (selectedId === id) setSelectedId(null); setSelectedIds((ids) => ids.filter((x) => x !== id)) }}
          onDuplicate={(id) => {
            const src = objectsRef.current.find((o) => o.id === id)
            if (!src) return
            const copy: SceneObject = { ...src, id: `obj-${nextId++}`, name: `${src.name} copy`, groupId: undefined, position: { ...src.position, x: src.position.x + 40, y: src.position.y + 40 } }
            setObjects((os) => [...os, copy])
            setSelectedId(copy.id)
          }}
          onCenter={(id) => { const o = objectsRef.current.find((x) => x.id === id); if (!o) return; const bb = bboxOf(o); const cx = (bb.min.x + bb.max.x) / 2; const cy = (bb.min.y + bb.max.y) / 2; patchObject(id, { position: { x: o.position.x - cx, y: o.position.y - cy, z: o.position.z } }) }}
          onDrop={(id) => { const o = objectsRef.current.find((x) => x.id === id); if (!o) return; const bb = bboxOf(o); patchObject(id, { position: { ...o.position, z: o.position.z - bb.min.z } }) }}
          onResetTransform={(id) => patchObject(id, { position: { x: 0, y: 0, z: 0 }, rotation: { x: 0, y: 0, z: 0 }, scale: { x: 1, y: 1, z: 1 } })}
          selectedCount={selectedIds.length}
          objects={objects}
          selectedIds={selectedIds}
          onPickToggle={(id) => {
            setSelectedIds((ids) => (ids.includes(id) ? ids.filter((x) => x !== id) : [...ids, id]))
            if (!selectedRef.current) setSelectedId(id)
          }}
          onSelectOnly={(id) => { setSelectedId(id); setSelectedIds([id]) }}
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
