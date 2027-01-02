import { useMemo, useState } from 'react'
import { PRESETS } from '../designs/presets'
import { TOY_CATEGORIES, TOY_LIBRARY } from '../toys/library'

export interface HomeDesign {
  name: string
  count: number
  kinds: string[]
  current: boolean
}

interface Props {
  designs: HomeDesign[]
  onOpenDesign: (name: string) => void
  onDeleteDesign: (name: string) => void
  onRenameDesign: (name: string, newName: string) => boolean
  onNewDesign: () => void
  onOpenPreset: (id: string) => void
  onUploadStl: () => void
  lightMode: boolean
  onToggleLight: () => void
}

export default function HomePage({ designs, onOpenDesign, onDeleteDesign, onRenameDesign, onNewDesign, onOpenPreset, onUploadStl, lightMode, onToggleLight }: Props) {
  const [query, setQuery] = useState('')
  const [category, setCategory] = useState('All')
  const [editing, setEditing] = useState<string | null>(null)
  const [draft, setDraft] = useState('')
  const toys = useMemo(() => {
    const q = query.trim().toLowerCase()
    return TOY_LIBRARY.filter((t) => (category === 'All' || t.category === category) &&
      (!q || `${t.name} ${t.category} ${t.joint ?? ''}`.toLowerCase().includes(q)))
  }, [query, category])
  return (
    <div className="home">
      <header className="home-hero">
        <div className="home-hero-in">
          <div>
            <div className="home-eyebrow">Kobra Wood Studio</div>
            <h1>Your designs, ready to print</h1>
            <p>Anycubic Kobra 3 Max V2 · 420 × 420 × 500 mm · 2× ACE (8 slots). Everything autosaves in this browser — open a design and it is exactly where you left it.</p>
          </div>
          <div className="home-hero-actions">
            <button className="primary" onClick={onNewDesign}>+ New design</button>
            <button onClick={onUploadStl}>Upload an STL…</button>
            <button onClick={onToggleLight}>{lightMode ? 'Dark mode' : 'Light mode'}</button>
          </div>
        </div>
      </header>

      <main className="home-main">
        <section>
          <div className="home-sec-head">
            <h2>My designs</h2>
            <span className="note">{designs.length} saved design(s) — including the crane (it lives here, not on your current plate)</span>
          </div>
          <div className="home-grid">
            {designs.map((d) => {
              const isEditing = editing === d.name
              const save = () => {
                if (onRenameDesign(d.name, draft.trim())) setEditing(null)
              }
              return (
              <article className={`home-card${d.current ? ' is-current' : ''}`} key={d.name}>
                <div className="home-card-top">
                  {isEditing ? (
                    <input
                      value={draft}
                      autoFocus
                      onChange={(e) => setDraft(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') save()
                        else if (e.key === 'Escape') setEditing(null)
                      }}
                    />
                  ) : (
                    <h3>{d.name}</h3>
                  )}
                  {d.current && <span className="home-badge">Open now</span>}
                </div>
                <p className="note">{d.count} object(s){d.kinds.length ? ` · ${d.kinds.join(', ')}` : ''}</p>
                <div className="home-card-actions">
                  <button className="primary" onClick={() => onOpenDesign(d.name)}>{d.current ? 'Back to it →' : 'Open →'}</button>
                  {designs.length > 1 && <button className="danger" onClick={() => onDeleteDesign(d.name)}>Delete</button>}
                  {isEditing ? (
                    <>
                      <button className="primary" onClick={save}>Save</button>
                      <button onClick={() => setEditing(null)}>Cancel</button>
                    </>
                  ) : (
                    <button onClick={() => { setEditing(d.name); setDraft(d.name) }}>Rename</button>
                  )}
                </div>
              </article>
              )
            })}
            <button className="home-card home-add" onClick={onNewDesign}>
              <span className="home-add-plus">+</span>
              <span>Start a blank design</span>
            </button>
          </div>
        </section>

        <section>
          <div className="home-sec-head">
            <h2>Design library</h2>
            <span className="note">Ready-made designs — each opens as its own design, never added onto your current plate</span>
          </div>
          <div className="home-grid">
            {PRESETS.map((p) => (
              <article className="home-card" key={p.id}>
                <div className="home-card-top"><h3>{p.name}</h3></div>
                <div className="swatches">
                  {p.colors.map((c) => <span className="swatch" key={c}><i style={{ background: c }} /></span>)}
                </div>
                <p className="note">{p.blurb}</p>
                <p className="note accent">{p.meta}</p>
                <div className="home-card-actions">
                  <button className="primary" onClick={() => onOpenPreset(p.id)}>Open design →</button>
                </div>
              </article>
            ))}
          </div>
        </section>

        <section>
          <div className="home-sec-head">
            <h2>Researched external listings</h2>
            <span className="note">{TOY_LIBRARY.length} external listings · sizes as listed at source</span>
          </div>
          <div className="home-toy-tools">
            <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search: dragon, gear, keychain, snake…" />
            <select value={category} onChange={(e) => setCategory(e.target.value)} style={{ width: 210 }}>
              <option>All</option>
              {TOY_CATEGORIES.map((c) => <option key={c}>{c}</option>)}
            </select>
          </div>
          <p className="note" style={{ marginTop: 8 }}>{toys.length} design(s). These are other designers' listings, so the studio links to the source instead of redistributing files: download the STL there (respect the licence), then use “Upload an STL” above and it lands in its own new design-ready plate. Our nine generated flexi toys (Dino, Dragon, Snake, Lizard, Shark, Stegosaurus, Axolotl, Turtle, Frog) are in the design library above and print directly.</p>
          <div className="home-grid">
            {toys.map((t) => (
              <article className="home-card" key={t.url}>
                <div className="home-card-top"><h3>{t.name}</h3><span className="home-badge">{t.category}</span></div>
                <div className="swatches">
                  {t.sizeMm != null && <span className="swatch">≤{t.sizeMm} mm</span>}
                  {t.rating != null && <span className="swatch">★ {t.rating}/5</span>}
                  {t.joint && <span className="swatch">{t.joint}</span>}
                </div>
                {t.note && <p className="note">{t.note}</p>}
                <div className="home-card-actions">
                  <a className="home-link-btn" href={t.url} target="_blank" rel="noreferrer">Open listing to download STL ↗</a>
                </div>
              </article>
            ))}
          </div>
          {toys.length === 0 && <p className="note">No designs match. Try “dragon”, “gear”, “snake”, “cube”, “sword”.</p>}
        </section>

        <footer className="home-foot note">Wood patterns, supports, temperatures and ACE slots are baked into the exported file at Export time — plug in the USB and print, no slicing.</footer>
      </main>
    </div>
  )
}
