import { describe, expect, it } from 'vitest'
import { ROLL_ANGLE, ROLL_SECONDS, rollAngle, rolledPose } from './roll'

const ACROSS = 0.0072
const SIDE = ACROSS / Math.sqrt(3)

describe('rolledPose', () => {
  it('rests on a flat before and after, two faces further along', () => {
    expect(rolledPose(0, ACROSS).shift).toBeCloseTo(0, 9)
    expect(rolledPose(0, ACROSS).height).toBeCloseTo(ACROSS / 2, 9)
    expect(rolledPose(ROLL_ANGLE, ACROSS).shift).toBeCloseTo(2 * SIDE, 9)
    expect(rolledPose(ROLL_ANGLE, ACROSS).height).toBeCloseTo(ACROSS / 2, 9)
  })

  it('stands on an edge halfway through a face', () => {
    expect(rolledPose(Math.PI / 6, ACROSS).height).toBeCloseTo(SIDE, 9)
  })

  it('always touches the table with its lowest corner, which never slides', () => {
    for (let angle = -0.3; angle < ROLL_ANGLE + 0.3; angle += 0.01) {
      const { shift, height } = rolledPose(angle, ACROSS)
      const corners = Array.from({ length: 6 }, (_, index) => {
        const at = (index * Math.PI) / 3 - angle
        return { across: shift + SIDE * Math.cos(at), up: height + SIDE * Math.sin(at) }
      })
      const lowest = corners.reduce((low, corner) => (corner.up < low.up ? corner : low))
      expect(lowest.up).toBeCloseTo(0, 9)
      // The corners it stands on are a side apart, half a side off where it lay.
      const step = lowest.across / SIDE - 0.5
      expect(step).toBeCloseTo(Math.round(step), 6)
    }
  })
})

describe('rollAngle', () => {
  it('starts at rest, ends two faces on and has no jumps', () => {
    expect(rollAngle(0)).toBe(0)
    expect(rollAngle(ROLL_SECONDS)).toBe(ROLL_ANGLE)
    let previous = 0
    for (let time = 0; time <= ROLL_SECONDS + 0.05; time += 0.005) {
      const angle = rollAngle(time)
      expect(Math.abs(angle - previous)).toBeLessThan(0.05)
      expect(Math.abs(angle)).toBeLessThan(ROLL_ANGLE + 0.12)
      previous = angle
    }
  })
})
