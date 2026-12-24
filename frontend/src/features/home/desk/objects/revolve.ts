import { BufferAttribute, BufferGeometry, Color } from 'three'

/** A point on a turned object's outline: distance from the axis, then height. */
export type ProfilePoint = readonly [radius: number, height: number]

type Shape = {
  /** Added to the radius at this angle. */
  displace?: (angle: number, height: number, row: number) => number
  /** Darkens or tints the material's color; starts out white. */
  tint?: (color: Color, angle: number, height: number, row: number) => void
}

/** Points along a circular arc in the outline's plane; angles from +radius toward +height. */
export function arc(radius: number, height: number, size: number, from: number, to: number, steps: number): ProfilePoint[] {
  return Array.from({ length: steps + 1 }, (_, step) => {
    const angle = from + ((to - from) * step) / steps
    return [radius + Math.cos(angle) * size, height + Math.sin(angle) * size] as const
  })
}

/**
 * Turns an outline around the y axis, like `LatheGeometry`, but closed without a
 * seam (so displaced surfaces shade smoothly all the way around) and with room
 * for relief and vertex colors. The outline runs up the outside, then down the inside.
 */
export function revolve(profile: readonly ProfilePoint[], segments: number, { displace, tint }: Shape = {}): BufferGeometry {
  const positions = new Float32Array(profile.length * segments * 3)
  const colors = new Float32Array(positions.length)
  const indices: number[] = []
  const color = new Color()
  profile.forEach(([radius, height], row) => {
    for (let segment = 0; segment < segments; segment += 1) {
      const angle = (segment / segments) * Math.PI * 2
      const r = radius + (displace?.(angle, height, row) ?? 0)
      const index = row * segments + segment
      positions.set([Math.cos(angle) * r, height, Math.sin(angle) * r], index * 3)
      color.setRGB(1, 1, 1)
      tint?.(color, angle, height, row)
      color.toArray(colors, index * 3)
      if (row === 0) continue
      const below = index - segments
      const next = row * segments + ((segment + 1) % segments)
      indices.push(below, index, next - segments, index, next, next - segments)
    }
  })
  const geometry = new BufferGeometry()
  geometry.setAttribute('position', new BufferAttribute(positions, 3))
  geometry.setAttribute('color', new BufferAttribute(colors, 3))
  geometry.setIndex(indices)
  geometry.computeVertexNormals()
  return geometry
}
