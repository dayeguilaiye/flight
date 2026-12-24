import { BufferGeometry, Float32BufferAttribute, Matrix4, Quaternion, SphereGeometry, Vector3 } from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'

/**
 * Fold-flat headphones as they lie on a desk: the cups swivelled flat, cushions up,
 * and the headband standing on its edge behind them. Meters, the desk at y = 0.
 * One geometry per material, so the whole object is a handful of draw calls.
 */

type Pair = readonly [number, number]
/** A closed ring of points. */
type Loop = Vector3[]

const CUP = { x: 0.0745, z: 0.012, rx: 0.031, rz: 0.0365 }
/** The height of the pivots, and so of the yokes, the sliders and the band's center line. */
const AXIS = 0.0115
const YOKE = { gap: 0.0012, thickness: 0.003, boss: 0.0046 }
const YOKE_BACK = CUP.z - CUP.rz - YOKE.gap - YOKE.thickness
const HINGE_BACK = YOKE_BACK - 0.0082
const BAND = { end: -0.047, depth: 0.053, halfThickness: 0.0026 }
/** The top edge of the shell, a soft quarter turn from the wall to the land under the cushion. */
const BEVEL = { y: 0.0125, inset: 0.0042, height: 0.0053 }
/** Where the seam runs around the inside of an ear cushion. */
const SEAM = { inset: 0.0147, y: 0.0302 }

/**
 * Joins rings into a surface. The faces point outward when each ring runs
 * counterclockwise as seen by someone the rings advance toward.
 */
function loft(loops: Loop[]): BufferGeometry {
  const count = loops[0].length
  const index: number[] = []
  for (let ring = 0; ring < loops.length - 1; ring += 1) {
    for (let step = 0; step < count; step += 1) {
      const a = ring * count + step
      const b = ring * count + ((step + 1) % count)
      index.push(a, b, a + count, b, b + count, a + count)
    }
  }
  const geometry = new BufferGeometry()
  geometry.setAttribute('position', new Float32BufferAttribute(loops.flatMap((loop) => loop.flatMap((point) => point.toArray())), 3))
  geometry.setIndex(index)
  geometry.computeVertexNormals()
  return geometry
}

/** Merges the parts into one geometry and frees them. */
function join(parts: BufferGeometry[]): BufferGeometry {
  const merged = mergeGeometries(parts)
  for (const part of parts) part.dispose()
  return merged
}

/** A point on a cup's oval, `inset` inside its outline. 0 is +x, a quarter turn is the back (−z). */
function onOval(angle: number, inset: number, y: number): Vector3 {
  return new Vector3((CUP.rx - inset) * Math.cos(angle), y, CUP.z - (CUP.rz - inset) * Math.sin(angle))
}

/** An oval body from its profile of [inset, height], listed from the bottom up the outside. */
function oval(profile: readonly Pair[], segments: number, soften?: (angle: number, pair: Pair) => Pair): BufferGeometry {
  return loft(
    profile.map((pair) =>
      Array.from({ length: segments }, (_, step) => {
        const angle = (step / segments) * Math.PI * 2
        const [inset, y] = soften ? soften(angle, pair) : pair
        return onOval(angle, inset, y)
      }),
    ),
  )
}

/** A rounded rectangle, counterclockwise from its first axis to its second. */
function roundedSection(halfA: number, halfB: number, radius: number, cornerSteps = 4): Pair[] {
  const corners: Pair[] = [
    [1, 1],
    [-1, 1],
    [-1, -1],
    [1, -1],
  ]
  return corners.flatMap(([a, b], corner) =>
    Array.from({ length: cornerSteps + 1 }, (_, step): Pair => {
      const angle = (corner + step / cornerSteps) * (Math.PI / 2)
      return [a * (halfA - radius) + radius * Math.cos(angle), b * (halfB - radius) + radius * Math.sin(angle)]
    }),
  )
}

const bevel = (turn: number, lift = 0): Pair => {
  const angle = (turn * Math.PI) / 180
  return [BEVEL.inset * (1 - Math.cos(angle)) - lift * Math.cos(angle), BEVEL.y + BEVEL.height * Math.sin(angle) + lift * Math.sin(angle)]
}

const INLAY = { from: 42, to: 62 }

function cupShell() {
  return oval(
    [
      [CUP.rx, 0],
      [0.011, 0],
      [0.0065, 0.0007],
      [0.0034, 0.0021],
      [0.0014, 0.0038],
      [0.0005, 0.0053],
      [0.0003, 0.0058],
      // The break line between the outer cap and the body.
      [0.0005, 0.0061],
      [0.0015, 0.0062],
      [0.0015, 0.0068],
      [0.0002, 0.0069],
      [0, 0.0072],
      bevel(0),
      bevel(14),
      bevel(27),
      bevel(INLAY.from - 2),
      // A channel for the inlay, a hair wider than it.
      bevel(INLAY.from - 1, -0.0007),
      bevel(INLAY.to + 1, -0.0007),
      bevel(INLAY.to + 2),
      bevel(80),
      bevel(90),
      [0.009, BEVEL.y + BEVEL.height],
    ],
    64,
  )
}

function cupInlay() {
  const turns = [0, 0.12, 0.5, 0.88, 1].map((part) => INLAY.from + 1 + part * (INLAY.to - INLAY.from - 2))
  return oval([bevel(turns[0], -0.0007), ...turns.map((turn, index) => bevel(turn, index === 0 || index === 4 ? -0.0002 : 0)), bevel(turns[4], -0.0007)], 64)
}

/** Uneven, repeatable gathers in the leather around the cushion, about −1 to 1. */
const gathers = (angle: number) => 0.55 * Math.sin(angle * 14 + 1.3 * Math.sin(angle * 3)) + 0.45 * Math.sin(angle * 11 + 2 * Math.sin(angle * 2 + 1))

function cushion() {
  const profile: Pair[] = [
    // Pinched where it is clipped to the shell, then plump.
    [0.0062, 0.0176],
    [0.0056, 0.0182],
    [0.0045, 0.0189],
    [0.0036, 0.0204],
    [0.0032, 0.0226],
    [0.0033, 0.0252],
    [0.004, 0.0281],
    [0.0053, 0.0306],
    [0.0072, 0.0325],
    [0.0092, 0.0334],
    [0.0111, 0.0332],
    [0.0128, 0.0323],
    [0.014, 0.0311],
    // The seam, then the plain inner ring down to the mesh.
    [SEAM.inset - 0.0002, SEAM.y + 0.0002],
    [SEAM.inset + 0.0003, SEAM.y - 0.0003],
    [SEAM.inset + 0.0001, SEAM.y - 0.001],
    [0.0153, 0.0278],
    [0.0158, 0.0245],
    [0.016, 0.0204],
  ]
  return oval(profile, 88, (angle, [inset, y]) => {
    const pinch = Math.exp(-(((y - 0.0192) / 0.0016) ** 2)) * (inset < 0.007 ? 1 : 0)
    const tug = Math.exp(-(((inset - 0.0132) / 0.0014) ** 2)) * (y > SEAM.y ? 1 : 0)
    const gather = gathers(angle)
    // Leather over foam is never quite level.
    const sag = y > 0.022 ? 0.00025 * Math.sin(angle * 2 + 0.8) + 0.00015 * Math.sin(angle * 5) : 0
    return [inset + 0.0002 * pinch * gather, y + sag * Math.min(1, (y - 0.022) / 0.006) + 0.00022 * tug * gather]
  })
}

/** The fabric over a driver, slightly domed; its texture coordinates pick one half of the shared texture. */
function driverMesh(side: -1 | 1) {
  const geometry = oval(
    [0.0158, 0.02, 0.025, CUP.rx].map((inset, index): Pair => [inset, 0.0206 + index * 0.0003]),
    48,
  )
  const position = geometry.getAttribute('position')
  const uv: number[] = []
  for (let index = 0; index < position.count; index += 1) {
    const u = position.getX(index) / DRIVER_FACE + 0.5
    uv.push((u + (side === 1 ? 1 : 0)) / 2, (CUP.z - position.getZ(index)) / DRIVER_FACE + 0.5)
  }
  geometry.setAttribute('uv', new Float32BufferAttribute(uv, 2))
  return geometry
}

/** The width and height that one half of the driver texture covers. */
export const DRIVER_FACE = 0.044

/** The steel fork around the back half of a cup, a round boss at each pivot. */
function yoke() {
  const inset = -(YOKE.gap + YOKE.thickness / 2)
  const reach = CUP.rz - inset
  const overshoot = (YOKE.boss * 0.995) / reach
  const steps = 44
  const angles = Array.from({ length: steps + 1 }, (_, step) => {
    // Closer together at the ends, where the bosses are round.
    const part = step / steps
    return -overshoot + (Math.PI + 2 * overshoot) * (part - (0.8 * Math.sin(part * Math.PI * 2)) / (Math.PI * 2))
  })
  const ring = (angle: number, shrink: number) => {
    const fromPivot = Math.min(Math.abs(angle), Math.abs(Math.PI - angle)) * reach
    const boss = Math.sqrt(Math.max(0, YOKE.boss ** 2 - fromPivot ** 2))
    const inside = angle > 0 && angle < Math.PI
    const arm = inside ? 0.0025 + 0.0017 * Math.sin(angle) ** 6 : 0
    const halfHeight = Math.max(boss, arm, 0.0004)
    const radius = Math.min(0.0009, halfHeight * 0.9)
    return roundedSection(halfHeight * shrink, (YOKE.thickness / 2) * shrink, radius * shrink, 3).map(([up, out]) => onOval(angle, inset - out, AXIS + up))
  }
  return loft([ring(angles[0], 0.01), ...angles.map((angle) => ring(angle, 1)), ring(angles[steps], 0.01)])
}

/** A pin through the cup and both ends of its yoke, with a chamfered head on each side. */
function pivots() {
  const end = CUP.rx + YOKE.gap + YOKE.thickness
  const profile: Pair[] = [
    [-end - 0.0005, 0.00001],
    [-end - 0.0005, 0.0012],
    [-end - 0.0002, 0.0012],
    [-end - 0.0002, 0.0014],
    [-end - 0.0005, 0.0015],
    [-end - 0.0005, 0.0022],
    [-end - 0.0002, 0.0025],
    [-end + 0.0004, 0.0025],
  ]
  const both = [...profile, ...profile.map(([x, radius]): Pair => [-x, radius]).reverse()]
  return loft(both.map(([x, radius]) => circle(20, (a, b) => new Vector3(x, AXIS + radius * a, CUP.z + radius * b))))
}

function circle(steps: number, place: (a: number, b: number) => Vector3): Loop {
  return Array.from({ length: steps }, (_, step) => {
    const angle = (step / steps) * Math.PI * 2
    return place(Math.cos(angle), Math.sin(angle))
  })
}

/** A turned part around the slider's axis, from [z, radius] listed toward the viewer. */
const barrel = (profile: readonly Pair[]) => loft(profile.map(([z, radius]) => circle(28, (a, b) => new Vector3(radius * a, AXIS + radius * b, z))))

/** The swivel: a collar that takes the slider, a dark bearing, and a collar grown out of the yoke. */
function hingeCollars() {
  const back = HINGE_BACK
  return [
    barrel([
      [back, 0.0001],
      [back, 0.0045],
      [back + 0.0004, 0.0049],
      [back + 0.0037, 0.0049],
      [back + 0.0041, 0.0045],
      [back + 0.0041, 0.0035],
    ]),
    barrel([
      [back + 0.0049, 0.0035],
      [back + 0.0049, 0.0045],
      [back + 0.0053, 0.0049],
      [back + 0.0073, 0.0049],
      [YOKE_BACK + 0.0006, 0.0046],
      [YOKE_BACK + 0.0016, 0.0044],
    ]),
  ]
}

const hingeBearing = () =>
  barrel([
    [HINGE_BACK + 0.0038, 0.0042],
    [HINGE_BACK + 0.0052, 0.0042],
  ])

/** The flat steel slider, with length notches engraved across its two faces but not its edges. */
function slider() {
  const ring = (z: number, cut: number) => {
    const half = 0.0014
    const face: Pair[] = [
      [half, -0.0038],
      [half, -0.0025],
      [half - cut, -0.0023],
      [half - cut, 0.0023],
      [half, 0.0025],
      [half, 0.0038],
      [half - 0.0004, 0.0042],
    ]
    return [...face, ...face.map(([x, y]): Pair => [-x, -y])].map(([x, y]) => new Vector3(x, AXIS + y, z))
  }
  const loops = [ring(BAND.end - 0.002, 0)]
  for (let z = BAND.end + 0.0027; z < HINGE_BACK - 0.001; z += 0.0024) {
    loops.push(ring(z - 0.0003, 0), ring(z - 0.0002, 0.0004), ring(z + 0.0002, 0.0004), ring(z + 0.0003, 0))
  }
  loops.push(ring(HINGE_BACK + 0.001, 0))
  return loft(loops)
}

/** The band's center line, from the right end (0) over the crown to the left end (π), and which way is out. */
function bandAt(turn: number) {
  const point = new Vector3(CUP.x * Math.cos(turn), AXIS, BAND.end - BAND.depth * Math.sin(turn))
  const out = new Vector3(BAND.depth * Math.cos(turn), 0, -CUP.x * Math.sin(turn)).normalize()
  return { point, out }
}

/** Wide at the crown, where it rests on the desk, and narrow at the ends, which hang clear of it. */
const bandHalfWidth = (turn: number) => 0.0063 + (AXIS - 0.0063) * Math.sin(turn) ** 0.75

function bandShell() {
  const ring = (turn: number, cut: number) => {
    const { point, out } = bandAt(turn)
    return roundedSection(bandHalfWidth(turn) - cut, BAND.halfThickness - cut, 0.0019 - cut * 0.5, 3).map(([up, away]) => point.clone().addScaledVector(out, away).setY(AXIS + up))
  }
  const housing = 0.26
  const turns = Array.from({ length: 65 }, (_, step) => housing + (step / 64) * (Math.PI - 2 * housing))
  // The molded housing the slider runs in, parted from the band by a fine line.
  const end: Pair[] = [
    [0, 0.0018],
    [0, 0.0004],
    [0.006, 0],
    ...[0.04, 0.08, 0.12, 0.16, 0.2].map((turn): Pair => [turn, 0]),
    [housing - 0.007, 0],
    [housing - 0.005, 0.0004],
    [housing - 0.001, 0.0004],
  ]
  return loft([...end.map(([turn, cut]) => ring(turn, cut)), ...turns.map((turn) => ring(turn, 0)), ...end.map(([turn, cut]) => ring(Math.PI - turn, cut)).reverse()])
}

/** The dark lip at the band's end that the slider comes out of. */
function sliderLip() {
  const ring = (z: number, cut: number) => roundedSection(0.0021 - cut, 0.0053 - cut, 0.0012, 3).map(([x, y]) => new Vector3(x, AXIS + y, z))
  return loft([ring(BAND.end - 0.001, 0), ring(BAND.end + 0.0006, 0), ring(BAND.end + 0.0009, 0.0003), ring(BAND.end + 0.0009, 0.0008)])
}

const PAD = { from: 0.3, stitch: 0.98 }

/** A point on the padded lining: `lean` runs from its bottom edge (−π/2) over the bulge to the top (π/2). */
function onPad(turn: number, lean: number, lift = 0): Vector3 {
  const { point, out } = bandAt(turn)
  const along = (turn - PAD.from) / (Math.PI - 2 * PAD.from)
  const swell = Math.max(0, Math.sin(along * Math.PI)) ** 0.35
  const groove = 0.0005 * Math.exp(-(((Math.abs(lean) - PAD.stitch) / 0.09) ** 2)) * swell
  const depth = Math.max(0, 0.0072 * swell * Math.cos(lean) ** 0.6 - groove + lift)
  const halfWidth = bandHalfWidth(turn) - 0.0011
  return point.addScaledVector(out, -BAND.halfThickness + 0.0006 - depth).setY(AXIS + Math.sign(lean) * halfWidth * Math.abs(Math.sin(lean)) ** 0.85)
}

function bandPad() {
  const leans = [-90, -80, -70, -62, -56, -50, -38, -20, 0, 20, 38, 50, 56, 62, 70, 80, 90].map((degrees) => (degrees * Math.PI) / 180)
  const steps = 60
  return loft(
    Array.from({ length: steps + 1 }, (_, step) => {
      const turn = PAD.from + (step / steps) * (Math.PI - 2 * PAD.from)
      return leans.map((lean) => onPad(turn, lean))
    }),
  )
}

/** Thread, laid stitch by stitch along a line of points. */
function stitches(points: Vector3[], closed: boolean): BufferGeometry[] {
  const forward = new Vector3(1, 0, 0)
  const count = closed ? points.length : points.length - 1
  return Array.from({ length: count }, (_, index) => {
    const from = points[index]
    const to = points[(index + 1) % points.length]
    const along = to.clone().sub(from)
    const length = along.length()
    const stitch = new SphereGeometry(1, 4, 3)
    stitch.deleteAttribute('uv')
    return stitch.applyMatrix4(
      new Matrix4().compose(from.clone().add(to).multiplyScalar(0.5), new Quaternion().setFromUnitVectors(forward, along.normalize()), new Vector3(length * 0.36, 0.00026, 0.00026)),
    )
  })
}

const cupStitches = () => {
  const count = 44
  return stitches(
    Array.from({ length: count }, (_, step) => onOval((step / count) * Math.PI * 2, SEAM.inset - 0.0009, SEAM.y + 0.0011)),
    true,
  )
}

const bandStitches = () =>
  [-PAD.stitch, PAD.stitch].flatMap((lean) => {
    const count = 64
    return stitches(
      Array.from({ length: count + 1 }, (_, step) => onPad(PAD.from + 0.1 + (step / count) * (Math.PI - 2 * PAD.from - 0.2), lean, 0.0002)),
      false,
    )
  })

/**
 * A pill-shaped part set into the cup's rim at an angle, bent to follow it.
 * Its profile is [inset from the pill's edge, height above the rim].
 */
function rimPill(angle: number, halfLength: number, radius: number, profile: readonly Pair[], y = 0.0098): BufferGeometry {
  const speed = Math.hypot(CUP.rx * Math.sin(angle), CUP.rz * Math.cos(angle))
  const straight = halfLength - radius
  const steps = 8
  return loft(
    profile.map(([inset, height]) => {
      const size = radius - inset
      const place = (u: number, v: number) => onOval(angle + u / speed, -height, y + v)
      const loop: Loop = []
      for (const side of [1, -1]) {
        for (let step = 0; step < steps; step += 1) {
          const turn = (step / steps - 0.5) * Math.PI
          loop.push(place(side * (straight + size * Math.cos(turn)), side * size * Math.sin(turn)))
        }
        // Points along the straight edges too, so the pill can bend.
        for (let step = 0; step < 4; step += 1) loop.push(place(side * straight * (1 - step / 2), side * size))
      }
      return loop
    }),
  )
}

const degrees = (value: number) => (value * Math.PI) / 180
const FRONT = -90

const button = (angle: number) =>
  rimPill(degrees(angle), 0.0031, 0.0013, [
    [0, -0.0004],
    [0, 0.0005],
    [0.0003, 0.0008],
    [0.0013, 0.0009],
  ])

/** The USB-C port: a steel lip around a dark socket. */
const portLip = () =>
  rimPill(degrees(FRONT), 0.0047, 0.0018, [
    [0, -0.0004],
    [0, 0.0001],
    [0.0001, 0.0002],
    [0.0004, 0.0002],
    [0.0005, -0.0002],
  ])
const flush = (angle: number, halfLength: number, radius: number, height: number) =>
  rimPill(degrees(angle), halfLength, radius, [
    [0, -0.0004],
    [0, height],
    [radius, height],
  ])

/** Where the status light sits: on the front of the right cup, between the port and the microphones, facing the viewer. */
const LED_ANGLE = degrees(-74)
const [ledInset, ledY] = bevel(24)
const ledPoint = onOval(LED_ANGLE, ledInset, ledY)
export const LED = {
  position: [CUP.x + ledPoint.x, ledPoint.y, ledPoint.z] as const,
  /** Turns its long side along the rim. */
  yaw: Math.atan2(-CUP.rz * Math.cos(LED_ANGLE), -CUP.rx * Math.sin(LED_ANGLE)) * -1,
}

const at = (side: -1 | 1, parts: BufferGeometry[]) => parts.map((part) => part.translate(side * CUP.x, 0, 0))
const bothSides = (create: () => BufferGeometry[]) => [...at(-1, create()), ...at(1, create())]

export function createHeadphones() {
  return {
    shell: join([bandShell(), ...bothSides(() => [cupShell()])]),
    inlay: join(bothSides(() => [cupInlay()])),
    leather: join([bandPad(), ...bothSides(() => [cushion()])]),
    thread: join([...bandStitches(), ...bothSides(cupStitches)]),
    driver: join(([-1, 1] as const).flatMap((side) => at(side, [driverMesh(side)]))),
    steel: join([...bothSides(() => [yoke(), pivots(), slider(), ...hingeCollars()]), ...at(1, [portLip()])]),
    dark: join([
      ...bothSides(() => [hingeBearing(), sliderLip(), ...[-66, -63, -60].map((angle) => flush(angle, 0.00051, 0.0005, 0.00006))]),
      ...at(1, [flush(FRONT, 0.0043, 0.0014, 0.00005), button(-44), button(-31)]),
    ]),
  }
}
