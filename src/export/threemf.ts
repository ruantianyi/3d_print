import JSZip from 'jszip'
import type * as THREE from 'three'
import { ACE_SLOT_ORDER, PRINTER, SPEED_MODE_FACTOR, aceSlotOf, filamentById } from '../printer'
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

/** Complete Orca / Anycubic Slicer Next project settings: exact Kobra 3 Max V2
 *  machine limits, the 8 physical ACE slots (names, colors, per-filament
 *  temps), process, and machine G-code. Nozzle diameter, layer height and
 *  line width come from the export dialog and are written in too. Each model
 *  object is bound to the ACE slot of its base color; studio supports travel
 *  as objects, so the slicer's own support generator stays off. */
function projectSettings(objects: { recipe: WoodRecipe; settings: PrintSettings; role?: 'model' | 'support' }[]): string {
  const first = objects.find((o) => (o.role ?? 'model') === 'model') ?? objects[0]
  const s = first.settings
  // Filament arrays follow the physical ACE loading order — 8 slots:
  // ACE 1 = PLA Gold/Earth Brown/Skin/Brown, ACE 2 = PETG Green/Blue/Black/White.
  // Extruder N in this file is slot N on the machine; no remapping at print.
  const channels = ACE_SLOT_ORDER.map((id) => ({ filamentId: id }))
  const fils = ACE_SLOT_ORDER.map((id) => filamentById(id))

  const cfg: Record<string, unknown> = {
    printer_model: PRINTER.slicerModelName,
    printer_settings_id: 'Kobra Wood Studio — Anycubic Kobra 3 Max V2',
    printer_technology: 'FFF',
    printer_structure: 'i3',
    gcode_flavor: 'klipper',
    printable_area: ['0x0', `${PRINTER.bedMm.x}x0`, `${PRINTER.bedMm.x}x${PRINTER.bedMm.y}`, `0x${PRINTER.bedMm.y}`],
    printable_height: String(PRINTER.bedMm.z),
    bed_exclude_area: [],
    // No nozzle_diameter, layer_height or line_width here: those stay external.
    nozzle_type: [PRINTER.nozzleMaterial.replace(' ', '_')],
    nozzle_temperature_range_low: fils.map(() => '0'),
    nozzle_temperature_range_high: fils.map(() => String(PRINTER.maxNozzleC)),
    machine_start_gcode: PRINTER.startGcode,
    machine_end_gcode: PRINTER.endGcode,
    change_filament_gcode: PRINTER.changeFilamentGcode,
    single_extruder_multi_material: '1',
    use_relative_e_distances: '1',
    machine_max_speed_x: [String(PRINTER.maxSpeedMmS), String(PRINTER.maxSpeedMmS)],
    machine_max_speed_y: [String(PRINTER.maxSpeedMmS), String(PRINTER.maxSpeedMmS)],
    machine_max_speed_z: ['15', '10'],
    machine_max_speed_e: ['80', '200'],
    machine_max_acceleration_x: [String(PRINTER.maxAccelMmS2), '5000'],
    machine_max_acceleration_y: [String(PRINTER.maxAccelMmS2), '5000'],
    machine_max_acceleration_z: ['1500', '5000'],
    machine_max_acceleration_e: ['5000', '5000'],
    machine_max_acceleration_travel: ['20000', '20000'],
    machine_max_jerk_x: ['9', '10'],
    machine_max_jerk_y: ['9', '10'],
    machine_max_jerk_z: ['3', '10'],
    machine_max_jerk_e: ['3', '10'],
    extruder_count: '1',
    filament_settings_id: fils.map((f) => `${f.brand} ${f.name} ${f.material} @KobraWoodStudio`),
    default_filament_profile: [`${fils[0].brand} ${fils[0].name} ${fils[0].material} @KobraWoodStudio`],
    process_settings_id: 'Kobra Wood Studio — print-ready (nozzle/layer from export dialog)',
    filament_colour: fils.map((f) => f.hex.toUpperCase()),
    filament_type: fils.map((f) => f.material),
    filament_density: fils.map((f) => (f.material === 'PETG' ? '1.27' : '1.24')),
    filament_diameter: fils.map(() => String(PRINTER.filamentMm)),
    // The primary slot uses the exact temperature chosen in the editor; other
    // ACE slots keep their own filament temperatures. Each slot also carries
    // its own filament's bed temperature (PLA 60 / PETG 85) so a PETG job
    // doesn't inherit PLA bed temps; the editor's bed temp wins on the
    // primary slot.
    nozzle_temperature: channels.map((c) => String(c.filamentId === s.filamentId ? s.nozzleC : filamentById(c.filamentId).nozzleC)),
    nozzle_temperature_initial_layer: channels.map((c) => String(c.filamentId === s.filamentId ? s.nozzleC : filamentById(c.filamentId).nozzleC)),
    hot_plate_temp: channels.map((c) => String(c.filamentId === s.filamentId ? s.bedC : filamentById(c.filamentId).bedC)),
    hot_plate_temp_initial_layer: channels.map((c) => String(c.filamentId === s.filamentId ? s.bedC : filamentById(c.filamentId).bedC)),
    filament_max_volumetric_speed: fils.map(() => '15'),
    retraction_length: ['0.8'],
    retract_speed: ['40'],
    deretraction_speed: ['30'],
    nozzle_diameter: [String(s.nozzleMm)],
    layer_height: String(s.layerHeightMm),
    initial_layer_print_height: String(s.layerHeightMm),
    line_width: String(s.lineWidthMm),
    wall_loops: String(s.wallCount),
    wall_generator: 'classic',
    sparse_infill_density: `${s.infillPct}%`,
    sparse_infill_pattern: PATTERN_TO_SLICER[s.infillPattern],
    infill_comb_direction: '1',
    top_shell_layers: '4',
    bottom_shell_layers: '3',
    // Studio pillars travel as their own objects; the slicer's own support
    // generator stays OFF so it can't add non-bed-only supports on top.
    enable_support: '0',
    support_type: 'normal(auto)',
    support_style: 'grid',
    support_threshold_angle: String(s.overhangAngleDeg),
    // Support material slot: the chosen support filament if it is one of the
    // ACE recipe slots, else slot 0 (choice also recorded in studio metadata).
    support_filament: [String(Math.max(0, aceSlotOf(s.supportFilamentId)))],
    brim_type: s.brim ? 'auto_brim' : 'no_brim',
    brim_width: '5',
    first_layer_speed: '25',
    outer_wall_speed: String(Math.round(Math.min(80, s.speedMmS) * (SPEED_MODE_FACTOR[s.speedMode] ?? 1))),
    inner_wall_speed: String(Math.round(s.speedMmS * (SPEED_MODE_FACTOR[s.speedMode] ?? 1))),
    small_perimeter_speed: '30',
    sparse_infill_speed: String(Math.round(s.speedMmS * 1.5 * (SPEED_MODE_FACTOR[s.speedMode] ?? 1))),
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

export function export3MF(objects: { name: string; geometry: THREE.BufferGeometry; recipe: WoodRecipe; settings: PrintSettings; seed: number; textureMode: TextureMode; role?: 'model' | 'support' }[], onProgress?: (fraction: number) => void): Promise<Blob> {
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
  const embeddedSettings = first
    ? {
        filamentId: first.settings.filamentId,
        nozzleC: first.settings.nozzleC,
        bedC: first.settings.bedC,
        wallCount: first.settings.wallCount,
        infillPct: first.settings.infillPct,
        infillPattern: first.settings.infillPattern,
        supports: first.settings.supports,
        overhangAngleDeg: first.settings.overhangAngleDeg,
        supportFilamentId: first.settings.supportFilamentId,
        supportZGapMm: first.settings.supportZGapMm,
        supportOversizeMm: first.settings.supportOversizeMm,
        bedSheet: first.settings.bedSheet,
        bedSheetThicknessMm: first.settings.bedSheetThicknessMm,
        brim: first.settings.brim,
        speedMmS: first.settings.speedMmS,
        ironing: first.settings.ironing,
        interiorFilamentId: first.settings.interiorFilamentId,
        wasteMode: first.settings.wasteMode,
        colorStrategy: first.settings.colorStrategy,
        wasteNote: 'Waste mode and color painting are baked into USB G-code exports. This 3MF records them for reference; a slicer opening it will slice a normal multi-filament job.',
      }
    : null
  const metadata = {
    printer: PRINTER,
    // Print temperatures and plastic density travel inside the colored file.
    // Nozzle diameter and layer height are deliberately left to the slicer.
    settings: embeddedSettings,
    managedOutsideFile: ['installed nozzle diameter', 'layer height and line width'],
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
  // Support objects bind to the ACE slot holding the chosen support filament
  // (1-based extruder in model_settings), not slot 1 like the model.
  const supportExtruder = first ? Math.max(0, aceSlotOf(first.settings.supportFilamentId)) + 1 : 1
  const modelSettings =
    '<?xml version="1.0" encoding="UTF-8"?><config>' +
    objects.map((o, i) => `<object id="${i + 1}"><metadata key="name" value="${escapeXml(o.name)}"/><metadata key="extruder" value="${(o.role ?? 'model') === 'support' ? supportExtruder : Math.max(0, aceSlotOf(o.recipe.channels[0]?.filamentId ?? '')) + 1}"/>${(o.role ?? 'model') === 'support' ? '<metadata key="support" value="1"/>' : ''}</object>`).join('') +
    '<plate><metadata key="plater_id" value="1"/><metadata key="filament_map_mode" value="0"/><metadata key="filament_map" value="1,2,3,4,5,6,7,8"/></plate></config>'
  zip.file('Metadata/model_settings.config', modelSettings)
  return zip.generateAsync({ type: 'blob', mimeType: 'model/3mf' }, (meta) => onProgress?.(meta.percent / 100))
}
