import type * as THREE from 'three'

interface Tri {
  ax: number; ay: number; az: number
  bx: number; by: number; bz: number
  cx: number; cy: number; cz: number
}

function readTriangles(geometry: THREE.BufferGeometry): Tri[] {
  const pos = geometry.getAttribute('position')
  if (!pos) return []
  const tris: Tri[] = []
  const index = geometry.getIndex()
  const push = (i0: number, i1: number, i2: number) => {
    tris.push({
      ax: pos.getX(i0), ay: pos.getY(i0), az: pos.getZ(i0),
      bx: pos.getX(i1), by: pos.getY(i1), bz: pos.getZ(i1),
      cx: pos.getX(i2), cy: pos.getY(i2), cz: pos.getZ(i2),
    })
  }
  if (index) {
    for (let i = 0; i + 2 < index.count; i += 3) push(index.getX(i), index.getX(i + 1), index.getX(i + 2))
  } else {
    for (let i = 0; i + 2 < pos.count; i += 3) push(i, i + 1, i + 2)
  }
  return tris
}

export function exportSTL(
  geometry: THREE.BufferGeometry,
  name: string,
  settings?: { nozzleC: number; bedC: number; infillPct: number; infillPattern: string },
): Blob {
  const tris = readTriangles(geometry)
  const buffer = new ArrayBuffer(84 + tris.length * 50)
  const view = new DataView(buffer)
  const stamp = settings ? ` nozzle=${settings.nozzleC}C bed=${settings.bedC}C plastic=${settings.infillPct}% ${settings.infillPattern}` : ''
  const headerText = `KobraWoodStudio ${name}${stamp}`.slice(0, 80)
  for (let i = 0; i < headerText.length; i++) view.setUint8(i, headerText.charCodeAt(i) & 0x7f)
  view.setUint32(80, tris.length, true)
  let offset = 84
  for (const t of tris) {
    const ux = t.bx - t.ax
    const uy = t.by - t.ay
    const uz = t.bz - t.az
    const vx = t.cx - t.ax
    const vy = t.cy - t.ay
    const vz = t.cz - t.az
    let nx = uy * vz - uz * vy
    let ny = uz * vx - ux * vz
    let nz = ux * vy - uy * vx
    const len = Math.hypot(nx, ny, nz)
    if (len > 0) {
      nx /= len
      ny /= len
      nz /= len
    } else {
      nx = 0
      ny = 0
      nz = 0
    }
    view.setFloat32(offset, nx, true); offset += 4
    view.setFloat32(offset, ny, true); offset += 4
    view.setFloat32(offset, nz, true); offset += 4
    view.setFloat32(offset, t.ax, true); offset += 4
    view.setFloat32(offset, t.ay, true); offset += 4
    view.setFloat32(offset, t.az, true); offset += 4
    view.setFloat32(offset, t.bx, true); offset += 4
    view.setFloat32(offset, t.by, true); offset += 4
    view.setFloat32(offset, t.bz, true); offset += 4
    view.setFloat32(offset, t.cx, true); offset += 4
    view.setFloat32(offset, t.cy, true); offset += 4
    view.setFloat32(offset, t.cz, true); offset += 4
    view.setUint16(offset, 0, true); offset += 2
  }
  return new Blob([buffer], { type: 'model/stl' })
}
