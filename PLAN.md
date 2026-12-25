# Kobra Wood Studio — Locked Build Plan (no wiggle room)

Browser studio for **Anycubic Kobra 3 Max V2**. Every agent implements EXACTLY
this spec: same file paths, same exported names, same constants. If a detail is
not in this file, use the default stated here; do not invent alternatives.

## 0. Locked stack and delivery

| Item | Locked value |
|---|---|
| Framework | Vite 8 + React 19 + TypeScript (template already scaffolded) |
| 3D | `three@0.188`, `three/addons/` for OrbitControls/STLExporter helpers only if needed |
| Zip | `jszip@3.10` (3MF export) |
| Build | `vite-plugin-singlefile`, `base: './'` in `vite.config.ts` |
| Output | `dist/index.html` single file; MUST open via `file://` and via `npm run dev` |
| Start command | `npm run dev` → `http://localhost:5173/` ; build: `npm run build` |
| Repo | https://github.com/ruantianyi/3d_print (branch `main`, commit+push each step) |
| State | React `useState`/`useRef` in `src/App.tsx` only. NO zustand/redux. |
| Styling | One file `src/styles.css`. NO tailwind, NO css modules. |
| Persistence | `localStorage` keys prefixed `kws.` only. A failed save MUST show a visible warning banner. |

## 1. Printer profile (LOCKED constants — `src/printer.ts`)

Export exactly:
```ts
export interface PrinterProfile { id: string; name: string; bedMm: { x: number; y: number; z: number }; nozzleMm: number; maxNozzleC: number; maxBedC: number; filamentMm: number; aceChannels: number; }
export const PRINTER: PrinterProfile // { id:'anycubic-kobra-3-max-v2', name:'Anycubic Kobra 3 Max V2', bedMm:{x:420,y:420,z:500}, nozzleMm:0.4, maxNozzleC:300, maxBedC:110, filamentMm:1.75, aceChannels:4 }
export interface Filament { id: string; brand: string; name: string; material: 'PLA'|'PETG'; hex: string; nozzleC: number; bedC: number; }
export const FILAMENTS: Filament[] // EXACTLY the 8 rows below, in this order
export function filamentById(id: string): Filament // throws Error(`unknown filament: ${id}`)
```

| # | id | brand | name | material | hex | nozzleC | bedC |
|---|---|---|---|---|---|---|---|
| 1 | `petg-black` | Anycubic | Black | PETG | `#1A1A1A` | 245 | 85 |
| 2 | `petg-gray` | Anycubic | Gray | PETG | `#8A8F94` | 245 | 85 |
| 3 | `petg-white` | Anycubic | White | PETG | `#F2F2F0` | 245 | 85 |
| 4 | `petg-green` | Anycubic | Green | PETG | `#22A355` | 245 | 85 |
| 5 | `pla-skin` | YXPOLYER | Skin | PLA | `#E7C2A2` | 205 | 60 |
| 6 | `pla-gold` | Anycubic | Gold | PLA | `#E3AC6E` | 205 | 60 |
| 7 | `pla-yxpolyer-brown` | YXPOLYER | Brown | PLA | `#96604B` | 205 | 60 |
| 8 | `pla-matte-brown` | Geeetech | Matte Brown | PLA | `#965634` | 200 | 60 |

Tone order light→dark (show in UI): Skin `#E7C2A2`, Gold `#E3AC6E`,
YXPOLYER Brown `#96604B`, Matte Brown `#965634`.

## 2. Shared types (LOCKED — `src/types.ts`, parent-owned, agents never edit)

```ts
export type TextureMode = 'full' | 'simple' | 'none'
export type FaceKind = 'side' | 'end'
export interface WoodChannel { filamentId: string; coverage: number } // coverage 0..100, recipe channels sum to 100
export interface WoodRecipe {
  id: string; name: string; blurb: string;
  channels: WoodChannel[];            // order = ACE slot order, base first
  poreFilamentId: string;             // darkest tone used for thin broken pore lines
  grainBands: number;                 // wide grain bands on a 1024 canvas (full mode)
  poreLines: number;                  // broken pore strokes (full mode)
  knots: number;                      // max knots, 0..2
  contrast: number;                   // 0..1 band alpha multiplier
}
export type ModelKind = 'test-tile'|'vase'|'storage-box'|'coaster'|'phone-stand'|'planter'|'wall-hook'|'nameplate'
export interface Vec3 { x: number; y: number; z: number }
export interface SceneObject {
  id: string; name: string; kind: ModelKind; seed: number;
  recipeId: string; textureMode: TextureMode;
  position: Vec3; rotation: Vec3; /* radians */ scale: Vec3;
  supports: boolean; visible: boolean;
}
export interface PrintSettings {
  filamentId: string;      // primary/single-color filament or recipe base
  nozzleC: number; bedC: number; layerHeightMm: number; lineWidthMm: number;
  wallCount: number; infillPct: number; supports: boolean; brim: boolean;
  speedMmS: number;
}
export const DEFAULT_PRINT_SETTINGS: PrintSettings
// { filamentId:'pla-skin', nozzleC:205, bedC:60, layerHeightMm:0.2, lineWidthMm:0.42, wallCount:3, infillPct:15, supports:false, brim:true, speedMmS:60 }
```

## 3. Wood recipes (LOCKED percentages — `src/wood/recipes.ts`)

Export `export const WOOD_RECIPES: WoodRecipe[]` — EXACTLY these 9, in order.
Percentages are slicer surface coverage: base first, then grain bands, then
darkest as thin pore lines. Channels MUST sum to 100 (0% = omit channel entry
except keep entry with coverage 0 ONLY for pale-pine YXPOLYER, per user spec).

| # | id | name | Skin | Gold | YXPOLYER Brown | Matte Brown | poreFilamentId | grainBands | poreLines | knots | contrast |
|---|---|---|---|---|---|---|---|---|---|---|---|
| 1 | `red-oak` | Red Oak | 55 | 30 | 7 | 8 | `pla-matte-brown` | 26 | 220 | 1 | 0.85 |
| 2 | `warm-honey-oak` | Warm Honey Oak | 65 | 27 | 3 | 5 | `pla-matte-brown` | 22 | 140 | 0 | 0.7 |
| 3 | `dark-oak` | Dark Oak (Walnut-leaning) | 10 | 20 | 30 | 40 | `pla-yxpolyer-brown` | 24 | 180 | 1 | 0.9 |
| 4 | `pale-pine` | Pale Pine / Maple | 80 | 15 | 0 | 5 | `pla-matte-brown` | 12 | 60 | 1 | 0.45 |
| 5 | `american-cherry` | American Cherry | 45 | 25 | 20 | 10 | `pla-matte-brown` | 20 | 120 | 1 | 0.75 |
| 6 | `nordic-ash` | Nordic Ash | 75 | 15 | 3 | 7 | `pla-matte-brown` | 14 | 90 | 0 | 0.5 |
| 7 | `smoked-oak` | Smoked Oak | 5 | 15 | 25 | 55 | `pla-yxpolyer-brown` | 22 | 200 | 1 | 0.95 |
| 8 | `golden-teak` | Golden Teak | 30 | 45 | 10 | 15 | `pla-matte-brown` | 24 | 130 | 1 | 0.8 |
| 9 | `spalted-maple` | Spalted Maple | 70 | 18 | 3 | 9 | `pla-matte-brown` | 16 | 320 | 2 | 0.65 |

Blurbs (exact one line each, agent copies verbatim):
1. Red Oak — "Main wood. Warm oak grain, print Tile A first; drop Gold 30→25 if too dark."
2. Warm Honey Oak — "Closest to white oak. Warm, no grey or olive cast."
3. Dark Oak — "Walnut-leaning. Deep brown with light gold streaks."
4. Pale Pine — "Pale pine/maple. YXPOLYER Brown left out — too rosy for pale wood."
5. American Cherry — "Reddish warm cherry with soft dark pores."
6. Nordic Ash — "Near-white ash, faint calm grain."
7. Smoked Oak — "Darkest smoke-stained oak, strong pore contrast."
8. Golden Teak — "Golden oily teak, gold-led grain."
9. Spalted Maple — "Pale maple with heavy spalt pore flecks."

Also export `export function recipeById(id: string): WoodRecipe` (throws on unknown).

## 4. Procedural wood texture (LOCKED — `src/wood/rng.ts`, `src/wood/texture.ts`)

rng.ts:
```ts
export function mulberry32(seed: number): () => number // standard mulberry32, seed|0
export function rngRange(rng: () => number, min: number, max: number): number
export function rngPickWeighted<T>(rng: () => number, items: T[], weights: number[]): T
```

texture.ts (NO three import; returns canvas):
```ts
export interface WoodCanvasOptions { size: number; face: FaceKind; mode: TextureMode }
export function generateWoodCanvas(recipe: WoodRecipe, seed: number, opts: WoodCanvasOptions): HTMLCanvasElement
export function baseHex(recipe: WoodRecipe): string // hex of highest-coverage channel
```
Algorithm (follow in order, all randomness ONLY from `mulberry32(seed)`):
1. Fill canvas with base channel hex (highest coverage; tie → first).
2. SIDE face — grain runs horizontally (canvas +x = along grain):
   a. Bands: `grainBands` (full) or `ceil(grainBands/2)` (simple) horizontal
      wavy bands. Each band: y-center random, height 4–40px at 1024 (scale by
      size/1024), color picked weighted by channel coverage (excluding base
      pick allowed), alpha `0.18 + rng*0.35*contrast`. Draw as path: for x in
      steps of 16px, y offset = sin(x*0.01 + phase)*3 + rng walk ±2. NEVER
      uniform straight stripes.
   b. Fine grain: 3× bands count of 1px lines, alpha 0.08–0.2, same waviness.
   c. Pores: `poreLines` (full) or /3 (simple) strokes in `poreFilamentId`
      hex: 1–2px wide, BROKEN dashes — segments 10–60px long, gaps 8–40px,
      following a band y with same sine wobble, alpha 0.35–0.7. Never solid bands.
   d. Knots: up to `knots`: pick (x,y), draw 4–7 concentric ellipses (rx 6–26px,
      ry = rx*0.45), stroke pore color alpha 0.3, bands bend around it (skip
      perfection; overlay is acceptable).
3. END face (top/bottom, growth rings): concentric wobbly rings from a random
   off-center point: ring spacing 10–30px scaled, stroke alternating band
   colors alpha 0.25, plus radial pore dots (200 dots, pore color, 1px).
4. `mode:'none'` → return canvas filled ONLY with base hex (still size×size).
5. Same (recipe,seed,opts) MUST return pixel-identical canvas; different seed
   MUST differ. No `Math.random`, no Date.

## 5. Geometry (LOCKED — `src/geometry/generators.ts`, `src/geometry/orient.ts`)

generators.ts (three allowed):
```ts
export interface GeneratedModel { geometry: THREE.BufferGeometry; label: string; defaultRecipeId: string }
export const MODEL_CATALOG: { kind: ModelKind; label: string; defaultRecipeId: string }[] // 8 entries matching kinds
export function generateModel(kind: ModelKind, seed: number): GeneratedModel
```
Rules for EVERY generator: units mm; flat bottom at z=0; centered at XY origin;
deterministic from seed via mulberry32 (reuse from wood/rng); size within
120×120×120mm default so it fits the 420 bed with room.
- `test-tile`: 60×60×6 box, top edge chamfer via 2-step extrusion or BoxGeometry
  + bevel look skipped — plain box OK, label "Test Tile A".
- `vase`: LatheGeometry, profile radius 18–34, height 90, wavy radius by seed.
- `storage-box`: 100×70×45 open box: outer box minus top (use 5 planes/boxes
  merged or BoxGeometry walls via 4 thin boxes + floor) — must be one geometry (BufferGeometryUtils.mergeGeometries allowed from 'three/addons/').
- `coaster`: CylinderGeometry r=45 h=5, 48 segments, slight rim (torus merged) optional.
- `phone-stand`: wedge: ExtrudeGeometry trapezoid profile depth 70, with lip.
- `planter`: cylinder pot r top 42 / bottom 34, h 80, + drainage look skipped.
- `wall-hook`: ExtrudeGeometry hook profile (rounded L), depth 18.
- `nameplate`: 110×36×4 rounded box (box OK) — text NOT required.
orient.ts:
```ts
export function layFlat(geometry: THREE.BufferGeometry): THREE.Euler // rotate so largest face is down; return rotation to apply
export function autoOrient(geometry: THREE.BufferGeometry): { rotation: THREE.Euler; reason: string }
export function overhangRatio(geometry: THREE.BufferGeometry): number // 0..1 faces with normal z < -cos(45°) excluding bottom face at z=0
export function buildSupportPillars(geometry: THREE.BufferGeometry, maxGapMm?: number): THREE.BufferGeometry
// sample overhang face centroids, snap to 10mm grid, dedupe, box pillar 4×4mm from z=0 to centroid z; merged geometry; empty geometry if none
export function makeSupportFree(geometry: THREE.BufferGeometry): THREE.BufferGeometry
// for textureMode 'none': scale z so no face exceeds 50° overhang where cheap: flatten bottom 1mm (translate so min z = 0) and return clone; document limitation in comment (1 line)
```

## 6. Print settings + export (LOCKED — `src/export/`)

`src/export/stl.ts`:
```ts
export function exportSTL(geometry: THREE.BufferGeometry, name: string): Blob // binary STL, manual writer, no three exporter dependency
```
`src/export/gcode.ts`:
```ts
export function generateGCode(geometry: THREE.BufferGeometry, s: PrintSettings, printerName: string): string
```
Locked G-code shape: header comments `;KobraWoodStudio`, `;printer <name>`,
`M140 S<bedC>`, `M104 S<nozzleC>`, `M190`, `M109`, `G28`, `G92 E0`; then layers
at `layerHeightMm`: intersect triangle edges with plane z, chain segments into
loops (nearest-neighbor chaining OK), per loop `G1 X.. Y.. E.. F<speed*60>`
with E = length*layerHeight*lineWidth / (π*(1.75/2)²) cumulative; travel
`G0` between loops; footer `M104 S0`,`M140 S0`,`M84`. Coordinates offset
+210,+210 (bed center). If slicing yields 0 loops, still emit header/footer.
`src/export/threemf.ts`:
```ts
export function export3MF(objects: { name: string; geometry: THREE.BufferGeometry; recipe: WoodRecipe; settings: PrintSettings; seed: number; textureMode: TextureMode }[]): Promise<Blob>
```
Locked 3MF: JSZip OPC — `[Content_Types].xml`, `_rels/.rels`, `3D/3dmodel.model`
(core spec, mm units, one `<build>` item per object, vertices/triangles from
geometry), `Metadata/kobra-wood-studio.json` = JSON of
`{ printer: PRINTER, settings, recipes: [{id,channels,seed,textureMode}] }` so
temps/orientation/seed travel inside the file. XML-escape names.
`src/export/download.ts`: `export function downloadBlob(blob: Blob, filename: string): void`.

## 7. AI layer (LOCKED — `src/ai/`)

`src/ai/providers.ts`:
```ts
export interface AiProvider { id: string; name: string; baseUrl: string; models: string[]; needsKey: boolean; format: 'openai'|'anthropic'|'gemini'|'ollama' }
export const AI_PROVIDERS: AiProvider[] // EXACTLY these ids in order:
```
`openai` https://api.openai.com/v1 [gpt-5,gpt-4.1,gpt-4o], `anthropic`
https://api.anthropic.com/v1 [claude-sonnet-4-5,claude-haiku-4-5] format anthropic,
`gemini` https://generativelanguage.googleapis.com/v1beta [gemini-2.5-pro,gemini-2.5-flash] format gemini,
`xai` https://api.x.ai/v1 [grok-4,grok-3], `openrouter` https://openrouter.ai/api/v1
[openai/gpt-4.1,anthropic/claude-sonnet-4-5], `deepseek` https://api.deepseek.com/v1
[deepseek-chat,deepseek-reasoner], `groq` https://api.groq.com/openai/v1
[llama-3.3-70b-versatile], `mistral` https://api.mistral.ai/v1 [mistral-large-latest],
`ollama` http://localhost:11434/v1 [llama3.1,qwen2.5] needsKey:false format ollama,
`lmstudio` http://localhost:1234/v1 [local-model] needsKey:false format openai,
`custom` baseUrl '' (user-editable) [custom-model] format openai.
`src/ai/keys.ts`:
```ts
export interface StoredKey { id: string; providerId: string; label: string; key: string }
export function loadKeys(): StoredKey[]; export function saveKeys(k: StoredKey[]): void // localStorage 'kws.keys.v1'; saveKeys throws on quota — caller shows banner
export function maskKey(key: string): string // 'sk-…last4'
```
`src/ai/tools.ts`:
```ts
export interface StudioActions { addModel(kind: ModelKind): void; setRecipe(id: string, recipeId: string): void; setTextureMode(id: string, m: TextureMode): void; regenerate(id: string): void; autoOrient(id: string): void; setSupports(id: string, on: boolean): void; setPrint(patch: Partial<PrintSettings>): void; exportSelected(format: 'stl'|'3mf'|'gcode'): void; select(id: string): void }
export const TOOL_DEFS /* OpenAI function schemas for: generate_model, set_recipe, set_texture_mode, regenerate_texture, auto_orient, set_supports, set_print_settings, export_model */
export function executeTool(name: string, args: Record<string, unknown>, a: StudioActions): string // returns human result string; unknown tool → 'Unknown tool: <name>'
```
`src/ai/client.ts`:
```ts
export interface ChatMessage { role: 'system'|'user'|'assistant'; content: string }
export function chatWithProvider(p: AiProvider, key: string, model: string, msgs: ChatMessage[]): Promise<string>
```
Implement openai-format POST `<base>/chat/completions` Bearer; anthropic
POST `/messages` with `x-api-key`, `anthropic-version: 2023-06-01`, parse
`content[0].text`; gemini POST `/models/<model>:generateContent?key=` parse
`candidates[0].content.parts[0].text`; ollama = openai-format no auth.
Network/CORS failure → throw Error with provider name (UI shows it; offline
mode still works). NO key is ever sent anywhere except its provider baseUrl.
`src/ai/offline.ts`:
```ts
export function parseOfflineCommand(text: string): { tool: string; args: Record<string, unknown> } | null
```
Rules (case-insensitive, in order): contains 'tile'→generate test-tile;
'vase','box','coaster','phone','planter','hook','plate'→respective kinds;
'recipe'+wood name match→set_recipe (needs selected id injected by UI as args.objectId='__selected__');
'regenerate'/'new grain'→regenerate_texture; 'orient'/'lay flat'→auto_orient;
'supports on/off'; 'export stl/3mf/gcode'; 'petg'→set_print_settings filament petg-black + temps 245/85;
'pla'→pla-skin 205/60. Else null → UI replies with help text listing commands.

## 8. UI (LOCKED — `src/ui/`, `src/App.tsx`, `src/styles.css`)

Theme: bg `#0E1116`, panel `#161B22`, panel-2 `#1C232E`, border `#2A3442`,
text `#E8E6E1`, muted `#9AA7B4`, accent gold `#E3AC6E`, danger `#E5534B`.
Font: system-ui. Layout: CSS grid `48px toolbar / 1fr / 28px statusbar`,
columns `264px library | 1fr viewport | 320px inspector`, chat panel toggled
right overlay 380px. Every button needs a text label (no icon-only).

Components & exact props:
- `src/ui/Viewport.tsx`: `({ objects, selectedId, onSelect, settings }: {...})`
  three scene: bed plate 420×420 grid (GridHelper sized 420, 42 divisions,
  colors #2A3442/#1C232E) at z=0 (rotate so Z is up: camera up Z, or rotate
  group -90° X — choose group rotation, keep geometry Z-up internally);
  per object: mesh with CanvasTexture from generateWoodCanvas (side texture on
  sides, end texture on top via material array ONLY for box/cylinder where
  groups exist; otherwise side texture everywhere — acceptable), bumpMap in
  'full' (bumpScale 0.6), plain base-color MeshStandardMaterial in 'none';
  support pillars mesh (amber wireframe-ish #E3AC6E transparent 0.5) when
  object.supports; OrbitControls; raycast click → onSelect; cleanup on unmount.
- `src/ui/LibraryPanel.tsx`: `({ onAdd, recipes, onApplyRecipe })` — model
  buttons (8 from MODEL_CATALOG), recipe cards (9: name, 4 channel swatches
  with hex+%, blurb), PETG solids group (4 filaments as single-color apply).
- `src/ui/InspectorPanel.tsx`: selected object: name, kind, recipe <select>,
  texture mode 3 radio buttons (Full texture / Simple texture / No texture —
  note under No texture: "Support-free orientation applied"), Seed number +
  `Regenerate grain` button (seed = seed+1? NO — random new seed via
  Math.floor(Math.random()*1e9) allowed HERE in UI only), position/rotation
  (degrees)/scale number inputs, buttons: Lay flat, Auto-orient, Supports
  toggle, Overhang % readout; Print settings: filament select (all 8),
  nozzle/bed sliders (PLA 180–240/0–80, PETG 220–270/0–100 — clamp to material
  range, changing filament resets temps to filament defaults), layer height
  0.08–0.32, walls 1–6, infill 0–100, brim checkbox; Export buttons:
  STL / 3MF (print-ready) / G-code; estimate text: volume cm³ × infill-adjusted
  grams (PLA 1.24 g/cm³, PETG 1.27) + time at speed (rough, label "est.").
- `src/ui/ChatPanel.tsx`: provider <select>, key manager (list masked keys,
  add label+key, delete; multiple keys per provider, pick active), model
  <select> from provider.models (+ free-text for custom/ollama), messages list,
  upload <input type=file accept=".stl,.txt,.md,.png,.jpg"> (STL → onUploadStl
  callback loads geometry as kind 'nameplate'? NO — uploads parse STL via
  `src/geometry/stl-import.ts` `export function importSTL(buffer: ArrayBuffer): THREE.BufferGeometry`
  and add as object kind 'nameplate' with name = file name; text files append
  to chat as context; images shown as thumbnail note "image attached (describe
  it)" — no vision call required), Send → if provider needs key & none chosen
  OR provider ollama/custom unreachable → offline parse path; tool calls from
  model reply: if reply contains ```tool {...}``` JSON block, execute it.
  System prompt (exact gist): "You are the Kobra Wood Studio assistant for an
  Anycubic Kobra 3 Max V2. Reply briefly. To act, emit one ```tool block with
  {\"tool\":...,\"args\":{...}}."
- `src/App.tsx`: composes all; holds objects state (start with ONE test-tile,
  red-oak, full, seed 7); implements StudioActions; storage-failure banner;
  header: title "Kobra Wood Studio — Anycubic Kobra 3 Max V2", buttons:
  Add tile, Chat toggle, Build plate clear; status bar: printer name, bed
  420×420×500, selected object + overhang, key count.
- README.md: rewrite: what it is, start commands, file:// note, features,
  wood table (9 recipes), AI providers, export notes. Keep short.

## 9. Acceptance (every agent self-checks before finishing)

1. `npm run build` passes (tsc + vite). No new console errors on load.
2. Your files export EXACTLY the names above; no extra public exports.
3. No `Math.random`/`Date.now` inside `src/wood/*` or `src/geometry/*`
   (UI Regenerate button exempt).
4. Recipes sum to 100; hex codes match §1 exactly (case as given).
5. `dist/index.html` opens from `file://` (no absolute `/assets/` URLs).
6. G-code for test-tile contains `M104 S205` (or settings temp) and ≥10 `G1 ... E` moves.
7. 3MF zip contains `3D/3dmodel.model` and `Metadata/kobra-wood-studio.json` with temps.
8. Offline chat: typing "add a vase" with no key creates a vase.

## 10. Commit sequence (parent enforces)

`feat: scaffold studio` → `feat: locked plan and shared types` →
`feat: wood recipes and procedural texture` → `feat: geometry, orientation, supports` →
`feat: STL/3MF/G-code exporters` → `feat: AI providers, keys, tools, offline chat` →
`feat: studio UI` → `fix: build verification` → push after each commit.
```
