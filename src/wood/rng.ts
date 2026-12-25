export function mulberry32(seed: number): () => number {
  let a = seed | 0
  return function () {
    a = (a + 0x6d2b79f5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

export function rngRange(rng: () => number, min: number, max: number): number {
  return min + rng() * (max - min)
}

export function rngPickWeighted<T>(rng: () => number, items: T[], weights: number[]): T {
  const total = weights.reduce((sum, w) => sum + w, 0)
  if (items.length === 0) throw new Error('rngPickWeighted: no items')
  if (total <= 0) return items[0]
  let r = rng() * total
  for (let i = 0; i < items.length; i++) {
    r -= weights[i]
    if (r < 0) return items[i]
  }
  return items[items.length - 1]
}
