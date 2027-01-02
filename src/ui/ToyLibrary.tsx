import { useMemo, useState } from 'react'
import { TOY_CATEGORIES, TOY_LIBRARY } from '../toys/library'

interface Props {
  onAddFlexi: () => void
  onOpenToy: (presetId: string) => void
  onUploadStl: () => void
}

const NATIVE_TOYS: Array<{ id: string; name: string; blurb: string }> = [
  { id: 'flexi-dino', name: 'Flexi Dino', blurb: 'Biped dinosaur: articulated 12-link chain spine (0.6 mm clearances, truly flexes), pelvis + chest, hind legs with toes on the bed, tiny arms, big jawed head, tapering tail. ~118 mm.' },
  { id: 'flexi-dragon', name: 'Flexi Dragon', blurb: 'Serpentine zigzag-chain dragon with articulated ring-chained wings, horned head, legs and finned tail. Compact ~62 mm — scale up if you like.' },
  { id: 'flexi-snake', name: 'Flexi Snake', blurb: 'No chain: six overlapping shingle segments (0.6 mm gaps) sliding over hidden capture pins, wide flat head, forked tongue. ~145 mm.' },
  { id: 'flexi-lizard', name: 'Flexi Lizard', blurb: 'Low rigid body on welded link pairs; all four legs flex on captive knee rings, feet and toes on the bed, crest spikes, long tail. ~144 mm.' },
  { id: 'flexi-shark', name: 'Flexi Shark', blurb: 'Swims side-to-side: tall vertebrae on vertical pin hinges (0.5 mm clearances), dorsal fin, forked tail, gill bars. ~112 mm.' },
  { id: 'flexi-stego', name: 'Flexi Stegosaurus', blurb: 'Low wide four-legged stance: short vertical-link chain, column legs with foot pads, two rows of back plates, tail spikes. Compact ~53 mm — scale up if you like.' },
  { id: 'flexi-axolotl', name: 'Flexi Axolotl', blurb: 'Short 6-link chain (0.65 mm clearances), huge wide head (43% of its length) with feathery gills, tail paddle, tiny legs. ~140 mm.' },
  { id: 'flexi-turtle', name: 'Flexi Turtle', blurb: 'Rigid domed shell (not a chain) — flex is in the neck and all four flippers on ring links (0.6 mm clearances). ~145 mm.' },
  { id: 'flexi-frog', name: 'Flexi Frog', blurb: 'Rigid squat body with big eye domes; hind legs flex on captive knee rings that cannot pull out. ~90 mm.' },
]

export default function ToyLibrary({ onAddFlexi, onOpenToy, onUploadStl }: Props) {
  const [query, setQuery] = useState('')
  const [category, setCategory] = useState('All')
  const results = useMemo(() => {
    const q = query.trim().toLowerCase()
    return TOY_LIBRARY.filter((t) => (category === 'All' || t.category === category) &&
      (!q || `${t.name} ${t.category} ${t.joint ?? ''} ${t.note ?? ''}`.toLowerCase().includes(q)))
  }, [query, category])
  return (
    <div className="panel left">
      <h2>Print-in-Place Toys — generated here + researched listings</h2>
      <p className="note">The nine toys below are <strong>generated in this studio</strong> — real articulated chain-link models, one colour, no supports, ready to export. Each opens as its own design.</p>
      {NATIVE_TOYS.map((t) => (
        <div key={t.id} className="card">
          <div className="name">{t.name} <span className="accent">· generated here</span></div>
          <div className="blurb">{t.blurb}</div>
          <button className="primary" onClick={() => (t.id === 'flexi-dino' ? onAddFlexi() : onOpenToy(t.id))}>Open the {t.name} design</button>
        </div>
      ))}
      <button onClick={onUploadStl} style={{ marginTop: 8 }}>Upload an STL…</button>
      <h2 style={{ marginTop: 14 }}>Researched external listings — {TOY_LIBRARY.length}</h2>
      <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search: dragon, gear, keychain, snake…" />
      <label>Category</label>
      <select value={category} onChange={(e) => setCategory(e.target.value)}>
        <option>All</option>
        {TOY_CATEGORIES.map((c) => <option key={c}>{c}</option>)}
      </select>
      <p className="note">{results.length} listing(s). These are other designers' models (researched Dec 2026) — the studio can't redistribute their files, so each card links to the source: download the STL there (respect the licence and any size note), then use Upload STL above to print it here. Sizes and ratings are as listed at the source; a few listings ask you to confirm size or scale before printing.</p>
      {results.map((t) => (
        <div key={t.url} className="card">
          <div className="name">{t.name} <span className="accent">· {t.category} · external STL</span></div>
          <div className="swatches">
            {t.sizeMm != null && <span className="swatch">≤{t.sizeMm} mm</span>}
            {t.rating != null && <span className="swatch">★ {t.rating}/5</span>}
            {t.joint && <span className="swatch">{t.joint}</span>}
          </div>
          {t.note && <div className="blurb">{t.note}</div>}
          <a href={t.url} target="_blank" rel="noreferrer">Open listing to download STL ↗</a>
        </div>
      ))}
      {results.length === 0 && <p className="note">No designs match. Try “dragon”, “gear”, “snake”, “cube”, “sword”.</p>}
    </div>
  )
}
