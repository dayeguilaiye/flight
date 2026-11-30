import { describe, expect, it } from 'vitest'
import { constrainGrab, deformSheet, turnProgress } from './pageCurl'
import type { Grab, Sheet } from './pageCurl'

const sheet: Sheet = {
  width: 0.148,
  height: 0.21,
  right: u => 0.0095 - 0.0056 * Math.exp(-u / 0.012),
  left: u => 0.0042 - 0.0004 * Math.exp(-u / 0.012),
  maxRadius: 0.045,
}
const flatSheet: Sheet = { ...sheet, right: () => 0, left: () => 0 }
const gutterDifference = sheet.right(0) - sheet.left(0)
const sharedGutterSheet: Sheet = { ...sheet, left: u => sheet.left(u) + gutterDifference }
const grabs: Grab['from'][] = [
  [sheet.width, 0],
  [sheet.width, sheet.height / 2],
  [sheet.width, -sheet.height / 2],
  [sheet.width / 2, sheet.height * 0.15],
]

function gridPoints(): Float32Array {
  const points = new Float32Array(41 * 31 * 2)
  for (let u = 0; u <= 40; u++) {
    for (let v = 0; v <= 30; v++) {
      const i = (u * 31 + v) * 2
      points[i] = u * sheet.width / 40
      points[i + 1] = v * sheet.height / 30 - sheet.height / 2
    }
  }
  return points
}

const grid = gridPoints()

function positions(surface: Sheet, grab: Grab | null, points = grid): Float32Array {
  const out = new Float32Array(points.length / 2 * 3)
  deformSheet(surface, grab, points, out)
  return out
}

function drag(from: Grab['from'], progress: number, diagonal = 0): Grab {
  return {
    from,
    to: [
      from[0] * (1 - 2 * progress),
      from[1] + (progress === 1 ? 0 : diagonal * Math.sin(Math.PI * progress)),
    ],
  }
}

function randomNumbers(): () => number {
  let seed = 0x70616765
  return () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
    return seed / 0x100000000
  }
}

function largestMove(a: Float32Array, b: Float32Array): number {
  let largest = 0
  for (let i = 0; i < a.length; i += 3) {
    largest = Math.max(largest, Math.hypot(a[i] - b[i], a[i + 1] - b[i + 1], a[i + 2] - b[i + 2]))
  }
  return largest
}

describe('constrainGrab', () => {
  it('keeps reachable targets, including both rest states, unchanged', () => {
    for (const from of grabs) {
      for (const progress of [0, 0.2, 0.5, 0.8, 1]) {
        const grab = drag(from, progress)
        expect(constrainGrab(sheet, grab)).toBe(grab)
      }
    }
  })

  it('projects distant targets to the closest point in the two endpoint disks', () => {
    const from: Grab['from'] = [sheet.width, 0]
    const lateralLimit = Math.hypot(sheet.width, sheet.height / 2) - sheet.height / 2
    for (const [to, expected] of [
      [[10, 0], [sheet.width, 0]],
      [[-10, 0], [-sheet.width, 0]],
      [[0, 10], [0, lateralLimit]],
      [[0, -10], [0, -lateralLimit]],
    ] as const) {
      const result = constrainGrab(sheet, { from, to })
      expect(result.from).toBe(from)
      expect(result.to[0]).toBeCloseTo(expected[0], 12)
      expect(result.to[1]).toBeCloseTo(expected[1], 12)
    }
  })

  it('is idempotent and respects both endpoint distances for random overdrags', () => {
    const random = randomNumbers()
    for (let i = 0; i < 500; i++) {
      const from: Grab['from'] = [random() * sheet.width, (random() - 0.5) * sheet.height]
      const to: Grab['to'] = [(random() - 0.5) * 10, (random() - 0.5) * 10]
      const constrained = constrainGrab(sheet, { from, to })
      const again = constrainGrab(sheet, constrained)
      expect(again.to[0]).toBeCloseTo(constrained.to[0], 12)
      expect(again.to[1]).toBeCloseTo(constrained.to[1], 12)
      for (const end of [-sheet.height / 2, sheet.height / 2]) {
        expect(Math.hypot(constrained.to[0], constrained.to[1] - end))
          .toBeLessThanOrEqual(Math.hypot(from[0], from[1] - end) + 1e-12)
      }
    }
  })

  it('leaves a grab on the spine in its resting position', () => {
    for (const v of [-sheet.height / 2, 0, sheet.height / 2]) {
      const result = constrainGrab(sheet, { from: [0, v], to: [2, -3] })
      expect(result.to).toEqual([0, v])
      expect(turnProgress(sheet, result)).toBe(0)
      expect(positions(sheet, result)).toEqual(positions(sheet, null))
    }
  })
})

describe('turnProgress', () => {
  it('increases from zero to one along straight paths and reverses when unturning', () => {
    for (const from of [...grabs, [0.001, 0] as const]) {
      let previous = -1
      for (let i = 0; i <= 100; i++) {
        const progress = turnProgress(sheet, drag(from, i / 100))
        expect(progress).toBeCloseTo(i / 100, 12)
        expect(progress).toBeGreaterThanOrEqual(previous)
        previous = progress
      }
      for (let i = 100; i >= 0; i--) {
        const progress = turnProgress(sheet, drag(from, i / 100))
        expect(progress).toBeLessThanOrEqual(previous)
        previous = progress
      }
    }
  })

  it('stays bounded for unconstrained input', () => {
    for (const to of [[-10, 5], [10, -5], [0, 10]] as const) {
      const progress = turnProgress(sheet, { from: grabs[0], to })
      expect(progress).toBeGreaterThanOrEqual(0)
      expect(progress).toBeLessThanOrEqual(1)
    }
  })
})

describe('deformSheet', () => {
  it('writes both exact rest states, including the gutter and stack height difference', () => {
    for (const progress of [0, 1]) {
      const out = positions(sheet, drag(grabs[1], progress))
      for (let i = 0, j = 0; i < grid.length; i += 2, j += 3) {
        expect(out[j]).toBe(progress === 0 ? grid[i] : -grid[i])
        expect(out[j + 1]).toBe(Math.fround(progress === 0 ? sheet.right(grid[i]) : sheet.left(grid[i])))
        expect(out[j + 2]).toBe(grid[i + 1])
      }
    }
    expect(positions(sheet, null)).toEqual(positions(sheet, drag(grabs[0], 0)))
  })

  it('writes only the supplied points and leaves its input and spare output capacity intact', () => {
    const points = new Float32Array([0, -0.03, 0.05, 0, 0.148, 0.105])
    const original = points.slice()
    const out = new Float32Array(12).fill(123)
    const grab = constrainGrab(sheet, drag(grabs[1], 0.3, -0.05))
    deformSheet(sheet, grab, points, out)
    expect(points).toEqual(original)
    expect(out.subarray(0, 9)).toEqual(positions(sheet, grab, points))
    expect(Array.from(out.subarray(9))).toEqual([123, 123, 123])
  })

  it('keeps every spine point attached for random grabs and far overdrags in every direction', () => {
    const spine = new Float32Array(31 * 2)
    for (let i = 0; i <= 30; i++) spine[i * 2 + 1] = i * sheet.height / 30 - sheet.height / 2
    const random = randomNumbers()
    const cases: Grab[] = []
    for (let i = 0; i < 500; i++) {
      cases.push({
        from: [random() * sheet.width, (random() - 0.5) * sheet.height],
        to: [(random() - 0.5) * sheet.width * 4, (random() - 0.5) * sheet.height * 4],
      })
    }
    for (const from of grabs) {
      for (let i = 0; i < 16; i++) {
        cases.push({ from, to: [10 * Math.cos(i * Math.PI / 8), 10 * Math.sin(i * Math.PI / 8)] })
      }
    }
    for (const raw of cases) {
      const grab = constrainGrab(sheet, raw)
      const progress = turnProgress(sheet, grab)
      const out = positions(sheet, grab, spine)
      const flat = positions(flatSheet, grab, spine)
      const y = sheet.right(0) + (sheet.left(0) - sheet.right(0)) * progress
      for (let i = 0; i <= 30; i++) {
        expect(Math.abs(out[i * 3])).toBeLessThan(1e-8)
        expect(out[i * 3 + 1]).toBeCloseTo(y, 8)
        expect(out[i * 3 + 2]).toBe(spine[i * 2 + 1])
        expect(Math.abs(flat[i * 3 + 1])).toBeLessThan(1e-8)
      }
    }
  })

  it('holds the grabbed point at mid-turn and during corner drags toward the opposite side', () => {
    for (const from of grabs) {
      for (const diagonal of [-sheet.height, 0, sheet.height]) {
        const grab = constrainGrab(sheet, drag(from, 0.5, diagonal))
        const out = positions(sheet, grab, new Float32Array(from))
        expect(Math.hypot(out[0] - grab.to[0], out[2] - grab.to[1])).toBeLessThan(2e-8)
      }
    }
    for (const sign of [-1, 1]) {
      const from: Grab['from'] = [sheet.width, sign * sheet.height / 2]
      for (const progress of [0.001, 0.02, 0.1, 0.3, 0.6, 0.9]) {
        const grab = constrainGrab(sheet, {
          from,
          to: [sheet.width * (1 - 2 * progress), from[1] - sign * sheet.height * progress],
        })
        const out = positions(sheet, grab, new Float32Array(from))
        expect(Math.hypot(out[0] - grab.to[0], out[2] - grab.to[1])).toBeLessThan(2e-8)
      }
    }
  })

  it('uses a 45 mm radius at the middle of an outer-edge turn and settles at both ends', () => {
    const middle = positions(flatSheet, drag(grabs[0], 0.5), new Float32Array(grabs[0]))
    expect(middle[1]).toBeCloseTo(2 * sheet.maxRadius, 7)
    for (const progress of [0, 1]) {
      const resting = positions(flatSheet, drag(grabs[0], progress))
      const nearby = positions(flatSheet, drag(grabs[0], progress === 0 ? 1e-6 : 1 - 1e-6))
      expect(largestMove(resting, nearby)).toBeLessThan(1e-6)
    }
  })

  it('moves continuously through pickup, diagonal folds, the spine, and release in both directions', () => {
    for (const from of grabs) {
      for (const diagonal of [-sheet.height, 0, sheet.height]) {
        for (const progress of [0, 0.001, 0.1, 0.3, 0.499999, 0.5, 0.500001, 0.9, 0.999, 1]) {
          const raw = drag(from, progress, diagonal)
          const before = positions(sheet, constrainGrab(sheet, raw))
          for (const direction of [-1, 1]) {
            const moved = constrainGrab(sheet, {
              from,
              to: [raw.to[0] + direction * 1e-7, raw.to[1] - direction * 1e-7],
            })
            expect(largestMove(before, positions(sheet, moved))).toBeLessThan(0.001)
          }
        }
      }
    }
  })

  it('stays above both stacks with a shared gutter and limits unequal-gutter offsets to their mismatch', () => {
    for (const from of grabs) {
      for (const diagonal of [-sheet.height, 0, sheet.height]) {
        for (const progress of [0, 0.01, 0.1, 0.25, 0.5, 0.75, 0.9, 0.99, 1]) {
          const grab = constrainGrab(sheet, drag(from, progress, diagonal))
          for (const surface of [sheet, sharedGutterSheet]) {
            const out = positions(surface, grab)
            const mismatch = Math.abs(surface.right(0) - surface.left(0))
            let lowest = 0
            for (let i = 0; i < out.length; i += 3) {
              const floor = out[i] >= 0 ? surface.right(out[i]) : surface.left(-out[i])
              lowest = Math.min(lowest, out[i + 1] - floor)
            }
            expect(lowest).toBeGreaterThanOrEqual(-mismatch - 1e-8)
          }
        }
      }
    }
  })
})

describe('surface distances', () => {
  // Surface distance follows the arc, not the chord across a fold narrower
  // than one render-grid edge. Subdivide all edges of the actual 41 × 31 grid.
  const subdivisions = 128
  const samples: number[] = []
  const lengths: number[] = []
  for (let u = 0; u <= 40; u++) {
    for (let v = 0; v <= 30; v++) {
      for (const [du, dv] of [[1, 0], [0, 1]]) {
        if (u + du > 40 || v + dv > 30) continue
        lengths.push(Math.hypot(du * sheet.width / 40, dv * sheet.height / 30))
        for (let i = 0; i <= subdivisions; i++) {
          samples.push(
            (u + du * i / subdivisions) * sheet.width / 40,
            (v + dv * i / subdivisions) * sheet.height / 30 - sheet.height / 2,
          )
        }
      }
    }
  }
  const points = new Float32Array(samples)
  const out = new Float32Array(samples.length / 2 * 3)

  it('preserves grid-edge arc lengths through straight and diagonal turns', () => {
    for (const from of grabs) {
      for (const diagonal of [-sheet.height, 0, sheet.height]) {
        for (const progress of [0.01, 0.1, 0.25, 0.5, 0.75, 0.9, 0.99]) {
          const grab = constrainGrab(sheet, drag(from, progress, diagonal))
          deformSheet(flatSheet, grab, points, out)
          let smallest = 1
          let largest = 1
          for (let edge = 0; edge < lengths.length; edge++) {
            let length = 0
            const start = edge * (subdivisions + 1) * 3
            for (let i = start; i < start + subdivisions * 3; i += 3) {
              length += Math.hypot(out[i + 3] - out[i], out[i + 4] - out[i + 1], out[i + 5] - out[i + 2])
            }
            smallest = Math.min(smallest, length / lengths[edge])
            largest = Math.max(largest, length / lengths[edge])
          }
          expect(smallest).toBeGreaterThan(0.992)
          expect(largest).toBeLessThan(1.0001)
        }
      }
    }
  })

  it('keeps the realistic gutter contribution small across the mesh', () => {
    for (const from of grabs) {
      for (const diagonal of [-sheet.height, 0, sheet.height]) {
        for (const progress of [0.01, 0.1, 0.25, 0.5, 0.75, 0.9, 0.99]) {
          const grab = constrainGrab(sheet, drag(from, progress, diagonal))
          deformSheet(sheet, grab, points, out)
          let totalRelativeError = 0
          let largestError = 0
          for (let edge = 0; edge < lengths.length; edge++) {
            let length = 0
            const start = edge * (subdivisions + 1) * 3
            for (let i = start; i < start + subdivisions * 3; i += 3) {
              length += Math.hypot(out[i + 3] - out[i], out[i + 4] - out[i + 1], out[i + 5] - out[i + 2])
            }
            const error = Math.abs(length - lengths[edge])
            totalRelativeError += error / lengths[edge]
            largestError = Math.max(largestError, error)
          }
          expect(totalRelativeError / lengths.length).toBeLessThan(0.01)
          expect(largestError).toBeLessThan(0.0008)
        }
      }
    }
  })
})
