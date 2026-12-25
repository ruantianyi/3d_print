import type { FaceKind, TextureMode, WoodRecipe } from '../types'
import { filamentById } from '../printer'
import { mulberry32, rngPickWeighted, rngRange } from './rng'

export interface WoodCanvasOptions {
  size: number
  face: FaceKind
  mode: TextureMode
}

export function baseHex(recipe: WoodRecipe): string {
  let best = recipe.channels[0]
  for (const ch of recipe.channels) {
    if (ch.coverage > best.coverage) best = ch
  }
  return filamentById(best.filamentId).hex
}

function baseChannel(recipe: WoodRecipe) {
  let best = recipe.channels[0]
  for (const ch of recipe.channels) {
    if (ch.coverage > best.coverage) best = ch
  }
  return best
}

export function generateWoodCanvas(recipe: WoodRecipe, seed: number, opts: WoodCanvasOptions): HTMLCanvasElement {
  const { size, face, mode } = opts
  const canvas = document.createElement('canvas')
  canvas.width = size
  canvas.height = size
  const ctx = canvas.getContext('2d')!
  const base = baseHex(recipe)
  ctx.fillStyle = base
  ctx.fillRect(0, 0, size, size)
  if (mode === 'none') return canvas

  const rng = mulberry32(seed)
  const scale = size / 1024
  const poreHex = filamentById(recipe.poreFilamentId).hex
  const baseCh = baseChannel(recipe)
  const nonBase = recipe.channels.filter((c) => c !== baseCh && c.coverage > 0)
  const bandPool = nonBase.length > 0 ? nonBase : recipe.channels
  const bandHexes = bandPool.map((c) => filamentById(c.filamentId).hex)
  const bandWeights = bandPool.map((c) => c.coverage)

  if (face === 'end') {
    const cx = size * (0.3 + rng() * 0.4)
    const cy = size * (0.3 + rng() * 0.4)
    const maxR = Math.sqrt(Math.max(cx, size - cx) ** 2 + Math.max(cy, size - cy) ** 2) + 30 * scale
    let r = rngRange(rng, 10, 30) * scale
    let idx = 0
    while (r < maxR) {
      const color = bandHexes[idx % bandHexes.length]
      const phase = rng() * Math.PI * 2
      const wobble = 1.5 + rng() * 2.5
      ctx.beginPath()
      const steps = 72
      for (let i = 0; i <= steps; i++) {
        const a = (i / steps) * Math.PI * 2
        const rr = r + Math.sin(a * 3 + phase) * wobble * scale + Math.sin(a * 7 + phase * 1.7) * scale
        const x = cx + Math.cos(a) * rr
        const y = cy + Math.sin(a) * rr
        if (i === 0) ctx.moveTo(x, y)
        else ctx.lineTo(x, y)
      }
      ctx.closePath()
      ctx.globalAlpha = 0.25
      ctx.strokeStyle = color
      ctx.lineWidth = Math.max(1, 2 * scale)
      ctx.stroke()
      idx++
      r += rngRange(rng, 10, 30) * scale
    }
    ctx.globalAlpha = 1
    // Radial pore dots
    ctx.fillStyle = poreHex
    for (let i = 0; i < 200; i++) {
      const a = rng() * Math.PI * 2
      const rr = Math.sqrt(rng()) * maxR * 0.9
      const x = cx + Math.cos(a) * rr
      const y = cy + Math.sin(a) * rr
      if (x < 0 || x >= size || y < 0 || y >= size) continue
      ctx.globalAlpha = 0.35 + rng() * 0.35
      ctx.fillRect(x, y, Math.max(1, scale), Math.max(1, scale))
    }
    ctx.globalAlpha = 1
    return canvas
  }

  // SIDE face
  const bandsCount = mode === 'full' ? recipe.grainBands : Math.ceil(recipe.grainBands / 2)
  const step = Math.max(4, 16 * scale)

  for (let b = 0; b < bandsCount; b++) {
    const yCenter = rng() * size
    const height = rngRange(rng, 4, 40) * scale
    const color = rngPickWeighted(rng, bandHexes, bandWeights)
    const alpha = 0.18 + rng() * 0.35 * recipe.contrast
    const phase = rng() * Math.PI * 2
    let walk = 0
    const top: { x: number; y: number }[] = []
    const bottom: { x: number; y: number }[] = []
    for (let x = 0; x <= size; x += step) {
      walk += (rng() * 4 - 2) * scale
      walk *= 0.9
      const off = Math.sin(x * 0.01 + phase) * 3 * scale + walk
      top.push({ x, y: yCenter - height / 2 + off })
      bottom.push({ x, y: yCenter + height / 2 + off })
    }
    ctx.beginPath()
    ctx.moveTo(top[0].x, top[0].y)
    for (const p of top) ctx.lineTo(p.x, p.y)
    for (let i = bottom.length - 1; i >= 0; i--) ctx.lineTo(bottom[i].x, bottom[i].y)
    ctx.closePath()
    ctx.globalAlpha = alpha
    ctx.fillStyle = color
    ctx.fill()
  }
  ctx.globalAlpha = 1

  // Fine grain: 3x bands
  const fineCount = bandsCount * 3
  for (let i = 0; i < fineCount; i++) {
    const yCenter = rng() * size
    const color = rngPickWeighted(rng, bandHexes, bandWeights)
    const alpha = 0.08 + rng() * 0.12
    const phase = rng() * Math.PI * 2
    let walk = 0
    ctx.beginPath()
    for (let x = 0; x <= size; x += step) {
      walk += (rng() * 4 - 2) * scale
      walk *= 0.9
      const y = yCenter + Math.sin(x * 0.01 + phase) * 3 * scale + walk
      if (x === 0) ctx.moveTo(x, y)
      else ctx.lineTo(x, y)
    }
    ctx.globalAlpha = alpha
    ctx.strokeStyle = color
    ctx.lineWidth = Math.max(1, scale)
    ctx.stroke()
  }
  ctx.globalAlpha = 1

  // Pores: broken dashes
  const poreCount = mode === 'full' ? recipe.poreLines : Math.ceil(recipe.poreLines / 3)
  ctx.strokeStyle = poreHex
  for (let i = 0; i < poreCount; i++) {
    const yBase = rng() * size
    const phase = rng() * Math.PI * 2
    const alpha = 0.35 + rng() * 0.35
    const lw = rngRange(rng, 1, 2) * scale
    ctx.globalAlpha = alpha
    ctx.lineWidth = Math.max(1, lw)
    let x = rng() * 20 * scale
    while (x < size) {
      const seg = rngRange(rng, 10, 60) * scale
      const gap = rngRange(rng, 8, 40) * scale
      const xEnd = Math.min(size, x + seg)
      ctx.beginPath()
      const subStep = Math.max(4, 16 * scale)
      for (let sx = x; sx <= xEnd; sx += subStep) {
        const y = yBase + Math.sin(sx * 0.01 + phase) * 3 * scale
        if (sx === x) ctx.moveTo(sx, y)
        else ctx.lineTo(sx, y)
      }
      // ensure end point
      ctx.lineTo(xEnd, yBase + Math.sin(xEnd * 0.01 + phase) * 3 * scale)
      ctx.stroke()
      x = xEnd + gap
    }
  }
  ctx.globalAlpha = 1

  // Knots
  for (let k = 0; k < recipe.knots; k++) {
    const kx = rng() * size
    const ky = rng() * size
    const rings = 4 + Math.floor(rng() * 4)
    const baseRx = rngRange(rng, 6, 26) * scale
    for (let i = 0; i < rings; i++) {
      const rx = baseRx * (0.4 + (0.6 * (i + 1)) / rings) + i * 2 * scale
      const ry = rx * 0.45
      ctx.beginPath()
      ctx.ellipse(kx, ky, rx, ry, 0, 0, Math.PI * 2)
      ctx.globalAlpha = 0.3
      ctx.strokeStyle = poreHex
      ctx.lineWidth = Math.max(1, scale)
      ctx.stroke()
    }
  }
  ctx.globalAlpha = 1
  return canvas
}
