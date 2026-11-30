import { BufferAttribute, BufferGeometry, CatmullRomCurve3, Vector3 } from 'three'
import { STICKER_SIZE } from '../../sticker/Sticker3D'

/**
 * Notebook-local meters: the spine is the z axis, pages open to ±x, y is up and
 * 0 is the surface the notebook lies on. A sheet point (u, v) is u from the
 * spine and v along it (same direction as z).
 */
export const PAGE_WIDTH = 0.148
export const PAGE_HEIGHT = 0.21
export const COVER = { thickness: 0.0022, width: 0.154, height: 0.218 } as const

/**
 * The notebook is nearly new: a thin stack on the left, a thick one on the right.
 * Both dip into the gutter, where the pages bend down to the spine.
 */
const GUTTER = 0.011
export const rightTop = (u: number) => COVER.thickness + 0.006 - 0.0052 * Math.exp(-u / GUTTER)
export const leftTop = (u: number) => COVER.thickness + 0.0012 - 0.0004 * Math.exp(-u / GUTTER)

/** The GORM page's Flight sticker, beside the page title. */
export const NOTEBOOK_STICKER = { u: 0.118, v: -0.072, spin: 0.22, size: STICKER_SIZE } as const

const STACK_SEGMENTS = 28
const EDGE_STRIPES = 0.006

/**
 * One page stack: a top surface curved by `top` (group 0, the page texture) and
 * the outer, head and tail edges (group 1, stacked paper). `side` is +1 for the
 * right stack and −1 for the left one.
 */
export function createStackGeometry(top: (u: number) => number, side: 1 | -1): BufferGeometry {
  const positions: number[] = []
  const uvs: number[] = []
  const indices: number[] = []
  const halfHeight = PAGE_HEIGHT / 2
  // Denser near the spine, where the gutter curve lives.
  const us = Array.from({ length: STACK_SEGMENTS + 1 }, (_, index) => PAGE_WIDTH * (index / STACK_SEGMENTS) ** 1.5)

  const vertex = (u: number, y: number, z: number, uvX: number, uvY: number) => {
    positions.push(side * u, y, z)
    uvs.push(uvX, uvY)
    return positions.length / 3 - 1
  }
  // Faces are wound counter-clockwise seen from outside; mirroring x flips that.
  const quad = (a: number, b: number, c: number, d: number) => {
    if (side === 1) indices.push(a, b, c, a, c, d)
    else indices.push(a, c, b, a, d, c)
  }

  const pageU = (u: number) => (side === 1 ? u / PAGE_WIDTH : 1 - u / PAGE_WIDTH)
  for (let index = 0; index < us.length - 1; index += 1) {
    const [u0, u1] = [us[index], us[index + 1]]
    const tail0 = vertex(u0, top(u0), halfHeight, pageU(u0), 0)
    const tail1 = vertex(u1, top(u1), halfHeight, pageU(u1), 0)
    const head1 = vertex(u1, top(u1), -halfHeight, pageU(u1), 1)
    const head0 = vertex(u0, top(u0), -halfHeight, pageU(u0), 1)
    quad(tail0, tail1, head1, head0)
  }
  const topCount = indices.length

  const floor = COVER.thickness
  const stripe = (y: number) => (y - floor) / EDGE_STRIPES
  for (const z of [halfHeight, -halfHeight]) {
    for (let index = 0; index < us.length - 1; index += 1) {
      const [u0, u1] = [us[index], us[index + 1]]
      const a = vertex(u0, floor, z, u0 / PAGE_WIDTH, 0)
      const b = vertex(u1, floor, z, u1 / PAGE_WIDTH, 0)
      const c = vertex(u1, top(u1), z, u1 / PAGE_WIDTH, stripe(top(u1)))
      const d = vertex(u0, top(u0), z, u0 / PAGE_WIDTH, stripe(top(u0)))
      if (z > 0) quad(a, b, c, d)
      else quad(b, a, d, c)
    }
  }
  const outer = top(PAGE_WIDTH)
  quad(
    vertex(PAGE_WIDTH, floor, halfHeight, 0, 0),
    vertex(PAGE_WIDTH, floor, -halfHeight, 1, 0),
    vertex(PAGE_WIDTH, outer, -halfHeight, 1, stripe(outer)),
    vertex(PAGE_WIDTH, outer, halfHeight, 0, stripe(outer)),
  )

  const geometry = new BufferGeometry()
  geometry.setAttribute('position', new BufferAttribute(new Float32Array(positions), 3))
  geometry.setAttribute('uv', new BufferAttribute(new Float32Array(uvs), 2))
  geometry.setIndex(indices)
  geometry.addGroup(0, topCount, 0)
  geometry.addGroup(topCount, indices.length - topCount, 1)
  geometry.computeVertexNormals()
  return geometry
}

export const SHEET_SEGMENTS = { u: 40, v: 30 } as const

/**
 * The turning sheet's grid: (u, v) rest points for the page-curl math, and the
 * two UV sets (the back is a left page, so its texture runs the other way).
 */
export function createSheetGrid() {
  const { u: columns, v: rows } = SHEET_SEGMENTS
  const count = (columns + 1) * (rows + 1)
  const points = new Float32Array(count * 2)
  const front = new Float32Array(count * 2)
  const back = new Float32Array(count * 2)
  const index: number[] = []
  for (let row = 0; row <= rows; row += 1) {
    for (let column = 0; column <= columns; column += 1) {
      const i = row * (columns + 1) + column
      const s = column / columns
      const t = row / rows
      points[i * 2] = s * PAGE_WIDTH
      points[i * 2 + 1] = (t - 0.5) * PAGE_HEIGHT
      front.set([s, 1 - t], i * 2)
      back.set([1 - s, 1 - t], i * 2)
      if (row < rows && column < columns) {
        const next = i + columns + 1
        // Counter-clockwise seen from +y while the sheet lies on the right.
        index.push(i, next, i + 1, i + 1, next, next + 1)
      }
    }
  }
  return { points, front, back, index, count }
}

/**
 * The ribbon bookmark: out of the gutter at the tail, over the cover's edge
 * and onto the surface, ending in a swallowtail.
 */
export function createRibbonGeometry(): BufferGeometry {
  const curve = new CatmullRomCurve3([
    new Vector3(0, leftTop(0) + 0.0003, 0.086),
    new Vector3(0.0003, 0.0036, 0.102),
    new Vector3(0.0009, 0.0024, 0.1102),
    new Vector3(0.0024, 0.0004, 0.1168),
    new Vector3(0.0065, 0.0002, 0.134),
    new Vector3(0.0128, 0.0002, 0.153),
    new Vector3(0.0158, 0.0002, 0.166),
  ])
  const samples = 48
  const halfWidth = 0.0034
  const positions: number[] = []
  const indices: number[] = []
  const up = new Vector3(0, 1, 0)
  for (let index = 0; index <= samples; index += 1) {
    const t = index / samples
    const point = curve.getPointAt(t)
    const tangent = curve.getTangentAt(t)
    const across = new Vector3().crossVectors(up, tangent).normalize().multiplyScalar(halfWidth)
    // The swallowtail: the middle of the last cut falls short of its corners.
    const notch = index === samples ? tangent.clone().multiplyScalar(-0.0045) : new Vector3()
    positions.push(...point.clone().sub(across).toArray(), ...point.clone().add(notch).toArray(), ...point.clone().add(across).toArray())
    if (index < samples) {
      const a = index * 3
      const b = a + 3
      indices.push(a, b, a + 1, a + 1, b, b + 1, a + 1, b + 1, a + 2, a + 2, b + 1, b + 2)
    }
  }
  const geometry = new BufferGeometry()
  geometry.setAttribute('position', new BufferAttribute(new Float32Array(positions), 3))
  geometry.setIndex(indices)
  geometry.computeVertexNormals()
  return geometry
}
