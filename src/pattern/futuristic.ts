import { mulberry32, rngRange } from '../wood/rng'

/** Futuristic PETG color pattern: PETG Black background, PETG Green + PETG
 *  White tech/circuit pattern. COLOR ONLY — this canvas is never used as a
 *  bump map; the printed surface stays perfectly flat. Seeded, so
 *  Regenerate produces a new pattern. */
export const FUTURISTIC_FILAMENTS = [
  { id: 'petg-black', name: 'PETG Black', hex: '#1A1A1A', role: 'background' },
  { id: 'petg-green', name: 'PETG Green', hex: '#22A355', role: 'main pattern' },
  { id: 'petg-white', name: 'PETG White', hex: '#F2F2F0', role: 'accents' },
] as const

export type PatternId =
  | 'futuristic' | 'camo' | 'geo-facets' | 'waves' | 'hex-grid' | 'pixel-mosaic'
  | 'terrazzo' | 'marble' | 'herringbone' | 'strata' | 'granite'

export interface PatternDef {
  id: PatternId
  name: string
  family: 'PETG' | 'PLA'
  blurb: string
}

/** PETG patterns use only Black/Blue/White/Green; PLA patterns use only
 *  Skin/Gold/YXPOLYER Brown/Earth Brown. Color first; the physical relief
 *  (flat/low/high) is chosen separately in the Inspector. */
export const PATTERNS: PatternDef[] = [
  { id: 'futuristic', name: 'Futuristic Circuit', family: 'PETG', blurb: 'Black background, green + white circuit traces, rings and nodes.' },
  { id: 'camo', name: 'Urban Camo', family: 'PETG', blurb: 'Organic camo blobs in green, blue and white over a black base.' },
  { id: 'geo-facets', name: 'Geo Facets', family: 'PETG', blurb: 'Low-poly triangle facets across all four PETG colors.' },
  { id: 'waves', name: 'Contour Waves', family: 'PETG', blurb: 'Flowing wavy contour bands in black, blue, white and green.' },
  { id: 'hex-grid', name: 'Hex Grid', family: 'PETG', blurb: 'Honeycomb hexagons filled and outlined in the four colors.' },
  { id: 'pixel-mosaic', name: 'Pixel Mosaic', family: 'PETG', blurb: 'Digital pixel blocks, mostly dark with green and white hits.' },
  { id: 'terrazzo', name: 'Terrazzo Stone', family: 'PLA', blurb: 'Stone chips of Gold and the two Browns scattered in a Skin base.' },
  { id: 'marble', name: 'Marble Vein', family: 'PLA', blurb: 'Wandering Gold and Brown veins over a soft Skin stone.' },
  { id: 'herringbone', name: 'Herringbone Weave', family: 'PLA', blurb: 'Woven herringbone blocks alternating Skin, Gold and the Browns.' },
  { id: 'strata', name: 'Desert Strata', family: 'PLA', blurb: 'Wavy sedimentary layers of Skin, Gold and Browns, lightly speckled.' },
  { id: 'granite', name: 'Granite Speckle', family: 'PLA', blurb: 'Dense granite speckle — Browns and Gold flecked through Skin.' },
]

const PLA = { skin: '#E7C2A2', gold: '#E3AC6E', brown: '#96604B', matte: '#965634' }

const PETG = { black: '#1A1A1A', blue: '#2563C9', white: '#F2F2F0', green: '#22A355' }

function pickWeighted(rng: () => number, colors: string[], weights: number[]): string {
  let total = 0
  for (const w of weights) total += w
  let r = rng() * total
  for (let i = 0; i < colors.length; i++) {
    r -= weights[i]
    if (r <= 0) return colors[i]
  }
  return colors[colors.length - 1]
}

export function generateFuturisticCanvas(seed: number, size = 1024): HTMLCanvasElement {
  const canvas = document.createElement('canvas')
  canvas.width = size
  canvas.height = size
  const ctx = canvas.getContext('2d')!
  const rng = mulberry32(seed ^ 0xf07a)
  const s = size / 1024
  const GREEN = '#22A355'
  const WHITE = '#F2F2F0'

  // Black PETG background with faint panel grid.
  ctx.fillStyle = '#161616'
  ctx.fillRect(0, 0, size, size)
  ctx.strokeStyle = 'rgba(242,242,240,0.05)'
  ctx.lineWidth = 1
  const grid = 64 * s
  for (let x = 0; x <= size; x += grid) { ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, size); ctx.stroke() }
  for (let y = 0; y <= size; y += grid) { ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(size, y); ctx.stroke() }

  // Circuit traces: seeded angular walks (0/45/90 degrees) with node dots.
  for (let t = 0; t < 26; t++) {
    let x = rng() * size
    let y = rng() * size
    let dir = Math.floor(rng() * 8) * (Math.PI / 4)
    ctx.beginPath()
    ctx.moveTo(x, y)
    const steps = 3 + Math.floor(rng() * 6)
    for (let i = 0; i < steps; i++) {
      const len = rngRange(rng, 40, 170) * s
      x += Math.cos(dir) * len
      y += Math.sin(dir) * len
      ctx.lineTo(x, y)
      dir += (Math.floor(rng() * 3) - 1) * (Math.PI / 4)
    }
    ctx.globalAlpha = 0.55 + rng() * 0.45
    ctx.strokeStyle = rng() > 0.3 ? GREEN : WHITE
    ctx.lineWidth = rngRange(rng, 2, 4.5) * s
    ctx.stroke()
    ctx.globalAlpha = 1
    ctx.beginPath()
    ctx.arc(x, y, rngRange(rng, 3, 6) * s, 0, Math.PI * 2)
    ctx.fillStyle = WHITE
    ctx.fill()
    ctx.beginPath()
    ctx.arc(x, y, rngRange(rng, 7, 10) * s, 0, Math.PI * 2)
    ctx.globalAlpha = 0.7
    ctx.strokeStyle = GREEN
    ctx.lineWidth = 1.6 * s
    ctx.stroke()
    ctx.globalAlpha = 1
  }

  // Concentric tech rings / arcs.
  for (let i = 0; i < 7; i++) {
    const cx = rng() * size
    const cy = rng() * size
    const rings = 2 + Math.floor(rng() * 3)
    for (let rI = 0; rI < rings; rI++) {
      const r = (18 + rI * rngRange(rng, 10, 22)) * s
      const start = rng() * Math.PI * 2
      ctx.beginPath()
      ctx.arc(cx, cy, r, start, start + rngRange(rng, 1.2, 5.2))
      ctx.globalAlpha = 0.5 + rng() * 0.5
      ctx.strokeStyle = rI % 2 ? WHITE : GREEN
      ctx.lineWidth = rngRange(rng, 1.6, 3.4) * s
      ctx.stroke()
    }
    ctx.globalAlpha = 1
    ctx.beginPath()
    ctx.arc(cx, cy, 2.6 * s, 0, Math.PI * 2)
    ctx.fillStyle = GREEN
    ctx.fill()
  }

  // Hexagon outlines.
  for (let i = 0; i < 9; i++) {
    const cx = rng() * size
    const cy = rng() * size
    const r = rngRange(rng, 14, 44) * s
    const rot = rng() * Math.PI
    ctx.beginPath()
    for (let k = 0; k <= 6; k++) {
      const a = rot + (k / 6) * Math.PI * 2
      const x = cx + Math.cos(a) * r
      const y = cy + Math.sin(a) * r
      if (k === 0) ctx.moveTo(x, y)
      else ctx.lineTo(x, y)
    }
    ctx.globalAlpha = 0.35 + rng() * 0.4
    ctx.strokeStyle = rng() > 0.5 ? GREEN : WHITE
    ctx.lineWidth = 1.8 * s
    ctx.stroke()
  }
  ctx.globalAlpha = 1

  // Dot-matrix clusters (white) and diagonal hatch bands (green).
  for (let c = 0; c < 6; c++) {
    const ox = rng() * size
    const oy = rng() * size
    const cols = 4 + Math.floor(rng() * 5)
    const rows = 3 + Math.floor(rng() * 4)
    ctx.fillStyle = WHITE
    for (let i = 0; i < cols; i++) {
      for (let j = 0; j < rows; j++) {
        ctx.globalAlpha = 0.25 + rng() * 0.65
        ctx.beginPath()
        ctx.arc(ox + i * 13 * s, oy + j * 13 * s, 2.1 * s, 0, Math.PI * 2)
        ctx.fill()
      }
    }
  }
  ctx.globalAlpha = 1
  for (let b = 0; b < 5; b++) {
    const y0 = rng() * size
    ctx.strokeStyle = GREEN
    ctx.lineWidth = 2 * s
    for (let i = 0; i < 9; i++) {
      ctx.globalAlpha = 0.16 + rng() * 0.25
      ctx.beginPath()
      ctx.moveTo(i * 130 * s, y0 + i * 16 * s)
      ctx.lineTo(i * 130 * s + 52 * s, y0 + i * 16 * s - 30 * s)
      ctx.stroke()
    }
  }
  ctx.globalAlpha = 1

  // Chevron accents.
  for (let i = 0; i < 8; i++) {
    const x = rng() * size
    const y = rng() * size
    const w = rngRange(rng, 16, 34) * s
    ctx.beginPath()
    ctx.moveTo(x, y)
    ctx.lineTo(x + w * 0.6, y + w * 0.5)
    ctx.lineTo(x, y + w)
    ctx.globalAlpha = 0.6 + rng() * 0.4
    ctx.strokeStyle = WHITE
    ctx.lineWidth = 3 * s
    ctx.stroke()
  }
  ctx.globalAlpha = 1
  return canvas
}

function makeCanvas(size: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const canvas = document.createElement('canvas')
  canvas.width = size
  canvas.height = size
  return [canvas, canvas.getContext('2d')!]
}

function generateCamo(seed: number, size: number): HTMLCanvasElement {
  const [canvas, ctx] = makeCanvas(size)
  const rng = mulberry32(seed ^ 0xca40)
  const s = size / 1024
  ctx.fillStyle = PETG.black
  ctx.fillRect(0, 0, size, size)
  // Elongated irregular blobs: a chain of overlapping ellipses walked in one
  // direction, so shapes read as camo, not polka dots.
  const blob = (hex: string, count: number, rMin: number, rMax: number) => {
    ctx.fillStyle = hex
    for (let i = 0; i < count; i++) {
      let x = rng() * size
      let y = rng() * size
      const dir = rng() * Math.PI * 2
      const lobes = 5 + Math.floor(rng() * 5)
      ctx.beginPath()
      for (let l = 0; l < lobes; l++) {
        const r = rngRange(rng, rMin, rMax) * s
        ctx.moveTo(x + r, y)
        ctx.arc(x, y, r, 0, Math.PI * 2)
        x += Math.cos(dir) * r * 1.1
        y += Math.sin(dir) * r * 0.7
      }
      ctx.globalAlpha = 0.92 + rng() * 0.08
      ctx.fill()
    }
  }
  blob(PETG.green, 64, 10, 30)
  blob(PETG.black, 58, 9, 27)
  blob(PETG.blue, 46, 8, 23)
  blob(PETG.white, 13, 5, 12)
  ctx.globalAlpha = 1
  return canvas
}

function generateFacets(seed: number, size: number): HTMLCanvasElement {
  const [canvas, ctx] = makeCanvas(size)
  const rng = mulberry32(seed ^ 0xface)
  const colors = [PETG.black, PETG.blue, PETG.green, PETG.white]
  const weights = [34, 30, 22, 14]
  const n = 9
  const cell = size / n
  const pts: { x: number; y: number }[][] = []
  for (let j = 0; j <= n; j++) {
    pts.push([])
    for (let i = 0; i <= n; i++) {
      const jx = i === 0 || i === n ? i * cell : i * cell + (rng() - 0.5) * cell * 0.85
      const jy = j === 0 || j === n ? j * cell : j * cell + (rng() - 0.5) * cell * 0.85
      pts[j].push({ x: jx, y: jy })
    }
  }
  const tri = (a: { x: number; y: number }, b: { x: number; y: number }, c: { x: number; y: number }) => {
    ctx.beginPath()
    ctx.moveTo(a.x, a.y)
    ctx.lineTo(b.x, b.y)
    ctx.lineTo(c.x, c.y)
    ctx.closePath()
    ctx.fillStyle = pickWeighted(rng, colors, weights)
    ctx.globalAlpha = 0.82 + rng() * 0.18
    ctx.fill()
    ctx.globalAlpha = 0.25
    ctx.strokeStyle = PETG.black
    ctx.lineWidth = 1
    ctx.stroke()
    ctx.globalAlpha = 1
  }
  for (let j = 0; j < n; j++) {
    for (let i = 0; i < n; i++) {
      const p00 = pts[j][i]
      const p10 = pts[j][i + 1]
      const p01 = pts[j + 1][i]
      const p11 = pts[j + 1][i + 1]
      if (rng() > 0.5) { tri(p00, p10, p11); tri(p00, p11, p01) } else { tri(p00, p10, p01); tri(p10, p11, p01) }
    }
  }
  return canvas
}

function generateWaves(seed: number, size: number): HTMLCanvasElement {
  const [canvas, ctx] = makeCanvas(size)
  const rng = mulberry32(seed ^ 0x9a7e)
  const s = size / 1024
  ctx.fillStyle = PETG.black
  ctx.fillRect(0, 0, size, size)
  const colors = [PETG.green, PETG.blue, PETG.white, PETG.black, PETG.blue, PETG.green]
  let y = -20 * s
  let band = 0
  while (y < size + 20 * s) {
    const h = rngRange(rng, 20, 52) * s
    const amp = rngRange(rng, 18, 42) * s
    const freq = rngRange(rng, 0.004, 0.009)
    const phase = rng() * Math.PI * 2
    ctx.beginPath()
    ctx.moveTo(0, y)
    for (let x = 0; x <= size; x += 16 * s) ctx.lineTo(x, y + Math.sin(x * freq + phase) * amp)
    for (let x = size; x >= 0; x -= 16 * s) ctx.lineTo(x, y + h + Math.sin(x * freq + phase) * amp)
    ctx.closePath()
    ctx.fillStyle = colors[band % colors.length]
    ctx.globalAlpha = 0.9
    ctx.fill()
    y += h * rngRange(rng, 0.82, 1)
    band++
  }
  ctx.globalAlpha = 1
  return canvas
}

function generateHexGrid(seed: number, size: number): HTMLCanvasElement {
  const [canvas, ctx] = makeCanvas(size)
  const rng = mulberry32(seed ^ 0x4e66)
  const s = size / 1024
  ctx.fillStyle = PETG.black
  ctx.fillRect(0, 0, size, size)
  const colors = [PETG.black, PETG.blue, PETG.green, PETG.white]
  const weights = [38, 27, 24, 11]
  const r = 44 * s
  const w = Math.sqrt(3) * r
  const hexPath = (cx: number, cy: number, rr: number) => {
    ctx.beginPath()
    for (let k = 0; k <= 6; k++) {
      const a = (Math.PI / 3) * k + Math.PI / 6
      const x = cx + Math.cos(a) * rr
      const y = cy + Math.sin(a) * rr
      if (k === 0) ctx.moveTo(x, y)
      else ctx.lineTo(x, y)
    }
    ctx.closePath()
  }
  let row = 0
  for (let cy = 0; cy < size + r; cy += r * 1.5, row++) {
    for (let cx = row % 2 ? w / 2 : 0; cx < size + w; cx += w) {
      hexPath(cx, cy, r - 2 * s)
      if (rng() > 0.22) {
        ctx.fillStyle = pickWeighted(rng, colors, weights)
        ctx.globalAlpha = 0.9
        ctx.fill()
      }
      ctx.globalAlpha = 0.8
      ctx.strokeStyle = rng() > 0.6 ? PETG.green : PETG.white
      ctx.lineWidth = 1.6 * s
      ctx.stroke()
      if (rng() > 0.82) {
        ctx.beginPath()
        ctx.arc(cx, cy, 3.4 * s, 0, Math.PI * 2)
        ctx.fillStyle = PETG.white
        ctx.globalAlpha = 1
        ctx.fill()
      }
    }
  }
  ctx.globalAlpha = 1
  return canvas
}

function generatePixels(seed: number, size: number): HTMLCanvasElement {
  const [canvas, ctx] = makeCanvas(size)
  const rng = mulberry32(seed ^ 0x91e1)
  ctx.fillStyle = PETG.black
  ctx.fillRect(0, 0, size, size)
  const colors = [PETG.black, PETG.blue, PETG.green, PETG.white, PETG.black]
  const weights = [36, 22, 18, 17, 7]
  const n = 30
  const cell = size / n
  for (let j = 0; j < n; j++) {
    for (let i = 0; i < n; i++) {
      ctx.fillStyle = pickWeighted(rng, colors, weights)
      ctx.globalAlpha = 0.75 + rng() * 0.25
      ctx.fillRect(i * cell + 1, j * cell + 1, cell - 2, cell - 2)
    }
  }
  // A few larger 2x2 accent blocks.
  for (let b = 0; b < 14; b++) {
    const i = Math.floor(rng() * (n - 1))
    const j = Math.floor(rng() * (n - 1))
    ctx.fillStyle = rng() > 0.45 ? PETG.green : PETG.white
    ctx.globalAlpha = 0.95
    ctx.fillRect(i * cell + 1, j * cell + 1, cell * 2 - 2, cell * 2 - 2)
  }
  ctx.globalAlpha = 1
  return canvas
}

function generateTerrazzo(seed: number, size: number): HTMLCanvasElement {
  const [canvas, ctx] = makeCanvas(size)
  const rng = mulberry32(seed ^ 0x7e22)
  const s = size / 1024
  ctx.fillStyle = PLA.skin
  ctx.fillRect(0, 0, size, size)
  const colors = [PLA.gold, PLA.brown, PLA.matte, PLA.skin]
  const weights = [34, 26, 24, 16]
  for (let i = 0; i < 560; i++) {
    const cx = rng() * size
    const cy = rng() * size
    const r = rngRange(rng, 3, 20) * s
    const pts = 3 + Math.floor(rng() * 4)
    const rot = rng() * Math.PI * 2
    ctx.beginPath()
    for (let k = 0; k < pts; k++) {
      const a = rot + (k / pts) * Math.PI * 2
      const rr = r * (0.55 + rng() * 0.6)
      const x = cx + Math.cos(a) * rr
      const y = cy + Math.sin(a) * rr
      if (k === 0) ctx.moveTo(x, y)
      else ctx.lineTo(x, y)
    }
    ctx.closePath()
    ctx.fillStyle = pickWeighted(rng, colors, weights)
    ctx.globalAlpha = 0.75 + rng() * 0.25
    ctx.fill()
  }
  for (let i = 0; i < 500; i++) {
    ctx.fillStyle = pickWeighted(rng, colors, weights)
    ctx.globalAlpha = 0.5 + rng() * 0.5
    ctx.fillRect(rng() * size, rng() * size, rngRange(rng, 1.5, 4) * s, rngRange(rng, 1.5, 4) * s)
  }
  ctx.globalAlpha = 1
  return canvas
}

function generateMarble(seed: number, size: number): HTMLCanvasElement {
  const [canvas, ctx] = makeCanvas(size)
  const rng = mulberry32(seed ^ 0x4a2b)
  const s = size / 1024
  ctx.fillStyle = PLA.skin
  ctx.fillRect(0, 0, size, size)
  for (let i = 0; i < 8; i++) {
    const x = rng() * size
    const y = rng() * size
    const r = rngRange(rng, 140, 360) * s
    const g = ctx.createRadialGradient(x, y, 0, x, y, r)
    g.addColorStop(0, rng() > 0.5 ? 'rgba(227,172,110,0.20)' : 'rgba(255,244,228,0.22)')
    g.addColorStop(1, 'rgba(0,0,0,0)')
    ctx.fillStyle = g
    ctx.fillRect(x - r, y - r, r * 2, r * 2)
  }
  // Wandering veins: smoothed random walks with occasional branches.
  const vein = (hex: string, width: number, alpha: number) => {
    let x = rng() * size
    let y = -10
    let vx = (rng() - 0.5) * 34 * s
    ctx.beginPath()
    ctx.moveTo(x, y)
    while (y < size + 10) {
      vx += (rng() - 0.5) * 7 * s
      vx *= 0.92
      if (vx > 30 * s) vx = 30 * s
      if (vx < -30 * s) vx = -30 * s
      x += vx
      y += rngRange(rng, 14, 30) * s
      ctx.lineTo(x, y)
      if (rng() > 0.93) {
        const bx = x
        const by = y
        ctx.moveTo(bx, by)
        ctx.lineTo(bx + (rng() - 0.5) * 120 * s, by + rngRange(rng, 20, 70) * s)
        ctx.moveTo(x, y)
      }
    }
    ctx.globalAlpha = alpha
    ctx.strokeStyle = hex
    ctx.lineWidth = width
    ctx.stroke()
    ctx.globalAlpha = 1
  }
  for (let i = 0; i < 13; i++) vein(PLA.gold, rngRange(rng, 2.4, 6) * s, 0.55)
  for (let i = 0; i < 11; i++) vein(PLA.brown, rngRange(rng, 1.2, 3.6) * s, 0.5)
  for (let i = 0; i < 9; i++) vein(PLA.matte, rngRange(rng, 1, 2.6) * s, 0.45)
  return canvas
}

function generateHerringbone(seed: number, size: number): HTMLCanvasElement {
  const [canvas, ctx] = makeCanvas(size)
  const rng = mulberry32(seed ^ 0x4e22)
  const s = size / 1024
  ctx.fillStyle = PLA.matte
  ctx.fillRect(0, 0, size, size)
  const colors = [PLA.skin, PLA.gold, PLA.brown, PLA.gold, PLA.skin, PLA.matte]
  const L = 118 * s
  const W = 34 * s
  const stepX = L * 0.72
  const stepY = W * 1.42
  let rowIdx = 0
  for (let y = -L; y < size + L; y += stepY, rowIdx++) {
    for (let x = -L; x < size + L; x += stepX) {
      const flip = (Math.round(x / stepX) + rowIdx) % 2 === 0
      ctx.save()
      ctx.translate(x + (flip ? 0 : stepX * 0.36), y)
      ctx.rotate(flip ? Math.PI / 4 : -Math.PI / 4)
      ctx.fillStyle = colors[Math.floor(rng() * colors.length)]
      ctx.globalAlpha = 0.94
      ctx.fillRect(-L / 2, -W / 2, L, W)
      ctx.globalAlpha = 0.35
      ctx.strokeStyle = PLA.matte
      ctx.lineWidth = 1.6 * s
      ctx.strokeRect(-L / 2, -W / 2, L, W)
      ctx.restore()
    }
  }
  ctx.globalAlpha = 1
  return canvas
}

function generateStrata(seed: number, size: number): HTMLCanvasElement {
  const [canvas, ctx] = makeCanvas(size)
  const rng = mulberry32(seed ^ 0x57a7)
  const s = size / 1024
  ctx.fillStyle = PLA.skin
  ctx.fillRect(0, 0, size, size)
  const colors = [PLA.gold, PLA.skin, PLA.brown, PLA.gold, PLA.matte, PLA.skin]
  let y = -20 * s
  let band = 0
  while (y < size + 20 * s) {
    const h = rngRange(rng, 26, 70) * s
    const amp = rngRange(rng, 6, 18) * s
    const freq = rngRange(rng, 0.003, 0.007)
    const phase = rng() * Math.PI * 2
    ctx.beginPath()
    ctx.moveTo(0, y)
    for (let x = 0; x <= size; x += 16 * s) ctx.lineTo(x, y + Math.sin(x * freq + phase) * amp)
    for (let x = size; x >= 0; x -= 16 * s) ctx.lineTo(x, y + h + Math.sin(x * freq + phase) * amp)
    ctx.closePath()
    ctx.fillStyle = colors[band % colors.length]
    ctx.globalAlpha = 0.92
    ctx.fill()
    y += h
    band++
  }
  ctx.globalAlpha = 1
  for (let i = 0; i < 2600; i++) {
    ctx.fillStyle = rng() > 0.5 ? PLA.matte : PLA.brown
    ctx.globalAlpha = 0.12 + rng() * 0.3
    ctx.fillRect(rng() * size, rng() * size, rngRange(rng, 1, 3) * s, rngRange(rng, 1, 3) * s)
  }
  ctx.globalAlpha = 1
  return canvas
}

function generateGranite(seed: number, size: number): HTMLCanvasElement {
  const [canvas, ctx] = makeCanvas(size)
  const rng = mulberry32(seed ^ 0x62a1)
  const s = size / 1024
  ctx.fillStyle = PLA.skin
  ctx.fillRect(0, 0, size, size)
  const colors = [PLA.brown, PLA.matte, PLA.gold, PLA.skin]
  const weights = [32, 30, 24, 14]
  for (let i = 0; i < 17000; i++) {
    ctx.fillStyle = pickWeighted(rng, colors, weights)
    ctx.globalAlpha = 0.35 + rng() * 0.6
    const r = rngRange(rng, 0.7, 2.2) * s
    ctx.beginPath()
    ctx.arc(rng() * size, rng() * size, r, 0, Math.PI * 2)
    ctx.fill()
  }
  for (let i = 0; i < 90; i++) {
    ctx.fillStyle = pickWeighted(rng, colors, weights)
    ctx.globalAlpha = 0.7 + rng() * 0.3
    const r = rngRange(rng, 2, 4) * s
    ctx.beginPath()
    ctx.arc(rng() * size, rng() * size, r, 0, Math.PI * 2)
    ctx.fill()
  }
  ctx.globalAlpha = 1
  return canvas
}

/** Dispatch: any pattern id -> its color canvas. Surface relief is separate. */
export function generatePatternCanvas(patternId: PatternId, seed: number, size = 1024): HTMLCanvasElement {
  switch (patternId) {
    case 'camo': return generateCamo(seed, size)
    case 'geo-facets': return generateFacets(seed, size)
    case 'waves': return generateWaves(seed, size)
    case 'hex-grid': return generateHexGrid(seed, size)
    case 'pixel-mosaic': return generatePixels(seed, size)
    case 'terrazzo': return generateTerrazzo(seed, size)
    case 'marble': return generateMarble(seed, size)
    case 'herringbone': return generateHerringbone(seed, size)
    case 'strata': return generateStrata(seed, size)
    case 'granite': return generateGranite(seed, size)
    case 'futuristic':
    default: return generateFuturisticCanvas(seed, size)
  }
}
