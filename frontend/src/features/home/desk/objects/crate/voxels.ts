/**
 * The harvest in the crate, built from small cubes like the produce of a pixel
 * farm. A model is a list of cubes on an integer grid: x to the right, y up,
 * z toward the viewer, with y = 0 resting on the straw.
 */
export type Voxel = { x: number; y: number; z: number; color: string }

export type VoxelModel = {
  id: 'pumpkin' | 'cauliflower' | 'parsnip' | 'tomato'
  voxels: ReadonlyArray<Voxel>
  /** Grid cells along x, y and z. */
  size: readonly [number, number, number]
}

const colors = {
  pumpkin: '#e98a2b',
  pumpkinRib: '#cf6a1c',
  pumpkinTop: '#f29d3c',
  stem: '#8a6a3a',
  floret: '#f6f0de',
  floretShade: '#e3d9bd',
  leaf: '#86b85a',
  leafDeep: '#679a45',
  root: '#f0e2b4',
  rootShade: '#dcc88d',
  tomato: '#d9412f',
  tomatoShade: '#b93223',
} as const

/** Fills a model from a rule over its bounding grid; the rule returns a color, or null for air. */
function build(id: VoxelModel['id'], size: VoxelModel['size'], rule: (x: number, y: number, z: number) => string | null): VoxelModel {
  const voxels: Voxel[] = []
  for (let y = 0; y < size[1]; y += 1) {
    for (let z = 0; z < size[2]; z += 1) {
      for (let x = 0; x < size[0]; x += 1) {
        const color = rule(x, y, z)
        if (color) voxels.push({ x, y, z, color })
      }
    }
  }
  return { id, voxels, size }
}

/** A squat pumpkin, five cubes across, with darker ribs down its sides and a bent stem. */
const pumpkin = build('pumpkin', [5, 6, 5], (x, y, z) => {
  const dx = Math.abs(x - 2)
  const dz = Math.abs(z - 2)
  if (y === 4) return dx === 0 && dz === 0 ? colors.stem : null
  if (y === 5) return x === 3 && z === 2 ? colors.stem : null
  // Narrow at the bottom and the top, with the corners cut off in between.
  const reach = y === 0 || y === 3 ? 1 : 2
  if (dx > reach || dz > reach || (dx === 2 && dz === 2)) return null
  if (y === 3) return colors.pumpkinTop
  const rib = (dx === 2 && dz === 1) || (dz === 2 && dx === 1)
  return rib ? colors.pumpkinRib : colors.pumpkin
})

/** A cauliflower: a pale, knobbly head held in a collar of leaves. */
const cauliflower = build('cauliflower', [5, 4, 5], (x, y, z) => {
  const dx = Math.abs(x - 2)
  const dz = Math.abs(z - 2)
  const head = dx <= 1 && dz <= 1
  if (y === 0) return dx === 2 && dz === 2 ? null : (dx + dz) % 2 === 0 ? colors.leaf : colors.leafDeep
  if (y === 1) {
    if (head) return dx === 1 && dz === 1 ? colors.floretShade : colors.floret
    // The collar stands one cube higher in the middle of each side.
    return dx + dz === 2 || dx + dz === 3 ? (dx === 0 || dz === 0 ? colors.leaf : colors.leafDeep) : null
  }
  if (y === 2) {
    if (head) return colors.floret
    return (dx === 2 && dz === 0) || (dz === 2 && dx === 0) ? colors.leafDeep : null
  }
  return dx + dz <= 1 ? (dx + dz === 0 ? colors.floret : colors.floretShade) : null
})

/** A parsnip standing in the straw: the shoulder of a cream root under a spray of leaves. */
const parsnip = build('parsnip', [3, 7, 3], (x, y, z) => {
  const dx = Math.abs(x - 1)
  const dz = Math.abs(z - 1)
  if (y <= 2) return dx + dz <= 1 ? (y === 0 || dx + dz === 1 ? colors.rootShade : colors.root) : null
  if (y === 3) return dx + dz === 0 ? colors.root : null
  if (y === 4) return dx + dz <= 1 ? colors.leafDeep : null
  if (y === 5) return dx === 1 && dz === 1 ? colors.leaf : dx + dz === 0 ? colors.leaf : null
  // Two tips reach higher, on opposite corners.
  return (x === 0 && z === 0) || (x === 2 && z === 2) ? colors.leaf : null
})

/** A tomato: two cubes each way, darker underneath, with a green calyx. */
const tomato = build('tomato', [2, 3, 2], (x, y, z) => {
  if (y === 2) return x === 0 && z === 0 ? colors.leafDeep : null
  return y === 0 ? colors.tomatoShade : colors.tomato
})

export const models = { pumpkin, cauliflower, parsnip, tomato } as const

/** The edge of one cube, in meters. */
export const VOXEL = 0.007

export type CratePiece = {
  key: string
  model: VoxelModel
  /** Where the middle of the model's footprint rests, in the crate's x and z. */
  at: readonly [number, number]
  /** Quarter turns around the vertical axis, so repeats do not look stamped. */
  turns: number
  /** Raises the piece, in cubes: something lying on top of the pile. */
  lift?: number
}

/** What lies in the open half of the crate, packed like a good day's harvest. */
export const harvest: ReadonlyArray<CratePiece> = [
  { key: 'pumpkin', model: pumpkin, at: [0.041, -0.022], turns: 0 },
  { key: 'cauliflower', model: cauliflower, at: [0.02, 0.022], turns: 1 },
  { key: 'parsnip-back', model: parsnip, at: [0.006, -0.03], turns: 0, lift: 1 },
  { key: 'parsnip-front', model: parsnip, at: [0, -0.008], turns: 1 },
  { key: 'tomato-front', model: tomato, at: [0.05, 0.03], turns: 0, lift: 1 },
  { key: 'tomato-back', model: tomato, at: [0.053, 0.008], turns: 2 },
]

/** The quality star on the front of the crate, as rows of a 7 × 7 pixel grid, top row first. */
export const starPixels = ['...#...', '..###..', '#######', '.#####.', '..###..', '.##.##.', '.#...#.'] as const
