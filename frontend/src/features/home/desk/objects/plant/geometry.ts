import { BufferAttribute, BufferGeometry, Color, InstancedMesh, MathUtils, Object3D, OctahedronGeometry } from 'three'
import { mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js'
import { arc, revolve, type ProfilePoint } from '../revolve'

const POT_TOP = 0.078
/** The gravel's bed, inside the pot. */
export const SOIL = POT_TOP - 0.006
const { lerp, smoothstep } = MathUtils

/** A repeatable random sequence: the plant looks the same on every visit. */
function sequence(seed: number) {
  let state = seed
  return () => {
    state = (state * 16807) % 2147483647
    return state / 2147483647
  }
}

/** Uneven patches around a turned surface, about −1…1, without a seam. */
function patches(angle: number, height: number) {
  const up = height * 90
  return (Math.sin(angle * 3 + up * 1.3) + Math.sin(angle * 7 - up * 2.1 + 1.7) * 0.7 + Math.sin(angle * 13 + up * 3.7 + 0.6) * 0.45 + Math.sin(angle * 19 - up * 6.3) * 0.4) / 2.55
}

/** A thrown clay pot: tapered wall, a thick collar with a rolled lip, open down to the soil. */
export function createPotGeometry() {
  const lip = 0.0028
  const outside: ProfilePoint[] = [
    [0, 0.001],
    [0.037, 0.0004],
    ...arc(0.0385, 0.002, 0.002, -Math.PI / 2, -0.1, 3),
    ...[0.007, 0.012, 0.018, 0.024, 0.03, 0.036, 0.042, 0.048, 0.053, 0.057].map((height): ProfilePoint => [lerp(0.0406, 0.0497, height / 0.06), height]),
    [0.0499, 0.0588],
    // The collar overhangs the wall.
    ...arc(0.0538, 0.0612, 0.0019, -Math.PI / 2 - 0.3, 0, 4),
    [0.0561, 0.066],
    [0.0564, 0.071],
    ...arc(0.058 - lip, POT_TOP - lip, lip, -0.25, Math.PI, 9),
    [0.0522, 0.0735],
    [0.0518, 0.0715],
    [0.0515, 0.066],
  ]
  const inside = outside.length - 3
  return revolve(outside, 64, {
    displace: (angle, height) => (height > 0.003 && height < POT_TOP - 0.01 ? 0.00025 * patches(angle, height * 0.4) : 0),
    tint: (color, angle, height, row) => {
      const patch = patches(angle, height)
      // Dry clay is dustier than its base color. Water from the soil darkens the clay from the lip down, with an uneven edge.
      const damp = row >= inside ? 1 : smoothstep(height + patch * 0.004, 0.045, 0.059) * (1 - smoothstep(height, 0.066, 0.076))
      color.setRGB(1 - 0.32 * damp, 1.3 - 0.58 * damp, 1.6 - 0.8 * damp)
      // Where it dries out lower down it leaves its minerals behind.
      const bloom = smoothstep(patch, -0.35, 0.8) * smoothstep(height, 0.004, 0.014) * (1 - smoothstep(height, 0.026, 0.044))
      color.r = lerp(color.r, 1.12, bloom * 0.7)
      color.g = lerp(color.g, 2.5, bloom * 0.7)
      color.b = lerp(color.b, 4, bloom * 0.7)
    },
  })
}

/** The dish under the pot, with a raised, rounded rim and a stain where water stood. */
export function createSaucerGeometry() {
  const profile: ProfilePoint[] = [
    [0.046, 0],
    ...arc(0.0525, 0.0025, 0.0025, -Math.PI / 2, -0.35, 4),
    ...arc(0.058, 0.0108, 0.0016, -0.35, Math.PI - 0.35, 7),
    [0.0535, 0.0062],
    ...arc(0.0505, 0.0068, 0.0022, -0.5, -Math.PI / 2, 3),
    [0.036, 0.0046],
  ]
  return revolve(profile, 64, {
    tint: (color, angle, height, row) => {
      const inside = row >= 13 ? 1 : 0
      const stain = inside * (1 - smoothstep(height + patches(angle, 0) * 0.0005, 0.0048, 0.0068))
      color.setRGB(1.05 - 0.28 * stain, 1.35 - 0.42 * stain, 1.6 - 0.55 * stain)
    },
  })
}

const LEAF_RINGS = 14
const LEAF_SIDES = 12

/**
 * One echeveria leaf along +y, a unit long and wide: narrow where it joins the
 * stem, broadest near the end, then rounding off into a short point. The face
 * toward the plant's middle (−z) is gently cupped, the back full.
 */
export function createLeafGeometry() {
  const positions: number[] = []
  const colors: number[] = []
  const indices: number[] = []
  const base = new Color('#e2e8dc')
  const body = new Color('#c4d6ca')
  const blush = new Color('#d79a86')
  const color = new Color()
  for (let ring = 0; ring <= LEAF_RINGS; ring += 1) {
    // Rings gather at the tip, where the outline turns.
    const along = 1 - (1 - ring / LEAF_RINGS) ** 1.8
    const spoon = lerp(0.36, 1, smoothstep(along, 0, 0.66))
    // A rounded shoulder that ends just short of the tip, and the point drawn out of its middle.
    const shoulder = Math.sqrt(Math.max(0, 1 - Math.max(0, (along - 0.45) / 0.51) ** 1.9))
    const point = Math.min(0.3, 2.2 * (1 - along))
    const width = 0.5 * spoon * Math.min(1, Math.hypot(shoulder, point))
    const thickness = 0.2 * lerp(0.95, 1, along) * Math.min(1, width / 0.36) ** 0.8
    for (let side = 0; side < LEAF_SIDES; side += 1) {
      const angle = (side / LEAF_SIDES) * Math.PI * 2
      const across = Math.cos(angle)
      const x = across * width
      const depth = Math.sin(angle)
      // Full below, flatter above; the margins and the tip lift toward the light.
      const z = depth * thickness * (depth > 0 ? 1 : 0.55) - 0.42 * x * x - 0.26 * along ** 2.4
      positions.push(x, along, z)
      color.copy(base).lerp(body, smoothstep(along, 0.05, 0.6))
      const edge = Math.abs(across) ** 6 * smoothstep(along, 0.45, 0.85) * 0.22
      color.lerp(blush, Math.max(edge, smoothstep(along, 0.86, 0.99) * 0.9))
      colors.push(color.r, color.g, color.b)
      if (ring === 0) continue
      const index = ring * LEAF_SIDES + side
      const next = ring * LEAF_SIDES + ((side + 1) % LEAF_SIDES)
      indices.push(index - LEAF_SIDES, index, next - LEAF_SIDES, index, next, next - LEAF_SIDES)
    }
  }
  const geometry = new BufferGeometry()
  geometry.setAttribute('position', new BufferAttribute(new Float32Array(positions), 3))
  geometry.setAttribute('color', new BufferAttribute(new Float32Array(colors), 3))
  geometry.setIndex(indices)
  geometry.computeVertexNormals()
  return geometry
}

export type Leaf = { angle: number; tilt: number; length: number; width: number; lift: number; color: Color }

const GOLDEN_ANGLE = Math.PI * (3 - Math.sqrt(5))
const YOUNG = new Color('#ffffff')
const OLD = new Color('#b0c4ba')

/** Outer leaves are the oldest: long and nearly flat. The newest stand up small in the middle. */
export function rosette(count: number): Leaf[] {
  const random = sequence(23)
  const vary = (amount: number) => (random() * 2 - 1) * amount
  return Array.from({ length: count }, (_, index) => {
    const age = count === 1 ? 1 : index / (count - 1)
    const length = lerp(0.064, 0.015, age ** 1.1) * (1 + vary(0.07))
    return {
      angle: index * GOLDEN_ANGLE + vary(0.09),
      tilt: lerp(1.3, 0.16, age ** 1.25) + vary(0.06),
      length,
      width: length * lerp(0.6, 0.72, age) * (1 + vary(0.05)),
      lift: lerp(0.009, 0.02, age),
      color: OLD.clone().lerp(YOUNG, age ** 0.8).multiplyScalar(1 + vary(0.05)),
    }
  })
}

type Pebble = { x: number; z: number; size: number; color: Color }

const STONES = ['#a7a196', '#8d8981', '#d6cbb6', '#c2b49c', '#b9b3a8', '#77726a', '#e0d8c8', '#b0785c']

/** Where the pot's inside wall stops the gravel. */
const GRAVEL_RADIUS = 0.0495

function scatter(): Pebble[] {
  const random = sequence(91)
  const stone = () => new Color(STONES[Math.floor(random() * STONES.length)]).multiplyScalar(0.85 + random() * 0.25)
  const large: Pebble[] = [
    { x: 0.031, z: 0.03, size: 0.0056, color: new Color('#d9cfbd') },
    { x: -0.041, z: 0.012, size: 0.005, color: new Color('#98938a') },
    { x: -0.022, z: 0.038, size: 0.0043, color: new Color('#b57a5e') },
    { x: 0.04, z: -0.016, size: 0.0048, color: new Color('#aaa498') },
  ]
  const small: Pebble[] = []
  const COUNT = 300
  for (let index = 0; index < COUNT; index += 1) {
    // An even spiral, shaken until its pattern is gone. The stem hides the middle.
    const radius = GRAVEL_RADIUS * Math.sqrt(lerp(0.03, 1, (index + 0.5) / COUNT)) + (random() - 0.5) * 0.003
    const angle = index * GOLDEN_ANGLE + (random() - 0.5) * 0.12
    const size = 0.0022 + random() ** 2 * 0.0014
    const within = Math.min(radius, GRAVEL_RADIUS)
    const pebble = { x: Math.cos(angle) * within, z: Math.sin(angle) * within, size, color: stone() }
    if (large.every((other) => Math.hypot(other.x - pebble.x, other.z - pebble.z) > other.size + size * 0.4)) small.push(pebble)
  }
  return [...large, ...small]
}

export const pebbles = scatter()

/** A water-worn stone, slightly lopsided; every pebble is this one, turned and stretched. */
export function createPebbleGeometry() {
  const faceted = new OctahedronGeometry(1, 1)
  // Shared vertices shade smoothly.
  faceted.deleteAttribute('normal')
  faceted.deleteAttribute('uv')
  const geometry = mergeVertices(faceted)
  faceted.dispose()
  const position = geometry.getAttribute('position')
  for (let index = 0; index < position.count; index += 1) {
    const x = position.getX(index)
    const y = position.getY(index)
    const z = position.getZ(index)
    const bulge = 1 + 0.13 * Math.sin(x * 3 + 1) * Math.cos(z * 2.6) + 0.08 * Math.sin(y * 4 + x)
    position.setXYZ(index, x * bulge, y * bulge, z * bulge)
  }
  geometry.computeVertexNormals()
  return geometry
}

/** Pours the gravel: call once, before the first frame. */
export function layPebbles(mesh: InstancedMesh) {
  const random = sequence(57)
  const stone = new Object3D()
  pebbles.forEach(({ x, z, size, color }, index) => {
    stone.position.set(x, size * (0.25 + random() * 0.3), z)
    stone.rotation.set((random() - 0.5) * 0.7, random() * Math.PI * 2, (random() - 0.5) * 0.7)
    stone.scale.set(size * (1 + random() * 0.35), size * (0.6 + random() * 0.25), size * (0.85 + random() * 0.2))
    stone.updateMatrix()
    mesh.setMatrixAt(index, stone.matrix)
    mesh.setColorAt(index, color)
  })
}
