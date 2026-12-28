import type { ModelKind, PrintSettings, TextureMode } from '../types'
import type { PatternId } from '../pattern/futuristic'

export interface StudioActions {
  addModel(kind: ModelKind): void
  setRecipe(id: string, recipeId: string): void
  setTextureMode(id: string, m: TextureMode): void
  setColorPattern(id: string, pattern: 'wood' | PatternId): void
  setPatternRelief(id: string, relief: 'flat' | 'low' | 'high'): void
  regenerate(id: string): void
  autoOrient(id: string): void
  setSupports(id: string, on: boolean): void
  setPrint(patch: Partial<PrintSettings>): void
  exportSelected(format: 'stl' | '3mf' | 'gcode'): void
  select(id: string): void
}

export const TOOL_DEFS = [
  {
    type: 'function',
    function: {
      name: 'generate_model',
      description: 'Generate and add a model to the studio scene.',
      parameters: {
        type: 'object',
        properties: {
          kind: {
            type: 'string',
            enum: ['test-tile', 'vase', 'storage-box', 'coaster', 'phone-stand', 'planter', 'flower-pot', 'flower-pot-cover', 'wall-hook', 'nameplate'],
            description: 'The kind of model to generate.',
          },
        },
        required: ['kind'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'set_recipe',
      description: 'Apply a wood recipe to an object.',
      parameters: {
        type: 'object',
        properties: {
          objectId: { type: 'string', description: 'Object id, or __selected__ for the selected object.' },
          recipeId: { type: 'string', description: 'Wood recipe id.' },
        },
        required: ['objectId', 'recipeId'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'set_texture_mode',
      description: 'Set the wood texture mode of an object.',
      parameters: {
        type: 'object',
        properties: {
          objectId: { type: 'string', description: 'Object id, or __selected__ for the selected object.' },
          mode: { type: 'string', enum: ['full', 'simple', 'none'], description: 'Texture mode.' },
        },
        required: ['objectId', 'mode'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'set_color_pattern',
      description: 'Choose the color pattern family: wood recipes, or the futuristic PETG pattern (black background, green/white pattern, color only with no surface texture).',
      parameters: {
        type: 'object',
        properties: {
          objectId: { type: 'string', description: 'Object id, or __selected__ for the selected object.' },
          pattern: { type: 'string', enum: ['wood', 'futuristic', 'camo', 'geo-facets', 'waves', 'hex-grid', 'pixel-mosaic', 'terrazzo', 'marble', 'herringbone', 'strata', 'granite'], description: 'Pattern: wood, a PETG pattern, or a non-wood PLA pattern.' },
        },
        required: ['objectId', 'pattern'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'set_pattern_relief',
      description: 'Set physical surface relief for a PETG/PLA pattern: flat (color only), low (coarse relief, fine with a 0.4 mm nozzle), high (fine detail, needs 0.25 mm nozzle and 0.1 mm layers or finer).',
      parameters: {
        type: 'object',
        properties: {
          objectId: { type: 'string', description: 'Object id, or __selected__ for the selected object.' },
          relief: { type: 'string', enum: ['flat', 'low', 'high'], description: 'Relief level.' },
        },
        required: ['objectId', 'relief'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'regenerate_texture',
      description: 'Regenerate the wood grain texture of an object with a new seed.',
      parameters: {
        type: 'object',
        properties: {
          objectId: { type: 'string', description: 'Object id, or __selected__ for the selected object.' },
        },
        required: ['objectId'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'auto_orient',
      description: 'Auto-orient an object so it lies flat on the build plate.',
      parameters: {
        type: 'object',
        properties: {
          objectId: { type: 'string', description: 'Object id, or __selected__ for the selected object.' },
        },
        required: ['objectId'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'set_supports',
      description: 'Turn supports on or off for an object.',
      parameters: {
        type: 'object',
        properties: {
          objectId: { type: 'string', description: 'Object id, or __selected__ for the selected object.' },
          on: { type: 'boolean', description: 'True to enable supports, false to disable them.' },
        },
        required: ['objectId', 'on'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'set_print_settings',
      description: 'Update print settings.',
      parameters: {
        type: 'object',
        properties: {
          filamentId: { type: 'string', description: 'Filament id.' },
          nozzleC: { type: 'number', description: 'Nozzle temperature in Celsius.' },
          bedC: { type: 'number', description: 'Bed temperature in Celsius.' },
          layerHeightMm: { type: 'number', description: 'Layer height in mm.' },
          lineWidthMm: { type: 'number', description: 'Line width in mm.' },
          wallCount: { type: 'number', description: 'Wall count.' },
          infillPct: { type: 'number', description: 'Infill percentage 0-100.' },
          supports: { type: 'boolean', description: 'Enable supports.' },
          brim: { type: 'boolean', description: 'Enable brim.' },
          speedMmS: { type: 'number', description: 'Print speed in mm/s.' },
        },
        required: [],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'export_model',
      description: 'Export the selected model.',
      parameters: {
        type: 'object',
        properties: {
          format: { type: 'string', enum: ['stl', '3mf', 'gcode'], description: 'Export format.' },
        },
        required: ['format'],
      },
    },
  },
]

export function executeTool(name: string, args: Record<string, unknown>, a: StudioActions): string {
  const objectId = String(args.objectId ?? args.id ?? '__selected__')
  switch (name) {
    case 'generate_model': {
      const kind = String(args.kind ?? '') as ModelKind
      a.addModel(kind)
      return `Added model: ${kind}`
    }
    case 'set_recipe': {
      const recipeId = String(args.recipeId ?? args.recipe ?? '')
      a.setRecipe(objectId, recipeId)
      return `Set recipe ${recipeId} on ${objectId}`
    }
    case 'set_texture_mode': {
      const mode = String(args.mode ?? args.textureMode ?? '') as TextureMode
      a.setTextureMode(objectId, mode)
      return `Set texture mode ${mode} on ${objectId}`
    }
    case 'set_color_pattern': {
      const raw = String(args.pattern ?? '')
      const known = ['futuristic', 'camo', 'geo-facets', 'waves', 'hex-grid', 'pixel-mosaic', 'terrazzo', 'marble', 'herringbone', 'strata', 'granite']
      const pattern = (known.includes(raw) ? raw : 'wood') as 'wood' | PatternId
      a.setColorPattern(objectId, pattern)
      return `Set color pattern ${pattern} on ${objectId}`
    }
    case 'set_pattern_relief': {
      const raw = String(args.relief ?? '')
      const relief = raw === 'low' || raw === 'high' ? raw : 'flat'
      a.setPatternRelief(objectId, relief)
      return `Set pattern relief ${relief} on ${objectId}`
    }
    case 'regenerate_texture': {
      a.regenerate(objectId)
      return `Regenerated texture on ${objectId}`
    }
    case 'auto_orient': {
      a.autoOrient(objectId)
      return `Auto-oriented ${objectId}`
    }
    case 'set_supports': {
      const raw = args.on ?? args.supports ?? args.enabled
      const on = raw === true || raw === 'true' || raw === 'on'
      a.setSupports(objectId, on)
      return `Supports ${on ? 'on' : 'off'} for ${objectId}`
    }
    case 'set_print_settings': {
      const patch =
        typeof args.patch === 'object' && args.patch !== null
          ? (args.patch as Partial<PrintSettings>)
          : (args as Partial<PrintSettings>)
      a.setPrint(patch)
      return 'Updated print settings'
    }
    case 'export_model': {
      const format = String(args.format ?? 'stl') as 'stl' | '3mf' | 'gcode'
      a.exportSelected(format)
      return `Exported model as ${format}`
    }
    default:
      return `Unknown tool: ${name}`
  }
}
