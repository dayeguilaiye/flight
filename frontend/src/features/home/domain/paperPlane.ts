import type { Vec3 } from './framing'

/**
 * A thrown paper plane: it leaves the hand along the throw, climbs into a loop
 * around the room, peels off after most of a lap and glides down beside one of
 * the works, skidding to a stop. Meters and seconds; yaw is counter-clockwise
 * seen from above, 0 pointing along +x.
 *
 * The path is made of pieces that meet without a kink: a short straight run
 * out of the hand, a curve that joins the loop along its direction, the loop,
 * and a curve that leaves the loop and lines up with the landing. Where the
 * curves join and leave the loop is searched for: the gentlest turns that keep
 * the plane inside the room.
 */

export type PlaneSpot<Id extends string = string> = {
  id: Id
  /** Resting position on the desk or mat. */
  position: Vec3
  /** Radians; the nose points along (cos yaw, 0, −sin yaw). */
  yaw: number
  /** It may come to rest this far either side of `yaw` (radians), however its glide brings it in, and still clear its neighbours. */
  spread: number
}

export type PlaneLoop = {
  center: Vec3
  /** Half-widths of the loop along x and z; its height is `center[1]`. */
  radii: readonly [number, number]
  /** Where the plane may fly, in x and z: inside the room and, on a phone, on screen. */
  bounds: { x: readonly [number, number]; z: readonly [number, number] }
  /** Its speed relative to the desk's: a phone shows a smaller loop, flown slower so it reads the same on screen. */
  pace: number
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
  /** Where it comes to rest: on that spot, turned within its spread. */
  rest: PlaneSpot<Id>
  /** When it touches down and starts to skid. */
  touchdown: number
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
/** Out of the hand it flies straight this far before it turns. */
const RUN_OUT = 0.1
/** It climbs to the loop's height over this much of its path, steeply at first. */
const CLIMB = 0.7
/** The last part of the lap sinks this much toward the glide. */
const SINK = 0.16
const SINK_SWEEP = Math.PI * 0.75
/** The glide is at least this many times longer than the height it loses. */
const GLIDE_RATIO = 2.1
/** The path is sampled about this finely. */
const SAMPLE = 0.01

type Point = [number, number]
type Bounds = PlaneLoop['bounds']

const forward = (yaw: number): Point => [Math.cos(yaw), -Math.sin(yaw)]
const yawOf = (dx: number, dz: number) => Math.atan2(-dz, dx)
const wrap = (angle: number) => Math.atan2(Math.sin(angle), Math.cos(angle))
const clamp = (value: number, low: number, high: number) => Math.max(low, Math.min(high, value))
const smoothstep = (x: number) => {
  const t = clamp(x, 0, 1)
  return t * t * (3 - 2 * t)
}
/** 0 → 1 with zero slope at the end and `slope` at the start: a climb that levels off. */
const rise = (x: number, slope: number) => {
  const t = clamp(x, 0, 1)
  return slope * t + (3 - 2 * slope) * t * t + (slope - 2) * t * t * t
}
const strayed = ([x, z]: Point, bounds: Bounds) => Math.max(0, bounds.x[0] - x, x - bounds.x[1], bounds.z[0] - z, z - bounds.z[1])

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

type Turn = { kind: 'left' | 'straight' | 'right'; length: number }

const TAU = Math.PI * 2
const mod2pi = (angle: number) => angle - TAU * Math.floor(angle / TAU)

/**
 * The shortest way from one pose to another that never turns tighter than
 * `radius` (a Dubins path): turn, straight or turn, turn. Lengths are meters.
 */
export function dubins(from: Point, fromYaw: number, to: Point, toYaw: number, radius: number): Turn[] {
  // With y pointing away from the viewer (−z), yaw is the usual counter-clockwise heading.
  const dx = to[0] - from[0]
  const dy = -(to[1] - from[1])
  const d = Math.hypot(dx, dy) / radius
  const theta = d > 0 ? mod2pi(Math.atan2(dy, dx)) : 0
  const alpha = mod2pi(fromYaw - theta)
  const beta = mod2pi(toYaw - theta)
  const [sa, sb, ca, cb] = [Math.sin(alpha), Math.sin(beta), Math.cos(alpha), Math.cos(beta)]
  const cab = Math.cos(alpha - beta)
  const words: Array<[string, number, number, number]> = []
  let p2 = 2 + d * d - 2 * cab + 2 * d * (sa - sb)
  if (p2 >= 0) {
    const tangent = Math.atan2(cb - ca, d + sa - sb)
    words.push(['LSL', mod2pi(tangent - alpha), Math.sqrt(p2), mod2pi(beta - tangent)])
  }
  p2 = 2 + d * d - 2 * cab + 2 * d * (sb - sa)
  if (p2 >= 0) {
    const tangent = Math.atan2(ca - cb, d - sa + sb)
    words.push(['RSR', mod2pi(alpha - tangent), Math.sqrt(p2), mod2pi(tangent - beta)])
  }
  p2 = -2 + d * d + 2 * cab + 2 * d * (sa + sb)
  if (p2 >= 0) {
    const p = Math.sqrt(p2)
    const tangent = Math.atan2(-ca - cb, d + sa + sb) - Math.atan2(-2, p)
    words.push(['LSR', mod2pi(tangent - alpha), p, mod2pi(tangent - beta)])
  }
  p2 = -2 + d * d + 2 * cab - 2 * d * (sa + sb)
  if (p2 >= 0) {
    const p = Math.sqrt(p2)
    const tangent = Math.atan2(ca + cb, d - sa - sb) - Math.atan2(2, p)
    words.push(['RSL', mod2pi(alpha - tangent), p, mod2pi(beta - tangent)])
  }
  let middle = (6 - d * d + 2 * cab + 2 * d * (sa - sb)) / 8
  if (Math.abs(middle) <= 1) {
    const p = mod2pi(TAU - Math.acos(middle))
    const t = mod2pi(alpha - Math.atan2(ca - cb, d - sa + sb) + p / 2)
    words.push(['RLR', t, p, mod2pi(alpha - beta - t + p)])
  }
  middle = (6 - d * d + 2 * cab + 2 * d * (sb - sa)) / 8
  if (Math.abs(middle) <= 1) {
    const p = mod2pi(TAU - Math.acos(middle))
    const t = mod2pi(-alpha - Math.atan2(ca - cb, d + sa - sb) + p / 2)
    words.push(['LRL', t, p, mod2pi(beta - alpha - t + p)])
  }
  const [word, ...lengths] = words.reduce((best, next) => (next[1] + next[2] + next[3] < best[1] + best[2] + best[3] ? next : best))
  const kinds = { L: 'left', S: 'straight', R: 'right' } as const
  return lengths.map((length, index) => ({ kind: kinds[word[index] as 'L' | 'S' | 'R'], length: length * radius }))
}

/** Points every `step` along a path of turns, from a pose; the last one lands on the path's end. */
export function trace(from: Point, fromYaw: number, turns: Turn[], radius: number, step: number): Point[] {
  let [x, y] = [from[0], -from[1]]
  let heading = fromYaw
  const points: Point[] = [[x, -y]]
  for (const { kind, length } of turns) {
    const count = Math.max(1, Math.ceil(length / step))
    const ds = length / count
    for (let index = 0; index < count; index += 1) {
      if (kind === 'straight') {
        x += Math.cos(heading) * ds
        y += Math.sin(heading) * ds
      } else {
        const sign = kind === 'left' ? 1 : -1
        const next = heading + (sign * ds) / radius
        x += sign * radius * (Math.sin(next) - Math.sin(heading))
        y += sign * radius * (Math.cos(heading) - Math.cos(next))
        heading = next
      }
      points.push([x, -y])
    }
  }
  return points
}

/** Leaving the room (or a phone's screen) is all but ruled out. */
const STRAY_COST = 300

/** How far a path of turns goes, how much it turns in all (radians) and how far it strays outside the bounds. */
function assess(from: Point, fromYaw: number, turns: Turn[], radius: number, bounds: Bounds) {
  const length = turns.reduce((sum, turn) => sum + turn.length, 0)
  const turning = turns.reduce((sum, turn) => sum + (turn.kind === 'straight' ? 0 : turn.length / radius), 0)
  const stray = Math.max(...trace(from, fromYaw, turns, radius, 0.03).map((point) => strayed(point, bounds)))
  return { length, turning, stray }
}

/**
 * Plans a throw from where the plane lies. `heading` is the throw's direction
 * across the desk; the landing is the spot that direction points at.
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
  const { bounds } = loop
  const start: Point = [from.position[0], from.position[2]]
  const onLoop = (angle: number): Point => [cx + rx * Math.cos(angle), cz + rz * Math.sin(angle)]
  /** The plane's heading at that point of the loop, going round with the angle growing (`turn` 1) or shrinking (−1). */
  const loopYaw = (angle: number, turn: number) => yawOf(-rx * Math.sin(angle) * turn, rz * Math.cos(angle) * turn)
  /** It never turns tighter than it does at the loop's tightest point. */
  const radius = Math.min((rx * rx) / rz, (rz * rz) / rx)

  // Join the loop along its direction with the gentlest curve from the throw. A throw
  // at a wall leaves the hand turned away from it instead, as little as it can be.
  let join = { score: Infinity, launchYaw: heading, angle: 0, turn: 1 }
  for (let step = 0; step <= 22; step += 1) {
    const offset = (step % 2 === 1 ? 1 : -1) * Math.ceil(step / 2) * (Math.PI / 12)
    const launchYaw = heading + offset
    const [fx, fz] = forward(launchYaw)
    const runOut: Point = [start[0] + fx * RUN_OUT, start[1] + fz * RUN_OUT]
    const runStray = strayed(runOut, bounds)
    for (let index = 0; index < 72; index += 1) {
      const angle = (index / 72) * Math.PI * 2
      for (const turn of [1, -1]) {
        const curve = assess(runOut, launchYaw, dubins(runOut, launchYaw, onLoop(angle), loopYaw(angle, turn), radius), radius, bounds)
        const score = curve.turning + 6 * Math.abs(offset) + STRAY_COST * Math.max(runStray, curve.stray) + 0.5 * Math.max(0, curve.length - 0.8)
        if (score < join.score) join = { score, launchYaw, angle, turn }
      }
    }
  }
  const { launchYaw, turn } = join
  const runOut: Point = [start[0] + forward(launchYaw)[0] * RUN_OUT, start[1] + forward(launchYaw)[1] * RUN_OUT]

  // Leave the loop after most of a lap (more on a phone's small loop), where the glide
  // in turns least and is long enough to come down gently; another lap if need be.
  const minSweep = Math.max(Math.PI * 1.2, 1.3 / ((rx + rz) / 2))
  const shortestGlide = GLIDE_RATIO * (cruise - SINK - target.position[1])
  const touchdownFor = (restYaw: number): Point => [target.position[0] - forward(restYaw)[0] * SKID, target.position[2] - forward(restYaw)[1] * SKID]
  let leave = { score: Infinity, sweep: minSweep, restYaw: target.yaw }
  for (let index = 0; index < 72; index += 1) {
    const sweep = minSweep + (index / 72) * Math.PI * 2
    const angle = join.angle + turn * sweep
    for (let share = -1; share <= 1; share += 0.5) {
      const restYaw = target.yaw + share * target.spread
      const curve = assess(onLoop(angle), loopYaw(angle, turn), dubins(onLoop(angle), loopYaw(angle, turn), touchdownFor(restYaw), restYaw, radius), radius, bounds)
      const score = curve.turning + STRAY_COST * curve.stray + 10 * Math.max(0, shortestGlide - curve.length) + 0.06 * (sweep - minSweep)
      if (score < leave.score) leave = { score, sweep, restYaw }
    }
  }
  const { sweep: exitSweep, restYaw } = leave
  const exitAngle = join.angle + turn * exitSweep
  const touchdown = touchdownFor(restYaw)

  // The path across the desk, with how far round the loop each sample is (NaN off the loop).
  const flat: Point[] = []
  const around: number[] = []
  const add = (points: Point[], sweeps?: number[]) =>
    points.forEach((point, index) => {
      if (flat.length > 0 && index === 0) return
      flat.push(point)
      around.push(sweeps ? sweeps[index] : NaN)
    })
  add(trace(start, launchYaw, [{ kind: 'straight', length: RUN_OUT }], radius, SAMPLE))
  add(trace(runOut, launchYaw, dubins(runOut, launchYaw, onLoop(join.angle), loopYaw(join.angle, turn), radius), radius, SAMPLE))
  const loopSteps = Math.ceil(exitSweep / (Math.PI / 360))
  const loopSweeps = Array.from({ length: loopSteps + 1 }, (_, index) => (exitSweep * index) / loopSteps)
  add(
    loopSweeps.map((sweep) => onLoop(join.angle + turn * sweep)),
    loopSweeps,
  )
  const exitIndex = flat.length - 1
  add(trace(onLoop(exitAngle), loopYaw(exitAngle, turn), dubins(onLoop(exitAngle), loopYaw(exitAngle, turn), touchdown, restYaw, radius), radius, SAMPLE))

  const lengths = [0]
  for (let index = 1; index < flat.length; index += 1) {
    lengths.push(lengths[index - 1] + Math.hypot(flat[index][0] - flat[index - 1][0], flat[index][1] - flat[index - 1][1]))
  }
  const total = lengths[lengths.length - 1]
  const exitAt = lengths[exitIndex]

  // Heights: thrown upward, it climbs to the loop and levels off; it rides a little
  // swell on the loop, sinks over the last part of the lap and glides down to land.
  const launchHeight = from.position[1] + 0.012
  const touchdownHeight = target.position[1] + 0.004
  const climbSlope = 1.3
  const loopHeight = (index: number) => {
    const climbed = launchHeight + (cruise - launchHeight) * rise(lengths[index] / CLIMB, climbSlope)
    const sweep = around[index]
    if (Number.isNaN(sweep)) return climbed
    const swell = 0.04 * Math.sin(Math.min(1, sweep / (Math.PI * 1.5)) * Math.PI)
    return climbed + swell - SINK * smoothstep((sweep - (exitSweep - SINK_SWEEP)) / SINK_SWEEP)
  }
  const exitHeight = loopHeight(exitIndex)
  const path = flat.map(([x, z], index): [number, number, number] => {
    const y =
      index <= exitIndex ? loopHeight(index) : exitHeight + (touchdownHeight - exitHeight) * smoothstep((lengths[index] - exitAt) / (total - exitAt))
    return [x, y, z]
  })

  // Arc length along the path, in three dimensions.
  const distances = [0]
  for (let index = 1; index < path.length; index += 1) {
    const [a, b] = [path[index - 1], path[index]]
    distances.push(distances[index - 1] + Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]))
  }
  const glideFrom = distances[exitIndex]
  const glideLength = distances[distances.length - 1] - glideFrom

  // Fast off the hand, settling to a cruise, slowing on the glide in.
  const speedAt = (distance: number) => {
    const launch = CRUISE_SPEED + (LAUNCH_SPEED - CRUISE_SPEED) * Math.exp(-distance / 0.35)
    const glided = clamp((distance - glideFrom) / glideLength, 0, 1)
    return (launch + (APPROACH_SPEED - launch) * glided * glided) * loop.pace
  }
  const times = [0]
  for (let index = 1; index < path.length; index += 1) {
    const step = distances[index] - distances[index - 1]
    times.push(times[index - 1] + step / speedAt((distances[index] + distances[index - 1]) / 2))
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
  const pointAt = (time: number): [number, number, number] => {
    const clamped = clamp(time, 0, airborne)
    const index = Math.min(sampleIndex(clamped), path.length - 2)
    const span = times[index + 1] - times[index]
    const f = span > 0 ? clamp((clamped - times[index]) / span, 0, 1) : 0
    const [a, b] = [path[index], path[index + 1]]
    return [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f, a[2] + (b[2] - a[2]) * f]
  }
  const DT = 0.04
  const yawAt = (time: number) => {
    const ahead = pointAt(time + DT)
    const behind = pointAt(time - DT)
    return yawOf(ahead[0] - behind[0], ahead[2] - behind[2])
  }

  // The bank follows the turn rate, smoothed so the wings roll rather than snap.
  const TABLE_STEP = 1 / 120
  const raw: number[] = []
  for (let time = 0; time <= airborne + TABLE_STEP; time += TABLE_STEP) {
    const turnRate = wrap(yawAt(time + DT) - yawAt(time - DT)) / (2 * DT)
    const ahead = pointAt(time + DT)
    const behind = pointAt(time - DT)
    const speed = Math.hypot(ahead[0] - behind[0], ahead[2] - behind[2]) / (2 * DT)
    raw.push(clamp(-Math.atan((BANK_GAIN * speed * turnRate) / GRAVITY), -MAX_BANK, MAX_BANK))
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

  // Out of the hand the plane swings from where it lay to the way it flies, the long
  // way round taking a little longer. Unwrapped once, so it never flips mid-swing.
  const swing = wrap(yawAt(0) - from.yaw)
  const releaseSeconds = 0.16 + (0.12 * Math.abs(swing)) / Math.PI

  const at = (time: number): PlanePose => {
    if (time >= airborne) {
      // Skid along the nose, slowing to a stop, and settle level.
      const f = Math.min(1, (time - airborne) / SKID_SECONDS)
      const slide = SKID * (1 - (1 - f) * (1 - f))
      const [fx, fz] = forward(restYaw)
      return {
        position: [touchdown[0] + fx * slide, touchdownHeight + (target.position[1] - touchdownHeight) * f, touchdown[1] + fz * slide],
        yaw: restYaw,
        pitch: 0.05 * (1 - f),
        bank: 0,
      }
    }
    const ahead = pointAt(time + DT)
    const behind = pointAt(time - DT)
    const pitch = Math.atan2(ahead[1] - behind[1], Math.hypot(ahead[0] - behind[0], ahead[2] - behind[2]))
    const release = smoothstep(time / releaseSeconds)
    // It touches down level, along its rest.
    const settle = clamp((time - (airborne - 0.2)) / 0.2, 0, 1)
    const yaw = yawAt(time) - swing * (1 - release)
    return {
      position: pointAt(time),
      yaw: settle > 0 ? yaw + wrap(restYaw - yaw) * settle : yaw,
      pitch: (pitch * (1 - settle) + 0.05 * settle) * release,
      bank: bankAt(time) * (1 - settle) * release,
    }
  }

  return { landing: target, rest: { ...target, yaw: restYaw }, touchdown: airborne, duration: airborne + SKID_SECONDS, at }
}
