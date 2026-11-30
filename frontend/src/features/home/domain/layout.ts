import type { CameraShot, Vec3 } from './framing'
import type { FocusableId } from './look'

/**
 * Scene units are meters. The desk top is y = 0, +x points right and +z points
 * toward the viewer. The desk spans x ∈ [-0.8, 0.8] and z ∈ [-0.4, 0.4].
 */
export const deskObjectIds = [
  'mat',
  'notebook',
  'keyboard',
  'console',
  'lamp',
  'mug',
  'plant',
  'calendar',
  'plane',
  'headphones',
  'note',
  'stickerSheet',
] as const
export type DeskObjectId = (typeof deskObjectIds)[number]

export type Placement = {
  position: Vec3
  /** Rotation around the vertical axis in degrees, counter-clockwise seen from above. */
  yaw: number
}

export type LayoutId = 'landscape' | 'portrait'

export type DeskLayout = {
  overview: CameraShot
  closeUps: Record<FocusableId, CameraShot>
  placements: Record<DeskObjectId, Placement>
  /**
   * Where the keyboard close-up may slide along the keyboard, in keyboard-local
   * x. Only the portrait close-up, which shows about one octave, needs it.
   */
  keyboardPan: { initial: number; min: number; max: number } | null
}

/** Narrower than this, the desk is arranged as a tall flat lay. */
const PORTRAIT_BELOW_ASPECT = 0.85

export function layoutForAspect(aspect: number): LayoutId {
  return aspect < PORTRAIT_BELOW_ASPECT ? 'portrait' : 'landscape'
}

/** The cutting mat's top surface; objects lying on the mat sit this high. */
export const MAT_THICKNESS = 0.003

const onMat = (x: number, z: number, yaw: number): Placement => ({ position: [x, MAT_THICKNESS, z], yaw })
const onDesk = (x: number, z: number, yaw: number): Placement => ({ position: [x, 0, z], yaw })

type CloseUp = Omit<CameraShot, 'target'> & {
  /** Moves the target away from the object's origin, in world meters. */
  offset?: Vec3
}

function closeUps(placements: Record<DeskObjectId, Placement>, shots: Record<FocusableId, CloseUp>) {
  const aimed = {} as Record<FocusableId, CameraShot>
  for (const id of Object.keys(shots) as FocusableId[]) {
    const { offset = [0, 0, 0], ...shot } = shots[id]
    const [x, y, z] = placements[id].position
    aimed[id] = { ...shot, target: [x + offset[0], y + offset[1], z + offset[2]] }
  }
  return aimed
}

/** Landscape: the mat spans x ∈ [−0.48, 0.44], z ∈ [−0.28, 0.34]. */
const landscapePlacements: Record<DeskObjectId, Placement> = {
  mat: onDesk(-0.02, 0.03, 0),
  notebook: onMat(-0.2, -0.04, 6),
  keyboard: onMat(-0.04, 0.22, 2),
  console: onMat(0.3, -0.02, -14),
  lamp: onDesk(-0.6, -0.26, -35),
  mug: onDesk(0.08, -0.32, 20),
  plant: onDesk(0.58, -0.27, 0),
  calendar: onDesk(0.3, -0.32, -10),
  plane: onDesk(0.53, 0.08, 30),
  headphones: onDesk(-0.6, 0.18, -20),
  note: onMat(0.34, 0.27, 8),
  stickerSheet: onDesk(0.55, 0.27, -8),
}

/** Portrait: the mat is turned a quarter and spans x ∈ [−0.31, 0.31], z ∈ [−0.46, 0.46]. */
const portraitPlacements: Record<DeskObjectId, Placement> = {
  mat: onDesk(0, 0, 90),
  notebook: onMat(-0.07, -0.17, 0),
  keyboard: onMat(0.04, 0.36, 0),
  console: onMat(0.19, -0.14, -6),
  // Far enough left that its shade stays out of the notebook close-up; at night its light still lands on the notebook.
  lamp: onDesk(-0.5, -0.36, -35),
  mug: onMat(-0.19, 0.08, 20),
  plant: onDesk(0.27, -0.36, 0),
  calendar: onMat(0.08, 0.12, -4),
  plane: onMat(-0.03, 0.04, 28),
  headphones: onMat(-0.25, 0.38, -15),
  note: onMat(-0.06, 0.18, 6),
  stickerSheet: onMat(0.21, 0.09, -6),
}

export const layouts: Record<LayoutId, DeskLayout> = {
  landscape: {
    overview: { target: [0, 0, 0], azimuth: 8, elevation: 50, frame: [1.32, 0.78], fov: 32 },
    placements: landscapePlacements,
    keyboardPan: null,
    closeUps: closeUps(landscapePlacements, {
      notebook: { azimuth: 6, elevation: 68, frame: [0.36, 0.25], fov: 30 },
      keyboard: { azimuth: 2, elevation: 42, frame: [0.52, 0.22], fov: 30, offset: [0, 0.01, 0] },
      // The console is picked up: this is where it is held, upright in front of the camera.
      console: { azimuth: -4, elevation: 40, frame: [0.25, 0.24], fov: 30, offset: [-0.05, 0.16, 0.14] },
    }),
  },
  portrait: {
    overview: { target: [0, 0, 0.03], azimuth: 0, elevation: 80, frame: [0.52, 1.02], fov: 36 },
    placements: portraitPlacements,
    keyboardPan: { initial: -0.07, min: -0.135, max: 0.135 },
    closeUps: closeUps(portraitPlacements, {
      notebook: { azimuth: 0, elevation: 86, frame: [0.32, 0.26], fov: 34 },
      // About one octave across a phone, so each white key is a comfortable target.
      keyboard: { azimuth: 0, elevation: 62, frame: [0.2, 0.17], fov: 34, offset: [-0.07, 0.01, -0.04] },
      console: { azimuth: 0, elevation: 58, frame: [0.1, 0.236], fov: 34, offset: [-0.07, 0.16, 0.1] },
    }),
  },
}
