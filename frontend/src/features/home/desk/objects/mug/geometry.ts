import { BufferAttribute, BufferGeometry, CapsuleGeometry, CatmullRomCurve3, InstancedMesh, MathUtils, Object3D, Vector3, type Color } from 'three'
import { arc, revolve, type ProfilePoint } from '../revolve'

export const HEIGHT = 0.095
export const RADIUS = 0.04
const WALL = 0.0045
export const INNER_RADIUS = RADIUS - WALL
/** The mug's floor, inside. */
export const BOTTOM = 0.008
export const COASTER_HEIGHT = 0.006

const { smoothstep } = MathUtils

const FLUTES = 36
const FLUTE_DEPTH = 0.0005
/** How deep in a flute this point of the outside is, 0…1. The flutes fade out at the lip, the foot and the handle. */
function flute(angle: number, height: number) {
  const fromHandle = Math.abs(Math.atan2(Math.sin(angle), Math.cos(angle)))
  const fade = smoothstep(height, 0.012, 0.02) * (1 - smoothstep(height, 0.077, 0.085)) * smoothstep(fromHandle, 0.24, 0.42)
  return fade * (0.5 - 0.5 * Math.cos(angle * FLUTES))
}

const LIP = 0.0029
const LIP_CENTER = RADIUS + 0.0008 - LIP

/** The glazed body: up the outside from just above the foot, over a full round lip, down the inside to the floor. */
export function createBodyGeometry() {
  const outside: ProfilePoint[] = [
    [0.036, 0.0062],
    [0.0386, 0.0063],
    [0.0394, 0.0069],
    [0.0398, 0.008],
    [0.0399, 0.0105],
    [RADIUS, 0.014],
    ...[0.018, 0.022, 0.035, 0.05, 0.065, 0.075, 0.079, 0.083, 0.087].map((height): ProfilePoint => [RADIUS + 0.0002, height]),
    [RADIUS + 0.0005, 0.0898],
  ]
  const lip = arc(LIP_CENTER, HEIGHT - LIP, LIP, 0, Math.PI, 10)
  const inside: ProfilePoint[] = [
    [INNER_RADIUS - 0.0001, 0.0885],
    [INNER_RADIUS, 0.083],
    [INNER_RADIUS, 0.05],
    [INNER_RADIUS, 0.022],
    ...arc(INNER_RADIUS - 0.006, BOTTOM + 0.006, 0.006, 0, -Math.PI / 2, 5),
    [0, BOTTOM],
  ]
  const lipStart = outside.length
  const insideStart = lipStart + lip.length
  return revolve([...outside, ...lip, ...inside], FLUTES * 5, {
    displace: (angle, height, row) => (row < lipStart ? -FLUTE_DEPTH * flute(angle, height) : 0),
    tint: (color, angle, height, row) => {
      if (row >= insideStart) {
        // Less light reaches the bottom, and coffee has stained it.
        const deep = 1 - smoothstep(height, BOTTOM, HEIGHT * 0.8)
        color.setRGB(1 - 0.4 * deep, 1 - 0.5 * deep, 1 - 0.6 * deep)
        return
      }
      // Glaze runs thick and dark in the flutes, under the lip and in a roll above the foot …
      const pooled = row >= lipStart ? 0 : Math.max(flute(angle, height) * 0.75, 0.8 * (1 - smoothstep(Math.abs(height - 0.0885), 0, 0.005)), 1 - smoothstep(height, 0.0069, 0.011))
      color.setRGB(1 - 0.2 * pooled, 1 - 0.27 * pooled, 1 - 0.36 * pooled)
      // … and pulls thin over the lip, where the clay warms it.
      if (row >= lipStart) {
        const thin = Math.sin(((row - lipStart) / (lip.length - 1)) * Math.PI) ** 2
        color.setRGB(1 - 0.06 * thin, 1 - 0.14 * thin, 1 - 0.26 * thin)
      }
    },
  })
}

/** The bare foot the glaze stops short of. */
export function createFootGeometry() {
  return revolve([[0.031, 0.005], [0.0315, 0.0006], [0.0323, 0], [0.0362, 0], [0.0374, 0.0006], [0.038, 0.0018], [0.0384, 0.0045], [0.0385, 0.0066]], 72)
}

const HANDLE_RINGS = 52
const HANDLE_SIDES = 18
/** The handle flows into the wall over this distance. */
const FILLET = 0.007

/**
 * An ear-shaped handle on the +x side: a flattened tube along a curve. Where it
 * meets the body it flares like a trumpet until it lies flat on the wall, so the
 * two surfaces share a direction at the joint and the light shows no seam.
 */
export function createHandleGeometry() {
  const curve = new CatmullRomCurve3(
    (
      [
        [RADIUS, 0.0725],
        [RADIUS + 0.0065, 0.0738],
        [RADIUS + 0.0165, 0.0722],
        [RADIUS + 0.0235, 0.0635],
        [RADIUS + 0.0238, 0.0515],
        [RADIUS + 0.0185, 0.0385],
        [RADIUS + 0.0085, 0.0285],
        [RADIUS, 0.0255],
      ] as const
    ).map(([x, y]) => new Vector3(x, y, 0)),
    false,
    'centripetal',
  )
  const positions: number[] = []
  const indices: number[] = []
  /** How far each ring has merged with the wall. */
  const merged: number[] = []
  const point = new Vector3()
  const tangent = new Vector3()
  const end = new Vector3()
  const length = curve.getLength()
  for (let ring = 0; ring <= HANDLE_RINGS; ring += 1) {
    // Rings crowd together at both ends, where the flare turns quickly.
    const u = ring / HANDLE_RINGS
    const along = u - (0.85 * Math.sin(u * Math.PI * 2)) / (Math.PI * 2)
    curve.getPointAt(along, point)
    curve.getTangentAt(along, tangent)
    const fromWall = Math.min(along, 1 - along) * length
    // Rings turn to stand flat against the wall as they reach it.
    const upright = 1 - smoothstep(fromWall, FILLET * 0.4, FILLET * 2.2)
    tangent.lerp(end.set(along < 0.5 ? 1 : -1, 0, 0), upright).normalize()
    const near = Math.max(0, 1 - fromWall / FILLET)
    merged.push(near)
    const flare = FILLET * (1 - Math.sqrt(1 - near * near))
    // Broad at the top where the thumb rests, slimmer toward the bottom.
    const width = MathUtils.lerp(0.0066, 0.0052, smoothstep(along, 0.1, 0.8)) + flare
    const thickness = MathUtils.lerp(0.0043, 0.0037, smoothstep(along, 0.1, 0.8)) + flare
    for (let side = 0; side < HANDLE_SIDES; side += 1) {
      const angle = (side / HANDLE_SIDES) * Math.PI * 2
      const z = Math.sin(angle) * width
      const across = Math.cos(angle) * thickness
      // The wall curves away from the handle's middle; near the joint the ring bends along with it.
      const wall = (Math.sqrt(RADIUS * RADIUS - z * z) - RADIUS) * near - 0.0003 * near
      positions.push(point.x - tangent.y * across + wall, point.y + tangent.x * across, z)
      if (ring === 0) continue
      const index = ring * HANDLE_SIDES + side
      const next = ring * HANDLE_SIDES + ((side + 1) % HANDLE_SIDES)
      indices.push(index - HANDLE_SIDES, next - HANDLE_SIDES, index, index, next - HANDLE_SIDES, next)
    }
  }
  const geometry = new BufferGeometry()
  geometry.setAttribute('position', new BufferAttribute(new Float32Array(positions), 3))
  geometry.setIndex(indices)
  geometry.computeVertexNormals()
  // At the joint, face exactly where the wall faces: light and shadow then cross it without a line.
  const normals = geometry.getAttribute('normal')
  for (let index = 0; index < normals.count; index += 1) {
    const weight = merged[Math.floor(index / HANDLE_SIDES)] ** 2
    point.set(positions[index * 3], 0, positions[index * 3 + 2]).normalize()
    tangent.fromBufferAttribute(normals, index).lerp(point, weight).normalize()
    normals.setXYZ(index, tangent.x, tangent.y, tangent.z)
  }
  return geometry
}

const STITCH_RADIUS = 0.0497
const GROOVE_DEPTH = 0.0005

/** A thick leather round: burnished edge, and a groove pressed near the rim for the stitches to lie in. */
export function createCoasterGeometry() {
  const edge = 0.0024
  const top = COASTER_HEIGHT
  const profile: ProfilePoint[] = [
    ...arc(0.056 - edge, edge, edge, -Math.PI / 2, 0, 5),
    ...arc(0.056 - edge, top - edge, edge, 0, Math.PI / 2, 6),
    [STITCH_RADIUS + 0.0014, top],
    [STITCH_RADIUS + 0.0007, top - GROOVE_DEPTH * 0.7],
    [STITCH_RADIUS, top - GROOVE_DEPTH],
    [STITCH_RADIUS - 0.0007, top - GROOVE_DEPTH * 0.7],
    [STITCH_RADIUS - 0.0014, top],
    [0.044, top],
    [0.03, top],
  ]
  return revolve(profile, 72, {
    tint: (color: Color, _angle, height, row) => {
      const burnished = row < 12 ? 1 - smoothstep(height, top - 0.0022, top) : 0
      const pressed = row >= 12 && row < 17 ? (top - height) / GROOVE_DEPTH : 0
      color.setRGB(1, 1.15, 1.25).multiplyScalar(1 - 0.42 * burnished - 0.4 * pressed)
    },
  })
}

export const STITCHES = 72
export function createStitchGeometry() {
  const geometry = new CapsuleGeometry(0.00042, 0.0022, 2, 5)
  return geometry.rotateX(Math.PI / 2)
}

/** Lays the thread around the groove, each stitch slightly askew as saddle stitching is. */
export function layStitches(mesh: InstancedMesh) {
  const stitch = new Object3D()
  for (let index = 0; index < STITCHES; index += 1) {
    const angle = (index / STITCHES) * Math.PI * 2
    stitch.position.set(Math.cos(angle) * STITCH_RADIUS, COASTER_HEIGHT - 0.0002, Math.sin(angle) * STITCH_RADIUS)
    stitch.rotation.y = -angle + 0.12
    stitch.updateMatrix()
    mesh.setMatrixAt(index, stitch.matrix)
  }
  mesh.instanceMatrix.needsUpdate = true
}
