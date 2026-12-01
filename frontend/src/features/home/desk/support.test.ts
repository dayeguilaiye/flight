import { describe, expect, it } from 'vitest'
import { canvasPixelRatio, lowerTier, PIXEL_BUDGET } from './support'

describe('canvasPixelRatio', () => {
  it('keeps full density on a laptop screen', () => {
    // A maximised browser on a 14-inch MacBook Pro.
    expect(canvasPixelRatio(2, 2, 1512 * 870)).toBe(2)
  })

  it('lowers density on a large window to stay within the budget', () => {
    // A full-screen browser on a 27-inch display scaled to look like 2048 × 1152.
    const ratio = canvasPixelRatio(2, 2, 2048 * 1050)
    expect(ratio).toBeLessThan(2)
    expect(2048 * 1050 * ratio * ratio).toBeCloseTo(PIXEL_BUDGET, -3)
  })

  it('never exceeds the tier limit or the device ratio', () => {
    expect(canvasPixelRatio(1.75, 3, 390 * 844)).toBe(1.75)
    expect(canvasPixelRatio(2, 1.25, 1536 * 864)).toBe(1.25)
  })

  it('never drops below one device pixel per CSS pixel', () => {
    expect(canvasPixelRatio(2, 2, 3840 * 2160)).toBe(1)
    expect(canvasPixelRatio(2, 0.9, 800 * 600)).toBe(1)
    expect(canvasPixelRatio(2, 2, 0)).toBe(2)
  })
})

describe('lowerTier', () => {
  it('steps down one tier at a time and stops at low', () => {
    expect(lowerTier('high')).toBe('medium')
    expect(lowerTier('medium')).toBe('low')
    expect(lowerTier('low')).toBe('low')
  })
})
