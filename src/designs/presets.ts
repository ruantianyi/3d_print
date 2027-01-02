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
    name: 'Flexi Chain Dino',
    blurb: 'Our print-in-place chain toy: 14 interlocked oval links with body blocks and spine plates. Comes off the plate loose — shake it and it twists. One colour, no supports.',
    meta: 'PLA or PETG · 1 colour · ~120 mm · supports off',
    colors: ['#E7C2A2'],
  },
  {
    id: 'flexi-dragon',
    name: 'Flexi Dragon',
    blurb: 'Generated here, not a download: a 16-link print-in-place chain spine with tapering body segments, spine spikes, swept feather wings, horns, ear frills and a finned tail. Comes off the plate loose and twisty. One colour, no supports, ~140 mm.',
    meta: '1 colour · print-in-place · ~140 mm · supports off',
    colors: ['#22A355'],
  },
  {
    id: 'flexi-snake',
    name: 'Flexi Snake',
    blurb: 'Generated here: a 17-link chain snake with smooth tapering scale segments, a flattened head, eyes and a forked tongue. Slithers when you shake it. One colour, no supports, ~148 mm.',
    meta: '1 colour · print-in-place · ~148 mm · supports off',
    colors: ['#22A355'],
  },
  {
    id: 'flexi-lizard',
    name: 'Flexi Lizard',
    blurb: 'Generated here: a 12-link chain lizard with four splayed legs and toe bumps, a blunt head and a long tapering tail. One colour, no supports, ~112 mm.',
    meta: '1 colour · print-in-place · ~112 mm · supports off',
    colors: ['#22A355'],
  },
  {
    id: 'flexi-shark',
    name: 'Flexi Shark',
    blurb: 'Generated here: a 13-link chain shark with dorsal and pectoral fins, a forked tail fin and a pointed snout. Swims through your fingers. One colour, no supports, ~127 mm.',
    meta: '1 colour · print-in-place · ~127 mm · supports off',
    colors: ['#45A5D6'],
  },
  {
    id: 'flexi-stego',
    name: 'Flexi Stegosaurus',
    blurb: 'Generated here: a 14-link chain stegosaurus with five thin back plates, stubby legs with feet, and claw spikes on the tail. One colour, no supports, ~126 mm.',
    meta: '1 colour · print-in-place · ~126 mm · supports off',
    colors: ['#22A355'],
  },
  {
    id: 'flexi-axolotl',
    name: 'Flexi Axolotl',
    blurb: 'Generated here: a 13-link chain axolotl with feathery gill stalks on a wide flat head, little toed legs, and a tail paddle fin. One colour, no supports, ~118 mm.',
    meta: '1 colour · print-in-place · ~118 mm · supports off',
    colors: ['#F2F2F0'],
  },
  {
    id: 'flexi-turtle',
    name: 'Flexi Turtle',
    blurb: 'Generated here: an 11-link chain turtle with a domed scute shell, rim skirt, and four flippers. One colour, no supports, ~98 mm.',
    meta: '1 colour · print-in-place · ~98 mm · supports off',
    colors: ['#22A355'],
  },
  {
    id: 'flexi-frog',
    name: 'Flexi Frog',
    blurb: 'Generated here: a 10-link chain frog with folded hind legs, front legs, and two big eye domes. One colour, no supports, ~91 mm.',
    meta: '1 colour · print-in-place · ~91 mm · supports off',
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
