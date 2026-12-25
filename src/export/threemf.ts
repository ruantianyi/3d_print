import JSZip from 'jszip'
import type * as THREE from 'three'
import { PRINTER } from '../printer'
import type { PrintSettings, TextureMode, WoodRecipe } from '../types'

function escapeXml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;')
}

function fmt(n: number): string {
  return Number.isFinite(n) ? String(Math.round(n * 10000) / 10000) : '0'
}

function meshXml(geometry: THREE.BufferGeometry): { vertices: string; triangles: string } {
  const pos = geometry.getAttribute('position')
  if (!pos) return { vertices: '', triangles: '' }
  const v: string[] = []
  for (let i = 0; i < pos.count; i++) {
    v.push(`<vertex x="${fmt(pos.getX(i))}" y="${fmt(pos.getY(i))}" z="${fmt(pos.getZ(i))}"/>`)
  }
  const t: string[] = []
  const index = geometry.getIndex()
  if (index) {
    for (let i = 0; i + 2 < index.count; i += 3) {
      t.push(`<triangle v1="${index.getX(i)}" v2="${index.getX(i + 1)}" v3="${index.getX(i + 2)}"/>`)
    }
  } else {
    for (let i = 0; i + 2 < pos.count; i += 3) {
      t.push(`<triangle v1="${i}" v2="${i + 1}" v3="${i + 2}"/>`)
    }
  }
  return { vertices: v.join(''), triangles: t.join('') }
}

export function export3MF(objects: { name: string; geometry: THREE.BufferGeometry; recipe: WoodRecipe; settings: PrintSettings; seed: number; textureMode: TextureMode }[]): Promise<Blob> {
  const zip = new JSZip()
  zip.file(
    '[Content_Types].xml',
    '<?xml version="1.0" encoding="UTF-8"?>' +
      '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">' +
      '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>' +
      '<Default Extension="model" ContentType="application/vnd.ms-package.3dmanufacturing-3dmodel+xml"/>' +
      '<Default Extension="json" ContentType="application/json"/>' +
      '</Types>',
  )
  zip.file(
    '_rels/.rels',
    '<?xml version="1.0" encoding="UTF-8"?>' +
      '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
      '<Relationship Target="/3D/3dmodel.model" Id="rel0" Type="http://schemas.microsoft.com/3dmanufacturing/2013/01/3dmodel"/>' +
      '</Relationships>',
  )
  const objectsXml: string[] = []
  const buildItems: string[] = []
  objects.forEach((obj, i) => {
    const id = i + 1
    const { vertices, triangles } = meshXml(obj.geometry)
    objectsXml.push(
      `<object id="${id}" name="${escapeXml(obj.name)}" type="model"><mesh><vertices>${vertices}</vertices><triangles>${triangles}</triangles></mesh></object>`,
    )
    buildItems.push(`<item objectid="${id}"/>`)
  })
  const model =
    '<?xml version="1.0" encoding="UTF-8"?>' +
    '<model unit="millimeter" xml:lang="en-US" xmlns="http://schemas.microsoft.com/3dmanufacturing/core/2015/02">' +
    `<resources>${objectsXml.join('')}</resources>` +
    `<build>${buildItems.join('')}</build>` +
    '</model>'
  zip.file('3D/3dmodel.model', model)
  const metadata = {
    printer: PRINTER,
    settings: objects.length > 0 ? objects[0].settings : null,
    recipes: objects.map((o) => ({ id: o.recipe.id, channels: o.recipe.channels, seed: o.seed, textureMode: o.textureMode })),
  }
  zip.file('Metadata/kobra-wood-studio.json', JSON.stringify(metadata, null, 2))
  return zip.generateAsync({ type: 'blob', mimeType: 'model/3mf' })
}
