// BRIO-compatible track catalog. Dimensions verified against woodenrailway.info,
// printedtracks.com and kapycad.com (all agree). See PLAN.md / README for sources.
export const TRACK_PROFILE = {
  widthMm: 40,
  heightMm: 12,
  grooveWidthMm: 6,
  grooveDepthMm: 3,
  grooveCentersMm: 26,
  pegDiameterMm: 11.5,
  pegNeckMm: 7,
  holeDiameterMm: 16,
  holeThroatMm: 5,
  doubleSpacingMm: 46,
  chamferMm: 1.25,
  undersideInsetDepthMm: 2,
  ridgeHeightMm: 3,
} as const

/** Printed fit: looseness is subtle, 0.3–1 mm total everywhere.
 *  Head and neck get the least play; flat mating parts get the most. */
export const FIT = {
  headClearanceTotalMm: 0.7, // 11.9 socket pocket vs 11.2 peg head
  neckClearanceTotalMm: 0.5, // 7.3 socket throat vs 6.8 peg neck
  flatClearanceTotalMm: 0.8, // axial end-face play, valley, ridge-in-inset
  pegHeadDiameterMm: 11.2,
  pegNeckDiameterMm: 6.8,
  socketPocketWidthMm: 11.9,
  socketThroatWidthMm: 7.3,
  socketHeightMm: 7.6,
  socketDepthMm: 15.9, // peg reach 15.1 + 0.8 flat axial play
} as const

/** Bridge supporter (pier), exact user spec: 2.5 in tall overall, 0.75 in thick,
 *  2 in wide overall, top ridges ~0.3 cm tall that locate into the 2 mm
 *  underside insets of the track for stacking. Body top is height - ridge. */
export const BRIDGE_SUPPORTER = {
  heightMm: 63.5, // exactly 2.5 in, including ridges
  thicknessMm: 19.05, // exactly 0.75 in (along track)
  widthMm: 50.8, // exactly 2 in (across track)
  ridgeHeightMm: 3, // ~0.3 cm
  ridgeWidthMm: 5.2, // in the 6 mm underside inset: 0.8 mm flat play total
  ridgeCentersMm: 26,
  valleyWidthMm: 40.8, // cradle valley: track is 40, so 0.8 mm flat play total
} as const

export type Gender = 'male' | 'female'
export type Seg =
  | { t: 'line'; len: number }
  | { t: 'arc'; r: number; deg: number; turn: 'L' | 'R' }
  | { t: 'ramp'; len: number; rise: number }

export interface Branch {
  segs: Seg[]
  start: { x: number; y: number; headingDeg: number }
  startGender: Gender
  endGender: Gender
}

export interface Port {
  branch: number
  end: 'start' | 'end'
  x: number
  y: number
  /** Direction pointing OUT of the shape at this port, degrees. */
  headingDeg: number
  gender: Gender
}

export interface TrackShape {
  id: string
  code: string
  name: string
  category: string
  description: string
  tags: string[]
  branches: Branch[]
  ports: Port[]
  supporter?: typeof BRIDGE_SUPPORTER
}

const D2R = Math.PI / 180

export function walkBranch(b: Branch): { x: number; y: number; headingDeg: number; z: number } {
  let x = b.start.x
  let y = b.start.y
  let h = b.start.headingDeg
  let z = 0
  for (const s of b.segs) {
    if (s.t === 'line') {
      x += s.len * Math.cos(h * D2R)
      y += s.len * Math.sin(h * D2R)
    } else if (s.t === 'ramp') {
      x += s.len * Math.cos(h * D2R)
      y += s.len * Math.sin(h * D2R)
      z += s.rise
    } else {
      const steps = Math.max(2, Math.ceil(s.deg / 5))
      const step = s.deg / steps
      for (let i = 0; i < steps; i++) {
        const a = (s.turn === 'L' ? step : -step) * D2R
        const mid = (h + (s.turn === 'L' ? step / 2 : -step / 2)) * D2R
        const chord = 2 * s.r * Math.sin(Math.abs(a) / 2)
        x += chord * Math.cos(mid)
        y += chord * Math.sin(mid)
        h += s.turn === 'L' ? step : -step
      }
    }
  }
  return { x, y, headingDeg: ((h % 360) + 360) % 360, z }
}

/** Sampled centerline points for one branch (preview + geometry sweep). */
export function sampleBranch(b: Branch): { x: number; y: number; z: number; headingDeg: number }[] {
  const pts: { x: number; y: number; z: number; headingDeg: number }[] = []
  let x = b.start.x
  let y = b.start.y
  let h = b.start.headingDeg
  let z = 0
  pts.push({ x, y, z, headingDeg: h })
  for (const s of b.segs) {
    if (s.t === 'line' || s.t === 'ramp') {
      const n = Math.max(1, Math.ceil(s.len / 18))
      for (let i = 1; i <= n; i++) {
        const d = (s.len / n) * i
        pts.push({
          x: x + d * Math.cos(h * D2R),
          y: y + d * Math.sin(h * D2R),
          z: z + (s.t === 'ramp' ? (s.rise * i) / n : 0),
          headingDeg: h,
        })
      }
      x += s.len * Math.cos(h * D2R)
      y += s.len * Math.sin(h * D2R)
      if (s.t === 'ramp') z += s.rise
    } else {
      const steps = Math.max(2, Math.ceil(s.deg / 4))
      const step = s.deg / steps
      for (let i = 0; i < steps; i++) {
        const a = (s.turn === 'L' ? step : -step) * D2R
        const mid = (h + (s.turn === 'L' ? step / 2 : -step / 2)) * D2R
        const chord = 2 * s.r * Math.sin(Math.abs(a) / 2)
        x += chord * Math.cos(mid)
        y += chord * Math.sin(mid)
        h += s.turn === 'L' ? step : -step
        pts.push({ x, y, z, headingDeg: h })
      }
    }
  }
  return pts
}

function portsOf(branches: Branch[]): Port[] {
  const ports: Port[] = []
  branches.forEach((b, i) => {
    ports.push({
      branch: i, end: 'start', x: b.start.x, y: b.start.y,
      headingDeg: (((b.start.headingDeg + 180) % 360) + 360) % 360, gender: b.startGender,
    })
    const e = walkBranch(b)
    ports.push({ branch: i, end: 'end', x: e.x, y: e.y, headingDeg: e.headingDeg, gender: b.endGender })
  })
  return ports
}

type Conn = 'MF' | 'MM' | 'FF'
const connGenders = (c: Conn): [Gender, Gender] =>
  c === 'MF' ? ['female', 'male'] : c === 'MM' ? ['male', 'male'] : ['female', 'female']
const connLabel = (c: Conn) => (c === 'MF' ? 'female–male' : c === 'MM' ? 'male–male (link)' : 'female–female (link)')

let seq = 0
const shapes: TrackShape[] = []
function add(
  code: string, category: string, name: string, description: string,
  branches: Branch[], extraTags: string[] = [],
): TrackShape {
  seq += 1
  const shape: TrackShape = {
    id: `track-${String(seq).padStart(3, '0')}`,
    code, name, category, description,
    tags: [code, name, category, description, ...extraTags].join(' ').toLowerCase().split(/[^a-z0-9]+/).filter(Boolean),
    branches,
    ports: portsOf(branches),
  }
  shapes.push(shape)
  return shape
}

const ORIGIN = { x: 0, y: 0, headingDeg: 0 }
function straightBranch(len: number, conn: Conn, start = ORIGIN): Branch {
  const [sg, eg] = connGenders(conn)
  return { segs: [{ t: 'line', len }], start, startGender: sg, endGender: eg }
}
function curveBranch(r: number, deg: number, turn: 'L' | 'R', conn: Conn, start = ORIGIN): Branch {
  const [sg, eg] = connGenders(conn)
  return { segs: [{ t: 'arc', r, deg, turn }], start, startGender: sg, endGender: eg }
}

// ---- Straights (BRIO A2/A1/A/D family) ----
const STRAIGHT_LENGTHS: [number, string][] = [
  [54, 'A2 mini'], [108, 'A1 short'], [144, 'A medium'], [216, 'D long'],
  [36, 'filler 36'], [72, 'filler 72'], [90, 'filler 90'], [126, 'filler 126'],
  [162, 'filler 162'], [180, 'filler 180'], [198, 'filler 198'], [252, 'extra-long 252'],
  [288, 'extra-long 288'], [360, 'extra-long 360'],
]
for (const conn of ['MF', 'MM', 'FF'] as Conn[]) {
  for (const [len, label] of STRAIGHT_LENGTHS) {
    add('A', 'Straights', `Straight ${len} mm ${conn}`,
      `${label} straight, ${len} mm, ${connLabel(conn)}. 40×12 mm profile, grooves 6×3 mm at 26 mm centers.`,
      [straightBranch(len, conn)], [`${len}mm`, 'straight'])
  }
}
// ---- Curves (BRIO E = R202, E1 = R110, plus mid R156) ----
for (const [r, code, rname] of [[202, 'E', 'large'], [110, 'E1', 'short'], [156, 'E2', 'mid']] as [number, string, string][]) {
  for (const deg of [22.5, 45, 90]) {
    for (const turn of ['L', 'R'] as ('L' | 'R')[]) {
      for (const conn of (r === 156 ? ['MF'] : ['MF', 'MM', 'FF']) as Conn[]) {
        add(code, 'Curves', `Curve R${r} ${deg}° ${turn === 'L' ? 'left' : 'right'} ${conn}`,
          `${rname} curve, centerline radius ${r} mm, ${deg} degrees, turning ${turn === 'L' ? 'left' : 'right'}, ${connLabel(conn)}. ${deg === 45 ? 'Eight 45° curves close a full circle.' : ''}`,
          [curveBranch(r, deg, turn, conn)], ['curve', `r${r}`, `${deg}deg`])
      }
    }
  }
}
// ---- Double curves (BRIO EE / EE1, tracks 46 mm apart) ----
for (const r of [202, 110]) {
  for (const deg of [45, 90]) {
    for (const turn of ['L', 'R'] as ('L' | 'R')[]) {
      const off = (s: number) => ({ x: 0, y: s * (TRACK_PROFILE.doubleSpacingMm / 2), headingDeg: 0 })
      add(r === 202 ? 'EE' : 'EE1', 'Double Track', `Double curve R${r} ${deg}° ${turn === 'L' ? 'left' : 'right'}`,
        `Two parallel curves, centerlines 46 mm apart, radius ${r} mm, ${deg} degrees ${turn === 'L' ? 'left' : 'right'}. Female–male on both roads.`,
        [curveBranch(r, deg, turn, 'MF', off(-1)), curveBranch(r, deg, turn, 'MF', off(1))],
        ['double', 'curve', 'parallel'])
    }
  }
}
// ---- S-curves (curve + reverse curve) ----
for (const r of [110, 202]) {
  for (const deg of [22.5, 45]) {
    for (const lead of ['L', 'R'] as ('L' | 'R')[]) {
      const other = lead === 'L' ? 'R' : 'L'
      const [sg, eg] = connGenders('MF')
      add('S', 'S-Curves', `S-curve R${r} ${deg}° ${lead === 'L' ? 'left' : 'right'}-first`,
        `S-curve: ${deg}° ${lead === 'L' ? 'left' : 'right'} then ${deg}° ${other === 'L' ? 'left' : 'right'} at R${r}. Shifts the road sideways while ending parallel. Female–male.`,
        [{ segs: [{ t: 'arc', r, deg, turn: lead }, { t: 'arc', r, deg, turn: other }], start: ORIGIN, startGender: sg, endGender: eg }],
        ['scurve', 's-curve', 'shift'])
    }
  }
}
// ---- Straight switches (BRIO F/G) and parallel switches (F1/G1) ----
for (const base of [108, 144, 216]) {
  for (const r of [202, 110]) {
    for (const side of ['L', 'R'] as ('L' | 'R')[]) {
      add(side === 'L' ? 'F' : 'G', 'Switches', `Switch ${base} mm diverge ${side === 'L' ? 'left' : 'right'} R${r}`,
        `Straight switch: ${base} mm through road with a 45° R${r} diverging road to the ${side === 'L' ? 'left' : 'right'}. One female entry, two male exits.`,
        [straightBranch(base, 'MF'), curveBranch(r, 45, side, 'MF')],
        ['switch', 'turnout', 'points', side === 'L' ? 'left' : 'right'])
    }
  }
}
/** Arc pair (out + back) at radius r that ends parallel, shifted sideways by `shift` mm. */
function shiftSegs(r: number, shift: number, side: 'L' | 'R'): Seg[] {
  const deg = Math.acos(1 - shift / (2 * r)) / D2R
  const inv = side === 'L' ? 'R' : 'L'
  return [{ t: 'arc', r, deg, turn: side }, { t: 'arc', r, deg, turn: inv }]
}
for (const base of [108, 144]) {
  for (const r of [202, 110]) {
    for (const side of ['L', 'R'] as ('L' | 'R')[]) {
      add(side === 'L' ? 'F1' : 'G1', 'Switches', `Parallel switch ${base} mm ${side === 'L' ? 'left' : 'right'} R${r}`,
        `Parallel switch: ${base} mm through road, diverging R${r} road settles parallel exactly 46 mm to the ${side === 'L' ? 'left' : 'right'} for double-track sidings (verified by the fit checker).`,
        [straightBranch(base, 'MF'), { segs: shiftSegs(r, TRACK_PROFILE.doubleSpacingMm, side), start: ORIGIN, startGender: 'female', endGender: 'male' }],
        ['switch', 'parallel', 'siding'])
    }
  }
}
// ---- Crossings (BRIO H/H2), curved crossing (H3) ----
for (const arm of [108, 144]) {
  for (const ang of [90, 60, 45, 30]) {
    const c = { x: arm / 2, y: 0 }
    const dir = { x: Math.cos(ang * D2R), y: Math.sin(ang * D2R) }
    add('H', 'Crossings', `Crossing ${ang}° arms ${arm} mm`,
      `Diamond crossing: two ${arm} mm roads crossing at ${ang} degrees. Four female entries, four male exits, standard 40×12 profile.`,
      [straightBranch(arm, 'MF'), { segs: [{ t: 'line', len: arm }], start: { x: c.x - (dir.x * arm) / 2, y: c.y - (dir.y * arm) / 2, headingDeg: ang }, startGender: 'female', endGender: 'male' }],
      ['crossing', 'diamond', 'cross'])
  }
}
for (const r of [202, 110]) {
  for (const turn of ['L', 'R'] as ('L' | 'R')[]) {
    add('H3', 'Crossings', `Curved crossing R${r} ${turn === 'L' ? 'left' : 'right'}`,
      `Curved crossing: an R${r} 45° curve crossed by a straight road. Mixes with E${r === 110 ? '1' : ''} layouts.`,
      [curveBranch(r, 45, turn, 'MF'), { segs: [{ t: 'line', len: 132 }], start: { x: r * 0.32, y: -62, headingDeg: 90 }, startGender: 'female', endGender: 'male' }],
      ['crossing', 'curved'])
  }
}
// ---- Tee (T), Star (X), Five-point (Q), Triple parallel (F2/G2) ----
for (const base of [144, 216]) {
  for (const side of [90, -90]) {
    add('T', 'Tees & Stars', `Tee ${base} mm branch ${side === 90 ? 'left' : 'right'}`,
      `T-switch: ${base} mm through road with a 72 mm branch leaving the middle to the ${side === 90 ? 'left' : 'right'}. Entry female, exits male.`,
      [straightBranch(base, 'MF'), { segs: [{ t: 'line', len: 72 }], start: { x: base / 2, y: 0, headingDeg: side }, startGender: 'male', endGender: 'male' }],
      ['tee', 't-switch', 'branch'])
  }
}
for (const base of [144, 216]) {
  for (const conn of ['MF', 'MM'] as Conn[]) {
    add('X', 'Tees & Stars', `Star switch ${base} mm ${conn}`,
      `Star switch: ${base} mm through road with branches both sides at the middle — four directions from one piece.`,
      [straightBranch(base, conn), { segs: [{ t: 'line', len: 63 }], start: { x: base / 2, y: 0, headingDeg: 90 }, startGender: 'male', endGender: 'male' }, { segs: [{ t: 'line', len: 63 }], start: { x: base / 2, y: 0, headingDeg: -90 }, startGender: 'male', endGender: 'male' }],
      ['star', 'four-way'])
  }
}
for (const base of [144, 216]) {
  for (const conn of ['MF', 'MM'] as Conn[]) {
    add('Q', 'Switches', `Five-point switch ${base} mm ${conn}`,
      `Five-point switch: ${base} mm straight plus R202 curves both sides from one entry — five directions total.`,
      [straightBranch(base, conn), curveBranch(202, 45, 'L', conn), curveBranch(202, 45, 'R', conn)],
      ['five-point', 'switch', 'multi'])
  }
}
for (const base of [108, 144]) {
  for (const side of ['L', 'R'] as ('L' | 'R')[]) {
    add(side === 'L' ? 'F2' : 'G2', 'Switches', `Triple parallel switch ${base} mm ${side === 'L' ? 'left' : 'right'}`,
      `Triple parallel switch: one entry fans to three parallel roads 46 mm apart on the ${side === 'L' ? 'left' : 'right'} (through + two S-shifted).`,
      [straightBranch(base, 'MF'),
        { segs: shiftSegs(202, TRACK_PROFILE.doubleSpacingMm, side), start: ORIGIN, startGender: 'female', endGender: 'male' },
        { segs: [...shiftSegs(202, TRACK_PROFILE.doubleSpacingMm * 2, side), { t: 'line', len: 30 }], start: ORIGIN, startGender: 'female', endGender: 'male' }],
      ['triple', 'parallel', 'switch', 'yard'])
  }
}
// ---- Ramps (BRIO N ascending) ----
for (const len of [216, 288]) {
  for (const rise of [32, 64]) {
    for (const dirn of [1, -1]) {
      add('N', 'Ramps', `Ramp ${len} mm ${dirn === 1 ? 'up' : 'down'} ${rise} mm`,
        `Ascending track: ${len} mm long, ${dirn === 1 ? 'rises' : 'falls'} ${rise} mm end to end${rise === 64 ? ' (standard BRIO bridge height)' : ''}. Female low end, male far end.`,
        [{ segs: [{ t: 'ramp', len, rise: rise * dirn }], start: ORIGIN, startGender: 'female', endGender: 'male' }],
        ['ramp', 'ascending', 'bridge', 'slope'])
    }
  }
}
// ---- Double straights (K1), buffers, links, K switching-crossing ----
for (const len of [144, 216]) {
  for (const conn of ['MF', 'MM'] as Conn[]) {
    const off = (s: number) => ({ x: 0, y: s * (TRACK_PROFILE.doubleSpacingMm / 2), headingDeg: 0 })
    add('K1', 'Double Track', `Double straight ${len} mm ${conn}`,
      `Two parallel straights ${len} mm, centerlines 46 mm apart, ${connLabel(conn)} on both roads.`,
      [straightBranch(len, conn, off(-1)), straightBranch(len, conn, off(1))], ['double', 'parallel', 'straight'])
  }
}
for (const len of [40, 54]) {
  for (const g of ['female', 'male'] as Gender[]) {
    add('R', 'Buffers & Links', `Buffer stop ${len} mm ${g} entry`,
      `Buffer stop: ${len} mm dead-end with a raised stop block. ${g === 'female' ? 'Female' : 'Male'} entry connects to a ${g === 'female' ? 'male' : 'female'} track end. Trains terminate here.`,
      [{ segs: [{ t: 'line', len }], start: ORIGIN, startGender: g, endGender: g }], ['buffer', 'stop', 'end', 'terminus'])
  }
}
for (const len of [36, 54, 72]) {
  for (const conn of ['MM', 'FF'] as Conn[]) {
    add('LINK', 'Buffers & Links', `Connector link ${len} mm ${conn}`,
      `Dog-bone connector link, ${len} mm, ${connLabel(conn)} — joins two ${conn === 'MM' ? 'female' : 'male'} ends that cannot meet directly.`,
      [straightBranch(len, conn)], ['link', 'connector', 'adapter', 'dogbone'])
  }
}
for (const base of [144, 216]) {
  for (const side of ['L', 'R'] as ('L' | 'R')[]) {
    add('K', 'Crossings', `Switching crossing ${base} mm ${side === 'L' ? 'left' : 'right'}`,
      `Switching and crossing: ${base} mm double-duty piece — through road with an R202 curve crossing/merging from the ${side === 'L' ? 'left' : 'right'}.`,
      [straightBranch(base, 'MF'), curveBranch(202, 45, side, 'MF')], ['switching', 'crossing', 'merge'])
  }
}
// ---- Flex curves, diamond double crossing, wye, road crossing, crossover ----
for (const r of [110, 202]) {
  for (const deg of [15, 30]) {
    for (const turn of ['L', 'R'] as ('L' | 'R')[]) {
      add('FLEX', 'Curves', `Flex curve R${r} ${deg}° ${turn === 'L' ? 'left' : 'right'}`,
        `Gentle flex curve R${r}, only ${deg} degrees ${turn === 'L' ? 'left' : 'right'} — for easing alignments and closing stubborn loops. Female–male.`,
        [curveBranch(r, deg, turn, 'MF')], ['flex', 'gentle', 'curve', 'adjust'])
    }
  }
}
for (const ang of [90, 45]) {
  add('H2', 'Crossings', `Double-track crossing ${ang}°`,
    `Criss-cross for double track: two roads crossing at ${ang} degrees with parallel mates 46 mm apart.`,
    [straightBranch(144, 'MF'), { segs: [{ t: 'line', len: 144 }], start: { x: 72 - 72 * Math.cos(ang * D2R), y: -72 * Math.sin(ang * D2R), headingDeg: ang }, startGender: 'female', endGender: 'male' }],
    ['criss-cross', 'double', 'crossing'])
}
for (const r of [110, 202]) {
  for (const deg of [22.5, 45]) {
    add('Y', 'Switches', `Wye switch R${r} ${deg}°`,
      `Wye (Y) switch: one female entry splitting symmetrically into R${r} ${deg}° curves left and right, both male exits.`,
      [curveBranch(r, deg, 'L', 'MF'), curveBranch(r, deg, 'R', 'MF')], ['wye', 'y-switch', 'fork'])
  }
}
for (const len of [108, 144]) {
  add('ROAD', 'Crossings', `Road level crossing ${len} mm`,
    `Level crossing: ${len} mm straight with a flat road crossing at the middle (branch drawn flat, no grooves across the road). Cars cross, trains pass.`,
    [straightBranch(len, 'MF'), { segs: [{ t: 'line', len: 84 }], start: { x: len / 2, y: -42, headingDeg: 90 }, startGender: 'male', endGender: 'male' }],
    ['road', 'level-crossing', 'car'])
}
for (const side of ['L', 'R'] as ('L' | 'R')[]) {
  const inv = side === 'L' ? 'R' : 'L'
  add('XO', 'Double Track', `Parallel crossover ${side === 'L' ? 'left' : 'right'}`,
    `Scissors crossover link between parallel roads 46 mm apart, crossing to the ${side === 'L' ? 'left' : 'right'} road via an S-shift. Print two for a full scissors.`,
    [{ segs: [{ t: 'arc', r: 202, deg: 30, turn: side }, { t: 'arc', r: 202, deg: 30, turn: inv }], start: ORIGIN, startGender: 'female', endGender: 'male' }],
    ['crossover', 'scissors', 'parallel'])
}

{
  const s = add('PIER', 'Supports', 'Bridge supporter 2.5 in',
    'Bridge supporter pier: exactly 2.5 in (63.5 mm) tall overall, 0.75 in (19.05 mm) thick, 2 in (50.8 mm) wide. The top is a 40.8 mm valley — just wider than the 40 mm track, giving a subtle 0.8 mm of flat play. Two 3 mm ridges in the valley locate into the 2 mm underside insets, also with 0.8 mm play. Stand it under an ascending track or bridge.',
    [straightBranch(54, 'MF')], ['bridge', 'support', 'pier', 'stack', '2.5in', '63.5mm'])
  s.supporter = BRIDGE_SUPPORTER
}

export const TRACK_SHAPES: TrackShape[] = shapes
export const TRACK_CATEGORIES: string[] = [...new Set(shapes.map((s) => s.category))]
export function trackShapeById(id: string): TrackShape {
  const s = shapes.find((x) => x.id === id)
  if (!s) throw new Error(`unknown track shape: ${id}`)
  return s
}
export function searchTrackShapes(query: string, category = 'All'): TrackShape[] {
  const q = query.trim().toLowerCase()
  return shapes.filter((s) => (category === 'All' || s.category === category) &&
    (!q || q.split(/\s+/).every((w) => s.tags.includes(w) || s.name.toLowerCase().includes(w) || s.description.toLowerCase().includes(w))))
}

// ---- Curved switches (BRIO I/J, L/M) ----
for (const r of [202, 110]) {
  for (const side of ['L', 'R'] as ('L' | 'R')[]) {
    for (const through of ['curve', 'straight'] as const) {
      add(side === 'L' ? 'L' : 'M', 'Switches', `Curved switch R${r} ${side === 'L' ? 'left' : 'right'} through-${through}`,
        `Curved switch on an R${r} 45° curve, ${side === 'L' ? 'left' : 'right'} hand, through road is the ${through === 'curve' ? 'curve (plus a 144 mm straight exit)' : '144 mm straight (curve branches off)'}. One female entry, two male exits.`,
        through === 'curve'
          ? [curveBranch(r, 45, side, 'MF'), straightBranch(144, 'MF')]
          : [straightBranch(144, 'MF'), curveBranch(r, 45, side, 'MF')],
        ['switch', 'curved', 'turnout'])
    }
  }
}
