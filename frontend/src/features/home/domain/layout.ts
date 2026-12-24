import type { CameraShot, Vec3 } from './framing'
import type { FocusableId } from './look'
import type { PlaneLoop, PlaneSpot } from './paperPlane'

/**
 * Scene units are meters. The desk top is y = 0, +x points right and +z points
 * toward the viewer. The desk spans x ∈ [-0.8, 0.8] and z ∈ [-0.4, 0.4].
 */
export const deskObjectIds = [
  'mat',
  'notebook',
  'keyboard',
  'console',
  'crate',
  'globe',
  'lamp',
  'mug',
  'plant',
  'calendar',
  'plane',
  'headphones',
  'note',
  'stickerSheet',
  'pencil',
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
  /** Where the boarding pass lies, measured from the globe's base: one end is slipped under it. */
  pass: Placement
  /** Where the paper plane can come to rest, one spot beside each work; it starts on the first. */
  planeSpots: ReadonlyArray<PlaneSpot<FocusableId>>
  /** The circuit a thrown plane flies around the room before it lands. */
  planeLoop: PlaneLoop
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

const spot = (id: FocusableId, x: number, y: number, z: number, yawDegrees: number, spreadDegrees: number): PlaneSpot<FocusableId> => ({
  id,
  position: [x, y, z],
  yaw: (yawDegrees * Math.PI) / 180,
  spread: (spreadDegrees * Math.PI) / 180,
})
const restingOn = ({ position, yaw }: PlaneSpot<FocusableId>): Placement => ({ position, yaw: (yaw * 180) / Math.PI })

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

/** Each spot leaves room for the plane (16 cm nose to tail, 9 cm across) at any yaw within its spread. */
const landscapeSpots = [
  spot('crate', 0.53, 0, 0.08, 20, 30),
  spot('notebook', -0.47, MAT_THICKNESS, -0.07, 180, 30),
  spot('keyboard', -0.39, MAT_THICKNESS, 0.25, 180, 8),
  // In front of the console, above the note.
  spot('console', 0.3, MAT_THICKNESS, 0.13, 10, 10),
  // In front of the boarding pass, between the notebook and the console.
  spot('globe', 0.055, MAT_THICKNESS, -0.045, 20, 20),
]

/** Landscape: the mat spans x ∈ [−0.48, 0.44], z ∈ [−0.28, 0.34]. */
const landscapePlacements: Record<DeskObjectId, Placement> = {
  mat: onDesk(-0.02, 0.03, 0),
  notebook: onMat(-0.2, -0.04, 6),
  keyboard: onMat(-0.04, 0.22, 2),
  console: onMat(0.3, -0.02, -14),
  crate: onDesk(0.56, -0.08, -10),
  lamp: onDesk(-0.6, -0.26, -35),
  // The boarding pass under it reaches 20 cm to its left.
  globe: onMat(0.16, -0.2, 0),
  mug: onDesk(-0.3, -0.33, 20),
  plant: onDesk(0.58, -0.27, 0),
  // Clear of the globe, which stands in front of it and to its left.
  calendar: onDesk(0.4, -0.33, -12),
  plane: restingOn(landscapeSpots[0]),
  headphones: onDesk(-0.6, 0.18, -20),
  note: onMat(0.34, 0.27, 8),
  stickerSheet: onDesk(0.55, 0.27, -8),
  // In front of the notebook's right page, where a hand would put it down; clear of the ribbon.
  pencil: onMat(-0.045, 0.105, 5),
}

const portraitSpots = [
  spot('notebook', -0.05, MAT_THICKNESS, 0.035, -95, 15),
  // The one free strip of mat, below the notebook and the console, serves three works: the nose points at the
  // one it landed for, and the plane is only ever on one of them. Spread so that throws reach all three.
  spot('console', 0.126, MAT_THICKNESS, 0.006, 15, 8),
  spot('crate', 0.044, MAT_THICKNESS, -0.008, 150, 8),
  spot('globe', 0.084, MAT_THICKNESS, -0.012, 40, 8),
  spot('keyboard', 0.15, MAT_THICKNESS, 0.22, 0, 8),
]

/** Portrait: the mat is turned a quarter and spans x ∈ [−0.31, 0.31], z ∈ [−0.46, 0.46]. */
const portraitPlacements: Record<DeskObjectId, Placement> = {
  mat: onDesk(0, 0, 90),
  notebook: onMat(-0.07, -0.17, 0),
  keyboard: onMat(0.04, 0.36, 0),
  console: onMat(0.19, -0.14, -6),
  crate: onMat(-0.15, -0.345, 4),
  // The tallest thing on the desk: far enough from the wall that its top stays below the buttons at the top of a phone's screen.
  globe: onMat(0.17, -0.335, 0),
  // Far enough left that its shade stays out of the notebook close-up; at night its light still lands on the notebook.
  lamp: onDesk(-0.5, -0.33, -35),
  mug: onMat(-0.19, 0.075, 20),
  // Under the mug, in the last free corner of the mat.
  plant: onMat(-0.18, 0.215, 0),
  calendar: onMat(0.08, 0.12, -4),
  plane: restingOn(portraitSpots[0]),
  // Beside the mat, off a phone's screen like the lamp: no room is left on it, and the sound button is always in reach.
  headphones: onDesk(-0.5, 0.17, -20),
  note: onMat(-0.06, 0.18, 6),
  stickerSheet: onMat(0.21, 0.09, -6),
  // In the gap between the notebook and the console.
  pencil: onMat(0.116, -0.165, 86),
}

export const layouts: Record<LayoutId, DeskLayout> = {
  landscape: {
    overview: { target: [-0.02, 0.06, -0.06], azimuth: 8, elevation: 40, frame: [1.32, 0.9], fov: 32 },
    placements: landscapePlacements,
    // To the globe's left and a little in front, where the sun reaches it.
    pass: { position: [-0.113, 0.0004, 0.038], yaw: 12 },
    keyboardPan: null,
    planeSpots: landscapeSpots,
    planeLoop: { center: [0.02, 0.42, 0.03], radii: [0.58, 0.27], bounds: { x: [-0.68, 0.66], z: [-0.35, 0.45] }, pace: 1 },
    closeUps: closeUps(landscapePlacements, {
      notebook: { azimuth: 6, elevation: 68, frame: [0.36, 0.25], fov: 30 },
      keyboard: { azimuth: 2, elevation: 42, frame: [0.52, 0.22], fov: 30, offset: [0, 0.01, 0] },
      // The console is picked up: this is where it is held, upright in front of the camera.
      console: { azimuth: -4, elevation: 40, frame: [0.25, 0.24], fov: 30, offset: [-0.05, 0.16, 0.14] },
      crate: { azimuth: -14, elevation: 44, frame: [0.22, 0.17], fov: 30, offset: [0, 0.045, 0] },
      // Low, so the window is behind it, with the pass and its sticker in reach.
      globe: { azimuth: 14, elevation: 24, frame: [0.3, 0.26], fov: 30, offset: [-0.055, 0.085, 0.02] },
    }),
  },
  portrait: {
    overview: { target: [0, 0, 0.03], azimuth: 0, elevation: 80, frame: [0.52, 1.02], fov: 36 },
    placements: portraitPlacements,
    // To the globe's left, between it and the crate.
    pass: { position: [-0.117, 0.0004, -0.022], yaw: -6 },
    keyboardPan: { initial: -0.07, min: -0.135, max: 0.135 },
    planeSpots: portraitSpots,
    // Tight enough that the plane stays on a phone's screen while it circles closer to the camera.
    planeLoop: { center: [0.02, 0.32, 0.03], radii: [0.17, 0.3], bounds: { x: [-0.22, 0.25], z: [-0.36, 0.42] }, pace: 0.65 },
    closeUps: closeUps(portraitPlacements, {
      notebook: { azimuth: 0, elevation: 86, frame: [0.32, 0.26], fov: 34 },
      // About one octave across a phone, so each white key is a comfortable target.
      keyboard: { azimuth: 0, elevation: 62, frame: [0.2, 0.17], fov: 34, offset: [-0.07, 0.01, -0.04] },
      console: { azimuth: 0, elevation: 58, frame: [0.1, 0.236], fov: 34, offset: [-0.07, 0.16, 0.1] },
      crate: { azimuth: 0, elevation: 60, frame: [0.19, 0.2], fov: 34, offset: [0, 0.045, 0] },
      // Low and from the left, so the pass runs toward the camera and the two fill a tall screen corner to corner,
      // with the window behind them.
      globe: { azimuth: -26, elevation: 28, frame: [0.295, 0.3], fov: 34, offset: [-0.076, 0.066, 0.02] },
    }),
  },
}
