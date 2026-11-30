export type Vec3 = readonly [number, number, number]

/**
 * A camera shot: where to look, from which direction, and how much of the scene
 * must stay visible around the target. Angles are in degrees; azimuth 0 looks
 * from the viewer's side of the desk (+z) and grows clockwise seen from above.
 */
export type CameraShot = {
  target: Vec3
  azimuth: number
  elevation: number
  /** Width and height in meters, measured across the view at the target. */
  frame: readonly [number, number]
  /** Vertical field of view in degrees. */
  fov: number
}

const toRadians = (degrees: number) => (degrees * Math.PI) / 180

/** Camera position that keeps the shot's frame fully visible at the given aspect ratio. */
export function cameraPosition(shot: CameraShot, aspect: number): Vec3 {
  const tanHalfFov = Math.tan(toRadians(shot.fov) / 2)
  const [width, height] = shot.frame
  const distance = Math.max(height / 2 / tanHalfFov, width / 2 / (tanHalfFov * aspect))
  const azimuth = toRadians(shot.azimuth)
  const elevation = toRadians(shot.elevation)
  const [x, y, z] = shot.target
  return [
    x + distance * Math.cos(elevation) * Math.sin(azimuth),
    y + distance * Math.sin(elevation),
    z + distance * Math.cos(elevation) * Math.cos(azimuth),
  ]
}

/** The same shot pushed in close, used when the camera dives into an object. */
export function diveShot(shot: CameraShot): CameraShot {
  return { ...shot, frame: [shot.frame[0] * 0.14, shot.frame[1] * 0.14] }
}
