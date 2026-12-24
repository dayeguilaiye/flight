import { BufferAttribute, BufferGeometry, Euler, MathUtils, Quaternion, Vector3 } from 'three'

/** Half a leaf's outline, from the stalk to the tip: along the leaf and out from its midrib, for a leaf 1 long. */
const LEAF_OUTLINE = [
  [0.08, 0.12],
  [0.24, 0.24],
  [0.42, 0.27],
  [0.62, 0.215],
  [0.82, 0.1],
] as const

/** Each half of the leaf rises this much from the midrib, so a leaf seen from the side is never quite a line. */
const FOLD = 0.35

export type SprayShape = { seed: number; length: number; leaves: number; leafLength: readonly [number, number] }

/**
 * The leaves of a twig in one geometry: along a stem from the origin toward +x, on
 * alternating sides, most of them facing ±z (the sun), each turned its own way.
 * Only its shadow is ever seen, so it has positions and nothing else, and no stem:
 * the soft shadows' few taps mostly miss something that thin and would speckle it.
 */
export function createSprayGeometry({ seed, length, leaves, leafLength }: SprayShape) {
  const positions: number[] = []
  const index: number[] = []
  let state = seed
  const random = () => {
    state = (state * 16807) % 2147483647
    return state / 2147483647
  }

  /** The stem droops toward −y along its length. */
  const droop = length * 0.16
  const stemPoint = (t: number, target: Vector3) => target.set(length * t, -droop * t * t, 0.03 * Math.sin(t * 5))

  const point = new Vector3()
  const corner = new Vector3()
  const rotation = new Quaternion()
  const euler = new Euler()
  for (let leaf = 0; leaf < leaves; leaf += 1) {
    // Thinner near the branch, and one leaf at the very tip.
    const t = leaf === leaves - 1 ? 1 : Math.pow((leaf + 0.6 + 0.5 * random()) / leaves, 0.8)
    const side = leaf % 2 === 0 ? 1 : -1
    const size = MathUtils.lerp(leafLength[0], leafLength[1], random()) * (1 - 0.25 * t)
    const spread = leaf === leaves - 1 ? 0 : side * (0.55 + 0.75 * random())
    rotation.setFromEuler(euler.set((random() - 0.5) * 1.3, (random() - 0.5) * 1.1, spread - 0.32 * t, 'ZYX'))
    stemPoint(t, point)

    const place = (along: number, out: number) => {
      corner.set(along * size, out * size, Math.abs(out) * size * FOLD).applyQuaternion(rotation).add(point)
      positions.push(corner.x, corner.y, corner.z)
    }
    const base = positions.length / 3
    place(0, 0)
    place(1, 0)
    for (const [along, out] of LEAF_OUTLINE) place(along, out)
    for (const [along, out] of LEAF_OUTLINE) place(along, -out)
    // Each half is a fan from the stalk to the tip.
    for (const half of [base + 2, base + 2 + LEAF_OUTLINE.length]) {
      for (let step = 1; step < LEAF_OUTLINE.length; step += 1) index.push(base, half + step - 1, half + step)
      index.push(base, half + LEAF_OUTLINE.length - 1, base + 1)
    }
  }

  const geometry = new BufferGeometry()
  geometry.setAttribute('position', new BufferAttribute(new Float32Array(positions), 3))
  geometry.setIndex(index)
  geometry.computeBoundingSphere()
  return geometry
}
