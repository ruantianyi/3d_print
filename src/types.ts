import type { PatternId } from './pattern/futuristic'

export type TextureMode = 'full' | 'simple' | 'none'
export type FaceKind = 'side' | 'end'

export interface WoodChannel {
  filamentId: string
  coverage: number
}

export interface WoodRecipe {
  id: string
  name: string
  blurb: string
  channels: WoodChannel[]
  poreFilamentId: string
  grainBands: number
  poreLines: number
  knots: number
  contrast: number
  /** Band wander multiplier (1 = default strong wander). Low values make
   *  wide, gentle strata that hold one color for many layers — the basis
   *  of low-swap band printing. */
  wander?: number
  /** Band opacity multiplier. Strata recipes need near-solid bands so the
   *  printed dominant color actually flips per stratum instead of every
   *  blend reading as the base color. */
  bandAlphaMul?: number
}

export type ModelKind =
  | 'test-tile'
  | 'vase'
  | 'storage-box'
  | 'coaster'
  | 'phone-stand'
  | 'planter'
  | 'flower-pot'
  | 'flower-pot-cover'
  | 'wall-hook'
  | 'nameplate'
  | 'track'
  | 'crane'
  | 'flexi-dino'
  | 'flexi-dragon'
  | 'flexi-snake'
  | 'flexi-lizard'
  | 'flexi-shark'
  | 'flexi-stego'
  | 'flexi-axolotl'
  | 'flexi-turtle'
  | 'flexi-frog'
  | 'crane-body'
  | 'crane-neck'
  | 'crane-legs'
  | 'crane-beak'
  | 'crane-crown'
  | 'crane-accent'

export interface Vec3 {
  x: number
  y: number
  z: number
}

export interface SceneObject {
  id: string
  name: string
  kind: ModelKind
  trackShapeId?: string
  /** Per-corner vertical edge bevel in mm (supporter only). Top/bottom stay sharp. */
  bevel?: { pxpy: number; nxpy: number; nxny: number; pxny: number }
  seed: number
  /** Objects sharing a groupId move together and fit as one group. */
  groupId?: string
  /** Wall offset in mm: positive thickens, negative thins. */
  thicknessMm?: number
  /** Thicken style: false = preserve sharp edges, true = round them. */
  thickenRound?: boolean
  /** Flower pot / stand design index (0-9). */
  potVariant?: number
  /** Side air-pruning holes punched into a flower pot wall. Undefined =
   *  not set yet (Pot 1B variant defaults on); enabled=false = removed. */
  potHoles?: { enabled: boolean; bands: number; perBand: number; diaMm: number; shape?: 'window' | 'round' | 'tall' }
  /** Frozen pot height (mm) for saved pots from older, taller templates.
   *  Undefined on new pots: they follow the current template height. */
  potHeightMm?: number
  /** Wood grain direction in degrees (0 = along the piece, 90 = across). */
  grainAngleDeg?: number
  /** Wood pattern density multiplier (1 = recipe default, 0.4 sparse – 2.2 dense). */
  woodDensity?: number
  recipeId: string
  /** Color pattern family: wood recipes, or the futuristic PETG pattern
   *  (color variation only, never any surface texture). */
  colorPattern?: 'wood' | PatternId
  /** Physical surface relief for PETG/PLA patterns (like wood texture):
   *  flat = color only, low = subtle relief, high = strong relief. */
  patternRelief?: 'flat' | 'low' | 'high'
  textureMode: TextureMode
  position: Vec3
  rotation: Vec3
  scale: Vec3
  supports: boolean
  visible: boolean
}

export interface PrintSettings {
  filamentId: string
  nozzleC: number
  bedC: number
  layerHeightMm: number
  lineWidthMm: number
  wallCount: number
  /** Percentage of the inside printed in plastic; the rest is air. */
  infillPct: number
  /** Infill pattern drawn inside the walls. */
  infillPattern: 'lines' | 'grid' | 'cross'
  /** Balanced infill (offered only when a balance profile exists for
   *  the plate, e.g. the crane): replaces infillPct with a light
   *  average density graded across the main part so the printed
   *  centre of mass lands on a target point (middle of the feet). */
  balancedInfill: boolean
  supports: boolean
  /** Surfaces leaning past this angle (degrees) receive supports. */
  overhangAngleDeg: number
  /** Filament/color used for supports (opposite material releases easiest). */
  supportFilamentId: string
  /** Air gap between support top and part, mm — keeps supports removable. */
  supportZGapMm: number
  /** How much wider the support foot/cap is than the contact point, per side. */
  supportOversizeMm: number
  /** Print a thin sacrificial sheet on the bed so bed unevenness stays off the part. */
  bedSheet: boolean
  bedSheetThicknessMm: number
  brim: boolean
  speedMmS: number
  /** Nozzle diameter in mm — asked at first start, stamped into every
   *  exported file and at the START of every export file name. */
  nozzleMm: number
  /** Machine speed mode (Kobra 3): quiet / standard / sport. Sport (fastest) by default. */
  speedMode: 'quiet' | 'standard' | 'sport'
  /** Support material strategy: 'auto' = opposite material, except same
   *  material when the part is too tall to balance; 'opposite' = always
   *  opposite; 'same' = always the part's own material. */
  supportStrategy: 'auto' | 'opposite' | 'same'
  /** User-chosen export file name (nozzle prefix is added automatically). */
  exportFileName: string
  /** Ironing: 'off', 'top' = iron the final top surface only, 'exposed' =
   *  iron every exposed top surface (steps/shelves too). Baked into the
   *  G-code as slow, low-flow passes — no printer setting involved. */
  ironing: 'off' | 'top' | 'exposed'
  /** Waste strategy: 'standard' = supports fully in the support slot,
   *  swaps as painting dictates; 'low' (default) = support bodies print
   *  in the layer's own color with only the topmost support layer in the
   *  opposite material (clean snap-off), band painting; 'none' = zero
   *  swaps: the whole print in one filament (pattern survives as texture
   *  relief only), supports included. */
  wasteMode: 'standard' | 'low' | 'none'
  /** Color painting strategy for the G-code: 'bands' = one dominant
   *  color per layer (few ACE swaps, low waste — hidden fill follows the
   *  band, visible top/bottom use the interior pick); 'detailed' = color
   *  runs around each ring (finer grain, many more swaps and purge). */
  colorStrategy: 'bands' | 'detailed'
  /** Interior color: '' = the template color (recipe/pattern base —
   *  the color chosen as template, default); 'main' = the main color
   *  selected (primary filament); any filament id = that filament.
   *  Everything under the patterned outer skin (infill, inner walls,
   *  solid insides) prints in this one color. A pick from the other
   *  material family falls back to the template base so layers bond.
   *  'auto' = each layer's fill uses that layer's own dominant ring
   *  color, so the interior never causes a swap. */
  interiorFilamentId: string
}

export const DEFAULT_PRINT_SETTINGS: PrintSettings = {
  filamentId: 'pla-skin',
  nozzleC: 205,
  bedC: 60,
  layerHeightMm: 0.2,
  lineWidthMm: 0.42,
  wallCount: 3,
  infillPct: 15,
  infillPattern: 'grid',
  balancedInfill: false,
  supports: false,
  overhangAngleDeg: 60,
  supportFilamentId: 'petg-black',
  supportZGapMm: 0.2,
  supportOversizeMm: 1.5,
  bedSheet: false,
  bedSheetThicknessMm: 0.4,
  brim: true,
  speedMmS: 60,
  nozzleMm: 0.4,
  speedMode: 'sport',
  supportStrategy: 'auto',
  exportFileName: '',
  ironing: 'top',
  interiorFilamentId: 'auto', // Auto by default: fill follows each layer's own color, so the interior never causes a swap
  colorStrategy: 'bands',
  wasteMode: 'low',
}
