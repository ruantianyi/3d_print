import * as THREE from 'three'

function parseBinarySTL(buffer: ArrayBuffer, triangleCount: number): number[] {
  const view = new DataView(buffer)
  const positions: number[] = []
  let offset = 84
  for (let i = 0; i < triangleCount; i++) {
    // Skip facet normal (3 floats).
    offset += 12
    for (let v = 0; v < 3; v++) {
      positions.push(view.getFloat32(offset, true), view.getFloat32(offset + 4, true), view.getFloat32(offset + 8, true))
      offset += 12
    }
    // Attribute byte count.
    offset += 2
  }
  return positions
}

function parseAsciiSTL(text: string): number[] {
  const positions: number[] = []
  const lines = text.split(/\r?\n/)
  for (const line of lines) {
    const trimmed = line.trim()
    if (!trimmed.startsWith('vertex')) continue
    const parts = trimmed.split(/\s+/)
    if (parts.length < 4) continue
    const x = Number(parts[1])
    const y = Number(parts[2])
    const z = Number(parts[3])
    if (Number.isFinite(x) && Number.isFinite(y) && Number.isFinite(z)) positions.push(x, y, z)
  }
  return positions
}

function isBinarySTL(buffer: ArrayBuffer): boolean {
  if (buffer.byteLength < 84) return false
  const view = new DataView(buffer)
  const triangleCount = view.getUint32(80, true)
  return buffer.byteLength === 84 + triangleCount * 50
}

export function importSTL(buffer: ArrayBuffer): THREE.BufferGeometry {
  let positions: number[]
  if (isBinarySTL(buffer)) {
    const view = new DataView(buffer)
    const triangleCount = view.getUint32(80, true)
    positions = parseBinarySTL(buffer, triangleCount)
  } else {
    const text = new TextDecoder('utf-8').decode(buffer)
    // ASCII STL starts with "solid"; anything else that fits binary size was handled above.
    if (/^\s*solid/i.test(text) && text.includes('facet')) {
      positions = parseAsciiSTL(text)
    } else if (buffer.byteLength >= 84) {
      // Fall back to binary using the declared triangle count when size is plausible.
      const view = new DataView(buffer)
      const triangleCount = view.getUint32(80, true)
      const expected = 84 + triangleCount * 50
      if (triangleCount > 0 && buffer.byteLength >= Math.min(expected, buffer.byteLength) && expected <= buffer.byteLength + 50) {
        positions = parseBinarySTL(buffer, triangleCount)
      } else {
        positions = parseAsciiSTL(text)
      }
    } else {
      positions = parseAsciiSTL(text)
    }
  }
  const geometry = new THREE.BufferGeometry()
  const arr = new Float32Array(positions)
  geometry.setAttribute('position', new THREE.BufferAttribute(arr, 3))
  geometry.computeVertexNormals()
  geometry.computeBoundingBox()
  geometry.computeBoundingSphere()
  return geometry
}
