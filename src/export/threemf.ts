import JSZip from 'jszip'
import type * as THREE from 'three'
import { PRINTER, filamentById } from '../printer'
import type { PrintSettings, TextureMode, WoodRecipe } from '../types'

function escapeXml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;')
}

function fmt(n: number): string {
  return Number.isFinite(n) ? String(Math.round(n * 10000) / 10000) : '0'
}

function meshXml(geometry: THREE.BufferGeometry): { vertices: string; triangles: string } {
  const pos = geometry.getAttribute('position')
  if (!pos) return { vertices: '', triangles: '' }
  const v: string[] = []
  for (let i = 0; i < pos.count; i++) {
    v.push(`<vertex x="${fmt(pos.getX(i))}" y="${fmt(pos.getY(i))}" z="${fmt(pos.getZ(i))}"/>`)
  }
  const t: string[] = []
  const index = geometry.getIndex()
  if (index) {
    for (let i = 0; i + 2 < index.count; i += 3) {
      t.push(`<triangle v1="${index.getX(i)}" v2="${index.getX(i + 1)}" v3="${index.getX(i + 2)}"/>`)
    }
  } else {
    for (let i = 0; i + 2 < pos.count; i += 3) {
      t.push(`<triangle v1="${i}" v2="${i + 1}" v3="${i + 2}"/>`)
    }
  }
  return { vertices: v.join(''), triangles: t.join('') }
}

const PATTERN_TO_SLICER: Record<PrintSettings['infillPattern'], string> = {
  lines: 'rectilinear',
  grid: 'grid',
  cross: 'cubic',
}

/** Complete Orca / Anycubic Slicer Next project settings: printer, hotend,
 *  ACE filament slots (colors + temps), process, supports and machine G-code.
 *  Open the 3MF and print — nothing to change (nozzle/layer height stay yours). */
function projectSettings(objects: { recipe: WoodRecipe; settings: PrintSettings; role?: 'model' | 'support' }[]): string {
  const first = objects.find((o) => (o.role ?? 'model') === 'model') ?? objects[0]
  const s = first.settings
  const channels = first.recipe.channels.slice(0, PRINTER.aceChannels)
  while (channels.length < PRINTER.aceChannels) channels.push(first.recipe.channels[0])
  const fils = channels.map((c) => filamentById(c.filamentId))
  const supportsOn = objects.some((o) => o.role === 'support') || s.supports
  const cfg: Record<string, unknown> = {
    printer_model: PRINTER.slicerModelName,
    printer_variant: String(PRINTER.nozzleMm),
    printer_technology: 'FFF',
    printable_area: ['0x0', `${PRINTER.bedMm.x}x0`, `${PRINTER.bedMm.x}x${PRINTER.bedMm.y}`, `0x${PRINTER.bedMm.y}`],
    printable_height: String(PRINTER.bedMm.z),
    bed_exclude_area: [],
    nozzle_diameter: [String(PRINTER.nozzleMm)],
    nozzle_type: ['stainless_steel'],
    machine_start_gcode: PRINTER.startGcode,
    machine_end_gcode: PRINTER.endGcode,
    machine_max_speed_x: [String(PRINTER.maxSpeedMmS)],
    machine_max_speed_y: [String(PRINTER.maxSpeedMmS)],
    machine_max_speed_z: ['20'],
    machine_max_speed_e: ['40'],
    machine_max_acceleration_x: [String(PRINTER.maxAccelMmS2)],
    machine_max_acceleration_y: [String(PRINTER.maxAccelMmS2)],
    machine_max_acceleration_z: ['500'],
    machine_max_acceleration_e: ['5000'],
    machine_max_jerk_x: ['9'],
    machine_max_jerk_y: ['9'],
    machine_max_jerk_z: ['0.4'],
    machine_max_jerk_e: ['2.5'],
    extruder_count: '1',
    filament_colour: fils.map((f) => f.hex.toUpperCase()),
    filament_type: fils.map((f) => f.material),
    filament_density: fils.map((f) => (f.material === 'PETG' ? '1.27' : '1.24')),
    filament_diameter: fils.map(() => String(PRINTER.filamentMm)),
    nozzle_temperature: fils.map((f) => String(f.nozzleC)),
    nozzle_temperature_initial_layer: fils.map((f) => String(f.nozzleC)),
    hot_plate_temp: fils.map((f) => String(f.bedC)),
    hot_plate_temp_initial_layer: fils.map((f) => String(f.bedC)),
    filament_max_volumetric_speed: fils.map(() => '15'),
    retraction_length: ['0.8'],
    retract_speed: ['40'],
    deretraction_speed: ['30'],
    layer_height: String(s.layerHeightMm),
    initial_layer_height: String(Math.max(0.2, s.layerHeightMm)),
    line_width: String(s.lineWidthMm),
    wall_loops: String(s.wallCount),
    wall_generator: 'classic',
    sparse_infill_density: `${s.infillPct}%`,
    sparse_infill_pattern: PATTERN_TO_SLICER[s.infillPattern],
    infill_comb_direction: '1',
    top_shell_layers: '4',
    bottom_shell_layers: '3',
    enable_support: supportsOn ? '1' : '0',
    support_type: 'normal(auto)',
    support_style: 'grid',
    support_threshold_angle: String(s.overhangAngleDeg),
    support_filament: ['0'],
    brim_type: s.brim ? 'auto_brim' : 'no_brim',
    brim_width: '5',
    first_layer_speed: '25',
    outer_wall_speed: String(Math.min(80, s.speedMmS)),
    inner_wall_speed: String(s.speedMmS),
    small_perimeter_speed: '30',
    sparse_infill_speed: String(Math.round(s.speedMmS * 1.5)),
    support_speed: '80',
    travel_speed: String(Math.min(400, PRINTER.maxSpeedMmS)),
    overhang_fan_speed: ['100'],
    fan_min_speed: ['35'],
    fan_max_speed: ['100'],
    enable_prime_tower: channels.length > 1 ? '1' : '0',
    prime_tower_width: '35',
    flush_into_infill: '1',
    skirt_loops: '0',
    seam_position: 'back',
    elefant_foot_compensation: '0.15',
  }
  return JSON.stringify(cfg, null, 2)
}

export function export3MF(objects: { name: string; geometry: THREE.BufferGeometry; recipe: WoodRecipe; settings: PrintSettings; seed: number; textureMode: TextureMode; role?: 'model' | 'support' }[]): Promise<Blob> {
  const zip = new JSZip()
  zip.file(
    '[Content_Types].xml',
    '<?xml version="1.0" encoding="UTF-8"?>' +
      '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">' +
      '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>' +
      '<Default Extension="model" ContentType="application/vnd.ms-package.3dmanufacturing-3dmodel+xml"/>' +
      '<Default Extension="json" ContentType="application/json"/>' +
      '<Default Extension="config" ContentType="text/plain"/>' +
      '</Types>',
  )
  zip.file(
    '_rels/.rels',
    '<?xml version="1.0" encoding="UTF-8"?>' +
      '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
      '<Relationship Target="/3D/3dmodel.model" Id="rel0" Type="http://schemas.microsoft.com/3dmanufacturing/2013/01/3dmodel"/>' +
      '</Relationships>',
  )
  const objectsXml: string[] = []
  const buildItems: string[] = []
  objects.forEach((obj, i) => {
    const id = i + 1
    const { vertices, triangles } = meshXml(obj.geometry)
    objectsXml.push(
      `<object id="${id}" name="${escapeXml(obj.name)}" type="model"><mesh><vertices>${vertices}</vertices><triangles>${triangles}</triangles></mesh></object>`,
    )
    buildItems.push(`<item objectid="${id}"/>`)
  })
  const model =
    '<?xml version="1.0" encoding="UTF-8"?>' +
    '<model unit="millimeter" xml:lang="en-US" xmlns="http://schemas.microsoft.com/3dmanufacturing/core/2015/02">' +
    `<resources>${objectsXml.join('')}</resources>` +
    `<build>${buildItems.join('')}</build>` +
    '</model>'
  zip.file('3D/3dmodel.model', model)
  const first = objects[0]
  const metadata = {
    printer: PRINTER,
    // Print temperatures and plastic density travel inside the colored file.
    settings: first ? first.settings : null,
    printTemperatureC: first ? first.settings.nozzleC : null,
    bedTemperatureC: first ? first.settings.bedC : null,
    plasticPct: first ? first.settings.infillPct : null,
    infillPattern: first ? first.settings.infillPattern : null,
    supportsIncluded: objects.some((o) => o.role === 'support'),
    overhangAngleDeg: first ? first.settings.overhangAngleDeg : null,
    objects: objects.map((o) => ({ name: o.name, role: o.role ?? 'model' })),
    recipes: objects.filter((o) => (o.role ?? 'model') === 'model').map((o) => ({
      id: o.recipe.id,
      name: o.recipe.name,
      seed: o.seed,
      textureMode: o.textureMode,
      channels: o.recipe.channels.map((c) => {
        const f = filamentById(c.filamentId)
        return { filamentId: c.filamentId, brand: f.brand, filament: f.name, material: f.material, hex: f.hex, coveragePct: c.coverage, nozzleC: f.nozzleC, bedC: f.bedC }
      }),
    })),
  }
  zip.file('Metadata/kobra-wood-studio.json', JSON.stringify(metadata, null, 2))
  // Slicer-ready project: full machine + filament + process profile.
  zip.file('Metadata/project_settings.config', projectSettings(objects))
  const modelSettings =
    '<?xml version="1.0" encoding="UTF-8"?><config>' +
    objects.map((o, i) => `<object id="${i + 1}"><metadata key="name" value="${escapeXml(o.name)}"/><metadata key="extruder" value="1"/>${(o.role ?? 'model') === 'support' ? '<metadata key="support" value="1"/>' : ''}</object>`).join('') +
    '<plate><metadata key="plater_id" value="1"/><metadata key="filament_map_mode" value="0"/></plate></config>'
  zip.file('Metadata/model_settings.config', modelSettings)
  return zip.generateAsync({ type: 'blob', mimeType: 'model/3mf' })
}
