import type { ModelKind } from '../types'
import { FILAMENTS, aceSlotOf, filamentById } from '../printer'

const ACE_ORDERED = [...FILAMENTS].sort((a, b) => aceSlotOf(a.id) - aceSlotOf(b.id))
import { MODEL_CATALOG } from '../geometry/generators'
import { WOOD_RECIPES } from '../wood/recipes'

interface Props {
  onAdd: (kind: ModelKind) => void
  onApplyRecipe: (recipeId: string) => void
  onApplySolid: (filamentId: string) => void
  selectedRecipeId: string | null
}

export default function LibraryPanel({ onAdd, onApplyRecipe, onApplySolid, selectedRecipeId }: Props) {
  return (
    <div className="panel left">
      <h2>Generate model</h2>
      <div className="grid2">
        {MODEL_CATALOG.map((m) => (
          <button key={m.kind} onClick={() => onAdd(m.kind)}>{m.label}</button>
        ))}
      </div>

      <h2>Wood recipes — ACE 1 PLA / ACE 2 PETG (8 slots)</h2>
      {WOOD_RECIPES.map((r) => (
        <div
          key={r.id}
          className={`card${selectedRecipeId === r.id ? ' selected' : ''}`}
          onClick={() => onApplyRecipe(r.id)}
          role="button"
          tabIndex={0}
        >
          <div className="name">{r.name}</div>
          <div className="swatches">
            {r.channels.map((c) => {
              const f = filamentById(c.filamentId)
              return (
                <span key={c.filamentId} className="swatch">
                  <i style={{ background: f.hex }} />{f.name} {c.coverage}%
                </span>
              )
            })}
          </div>
          <div className="blurb">{r.blurb}</div>
        </div>
      ))}

      <h2>Solid filaments</h2>
      <div className="filament-bar">
        {ACE_ORDERED.map((f) => (
          <span key={f.id} className="fil-chip" onClick={() => onApplySolid(f.id)} role="button" tabIndex={0}>
            <i style={{ background: f.hex }} />{f.material} {f.name}
          </span>
        ))}
      </div>
      <p className="note" style={{ marginTop: 10 }}>
        Wood tones light to dark: Skin #E7C2A2 · Gold #E3AC6E · YXPOLYER Brown #96604B · Earth Brown #965634.
        Grain runs one direction with varying widths; darkest tone is thin broken pore lines only.
      </p>
    </div>
  )
}
