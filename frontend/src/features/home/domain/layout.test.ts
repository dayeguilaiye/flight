import { describe, expect, it } from 'vitest'
import { deskObjectIds, layoutForAspect, layouts } from './layout'
import { focusableIds } from './look'

describe.each(['landscape', 'portrait'] as const)('%s layout', (id) => {
  const layout = layouts[id]

  it('places every desk object and provides every close-up', () => {
    expect(Object.keys(layout.placements).sort()).toEqual([...deskObjectIds].sort())
    expect(Object.keys(layout.closeUps).sort()).toEqual([...focusableIds].sort())
  })

  it.each(deskObjectIds)('places %s within the desk bounds', (object) => {
    const [x, , z] = layout.placements[object].position

    expect(Math.abs(x)).toBeLessThanOrEqual(0.8)
    expect(Math.abs(z)).toBeLessThanOrEqual(0.4)
  })

  it.each(['notebook', 'keyboard'] as const)('aims the %s close-up within 0.1 m of its object horizontally', (object) => {
    const [x, , z] = layout.placements[object].position
    const [targetX, , targetZ] = layout.closeUps[object].target

    expect(Math.hypot(targetX - x, targetZ - z)).toBeLessThanOrEqual(0.1)
  })

  it('gives the paper plane one resting spot beside each work, starting on the first', () => {
    expect(layout.planeSpots.map((spot) => spot.id).sort()).toEqual([...focusableIds].sort())
    for (const { position } of layout.planeSpots) {
      expect(Math.abs(position[0])).toBeLessThanOrEqual(0.8)
      expect(Math.abs(position[2])).toBeLessThanOrEqual(0.4)
    }
    expect(layout.placements.plane.position).toEqual(layout.planeSpots[0].position)
  })

  it('holds the console up in the air, near where it lies', () => {
    const [x, , z] = layout.placements.console.position
    const [targetX, targetY, targetZ] = layout.closeUps.console.target

    expect(targetY).toBeGreaterThan(0.1)
    expect(targetY).toBeLessThan(0.25)
    expect(Math.hypot(targetX - x, targetZ - z)).toBeLessThanOrEqual(0.2)
  })
})

describe('layoutForAspect', () => {
  it.each([
    { aspect: 0.46, expected: 'portrait' },
    { aspect: 0.84, expected: 'portrait' },
    { aspect: 0.85, expected: 'landscape' },
    { aspect: 1, expected: 'landscape' },
    { aspect: 1.78, expected: 'landscape' },
  ])('uses $expected at aspect $aspect', ({ aspect, expected }) => {
    expect(layoutForAspect(aspect)).toBe(expected)
  })
})
