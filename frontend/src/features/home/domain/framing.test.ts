import { describe, expect, it } from 'vitest'
import { cameraPosition, diveShot, type CameraShot } from './framing'

const shot: CameraShot = {
  target: [0.3, 0.02, -0.1],
  azimuth: 25,
  elevation: 40,
  frame: [1.2, 0.8],
  fov: 40,
}

describe('cameraPosition', () => {
  it('places the camera straight above the target at 90 degrees elevation', () => {
    const [x, y, z] = cameraPosition({ ...shot, elevation: 90 }, 1.78)

    expect(x).toBeCloseTo(shot.target[0], 10)
    expect(y).toBeGreaterThan(shot.target[1])
    expect(z).toBeCloseTo(shot.target[2], 10)
  })

  it('fits the height exactly in a wide view while keeping the width visible', () => {
    const aspect = 2
    const [x, y, z] = cameraPosition(shot, aspect)
    const distance = Math.hypot(x - shot.target[0], y - shot.target[1], z - shot.target[2])
    const halfVerticalFov = (shot.fov * Math.PI) / 360
    const halfHorizontalFov = Math.atan(Math.tan(halfVerticalFov) * aspect)

    expect(2 * distance * Math.tan(halfVerticalFov)).toBeCloseTo(shot.frame[1], 10)
    expect(2 * distance * Math.tan(halfHorizontalFov)).toBeGreaterThanOrEqual(shot.frame[0])
  })

  it('fits the width exactly in a narrow view while keeping the height visible', () => {
    const aspect = 0.5
    const [x, y, z] = cameraPosition(shot, aspect)
    const distance = Math.hypot(x - shot.target[0], y - shot.target[1], z - shot.target[2])
    const halfVerticalFov = (shot.fov * Math.PI) / 360
    const halfHorizontalFov = Math.atan(Math.tan(halfVerticalFov) * aspect)

    expect(2 * distance * Math.tan(halfHorizontalFov)).toBeCloseTo(shot.frame[0], 10)
    expect(2 * distance * Math.tan(halfVerticalFov)).toBeGreaterThanOrEqual(shot.frame[1])
  })

  it('places the camera on the positive x side at 90 degrees azimuth', () => {
    const [x, y, z] = cameraPosition({ ...shot, azimuth: 90 }, 1.78)

    expect(x).toBeGreaterThan(shot.target[0])
    expect(y).toBeGreaterThan(shot.target[1])
    expect(z).toBeCloseTo(shot.target[2], 10)
  })
})

describe('diveShot', () => {
  it('keeps the target and angles while shrinking both frame dimensions', () => {
    const dive = diveShot(shot)

    expect(dive.target).toEqual(shot.target)
    expect(dive.azimuth).toBe(shot.azimuth)
    expect(dive.elevation).toBe(shot.elevation)
    expect(dive.fov).toBe(shot.fov)
    expect(dive.frame[0]).toBeGreaterThan(0)
    expect(dive.frame[0]).toBeLessThan(shot.frame[0])
    expect(dive.frame[1]).toBeGreaterThan(0)
    expect(dive.frame[1]).toBeLessThan(shot.frame[1])
  })
})
