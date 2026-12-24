import { BufferGeometry, Float32BufferAttribute } from 'three'
import { PASS, TEAR } from './passArt'

/** The card's thickness, in meters like the rest of this geometry. */
export const PASS_THICKNESS = 0.0005
const ROWS = 10

/** Half the card's height at `x` millimeters from its left edge: less at the round corners and the notches. */
function halfHeight(x: number): number {
  const fromEnd = Math.min(x, PASS.width - x)
  const cornerInset = fromEnd < PASS.corner ? PASS.corner - Math.sqrt(PASS.corner ** 2 - (PASS.corner - fromEnd) ** 2) : 0
  const fromTear = Math.abs(x - TEAR.x)
  const notchInset = fromTear < TEAR.notch ? Math.sqrt(TEAR.notch ** 2 - fromTear ** 2) : 0
  return PASS.height / 2 - cornerInset - notchInset
}

/** A card that has been in a pocket: its left end, the front corner most, lifts off the desk by a few millimeters. */
function lift(x: number, z: number): number {
  const bent = Math.max(0, (-x - 0.034 + 0.35 * z) / 0.05)
  return 0.0024 * bent * bent
}

/**
 * The boarding pass, lying in the local xz plane around its center with its print
 * facing +y: a sheet with thickness, round corners and the notched tear line.
 */
export function createPassGeometry(): BufferGeometry {
  // Columns: every few millimeters, closer together where the outline curves.
  const columns = new Set<number>()
  for (let x = 0; x <= PASS.width; x += 5) columns.add(x)
  for (let step = 0; step <= 10; step += 1) {
    const share = 1 - Math.cos((step / 10) * (Math.PI / 2))
    columns.add(PASS.corner * share)
    columns.add(PASS.width - PASS.corner * share)
  }
  for (let step = 0; step <= 16; step += 1) columns.add(TEAR.x - TEAR.notch * Math.cos((step / 16) * Math.PI))
  const xs = [...columns].sort((a, b) => a - b)

  const positions: number[] = []
  const uvs: number[] = []
  const index: number[] = []
  const add = (x: number, z: number, height: number, printed: boolean) => {
    const [localX, localZ] = [(x - PASS.width / 2) / 1000, z / 1000]
    positions.push(localX, lift(localX, localZ) + height, localZ)
    // Edges and back take the color of a bare spot on the card.
    if (printed) uvs.push(x / PASS.width, 0.5 - z / PASS.height)
    else uvs.push(0.02, 0.5)
    return positions.length / 3 - 1
  }

  for (const top of [true, false]) {
    const start = positions.length / 3
    for (const x of xs) for (let row = 0; row <= ROWS; row += 1) add(x, halfHeight(x) * ((2 * row) / ROWS - 1), top ? PASS_THICKNESS : 0, top)
    for (let column = 0; column < xs.length - 1; column += 1) {
      for (let row = 0; row < ROWS; row += 1) {
        const a = start + column * (ROWS + 1) + row
        const [b, c, d] = [a + 1, a + ROWS + 1, a + ROWS + 2]
        if (top) index.push(a, b, c, b, d, c)
        else index.push(a, c, b, b, c, d)
      }
    }
  }
  // The edge all the way round, with its own vertices so it stays crisp.
  const outline = [...xs.map((x) => [x, halfHeight(x)] as const), ...[...xs].reverse().map((x) => [x, -halfHeight(x)] as const)]
  const start = positions.length / 3
  for (const [x, z] of [...outline, outline[0]]) {
    add(x, z, 0, false)
    add(x, z, PASS_THICKNESS, false)
  }
  for (let side = 0; side < outline.length; side += 1) {
    const a = start + side * 2
    index.push(a, a + 2, a + 1, a + 1, a + 2, a + 3)
  }

  const geometry = new BufferGeometry()
  geometry.setAttribute('position', new Float32BufferAttribute(positions, 3))
  geometry.setAttribute('uv', new Float32BufferAttribute(uvs, 2))
  geometry.setIndex(index)
  geometry.computeVertexNormals()
  return geometry
}
