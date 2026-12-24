import type { Vec3 } from '../../../domain/framing'

/** The lamp's joints, in meters. The arm works in its own vertical plane, reaching along local +x. */
export const SHOULDER: Vec3 = [0, 0.036, 0]
export const ELBOW: Vec3 = [-0.044, 0.292, 0]
export const WRIST: Vec3 = [0.2, 0.342, 0]

/** Each section is a pair of rods, this far either side of the arm's plane. */
export const ROD_GAP = 0.0062
export const ROD_RADIUS = 0.0034

export const BASE_RADIUS = 0.0712

/** The shade's frame hangs this far below the wrist, along the shade's axis. */
export const SHADE_OFFSET = 0.03
/** The shade's opening, in the shade's frame. */
export const OPENING = { y: -0.045, radius: 0.0586 }
