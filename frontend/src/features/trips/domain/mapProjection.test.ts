import { describe, expect, it } from 'vitest'
import type { LonLat } from '../types'
import { boundsCentre, fitView, legCurve, linePath, ringPath, toScreen, toWorld, toWorldBounds } from './mapProjection'

const origin: LonLat = [118.1, 24.45]

describe('toWorld', () => {
  it('keeps distances true in both directions', () => {
    const [north, east] = [toWorld([118.1, 24.46], origin), toWorld([118.11, 24.45], origin)]
    expect(north[0]).toBeCloseTo(0)
    expect(north[1]).toBeCloseTo(-100)
    expect(east[0]).toBeCloseTo(100 * Math.cos((24.45 * Math.PI) / 180))
    expect(east[1]).toBeCloseTo(0)
  })
})

describe('fitView', () => {
  const size = { width: 343, height: 300 }
  const padding = { top: 44, right: 28, bottom: 30, left: 28 }

  it.each([
    ['wide', [118.0, 24.44, 118.2, 24.46]],
    ['tall', [118.09, 24.4, 118.11, 24.6]],
  ] satisfies [string, [number, number, number, number]][])('contains and centres %s bounds', (_, bounds) => {
    const world = toWorldBounds(bounds, boundsCentre(bounds))
    const fit = fitView(world, size, padding)
    const [left, top] = toScreen([world[0], world[1]], fit)
    const [right, bottom] = toScreen([world[2], world[3]], fit)
    expect(left).toBeGreaterThanOrEqual(28 - 1e-6)
    expect(top).toBeGreaterThanOrEqual(44 - 1e-6)
    expect(right).toBeLessThanOrEqual(315 + 1e-6)
    expect(bottom).toBeLessThanOrEqual(270 + 1e-6)
    expect((left + right) / 2).toBeCloseTo(171.5)
    expect((top + bottom) / 2).toBeCloseTo(157)
  })
})

describe('paths', () => {
  const line: LonLat[] = [[118.1, 24.45], [118.1, 24.44123]]

  it('rounds to one decimal and closes only rings', () => {
    expect(linePath(line, origin)).toBe('M0 0L0 87.7')
    expect(ringPath(line, origin)).toBe('M0 0L0 87.7Z')
    expect(ringPath([], origin)).toBe('')
  })
})

describe('legCurve', () => {
  it('is straight without a bend', () => {
    expect(legCurve([0, 0], [10, 10]).at(0.5)).toEqual({ x: 5, y: 5, angle: 45 })
  })

  it('bows to the right of travel by half the control offset, parallel to the chord midway', () => {
    const curve = legCurve([0, 0], [100, 0], 0.2)
    expect(curve.d).toBe('M0 0Q50 20 100 0')
    expect(curve.at(0.5)).toEqual({ x: 50, y: 10, angle: 0 })
    expect(curve.at(0).angle).toBeGreaterThan(0)
    expect(curve.at(1)).toMatchObject({ x: 100, y: 0 })
  })
})
