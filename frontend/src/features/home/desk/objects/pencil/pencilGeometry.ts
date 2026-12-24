import { BufferAttribute, BufferGeometry, LatheGeometry, Vector2 } from 'three'

/** A hexagonal pencil along x, its axis at the origin, meters. The point is at +x. */
export const ACROSS_FLATS = 0.0072
const APOTHEM = ACROSS_FLATS / 2
const TIP_X = 0.0875
const END_X = -0.0875
/** The sharpener's cone: its half-angle, and the graphite's radius where it leaves the wood. */
const SHARPENED = Math.tan((10.5 * Math.PI) / 180)
const LEAD_RADIUS = 0.00115
/** The point has been written with. */
const BLUNT = 0.00032
/** The lacquered edges are softened by this radius, so each one catches a line of light. */
const EDGE = 0.00045

const ERASER = 0.0085
const FERRULE = 0.0135
/** Where the lacquered wood goes into the ferrule. */
export const BODY_START = END_X + ERASER + FERRULE
/** The cone's own (unblunted) apex, a little beyond the tip. */
const APEX_X = TIP_X + BLUNT / SHARPENED - BLUNT * 0.6
const coneX = (radius: number) => APEX_X - radius / SHARPENED

const FACE = Math.PI / 3
/** Samples across one flat and around one softened edge. */
const FLAT_STEPS = 14
const EDGE_STEPS = 4

type Rim = { y: number; z: number; ny: number; nz: number; radius: number }

/** The lacquered outline, counter-clockwise seen from the point, starting on the flat that faces down. */
function outline(): Rim[] {
  const rim: Rim[] = []
  const inner = APOTHEM - EDGE
  /** Half of a flat, up to where its softened edge begins. */
  const reach = inner * Math.tan(FACE / 2)
  const push = (y: number, z: number, angle: number) => rim.push({ y, z, ny: Math.cos(angle), nz: Math.sin(angle), radius: Math.hypot(y, z) })
  for (let face = 0; face < 6; face += 1) {
    const angle = Math.PI + face * FACE
    const [c, s] = [Math.cos(angle), Math.sin(angle)]
    for (let step = 0; step <= FLAT_STEPS; step += 1) {
      const along = reach * ((2 * step) / FLAT_STEPS - 1)
      push(APOTHEM * c - along * s, APOTHEM * s + along * c, angle)
    }
    const [cx, cz] = [inner * c - reach * s, inner * s + reach * c]
    for (let step = 1; step < EDGE_STEPS; step += 1) {
      const turned = angle + (FACE * step) / EDGE_STEPS
      push(cx + EDGE * Math.cos(turned), cz + EDGE * Math.sin(turned), turned)
    }
  }
  rim.push(rim[0])
  return rim
}

/** Rows of points around the axis, joined into a surface. */
function loft(rows: ReadonlyArray<ReadonlyArray<{ position: readonly number[]; normal: readonly number[]; uv: readonly number[] }>>) {
  const count = rows[0].length
  const index: number[] = []
  for (let row = 0; row < rows.length - 1; row += 1) {
    for (let step = 0; step < count - 1; step += 1) {
      const a = row * count + step
      index.push(a, a + 1, a + count, a + count, a + 1, a + count + 1)
    }
  }
  const points = rows.flat()
  const geometry = new BufferGeometry()
  geometry.setAttribute('position', new BufferAttribute(new Float32Array(points.flatMap((point) => point.position)), 3))
  geometry.setAttribute('normal', new BufferAttribute(new Float32Array(points.flatMap((point) => point.normal)), 3))
  geometry.setAttribute('uv', new BufferAttribute(new Float32Array(points.flatMap((point) => point.uv)), 2))
  geometry.setIndex(index)
  return geometry
}

/**
 * The lacquered body. A sharpener cuts a cone out of the hexagon, so the lacquer
 * reaches furthest toward the point along the middle of each flat: six scallops.
 */
export function createBodyGeometry(): BufferGeometry {
  const rim = outline()
  const at = (x: (point: Rim) => number) =>
    rim.map((point, index) => ({ position: [x(point), point.y, point.z], normal: [0, point.ny, point.nz], uv: [x(point), index / rim.length] }))
  const shoulder = rim.map((point) => ({ position: [BODY_START, point.y * 0.8, point.z * 0.8], normal: [-1, 0, 0], uv: [0, 0] }))
  const back = rim.map((point) => ({ position: [BODY_START, point.y, point.z], normal: [-1, 0, 0], uv: [0, 0] }))
  return loft([shoulder, back, at(() => BODY_START), at((point) => coneX(point.radius))])
}

/** The bare cedar, from the lacquer's scalloped edge to the graphite. `u` runs around, `v` toward the point. */
export function createWoodGeometry(): BufferGeometry {
  const rim = outline()
  const axial = Math.sin(Math.atan(SHARPENED))
  const radial = Math.cos(Math.atan(SHARPENED))
  const rows = [0, 0.33, 0.66, 1].map((toward) =>
    rim.map((point, index) => {
      const radius = point.radius + (LEAD_RADIUS - point.radius) * toward
      const [y, z] = [point.y / point.radius, point.z / point.radius]
      return {
        position: [coneX(radius), y * radius, z * radius],
        normal: [axial, y * radial, z * radial],
        uv: [index / (rim.length - 1), (coneX(radius) - coneX(0.0042)) / (coneX(LEAD_RADIUS) - coneX(0.0042))],
      }
    }),
  )
  return loft(rows)
}

/** A profile of [x, radius] pairs turned around the pencil's axis. */
function turned(profile: ReadonlyArray<readonly [number, number]>, segments: number) {
  const geometry = new LatheGeometry(
    profile.map(([x, radius]) => new Vector2(radius, x)),
    segments,
  )
  // Lathes turn around y; the pencil lies along x.
  geometry.rotateZ(-Math.PI / 2)
  return geometry
}

export function createLeadGeometry() {
  const shoulder = coneX(BLUNT)
  return turned(
    [
      [coneX(LEAD_RADIUS), LEAD_RADIUS],
      [shoulder, BLUNT],
      [shoulder + BLUNT * 0.45, BLUNT * 0.8],
      [shoulder + BLUNT * 0.75, BLUNT * 0.42],
      [shoulder + BLUNT * 0.85, 0],
    ],
    24,
  )
}

/** The brass band: a rolled lip at each end and two rings crimped into it. */
export function createFerruleGeometry() {
  const start = END_X + ERASER
  const r = 0.00356
  const ring = (at: number): Array<readonly [number, number]> => [
    [at - 0.0011, r],
    [at - 0.0008, r + 0.00004],
    [at - 0.00045, r - 0.00026],
    [at, r - 0.0004],
    [at + 0.00045, r - 0.00026],
    [at + 0.0008, r + 0.00004],
    [at + 0.0011, r],
  ]
  return turned(
    [
      [start, r - 0.0004],
      [start - 0.0001, r - 0.0001],
      [start + 0.0002, r + 0.00003],
      [start + 0.0006, r],
      ...ring(start + 0.0036),
      ...ring(start + 0.0066),
      [start + FERRULE - 0.0006, r],
      [start + FERRULE - 0.0002, r + 0.00003],
      [start + FERRULE + 0.0001, r - 0.0002],
    ],
    48,
  )
}

/** The eraser, its rim rounded by use. */
export function createEraserGeometry() {
  const r = 0.00328
  const round = 0.0013
  const profile: Array<readonly [number, number]> = [[END_X, 0]]
  for (let step = 0; step <= 6; step += 1) {
    const angle = (step / 6) * (Math.PI / 2)
    profile.push([END_X + round * (1 - Math.sin(angle)), r - round + round * Math.cos(Math.PI / 2 - angle)])
  }
  profile.push([END_X + ERASER + 0.001, r])
  return turned(profile, 32)
}
