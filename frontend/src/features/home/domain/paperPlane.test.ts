import { describe, expect, it } from 'vitest'
import { layouts } from './layout'
import { chooseLanding, dubins, MAX_BANK, planFlight, trace, type PlaneSpot } from './paperPlane'

const STEP = 1 / 60
const WALL_Z = -0.43
const wrap = (angle: number) => Math.atan2(Math.sin(angle), Math.cos(angle))

function samples(flight: ReturnType<typeof planFlight>) {
  const out = []
  for (let time = 0; time <= flight.duration + STEP / 2; time += STEP) out.push({ time, ...flight.at(time) })
  return out
}

describe.each(['landscape', 'portrait'] as const)('paper plane flights in the %s layout', (id) => {
  const { planeSpots: spots, planeLoop: loop } = layouts[id]
  const headings = Array.from({ length: 12 }, (_, index) => (index / 12) * Math.PI * 2 - Math.PI)

  describe.each(spots.map((spot) => [spot.id, spot] as const))('from beside the %s', (_, from) => {
    it.each(headings)('lands on the spot beside another work after a loop, turned within its spread (heading %f)', (heading) => {
      const flight = planFlight(from, heading, spots, loop)
      const end = flight.at(flight.duration)

      expect(flight.landing.id).not.toBe(from.id)
      expect(flight.rest.id).toBe(flight.landing.id)
      end.position.forEach((value, axis) => expect(value).toBeCloseTo(flight.landing.position[axis], 9))
      expect(end.yaw).toBe(flight.rest.yaw)
      expect(Math.abs(wrap(flight.rest.yaw - flight.landing.yaw))).toBeLessThanOrEqual(flight.landing.spread + 1e-9)
      expect(end.bank).toBe(0)
      // It touches down, then skids for a moment.
      expect(flight.duration - flight.touchdown).toBeCloseTo(0.28, 9)
      expect(flight.at(flight.touchdown).position[1] - flight.landing.position[1]).toBeLessThan(0.005)
      expect(flight.duration).toBeGreaterThan(1.8)
      expect(flight.duration).toBeLessThan(7)
    })

    it.each(headings)('stays inside the room, on screen and above the desk clutter (heading %f)', (heading) => {
      const flight = planFlight(from, heading, spots, loop)
      for (const sample of samples(flight)) {
        const [x, y, z] = sample.position
        expect(z).toBeGreaterThan(WALL_Z + 0.06)
        expect(x).toBeGreaterThan(loop.bounds.x[0] - 0.01)
        expect(x).toBeLessThan(loop.bounds.x[1] + 0.01)
        expect(z).toBeGreaterThan(loop.bounds.z[0] - 0.01)
        expect(z).toBeLessThan(loop.bounds.z[1] + 0.01)
        expect(y).toBeGreaterThanOrEqual(Math.min(from.position[1], flight.landing.position[1]) - 1e-6)
        // Clear of the mug, the plant and the calendar between leaving the hand and the glide in.
        if (sample.time > 0.3 && sample.time < flight.touchdown - 0.9) expect(y).toBeGreaterThan(0.14)
      }
    })

    it.each(headings)('flies smoothly: no snaps, no doubling back, no dives (heading %f)', (heading) => {
      const flight = planFlight(from, heading, spots, loop)
      const all = samples(flight)
      for (let index = 1; index < all.length; index += 1) {
        const [a, b] = [all[index - 1], all[index]]
        const [step, before] = [b.position.map((value, axis) => value - a.position[axis]), index > 1 ? a.position.map((value, axis) => value - all[index - 2].position[axis]) : null]
        expect(Math.hypot(...step)).toBeLessThan(2.2 * STEP)
        expect(Math.abs(b.bank)).toBeLessThanOrEqual(MAX_BANK)
        expect(Math.abs(b.bank - a.bank)).toBeLessThan(0.12)
        // Out of the hand it may swing round fast; after that it turns no faster than its tightest bend allows.
        expect(Math.abs(wrap(b.yaw - a.yaw)) / STEP).toBeLessThan(b.time < 0.35 ? 32 : 12)
        if (b.time < flight.touchdown) expect(Math.abs(b.pitch)).toBeLessThan(0.8)
        // Across the desk it never turns back on itself.
        if (before && Math.hypot(step[0], step[2]) > 1e-4 && Math.hypot(before[0], before[2]) > 1e-4) {
          const turned = Math.abs(wrap(Math.atan2(-step[2], step[0]) - Math.atan2(-before[2], before[0])))
          expect(turned).toBeLessThan(0.45)
        }
      }
    })
  })
})

describe('the loop', () => {
  const { planeSpots: spots, planeLoop: loop } = layouts.landscape

  it('banks into the turn: left wing down while circling counter-clockwise', () => {
    // Thrown toward the far left from the right of the desk, beside the crate, the plane circles the room.
    const from = spots.find((spot) => spot.id === 'crate')!
    const flight = planFlight(from, Math.PI * 0.95, spots, loop)
    const all = samples(flight)
    let turning = 0
    for (let index = 1; index < all.length; index += 1) {
      const delta = Math.atan2(Math.sin(all[index].yaw - all[index - 1].yaw), Math.cos(all[index].yaw - all[index - 1].yaw))
      turning += delta
    }
    const middle = flight.at(flight.duration * 0.45)

    // At least most of a full circle, and the bank leans the way it turns.
    expect(Math.abs(turning)).toBeGreaterThan(Math.PI * 1.3)
    expect(Math.sign(middle.bank)).toBe(-Math.sign(turning))
  })

  it('is the same flight every time for the same throw', () => {
    const from = spots[0]
    const first = planFlight(from, 0.3, spots, loop)
    const second = planFlight(from, 0.3, spots, loop)

    expect(second.duration).toBe(first.duration)
    expect(second.at(1.234)).toEqual(first.at(1.234))
  })
})

describe('chooseLanding', () => {
  const spots: PlaneSpot<'east' | 'north' | 'west'>[] = [
    { id: 'east', position: [1, 0, 0], yaw: 0, spread: 0 },
    { id: 'north', position: [0, 0, -1], yaw: 0, spread: 0 },
    { id: 'west', position: [-1, 0, 0], yaw: 0, spread: 0 },
  ]

  it('picks the spot the throw points at', () => {
    expect(chooseLanding([0, 0, 0], 0.1, spots, null).id).toBe('east')
    expect(chooseLanding([0, 0, 0], Math.PI / 2 - 0.2, spots, null).id).toBe('north')
    expect(chooseLanding([0, 0, 0], Math.PI - 0.1, spots, null).id).toBe('west')
  })

  it('never lands where the plane already lies', () => {
    expect(chooseLanding([0, 0, 0], 0.1, spots, 'east').id).not.toBe('east')
  })
})

describe('dubins', () => {
  it('reaches the target pose by the shortest turns no tighter than the radius', () => {
    let seed = 11
    const random = () => {
      seed = (seed * 16807) % 2147483647
      return seed / 2147483647
    }
    const words = new Set<string>()
    for (let index = 0; index < 2000; index += 1) {
      const from: [number, number] = [random() - 0.5, random() - 0.5]
      const to: [number, number] = [random() - 0.5, random() - 0.5]
      const [fromYaw, toYaw] = [random() * Math.PI * 2, random() * Math.PI * 2]
      const radius = 0.05 + random() * 0.2
      const turns = dubins(from, fromYaw, to, toYaw, radius)
      words.add(turns.map((turn) => turn.kind[0]).join(''))
      const points = trace(from, fromYaw, turns, radius, 0.005)
      const [before, end] = points.slice(-2)
      expect(Math.hypot(end[0] - to[0], end[1] - to[1])).toBeLessThan(1e-6)
      expect(Math.abs(wrap(Math.atan2(-(end[1] - before[1]), end[0] - before[0]) - toYaw))).toBeLessThan(0.05)
    }
    // Every kind of path comes up.
    expect([...words].sort()).toEqual(['lrl', 'lsl', 'lsr', 'rlr', 'rsl', 'rsr'])
  })
})
