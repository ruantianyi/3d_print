import type { FaceKind, TextureMode, WoodRecipe } from '../types'
import { filamentById } from '../printer'
import { mulberry32, rngPickWeighted, rngRange } from './rng'

export interface WoodCanvasOptions {
  size: number
  face: FaceKind
  mode: TextureMode
  /** Grain density multiplier (1 = recipe default). Higher = more bands,
   *  closer together, more pores — a denser-looking piece of wood. */
  density?: number
}

export interface WoodMaps {
  /** Full color pattern — IDENTICAL variation in full/simple/none modes. */
  color: HTMLCanvasElement
  /** Surface relief: full = grain + tiny pores in the less dense wood,
   *  simple = gentle unevenness only (no pores), none = null (dead flat). */
  bump: HTMLCanvasElement | null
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

interface Pt { x: number; y: number }
interface Band {
  pts: Pt[]
  widths: number[]
  hex: string
  alpha: number
}
interface Zone {
  pts: Pt[]
  width: number
}
interface Layout {
  bands: Band[]
  zones: Zone[]
  knots: { x: number; y: number; rx: number }[]
  pores: { x: number; y: number; len: number }[]
  rings: { r: number; phase: number; hex: string; light: boolean }[]
  center: Pt
  maxR: number
}

/** One deterministic natural-grain layout per (recipe, seed). Bands wander with
 *  layered sine curves plus a smoothed random walk, pinch and swell along their
 *  length, and bow around knots (cathedral figure). The pale zones between the
 *  dark latewood bands are the less dense earlywood — that is where pores live. */
function buildLayout(recipe: WoodRecipe, seed: number, size: number, face: FaceKind, density = 1): Layout {
  const rng = mulberry32(seed)
  const dens = Math.max(0.35, Math.min(2.6, density))
  const scale = size / 1024
  const baseCh = baseChannel(recipe)
  const nonBase = recipe.channels.filter((c) => c !== baseCh && c.coverage > 0)
  const bandPool = nonBase.length > 0 ? nonBase : recipe.channels
  const bandHexes = bandPool.map((c) => filamentById(c.filamentId).hex)
  const bandWeights = bandPool.map((c) => c.coverage)
  const layout: Layout = {
    bands: [], zones: [], knots: [], pores: [], rings: [],
    center: { x: size / 2, y: size / 2 }, maxR: size,
  }

  if (face === 'end') {
    const cx = size * (0.3 + rng() * 0.4)
    const cy = size * (0.3 + rng() * 0.4)
    layout.center = { x: cx, y: cy }
    layout.maxR = Math.sqrt(Math.max(cx, size - cx) ** 2 + Math.max(cy, size - cy) ** 2) + 30 * scale
    let r = rngRange(rng, 10, 26) * scale
    let i = 0
    while (r < layout.maxR) {
      layout.rings.push({
        r,
        phase: rng() * Math.PI * 2,
        hex: bandHexes[i % bandHexes.length],
        light: i % 2 === 0,
      })
      r += (rngRange(rng, 9, 30) * scale * (0.7 + rng() * 0.7)) / dens
      i++
    }
    for (let k = 0; k < recipe.knots; k++) {
      layout.knots.push({ x: rng() * size, y: rng() * size, rx: rngRange(rng, 10, 30) * scale })
    }
    return layout
  }

  // SIDE: knot positions first so bands can bow around them.
  for (let k = 0; k < recipe.knots; k++) {
    layout.knots.push({ x: rng() * size, y: rng() * size, rx: rngRange(rng, 14, 34) * scale })
  }
  const step = Math.max(6, 14 * scale)
  const xs: number[] = []
  for (let x = 0; x <= size; x += step) xs.push(x)
  if (xs[xs.length - 1] < size) xs.push(size)

  const bandPath = (y0: number): { pts: Pt[]; widths: number[] } => {
    const f1 = rngRange(rng, 0.002, 0.005)
    const f2 = rngRange(rng, 0.008, 0.02)
    const p1 = rng() * Math.PI * 2
    const p2 = rng() * Math.PI * 2
    // Strong wander: real grain never runs in near-straight lines. Big slow
    // waves, a looser random walk, a per-band drift slope, and a cathedral
    // arc bowing the band across the board (growth-ring curvature).
    // Low-wander recipes (Strata Oak) scale all of this down: wide gentle
    // strata that keep one dominant color for dozens of printed layers.
    const wnd = recipe.wander ?? 1
    const a1 = rngRange(rng, 10, 28) * scale * wnd
    const a2 = rngRange(rng, 3, 9) * scale * wnd
    const drift = rngRange(rng, -52, 52) * scale * wnd
    const arc = rngRange(rng, -70, 70) * scale * wnd
    const arc2 = rngRange(rng, -22, 22) * scale * wnd
    const arcP = rng() * Math.PI * 2
    const w0 = rngRange(rng, 5, 30) * scale
    const wf = rngRange(rng, 0.004, 0.012)
    const wp = rng() * Math.PI * 2
    const pinchX = rng() * size
    const pinchW = rngRange(rng, 60, 220) * scale
    let walk = 0
    const pts = xs.map((x) => {
      walk += (rng() - 0.5) * 5.2 * scale * wnd
      walk *= 0.935
      const t = x / size
      let y = y0 + Math.sin(x * f1 + p1) * a1 + Math.sin(x * f2 + p2) * a2 + walk
        + drift * (t - 0.5) + arc * Math.sin(Math.PI * t) + arc2 * Math.sin(Math.PI * 2 * t + arcP)
      for (const k of layout.knots) {
        const dx = (x - k.x) / (k.rx * 5)
        const bow = Math.exp(-dx * dx) * (y0 < k.y ? -1 : 1) * k.rx * 0.85
        y += bow * Math.max(0, 1 - Math.abs(y0 - k.y) / (k.rx * 7))
      }
      return { x, y }
    })
    const widths = xs.map((x) => {
      const taper = Math.exp(-(((x - pinchX) / pinchW) ** 2)) * 0.55
      return Math.max(1.2 * scale, w0 * (0.7 + 0.3 * Math.sin(x * wf + wp)) * (1 - taper))
    })
    return { pts, widths }
  }

  // Band centers: clustered random walk down the board — never evenly spaced.
  const centers: number[] = []
  let cy = rng() * size * 0.3
  while (cy < size * 1.05 && centers.length < recipe.grainBands * 2 * dens + 4) {
    centers.push(cy)
    cy += (rngRange(rng, 12, 64) * scale * (0.6 + rng() * 0.9)) / dens
  }
  const bandCount = Math.min(Math.max(2, Math.round(recipe.grainBands * dens)), centers.length)
  for (let i = 0; i < bandCount; i++) {
    const { pts, widths } = bandPath(centers[i])
    layout.bands.push({
      pts, widths,
      hex: rngPickWeighted(rng, bandHexes, bandWeights),
      alpha: Math.min(0.88, (0.16 + rng() * 0.34 * recipe.contrast) * (recipe.bandAlphaMul ?? 1)),
    })
  }
  // Less dense zones = pale earlywood gaps between consecutive bands.
  for (let i = 0; i + 1 < layout.bands.length; i++) {
    const a = layout.bands[i]
    const b = layout.bands[i + 1]
    const pts = a.pts.map((p, j) => ({ x: p.x, y: (p.y + b.pts[j].y) / 2 }))
    const gap = Math.abs(b.pts[Math.floor(b.pts.length / 2)].y - a.pts[Math.floor(a.pts.length / 2)].y)
    layout.zones.push({ pts, width: Math.max(4 * scale, gap * 0.55) })
  }
  // Tiny pores clustered inside the less dense zones (full texture only,
  // but generated here so color and bump line up exactly).
  const poreTarget = Math.round(recipe.poreLines * 3.2 * dens)
  let guard = 0
  while (layout.pores.length < poreTarget && layout.zones.length > 0 && guard++ < poreTarget * 30) {
    const zone = layout.zones[Math.floor(rng() * layout.zones.length)]
    const cx = rng() * size
    const spread = rngRange(rng, 20, 90) * scale
    const n = 3 + Math.floor(rng() * 7)
    for (let i = 0; i < n; i++) {
      const x = cx + (rng() - 0.5) * spread
      if (x < 0 || x > size) continue
      const t = Math.min(zone.pts.length - 1, Math.max(0, Math.round((x / size) * (zone.pts.length - 1))))
      const y = zone.pts[t].y + (rng() - 0.5) * zone.width * 0.7
      layout.pores.push({ x, y, len: rngRange(rng, 2, 9) * scale })
    }
  }
  return layout
}

function pathFromBand(band: Band, sign: 1 | -1): Pt[] {
  return band.pts.map((p, i) => ({ x: p.x, y: p.y + sign * (band.widths[i] / 2) }))
}

function paintColor(recipe: WoodRecipe, layout: Layout, size: number, face: FaceKind, withPores: boolean, seed: number): HTMLCanvasElement {
  const canvas = document.createElement('canvas')
  canvas.width = size
  canvas.height = size
  const ctx = canvas.getContext('2d')!
  const scale = size / 1024
  const rng = mulberry32(seed ^ 0x9e3779b9)
  const poreHex = filamentById(recipe.poreFilamentId).hex
  ctx.fillStyle = baseHex(recipe)
  ctx.fillRect(0, 0, size, size)

  if (face === 'end') {
    const { x: cx, y: cy } = layout.center
    for (const ring of layout.rings) {
      const steps = 84
      ctx.beginPath()
      for (let i = 0; i <= steps; i++) {
        const a = (i / steps) * Math.PI * 2
        const rr = ring.r + Math.sin(a * 3 + ring.phase) * 2.4 * scale + Math.sin(a * 8 + ring.phase * 1.7) * 1.2 * scale
        const x = cx + Math.cos(a) * rr
        const y = cy + Math.sin(a) * rr
        if (i === 0) ctx.moveTo(x, y)
        else ctx.lineTo(x, y)
      }
      ctx.closePath()
      ctx.globalAlpha = ring.light ? 0.14 : 0.3
      ctx.strokeStyle = ring.hex
      ctx.lineWidth = Math.max(1.4, (ring.light ? 3.4 : 2.2) * scale)
      ctx.stroke()
    }
    ctx.globalAlpha = 1
    if (withPores) {
      ctx.fillStyle = poreHex
      for (const ring of layout.rings) {
        if (!ring.light) continue
        const dots = Math.floor(ring.r * 0.55)
        for (let i = 0; i < dots; i++) {
          const a = rng() * Math.PI * 2
          const x = cx + Math.cos(a) * (ring.r + (rng() - 0.5) * 5 * scale)
          const y = cy + Math.sin(a) * (ring.r + (rng() - 0.5) * 5 * scale)
          if (x < 0 || x >= size || y < 0 || y >= size) continue
          ctx.globalAlpha = 0.3 + rng() * 0.4
          ctx.fillRect(x, y, Math.max(1, 1.6 * scale), Math.max(1, 1.6 * scale))
        }
      }
      ctx.globalAlpha = 1
    }
    return canvas
  }

  // Soft broad tonal patches (natural board-to-board variation).
  for (let i = 0; i < 9; i++) {
    const x = rng() * size
    const y = rng() * size
    const r = rngRange(rng, 120, 340) * scale
    const g = ctx.createRadialGradient(x, y, 0, x, y, r)
    const light = rng() > 0.5
    g.addColorStop(0, light ? 'rgba(255,240,215,0.10)' : 'rgba(70,40,20,0.10)')
    g.addColorStop(1, 'rgba(0,0,0,0)')
    ctx.fillStyle = g
    ctx.fillRect(x - r, y - r, r * 2, r * 2)
  }
  // Pale earlywood wash in the less dense zones.
  for (const zone of layout.zones) {
    ctx.beginPath()
    zone.pts.forEach((p, i) => (i === 0 ? ctx.moveTo(p.x, p.y - zone.width / 2) : ctx.lineTo(p.x, p.y - zone.width / 2)))
    for (let i = zone.pts.length - 1; i >= 0; i--) ctx.lineTo(zone.pts[i].x, zone.pts[i].y + zone.width / 2)
    ctx.closePath()
    ctx.globalAlpha = 0.07
    ctx.fillStyle = '#FFF3DC'
    ctx.fill()
  }
  ctx.globalAlpha = 1
  // Latewood bands with inner streaks.
  for (const band of layout.bands) {
    const top = pathFromBand(band, -1)
    const bottom = pathFromBand(band, 1)
    ctx.beginPath()
    ctx.moveTo(top[0].x, top[0].y)
    for (const p of top) ctx.lineTo(p.x, p.y)
    for (let i = bottom.length - 1; i >= 0; i--) ctx.lineTo(bottom[i].x, bottom[i].y)
    ctx.closePath()
    ctx.globalAlpha = band.alpha
    ctx.fillStyle = band.hex
    ctx.fill()
    for (let sLine = 0; sLine < 3; sLine++) {
      const off = (sLine - 1) * 0.28
      ctx.beginPath()
      band.pts.forEach((p, i) => {
        const y = p.y + band.widths[i] * off
        if (i === 0) ctx.moveTo(p.x, y)
        else ctx.lineTo(p.x, y)
      })
      ctx.globalAlpha = band.alpha * 0.55
      ctx.strokeStyle = band.hex
      ctx.lineWidth = Math.max(1, scale)
      ctx.stroke()
    }
  }
  ctx.globalAlpha = 1
  // Fine grain lines following the same wander.
  for (let i = 0; i < layout.bands.length * 2; i++) {
    const band = layout.bands[Math.floor(rng() * Math.max(1, layout.bands.length))]
    if (!band) break
    const off = rngRange(rng, -0.9, 0.9)
    ctx.beginPath()
    band.pts.forEach((p, j) => {
      const y = p.y + band.widths[j] * off + rngRange(rng, -6, 6) * scale
      if (j === 0) ctx.moveTo(p.x, y)
      else ctx.lineTo(p.x, y)
    })
    ctx.globalAlpha = 0.06 + rng() * 0.1
    ctx.strokeStyle = band.hex
    ctx.lineWidth = Math.max(1, scale)
    ctx.stroke()
  }
  ctx.globalAlpha = 1
  // Long broken pore lines along the grain (color-level pores, all modes keep
  // these: they are color, not the tiny surface holes of full texture).
  ctx.strokeStyle = poreHex
  const rngP = mulberry32(seed ^ 0x51ab)
  for (let i = 0; i < recipe.poreLines; i++) {
    const band = layout.bands.length ? layout.bands[Math.floor(rngP() * layout.bands.length)] : null
    const yBase = band ? band.pts[Math.floor(band.pts.length / 2)].y : rngP() * size
    const alpha = 0.3 + rngP() * 0.35
    ctx.globalAlpha = alpha
    ctx.lineWidth = Math.max(1, rngRange(rngP, 1, 2) * scale)
    let x = rngP() * 20 * scale
    while (x < size) {
      const seg = rngRange(rngP, 12, 64) * scale
      const gap = rngRange(rngP, 9, 42) * scale
      const xEnd = Math.min(size, x + seg)
      ctx.beginPath()
      ctx.moveTo(x, yBase + Math.sin(x * 0.01) * 3 * scale)
      ctx.lineTo(xEnd, yBase + Math.sin(xEnd * 0.01) * 3 * scale)
      ctx.stroke()
      x = xEnd + gap
    }
  }
  ctx.globalAlpha = 1
  // Knots: distorted concentric ellipses.
  for (const k of layout.knots) {
    const rings = 5
    for (let i = 0; i < rings; i++) {
      const rx = k.rx * (0.35 + (0.65 * (i + 1)) / rings)
      ctx.beginPath()
      ctx.ellipse(k.x, k.y, rx, rx * 0.46, 0.2, 0, Math.PI * 2)
      ctx.globalAlpha = 0.3
      ctx.strokeStyle = poreHex
      ctx.lineWidth = Math.max(1, scale)
      ctx.stroke()
    }
  }
  ctx.globalAlpha = 1
  // Medullary rays (oak's signature): short light flecks running ACROSS the
  // grain, catching light differently from the bands around them.
  for (let i = 0; i < 52; i++) {
    const x = rng() * size
    const y = rng() * size
    const len = rngRange(rng, 10, 42) * scale
    const wdt = rngRange(rng, 1.6, 4.4) * scale
    ctx.beginPath()
    ctx.ellipse(x, y, wdt / 2, len / 2, (rng() - 0.5) * 0.35, 0, Math.PI * 2)
    ctx.globalAlpha = 0.05 + rng() * 0.13
    ctx.fillStyle = rng() > 0.3 ? '#FFF3DC' : poreHex
    ctx.fill()
  }
  ctx.globalAlpha = 1
  // FULL ONLY: the actual tiny holes in the less dense wood, visible in color.
  if (withPores) {
    ctx.fillStyle = poreHex
    for (const pore of layout.pores) {
      ctx.globalAlpha = 0.35 + rng() * 0.4
      ctx.beginPath()
      ctx.ellipse(pore.x, pore.y, Math.max(0.7, pore.len / 2), Math.max(0.5, scale * 0.8), 0, 0, Math.PI * 2)
      ctx.fill()
    }
    ctx.globalAlpha = 1
  }
  return canvas
}

function paintBump(layout: Layout, size: number, face: FaceKind, mode: TextureMode): HTMLCanvasElement | null {
  if (mode === 'none') return null
  const canvas = document.createElement('canvas')
  canvas.width = size
  canvas.height = size
  const ctx = canvas.getContext('2d')!
  const scale = size / 1024
  ctx.fillStyle = '#808080'
  ctx.fillRect(0, 0, size, size)

  if (face === 'end') {
    const { x: cx, y: cy } = layout.center
    for (const ring of layout.rings) {
      const steps = 84
      ctx.beginPath()
      for (let i = 0; i <= steps; i++) {
        const a = (i / steps) * Math.PI * 2
        const rr = ring.r + Math.sin(a * 3 + ring.phase) * 2.4 * scale
        const x = cx + Math.cos(a) * rr
        const y = cy + Math.sin(a) * rr
        if (i === 0) ctx.moveTo(x, y)
        else ctx.lineTo(x, y)
      }
      ctx.closePath()
      if (mode === 'full') {
        ctx.globalAlpha = ring.light ? 0.35 : 0.2
        ctx.strokeStyle = ring.light ? '#5A5A5A' : '#6E6E6E'
      } else {
        ctx.globalAlpha = 0.1
        ctx.strokeStyle = ring.light ? '#8F8F8F' : '#767676'
      }
      ctx.lineWidth = Math.max(1.4, 2.4 * scale)
      ctx.stroke()
    }
    ctx.globalAlpha = 1
    return canvas
  }

  if (mode === 'full') {
    // Grain relief with REAL contrast (an audit found the old values were
    // only ±10 grey levels, invisible after mip filtering): latewood bands
    // sit proud (+50), earlywood sinks (-60), pores are near-black pits.
    for (const band of layout.bands) {
      ctx.beginPath()
      band.pts.forEach((p, i) => (i === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y)))
      ctx.globalAlpha = 0.85
      ctx.strokeStyle = '#B4B4B4'
      ctx.lineWidth = Math.max(2, band.widths[Math.floor(band.widths.length / 2)] * 0.7)
      ctx.stroke()
    }
    for (const zone of layout.zones) {
      ctx.beginPath()
      zone.pts.forEach((p, i) => (i === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y)))
      ctx.globalAlpha = 0.75
      ctx.strokeStyle = '#3F3F3F'
      ctx.lineWidth = Math.max(2, zone.width * 0.8)
      ctx.stroke()
    }
    ctx.globalAlpha = 1
    // The tiny holes themselves: dark recessed pits in the less dense zones.
    ctx.fillStyle = '#000000'
    for (const pore of layout.pores) {
      ctx.globalAlpha = 1
      ctx.beginPath()
      ctx.ellipse(pore.x, pore.y, Math.max(1.6 * scale, pore.len / 2), Math.max(1.3 * scale, scale * 1.2), 0, 0, Math.PI * 2)
      ctx.fill()
    }
    ctx.globalAlpha = 1
    return canvas
  }

  // SIMPLE: no holes at all — visible soft unevenness where the wood is
  // less dense (±20 grey levels of broad undulation along earlywood zones).
  for (const zone of layout.zones) {
    for (const [dy, alpha, shade] of [[-2, 0.35, '#9A9A9A'], [0, 0.5, '#5A5A5A'], [2, 0.35, '#9A9A9A']] as const) {
      ctx.beginPath()
      zone.pts.forEach((p, i) => (i === 0 ? ctx.moveTo(p.x, p.y + dy * scale) : ctx.lineTo(p.x, p.y + dy * scale)))
      ctx.globalAlpha = alpha
      ctx.strokeStyle = shade
      ctx.lineWidth = Math.max(2, zone.width * 0.9)
      ctx.stroke()
    }
  }
  ctx.globalAlpha = 1
  return canvas
}

export function generateWoodMaps(recipe: WoodRecipe, seed: number, opts: WoodCanvasOptions): WoodMaps {
  const { size, face, mode } = opts
  const layout = buildLayout(recipe, seed, size, face, opts.density ?? 1)
  // Same color variation in every mode; only Full adds the tiny color holes.
  const color = paintColor(recipe, layout, size, face, mode === 'full', seed)
  const bump = paintBump(layout, size, face, mode)
  return { color, bump }
}

export function generateWoodCanvas(recipe: WoodRecipe, seed: number, opts: WoodCanvasOptions): HTMLCanvasElement {
  return generateWoodMaps(recipe, seed, opts).color
}
