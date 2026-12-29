// Fit verifier for the 200-shape BRIO track catalog.
// Run: npm run verify:tracks  (compiles catalog.ts to scripts/.track-build first)
import { TRACK_SHAPES, TRACK_PROFILE, BRIDGE_SUPPORTER, FIT, walkBranch } from './.track-build/catalog.js'

let pass = 0
const failures = []
function check(name, ok, detail = '') {
  if (ok) { pass += 1; console.log(`  ok  ${name}`) }
  else { failures.push(name); console.log(`FAIL  ${name} ${detail}`) }
}
const D2R = Math.PI / 180
const norm = (d) => ((d % 360) + 360) % 360
const angDiff = (a, b) => Math.abs(norm(a - b + 180) - 180)

console.log('== Catalog integrity ==')
check('exactly 151 shapes (150 track + 1 bridge supporter, 45° curves only)', TRACK_SHAPES.length === 151, `got ${TRACK_SHAPES.length}`)
check('curves are 45 degrees ONLY (no 15/22.5/30/90 curve pieces)', TRACK_SHAPES.filter((s) => s.category === 'Curves').every((s) => s.branches.every((b) => b.segs.every((seg) => seg.t !== 'arc' || seg.deg === 45))) && !TRACK_SHAPES.some((s) => s.code === 'FLEX' || s.code === 'XO'))
check('unique ids', new Set(TRACK_SHAPES.map((s) => s.id)).size === TRACK_SHAPES.length)
check('unique names', new Set(TRACK_SHAPES.map((s) => s.name)).size === TRACK_SHAPES.length)
check('every shape described + tagged', TRACK_SHAPES.every((s) => s.name && s.description.length > 20 && s.tags.length >= 4))
check('every shape has >= 2 ports', TRACK_SHAPES.every((s) => s.ports.length >= 2))
check('all ports gendered male/female', TRACK_SHAPES.every((s) => s.ports.every((p) => p.gender === 'male' || p.gender === 'female')))
check('profile locked 40x12, grooves 6x3 @26', TRACK_PROFILE.widthMm === 40 && TRACK_PROFILE.heightMm === 12 && TRACK_PROFILE.grooveWidthMm === 6 && TRACK_PROFILE.grooveDepthMm === 3 && TRACK_PROFILE.grooveCentersMm === 26)
check('peg 11.5 / hole 16 / double 46', TRACK_PROFILE.pegDiameterMm === 11.5 && TRACK_PROFILE.holeDiameterMm === 16 && TRACK_PROFILE.doubleSpacingMm === 46)
check('all ports within 700 mm of origin', TRACK_SHAPES.every((s) => s.ports.every((p) => Math.hypot(p.x, p.y) < 700)))

console.log('== Connector fit rule ==')
const byName = (n) => TRACK_SHAPES.find((s) => s.name === n)
check('MF straight: female in, male out', (() => {
  const s = byName('Straight 144 mm MF')
  return s.ports[0].gender === 'female' && s.ports[1].gender === 'male'
})())
check('every standard (MF) piece mates with itself', TRACK_SHAPES.filter((s) => s.name.endsWith(' MF')).every((s) => {
  const g = s.ports.map((p) => p.gender)
  return g.includes('male') && g.includes('female')
}))

// Chain placer: connect next shape's branch-0 start port onto the free port.
function placeAtFree(shape, free) {
  const start = shape.ports.find((p) => p.branch === 0 && p.end === 'start')
  const rot = norm(free.headingDeg + 180 - start.headingDeg)
  const cos = Math.cos(rot * D2R), sin = Math.sin(rot * D2R)
  const tf = (p) => ({
    x: free.x + (p.x * cos - p.y * sin) - (start.x * cos - start.y * sin) + (start.x - start.x),
    y: free.y + (p.x * sin + p.y * cos) - (start.x * sin + start.y * cos),
    headingDeg: norm(p.headingDeg + rot),
    gender: p.gender,
  })
  // translate so start port lands exactly on free port:
  const rsx = start.x * cos - start.y * sin
  const rsy = start.x * sin + start.y * cos
  const tf2 = (p) => ({
    x: free.x + (p.x * cos - p.y * sin) - rsx,
    y: free.y + (p.x * sin + p.y * cos) - rsy,
    headingDeg: norm(p.headingDeg + rot),
    gender: p.gender,
    branch: p.branch, end: p.end,
  })
  void tf
  return shape.ports.map(tf2)
}
function chain(names, branchPick = () => 0) {
  let free = { x: 0, y: 0, headingDeg: 0, gender: 'male' }
  const startFree = { ...free }
  for (const [i, n] of names.entries()) {
    const shape = byName(n)
    if (!shape) throw new Error(`missing shape ${n}`)
    const placed = placeAtFree(shape, free)
    const b = branchPick(shape, i)
    const next = placed.find((p) => p.branch === b && p.end === 'end')
    // Gender fit at the joint we just made:
    const startPort = shape.ports.find((p) => p.branch === 0 && p.end === 'start')
    if (free.gender === startPort.gender) throw new Error(`gender clash at ${n}: ${free.gender} into ${startPort.gender}`)
    free = next
  }
  return { free, startFree }
}
const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y)
check('glued double curve: R202 inside + R242 outside, heads same way', (() => {
  const s = byName('Double curve glued R202+R242 45° left')
  if (!s) return false
  const ends = s.ports.filter((p) => p.end === 'end')
  const starts = s.ports.filter((p) => p.end === 'start')
  return starts.every((p) => p.gender === 'female') && ends.every((p) => p.gender === 'male') &&
    Math.abs(dist(ends[0], ends[1]) - 40) < 0.6 && Math.abs(dist(starts[0], starts[1]) - 40) < 0.6
})())

console.log('== Layout closures (pieces must fit together) ==')
try {
  const circle = chain(Array(8).fill('Curve R202 45° left MF'))
  check('8x E curves (R202 45°) close a full circle', dist(circle.free, circle.startFree) < 1.5 && angDiff(circle.free.headingDeg, 0) < 1,
    `gap ${dist(circle.free, circle.startFree).toFixed(2)} mm heading ${circle.free.headingDeg}`)
} catch (e) { check('8x E curves close', false, e.message) }

try {
  const C = 'Curve R202 45° left MF'
  const oval = chain(['Straight 216 mm MF', C, C, C, C, 'Straight 216 mm MF', C, C, C, C])
  check('oval (2x D straights + 8x E curves) closes', dist(oval.free, oval.startFree) < 1.5 && angDiff(oval.free.headingDeg, 0) < 1,
    `gap ${dist(oval.free, oval.startFree).toFixed(2)} heading ${oval.free.headingDeg}`)
} catch (e) { check('oval closes', false, e.message) }

try {
  const loop = chain(['Straight 144 mm MF', 'Curve R110 45° right MF', 'Curve R110 45° right MF',
    'Curve R110 45° right MF', 'Curve R110 45° right MF', 'Straight 144 mm MF',
    'Curve R110 45° right MF', 'Curve R110 45° right MF', 'Curve R110 45° right MF', 'Curve R110 45° right MF'])
  check('loop with 2 straights + 8 short curves closes', dist(loop.free, loop.startFree) < 2 && angDiff(loop.free.headingDeg, 0) < 1.5,
    `gap ${dist(loop.free, loop.startFree).toFixed(2)}`)
} catch (e) { check('short-curve loop closes', false, e.message) }

console.log('== Switch / crossing geometry ==')
const par = TRACK_SHAPES.find((s) => s.name === 'Parallel switch 144 mm left R202')
const parEnd = par.ports.find((p) => p.branch === 1 && p.end === 'end')
check('parallel switch settles exactly 46 mm sideways, heading straight', Math.abs(Math.abs(parEnd.y) - 46) < 0.6 && angDiff(parEnd.headingDeg, 0) < 0.6,
  `y=${parEnd.y.toFixed(2)} heading=${parEnd.headingDeg}`)
const cross = byName('Crossing 90° arms 144 mm')
check('crossing has 4 ports at 90°', cross.ports.length === 4 && angDiff(cross.ports[3].headingDeg, cross.ports[1].headingDeg) === 90)
const rampUp = TRACK_SHAPES.find((s) => s.name === 'Ramp 216 mm up 64 mm')
check('ramp rises exactly 64 mm (BRIO bridge height)', Boolean(rampUp) && Math.abs(walkBranch(rampUp.branches[0]).z - 64) < 0.01)
const rampDown = TRACK_SHAPES.find((s) => s.name === 'Ramp 216 mm down 64 mm')
check('up + down ramps net zero height', Boolean(rampDown) && Math.abs(walkBranch(rampUp.branches[0]).z + walkBranch(rampDown.branches[0]).z) < 0.01)
const curve = byName('Curve R202 45° left MF')
const cEnd = curve.ports.find((p) => p.end === 'end')
check('R202 45° left ends at heading 45°', angDiff(cEnd.headingDeg, 45) < 0.6, `got ${cEnd.headingDeg}`)
check('R202 45° chord lands on radius', Math.abs(Math.hypot(cEnd.x, cEnd.y) - 2 * 202 * Math.sin(22.5 * D2R)) < 1.2,
  `got ${Math.hypot(cEnd.x, cEnd.y).toFixed(1)}`)

console.log('== Bridge supporter (exact user spec) ==')
check('supporter exactly 2.5 in tall (63.5 mm incl. ridges)', Math.abs(BRIDGE_SUPPORTER.heightMm - 2.5 * 25.4) < 0.001)
check('supporter exactly 0.75 in thick (19.05 mm)', Math.abs(BRIDGE_SUPPORTER.thicknessMm - 0.75 * 25.4) < 0.001)
check('supporter exactly 2 in wide (50.8 mm)', Math.abs(BRIDGE_SUPPORTER.widthMm - 2 * 25.4) < 0.001)
check('ridges ~0.3 cm tall (3 mm)', BRIDGE_SUPPORTER.ridgeHeightMm === 3)
check('track underside insets ~0.2 cm deep (2 mm)', TRACK_PROFILE.undersideInsetDepthMm === 2)
check('ridges locate at groove centers 26 mm', BRIDGE_SUPPORTER.ridgeCentersMm === TRACK_PROFILE.grooveCentersMm)
check('valley (40.8 mm) vs track (40 mm): 0.8 mm flat play total', Math.abs(BRIDGE_SUPPORTER.valleyWidthMm - TRACK_PROFILE.widthMm - FIT.flatClearanceTotalMm) < 0.001)
check('ridges (5.2 mm) in 6 mm insets: 0.8 mm flat play total', Math.abs(6 - BRIDGE_SUPPORTER.ridgeWidthMm - FIT.flatClearanceTotalMm) < 0.001)
console.log('== Subtle fit: 0.3-1 mm total, head/neck least, flat most ==')
const inRange = (v) => v >= 0.3 && v <= 1
check('head play 0.7 total (11.9 pocket - 11.2 head)', Math.abs(FIT.socketPocketWidthMm - FIT.pegHeadDiameterMm - FIT.headClearanceTotalMm) < 0.001 && inRange(FIT.headClearanceTotalMm))
check('neck play 0.5 total (7.3 throat - 6.8 neck)', Math.abs(FIT.socketThroatWidthMm - FIT.pegNeckDiameterMm - FIT.neckClearanceTotalMm) < 0.001 && inRange(FIT.neckClearanceTotalMm))
check('flat play 0.8 total is the most, head/neck less', FIT.flatClearanceTotalMm > FIT.headClearanceTotalMm && FIT.headClearanceTotalMm > FIT.neckClearanceTotalMm && inRange(FIT.flatClearanceTotalMm))
check('socket depth = peg reach 15.1 + 0.8 flat axial play', Math.abs(FIT.socketDepthMm - (7 + 2.5 + FIT.pegHeadDiameterMm / 2) - FIT.flatClearanceTotalMm) < 0.001)
check('a supporter shape exists in the library', TRACK_SHAPES.some((s) => s.supporter))

console.log(`\n${pass} passed, ${failures.length} failed`)
if (failures.length) { console.error('FAILURES:', failures.join('; ')); process.exit(1) }
