#!/usr/bin/env node
/** Independent verifier for KobraWoodStudio G-code exports.
 *  Parses the file back and checks print-safety invariants, then
 *  recomputes time/filament/waste estimates with its own simulation and
 *  compares them against the file's ;ESTIMATE footer (10% tolerance).
 *  Usage: node scripts/verify-gcode.mjs <file.gcode> [more files...] */
import { readFileSync } from 'node:fs'

const FIL_AREA = Math.PI * Math.pow(1.75 / 2, 2)
const DENSITY = [1.24, 1.24, 1.24, 1.24, 1.27, 1.27, 1.27, 1.27] // ACE slots 1-8 PLA x4, PETG x4
// ACE slot order hexes (mirror src/printer.ts ACE_SLOT_ORDER — keep in
// sync). STANDARD waste model mirrors the generator: per swap, ~200mm3
// stale cutter-to-nozzle column + up to 400mm3 washout scaled by how
// much lighter the new color is, grams at the old filament's density.
// LOW-waste files instead route each swap's melt blend into the print,
// so their waste is bounded per swap by the largest possible unrouted
// blend (2.2x the ~19mm3 melt washout) and in total by half the
// printed filament — the verifier checks those bounds plus the cap.
const SLOT_HEX = ['#E3AC6E', '#965634', '#E7C2A2', '#96604B', '#22A355', '#45A5D6', '#1A1A1A', '#F2F2F0']
const LUM = SLOT_HEX.map((hex) => 0.2126 * parseInt(hex.slice(1, 3), 16) + 0.7152 * parseInt(hex.slice(3, 5), 16) + 0.0722 * parseInt(hex.slice(5, 7), 16))
const purgeGramsFor = (fromSlot, toSlot) => ((200 + 400 * Math.max(0, LUM[toSlot] - LUM[fromSlot]) / 255) * DENSITY[fromSlot]) / 1000

function verify(path) {
  const lines = readFileSync(path, 'utf8').split('\n')
  const errors = []
  const warnings = []
  let x = 0, y = 0, z = 0, eCum = 0, slot = -1, layers = 0
  let maxZ = 0, minZSeen = Infinity
  const slotMm = new Array(8).fill(0)
  let swaps = 0, purgeGrams = 0, timeSec = 150, lastLayerZ = -1
  let prevFeed = 0
  const moveTime = (dist, feed, travel) => {
    if (dist <= 0 || feed <= 0) return
    const v = feed / 60, a = 5000 // matches generator: M204 S5000 pins one Klipper accel
    timeSec += dist > (v * v) / a ? dist / v + v / a : 2 * Math.sqrt(dist / a)
  }
  let footer = {}
  let wasteMode = 'standard'
  for (const raw of lines) {
    const line = raw.trim()
    if (line.startsWith(';waste_mode')) wasteMode = line.split(/\s+/)[1] ?? 'standard'
    if (line.startsWith(';ESTIMATE print time')) { const m = line.match(/~(?:(\d+)h )?(\d+)m/); if (m) footer.timeMin = (Number(m[1] || 0) * 60) + Number(m[2]) }
    if (line.startsWith(';ESTIMATE total filament')) { const m = line.match(/total filament (\d+) g/); if (m) footer.totalG = Number(m[1]); const w = line.match(/purge waste ~(\d+) g/); if (w) footer.wasteG = Number(w[1]) }
    if (line.startsWith(';LAYER:')) { layers++; if (z < lastLayerZ - 0.21) errors.push(`layer ${layers}: Z dropped from ${lastLayerZ} to ${z}`); lastLayerZ = z }
    if (/^T(\d)\b/.test(line)) { const t = Number(line[1]); if (t < 0 || t > 7) errors.push(`invalid tool ${line}`); if (slot !== -1 && t !== slot) { swaps++; if (wasteMode === 'standard') purgeGrams += purgeGramsFor(slot, t); timeSec += 75 } slot = t }
    if (/^M109 S(\d+)/.test(line)) { const temp = Number(line.match(/S(\d+)/)[1]); if (temp < 180 || temp > 300) errors.push(`M109 temp out of range: ${temp}`) }
    const mv = line.match(/^G([01])\s+(.+)/)
    if (!mv) continue
    const args = Object.fromEntries([...mv[2].matchAll(/([XYZEF])(-?[\d.]+)/g)].map((a) => [a[1], parseFloat(a[2])]))
    const nx = args.X !== undefined ? args.X : x
    const ny = args.Y !== undefined ? args.Y : y
    const dist = Math.hypot(nx - x, ny - y)
    if (mv[1] === '1' && (args.X !== undefined || args.Y !== undefined)) {
      if (args.E === undefined) warnings.push(`G1 XY move without E at z=${z}`)
      else if (args.E < 0) errors.push(`negative extrusion on print move at z=${z}: ${line}`)
      else if (slot >= 0) slotMm[slot] += args.E
      if (nx < 0 || nx > 420 || ny < 0 || ny > 420) errors.push(`out of bed bounds: X${nx} Y${ny}`)
      moveTime(dist, args.F || prevFeed, false)
    } else if (mv[1] === '0') {
      moveTime(dist, args.F || prevFeed, true)
    }
    if (args.F) prevFeed = args.F
    if (args.E !== undefined && mv[1] === '1' && args.X === undefined && args.Y === undefined) eCum += args.E // retract/deretract
    x = nx; y = ny
    if (args.Z !== undefined) { z = args.Z; if (z > 500) errors.push(`Z over 500: ${z}`); maxZ = Math.max(maxZ, z); if (dist === 0) minZSeen = Math.min(minZSeen, z) }
  }
  if (!lines.some((l) => l.startsWith('G9111'))) errors.push('missing G9111 start command')
  if (!lines.some((l) => l.startsWith('M84'))) errors.push('missing M84 end')
  // Each ACE swap parks with a retract that the unit's own prime replaces
  // (no deretract line), so the expected net is -(2.8 + 0.8 x swaps).
  const expectedECum = -(2.8 + 0.8 * swaps)
  if (eCum < expectedECum - 1.5) warnings.push(`net retract imbalance ${eCum.toFixed(2)}mm (expected about ${expectedECum.toFixed(1)}: park/end retracts + 0.8mm per ACE swap prime)`)
  const grams = slotMm.map((mm, i) => (mm * FIL_AREA * DENSITY[i]) / 1000)
  const totalG = grams.reduce((a, b) => a + b, 0)
  const estMin = timeSec / 60
  const cmp = {}
  if (footer.timeMin) cmp.timeDeltaPct = Math.round((Math.abs(estMin - footer.timeMin) / footer.timeMin) * 100)
  if (footer.totalG) cmp.filamentDeltaPct = Math.round((Math.abs(totalG - footer.totalG) / footer.totalG) * 100)
  if (footer.wasteG !== undefined) cmp.wasteFile = footer.wasteG
  // Low-waste upper bound per swap: the biggest melt blend (2.2x the
  // 0.55*35mm3 washout) at the densest filament, had none of it routed.
  const lowWasteBoundG = swaps * (2.2 * 0.55 * 35 * 1.27) / 1000
  cmp.wasteRecomputed = wasteMode === 'low' ? Math.round(lowWasteBoundG) : Math.round(purgeGrams)
  cmp.wasteMode = wasteMode
  if (cmp.timeDeltaPct > 10) errors.push(`footer time estimate off by ${cmp.timeDeltaPct}% (file ${footer.timeMin}m vs recomputed ${estMin.toFixed(0)}m)`)
  if (cmp.filamentDeltaPct > 10) errors.push(`footer filament off by ${cmp.filamentDeltaPct}% (file ${footer.totalG}g vs recomputed ${totalG.toFixed(0)}g)`)
  if (footer.wasteG !== undefined && wasteMode === 'standard' && Math.abs(footer.wasteG - cmp.wasteRecomputed) > Math.max(2, footer.wasteG * 0.15)) errors.push(`footer waste ${footer.wasteG}g vs recomputed ${cmp.wasteRecomputed}g (${swaps} swaps)`)
  if (footer.wasteG !== undefined && wasteMode === 'low') {
    if (footer.wasteG > lowWasteBoundG + 2) errors.push(`low-waste footer waste ${footer.wasteG}g exceeds the unrouted-blend bound ${lowWasteBoundG.toFixed(1)}g (${swaps} swaps)`)
    if (footer.totalG && footer.wasteG > 0.5 * totalG) errors.push(`low-waste purge ${footer.wasteG}g exceeds half the printed filament ${(0.5 * totalG).toFixed(1)}g`)
  }
  if (wasteMode === 'none' && swaps > 0) errors.push(`no-waste file still contains ${swaps} swaps`)
  return { path, layers, maxZ: maxZ.toFixed(1), swaps, timeMin: Math.round(estMin), totalG: Math.round(totalG), perSlotG: grams.map((g) => Math.round(g)), footer, cmp, errors, warnings: warnings.slice(0, 5), warningCount: warnings.length }
}

let fail = 0
if (process.argv.length < 3) { console.error('Usage: node scripts/verify-gcode.mjs <file.gcode> [more files...]'); process.exit(2) }
for (const path of process.argv.slice(2)) {
  const r = verify(path)
  console.log(JSON.stringify(r, null, 1))
  if (r.errors.length) fail = 1
}
process.exit(fail)
