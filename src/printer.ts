export interface PrinterProfile {
  id: string
  name: string
  slicerModelName: string
  bedMm: { x: number; y: number; z: number }
  nozzleMm: number
  maxNozzleC: number
  maxBedC: number
  filamentMm: number
  aceChannels: number
  maxSpeedMmS: number
  maxAccelMmS2: number
  startGcode: string
  endGcode: string
}

export const PRINTER: PrinterProfile = {
  id: 'anycubic-kobra-3-max-v2',
  name: 'Anycubic Kobra 3 Max V2',
  slicerModelName: 'Anycubic Kobra 3 Max',
  bedMm: { x: 420, y: 420, z: 500 },
  nozzleMm: 0.4,
  maxNozzleC: 300,
  maxBedC: 110,
  filamentMm: 1.75,
  aceChannels: 4,
  maxSpeedMmS: 500,
  maxAccelMmS2: 10000,
  startGcode: [
    'M140 S[bed_temperature_initial_layer_single]',
    'M104 S[nozzle_temperature_initial_layer]',
    'M190 S[bed_temperature_initial_layer_single]',
    'M109 S[nozzle_temperature_initial_layer]',
    'G28',
    'G1 Z5 F3000',
    'G1 X15 Y15 F6000',
    'G92 E0',
    'G1 X150 E20 F400',
    'G1 X160 F4000',
    'G92 E0',
  ].join('\n'),
  endGcode: [
    'M400',
    'G92 E0',
    'G1 E-2 F2700',
    'G91',
    'G1 Z2 F3000',
    'G90',
    'G1 X20 Y400 F6000',
    'M104 S0',
    'M140 S0',
    'M84 X Y E',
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
  { id: 'petg-black', brand: 'Anycubic', name: 'Black', material: 'PETG', hex: '#1A1A1A', nozzleC: 245, bedC: 85 },
  { id: 'petg-gray', brand: 'Anycubic', name: 'Gray', material: 'PETG', hex: '#8A8F94', nozzleC: 245, bedC: 85 },
  { id: 'petg-white', brand: 'Anycubic', name: 'White', material: 'PETG', hex: '#F2F2F0', nozzleC: 245, bedC: 85 },
  { id: 'petg-green', brand: 'Anycubic', name: 'Green', material: 'PETG', hex: '#22A355', nozzleC: 245, bedC: 85 },
  { id: 'pla-skin', brand: 'YXPOLYER', name: 'Skin', material: 'PLA', hex: '#E7C2A2', nozzleC: 205, bedC: 60 },
  { id: 'pla-gold', brand: 'Anycubic', name: 'Gold', material: 'PLA', hex: '#E3AC6E', nozzleC: 205, bedC: 60 },
  { id: 'pla-yxpolyer-brown', brand: 'YXPOLYER', name: 'Brown', material: 'PLA', hex: '#96604B', nozzleC: 205, bedC: 60 },
  { id: 'pla-matte-brown', brand: 'Geeetech', name: 'Matte Brown', material: 'PLA', hex: '#965634', nozzleC: 200, bedC: 60 },
]

export function filamentById(id: string): Filament {
  const f = FILAMENTS.find((x) => x.id === id)
  if (!f) throw new Error(`unknown filament: ${id}`)
  return f
}
