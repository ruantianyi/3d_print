import { useEffect, useRef, useState } from 'react'
import type { PrintSettings, SceneObject, TextureMode } from '../types'
import { FILAMENTS, PRINTER, filamentById } from '../printer'
import { WOOD_RECIPES } from '../wood/recipes'
import { PATTERNS } from '../pattern/futuristic'
import { FLOWER_POT_VARIANTS, FLOWER_STAND_VARIANTS } from '../geometry/generators'
import { overhangRatio } from '../geometry/orient'
import { getObjectGeometry } from './Viewport'
import { trackShapeById } from '../track/catalog'

interface Props {
  obj: SceneObject | null
  settings: PrintSettings
  onPatchObject: (id: string, patch: Partial<SceneObject>) => void
  onPatchSettings: (patch: Partial<PrintSettings>) => void
  onLayFlat: (id: string) => void
  onAutoOrient: (id: string) => void
  onExport: (format: 'stl' | '3mf' | 'gcode') => void
  onDelete: (id: string) => void
  onDuplicate: (id: string) => void
  onCenter: (id: string) => void
  onDrop: (id: string) => void
  onResetTransform: (id: string) => void
  selectedCount?: number
  groupSize?: number
  objects?: SceneObject[]
  selectedIds?: string[]
  onPickToggle?: (id: string) => void
  onSelectOnly?: (id: string) => void
  onMakeGroup?: () => void
  onUngroup?: () => void
  groupPickMode?: boolean
  onFinishGroupPick?: () => void
  onCancelGroupPick?: () => void
}

function geometryVolumeCm3(obj: SceneObject): number {
  const geo = getObjectGeometry(obj)
  const pos = geo.getAttribute('position')
  if (!pos) return 0
  const idx = geo.getIndex()
  const tri = (a: number, b: number, c: number) => {
    const ax = pos.getX(a), ay = pos.getY(a), az = pos.getZ(a)
    const bx = pos.getX(b), by = pos.getY(b), bz = pos.getZ(b)
    const cx = pos.getX(c), cy = pos.getY(c), cz = pos.getZ(c)
    return (ax * (by * cz - bz * cy) - ay * (bx * cz - bz * cx) + az * (bx * cy - by * cx)) / 6
  }
  let vol = 0
  if (idx) {
    for (let i = 0; i < idx.count; i += 3) vol += tri(idx.getX(i), idx.getX(i + 1), idx.getX(i + 2))
  } else {
    for (let i = 0; i < pos.count; i += 3) vol += tri(i, i + 1, i + 2)
  }
  return Math.abs(vol) / 1000
}

const MODES: { id: TextureMode; label: string }[] = [
  { id: 'full', label: 'Full texture' },
  { id: 'simple', label: 'Simple texture' },
  { id: 'none', label: 'No texture' },
]

/** Number field that NEVER rewrites your text while you type: it keeps the
 *  raw text, and only converts/commits when you leave the box (blur) or
 *  press Enter. Escape restores the current value. */
function NumInput({ value, onCommit }: { value: number; onCommit: (n: number) => void }) {
  const format = (v: number) => String(Number.isFinite(v) ? Math.round(v * 100) / 100 : 0)
  const [text, setText] = useState(() => format(value))
  const focused = useRef(false)
  useEffect(() => { if (!focused.current) setText(format(value)) }, [value])
  const commit = () => {
    const n = Number(text)
    if (Number.isFinite(n) && text.trim() !== '') onCommit(n)
    setText(format(Number.isFinite(n) && text.trim() !== '' ? n : value))
  }
  return (
    <input
      type="number"
      value={text}
      onFocus={() => { focused.current = true }}
      onChange={(e) => setText(e.target.value)}
      onBlur={() => { focused.current = false; commit() }}
      onKeyDown={(e) => {
        if (e.key === 'Enter') (e.target as HTMLInputElement).blur()
        if (e.key === 'Escape') { setText(format(value)); (e.target as HTMLInputElement).blur() }
      }}
    />
  )
}

export default function InspectorPanel(p: Props) {
  const { obj, settings } = p
  // Plate checklist: the foolproof way to pick several objects — tick the
  // boxes, then Group selected. Clicking a name selects just that one.
  const objectsList = (p.objects?.length ?? 0) > 0 && (
    <>
      <h2>Objects on the plate ({p.objects!.length})</h2>
      <p className="note">Tick 2 or more boxes to pick them, then press <b>Group selected</b> below. In the viewport you can also Shift+click or Ctrl+click objects to add them.</p>
      {p.objects!.map((o) => (
        <div key={o.id} className="row" style={{ alignItems: 'center', gap: 8 }}>
          <input
            type="checkbox"
            checked={(p.selectedIds ?? []).includes(o.id)}
            onChange={() => p.onPickToggle?.(o.id)}
            aria-label={`Pick ${o.name} for grouping`}
          />
          <button style={{ flex: 1, textAlign: 'left' }} className={obj?.id === o.id ? 'primary' : ''} onClick={() => p.onSelectOnly?.(o.id)}>
            {o.name}{o.groupId ? ' · grouped' : ''}{o.visible ? '' : ' · hidden'}
          </button>
        </div>
      ))}
    </>
  )
  if (!obj) {
    return (
      <div className="panel right">
        <h2>Inspector</h2>
        {objectsList}
        <p className="note">Select a model in the viewport, or generate one from the library. Print settings and export stay available after selection.</p>
      </div>
    )
  }
  const isSupporter = obj.kind === 'track' && obj.trackShapeId ? Boolean(trackShapeById(obj.trackShapeId).supporter) : false
  const bevel = obj.bevel ?? { pxpy: 2.5, nxpy: 2.5, nxny: 2.5, pxny: 2.5 }
  const allBevel = bevel.pxpy
  const overhang = Math.round(overhangRatio(getObjectGeometry(obj)) * 100)
  const volume = geometryVolumeCm3(obj)
  const fil = filamentById(settings.filamentId)
  const density = fil.material === 'PETG' ? 1.27 : 1.24
  const shellFactor = Math.min(1, 0.35 + settings.wallCount * 0.08)
  const grams = volume * density * (shellFactor + (settings.infillPct / 100) * 0.4)
  const minutes = Math.max(4, Math.round((volume * 9) / Math.max(20, settings.speedMmS) * 10))
  const num = (v: number, fn: (n: number) => void) => <NumInput value={v} onCommit={fn} />

  return (
    <div className="panel right">
      {objectsList}
      <h2>Selected — {obj.name}</h2>
      {obj.kind === 'flower-pot' && (
        <>
          <label>Pot shape — all 10 in (254 mm) diameter</label>
          <select value={obj.potVariant ?? 0} onChange={(e) => { const i = Number(e.target.value); p.onPatchObject(obj.id, { potVariant: i, potHeightMm: FLOWER_POT_VARIANTS[i].height }) }}>
            {FLOWER_POT_VARIANTS.map((v, i) => <option key={v.name} value={i}>{v.name} — {Math.round(v.height)} mm tall</option>)}
          </select>
          {obj.potHeightMm !== undefined && Math.abs(obj.potHeightMm - FLOWER_POT_VARIANTS[obj.potVariant ?? 0].height) > 0.5 && (
            <p className="note">This saved pot keeps its original height ({Math.round(obj.potHeightMm)} mm) from before the templates became ~as tall as wide. Switching the shape above adopts the new template height; Scale Z also adjusts it.</p>
          )}
          <p className="note">Cylinder through the middle and top, rounded into the bottom, with a real floor (7 drainage holes) and four 2 mm legs. The matching numbered Stand is shaped for this pot; every stand fits every pot. Stretch it with Scale X/Y/Z below (scale the stand by the same X/Y so it still fits).</p>
          <label>Side holes (air-pruning) — punched through the wall</label>
          {(() => {
            const holes = obj.potHoles ?? { enabled: Boolean(FLOWER_POT_VARIANTS[obj.potVariant ?? 0]?.sideHoles), bands: 3, perBand: 15, diaMm: 15, shape: 'round' as const }
            const setHoles = (patch: Partial<{ enabled: boolean; bands: number; perBand: number; diaMm: number; shape: 'round' | 'tall' }>) => p.onPatchObject(obj.id, { potHoles: { ...holes, ...patch } })
            const holeShape: 'round' | 'tall' = holes.shape ?? (obj.potHoles ? 'tall' : 'round')
            return (
              <>
                <div className="row">
                  <button className={holes.enabled ? 'primary' : ''} onClick={() => setHoles({ enabled: true })}>Holes on</button>
                  <button className={!holes.enabled ? 'primary' : ''} onClick={() => setHoles({ enabled: false })}>No holes</button>
                </div>
                <label>Layers of holes around the side: {holes.bands}</label>
                <input type="range" min={1} max={6} step={1} value={holes.bands} onChange={(e) => setHoles({ bands: Number(e.target.value) })} />
                <label>Holes in each layer: {holes.perBand}</label>
                <input type="range" min={3} max={40} step={1} value={holes.perBand} onChange={(e) => setHoles({ perBand: Number(e.target.value) })} />
                <label>Hole shape</label>
                <div className="row">
                  <button className={holeShape === 'round' ? 'primary' : ''} onClick={() => setHoles({ shape: 'round' })}>Round (template)</button>
                  <button className={holeShape === 'tall' ? 'primary' : ''} onClick={() => setHoles({ shape: 'tall' })}>Tall (3x height)</button>
                </div>
                <label>Hole diameter / width: {holes.diaMm} mm (1.5 cm = 15)</label>
                <input type="range" min={3} max={30} step={1} value={holes.diaMm} onChange={(e) => setHoles({ diaMm: Number(e.target.value) })} />
                <p className="note">{holes.enabled ? `${holes.bands} layer(s) × ${holes.perBand} holes = ${holes.bands * holes.perBand} holes, each ${holes.diaMm} mm wide × ${holeShape === 'tall' ? holes.diaMm * 3 : holes.diaMm} mm tall${holeShape === 'tall' ? ' (3x tall)' : ' (round)'}, with a thin plus cross inside (both bars 1.4 mm — the vertical is as wide as the horizontal is tall) — big enough to block dirt, thin enough to barely block air. Real through-holes in the printed wall, and they export in the model. The bottom drainage holes have plus crosses too. New pots from the template start round; this pot keeps whatever shape it already has until you switch it here.` : 'Side holes are off for this pot — the wall is solid. (Bottom drainage holes keep their plus crosses either way.)'}</p>
              </>
            )
          })()}
        </>
      )}
      {obj.kind === 'flower-pot-cover' && (
        <>
          <label>Stand design — numbered to match the pots</label>
          <select value={obj.potVariant ?? 0} onChange={(e) => p.onPatchObject(obj.id, { potVariant: Number(e.target.value) })}>
            {FLOWER_STAND_VARIANTS.map((v, i) => <option key={v.name} value={i}>{v.name}</option>)}
          </select>
          <p className="note">Same saucer layout as before, reworked underneath: the pot's legs rest on four short riser posts, so the basin floor sits ~1 cm below the pot's bottom and water falls freely through the bottom holes (plus crosses and all) into the basin, which catches water and dirt. Nothing plugs the holes. The lip mouth is wider than the pot's bottom, so air circulates underneath. Use Auto-fit to seat the pot, or set pot Z = stand base + 10 mm. Lift the pot out to empty the basin.</p>
        </>
      )}
      <label>Color pattern</label>
      <select value={obj.colorPattern ?? 'wood'} onChange={(e) => p.onPatchObject(obj.id, { colorPattern: e.target.value as SceneObject['colorPattern'] })}>
        <option value="wood">Wood recipes (choose recipe below)</option>
        <optgroup label="PETG patterns — Black / Blue / White / Green">
          {PATTERNS.filter((pat) => pat.family === 'PETG').map((pat) => <option key={pat.id} value={pat.id}>{pat.name}</option>)}
        </optgroup>
        <optgroup label="PLA patterns (non-wood) — Skin / Gold / Brown / Matte Brown">
          {PATTERNS.filter((pat) => pat.family === 'PLA').map((pat) => <option key={pat.id} value={pat.id}>{pat.name}</option>)}
        </optgroup>
      </select>
      {obj.colorPattern && obj.colorPattern !== 'wood' ? (
        <>
          <p className="note">{PATTERNS.find((pat) => pat.id === obj.colorPattern)?.blurb}</p>
          <label>Physical texture (surface relief)</label>
          <div className="grid3">
            {([
              ['flat', 'Flat'],
              ['low', 'Low texture'],
              ['high', 'High texture'],
            ] as const).map(([id, label]) => (
              <button key={id} className={(obj.patternRelief ?? 'flat') === id ? 'primary' : ''} onClick={() => p.onPatchObject(obj.id, { patternRelief: id })}>{label}</button>
            ))}
          </div>
          <label>Pattern direction: {obj.grainAngleDeg ?? 0}°</label>
          <input type="range" min={0} max={180} step={1} value={obj.grainAngleDeg ?? 0} onChange={(e) => p.onPatchObject(obj.id, { grainAngleDeg: Number(e.target.value) })} />
          <p className="note">Flat: color only, smooth surface. Low texture: coarse, broad relief — prints cleanly with a standard 0.4 mm nozzle at normal layer heights. High texture: fine detail relief — a 0.4 mm nozzle will smudge it; use it only with a 0.25 mm nozzle and 0.1 mm layers or finer.</p>
          {(obj.patternRelief ?? 'flat') === 'high' && settings.layerHeightMm > 0.1 && (
            <p className="note" style={{ color: '#E88F4D' }}>Warning: High texture is set, but your layer height is {settings.layerHeightMm} mm. Set 0.1 mm layers or finer (and a 0.25 mm nozzle) or this fine relief will smudge — switch to Low texture for a 0.4 mm nozzle.</p>
          )}
        </>
      ) : (
        <>
          <label>Wood recipe / coloration</label>
          <select value={obj.recipeId} onChange={(e) => p.onPatchObject(obj.id, { recipeId: e.target.value })}>
            {WOOD_RECIPES.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}
          </select>

          <label>Texture</label>
          <div className="grid3">
            {MODES.map((m) => (
              <button key={m.id} className={obj.textureMode === m.id ? 'primary' : ''} onClick={() => p.onPatchObject(obj.id, { textureMode: m.id })}>{m.label}</button>
            ))}
          </div>
          <label>Wood pattern density: {Math.round((obj.woodDensity ?? 1) * 100)}% (sparse ↔ dense)</label>
          <input type="range" min={0.4} max={2.2} step={0.05} value={obj.woodDensity ?? 1} onChange={(e) => p.onPatchObject(obj.id, { woodDensity: Number(e.target.value) })} />
          <div className="row">
            {[0.5, 0.75, 1, 1.5, 2].map((d) => (
              <button key={d} className={Math.abs((obj.woodDensity ?? 1) - d) < 0.03 ? 'primary' : ''} onClick={() => p.onPatchObject(obj.id, { woodDensity: d })}>{Math.round(d * 100)}%</button>
            ))}
          </div>
          <p className="note">Density controls how much grain is packed into the same area: low = few wide bands (open, calm wood), high = many tight bands and more pores (busy, dense wood). Same colors and seed — Regenerate reshuffles the layout.</p>
          <label>Grain direction: {obj.grainAngleDeg ?? 0}° (0° = along the piece, 90° = across it)</label>
          <div className="row" style={{ flexWrap: 'wrap' }}>
            {[0, 15, 30, 45, 60, 75, 90, 120, 150, 180].map((a) => (
              <button key={a} className={(obj.grainAngleDeg ?? 0) === a ? 'primary' : ''} onClick={() => p.onPatchObject(obj.id, { grainAngleDeg: a })}>{a}°{a === 0 ? ' along' : a === 90 ? ' across' : ''}</button>
            ))}
          </div>
          <input type="range" min={0} max={180} step={1} value={obj.grainAngleDeg ?? 0} onChange={(e) => p.onPatchObject(obj.id, { grainAngleDeg: Number(e.target.value) })} />
          <p className="note">Rotates the wood texture itself, like sawing the board in a different direction. Plainsawn oak shows cathedral arches; turn toward 90° for a rift/quarter-sawn straight-grain look.</p>
          {obj.textureMode === 'none' && <p className="note">No texture: the full color pattern is printed, but the surface stays perfectly flat — no relief, no unevenness. Support-free orientation applied.</p>}
          {obj.textureMode === 'simple' && <p className="note">Simple texture: exactly the same colors as Full, with just a whisper of surface unevenness where the wood is less dense. No tiny holes/pores.</p>}
          {obj.textureMode === 'full' && <p className="note">Full texture: same colors, plus real surface relief and the tiny pores that run through the less dense (pale earlywood) parts of the grain. Most realistic.</p>}
        </>
      )}

      <label>{obj.colorPattern && obj.colorPattern !== 'wood' ? 'Pattern' : 'Grain'} seed — {obj.seed}</label>
      <div className="row">
        <button className="primary" onClick={() => p.onPatchObject(obj.id, { seed: Math.floor(Math.random() * 1000000000) })}>{obj.colorPattern && obj.colorPattern !== 'wood' ? 'Regenerate pattern' : 'Regenerate grain'}</button>
        {num(obj.seed, (n) => p.onPatchObject(obj.id, { seed: Math.max(0, Math.floor(n)) }))}
      </div>

      {isSupporter && (
        <>
          <h2>Supporter bevel — vertical edges</h2>
          <p className="note">Bevel each vertical corner edge on its own. Edges touching the top or bottom (the contact faces) always stay sharp, so it stacks and sits flat. Plan view: X runs along the track, Y across it.</p>
          <label>All four edges — {allBevel} mm</label>
          <input type="range" min={0} max={6} step={0.5} value={allBevel} onChange={(e) => {
            const v = Number(e.target.value)
            p.onPatchObject(obj.id, { bevel: { pxpy: v, nxpy: v, nxny: v, pxny: v } })
          }} />
          {([
            ['pxpy', 'Edge +X +Y (far end, left)'],
            ['nxpy', 'Edge −X +Y (near end, left)'],
            ['nxny', 'Edge −X −Y (near end, right)'],
            ['pxny', 'Edge +X −Y (far end, right)'],
          ] as const).map(([key, label]) => (
            <div key={key}>
              <label>{label} — {bevel[key]} mm</label>
              <input type="range" min={0} max={6} step={0.5} value={bevel[key]} onChange={(e) => p.onPatchObject(obj.id, { bevel: { ...bevel, [key]: Number(e.target.value) } })} />
            </div>
          ))}
        </>
      )}

      <h2>Transform</h2>
      <label>Position X / Y / Z (mm)</label>
      <div className="grid3">
        {num(obj.position.x, (n) => p.onPatchObject(obj.id, { position: { ...obj.position, x: n } }))}
        {num(obj.position.y, (n) => p.onPatchObject(obj.id, { position: { ...obj.position, y: n } }))}
        {num(obj.position.z, (n) => p.onPatchObject(obj.id, { position: { ...obj.position, z: n } }))}
      </div>
      <label>Rotation X / Y / Z (degrees)</label>
      <div className="grid3">
        {num(obj.rotation.x * 57.2958, (n) => p.onPatchObject(obj.id, { rotation: { ...obj.rotation, x: n / 57.2958 } }))}
        {num(obj.rotation.y * 57.2958, (n) => p.onPatchObject(obj.id, { rotation: { ...obj.rotation, y: n / 57.2958 } }))}
        {num(obj.rotation.z * 57.2958, (n) => p.onPatchObject(obj.id, { rotation: { ...obj.rotation, z: n / 57.2958 } }))}
      </div>
      <label>Dimensions in mm — Width X · Depth Y · Height Z (or drag the frame handles in the viewport)</label>
      <div className="grid3">
        {(['x', 'y', 'z'] as const).map((axis) => {
          const geo = getObjectGeometry(obj)
          geo.computeBoundingBox()
          const base = geo.boundingBox ? geo.boundingBox.max[axis] - geo.boundingBox.min[axis] : 0
          const current = base * obj.scale[axis]
          return (
            <NumInput
              key={axis}
              value={Math.round(current * 10) / 10}
              onCommit={(v) => {
                if (base > 0 && v > 0) p.onPatchObject(obj.id, { scale: { ...obj.scale, [axis]: Math.max(0.02, v / base) } })
              }}
            />
          )
        })}
      </div>
      <label>Scale (multiplier)</label>
      <div className="grid3">
        {num(obj.scale.x, (n) => p.onPatchObject(obj.id, { scale: { ...obj.scale, x: Math.max(0.1, n) } }))}
        {num(obj.scale.y, (n) => p.onPatchObject(obj.id, { scale: { ...obj.scale, y: Math.max(0.1, n) } }))}
        {num(obj.scale.z, (n) => p.onPatchObject(obj.id, { scale: { ...obj.scale, z: Math.max(0.1, n) } }))}
      </div>
      <div className="grid2" style={{ marginTop: 10 }}>
        <button onClick={() => p.onLayFlat(obj.id)}>Lay flat</button>
        <button onClick={() => p.onAutoOrient(obj.id)}>Auto-orient</button>
        <button onClick={() => p.onCenter(obj.id)}>Center on bed</button>
        <button onClick={() => p.onDrop(obj.id)}>Drop to bed</button>
        <button onClick={() => p.onResetTransform(obj.id)}>Reset transform</button>
        <button onClick={() => p.onDuplicate(obj.id)}>Duplicate</button>
        <button onClick={() => p.onPatchObject(obj.id, { rotation: { ...obj.rotation, z: obj.rotation.z + Math.PI / 4 } })}>Rotate +45°</button>
        <button onClick={() => p.onPatchObject(obj.id, { rotation: { ...obj.rotation, z: obj.rotation.z - Math.PI / 4 } })}>Rotate −45°</button>
        <button onClick={() => p.onPatchObject(obj.id, { scale: { ...obj.scale, x: -obj.scale.x } })}>Mirror left-right (X)</button>
        <button onClick={() => p.onPatchObject(obj.id, { scale: { ...obj.scale, y: -obj.scale.y } })}>Mirror front-back (Y)</button>
        <button className={obj.supports ? 'primary' : ''} onClick={() => p.onPatchObject(obj.id, { supports: !obj.supports })}>Supports {obj.supports ? 'on' : 'off'}</button>
        <button className="danger" onClick={() => p.onDelete(obj.id)}>Delete model (Del / Backspace)</button>
        <button onClick={() => p.onPatchObject(obj.id, { visible: !obj.visible })}>{obj.visible ? 'Hide model' : 'Show model'}</button>
      </div>
      <p className="note">Tip: drag the colored gizmo in the viewport — Move / Rotate / Scale at top-left, camera views at top-right.</p>

      <h2>Selection & groups</h2>
      {p.groupPickMode ? (
        <>
          <p className="note"><b className="accent">Picking group members:</b> click every object you want in the group ({p.selectedCount ?? 0} picked). Click a picked object again to remove it.</p>
          <div className="grid2">
            <button className="primary" onClick={() => p.onFinishGroupPick?.()}>Done — group them</button>
            <button onClick={() => p.onCancelGroupPick?.()}>Cancel</button>
          </div>
        </>
      ) : (
        <>
          <p className="note">Easiest way: tick the boxes in the <b>Objects on the plate</b> list at the top of this panel, then press Group selected. You can also Shift+click or Ctrl+click objects in the viewport, or press Group selected and click the ones you want. Grouped objects move together and count as one side in Auto-fit.</p>
          <div className="grid2">
            <button className="primary" onClick={() => p.onMakeGroup?.()}>Group selected ({p.selectedCount ?? 1})</button>
            <button onClick={() => p.onUngroup?.()} disabled={!obj.groupId}>Ungroup{obj.groupId ? ` (${p.groupSize ?? 1} in group)` : ''}</button>
          </div>
        </>
      )}
      <p className="note">Auto-fit (top bar): click one object/group, then the second — tracks mate at their connectors, a pot seats into its stand, anything else stacks centered.</p>

      <h2>Thicken / thin</h2>
      <label>Wall offset: {(obj.thicknessMm ?? 0).toFixed(1)} mm (positive thickens, negative thins)</label>
      <input type="range" min={-1.5} max={2} step={0.1} value={obj.thicknessMm ?? 0} onChange={(e) => p.onPatchObject(obj.id, { thicknessMm: Number(e.target.value) })} />
      <div className="row">
        {[-1, -0.5, 0, 0.5, 1].map((v) => (
          <button key={v} className={(obj.thicknessMm ?? 0) === v ? 'primary' : ''} onClick={() => p.onPatchObject(obj.id, { thicknessMm: v })}>{v > 0 ? `+${v}` : v} mm</button>
        ))}
      </div>
      <label>Edge style when thickening</label>
      <div className="row">
        <button className={!obj.thickenRound ? 'primary' : ''} onClick={() => p.onPatchObject(obj.id, { thickenRound: false })}>Preserve sharpness</button>
        <button className={obj.thickenRound ? 'primary' : ''} onClick={() => p.onPatchObject(obj.id, { thickenRound: true })}>Round sharp edges</button>
      </div>
      <p className="note">Sharp mode moves each face flat, keeping crisp edges. Round mode rolls the offset over edges. Walls change by twice the offset (in + out).{obj.kind === 'track' ? ' Note: thickening a track changes its BRIO connector fit (0.5–0.8 mm tolerances), so fitted joints will get tighter or looser.' : ''}</p>
      <p className="note">Overhang estimate: <b className="accent">{overhang}%</b> of faces need support angle. {obj.textureMode === 'none' ? 'No-texture mode keeps this support-free where possible.' : 'Turn supports on to preview pillars.'}</p>

      <h2>Print — Kobra 3 Max V2 (everything adjustable)</h2>
      <p className="note">Locked printer: 420 × 420 × 500 mm, hardened-steel hotend to {PRINTER.maxNozzleC}°C, PEI bed to {PRINTER.maxBedC}°C, four ACE slots. The 3MF embeds the machine, colors, temperatures, plastic %, pattern, support angle and supports. Installed nozzle diameter and layer height are the only choices left outside the file, in your slicer.</p>
      <label>Primary filament (material + color the print starts from)</label>
      <select value={settings.filamentId} onChange={(e) => {
        const f = filamentById(e.target.value)
        p.onPatchSettings({ filamentId: f.id, nozzleC: f.nozzleC, bedC: f.bedC })
      }}>
        {FILAMENTS.map((f) => <option key={f.id} value={f.id}>{f.material} — {f.brand} {f.name} ({f.hex})</option>)}
      </select>
      <label>Nozzle {settings.nozzleC}°C · Bed {settings.bedC}°C — saved into the file, printer heats to these first</label>
      <div className="grid2">
        <input type="range" min={fil.material === 'PETG' ? 220 : 180} max={fil.material === 'PETG' ? 270 : 240} value={settings.nozzleC} onChange={(e) => p.onPatchSettings({ nozzleC: Number(e.target.value) })} />
        <input type="range" min={0} max={PRINTER.maxBedC} value={settings.bedC} onChange={(e) => p.onPatchSettings({ bedC: Number(e.target.value) })} />
      </div>
      <div className="grid2">
        <div><label>Layer height — local preview/direct G-code only; not embedded in 3MF (mm)</label><input type="number" step="0.04" min="0.08" max="0.32" value={settings.layerHeightMm} onChange={(e) => p.onPatchSettings({ layerHeightMm: Number(e.target.value) || 0.2 })} /></div>
        <div><label>Walls — outer shells, more = stronger</label><input type="number" min="1" max="6" value={settings.wallCount} onChange={(e) => p.onPatchSettings({ wallCount: Number(e.target.value) || 3 })} /></div>
        <div><label>Speed — how fast the head moves (mm/s)</label><input type="number" min="10" max="150" value={settings.speedMmS} onChange={(e) => p.onPatchSettings({ speedMmS: Number(e.target.value) || 60 })} /></div>
        <div><label>Brim — extra flat ring for bed grip</label><input type="checkbox" checked={settings.brim} onChange={(e) => p.onPatchSettings({ brim: e.target.checked })} /></div>
      </div>
      <label>Plastic density: {settings.infillPct}% printed in plastic, {100 - settings.infillPct}% is air inside</label>
      <input type="range" min={0} max={100} step={1} value={settings.infillPct} onChange={(e) => p.onPatchSettings({ infillPct: Number(e.target.value) })} />
      <p className="note">0% = hollow shell, 15–20% = normal parts, 100% = solid plastic. This % is generated as real infill in the G-code and stored in the 3MF.</p>
      <label>Infill pattern — the pattern drawn inside the walls</label>
      <select value={settings.infillPattern} onChange={(e) => p.onPatchSettings({ infillPattern: e.target.value as PrintSettings['infillPattern'] })}>
        <option value="lines">Lines — diagonal lines, direction alternates each layer (fast)</option>
        <option value="grid">Grid — crossed lines both ways (stiffer)</option>
        <option value="cross">Cross — diagonal cross-hatch (strong, slower)</option>
      </select>
      <label>Support angle: {settings.overhangAngleDeg}° — surfaces leaning past this get supports</label>
      <input type="range" min={30} max={60} step={1} value={settings.overhangAngleDeg} onChange={(e) => p.onPatchSettings({ overhangAngleDeg: Number(e.target.value) })} />
      <p className="note">60° is the physical limit for this printer (researched: 45° prints clean on anything; a well-cooled Kobra manages ~55–60° in PLA; past 60° undersides droop). The slider is capped at that limit. For PETG, stay nearer 45–50° — it cools slower and sags earlier. Support pillars are generated from this angle and included in the exported file when supports are on.</p>
      <div className="row" style={{ marginTop: 8 }}>
        <label style={{ margin: 0 }}><input type="checkbox" checked={settings.supports} onChange={(e) => p.onPatchSettings({ supports: e.target.checked })} /> Supports (include in file)</label>
      </div>
      <p className="note">Wood texture never triggers supports: the grain is surface-only (about 0.5 mm), and the support generator ignores texture-scale faces — at the 60° limit only real geometry gets supports. If a support already sits under a textured underside, it carries it the same way.</p>

      <h2>Supports at export — color & removal</h2>
      <label>Support color / filament — opposite material only</label>
      <select value={settings.supportFilamentId} onChange={(e) => p.onPatchSettings({ supportFilamentId: e.target.value })}>
        {FILAMENTS.filter((f) => f.material !== fil.material).map((f) => <option key={f.id} value={f.id}>{f.material} — {f.brand} {f.name} ({f.hex})</option>)}
      </select>
      <div className="swatches">
        {FILAMENTS.filter((f) => f.material !== fil.material).map((f) => (
          <span key={f.id} className="swatch" role="button" tabIndex={0} onClick={() => p.onPatchSettings({ supportFilamentId: f.id })} style={settings.supportFilamentId === f.id ? { borderColor: 'var(--accent)', color: 'var(--accent)' } : undefined}>
            <i style={{ background: f.hex }} />{f.material} {f.name}
          </span>
        ))}
      </div>
      <p className="note">Supports are ALWAYS the opposite material ({fil.material === 'PLA' ? 'PETG under your PLA part' : 'PLA under your PETG part'}): PLA and PETG don't stick to each other, so supports snap off clean instead of fusing. Because they don't stick, every support grows straight from the build plate up to the overhang — never off a wall or another part of the model, or it would just fall away. Pick any opposite-material color above; same-material colors aren't offered. The bed temperature stays at your model's setting.</p>
      <label>Support release gap: {settings.supportZGapMm.toFixed(2)} mm of air between support top and part</label>
      <input type="range" min={0.1} max={0.4} step={0.05} value={settings.supportZGapMm} onChange={(e) => p.onPatchSettings({ supportZGapMm: Number(e.target.value) })} />
      <label>Support oversize: {settings.supportOversizeMm.toFixed(1)} mm wider than the contact point, per side</label>
      <input type="range" min={0} max={3} step={0.5} value={settings.supportOversizeMm} onChange={(e) => p.onPatchSettings({ supportOversizeMm: Number(e.target.value) })} />
      <p className="note">Supports stop one gap short of the part and sit on a slightly wider foot and cap, so they carry the feet above them without getting stuck inside the part — and they peel away instead of tearing.</p>
      <div className="row" style={{ marginTop: 8 }}>
        <label style={{ margin: 0 }}><input type="checkbox" checked={settings.bedSheet} onChange={(e) => p.onPatchSettings({ bedSheet: e.target.checked })} /> Thin bed sheet (sacrificial first layer)</label>
      </div>
      {settings.bedSheet && (
        <>
          <label>Bed sheet thickness: {settings.bedSheetThicknessMm.toFixed(1)} mm</label>
          <input type="range" min={0.2} max={0.8} step={0.1} value={settings.bedSheetThicknessMm} onChange={(e) => p.onPatchSettings({ bedSheetThicknessMm: Number(e.target.value) })} />
        </>
      )}
      <p className="note">The bed sheet prints first, a hair larger than the part's footprint, so any unevenness in the bed lands on the disposable sheet — the part sits on top of it (raised by the sheet thickness in the export) and peels off smooth.</p>

      <h2>Estimate (rough)</h2>
      <div className="estimate">Volume <b>{volume.toFixed(1)} cm³</b> · Filament <b>est. {grams.toFixed(1)} g</b> · Time <b>est. {minutes} min</b><br />{fil.material} {fil.name} at {settings.nozzleC}°C / {settings.bedC}°C, {settings.layerHeightMm} mm layers.</div>

      <h2>Export — temps inside file</h2>
      <div className="grid3">
        <button onClick={() => p.onExport('stl')}>STL</button>
        <button className="primary" onClick={() => p.onExport('3mf')}>3MF ready</button>
        <button onClick={() => p.onExport('gcode')}>G-code</button>
      </div>
      <p className="note">The colored 3MF is locked to this exact printer: 420 × 420 × 500 mm build volume, 300°C hardened-steel hotend limit, 90°C bed limit, Kobra start/end and ACE change sequences, all 4 ACE colors and temperatures, plastic %, infill pattern, wall count, speeds, support angle and support geometry. Open it in Anycubic Slicer Next and slice/print — no other settings to change. It deliberately does not set installed nozzle diameter, layer height or line width; choose the fitted nozzle (stock 0.4 mm; optional 0.25/0.6/0.8 mm) and layer profile in the slicer. Direct G-code uses the Kobra G9111 start sequence and relative extrusion.</p>
    </div>
  )
}
