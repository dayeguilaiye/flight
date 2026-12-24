/**
 * A hexagonal pencil rolling across a table: it never slides, it tips over one
 * edge after another. `across` is the distance between opposite flats, in meters;
 * angles are in radians.
 */
const FACE = Math.PI / 3

/** Where the axis is after rolling by `angle` from resting on a flat: how far across the table, and how high. */
export function rolledPose(angle: number, across: number): { shift: number; height: number } {
  // A regular hexagon's side is as long as its corners are far from its center.
  const side = across / Math.sqrt(3)
  // Halfway through each face the pencil stands on an edge and the next one takes over.
  const faces = Math.floor(angle / FACE)
  const lean = angle - faces * FACE - FACE / 2
  return { shift: side * (faces + 0.5 + Math.sin(lean)), height: side * Math.cos(lean) }
}

/** A tap rolls it by two faces. */
export const ROLL_ANGLE = 2 * FACE
const TRAVEL_SECONDS = 0.5
const SETTLE_SECONDS = 0.45
export const ROLL_SECONDS = TRAVEL_SECONDS + SETTLE_SECONDS
/** Turning speed as the finger lets go and as the last face lands, radians a second. */
const PUSH = 5.6
const ARRIVAL = 2.4
/** It rocks on the face it landed on this often a second, dying away at this rate. */
const ROCKING = 4.4
const DAMPING = 9

/** How far it has rolled `time` seconds after the push. */
export function rollAngle(time: number): number {
  if (time <= 0) return 0
  if (time >= ROLL_SECONDS) return ROLL_ANGLE
  if (time < TRAVEL_SECONDS) {
    // A cubic from the push to the arrival, matching both speeds.
    const t = time / TRAVEL_SECONDS
    return t * t * (3 - 2 * t) * ROLL_ANGLE + TRAVEL_SECONDS * (t * (1 - t) * (1 - t) * PUSH - t * t * (1 - t) * ARRIVAL)
  }
  const since = time - TRAVEL_SECONDS
  const turn = 2 * Math.PI * ROCKING
  const fade = 1 - since / SETTLE_SECONDS
  return ROLL_ANGLE + (ARRIVAL / turn) * Math.sin(turn * since) * Math.exp(-DAMPING * since) * fade
}
