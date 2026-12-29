import { WOOD_RECIPES } from '../wood/recipes'

export function parseOfflineCommand(text: string): { tool: string; args: Record<string, unknown> } | null {
  const t = text.toLowerCase()
  // Action verbs first: "export the vase" must export, not generate a vase.
  if (t.includes('export')) {
    if (t.includes('stl')) return { tool: 'export_model', args: { format: 'stl' } }
    if (t.includes('3mf')) return { tool: 'export_model', args: { format: '3mf' } }
    if (t.includes('gcode') || t.includes('g-code')) return { tool: 'export_model', args: { format: 'gcode' } }
    return { tool: 'export_model', args: { format: '3mf' } }
  }
  if (t.includes('supports off') || t.includes('support off')) {
    return { tool: 'set_supports', args: { objectId: '__selected__', on: false } }
  }
  if (t.includes('supports on') || t.includes('support on')) {
    return { tool: 'set_supports', args: { objectId: '__selected__', on: true } }
  }
  if (/\bfull texture\b/.test(t)) return { tool: 'set_texture_mode', args: { objectId: '__selected__', mode: 'full' } }
  if (/\bsimple texture\b/.test(t)) return { tool: 'set_texture_mode', args: { objectId: '__selected__', mode: 'simple' } }
  if (/\bno texture\b/.test(t) || /\bwithout texture\b/.test(t)) return { tool: 'set_texture_mode', args: { objectId: '__selected__', mode: 'none' } }
  if (t.includes('tile')) return { tool: 'generate_model', args: { kind: 'test-tile' } }
  if (t.includes('vase')) return { tool: 'generate_model', args: { kind: 'vase' } }
  if (t.includes('box')) return { tool: 'generate_model', args: { kind: 'storage-box' } }
  if (t.includes('coaster')) return { tool: 'generate_model', args: { kind: 'coaster' } }
  if (t.includes('phone')) return { tool: 'generate_model', args: { kind: 'phone-stand' } }
  if (t.includes('planter')) return { tool: 'generate_model', args: { kind: 'planter' } }
  if ((t.includes('cover') || t.includes('stand') || t.includes('saucer')) && (t.includes('pot') || t.includes('flower'))) return { tool: 'generate_model', args: { kind: 'flower-pot-cover' } }
  if (t.includes('flower pot') || t.includes('flowerpot')) return { tool: 'generate_model', args: { kind: 'flower-pot' } }
  if (t.includes('hook')) return { tool: 'generate_model', args: { kind: 'wall-hook' } }
  if (t.includes('plate')) return { tool: 'generate_model', args: { kind: 'nameplate' } }
  {
    for (const recipe of WOOD_RECIPES) {
      const candidates = [
        recipe.name.toLowerCase(),
        recipe.name.toLowerCase().split('(')[0].trim(),
        recipe.id.toLowerCase(),
        recipe.id.toLowerCase().replace(/-/g, ' '),
      ]
      if (candidates.some((c) => c.length > 0 && t.includes(c))) {
        return { tool: 'set_recipe', args: { objectId: '__selected__', recipeId: recipe.id } }
      }
    }
  }
  if (t.includes('futuristic')) return { tool: 'set_color_pattern', args: { objectId: '__selected__', pattern: 'futuristic' } }
  if (t.includes('camo')) return { tool: 'set_color_pattern', args: { objectId: '__selected__', pattern: 'camo' } }
  if (t.includes('facet')) return { tool: 'set_color_pattern', args: { objectId: '__selected__', pattern: 'geo-facets' } }
  if (t.includes('wave')) return { tool: 'set_color_pattern', args: { objectId: '__selected__', pattern: 'waves' } }
  if (t.includes('hex')) return { tool: 'set_color_pattern', args: { objectId: '__selected__', pattern: 'hex-grid' } }
  if (t.includes('pixel') || t.includes('mosaic')) return { tool: 'set_color_pattern', args: { objectId: '__selected__', pattern: 'pixel-mosaic' } }
  if (t.includes('terrazzo')) return { tool: 'set_color_pattern', args: { objectId: '__selected__', pattern: 'terrazzo' } }
  if (t.includes('marble')) return { tool: 'set_color_pattern', args: { objectId: '__selected__', pattern: 'marble' } }
  if (t.includes('herringbone')) return { tool: 'set_color_pattern', args: { objectId: '__selected__', pattern: 'herringbone' } }
  if (t.includes('strata')) return { tool: 'set_color_pattern', args: { objectId: '__selected__', pattern: 'strata' } }
  if (t.includes('granite') || t.includes('speckle')) return { tool: 'set_color_pattern', args: { objectId: '__selected__', pattern: 'granite' } }
  if (t.includes('relief high') || t.includes('high texture')) return { tool: 'set_pattern_relief', args: { objectId: '__selected__', relief: 'high' } }
  if (t.includes('relief low') || t.includes('low texture')) return { tool: 'set_pattern_relief', args: { objectId: '__selected__', relief: 'low' } }
  if (t.includes('relief flat') || t.includes('flat texture')) return { tool: 'set_pattern_relief', args: { objectId: '__selected__', relief: 'flat' } }
  if (t.includes('wood pattern')) return { tool: 'set_color_pattern', args: { objectId: '__selected__', pattern: 'wood' } }
  if (t.includes('regenerate') || t.includes('new grain')) {
    return { tool: 'regenerate_texture', args: { objectId: '__selected__' } }
  }
  if (t.includes('orient') || t.includes('lay flat')) {
    return { tool: 'auto_orient', args: { objectId: '__selected__' } }
  }
  if (t.includes('supports off') || t.includes('support off')) {
    return { tool: 'set_supports', args: { objectId: '__selected__', on: false } }
  }
  if (t.includes('supports on') || t.includes('support on')) {
    return { tool: 'set_supports', args: { objectId: '__selected__', on: true } }
  }
  if (t.includes('petg')) {
    return { tool: 'set_print_settings', args: { filamentId: 'petg-black', nozzleC: 245, bedC: 85 } }
  }
  if (/\bpla\b/.test(t)) {
    return { tool: 'set_print_settings', args: { filamentId: 'pla-skin', nozzleC: 205, bedC: 60 } }
  }
  return null
}
