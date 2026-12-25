import type * as THREE from 'three'
import type { PrintSettings } from '../types'

interface Pt { x: number; y: number; z: number }
interface Tri { a: Pt; b: Pt; c: Pt }
interface Seg { x1: number; y1: number; x2: number; y2: number }

function readTriangles(geometry: THREE.BufferGeometry): Tri[] {
  const pos = geometry.getAttribute('position')
  if (!pos) return []
  const tris: Tri[] = []
  const index = geometry.getIndex()
  const pt = (i: number): Pt => ({ x: pos.getX(i), y: pos.getY(i), z: pos.getZ(i) })
  const push = (i0: number, i1: number, i2: number) => tris.push({ a: pt(i0), b: pt(i1), c: pt(i2) })
  if (index) {
    for (let i = 0; i + 2 < index.count; i += 3) push(index.getX(i), index.getX(i + 1), index.getX(i + 2))
  } else {
    for (let i = 0; i + 2 < pos.count; i += 3) push(i, i + 1, i + 2)
  }
  return tris
}

function sliceLayer(tris: Tri[], z: number): Seg[] {
  const segs: Seg[] = []
  const edges: Array<[Pt, Pt]> = []
  for (const t of tris) {
    edges.length = 0
    edges.push([t.a, t.b], [t.b, t.c], [t.c, t.a])
    const pts: Array<{ x: number; y: number }> = []
    for (const [p, q] of edges) {
      const dp = p.z - z
      const dq = q.z - z
      if ((dp < 0 && dq > 0) || (dp > 0 && dq < 0)) {
        const f = dp / (dp - dq)
        pts.push({ x: p.x + (q.x - p.x) * f, y: p.y + (q.y - p.y) * f })
      }
    }
    if (pts.length === 2) {
      const [p, q] = pts
      if (Math.hypot(q.x - p.x, q.y - p.y) > 1e-9) segs.push({ x1: p.x, y1: p.y, x2: q.x, y2: q.y })
    }
  }
  return segs
}

function chainSegments(segs: Seg[]): Array<Array<{ x: number; y: number }>> {
  const TOL = 1e-3
  const used = new Array<boolean>(segs.length).fill(false)
  const loops: Array<Array<{ x: number; y: number }>> = []
  const dist = (ax: number, ay: number, bx: number, by: number) => Math.hypot(ax - bx, ay - by)
  for (let s = 0; s < segs.length; s++) {
    if (used[s]) continue
    used[s] = true
    const first = segs[s]
    const chain: Array<{ x: number; y: number }> = [
      { x: first.x1, y: first.y1 },
      { x: first.x2, y: first.y2 },
    ]
    let extended = true
    while (extended) {
      extended = false
      const end = chain[chain.length - 1]
      let best = -1
      let bestDist = Infinity
      let bestFlip = false
      for (let i = 0; i < segs.length; i++) {
        if (used[i]) continue
        const seg = segs[i]
        const d1 = dist(end.x, end.y, seg.x1, seg.y1)
        const d2 = dist(end.x, end.y, seg.x2, seg.y2)
        if (d1 < bestDist) { bestDist = d1; best = i; bestFlip = false }
        if (d2 < bestDist) { bestDist = d2; best = i; bestFlip = true }
      }
      if (best >= 0 && bestDist <= Math.max(TOL, 0.01)) {
        used[best] = true
        const seg = segs[best]
        chain.push(bestFlip ? { x: seg.x1, y: seg.y1 } : { x: seg.x2, y: seg.y2 })
        extended = true
      }
    }
    if (chain.length >= 2) loops.push(chain)
  }
  return loops
}

export function generateGCode(geometry: THREE.BufferGeometry, s: PrintSettings, printerName: string): string {
  const tris = readTriangles(geometry)
  const feed = Math.round(s.speedMmS * 60)
  const lines: string[] = []
  lines.push(';KobraWoodStudio')
  lines.push(`;printer ${printerName}`)
  lines.push(`;filament ${s.filamentId}`)
  lines.push(`;nozzleC ${s.nozzleC}`)
  lines.push(`;bedC ${s.bedC}`)
  lines.push(`;layerHeightMm ${s.layerHeightMm}`)
  lines.push(`;lineWidthMm ${s.lineWidthMm}`)
  lines.push(`;wallCount ${s.wallCount}`)
  lines.push(`;infillPct ${s.infillPct}`)
  lines.push(`M140 S${s.bedC}`)
  lines.push(`M104 S${s.nozzleC}`)
  lines.push(`M190 S${s.bedC}`)
  lines.push(`M109 S${s.nozzleC}`)
  lines.push('G28')
  lines.push('G92 E0')
  if (tris.length > 0) {
    let minZ = Infinity
    let maxZ = -Infinity
    for (const t of tris) {
      for (const p of [t.a, t.b, t.c]) {
        if (p.z < minZ) minZ = p.z
        if (p.z > maxZ) maxZ = p.z
      }
    }
    const lh = s.layerHeightMm > 0 ? s.layerHeightMm : 0.2
    const lw = s.lineWidthMm > 0 ? s.lineWidthMm : 0.42
    const filArea = Math.PI * Math.pow(1.75 / 2, 2)
    let extrusion = 0
    const layerCount = Math.max(0, Math.ceil((maxZ - minZ) / lh))
    for (let layer = 0; layer < layerCount; layer++) {
      const z = minZ + (layer + 0.5) * lh
      if (z > maxZ) break
      const loops = chainSegments(sliceLayer(tris, z))
      if (loops.length === 0) continue
      lines.push(`;LAYER:${layer}`)
      lines.push(`;Z:${z.toFixed(3)}`)
      lines.push(`G0 Z${z.toFixed(3)} F${feed}`)
      for (const loop of loops) {
        const start = loop[0]
        lines.push(`G0 X${(start.x + 210).toFixed(3)} Y${(start.y + 210).toFixed(3)} F${feed}`)
        let prev = start
        const emitTo = (p: { x: number; y: number }) => {
          const len = Math.hypot(p.x - prev.x, p.y - prev.y)
          if (len > 1e-9) {
            extrusion += (len * lh * lw) / filArea
            lines.push(`G1 X${(p.x + 210).toFixed(3)} Y${(p.y + 210).toFixed(3)} E${extrusion.toFixed(5)} F${feed}`)
          }
          prev = p
        }
        for (let i = 1; i < loop.length; i++) emitTo(loop[i])
        const closeDist = Math.hypot(start.x - prev.x, start.y - prev.y)
        if (closeDist > 1e-4 && closeDist < 5) emitTo(start)
      }
    }
  }
  lines.push('M104 S0')
  lines.push('M140 S0')
  lines.push('M84')
  return lines.join('\n') + '\n'
}
