import { describe, expect, it } from 'vitest'
import { harvest, models, starPixels, VOXEL } from './voxels'

/** The open half of the crate, inside its boards and clear of the lid, in meters. */
const OPEN = { x: [-0.012, 0.064], z: [-0.044, 0.044] } as const

describe.each(Object.values(models))('$id model', (model) => {
  it('fills distinct cells inside its bounding grid', () => {
    const cells = new Set(model.voxels.map(({ x, y, z }) => `${x},${y},${z}`))

    expect(cells.size).toBe(model.voxels.length)
    for (const { x, y, z } of model.voxels) {
      expect(x).toBeGreaterThanOrEqual(0)
      expect(x).toBeLessThan(model.size[0])
      expect(y).toBeGreaterThanOrEqual(0)
      expect(y).toBeLessThan(model.size[1])
      expect(z).toBeGreaterThanOrEqual(0)
      expect(z).toBeLessThan(model.size[2])
    }
  })

  it('rests on the straw and reaches the top of its grid', () => {
    const heights = model.voxels.map((voxel) => voxel.y)

    expect(Math.min(...heights)).toBe(0)
    expect(Math.max(...heights)).toBe(model.size[1] - 1)
  })

  it('uses more than one color, so it reads as a vegetable rather than a block', () => {
    expect(new Set(model.voxels.map((voxel) => voxel.color)).size).toBeGreaterThan(1)
  })
})

describe('the harvest', () => {
  it('names every piece once', () => {
    expect(new Set(harvest.map((piece) => piece.key)).size).toBe(harvest.length)
  })

  it.each(harvest)('keeps $key inside the open half of the crate', (piece) => {
    // A quarter turn swaps the footprint's sides.
    const [alongX, alongZ] = piece.turns % 2 === 0 ? [piece.model.size[0], piece.model.size[2]] : [piece.model.size[2], piece.model.size[0]]

    expect(piece.at[0] - (alongX * VOXEL) / 2).toBeGreaterThanOrEqual(OPEN.x[0] - 1e-9)
    expect(piece.at[0] + (alongX * VOXEL) / 2).toBeLessThanOrEqual(OPEN.x[1] + 1e-9)
    expect(piece.at[1] - (alongZ * VOXEL) / 2).toBeGreaterThanOrEqual(OPEN.z[0] - 1e-9)
    expect(piece.at[1] + (alongZ * VOXEL) / 2).toBeLessThanOrEqual(OPEN.z[1] + 1e-9)
  })
})

describe('the quality star', () => {
  it('is a square grid, mirrored left to right', () => {
    for (const row of starPixels) {
      expect(row).toHaveLength(starPixels.length)
      expect([...row].reverse().join('')).toBe(row)
    }
  })
})
