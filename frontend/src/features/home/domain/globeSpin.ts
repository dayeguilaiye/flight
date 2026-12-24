import type { Vec3 } from './framing'

/**
 * How the desk globe turns. Its own space has the north pole at +y; a spin of
 * `angle` radians is a rotation about +y, counter-clockwise seen from the north,
 * so a growing angle carries the surface eastward: to the right, seen from outside.
 */
export type Spin = {
  angle: number
  /** Radians per second. */
  speed: number
}

const toRadians = (degrees: number) => (degrees * Math.PI) / 180

/**
 * The unit vector to a place on the unturned globe: longitude 0 is +x and 90° E
 * is −z, where a sphere geometry puts an equirectangular map that starts at 180° W.
 */
export function placeOnGlobe([longitude, latitude]: readonly [number, number]): Vec3 {
  const lon = toRadians(longitude)
  const lat = toRadians(latitude)
  return [Math.cos(lat) * Math.cos(lon), Math.sin(lat), -Math.cos(lat) * Math.sin(lon)]
}

/** The spin that turns a longitude to face the direction (x, z), whichever way round is shorter from `near`. */
export function spinToFace(longitude: number, x: number, z: number, near: number): number {
  const angle = Math.atan2(-z, x) - toRadians(longitude)
  return angle + 2 * Math.PI * Math.round((near - angle) / (2 * Math.PI))
}

/** How many pixels a sphere's radius covers, seen from `distance` with a vertical field of view of `fov` degrees. */
export function radiusOnScreen(radius: number, distance: number, fov: number, viewportHeight: number): number {
  return (radius / (distance * Math.tan(toRadians(fov) / 2))) * (viewportHeight / 2)
}

/** The spin that keeps the middle of the globe under a pointer that moved this far sideways. */
export function spinForDrag(pixels: number, radiusInPixels: number): number {
  return pixels / radiusInPixels
}

/** Friction: the speed falls to about a third every this many seconds. */
const COAST_SECONDS = 0.9
/** Slower than this it has stopped. */
const STILL = 0.004

/** Turns on its own for `delta` seconds, slowing down. */
export function coast(spin: Spin, delta: number): void {
  const next = spin.speed * Math.exp(-delta / COAST_SECONDS)
  spin.angle += (spin.speed - next) * COAST_SECONDS
  spin.speed = Math.abs(next) < STILL ? 0 : next
}

/** Higher is quicker: it is within a hundredth of the way after about 6.6 / stiffness seconds. */
const TURN_STIFFNESS = 4.2

/** Turns toward `goal` for `delta` seconds: gathers speed, then settles without overshooting (a critically damped spring). */
export function turnToward(spin: Spin, goal: number, delta: number): void {
  const offset = spin.angle - goal
  const pull = spin.speed + TURN_STIFFNESS * offset
  const decay = Math.exp(-TURN_STIFFNESS * delta)
  spin.angle = goal + (offset + pull * delta) * decay
  spin.speed = (spin.speed - TURN_STIFFNESS * pull * delta) * decay
}
