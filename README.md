# Kobra Wood Studio

Browser 3D-printing studio for the **Anycubic Kobra 3 Max V2** (420 × 420 × 500 mm, ACE 4-color).
Generate models, paint them with realistic procedural wood, orient/support them, and export
print-ready files with temps, recipe, seed and orientation embedded.

## Run it

```powershell
npm install
npm run dev        # open http://localhost:5173/
```

Or build one self-contained file and open it from disk (works as a `file://` URL, no server):

```powershell
npm run build      # creates dist/index.html
```

Then double-click `dist/index.html`. Everything (Three.js, textures, exporters) is inlined.

## What's inside

- **8 model generators** — Test Tile A, Vase, Storage Box, Coaster, Phone Stand, Planter, Wall Hook, Nameplate. Upload your own STL too.
- **9 wood recipes × 3 texture modes** — natural seeded grain (wandering bands, cathedral figure around knots, pale earlywood between dark latewood bands). Color variation is identical in all modes: **Full texture** adds surface relief and the tiny pores in the less-dense wood; **Simple texture** keeps the same colors with only a whisper of surface unevenness there; **No texture** prints the full color pattern on a perfectly flat surface. Hit **Regenerate grain** for a new seeded pattern every time.
- **Filaments** — PETG Black/Blue/White/Green (245 °C / 85 °C) and PLA wood tones Skin `#E7C2A2`, Anycubic Gold `#E3AC6E`, YXPOLYER Brown `#96604B`, Geeetech Matte Brown `#965634` (200–205 °C / 60 °C).
- **Editor** — click to select, transform (position/rotation/scale), Lay flat, Auto-orient, overhang estimate, support pillar preview, filament/temp/layer/wall/infill controls, rough weight + time estimate.
- **Export** — STL (temps + plastic % stamped in header); **3MF (print-ready project)** for Anycubic Slicer Next: locked Kobra 3 Max V2 profile (420×420×500 build volume, 300°C hardened-steel hotend limit, 90°C bed limit, Kobra start/end and ACE change sequences), all 4 ACE filament colors with chosen temperatures, wall/infill % and pattern, support angle + support geometry included — open and print with no other settings to change. Installed nozzle diameter, layer height and line width are deliberately left outside the 3MF for you to choose in the slicer. G-code uses the Kobra G9111 start sequence, relative extrusion, real infill at your plastic %, and support layers. Start with **Test Tile A in Red Oak** — if it prints too dark, drop Gold from 30% toward 25%.
- **AI chat** — 11 providers (OpenAI, Anthropic, Gemini, xAI, OpenRouter, DeepSeek, Groq, Mistral, Ollama, LM Studio, Custom). Add multiple API keys per provider (stored only in your browser, sent only to that provider), pick a model, upload files, and let it drive the studio: *"add a vase"*, *"use dark oak"*, *"regenerate"*, *"supports on"*, *"export 3mf"*. With no key it runs in offline command mode.

## BRIO track library (200 shapes)

Left panel → **Tracks (200)** tab. Search by description (`curve`, `switch`, `ramp`,
`144mm`, `tee`, `buffer`…), filter by category, and click any shape to put it on the
plate in wood. Every piece uses the verified BRIO profile — 40 × 12 mm, grooves
6 × 3 mm at 26 mm centers, 11.5 mm peg / 16 mm socket, 46 mm double-track spacing —
with real groove geometry, male pegs and female socket recesses. Layout fit is
machine-checked (circle, oval, siding and ramp closures):

```powershell
npm run verify:tracks   # 20 checks, all must pass
```

Deep links work too: `dist/index.html?tab=tracks&add=track-049` opens the library
with that shape already on the plate.

## Wood recipes (surface coverage %)

| Recipe | Skin | Gold | YXPOLYER Brown | Matte Brown |
|---|---|---|---|---|
| Red Oak | 55 | 30 | 7 | 8 |
| Warm Honey Oak | 65 | 27 | 3 | 5 |
| Dark Oak (walnut-leaning) | 10 | 20 | 30 | 40 |
| Pale Pine / Maple | 80 | 15 | 0 | 5 |
| American Cherry | 45 | 25 | 20 | 10 |
| Nordic Ash | 75 | 15 | 3 | 7 |
| Smoked Oak | 5 | 15 | 25 | 55 |
| Golden Teak | 30 | 45 | 10 | 15 |
| Spalted Maple | 70 | 18 | 3 | 9 |

Percentages are slicer painting coverage: base first, then grain bands, then darkest as thin pore lines.
Full spec: [PLAN.md](PLAN.md).
