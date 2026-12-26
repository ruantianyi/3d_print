import type { DimCheck, Measurement } from '../print/preview'

interface Props {
  name: string
  measurement: Measurement
  checks: DimCheck[]
  layerCount: number
  layerHeightMm: number
  currentLayer: number
  showSupports: boolean
  onShowSupports: (v: boolean) => void
  supportsAvailable: boolean
  ghost: boolean
  onGhost: (v: boolean) => void
}

export default function PreviewPanel(p: Props) {
  const m = p.measurement
  const allOk = p.checks.every((c) => c.ok)
  return (
    <div className="panel" style={{ borderLeft: '1px solid var(--border)', borderBottom: '1px solid var(--border)' }}>
      <h2>Print preview — {p.name}</h2>
      <div className="estimate">
        Measured <b>{m.sizeMm.x.toFixed(1)} × {m.sizeMm.y.toFixed(1)} × {m.sizeMm.z.toFixed(1)} mm</b> (W×D×H)<br />
        Position on plate: X {m.minMm.x.toFixed(0)}…{m.maxMm.x.toFixed(0)}, Y {m.minMm.y.toFixed(0)}…{m.maxMm.y.toFixed(0)}<br />
        Layers: <b>{p.layerCount}</b> at {p.layerHeightMm} mm · viewing layer <b>{p.currentLayer + 1}</b><br />
        Solid volume: <b>{m.volumeCm3.toFixed(1)} cm³</b> · {Math.round(m.triangles)} triangles
      </div>
      <label style={{ margin: '10px 0 0' }}>
        <input type="checkbox" checked={p.showSupports} onChange={(e) => p.onShowSupports(e.target.checked)} /> Show supports in preview
        {!p.supportsAvailable && <span> (none generated — enable Supports to create them)</span>}
      </label>
      <label style={{ margin: '6px 0 0' }}>
        <input type="checkbox" checked={p.ghost} onChange={(e) => p.onGhost(e.target.checked)} /> Show model ghost under layers
      </label>
      <h2>Shape & dimension checks {allOk ? '— all pass' : '— review'}</h2>
      {p.checks.map((c) => (
        <div key={c.label} className="key-row">
          <span>{c.ok ? '✓' : '⚠'} {c.label}</span>
          <span className="note">{c.detail}</span>
        </div>
      ))}
      <p className="note">Gold lines are the sliced extrusion paths at your current layer height. Drag the layer slider under the viewport to inspect any layer. Green blocks are supports (toggle them above).</p>
    </div>
  )
}
