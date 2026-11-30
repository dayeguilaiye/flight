/**
 * The room around the desk, in meters (see `domain/layout.ts` for the axes). The
 * desk's back edge stands just in front of the back wall, and a wide window in
 * that wall, left of center, lets the light in from behind.
 */
export const WALL_Z = -0.43
export const WALL_THICKNESS = 0.1

/** The window opening in the back wall. */
export const WINDOW = { left: -1.1, right: 0.26, bottom: 0.1, top: 0.98 } as const
/** Mullions split the opening into four columns; a transom sits this high. */
export const WINDOW_COLUMNS = 4
export const TRANSOM_Y = 0.66
/** The glass sits in the middle of the wall's thickness. */
export const GLASS_Z = WALL_Z - WALL_THICKNESS / 2

/** Venetian blinds hang inside the opening, in front of the glass. */
export const BLINDS = {
  z: WALL_Z - 0.022,
  slats: 38,
  /** Each slat's depth, front to back. */
  depth: 0.025,
  headrail: 0.03,
  /** Spacing when stacked up under the headrail. */
  stacked: 0.0042,
  /** Slat angle when lowered and open, in radians. */
  open: 0.62,
} as const
/** The blind's bottom rail, pulled up under the headrail or let down to the sill. */
export const BLIND_RAIL = {
  up: WINDOW.top - BLINDS.headrail - (BLINDS.slats + 1) * BLINDS.stacked,
  down: WINDOW.bottom + 0.012,
} as const
/** Lowered, the slats hang this far apart, the first one this pitch below the headrail. */
export const SLAT_PITCH = (WINDOW.top - BLINDS.headrail - BLIND_RAIL.down) / (BLINDS.slats + 1)

/** The view outside is a painted backdrop this far behind the wall. */
export const SCENERY = { z: -1.65, center: [-0.95, -0.5] as const, width: 3.7 } as const
