/**
 * Capability checks that run before the 3D chunk loads. This module must not
 * import three.js: it ships in the main bundle.
 */

export type QualityTier = 'low' | 'medium' | 'high'

const tiers: ReadonlyArray<QualityTier> = ['low', 'medium', 'high']

/** three.js has required WebGL 2 since r163; WebGL 1 devices get the sticker book. */
export function canUseWebGL(): boolean {
  try {
    return document.createElement('canvas').getContext('webgl2') !== null
  } catch {
    return false
  }
}

/** Touch devices start one step lower; the performance monitor adjusts from there. */
export function initialQualityTier(): QualityTier {
  return window.matchMedia('(pointer: coarse)').matches ? 'medium' : 'high'
}

export function lowerTier(tier: QualityTier): QualityTier {
  return tiers[Math.max(0, tiers.indexOf(tier) - 1)] ?? 'low'
}

/**
 * An M3 Pro draws the high tier at close to 60 fps up to about this many device pixels: a
 * 14-inch MacBook Pro's screen at full density. Larger windows, often a scaled external
 * display that the system downsamples anyway, render at a lower density instead of
 * dropping a tier.
 */
export const PIXEL_BUDGET = 5.5e6

/** Device pixels per CSS pixel for the desk canvas: the tier's limit, within the pixel budget, and never below 1. */
export function canvasPixelRatio(limit: number, device: number, cssPixels: number, budget = PIXEL_BUDGET): number {
  return Math.max(1, Math.min(limit, device, Math.sqrt(budget / Math.max(1, cssPixels))))
}
