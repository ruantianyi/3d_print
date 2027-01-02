import { ACE_SLOT_ORDER, FILAMENTS, SPEED_MODE_FACTOR, aceLabel, aceSlotOf, filamentById } from '../printer'

/** Filament dropdown options in physical ACE loading order (ACE 1 slots 1-4, then ACE 2 slots 5-8). */
const ACE_ORDERED_FILAMENTS = [...FILAMENTS].sort((a, b) => aceSlotOf(a.id) - aceSlotOf(b.id))
import type { PrintSettings } from '../types'
import { NumInput } from './InspectorPanel'

interface Props {
  settings: PrintSettings
  defaultName: string
  /** Precomputed note about tall/unbalanced parts on the plate, if any. */
  stabilityNote: string | null
  /** Every filament that will actually print, with its ACE slot — from the
   *  models' recipes plus the support filament. Shown so it's obvious the
   *  "primary filament" pick is not the only filament used. */
  colorSummary: string[]
  /** True when any visible model has per-model supports on, even if the
   *  global Print supports toggle is off — support options still apply. */
  anyObjectSupports: boolean
  /** True when a balance profile is available for this plate (the
   *  grouped crane is on it): the Balanced infill option appears and
   *  can replace the infill % control. */
  balanceAvailable?: boolean
  /** Accurate estimate from running the real G-code generator on the
   *  current plate/settings — identical numbers to the exported file's
   *  footer. Null while not yet calculated. */
  estimate?: { gramsBySlot: number[]; totalG: number; wasteG: number; supportG: number; swaps: number; timeSec: number } | null
  estimateBusy?: boolean
  estimateError?: string | null
  /** Progress 0..1 while the estimate generation runs. */
  estimatePct?: number | null
  /** True for big plates (crane / many parts): the estimate does NOT
   *  auto-run (it used to start 600 ms after the dialog opened and
   *  freeze the page) — the user starts it with the button below. */
  estimateCostly?: boolean
  onEstimateRequest?: () => void
  onPatch: (patch: Partial<PrintSettings>) => void
  onExport: (format: 'stl' | '3mf' | 'gcode') => void
  onClose: () => void
}

export const SPEED_MODES = [
  { id: 'quiet', label: 'Quiet', blurb: 'Slowest and quietest — about half speed, gentler moves.' },
  { id: 'standard', label: 'Standard', blurb: 'Normal speed, the balanced middle mode.' },
  { id: 'sport', label: 'Sport', blurb: 'Fastest mode. Default — baked into the speeds in the file (about 124%).' },
] as const

export function speedFactor(mode: PrintSettings['speedMode']): number {
  return SPEED_MODE_FACTOR[mode] ?? 1
}

/**
 * The export screen: EVERY print setting lives here, pre-filled, so the
 * exported file needs nothing changed on the printer. Opened from the
 * Export button; the right sidebar only keeps a summary.
 */
export default function ExportDialog(p: Props) {
  const s = p.settings
  const fil = filamentById(s.filamentId)
  const balanced = !!(p.balanceAvailable && s.balancedInfill)
  const baseName = (s.exportFileName.trim() || p.defaultName).replace(/[^a-z0-9-_]+/gi, '-').replace(/^-+|-+$/g, '') || 'model'
  const previewName = `${s.nozzleMm}mm-${baseName}.3mf`
  const num = (v: number, fn: (n: number) => void) => <NumInput value={v} onCommit={fn} />

  return (
    <div className="modal-backdrop" onClick={p.onClose}>
      <div className="modal-card" role="dialog" aria-label="Export settings" onClick={(e) => e.stopPropagation()}>
        <div className="modal-head">
          <div>
            <h2>Export — ready to print</h2>
            <p>Every setting is already filled in and goes into the file. On the printer you change nothing — just load the filament and start.</p>
          </div>
          <button className="modal-close" onClick={p.onClose} aria-label="Close export settings">×</button>
        </div>

        <div className="modal-grid">
          <section className="modal-section">
            <h3>First — nozzle fitted to the printer</h3>
            <label>Which nozzle is on the machine right now?</label>
            <div className="chip-row">
              {[0.25, 0.4, 0.6, 0.8].map((n) => (
                <button key={n} disabled={balanced} className={Math.abs(s.nozzleMm - n) < 0.01 ? 'primary' : ''} onClick={() => p.onPatch({ nozzleMm: n, lineWidthMm: Math.round(n * 1.05 * 100) / 100, layerHeightMm: Math.round(n * 0.5 * 100) / 100 })}>{n} mm{n === 0.4 ? ' (stock)' : ''}</button>
              ))}
              {balanced ? <input type="number" value={s.nozzleMm} disabled aria-label="Nozzle size mm (locked while Balanced is on)" /> : num(s.nozzleMm, (n) => p.onPatch({ nozzleMm: Math.max(0.1, Math.min(1.2, n)) }))}
            </div>
            {balanced && (
              <p className="note"><b>Nozzle/profile locked while Balanced infill is on:</b> staying at the current {s.nozzleMm} mm nozzle, {s.lineWidthMm} mm lines and {s.layerHeightMm} mm layers so the mass profile the balance solver measured stays exact. Turn Balanced off to change it.</p>
            )}
            <p className="note">You swap the physical nozzle; the size is written into the file, its settings, and at the start of its name. Picking a size also sets a matching line width (nozzle × 1.05) and layer height (nozzle × 0.5) below — the math (flow, blend length, purge) all derives from those, per nozzle. Edit them afterwards if you run non-standard widths.</p>
            {(s.lineWidthMm < s.nozzleMm || s.layerHeightMm > 0.75 * s.nozzleMm) && (
              <p className="note"><b>Warning:</b> line width {s.lineWidthMm} mm / layer height {s.layerHeightMm} mm does not suit a {s.nozzleMm} mm nozzle (width should be at least the nozzle size; height at most ~75% of it). The file would print badly — pick the nozzle size above to reset them.</p>
            )}
            <label>File name (the nozzle size is added at the start for you)</label>
            <input
              type="text"
              value={s.exportFileName}
              placeholder={p.defaultName}
              onChange={(e) => p.onPatch({ exportFileName: e.target.value })}
            />
            <p className="note">Exports as <b>{previewName}</b> (same name for STL / G-code, with their ending).</p>
          </section>

          <section className="modal-section">
            <h3>Filament & temperatures</h3>
            <label>Primary filament (sets the main nozzle & bed temperatures)</label>
            <select value={s.filamentId} onChange={(e) => {
              const f = filamentById(e.target.value)
              p.onPatch({ filamentId: f.id, nozzleC: f.nozzleC, bedC: f.bedC })
            }}>
              {ACE_ORDERED_FILAMENTS.map((f) => <option key={f.id} value={f.id}>{aceLabel(f.id)} — {f.brand} {f.name}</option>)}
            </select>
            <div className="modal-two">
              <div><label>Nozzle temp °C</label>{num(s.nozzleC, (n) => p.onPatch({ nozzleC: n }))}</div>
              <div><label>Bed temp °C</label>{num(s.bedC, (n) => p.onPatch({ bedC: n }))}</div>
            </div>
            <p className="note">{fil.brand} {fil.name} {fil.material} — currently {s.nozzleC}°C nozzle, {s.bedC}°C bed.</p>
            {s.wasteMode === 'none' ? (
              <p className="note"><b>No-waste mode:</b> the whole print uses ONE filament (the first model's main color) — zero swaps, zero purge. This section then only sets that filament's temperatures; painting and interior picks below are ignored.</p>
            ) : (
            <p className="note"><b>This is not the only filament used.</b> It only sets the reference temperatures above. Every model still prints all of its recipe colors from their own ACE slots:</p>
            )}
            <ul className="note" style={{ margin: '2px 0 0 16px', padding: 0 }}>
              {p.colorSummary.map((line, i) => <li key={i}>{line}</li>)}
            </ul>
            {balanced ? (
              <p className="note"><b>Interior color is locked while Balanced infill is on:</b> changing the fill filament would change the density distribution the balance solver calculated. Turn Balanced off (under Quality & speed) to pick an interior color again.</p>
            ) : (<>
            <label>Main / interior color (this is the one that sets the fill color — everything under the patterned outer skin: infill, inner walls, solid insides. The Primary filament above does NOT set this; it only sets temperatures.)</label>
            <select disabled={s.wasteMode === 'none'} value={s.interiorFilamentId} onChange={(e) => p.onPatch({ interiorFilamentId: e.target.value })}>
              <option value="">Main color — the template's most-used color</option>
              <option value="auto">Auto — match the rest of the layer (no extra swaps) (default)</option>
              <option value="main">Primary filament selected above</option>
              {ACE_ORDERED_FILAMENTS.map((f) => <option key={f.id} value={f.id}>{aceLabel(f.id)} — {f.brand} {f.name}</option>)}
            </select>
            {s.interiorFilamentId === 'auto' ? (
              <p className="note"><b>Interior is on Auto:</b> each layer's fill (infill, inner walls, solid insides, and ironing) prints in <b>whatever color the rest of that layer is already using</b> — the layer's dominant ring color. The interior never triggers a swap of its own, so tall patterned pieces save the purge and ~75 s per avoided change. The outside keeps its pattern exactly as shown.</p>
            ) : !s.interiorFilamentId || s.interiorFilamentId === 'template' ? (
              <p className="note"><b>Interior will print in the main color — the template's most-used color</b> (the base color of each model's recipe/pattern, first in its list above). The outside keeps its pattern. Change the pick above to override it for this export.</p>
            ) : (
              <p className="note"><b>Interior will print in:</b> <i style={{ display: 'inline-block', width: 10, height: 10, borderRadius: 2, background: filamentById(s.interiorFilamentId === 'main' ? s.filamentId : s.interiorFilamentId).hex, border: '1px solid #999', verticalAlign: -1 }} /> <b>{filamentById(s.interiorFilamentId === 'main' ? s.filamentId : s.interiorFilamentId).brand} {filamentById(s.interiorFilamentId === 'main' ? s.filamentId : s.interiorFilamentId).name} {filamentById(s.interiorFilamentId === 'main' ? s.filamentId : s.interiorFilamentId).material}</b> — {aceLabel(s.interiorFilamentId === 'main' ? s.filamentId : s.interiorFilamentId)}{s.interiorFilamentId === 'main' ? ' (the Primary filament you selected)' : ''}. The outside keeps its pattern. If that color is the other material family than a part, that part uses its template base instead so the layers bond.</p>
            )}
            </>)}
          </section>

          <section className="modal-section">
            <h3>Quality & speed</h3>
            {balanced ? (
              <>
                <p className="note"><b>Mass settings are locked while Balanced infill is on</b> — layer height, line width and wall loops all change how the plastic (and therefore the weight) is distributed, so they're hidden here to keep the centre-of-mass calculation exact. This export uses: <b>{s.layerHeightMm} mm layers · {s.lineWidthMm} mm lines · {s.wallCount} wall loops · 3 bottom / 4 top solid shells</b>, graded infill at ~10% average. To change any of them, turn Balanced off below, change them, then turn it back on — the solver re-measures from the actual file and re-aims automatically if the centre of mass is off.</p>
                <div><label>Print speed mm/s (before mode — speed doesn't change the weight distribution)</label>{num(s.speedMmS, (n) => p.onPatch({ speedMmS: Math.max(5, Math.min(300, n)) }))}</div>
              </>
            ) : (
            <div className="modal-two">
              <div><label>Layer height mm (type freely — applies when you click away)</label>{num(s.layerHeightMm, (n) => p.onPatch({ layerHeightMm: Math.max(0.04, Math.min(0.6, n)) }))}</div>
              <div><label>Line width mm</label>{num(s.lineWidthMm, (n) => p.onPatch({ lineWidthMm: Math.max(0.2, Math.min(1, n)) }))}</div>
              <div><label>Wall loops (perimeters)</label>{num(s.wallCount, (n) => p.onPatch({ wallCount: Math.max(1, Math.min(8, Math.round(n))) }))}</div>
              <div><label>Print speed mm/s (before mode)</label>{num(s.speedMmS, (n) => p.onPatch({ speedMmS: Math.max(5, Math.min(300, n)) }))}</div>
            </div>
            )}
            <label>Speed mode — the machine's Quiet / Standard / Sport</label>
            <div className="chip-row">
              {SPEED_MODES.map((m) => (
                <button key={m.id} className={s.speedMode === m.id ? 'primary' : ''} onClick={() => p.onPatch({ speedMode: m.id })}>{m.label}</button>
              ))}
            </div>
            <p className="note">{SPEED_MODES.find((m) => m.id === s.speedMode)?.blurb} Effective speed ≈ {Math.round(s.speedMmS * speedFactor(s.speedMode))} mm/s, written into the file so the printer needs no mode change.</p>
            <p className="note">Automatic in the file: bridging (spans over air print slower with full fan), minimum layer time (short layers slow down to cool), small-detail slowdown, monotonic top finish, seam at the back. No printer settings involved.</p>
            <label>Waste mode (every ACE swap costs ~0.35 g purge and ~75 s)</label>
            <div className="chip-row">
              <button disabled={balanced} className={s.wasteMode === 'standard' ? 'primary' : ''} onClick={() => p.onPatch({ wasteMode: 'standard' })}>Standard</button>
              <button disabled={balanced} className={s.wasteMode === 'low' ? 'primary' : ''} onClick={() => p.onPatch({ wasteMode: 'low' })}>Low waste (default)</button>
              <button disabled={balanced} className={s.wasteMode === 'none' ? 'primary' : ''} onClick={() => p.onPatch({ wasteMode: 'none' })}>No waste — one filament</button>
            </div>
            {balanced && (
              <p className="note"><b>Waste mode locked while Balanced infill is on:</b> changing swaps would change the mass profile. Turn Balanced off to change it.</p>
            )}
            <p className="note">{s.wasteMode === 'standard' ? 'Supports print entirely in the support filament; painting as chosen below.' : s.wasteMode === 'low' ? 'Support bodies print in the layer\'s own color (no swaps); only each support pillar\'s own topmost layer uses the opposite material so the part snaps off cleanly. The bed sheet (if on) always prints in its support slot. After each swap, the brief color blend is routed into hidden fill first, then onto a support, then along the border between the two colors — only a leftover with nowhere hidden to go is dumped at the front-left waste corner. Tiny color runs sandwiched between two runs of the previous color are printed in that color instead of wasting two swaps. Painting as chosen below.' : 'Zero swaps and zero purge: the whole print (supports too) uses one filament — the first model\'s main color, applied to every object on the plate. The pattern survives as texture relief only, no color changes; painting and interior picks are ignored.'}</p>
            {balanced ? (
              <p className="note"><b>Color painting and ironing are locked while Balanced infill is on:</b> ironing adds plastic to the top surfaces and repainting can change which filament (and density) sits in the walls — both would shift the weight distribution. They come back when Balanced is off.</p>
            ) : (<>
            <label>Color painting (wood/pattern) — every ACE swap costs ~0.25–0.75 g of purge (flush at 1.0×; dark-to-light costs most) and ~75 s, so this choice is the waste/time tradeoff</label>
            <div className="chip-row">
              <button disabled={s.wasteMode === 'none'} className={s.colorStrategy === 'bands' ? 'primary' : ''} onClick={() => p.onPatch({ colorStrategy: 'bands' })}>Bands — low waste (default)</button>
              <button disabled={s.wasteMode === 'none'} className={s.colorStrategy === 'detailed' ? 'primary' : ''} onClick={() => p.onPatch({ colorStrategy: 'detailed' })}>Detailed — finer grain, more swaps</button>
            </div>
            <p className="note">{s.colorStrategy === 'bands' ? 'One dominant color per layer ring; the hidden fill follows the band color, so most layers need no swap at all. Visible top/bottom faces still use the main/interior color. Waste stays near a few grams even on tall pieces.' : 'Colors run around each ring (at most 3 swaps per layer, shared across the plate). Truer to the on-screen grain, but tall pieces can need hundreds of swaps — the export banner reports the exact grams and hours.'}</p>
            <label>Ironing (the nozzle re-passes exposed top surfaces slowly with a trickle of plastic for a smooth, flat finish — written into the file, nothing to set on the printer)</label>
            <div className="chip-row">
              <button className={s.ironing === 'off' ? 'primary' : ''} onClick={() => p.onPatch({ ironing: 'off' })}>Off</button>
              <button className={s.ironing === 'top' ? 'primary' : ''} onClick={() => p.onPatch({ ironing: 'top' })}>Top layer only</button>
              <button className={s.ironing === 'exposed' ? 'primary' : ''} onClick={() => p.onPatch({ ironing: 'exposed' })}>All exposed layers</button>
            </div>
            <p className="note">{s.ironing === 'off' ? 'No ironing passes.' : s.ironing === 'top' ? 'Only the final top surface is ironed.' : 'The final top plus every exposed step/shelf surface is ironed.'} Ironing uses the main/interior color set under Filament & temperatures.</p>
            </>)}
            {p.balanceAvailable ? (
              <>
                <label>Infill mode — a balance profile is available for this plate (the crane)</label>
                <div className="chip-row">
                  <button className={!s.balancedInfill ? 'primary' : ''} onClick={() => p.onPatch({ balancedInfill: false })}>Infill % (uniform)</button>
                  <button className={s.balancedInfill ? 'primary' : ''} onClick={() => p.onPatch({ balancedInfill: true })}>Balanced — light, centre of mass over the feet</button>
                </div>
                {s.balancedInfill ? (
                  <p className="note"><b>Balanced infill:</b> instead of a uniform percentage, the body prints at a light ~10% average with the density graded across it (denser toward the tail or head as needed), so the finished crane's centre of mass lands in the middle of its feet and it stands steady — with less plastic than uniform infill. Layer height, line width, wall loops, ironing and interior color are hidden above while this is on, because every one of them changes the weight distribution. The centre of mass is then MEASURED from the finished file's own extrusion (not just predicted); if it's off by more than 0.75 mm the export automatically re-aims and regenerates. Both the prediction and the measured result are written into the G-code. G-code export only (3MF/STL keep uniform infill).</p>
                ) : (
                  <div className="modal-two">
                    <div><label>Infill % (plastic inside; rest is air)</label>{num(s.infillPct, (n) => p.onPatch({ infillPct: Math.max(0, Math.min(100, n)) }))}</div>
                    <div>
                      <label>Infill pattern</label>
                      <select disabled={s.infillPct <= 0} value={s.infillPattern} onChange={(e) => p.onPatch({ infillPattern: e.target.value as PrintSettings['infillPattern'] })}>
                        <option value="lines">Lines</option>
                        <option value="grid">Grid</option>
                        <option value="cross">Cross</option>
                      </select>
                    </div>
                  </div>
                )}
              </>
            ) : (
              <div className="modal-two">
                <div><label>Infill % (plastic inside; rest is air)</label>{num(s.infillPct, (n) => p.onPatch({ infillPct: Math.max(0, Math.min(100, n)) }))}</div>
                <div>
                  <label>Infill pattern</label>
                  <select disabled={s.infillPct <= 0} value={s.infillPattern} onChange={(e) => p.onPatch({ infillPattern: e.target.value as PrintSettings['infillPattern'] })}>
                    <option value="lines">Lines</option>
                    <option value="grid">Grid</option>
                    <option value="cross">Cross</option>
                  </select>
                </div>
              </div>
            )}
          </section>

          <section className="modal-section">
            <h3>Supports & first layer</h3>
            <label className="check-row">
              <input type="checkbox" checked={s.supports} onChange={(e) => p.onPatch({ supports: e.target.checked })} />
              Print supports (auto-generated where the shape leans too far, max 60° overhang rule)
            </label>
            {(s.supports || p.anyObjectSupports) ? (
              <>
                {!s.supports && <p className="note">Supports are on for individual model(s), so these settings apply to them.</p>}
                <label>Support material</label>
                <div className="chip-row">
                  <button className={s.supportStrategy === 'auto' ? 'primary' : ''} onClick={() => p.onPatch({ supportStrategy: 'auto' })}>Auto (recommended)</button>
                  <button className={s.supportStrategy === 'opposite' ? 'primary' : ''} onClick={() => p.onPatch({ supportStrategy: 'opposite' })}>Always opposite</button>
                  <button className={s.supportStrategy === 'same' ? 'primary' : ''} onClick={() => p.onPatch({ supportStrategy: 'same' })}>Same material</button>
                </div>
                <p className="note">Auto = the opposite material (PLA↔PETG don't stick, so supports peel off), <b>except</b> when a part is too tall to balance — then the same material, which grips better and keeps it standing.</p>
                {p.stabilityNote && <p className="note warn">{p.stabilityNote}</p>}
                <label>Support filament (used when opposite material applies)</label>
                <select value={s.supportFilamentId} onChange={(e) => p.onPatch({ supportFilamentId: e.target.value })}>
                  {ACE_ORDERED_FILAMENTS.map((f) => <option key={f.id} value={f.id}>{aceLabel(f.id)} — {f.brand} {f.name}</option>)}
                </select>
                <div className="modal-two">
                  <div><label>Overhang angle ° (past this, supports appear; 60 max — the physical limit, texture never triggers supports)</label>{num(s.overhangAngleDeg, (n) => p.onPatch({ overhangAngleDeg: Math.max(10, Math.min(60, n)) }))}</div>
                  <div><label>Support Z-gap mm (air gap = easy removal)</label>{num(s.supportZGapMm, (n) => p.onPatch({ supportZGapMm: Math.max(0, Math.min(1, n)) }))}</div>
                  <div><label>Support oversize mm per side (wider feet)</label>{num(s.supportOversizeMm, (n) => p.onPatch({ supportOversizeMm: Math.max(0, Math.min(6, n)) }))}</div>
                </div>
              </>
            ) : (
              <p className="note">Support material, angle and gap options appear when supports are turned on.</p>
            )}
            <label className="check-row">
              <input type="checkbox" checked={s.bedSheet} onChange={(e) => p.onPatch({ bedSheet: e.target.checked })} />
              Bed sheet — thin first layer so bed unevenness stays off the part
            </label>
            {s.bedSheet && (
              <div><label>Bed sheet thickness mm</label>{num(s.bedSheetThicknessMm, (n) => p.onPatch({ bedSheetThicknessMm: Math.max(0.2, Math.min(2, n)) }))}</div>
            )}
            <label className="check-row">
              <input type="checkbox" checked={s.brim} onChange={(e) => p.onPatch({ brim: e.target.checked })} />
              Brim (extra grip ring around the first layer)
            </label>
          </section>
        </div>

        <div className="modal-foot">
          <span className="note">ACE order is fixed: ACE 1 = PLA Gold · Earth Brown · Skin · Brown, ACE 2 = PETG Green · Water Blue · Black · White. The G-code prints straight off USB with colors, temps and supports in the file — nothing to set on the printer.</span>
          <div className="modal-actions">
            <button onClick={p.onClose}>Cancel</button>
            <button onClick={() => p.onExport('stl')}>Export STL</button>
            <button className="primary" onClick={() => p.onExport('gcode')}>Export G-code — USB print (no slicing)</button>
            <button onClick={() => p.onExport('3mf')}>Export 3MF (for Slicer Next)</button>
          </div>
          <div className="estimate-panel" aria-live="polite">
            <h4>Print estimate — calculated from the actual toolpaths (same numbers the exported file's footer gets)</h4>
            {p.estimateError ? (
              <p className="note">Estimate unavailable: {p.estimateError}</p>
            ) : p.estimateCostly && !p.estimate && !p.estimateBusy ? (
              <>
                <p className="note">This plate is large, so the accurate estimate (a full test run of the G-code generator) does not start automatically — it can take a minute or more on the crane, and the page stays responsive while it runs.</p>
                <button onClick={p.onEstimateRequest}>Calculate accurate estimate</button>
              </>
            ) : p.estimate ? (
              <>
                <div className="estimate-rows">
                  {p.estimate.gramsBySlot.map((g, slot) => {
                    if (!g) return null
                    const f = filamentById(ACE_SLOT_ORDER[slot] ?? '')
                    return (
                      <div className="estimate-row" key={slot}>
                        <i style={{ display: 'inline-block', width: 10, height: 10, borderRadius: 2, background: f?.hex ?? '#888', border: '1px solid #999', verticalAlign: -1 }} />
                        <span>ACE slot {slot + 1} — {f ? `${f.brand} ${f.name} ${f.material}` : '?'}</span>
                        <b>{g} g</b>
                      </div>
                    )
                  })}
                </div>
                <p className="note" style={{ marginTop: 6 }}>
                  <b>Estimated print time ~{Math.floor(p.estimate.timeSec / 3600) > 0 ? `${Math.floor(p.estimate.timeSec / 3600)}h ${String(Math.round((p.estimate.timeSec % 3600) / 60)).padStart(2, '0')}m` : `${Math.round(p.estimate.timeSec / 60)}m`}</b>
                  {' · '}Filament in the print: <b>{p.estimate.totalG} g</b>{p.estimate.supportG ? ` (supports ${p.estimate.supportG} g of it)` : ''}
                  {' · '}Wasted filament (ACE purge): <b>{p.estimate.wasteG} g</b> from {p.estimate.swaps} swap{p.estimate.swaps === 1 ? '' : 's'}
                  {' · '}Total to have loaded: <b>{p.estimate.totalG + p.estimate.wasteG} g</b>
                  {p.estimateBusy ? ` · recalculating… ${p.estimatePct != null ? Math.round(p.estimatePct * 100) + '%' : ''}` : ''}
                </p>
                {p.estimateCostly && !p.estimateBusy && (
                  <button onClick={p.onEstimateRequest} style={{ marginTop: 8 }}>Recalculate estimate for current settings</button>
                )}
              </>
            ) : (
              <p className="note">{p.estimateBusy ? `Calculating accurate estimate from the actual toolpaths… ${p.estimatePct != null ? Math.round(p.estimatePct * 100) + '%' : ''}` : 'Estimate will appear here once calculated.'}</p>
            )}
          </div>
        </div>
      </div>
    </div>
  )
}
