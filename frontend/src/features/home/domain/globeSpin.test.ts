import { describe, expect, it } from 'vitest'
import { coast, placeOnGlobe, radiusOnScreen, spinForDrag, spinToFace, turnToward } from './globeSpin'

/** The place after the globe has turned, as three.js rotates about +y. */
function turned(place: readonly [number, number], angle: number) {
  const [x, y, z] = placeOnGlobe(place)
  return [x * Math.cos(angle) + z * Math.sin(angle), y, -x * Math.sin(angle) + z * Math.cos(angle)]
}

describe('placeOnGlobe', () => {
  it.each([
    { place: [0, 0], expected: [1, 0, 0] },
    { place: [90, 0], expected: [0, 0, -1] },
    { place: [180, 0], expected: [-1, 0, 0] },
    { place: [37, 90], expected: [0, 1, 0] },
  ] as const)('puts $place at $expected', ({ place, expected }) => {
    placeOnGlobe(place).forEach((value, axis) => expect(value).toBeCloseTo(expected[axis], 12))
  })
})

describe('spinToFace', () => {
  it.each([
    [118.09, 0, 1],
    [-70, 0.3, 0.8],
    [0, -1, -0.2],
  ])('brings longitude %f round to face (%f, %f)', (longitude, x, z) => {
    const [px, , pz] = turned([longitude, 0], spinToFace(longitude, x, z, 0))
    const length = Math.hypot(x, z)

    expect(px).toBeCloseTo(x / length, 9)
    expect(pz).toBeCloseTo(z / length, 9)
  })

  it.each([-20, -3, 0, 2, 11])('goes the short way round from %f', (near) => {
    expect(Math.abs(spinToFace(118, 0, 1, near) - near)).toBeLessThanOrEqual(Math.PI + 1e-9)
  })
})

describe('dragging', () => {
  it('moves the surface facing the viewer as far as the pointer went, the same way', () => {
    const radius = 200
    const facing = spinToFace(30, 0, 1, 0)
    const [x] = turned([30, 0], facing + spinForDrag(12, radius))

    expect(x * radius).toBeCloseTo(12, 1)
  })

  it('measures the globe on screen', () => {
    // At 1 m a 90° view is 2 m tall, so a 10 cm radius is a twentieth of it.
    expect(radiusOnScreen(0.1, 1, 90, 800)).toBeCloseTo(40, 9)
  })
})

describe('coast', () => {
  it('slows to a stop, ending up in the same place at any frame rate', () => {
    const end = (fps: number) => {
      const spin = { angle: 0, speed: 3 }
      for (let time = 0; time < 12; time += 1 / fps) coast(spin, 1 / fps)
      return spin
    }

    expect(end(60).speed).toBe(0)
    expect(end(60).angle).toBeCloseTo(end(24).angle, 2)
    expect(end(60).angle).toBeGreaterThan(1)
  })
})

describe('turnToward', () => {
  it('eases in, never overshoots and arrives', () => {
    const spin = { angle: 0, speed: 0 }
    let previous = 0
    let first = 0
    let fastest = 0
    for (let frame = 0; frame < 240; frame += 1) {
      turnToward(spin, 2, 1 / 60)
      const step = spin.angle - previous
      if (frame === 0) first = step
      fastest = Math.max(fastest, step)
      expect(step).toBeGreaterThanOrEqual(-1e-12)
      expect(spin.angle).toBeLessThanOrEqual(2)
      previous = spin.angle
    }

    expect(first).toBeLessThan(fastest / 4)
    expect(spin.angle).toBeCloseTo(2, 3)
  })
})
