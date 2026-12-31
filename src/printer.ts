export interface PrinterProfile {
  id: string
  name: string
  slicerModelName: string
  bedMm: { x: number; y: number; z: number }
  nozzleMm: number
  nozzleMaterial: string
  maxNozzleC: number
  maxBedC: number
  filamentMm: number
  aceChannels: number
  maxSpeedMmS: number
  maxAccelMmS2: number
  startGcode: string
  endGcode: string
  changeFilamentGcode: string
}

export const PRINTER: PrinterProfile = {
  id: 'anycubic-kobra-3-max-v2',
  name: 'Anycubic Kobra 3 Max V2',
  slicerModelName: 'Anycubic Kobra 3 Max V2',
  bedMm: { x: 420, y: 420, z: 500 },
  nozzleMm: 0.4,
  nozzleMaterial: 'hardened steel',
  maxNozzleC: 300,
  maxBedC: 90,
  filamentMm: 1.75,
  aceChannels: 8, // two ACE units × 4 slots (see ACE_SLOT_ORDER below)
  maxSpeedMmS: 600,
  maxAccelMmS2: 10000,
  // Kobra-series start sequence: G9111 lets the printer heat, home, level and prime.
  startGcode: [
    'G9111 bedTemp=[first_layer_bed_temperature] extruderTemp=[first_layer_temperature[initial_tool]]',
    'M117',
    '; print_bed_min = {print_bed_min[0]},{print_bed_min[1]}',
    '; print_bed_max = {print_bed_max[0]},{print_bed_max[1]}',
    '; print_bed_size = {print_bed_size[0]},{print_bed_size[1]}',
    '; first_layer_print_min = {first_layer_print_min[0]},{first_layer_print_min[1]}',
    '; first_layer_print_max = {first_layer_print_max[0]},{first_layer_print_max[1]}',
    '; first_layer_print_size = {first_layer_print_size[0]},{first_layer_print_size[1]}',
  ].join('\n'),
  endGcode: [
    'M400',
    'G92 E0 ; zero the extruder',
    'G1 E-2 F3600',
    '{if max_layer_z < max_print_height-1}G1 Z{max_layer_z+2} F900 ; move print head further up{endif}',
    'G1 X420 Y420 F12000 ; present print',
    'M140 S0 ; turn off heatbed',
    'M104 S0 ; turn off temperature',
    'M107 ; turn off fan',
    'M84 ; disable motors',
  ].join('\n'),
  // Stock ACE tool-change/flush sequence for the Kobra 3 Max family.
  changeFilamentGcode: [
    '; FLUSH_START',
    ';;; M400 P0',
    'T[next_extruder] ; change extruder',
    '; 1',
    ';;; G1 E-2 F2400',
    ';;; G1 Z{max(toolchange_z+0.6, 5.0)} F600',
    ';;; G1 X445.0 F12000',
    ';;; G1 E-5 F600',
    ';;; G1 X472.7 F600',
    ';;; M400 P3530',
    ';;; G1 E-1 F600',
    ';;; G1 Z{max(toolchange_z+2.6, 7.0)}  F600',
    ';;; G1 X445 F18000',
    ';;; G1 X457 F1200',
    ';;; G1 X445 F1200',
    ';;; G1 E2 F300',
    ';;; M400 P31050',
    ';;; M400 P17510',
    '; 2',
    ';;; G1 X445 F18000',
    ';;; G1 X457 F1200',
    ';;; G1 X445 F1200',
    ';;; G1 E2 F300',
    ';;; M400 P0',
    ';;; G1 X420 F6000',
    ';;; M400 P0',
    ';;; G1 X445 F18000',
    ';;; G1 X457 F1200',
    ';;; G1 X445 F1200',
    ';;; G1 E2 F300',
    ';;; M400 P0',
    '; FLUSH_END',
  ].join('\n'),
}

export interface Filament {
  id: string
  brand: string
  name: string
  material: 'PLA' | 'PETG'
  hex: string
  nozzleC: number
  bedC: number
}

export const FILAMENTS: Filament[] = [
  { id: 'petg-black', brand: 'SUNLU', name: 'Black', material: 'PETG', hex: '#1A1A1A', nozzleC: 245, bedC: 85 },
  { id: 'petg-blue', brand: 'IEMAI', name: 'Water Blue', material: 'PETG', hex: '#45A5D6', nozzleC: 245, bedC: 85 },
  { id: 'petg-white', brand: 'OVERTURE', name: 'White', material: 'PETG', hex: '#F2F2F0', nozzleC: 245, bedC: 85 },
  { id: 'petg-green', brand: 'ELEGOO', name: 'Green', material: 'PETG', hex: '#22A355', nozzleC: 245, bedC: 85 },
  { id: 'pla-skin', brand: 'YXPOLYER', name: 'Skin', material: 'PLA', hex: '#E7C2A2', nozzleC: 205, bedC: 60 },
  { id: 'pla-gold', brand: 'Anycubic', name: 'Gold', material: 'PLA', hex: '#E3AC6E', nozzleC: 205, bedC: 60 },
  { id: 'pla-yxpolyer-brown', brand: 'YXPOLYER', name: 'Brown', material: 'PLA', hex: '#96604B', nozzleC: 205, bedC: 60 },
  { id: 'pla-matte-brown', brand: 'Geeetech', name: 'Earth Brown', material: 'PLA', hex: '#965634', nozzleC: 200, bedC: 60 },
]

/** Kobra 3 machine speed modes as file-level feedrate factors. Sport is
 *  the fastest and the default; Quiet roughly halves throughput. The
 *  exported file carries the factor (G-code M220 / scaled speeds in 3MF),
 *  so the printer itself needs no mode change. */
export const SPEED_MODE_FACTOR: Record<'quiet' | 'standard' | 'sport', number> = {
  quiet: 0.5,
  standard: 1,
  sport: 1.24,
}

/** Physical ACE layout on this machine — fixed, in loading order.
 *  ACE 1 (slots 1-4): PLA — Gold, Earth Brown, Skin, Brown.
 *  ACE 2 (slots 5-8): PETG — Green, Blue, Black, White.
 *  Global slot index 0-7 = ACE unit order; the printer's T<n> toolchange
 *  and the slicer's extruder numbers (slot+1) both use this order. */
export const ACE_SLOT_ORDER: string[] = [
  'pla-gold', 'pla-matte-brown', 'pla-skin', 'pla-yxpolyer-brown',
  'petg-green', 'petg-blue', 'petg-black', 'petg-white',
]
/** Short on-printer style name per filament id (Earth Brown = Geeetech Matte Brown). */
export const ACE_DISPLAY_NAME: Record<string, string> = {
  'pla-gold': 'Gold', 'pla-matte-brown': 'Earth Brown', 'pla-skin': 'Skin', 'pla-yxpolyer-brown': 'Brown',
  'petg-green': 'Green', 'petg-blue': 'Water Blue', 'petg-black': 'Black', 'petg-white': 'White',
}
/** 0-based global ACE slot for a filament id, or -1 when not loaded. */
export function aceSlotOf(filamentId: string): number {
  return ACE_SLOT_ORDER.indexOf(filamentId)
}
/** "ACE 1 · Slot 3 — Skin PLA" style label for UI and file comments. */
export function aceLabel(filamentId: string): string {
  const slot = aceSlotOf(filamentId)
  if (slot < 0) return filamentId
  const f = filamentById(filamentId)
  return `ACE ${slot < 4 ? 1 : 2} · Slot ${slot + 1} — ${ACE_DISPLAY_NAME[filamentId] ?? f.name} ${f.material}`
}

export function filamentById(id: string): Filament {
  const f = FILAMENTS.find((x) => x.id === id)
  if (!f) throw new Error(`unknown filament: ${id}`)
  return f
}

/** Supports MUST use the opposite material family (PLA part -> PETG supports,
 *  PETG part -> PLA supports): the two don't stick, so supports release.
 *  Keeps the chosen support filament when it is already opposite; otherwise
 *  falls back to the default opposite (PETG Black / PLA Skin). */
export function oppositeSupportFilamentId(partFilamentId: string, supportFilamentId: string): string {
  const part = filamentById(partFilamentId)
  const sup = FILAMENTS.find((x) => x.id === supportFilamentId)
  if (sup && sup.material !== part.material) return sup.id
  return part.material === 'PLA' ? 'petg-black' : 'pla-skin'
}
