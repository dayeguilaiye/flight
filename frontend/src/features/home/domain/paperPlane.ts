import type { Vec3 } from './framing'

/**
 * A thrown paper plane: it climbs out along the throw, loops once around the
 * room, glides down beside one of the works and skids to a stop. Meters and
 * seconds; yaw is counter-clockwise seen from above, 0 pointing along +x.
 */

export type PlaneSpot<Id extends string = string> = {
  id: Id
  /** Resting position on the desk or mat. */
  position: Vec3
  /** Radians; the nose points along (cos yaw, 0, −sin yaw). */
  yaw: number
}

export type PlaneLoop = {
  center: Vec3
  /** Half-widths of the loop along x and z; its height is `center[1]`. */
  radii: readonly [number, number]
}

export type PlanePose = {
  position: [number, number, number]
  yaw: number
  /** Nose up is positive. */
  pitch: number
  /** Right wing down is positive, so a plane turning right (clockwise) banks positive. */
  bank: number
}

export type Flight<Id extends string = string> = {
  /** The spot it was aimed at. */
  landing: PlaneSpot<Id>
  /** Where it comes to rest beside that spot, and which way it points. */
  rest: PlaneSpot<Id>
  duration: number
  at(time: number): PlanePose
}

const LAUNCH_SPEED = 1.7
const CRUISE_SPEED = 1.15
const APPROACH_SPEED = 0.62
/** After touching down the plane skids this far along its nose. */
const SKID = 0.035
const SKID_SECONDS = 0.28
/** How strongly a turn banks the plane; paper planes bank harder than physics says. */
const BANK_GAIN = 2.2
export const MAX_BANK = 0.8
const GRAVITY = 9.81

const forward = (yaw: number): [number, number] => [Math.cos(yaw), -Math.sin(yaw)]
const smoothstep = (x: number) => {
  const t = Math.max(0, Math.min(1, x))
  return t * t * (3 - 2 * t)
}
const wrap = (angle: number) => Math.atan2(Math.sin(angle), Math.cos(angle))

/** The spot whose bearing from the plane best matches the throw, other than where it already lies. */
export function chooseLanding<Id extends string>(from: Vec3, heading: number, spots: ReadonlyArray<PlaneSpot<Id>>, current: Id | null): PlaneSpot<Id> {
  const candidates = spots.filter((spot) => spot.id !== current)
  let best = candidates[0]
  let bestTurn = Infinity
  for (const spot of candidates) {
    const bearing = Math.atan2(-(spot.position[2] - from[2]), spot.position[0] - from[0])
    const turn = Math.abs(wrap(bearing - heading))
    if (turn < bestTurn) {
      best = spot
      bestTurn = turn
    }
  }
  return best
}

type Point = [number, number, number]

/** Centripetal Catmull–Rom through the points, sampled densely. */
function catmullRom(points: ReadonlyArray<Point>, samplesPerSegment: number): Point[] {
  const padded = [points[0], ...points, points[points.length - 1]]
  const out: Point[] = []
  const distance = (a: Point, b: Point) => Math.max(1e-6, Math.sqrt(Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2])))
  for (let segment = 1; segment < padded.length - 2; segment += 1) {
    const [p0, p1, p2, p3] = [padded[segment - 1], padded[segment], padded[segment + 1], padded[segment + 2]]
    const t1 = distance(p0, p1)
    const t2 = t1 + distance(p1, p2)
    const t3 = t2 + distance(p2, p3)
    for (let step = 0; step < samplesPerSegment; step += 1) {
      const t = t1 + ((t2 - t1) * step) / samplesPerSegment
      const point: Point = [0, 0, 0]
      for (let axis = 0; axis < 3; axis += 1) {
        const a1 = ((t1 - t) / t1) * p0[axis] + (t / t1) * p1[axis]
        const a2 = ((t2 - t) / (t2 - t1)) * p1[axis] + ((t - t1) / (t2 - t1)) * p2[axis]
        const a3 = ((t3 - t) / (t3 - t2)) * p2[axis] + ((t - t2) / (t3 - t2)) * p3[axis]
        const b1 = ((t2 - t) / t2) * a1 + (t / t2) * a2
        const b2 = ((t3 - t) / (t3 - t1)) * a2 + ((t - t1) / (t3 - t1)) * a3
        point[axis] = ((t2 - t) / (t2 - t1)) * b1 + ((t - t1) / (t2 - t1)) * b2
      }
      out.push(point)
    }
  }
  out.push([...points[points.length - 1]])
  return out
}

/**
 * Plans a throw from where the plane lies. `heading` is the throw's direction
 * across the desk; the landing is the spot that direction points at. The plane
 * lands nose-first along its final glide, so it may come to rest at any angle.
 */
export function planFlight<Id extends string>(
  from: { id: Id | null; position: Vec3; yaw: number },
  heading: number,
  spots: ReadonlyArray<PlaneSpot<Id>>,
  loop: PlaneLoop,
): Flight<Id> {
  const target = chooseLanding(from.position, heading, spots, from.id)
  const [cx, cruise, cz] = loop.center
  const [rx, rz] = loop.radii
  const [hx, hz] = forward(heading)
  const start: Point = [from.position[0], from.position[1] + 0.012, from.position[2]]
  // The climb stays within reach of the loop, so a throw at the wall turns before it gets there.
  const clampTo = (value: number, center: number, radius: number) => Math.max(center - radius, Math.min(center + radius, value))
  const climb: Point = [clampTo(start[0] + hx * 0.3, cx, rx + 0.08), cruise - 0.14, clampTo(start[2] + hz * 0.3, cz, rz + 0.04)]

  // Join the loop where the climb points, turning the way the throw already leans.
  const angleOf = (x: number, z: number) => Math.atan2((z - cz) / rz, (x - cx) / rx)
  const onLoop = (angle: number, lift: number): Point => [cx + rx * Math.cos(angle), cruise + lift, cz + rz * Math.sin(angle)]
  const entry = angleOf(climb[0] + hx * 0.2, climb[2] + hz * 0.2)
  const tangentAt = (angle: number, turn: number) => {
    const x = -rx * Math.sin(angle) * turn
    const z = rz * Math.cos(angle) * turn
    const length = Math.hypot(x, z)
    return [x / length, z / length] as const
  }
  const [tx, tz] = tangentAt(entry, 1)
  const turn = tx * hx + tz * hz >= 0 ? 1 : -1
  const lift = (sweep: number) => 0.04 * Math.sin(Math.min(1, sweep / (Math.PI * 1.5)) * Math.PI)

  // Peel off the loop where it already points at the landing spot, after most of a lap.
  const touchdown: Point = [target.position[0], target.position[1] + 0.004, target.position[2]]
  // At least most of a lap, and on a small loop (a phone's) enough laps to make a real flight of it.
  const minSweep = Math.max(Math.PI * 1.2, 1.3 / ((rx + rz) / 2))
  let exitSweep = minSweep
  let bestScore = Infinity
  for (let sweep = minSweep; sweep <= minSweep + Math.PI * 0.9; sweep += Math.PI / 24) {
    const angle = entry + turn * sweep
    const point = onLoop(angle, lift(sweep))
    const [dx, dz] = [touchdown[0] - point[0], touchdown[2] - point[2]]
    const distance = Math.hypot(dx, dz)
    const [ux, uz] = tangentAt(angle, turn)
    const misalignment = Math.acos(Math.max(-1, Math.min(1, (ux * dx + uz * dz) / distance)))
    const score = misalignment + Math.max(0, 0.45 - distance) * 4 + (sweep - minSweep) * 0.08
    if (score < bestScore) {
      bestScore = score
      exitSweep = sweep
    }
  }
  // The last stretch of the lap already sinks toward the glide.
  const DESCENT = 0.16
  const sink = (sweep: number) => DESCENT * smoothstep((sweep - (exitSweep - Math.PI * 0.75)) / (Math.PI * 0.75))
  const around: Point[] = []
  const steps = Math.ceil(exitSweep / (Math.PI / 4))
  for (let step = 0; step <= steps; step += 1) {
    const sweep = (exitSweep * step) / steps
    around.push(onLoop(entry + turn * sweep, lift(sweep) - sink(sweep)))
  }

  const exitPoint = around[around.length - 1]
  const approachLength = Math.hypot(touchdown[0] - exitPoint[0], touchdown[2] - exitPoint[2])
  const [ax, az] = [(touchdown[0] - exitPoint[0]) / approachLength, (touchdown[2] - exitPoint[2]) / approachLength]
  const glideBack = Math.min(0.28, approachLength * 0.55)
  const glide: Point = [touchdown[0] - ax * glideBack, touchdown[1] + 0.1, touchdown[2] - az * glideBack]
  const flare: Point = [touchdown[0] - ax * 0.08, touchdown[1] + 0.02, touchdown[2] - az * 0.08]
  const restYaw = Math.atan2(-az, ax)

  const path = catmullRom([start, climb, ...around, glide, flare, touchdown], 24)

  // Arc length along the path.
  const lengths = [0]
  for (let index = 1; index < path.length; index += 1) {
    const [a, b] = [path[index - 1], path[index]]
    lengths.push(lengths[index - 1] + Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]))
  }
  const total = lengths[lengths.length - 1]
  const approachAt = lengths[path.length - 1 - 48]

  // Fast off the hand, settling to a cruise, slowing on the final glide.
  const speedAt = (distance: number) => {
    const launch = CRUISE_SPEED + (LAUNCH_SPEED - CRUISE_SPEED) * Math.exp(-distance / 0.35)
    const glideShare = Math.min(1, Math.max(0, (distance - approachAt) / (total - approachAt)))
    return launch + (APPROACH_SPEED - launch) * glideShare * glideShare
  }
  const times = [0]
  for (let index = 1; index < path.length; index += 1) {
    const step = lengths[index] - lengths[index - 1]
    times.push(times[index - 1] + step / speedAt((lengths[index] + lengths[index - 1]) / 2))
  }
  const airborne = times[times.length - 1]

  const sampleIndex = (time: number) => {
    let low = 0
    let high = times.length - 1
    while (high - low > 1) {
      const middle = (low + high) >> 1
      if (times[middle] <= time) low = middle
      else high = middle
    }
    return low
  }
  const pointAt = (time: number): Point => {
    const clamped = Math.min(airborne, Math.max(0, time))
    const index = Math.min(sampleIndex(clamped), path.length - 2)
    const span = times[index + 1] - times[index]
    const f = span > 0 ? Math.min(1, Math.max(0, (clamped - times[index]) / span)) : 0
    const [a, b] = [path[index], path[index + 1]]
    return [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f, a[2] + (b[2] - a[2]) * f]
  }
  const DT = 0.04
  const yawAt = (time: number) => {
    const ahead = pointAt(time + DT)
    const behind = pointAt(time - DT)
    return Math.atan2(-(ahead[2] - behind[2]), ahead[0] - behind[0])
  }

  // The bank follows the turn rate, smoothed so the wings roll rather than snap.
  const TABLE_STEP = 1 / 120
  const raw: number[] = []
  for (let time = 0; time <= airborne + TABLE_STEP; time += TABLE_STEP) {
    const turnRate = wrap(yawAt(time + DT) - yawAt(time - DT)) / (2 * DT)
    const ahead = pointAt(time + DT)
    const behind = pointAt(time - DT)
    const speed = Math.hypot(ahead[0] - behind[0], ahead[2] - behind[2]) / (2 * DT)
    raw.push(Math.max(-MAX_BANK, Math.min(MAX_BANK, -Math.atan((BANK_GAIN * speed * turnRate) / GRAVITY))))
  }
  const smooth = (values: number[], radius: number) =>
    values.map((_, index) => {
      let sum = 0
      let count = 0
      for (let offset = -radius; offset <= radius; offset += 1) {
        const value = values[index + offset]
        if (value === undefined) continue
        sum += value
        count += 1
      }
      return sum / count
    })
  const banks = smooth(smooth(raw, 18), 18)
  const bankAt = (time: number) => {
    const position = Math.max(0, time / TABLE_STEP)
    const index = Math.min(banks.length - 2, Math.floor(position))
    const f = Math.min(1, position - index)
    return banks[index] + (banks[index + 1] - banks[index]) * f
  }

  const at = (time: number): PlanePose => {
    if (time >= airborne) {
      // Skid along the nose, slowing to a stop, and settle level.
      const f = Math.min(1, (time - airborne) / SKID_SECONDS)
      const slide = SKID * (1 - (1 - f) * (1 - f))
      return {
        position: [touchdown[0] + ax * slide, target.position[1] + 0.004 * (1 - f), touchdown[2] + az * slide],
        yaw: restYaw,
        pitch: 0.05 * (1 - f),
        bank: 0,
      }
    }
    const ahead = pointAt(time + DT)
    const behind = pointAt(time - DT)
    const pitch = Math.atan2(ahead[1] - behind[1], Math.hypot(ahead[0] - behind[0], ahead[2] - behind[2]))
    // Out of the hand the plane swings from where it lay to the throw; it touches down level.
    const release = Math.min(1, time / 0.16)
    const settle = Math.max(0, Math.min(1, (time - (airborne - 0.2)) / 0.2))
    const yaw = from.yaw + wrap(yawAt(time) - from.yaw) * release
    return {
      position: pointAt(time),
      yaw: settle > 0 ? yaw + wrap(restYaw - yaw) * settle : yaw,
      pitch: (pitch * (1 - settle) + 0.05 * settle) * release,
      bank: bankAt(time) * (1 - settle) * release,
    }
  }

  const rest = { id: target.id, position: [touchdown[0] + ax * SKID, target.position[1], touchdown[2] + az * SKID] as const, yaw: restYaw }
  return { landing: target, rest, duration: airborne + SKID_SECONDS, at }
}
