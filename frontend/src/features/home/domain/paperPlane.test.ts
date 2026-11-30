import { describe, expect, it } from 'vitest'
import { layouts } from './layout'
import { chooseLanding, MAX_BANK, planFlight, type PlaneSpot } from './paperPlane'

const STEP = 1 / 60
const WALL_Z = -0.43

function samples(flight: ReturnType<typeof planFlight>) {
  const out = []
  for (let time = 0; time <= flight.duration + STEP / 2; time += STEP) out.push({ time, ...flight.at(time) })
  return out
}

describe.each(['landscape', 'portrait'] as const)('paper plane flights in the %s layout', (id) => {
  const { planeSpots: spots, planeLoop: loop } = layouts[id]
  const headings = Array.from({ length: 12 }, (_, index) => (index / 12) * Math.PI * 2 - Math.PI)

  describe.each(spots.map((spot) => [spot.id, spot] as const))('from beside the %s', (_, from) => {
    it.each(headings)('lands beside another work after a loop (heading %f)', (heading) => {
      const flight = planFlight(from, heading, spots, loop)
      const end = flight.at(flight.duration)

      expect(flight.landing.id).not.toBe(from.id)
      expect(flight.rest.id).toBe(flight.landing.id)
      expect(Math.hypot(end.position[0] - flight.landing.position[0], end.position[2] - flight.landing.position[2])).toBeLessThan(0.05)
      end.position.forEach((value, axis) => expect(value).toBeCloseTo(flight.rest.position[axis], 9))
      expect(end.yaw).toBe(flight.rest.yaw)
      expect(end.position[1]).toBeCloseTo(flight.landing.position[1], 6)
      expect(end.bank).toBe(0)
      expect(flight.duration).toBeGreaterThan(1.8)
      expect(flight.duration).toBeLessThan(7)
    })

    it.each(headings)('stays inside the room and above the desk clutter (heading %f)', (heading) => {
      const flight = planFlight(from, heading, spots, loop)
      for (const sample of samples(flight)) {
        expect(sample.position[2]).toBeGreaterThan(WALL_Z + 0.06)
        expect(Math.abs(sample.position[0])).toBeLessThan(0.9)
        expect(sample.position[1]).toBeGreaterThanOrEqual(Math.min(from.position[1], flight.landing.position[1]) - 1e-6)
        // Clear of the mug, the plant and the calendar between leaving the hand and the final glide.
        if (sample.time > 0.3 && sample.time < flight.duration - 1.1) expect(sample.position[1]).toBeGreaterThan(0.17)
      }
    })

    it.each(headings)('moves smoothly and banks within limits (heading %f)', (heading) => {
      const flight = planFlight(from, heading, spots, loop)
      const all = samples(flight)
      for (let index = 1; index < all.length; index += 1) {
        const [a, b] = [all[index - 1].position, all[index].position]
        expect(Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2])).toBeLessThan(2.2 * STEP)
        expect(Math.abs(all[index].bank)).toBeLessThanOrEqual(MAX_BANK)
        expect(Math.abs(all[index].bank - all[index - 1].bank)).toBeLessThan(0.12)
      }
    })
  })
})

describe('the loop', () => {
  const { planeSpots: spots, planeLoop: loop } = layouts.landscape

  it('banks into the turn: left wing down while circling counter-clockwise', () => {
    // Thrown toward the far left from beside the console, the plane circles the room.
    const from = spots.find((spot) => spot.id === 'console')!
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
    { id: 'east', position: [1, 0, 0], yaw: 0 },
    { id: 'north', position: [0, 0, -1], yaw: 0 },
    { id: 'west', position: [-1, 0, 0], yaw: 0 },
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
