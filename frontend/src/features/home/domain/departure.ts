import type { CameraShot, Vec3 } from './framing'

/**
 * Leaving the desk for a work: the sticker peels off and flies at the viewer, the
 * camera dives into the object's screen or page, and a veil in that surface's
 * color covers the cut to the work page. A visitor's first trip takes a second;
 * once they know it, half that.
 */
export type DepartureTiming = {
  /** Seconds from the tap to the work page. */
  duration: number
  /** When the veil starts to cover the view, and how long it takes, in seconds. */
  veilDelay: number
  veilDuration: number
}

export const DEPARTURE_SECONDS = { first: 1.0, again: 0.55 } as const

export function departureTiming(firstTrip: boolean, reducedMotion: boolean): DepartureTiming {
  // With reduced motion nothing flies; a quick fade hides the cut.
  if (reducedMotion) return { duration: 0.18, veilDelay: 0, veilDuration: 0.16 }
  const duration = firstTrip ? DEPARTURE_SECONDS.first : DEPARTURE_SECONDS.again
  return { duration, veilDelay: duration * 0.6, veilDuration: duration * 0.38 }
}

/** Where each part of the departure happens, as fractions of its duration. */
export const DEPARTURE_PHASES = {
  /** The sticker curls off its object. */
  peel: [0, 0.3],
  /** Then flies at the viewer and out of the frame. */
  flight: [0.18, 0.75],
} as const

/** A screen or page to dive into, in world space. */
export type DiveSurface = {
  center: Vec3
  /** Unit vector the surface faces. */
  normal: Vec3
  /** Width and height in meters. */
  size: readonly [number, number]
}

const MAX_ELEVATION = 80
const toDegrees = (radians: number) => (radians * 180) / Math.PI

/** The angle equal to `degrees` (mod 360) that is closest to `near`, so a blend never takes the long way round. */
function closestAngle(degrees: number, near: number): number {
  return degrees + 360 * Math.round((near - degrees) / 360)
}

/**
 * The shot at the end of a dive: square to the surface, as close as the camera can
 * get without turning over, and near enough that the surface fills the view. A
 * surface facing almost straight up keeps the current azimuth, so the picture
 * doesn't spin on the way in.
 */
export function diveShotInto(surface: DiveSurface, from: CameraShot): CameraShot {
  const [nx, ny, nz] = surface.normal
  const elevation = Math.min(MAX_ELEVATION, toDegrees(Math.asin(Math.max(-1, Math.min(1, ny)))))
  const level = Math.hypot(nx, nz) < 0.2
  const azimuth = level ? from.azimuth : closestAngle(toDegrees(Math.atan2(nx, nz)), from.azimuth)
  return {
    target: surface.center,
    azimuth,
    elevation,
    frame: [surface.size[0] * 0.55, surface.size[1] * 0.55],
    fov: from.fov,
  }
}

const mix = (a: number, b: number, t: number) => a + (b - a) * t

/**
 * A shot between two shots. The frame shrinks at a steady rate (geometrically),
 * which reads as a push of constant speed rather than one that stalls at the end.
 */
export function blendShots(from: CameraShot, to: CameraShot, t: number): CameraShot {
  return {
    target: [mix(from.target[0], to.target[0], t), mix(from.target[1], to.target[1], t), mix(from.target[2], to.target[2], t)],
    azimuth: mix(from.azimuth, closestAngle(to.azimuth, from.azimuth), t),
    elevation: mix(from.elevation, to.elevation, t),
    frame: [from.frame[0] * (to.frame[0] / from.frame[0]) ** t, from.frame[1] * (to.frame[1] / from.frame[1]) ** t],
    fov: mix(from.fov, to.fov, t),
  }
}

/** 0…1 progress through `[start, end]` of a departure at `progress` (also 0…1). */
export function phase(progress: number, [start, end]: readonly [number, number]): number {
  return Math.max(0, Math.min(1, (progress - start) / (end - start)))
}

/** Settles at the end. */
export const easeOut = (t: number) => 1 - (1 - t) ** 3
/** Gathers speed, then settles; the dive is under way from its first frames. */
export const easeInOut = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2)

/**
 * Coming back, the camera waits inside the work's surface while the loading veil
 * lifts (about half of it), then pulls back out, in seconds.
 */
export const ARRIVAL = { delay: 0.35, duration: 1.2 } as const
