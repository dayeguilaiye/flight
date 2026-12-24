import { CylinderGeometry, ExtrudeGeometry, LatheGeometry, Shape, Vector2, type BufferGeometry } from 'three'
import { mergeGeometries, mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js'

export type Point = readonly [number, number]

/** Turns a profile of [radius, height] points; listed bottom to top, the faces point outward. */
export const turned = (profile: readonly Point[], segments: number) =>
  new LatheGeometry(
    profile.map(([x, y]) => new Vector2(x, y)),
    segments,
  )

/** Points along an arc around a center, angles in degrees. */
export function arc([x, y]: Point, [rx, ry]: Point, from: number, to: number, steps: number): Point[] {
  return Array.from({ length: steps + 1 }, (_, index) => {
    const angle = ((from + ((to - from) * index) / steps) * Math.PI) / 180
    return [x + Math.cos(angle) * rx, y + Math.sin(angle) * ry]
  })
}

/** A flat bar with rounded ends around two or three points (counter-clockwise), centered on z = 0. */
export function plate(points: readonly Point[], radius: number, thickness: number, bevel = 0.0003): BufferGeometry {
  const shape = new Shape()
  points.forEach(([x, y], index) => {
    const before = points[(index + points.length - 1) % points.length]
    const after = points[(index + 1) % points.length]
    // Around each corner, from the outward normal of the edge that arrives to that of the one that leaves.
    const from = Math.atan2(y - before[1], x - before[0]) - Math.PI / 2
    const to = Math.atan2(after[1] - y, after[0] - x) - Math.PI / 2
    shape.absarc(x, y, radius - bevel, from, to, false)
  })
  const extruded = new ExtrudeGeometry(shape, { depth: thickness - 2 * bevel, bevelSize: bevel, bevelThickness: bevel, bevelSegments: 1, curveSegments: 5 })
  extruded.translate(0, 0, -thickness / 2 + bevel)
  const indexed = mergeVertices(extruded)
  extruded.dispose()
  return indexed
}

/** A cylinder lying along z. */
export function pin([x, y]: Point, radius: number, from: number, to: number, segments = 12): BufferGeometry {
  const cylinder = new CylinderGeometry(radius, radius, to - from, segments)
  cylinder.rotateX(Math.PI / 2)
  cylinder.translate(x, y, (from + to) / 2)
  return cylinder
}

/** A domed bolt head standing on z = `from`, facing +z or −z. */
export function domeHead([x, y]: Point, radius: number, from: number, side: 1 | -1): BufferGeometry {
  const height = radius * 0.62
  const dome = turned([[radius, 0], [radius * 0.92, height * 0.5], [radius * 0.55, height * 0.9], [0, height]], 10)
  dome.rotateX((side * Math.PI) / 2)
  dome.translate(x, y, from)
  return dome
}

/** A hexagonal nut along z, its flats crisp. */
export function hexHead([x, y]: Point, radius: number, from: number, to: number): BufferGeometry {
  const cylinder = pin([0, 0], radius, from, to, 6)
  const flat = cylinder.toNonIndexed()
  flat.computeVertexNormals()
  const indexed = mergeVertices(flat)
  indexed.translate(x, y, 0)
  cylinder.dispose()
  flat.dispose()
  return indexed
}

/** Joins parts that share a material into one mesh's geometry, and frees them. */
export function joined(parts: BufferGeometry[]): BufferGeometry {
  const merged = mergeGeometries(parts)
  parts.forEach((part) => part.dispose())
  return merged
}
