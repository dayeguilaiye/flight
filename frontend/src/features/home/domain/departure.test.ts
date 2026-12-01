import { describe, expect, it } from 'vitest'
import { blendShots, departureTiming, diveShotInto, phase, type DiveSurface } from './departure'
import type { CameraShot } from './framing'

const closeUp: CameraShot = { target: [0, 0.03, 0], azimuth: 2, elevation: 42, frame: [0.52, 0.22], fov: 30 }

describe('departureTiming', () => {
  it('takes a second the first time and half that once the visitor knows it', () => {
    expect(departureTiming(true, false).duration).toBe(1)
    expect(departureTiming(false, false).duration).toBe(0.55)
  })

  it('covers the view before the work page opens', () => {
    for (const firstTrip of [true, false]) {
      const { duration, veilDelay, veilDuration } = departureTiming(firstTrip, false)
      expect(veilDelay + veilDuration).toBeLessThanOrEqual(duration)
      expect(veilDelay).toBeGreaterThan(duration / 2)
    }
  })

  it('only fades with reduced motion', () => {
    const timing = departureTiming(true, true)
    expect(timing.duration).toBeLessThan(0.25)
    expect(timing.veilDelay).toBe(0)
  })
})

describe('diveShotInto', () => {
  const screen = (normal: [number, number, number]): DiveSurface => ({ center: [0.1, 0.04, -0.02], normal, size: [0.04, 0.012] })

  it('aims at the surface and fills the view with it', () => {
    const shot = diveShotInto(screen([0, 1, 0]), closeUp)
    expect(shot.target).toEqual([0.1, 0.04, -0.02])
    expect(shot.frame[0]).toBeLessThan(0.04)
    expect(shot.frame[1]).toBeLessThan(0.012)
  })

  it('keeps the azimuth for a surface facing up and never turns over', () => {
    const shot = diveShotInto(screen([0, 1, 0]), closeUp)
    expect(shot.azimuth).toBe(closeUp.azimuth)
    expect(shot.elevation).toBeLessThanOrEqual(80)
  })

  it('looks squarely at a surface facing the viewer, the short way round', () => {
    const facing = diveShotInto(screen([0, Math.sin(0.5), Math.cos(0.5)]), closeUp)
    expect(facing.azimuth).toBeCloseTo(0, 5)
    expect(facing.elevation).toBeCloseTo((0.5 * 180) / Math.PI, 5)
    const behind = diveShotInto(screen([-Math.sin(3), 0.3, -Math.cos(3)]), { ...closeUp, azimuth: 170 })
    expect(Math.abs(behind.azimuth - 170)).toBeLessThanOrEqual(180)
  })
})

describe('blendShots', () => {
  const dive = diveShotInto({ center: [0.1, 0.04, -0.02], normal: [0, 1, 0], size: [0.04, 0.012] }, closeUp)

  it('starts and ends on the two shots', () => {
    expect(blendShots(closeUp, dive, 0)).toEqual(closeUp)
    const end = blendShots(closeUp, dive, 1)
    expect(end.target).toEqual(dive.target)
    expect(end.frame[0]).toBeCloseTo(dive.frame[0], 10)
    expect(end.elevation).toBe(dive.elevation)
  })

  it('narrows the frame at a steady rate', () => {
    const quarter = blendShots(closeUp, dive, 0.25).frame[0]
    const half = blendShots(closeUp, dive, 0.5).frame[0]
    const threeQuarters = blendShots(closeUp, dive, 0.75).frame[0]
    expect(half / quarter).toBeCloseTo(threeQuarters / half, 10)
  })
})

describe('phase', () => {
  it('maps progress into a phase and clamps outside it', () => {
    expect(phase(0.1, [0.2, 0.6])).toBe(0)
    expect(phase(0.4, [0.2, 0.6])).toBeCloseTo(0.5)
    expect(phase(0.9, [0.2, 0.6])).toBe(1)
  })
})
