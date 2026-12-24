import { CatmullRomCurve3, CubicBezierCurve3, DataTexture, LinearFilter, LinearMipmapLinearFilter, MathUtils, Quaternion, RepeatWrapping, SRGBColorSpace, TubeGeometry, Vector3 } from 'three'
import type { Placement } from '../../../domain/layout'
import { BASE_RADIUS } from './dimensions'
import { turned } from './geometry'

const RADIUS = 0.0026
/** Lying on the desk, clear of its surface by a hair so the two never flicker. */
const REST = RADIUS + 0.0003
/** Where it leaves the base, above the rubber foot. */
const EXIT_HEIGHT = 0.0075
/** The strain relief's length outside the base. */
const GROMMET = 0.012
/** The desk's back edge and the radius it is rounded to (see `DeskTop`). */
const EDGE = { z: -0.4, radius: 0.008 }
/** Hanging behind the desk, out of sight. */
const HANG = -0.3
/** Turned this far from straight back, the cord has room for a loose bend. */
const EXIT_ANGLE = MathUtils.degToRad(64)

const UP = new Vector3(0, 1, 0)

/**
 * The cord and its strain relief, in the lamp's own frame. The route is laid out
 * in the room (out of the back left of the base, a loose bend, over the desk's
 * back edge) and turned into the lamp's frame at the end, so it reaches the edge
 * wherever the lamp stands.
 */
export function createCord({ position: [x, , z], yaw }: Placement) {
  // A base that reaches the desk's edge has to let the cord out sideways.
  const room = MathUtils.clamp((z - EDGE.z - 0.03) / BASE_RADIUS, 0, 1)
  const angle = Math.max(EXIT_ANGLE, Math.acos(room))
  const out = new Vector3(-Math.sin(angle), 0, -Math.cos(angle))
  const at = (distance: number) => new Vector3(x, EXIT_HEIGHT, z).addScaledVector(out, distance)
  const exit = at(BASE_RADIUS + GROMMET)
  const over = new Vector3(exit.x - 0.05, REST, EDGE.z + EDGE.radius)

  const bend = new CubicBezierCurve3(exit, exit.clone().addScaledVector(out, 0.055), over.clone().add(new Vector3(-0.012, 0, 0.07)), over)
  const points = [at(BASE_RADIUS - 0.004), at(BASE_RADIUS + GROMMET / 2)]
  for (let index = 0; index <= 14; index += 1) {
    const t = index / 14
    const point = bend.getPoint(t)
    point.y = MathUtils.lerp(EXIT_HEIGHT, REST, MathUtils.smoothstep(t, 0, 0.3))
    points.push(point)
  }
  // Around the rounded edge, then straight down.
  const round = EDGE.radius + REST
  for (const turn of [30, 60, 90].map(MathUtils.degToRad)) {
    points.push(new Vector3(over.x, -EDGE.radius + Math.cos(turn) * round, over.z - Math.sin(turn) * round))
  }
  for (const y of [-0.04, HANG / 2, HANG]) points.push(new Vector3(over.x, y, over.z - round))

  const turnBack = new Quaternion().setFromAxisAngle(UP, -MathUtils.degToRad(yaw))
  for (const point of points) point.set(point.x - x, point.y, point.z - z).applyQuaternion(turnBack)
  const geometry = new TubeGeometry(new CatmullRomCurve3(points, false, 'centripetal'), 100, RADIUS, 8, false)

  // The strain relief: a ribbed rubber sleeve, narrowing outward.
  const sleeve = turned(
    [
      [0.0058, -0.002],
      [0.0058, 0.0012],
      [0.0048, 0.0018],
      ...[0.0026, 0.0052, 0.0078].flatMap((start, index) => {
        const radius = 0.0046 - index * 0.0004
        return [[radius, start], [radius, start + 0.0014], [radius - 0.0007, start + 0.0017], [radius - 0.0007, start + 0.0025]] as const
      }),
      [0.0032, GROMMET - 0.0006],
      [0.0026, GROMMET],
    ],
    14,
  )
  const direction = out.applyQuaternion(turnBack)
  sleeve.applyQuaternion(new Quaternion().setFromUnitVectors(UP, direction))
  sleeve.translate(direction.x * BASE_RADIUS, EXIT_HEIGHT, direction.z * BASE_RADIUS)
  return { cord: geometry, sleeve }
}

/** Yarn crossings around the cord and along it, for each repeat of the texture. */
const CROSSINGS = 4
const SIZE = 64
/** One repeat of the braid along the cord, in meters. */
const REPEAT = 0.0085
const LENGTH = 0.48

/** Two sets of yarns crossing over and under each other: shade in the color, relief in the bump map. */
export function createBraid() {
  const color = new Uint8Array(SIZE * SIZE * 4)
  const relief = new Uint8Array(SIZE * SIZE * 4)
  for (let row = 0; row < SIZE; row += 1) {
    for (let column = 0; column < SIZE; column += 1) {
      const u = (column + 0.5) / SIZE
      const v = (row + 0.5) / SIZE
      const a = CROSSINGS * (u + v)
      const b = CROSSINGS * (u - v) + CROSSINGS
      const over = (Math.floor(a) + Math.floor(b)) % 2 === 0
      const across = Math.sin(Math.PI * (over ? a % 1 : b % 1))
      const along = Math.sin(Math.PI * (over ? b % 1 : a % 1))
      const height = across ** 0.7 * (0.55 + 0.45 * along)
      const tone = Math.round(255 * (0.68 + 0.32 * height))
      const offset = (row * SIZE + column) * 4
      color.set([tone, tone, tone, 255], offset)
      const level = Math.round(255 * height)
      relief.set([level, level, level, 255], offset)
    }
  }
  const [map, bumpMap] = [color, relief].map((data) => {
    const texture = new DataTexture(data, SIZE, SIZE)
    texture.wrapS = RepeatWrapping
    texture.wrapT = RepeatWrapping
    texture.repeat.set(Math.round(LENGTH / REPEAT), 2)
    texture.magFilter = LinearFilter
    texture.minFilter = LinearMipmapLinearFilter
    texture.generateMipmaps = true
    texture.anisotropy = 8
    texture.needsUpdate = true
    return texture
  })
  map.colorSpace = SRGBColorSpace
  return { map, bumpMap }
}
