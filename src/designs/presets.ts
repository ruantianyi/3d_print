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
    blurb: 'A ~15 cm crane in six grouped PETG parts with true red-crowned colours and full detail: individual shafted feathers (white primaries with green tips, black secondaries, tail plume with green tips), covert shingles over the body, smooth scaled legs with an anatomical ankle (no sphere joints), grooved claws on four toes per foot centred under the centre of mass, a one-piece black bill, and the normally-red crown in water blue — no green anywhere on the head; green appears only on the wing tips, tail tips and a slim band above each foot. Wings open like it is about to take flight.',
    meta: 'PETG · 6 parts · feathered · scaled 1.5x (~225 mm tall) · preset: 15% infill, supports, brim',
    colors: ['#F2F2F0', '#1A1A1A', '#45A5D6', '#22A355'],
  },
  {
    id: 'flexi-dino',
    name: 'Flexi Dino',
    blurb: 'Generated here: a biped dinosaur on an articulated 12-link chain spine (0.6 mm clearances — it truly twists), pelvis and chest, hind legs with toes on the bed, tiny arms, a big jawed head and a tapering tail. One colour, no supports.',
    meta: 'PLA or PETG · 1 colour · ~118 mm · supports off',
    colors: ['#E7C2A2'],
  },
  {
    id: 'flexi-dragon',
    name: 'Flexi Dragon',
    blurb: 'Generated here, not a download: a serpentine zigzag-chain dragon whose wings articulate on captive collar rings, with a horned head, legs and a finned tail. Compact at ~62 mm — scale it up in the editor if you want it bigger. One colour, no supports.',
    meta: '1 colour · print-in-place · ~62 mm · supports off',
    colors: ['#22A355'],
  },
  {
    id: 'flexi-snake',
    name: 'Flexi Snake',
    blurb: 'Generated here: no chain at all — six overlapping shingle segments (0.6 mm gaps, never fused) sliding over hidden capture pins, a wide flat head, eyes and a forked tongue. Articulates when you shake it. One colour, no supports.',
    meta: '1 colour · print-in-place · ~145 mm · supports off',
    colors: ['#22A355'],
  },
  {
    id: 'flexi-lizard',
    name: 'Flexi Lizard',
    blurb: 'Generated here: a low rigid lizard body on welded link pairs, with all four legs flexing on captive knee rings, feet and toes on the bed, crest spikes and a long tapering tail. One colour, no supports.',
    meta: '1 colour · print-in-place · ~144 mm · supports off',
    colors: ['#22A355'],
  },
  {
    id: 'flexi-shark',
    name: 'Flexi Shark',
    blurb: 'Generated here: a shark that flexes side-to-side like swimming — tall vertebrae on vertical pin hinges (0.5 mm clearances), dorsal fin, pectoral fins, gill bars and a forked tail. One colour, no supports.',
    meta: '1 colour · print-in-place · ~112 mm · supports off',
    colors: ['#45A5D6'],
  },
  {
    id: 'flexi-stego',
    name: 'Flexi Stegosaurus',
    blurb: 'Generated here: a low, wide, four-legged stegosaurus — short vertical-link chain carried beside chunky column legs with foot pads, two staggered rows of big back plates, and four tail spikes. Compact at ~53 mm — scale it up if you like. One colour, no supports.',
    meta: '1 colour · print-in-place · ~53 mm · supports off',
    colors: ['#22A355'],
  },
  {
    id: 'flexi-axolotl',
    name: 'Flexi Axolotl',
    blurb: 'Generated here: a short 6-link chain axolotl (0.65 mm clearances) with a huge wide head — 43% of its length — feathery gill stalks, a tail paddle and tiny toed legs. One colour, no supports.',
    meta: '1 colour · print-in-place · ~140 mm · supports off',
    colors: ['#F2F2F0'],
  },
  {
    id: 'flexi-turtle',
    name: 'Flexi Turtle',
    blurb: 'Generated here: a turtle whose shell is one rigid domed piece (not a chain) — the flex is in its neck and all four flippers, each on ring links with 0.6 mm clearances. One colour, no supports.',
    meta: '1 colour · print-in-place · ~145 mm · supports off',
    colors: ['#22A355'],
  },
  {
    id: 'flexi-frog',
    name: 'Flexi Frog',
    blurb: 'Generated here: a squat rigid frog with two big eye domes, whose hind legs flex on captive knee rings that physically cannot pull out. One colour, no supports.',
    meta: '1 colour · print-in-place · ~90 mm · supports off',
    colors: ['#22A355'],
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
