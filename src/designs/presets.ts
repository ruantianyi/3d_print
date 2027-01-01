// Ready-made designs for the Designs homepage. Each preset opens as its
// OWN saved design (never appended to whatever is on the plate), so the
// crane and the toys live in separate designs the user already has.
export interface PresetMeta {
  id: string
  name: string
  blurb: string
  meta: string
  colors: string[]
}

export const PRESETS: PresetMeta[] = [
  {
    id: 'crane',
    name: 'Red-Crowned Crane',
    blurb: 'A ~15 cm crane in six grouped PETG parts with true red-crowned colours: white body, head and raised wings; black neck, tail plume, legs and beak; the normally-red crown in green with a tiny blue jewel. Wings open like it is about to take flight. Print as colour-grouped jobs for zero ACE swaps.',
    meta: 'PETG · 6 parts · one group · ~150 mm tall',
    colors: ['#F2F2F0', '#1A1A1A', '#22A355', '#45A5D6'],
  },
  {
    id: 'flexi-dino',
    name: 'Flexi Chain Dino',
    blurb: 'Our print-in-place chain toy: 14 interlocked oval links with body blocks and spine plates. Comes off the plate loose — shake it and it twists. One colour, no supports.',
    meta: 'PLA or PETG · 1 colour · ~120 mm · supports off',
    colors: ['#E7C2A2'],
  },
  {
    id: 'pot-1b',
    name: 'Flower Pot 1B + Covers',
    blurb: 'Pot 1B with its 45 window holes and plus crosses, together with the bottom plug cover (Cap A) and the keyed leak-proof catch tray (Cap B).',
    meta: '254 mm pot · window holes · caps included',
    colors: ['#E7C2A2', '#E3AC6E', '#965634'],
  },
  {
    id: 'pot-stand-3',
    name: 'Flower Pot 3 + Stand',
    blurb: 'The bulbous Pot 3 paired with its matching stand/saucer, seated and ready to colour with any wood recipe.',
    meta: '246 mm pot · matching stand',
    colors: ['#E7C2A2', '#E3AC6E'],
  },
  {
    id: 'tile-strata',
    name: 'Test Tile A — Strata Oak',
    blurb: 'The 60 mm test tile in the low-swap Strata Oak pattern: wide gentle strata that hold one colour for many layers. Print this first to check the real wood tone.',
    meta: '60 × 60 mm · low-swap pattern · start here',
    colors: ['#E7C2A2', '#E3AC6E', '#965634'],
  },
]

export const CRANE_DESIGN_NAME = 'Red-Crowned Crane'
