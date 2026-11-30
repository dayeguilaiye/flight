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
