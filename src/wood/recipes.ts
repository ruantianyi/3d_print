import type { WoodRecipe } from '../types'

export const WOOD_RECIPES: WoodRecipe[] = [
  {
    id: 'red-oak',
    name: 'Red Oak',
    blurb: 'Main wood. Warm oak grain, print Tile A first; drop Gold 30→25 if too dark.',
    channels: [
      { filamentId: 'pla-skin', coverage: 55 },
      { filamentId: 'pla-gold', coverage: 30 },
      { filamentId: 'pla-yxpolyer-brown', coverage: 7 },
      { filamentId: 'pla-matte-brown', coverage: 8 },
    ],
    poreFilamentId: 'pla-matte-brown',
    grainBands: 26,
    poreLines: 220,
    knots: 1,
    contrast: 0.85,
  },
  {
    id: 'strata-oak',
    name: 'Strata Oak (Low-Swap)',
    blurb: 'Wide growth-ring strata designed for band printing: one color holds for dozens of layers, so swaps, purge waste and swap time stay tiny. Pair with Full texture — the relief carries the fine grain.',
    channels: [
      { filamentId: 'pla-skin', coverage: 56 },
      { filamentId: 'pla-gold', coverage: 26 },
      { filamentId: 'pla-matte-brown', coverage: 10 },
      { filamentId: 'pla-yxpolyer-brown', coverage: 8 },
    ],
    poreFilamentId: 'pla-matte-brown',
    grainBands: 9,
    poreLines: 70,
    knots: 1,
    contrast: 0.85,
    wander: 0.35,
    bandAlphaMul: 1.8,
  },
  {
    id: 'warm-honey-oak',
    name: 'Warm Honey Oak',
    blurb: 'Closest to white oak. Warm, no grey or olive cast.',
    channels: [
      { filamentId: 'pla-skin', coverage: 65 },
      { filamentId: 'pla-gold', coverage: 27 },
      { filamentId: 'pla-yxpolyer-brown', coverage: 3 },
      { filamentId: 'pla-matte-brown', coverage: 5 },
    ],
    poreFilamentId: 'pla-matte-brown',
    grainBands: 22,
    poreLines: 140,
    knots: 0,
    contrast: 0.7,
  },
  {
    id: 'dark-oak',
    name: 'Dark Oak (Walnut-leaning)',
    blurb: 'Walnut-leaning. Deep brown with light gold streaks.',
    channels: [
      { filamentId: 'pla-matte-brown', coverage: 40 },
      { filamentId: 'pla-skin', coverage: 10 },
      { filamentId: 'pla-gold', coverage: 20 },
      { filamentId: 'pla-yxpolyer-brown', coverage: 30 },
    ],
    poreFilamentId: 'pla-yxpolyer-brown',
    grainBands: 24,
    poreLines: 180,
    knots: 1,
    contrast: 0.9,
  },
  {
    id: 'pale-pine',
    name: 'Pale Pine / Maple',
    blurb: 'Pale pine/maple. YXPOLYER Brown left out — too rosy for pale wood.',
    channels: [
      { filamentId: 'pla-skin', coverage: 80 },
      { filamentId: 'pla-gold', coverage: 15 },
      { filamentId: 'pla-yxpolyer-brown', coverage: 0 },
      { filamentId: 'pla-matte-brown', coverage: 5 },
    ],
    poreFilamentId: 'pla-matte-brown',
    grainBands: 12,
    poreLines: 60,
    knots: 1,
    contrast: 0.45,
  },
  {
    id: 'american-cherry',
    name: 'American Cherry',
    blurb: 'Reddish warm cherry with soft dark pores.',
    channels: [
      { filamentId: 'pla-skin', coverage: 45 },
      { filamentId: 'pla-gold', coverage: 25 },
      { filamentId: 'pla-yxpolyer-brown', coverage: 20 },
      { filamentId: 'pla-matte-brown', coverage: 10 },
    ],
    poreFilamentId: 'pla-matte-brown',
    grainBands: 20,
    poreLines: 120,
    knots: 1,
    contrast: 0.75,
  },
  {
    id: 'nordic-ash',
    name: 'Nordic Ash',
    blurb: 'Near-white ash, faint calm grain.',
    channels: [
      { filamentId: 'pla-skin', coverage: 75 },
      { filamentId: 'pla-gold', coverage: 15 },
      { filamentId: 'pla-yxpolyer-brown', coverage: 3 },
      { filamentId: 'pla-matte-brown', coverage: 7 },
    ],
    poreFilamentId: 'pla-matte-brown',
    grainBands: 14,
    poreLines: 90,
    knots: 0,
    contrast: 0.5,
  },
  {
    id: 'smoked-oak',
    name: 'Smoked Oak',
    blurb: 'Darkest smoke-stained oak, strong pore contrast.',
    channels: [
      { filamentId: 'pla-matte-brown', coverage: 55 },
      { filamentId: 'pla-skin', coverage: 5 },
      { filamentId: 'pla-gold', coverage: 15 },
      { filamentId: 'pla-yxpolyer-brown', coverage: 25 },
    ],
    poreFilamentId: 'pla-yxpolyer-brown',
    grainBands: 22,
    poreLines: 200,
    knots: 1,
    contrast: 0.95,
  },
  {
    id: 'golden-teak',
    name: 'Golden Teak',
    blurb: 'Golden oily teak, gold-led grain.',
    channels: [
      { filamentId: 'pla-gold', coverage: 45 },
      { filamentId: 'pla-skin', coverage: 30 },
      { filamentId: 'pla-yxpolyer-brown', coverage: 10 },
      { filamentId: 'pla-matte-brown', coverage: 15 },
    ],
    poreFilamentId: 'pla-matte-brown',
    grainBands: 24,
    poreLines: 130,
    knots: 1,
    contrast: 0.8,
  },
  {
    id: 'spalted-maple',
    name: 'Spalted Maple',
    blurb: 'Pale maple with heavy spalt pore flecks.',
    channels: [
      { filamentId: 'pla-skin', coverage: 70 },
      { filamentId: 'pla-gold', coverage: 18 },
      { filamentId: 'pla-yxpolyer-brown', coverage: 3 },
      { filamentId: 'pla-matte-brown', coverage: 9 },
    ],
    poreFilamentId: 'pla-matte-brown',
    grainBands: 16,
    poreLines: 320,
    knots: 2,
    contrast: 0.65,
  },
]

// Solid single-filament PETG colors (no wood grain): the crane and any
// flat-color PETG part. One channel at 100%, so exports never paint and
// never swap for color.
for (const [id, name, filamentId] of [
  ['solid-petg-green', 'Solid PETG Green', 'petg-green'],
  ['solid-petg-blue', 'Solid PETG Water Blue', 'petg-blue'],
  ['solid-petg-black', 'Solid PETG Black', 'petg-black'],
  ['solid-petg-white', 'Solid PETG White', 'petg-white'],
] as const) {
  WOOD_RECIPES.push({
    id, name, blurb: 'One solid PETG filament, no grain or painting.',
    channels: [{ filamentId, coverage: 100 }],
    poreFilamentId: filamentId, grainBands: 0, poreLines: 0, knots: 0, contrast: 0,
  })
}

export function recipeById(id: string): WoodRecipe {
  const r = WOOD_RECIPES.find((x) => x.id === id)
  if (!r) throw new Error(`unknown recipe: ${id}`)
  return r
}
