import { CubicBezierCurve, DataTexture, ExtrudeGeometry, LinearFilter, Shape, Vector2, type BufferGeometry } from 'three'
import { OPENING, SHADE_OFFSET } from './dimensions'
import { arc, joined, plate, turned, type Point } from './geometry'

/** Around the shade's axis, +y up, the opening at the bottom. */
const SHEET = 0.0012
const ROLL = 0.0019
const NECK = { radius: 0.0168, bottom: 0.006, top: 0.0178 }
const SLOTS = 14

/** The bulb hangs with its lower end level with the light it stands for. */
export const BULB_Y = -0.0135
const BULB_RADIUS = 0.0165

/** The bell's outline, from just above the rolled rim up to the step under the neck. */
function bell(inset: number, steps: number): Point[] {
  const curve = new CubicBezierCurve(
    new Vector2(OPENING.radius - 0.0006 - inset, OPENING.y + ROLL),
    new Vector2(OPENING.radius - 0.004 - inset, -0.016 - inset * 0.5),
    new Vector2(0.043 - inset, 0.0035 - inset),
    new Vector2(0.0205, 0.0048 - inset),
  )
  return curve.getPoints(steps).map(({ x, y }) => [x, y])
}

/** The enameled outside: rolled rim, bell, stepped neck and cap. */
export function createShell() {
  const { radius, bottom, top } = NECK
  return turned(
    [
      // The rim's sheet is rolled into a bead that starts inside and comes round underneath.
      ...arc([OPENING.radius - ROLL * 0.5, OPENING.y], [ROLL, ROLL], -230, 62, 10),
      ...bell(0, 18),
      [0.0192, 0.0053],
      [radius + 0.0006, bottom - 0.0003],
      [radius, bottom + 0.0006],
      [radius, top - 0.0036],
      // The cap overhangs the vented neck a little.
      [radius + 0.0003, top - 0.0035],
      [radius + 0.0012, top - 0.0033],
      [radius + 0.0013, top - 0.002],
      ...arc([radius - 0.0009, top - 0.0019], [0.0022, 0.0019], 10, 90, 3),
      [0.0085, top + 0.0002],
      [0, top + 0.0003],
    ],
    64,
  )
}

/** Listed from the neck down to the rim, so the faces point inward. */
const LINING: Point[] = [[0, 0.0036], [0.012, 0.0036], ...bell(SHEET, 14).reverse(), [OPENING.radius - ROLL * 0.9 - 0.0006, OPENING.y + 0.0008]]

/** The white enamel inside. */
export const createLining = () => turned(LINING, 64)

/**
 * What the bulb throws on the lining, along the lining's outline: brightest beside
 * the bulb, falling with distance and angle toward the rim, and warmer as it goes,
 * since what reaches the rim has bounced more.
 */
export function createLiningGlow() {
  const light = LINING.map(([x, y], index) => {
    const [beforeX, beforeY] = LINING[Math.max(0, index - 1)]
    const [afterX, afterY] = LINING[Math.min(LINING.length - 1, index + 1)]
    const length = Math.hypot(afterX - beforeX, afterY - beforeY)
    const distance = Math.hypot(x, y - BULB_Y)
    // The inward normal is the outline's direction turned a quarter.
    const facing = (((beforeY - afterY) / length) * x + ((afterX - beforeX) / length) * (y - BULB_Y)) / distance
    return Math.max(0.15, Math.abs(facing)) * (BULB_RADIUS / distance) ** 2
  })
  const brightest = Math.max(...light)
  const data = new Uint8Array(LINING.length * 4)
  light.forEach((value, index) => {
    // The bounces inside the bell fill in what the bulb does not reach.
    const level = 0.24 + 0.76 * Math.sqrt(value / brightest)
    data.set([255 * level, 255 * level ** 1.18, 255 * level ** 1.6, 255].map(Math.round), index * 4)
  })
  // The lathe's v runs evenly over the outline's points, one row each.
  const texture = new DataTexture(data, 1, LINING.length)
  texture.magFilter = LinearFilter
  texture.minFilter = LinearFilter
  texture.needsUpdate = true
  return texture
}

/** A globe LED: a frosted sphere drawn in to its neck. */
export function createBulb() {
  return turned([...arc([0, BULB_Y], [BULB_RADIUS, BULB_RADIUS], -90, 52, 14), [0.0088, BULB_Y + 0.0148], [0.0082, BULB_Y + 0.0165]], 28)
}

/** The porcelain socket between the bulb and the neck. */
export const createSocket = () => turned([[0.0092, 0.0005], [0.0102, 0.001], [0.0104, 0.004]], 32)

/** The vent slots around the neck: dark by day, a warm glow when the bulb burns behind them. */
export function createVents() {
  const half = 0.0011
  const low = NECK.bottom + 0.0024
  const high = NECK.top - 0.0058
  const shape = new Shape()
  shape.absarc(0, high, half, 0, Math.PI, false)
  shape.absarc(0, low, half, Math.PI, Math.PI * 2, false)
  const slots: BufferGeometry[] = []
  for (let index = 0; index < SLOTS; index += 1) {
    const slot = new ExtrudeGeometry(shape, { depth: 0.0003, bevelEnabled: false, curveSegments: 3 })
    slot.translate(0, 0, NECK.radius - 0.0002)
    slot.rotateY((index / SLOTS) * Math.PI * 2)
    slots.push(slot)
  }
  return joined(slots)
}

/** The steel tongue from the cap up to the wrist's bolt, in the shade's frame. */
export function createHanger() {
  const parts = [plate([[0, NECK.top - 0.001], [0, SHADE_OFFSET]], 0.0052, 0.0122, 0.0005), turned([[0.0098, NECK.top - 0.0002], [0.0098, NECK.top + 0.0012], [0.0092, NECK.top + 0.0018], [0, NECK.top + 0.0018]], 28)]
  return joined(parts)
}
