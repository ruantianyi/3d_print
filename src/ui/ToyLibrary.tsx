import { useMemo, useState } from 'react'
import { TOY_CATEGORIES, TOY_LIBRARY } from '../toys/library'

interface Props {
  onAddFlexi: () => void
  onUploadStl: () => void
}

export default function ToyLibrary({ onAddFlexi, onUploadStl }: Props) {
  const [query, setQuery] = useState('')
  const [category, setCategory] = useState('All')
  const results = useMemo(() => {
    const q = query.trim().toLowerCase()
    return TOY_LIBRARY.filter((t) => (category === 'All' || t.category === category) &&
      (!q || `${t.name} ${t.category} ${t.joint ?? ''}`.toLowerCase().includes(q)))
  }, [query, category])
  return (
    <div className="panel left">
      <h2>Print-in-Place Toy Library — {TOY_LIBRARY.length} researched designs</h2>
      <button className="primary" onClick={onAddFlexi} style={{ marginBottom: 8 }}>Open the Flexi Chain Dino design (its own design, 1 color)</button>
      <button onClick={onUploadStl}>Upload an STL…</button>
      <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search: dragon, gear, keychain, snake…" />
      <label>Category</label>
      <select value={category} onChange={(e) => setCategory(e.target.value)}>
        <option>All</option>
        {TOY_CATEGORIES.map((c) => <option key={c}>{c}</option>)}
      </select>
      <p className="note">{results.length} design(s). Every entry is a real, highly rated listing (researched Dec 2026), ≤150 mm, prints in a single color with no assembly. The studio can't redistribute other designers' files, so each card links to the source: download the STL there (respect the licence), then use Upload STL above. Our Flexi Chain Dino above is generated locally and prints straight from Export.</p>
      {results.map((t) => (
        <div key={t.url} className="card">
          <div className="name">{t.name} <span className="accent">· {t.category}</span></div>
          <div className="swatches">
            {t.sizeMm != null && <span className="swatch">≤{t.sizeMm} mm</span>}
            {t.rating != null && <span className="swatch">★ {t.rating}/5</span>}
            {t.joint && <span className="swatch">{t.joint}</span>}
          </div>
          {t.note && <div className="blurb">{t.note}</div>}
          <div className="blurb">Single color · print-in-place · no assembly</div>
          <a href={t.url} target="_blank" rel="noreferrer">Open listing to download STL ↗</a>
        </div>
      ))}
      {results.length === 0 && <p className="note">No designs match. Try “dragon”, “gear”, “snake”, “cube”, “sword”.</p>}
    </div>
  )
}
