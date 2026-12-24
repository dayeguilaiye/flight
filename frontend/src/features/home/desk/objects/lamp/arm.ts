import { CylinderGeometry, Curve, Matrix4, TubeGeometry, Vector3, type BufferGeometry } from 'three'
import type { Vec3 } from '../../../domain/framing'
import { ELBOW, ROD_GAP, ROD_RADIUS, SHOULDER, WRIST } from './dimensions'
import { arc, domeHead, hexHead, joined, pin, plate, turned, type Point } from './geometry'

/** The linkage plates lie against the outside of the rods. */
const PLATE = { thickness: 0.0012, radius: 0.0052 }
const PLATE_Z = ROD_GAP + ROD_RADIUS + PLATE.thickness / 2
const OUTSIDE = PLATE_Z + PLATE.thickness / 2
/** The knobs stand on a washer on the plates. */
const KNOB_HEIGHT = 0.0098
const KNOB_Z = OUTSIDE + 0.0009
/** The rods stop this far short of the joints; the plates carry on. */
const ROD_END = 0.0085
/** The springs run behind (or above) the rods, at this distance. */
const SPRING_OFFSET = -0.0108
const SPRING = { radius: 0.0038, wire: 0.0008, turns: 22, length: 0.088, tail: 0.009 }
/** Where each section's springs start, measured from its lower joint. */
const SPRING_START = { lower: 0.022, upper: 0.022 }

type Section = { length: number; matrix: Matrix4; at: (across: number, along: number) => Point }

/** A section's own frame: +y runs from its first joint to the next, −x behind or above it. */
function section(from: Vec3, to: Vec3): Section {
  const dx = to[0] - from[0]
  const dy = to[1] - from[1]
  const matrix = new Matrix4().makeRotationZ(Math.atan2(dy, dx) - Math.PI / 2).setPosition(from[0], from[1], 0)
  return {
    length: Math.hypot(dx, dy),
    matrix,
    at: (across, along) => {
      const point = new Vector3(across, along, 0).applyMatrix4(matrix)
      return [point.x, point.y]
    },
  }
}

const lower = section(SHOULDER, ELBOW)
const upper = section(ELBOW, WRIST)
const joint = (at: Vec3): Point => [at[0], at[1]]

/** The enameled rods, and the spacers between them at the joints. */
export function createRods() {
  const parts: BufferGeometry[] = []
  for (const { length, matrix } of [lower, upper]) {
    for (const z of [-ROD_GAP, ROD_GAP]) {
      const rod = new CylinderGeometry(ROD_RADIUS, ROD_RADIUS, length - 2 * ROD_END, 14)
      rod.translate(0, length / 2, z)
      parts.push(rod.applyMatrix4(matrix))
    }
  }
  parts.push(pin(joint(ELBOW), 0.0062, -PLATE_Z, PLATE_Z, 24))
  // The post the arm swivels on, and the tongue that holds the shoulder's bolt.
  parts.push(turned([[0.0165, 0.0235], [0.0165, 0.0262], [0.0158, 0.0274], [0.012, 0.0284], [0.0105, 0.0296], [0, 0.0298]], 32))
  parts.push(plate([[0, 0.028], [0, SHOULDER[1]]], 0.0072, 2 * (PLATE_Z - PLATE.thickness), 0.0006))
  return joined(parts)
}

/** A tension spring along +y: close coils, both ends drawn in to the axis and hooked on a pin. */
class SpringCurve extends Curve<Vector3> {
  // three types the base class's constructor as protected.
  public constructor() {
    super()
  }

  // The coils are evenly spaced by construction; measuring the arc length would need thousands of samples.
  override getUtoTmapping(u: number) {
    return u
  }

  override getPoint(t: number, target = new Vector3()) {
    const { length, radius, tail, turns } = SPRING
    // The tails take a fixed share of the samples at each end.
    const share = 0.03
    const coil = Math.min(1, Math.max(0, (t - share) / (1 - 2 * share)))
    const angle = coil * turns * Math.PI * 2
    const end = Math.min(t, 1 - t) / share
    const spread = end < 1 ? radius * Math.max(0, (end - 0.55) / 0.45) : radius
    const y = t < share ? end * tail : t > 1 - share ? length - end * tail : tail + coil * (length - 2 * tail)
    return target.set(Math.cos(angle) * spread, y, Math.sin(angle) * spread)
  }
}

/** All the bright steel that is rigid in the arm: springs, linkage plates, pins and bolts. */
export function createSteelwork() {
  const parts: BufferGeometry[] = []
  const bothSides = (points: readonly Point[], radius: number) => {
    for (const side of [-1, 1]) {
      const flat = plate(points, radius, PLATE.thickness)
      flat.translate(0, 0, side * PLATE_Z)
      parts.push(flat)
    }
  }
  const bolt = (at: Point, size = 0.0027) => {
    parts.push(pin(at, 0.0014, -OUTSIDE, OUTSIDE, 6))
    parts.push(domeHead(at, size, OUTSIDE, 1), domeHead(at, size, -OUTSIDE, -1))
  }

  // Shoulder and elbow plates also carry the springs' near ends; counter-clockwise in the arm's plane.
  bothSides([joint(SHOULDER), lower.at(0, SPRING_START.lower + 0.004), lower.at(SPRING_OFFSET, SPRING_START.lower)], PLATE.radius)
  bothSides([joint(ELBOW), lower.at(0, lower.length - 0.024), upper.at(0, SPRING_START.upper + 0.006), upper.at(SPRING_OFFSET, SPRING_START.upper)], PLATE.radius)
  bothSides([upper.at(0, upper.length - 0.024), joint(WRIST)], PLATE.radius)
  bolt(lower.at(0, SPRING_START.lower))
  bolt(lower.at(0, lower.length - 0.022))
  bolt(upper.at(0, SPRING_START.upper + 0.004))
  bolt(upper.at(0, upper.length - 0.022))

  for (const [arm, start] of [[lower, SPRING_START.lower], [upper, SPRING_START.upper]] as const) {
    const end = start + SPRING.length
    bolt(arm.at(SPRING_OFFSET, start), 0.0024)
    // The far ends hang on a short link clamped to the rods.
    bothSides([arm.at(SPRING_OFFSET, end), arm.at(0, end)], 0.0042)
    bolt(arm.at(SPRING_OFFSET, end), 0.0024)
    bolt(arm.at(0, end), 0.0024)
    for (const z of [-0.0048, 0.0048]) {
      const spring = new TubeGeometry(new SpringCurve(), SPRING.turns * 10, SPRING.wire, 4, false)
      spring.translate(SPRING_OFFSET, start, z)
      parts.push(spring.applyMatrix4(arm.matrix))
    }
  }
  // The pivots' nuts, on the side away from the knobs.
  for (const at of [SHOULDER, ELBOW, WRIST]) {
    parts.push(hexHead(joint(at), 0.0046, -OUTSIDE - 0.003, -OUTSIDE))
    // A washer under each knob, and the end of the bolt in the knob's recess.
    parts.push(pin(joint(at), 0.0062, OUTSIDE, KNOB_Z, 24), domeHead(joint(at), 0.0028, KNOB_Z + KNOB_HEIGHT * 0.84, 1))
  }
  return joined(parts)
}

const KNURLS = 20

/** A knurled tightening knob along +z, its foot at z = 0. */
function knob(radius: number, height: number): BufferGeometry {
  const profile: Point[] = [
    [radius * 0.62, 0],
    [radius * 0.66, height * 0.2],
    [radius * 0.96, height * 0.26],
    [radius, height * 0.34],
    [radius, height * 0.82],
    ...arc([radius * 0.86, height * 0.82], [radius * 0.14, height * 0.14], 25, 90, 2),
    [radius * 0.6, height * 0.93],
    [radius * 0.55, height * 0.86],
    [0, height * 0.86],
  ]
  const geometry = turned(profile, KNURLS * 3)
  const position = geometry.getAttribute('position')
  for (let index = 0; index < position.count; index += 1) {
    const x = position.getX(index)
    const z = position.getZ(index)
    const distance = Math.hypot(x, z)
    if (distance < radius * 0.9) continue
    const groove = 1 - 0.035 * (1 - Math.cos(Math.atan2(z, x) * KNURLS))
    position.setX(index, x * groove)
    position.setZ(index, z * groove)
  }
  geometry.computeVertexNormals()
  geometry.rotateX(Math.PI / 2)
  return geometry
}

/** The three terracotta knobs, on the side that faces the viewer. */
export function createKnobs() {
  return joined(
    ([[SHOULDER, 0.0102], [ELBOW, 0.0112], [WRIST, 0.0094]] as const).map(([at, radius]) => {
      const part = knob(radius, KNOB_HEIGHT)
      part.translate(at[0], at[1], KNOB_Z)
      return part
    }),
  )
}
