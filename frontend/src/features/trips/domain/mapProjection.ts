import type { LonLat } from '../types'

/** x grows east, y grows south, as SVG expects. */
export type Point = [x: number, y: number]
export type Size = { width: number; height: number }
export type Padding = { top: number; right: number; bottom: number; left: number }
/** screen = world * scale + (tx, ty) */
export type Fit = { scale: number; tx: number; ty: number }
export type LegCurve = { d: string; at: (t: number) => { x: number; y: number; angle: number } }

/** World units per degree of latitude, so one unit is about 11 m. */
const UNITS_PER_DEGREE = 10_000

type LonLatBounds = [west: number, south: number, east: number, north: number]
type WorldBounds = [minX: number, minY: number, maxX: number, maxY: number]

/** Local equirectangular: accurate enough across one city, and straight lines stay straight. */
export function toWorld(at: LonLat, origin: LonLat): Point {
  return [
    (at[0] - origin[0]) * Math.cos((origin[1] * Math.PI) / 180) * UNITS_PER_DEGREE,
    (origin[1] - at[1]) * UNITS_PER_DEGREE,
  ]
}

export function boundsCentre([west, south, east, north]: LonLatBounds): LonLat {
  return [(west + east) / 2, (south + north) / 2]
}

export function toWorldBounds([west, south, east, north]: LonLatBounds, origin: LonLat): WorldBounds {
  return [...toWorld([west, north], origin), ...toWorld([east, south], origin)]
}

/** How tall a card of this width must be for world `bounds` to fill it, within limits: each view gets the shape of what it shows. */
export function heightFor([minX, minY, maxX, maxY]: WorldBounds, width: number, padding: Padding, limits: { min: number; max: number }): number {
  const inner = width - padding.left - padding.right
  const height = padding.top + padding.bottom + inner * ((maxY - minY) / (maxX - minX))
  return Math.round(Math.min(Math.max(height, limits.min), limits.max))
}

/** The largest uniform scale that keeps world `bounds` inside the padded box, centred in it. */
export function fitView([minX, minY, maxX, maxY]: WorldBounds, size: Size, padding: Padding): Fit {
  const width = size.width - padding.left - padding.right
  const height = size.height - padding.top - padding.bottom
  const scale = Math.min(width / (maxX - minX), height / (maxY - minY))
  return {
    scale,
    tx: padding.left + width / 2 - ((minX + maxX) / 2) * scale,
    ty: padding.top + height / 2 - ((minY + maxY) / 2) * scale,
  }
}

export function toScreen([x, y]: Point, { scale, tx, ty }: Fit): Point {
  return [x * scale + tx, y * scale + ty]
}

function pair([x, y]: Point): string {
  return `${Number(x.toFixed(1))} ${Number(y.toFixed(1))}`
}

export function linePath(line: LonLat[], origin: LonLat): string {
  return line.length === 0 ? '' : `M${line.map((at) => pair(toWorld(at, origin))).join('L')}`
}

export function ringPath(ring: LonLat[], origin: LonLat): string {
  return ring.length === 0 ? '' : `${linePath(ring, origin)}Z`
}

/** A quadratic Bézier. A positive `bend` bows to the right of the direction of travel. */
export function legCurve(from: Point, to: Point, bend = 0): LegCurve {
  const [dx, dy] = [to[0] - from[0], to[1] - from[1]]
  const control: Point = [(from[0] + to[0]) / 2 - dy * bend, (from[1] + to[1]) / 2 + dx * bend]
  const along = (axis: 0 | 1, t: number) =>
    (1 - t) ** 2 * from[axis] + 2 * (1 - t) * t * control[axis] + t ** 2 * to[axis]
  const slope = (axis: 0 | 1, t: number) =>
    2 * (1 - t) * (control[axis] - from[axis]) + 2 * t * (to[axis] - control[axis])
  return {
    d: `M${pair(from)}Q${pair(control)} ${pair(to)}`,
    at: (t) => ({
      x: along(0, t),
      y: along(1, t),
      angle: (Math.atan2(slope(1, t), slope(0, t)) * 180) / Math.PI,
    }),
  }
}
