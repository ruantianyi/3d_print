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
