import { useEffect, useMemo, useRef, useState } from 'react'
import { TRACK_CATEGORIES, TRACK_SHAPES, searchTrackShapes, sampleBranch, type TrackShape } from '../track/catalog'

function TrackThumb({ shape }: { shape: TrackShape }) {
  const ref = useRef<HTMLCanvasElement>(null)
  useEffect(() => {
    const cv = ref.current
    if (!cv) return
    const ctx = cv.getContext('2d')
    if (!ctx) return
    const W = cv.width
    const H = cv.height
    ctx.clearRect(0, 0, W, H)
    ctx.fillStyle = '#10161F'
    ctx.fillRect(0, 0, W, H)
    const all: { x: number; y: number }[] = []
    const branchPts = shape.branches.map((b) => sampleBranch(b))
    branchPts.forEach((pts) => pts.forEach((p) => all.push(p)))
    if (!all.length) return
    const xs = all.map((p) => p.x)
    const ys = all.map((p) => p.y)
    const minX = Math.min(...xs) - 26
    const maxX = Math.max(...xs) + 26
    const minY = Math.min(...ys) - 26
    const maxY = Math.max(...ys) + 26
    const scale = Math.min(W / (maxX - minX), H / (maxY - minY))
    const px = (x: number) => (x - minX) * scale
    const py = (y: number) => H - (y - minY) * scale
    // Draw each branch as a real 40 mm wide ribbon (top view): filled body,
    // darker edges, and the two 6 mm grooves at ±13 mm — like the actual
    // track seen from above, not a fat centerline stroke.
    for (const pts of branchPts) {
      const edge = (off: number) => pts.map((p) => {
        const h = (p.headingDeg * Math.PI) / 180
        return { x: p.x - Math.sin(h) * off, y: p.y + Math.cos(h) * off }
      })
      const left = edge(20)
      const right = edge(-20)
      ctx.beginPath()
      left.forEach((p, i) => (i === 0 ? ctx.moveTo(px(p.x), py(p.y)) : ctx.lineTo(px(p.x), py(p.y))))
      ;[...right].reverse().forEach((p) => ctx.lineTo(px(p.x), py(p.y)))
      ctx.closePath()
      ctx.fillStyle = '#C89B6A'
      ctx.fill()
      ctx.strokeStyle = '#7A5A34'
      ctx.lineWidth = 1.4
      ctx.stroke()
      for (const gOff of [13, -13]) {
        const g = edge(gOff)
        ctx.beginPath()
        g.forEach((p, i) => (i === 0 ? ctx.moveTo(px(p.x), py(p.y)) : ctx.lineTo(px(p.x), py(p.y))))
        ctx.strokeStyle = '#6B4A2C'
        ctx.lineWidth = Math.max(1, 5 * scale)
        ctx.stroke()
      }
    }
    for (const port of shape.ports) {
      ctx.beginPath()
      ctx.arc(px(port.x), py(port.y), 3.2, 0, Math.PI * 2)
      if (port.gender === 'male') { ctx.fillStyle = '#E3AC6E'; ctx.fill() }
      else { ctx.strokeStyle = '#E8E6E1'; ctx.lineWidth = 1.4; ctx.stroke() }
    }
  }, [shape])
  return <canvas ref={ref} width={216} height={120} style={{ width: '100%', height: 'auto', borderRadius: 8, display: 'block' }} />
}

interface Props {
  onAddTrack: (shape: TrackShape) => void
}

export default function TrackLibrary({ onAddTrack }: Props) {
  const [query, setQuery] = useState('')
  const [category, setCategory] = useState('All')
  const results = useMemo(() => searchTrackShapes(query, category), [query, category])
  return (
    <div className="panel left">
      <h2>BRIO Track Library — {TRACK_SHAPES.length} shapes</h2>
      <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search: curve, switch, ramp, 144mm, tee…" />
      <label>Category</label>
      <select value={category} onChange={(e) => setCategory(e.target.value)}>
        <option>All</option>
        {TRACK_CATEGORIES.map((c) => <option key={c}>{c}</option>)}
      </select>
      <p className="note">{results.length} shape(s). Gold dot = male peg, ring = female socket. Click a shape to put it on the plate in Red Oak — recolor it in the inspector. All pieces share the 40×12 mm BRIO profile and were fit-verified (npm run verify:tracks).</p>
      {results.map((s) => (
        <div key={s.id} className="card" onClick={() => onAddTrack(s)} role="button" tabIndex={0}>
          <TrackThumb shape={s} />
          <div className="name" style={{ marginTop: 8 }}>{s.name} <span className="accent">· {s.code}</span></div>
          <div className="blurb">{s.description}</div>
        </div>
      ))}
      {results.length === 0 && <p className="note">No shapes match. Try “curve”, “switch”, “crossing”, “ramp” or “buffer”.</p>}
    </div>
  )
}
