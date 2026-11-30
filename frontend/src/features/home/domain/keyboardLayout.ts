export const KEY_COUNT = 25
export const LOWEST_MIDI = 48
/** Centre-to-centre distance of adjacent white keys; there are 15 white keys. */
export const WHITE_KEY_PITCH = 0.0285
/** The front edge is at backZ + length. */
export const WHITE_KEY = { width: 0.0273, length: 0.084, backZ: -0.0065 } as const
export const BLACK_KEY = { width: 0.0152, length: 0.05, backZ: -0.006 } as const

// Half steps in white-key space put black keys on their neighbours' boundary.
const WHITE_KEY_OFFSETS = [0, 0.5, 1, 1.5, 2, 3, 3.5, 4, 4.5, 5, 5.5, 6]
const KEY_INDICES = Array.from({ length: KEY_COUNT }, (_, index) => index)
const WHITE_INDICES = KEY_INDICES.filter((index) => !isBlackKey(index))
const BLACK_INDICES = KEY_INDICES.filter(isBlackKey)
const CENTRE_WHITE_INDEX = (WHITE_INDICES.length - 1) / 2
const BLACK_HIT_PADDING = 0.002

const COMPUTER_KEY_CODES = [
  'KeyA', 'KeyW', 'KeyS', 'KeyE', 'KeyD', 'KeyF', 'KeyT', 'KeyG', 'KeyY',
  'KeyH', 'KeyU', 'KeyJ', 'KeyK', 'KeyO', 'KeyL', 'KeyP', 'Semicolon', 'Quote',
]

/** Index 0..24 = semitones above C3. */
export function isBlackKey(index: number): boolean {
  return WHITE_KEY_OFFSETS[index % 12] % 1 !== 0
}

export function keyCenterX(index: number): number {
  const whitePosition = Math.floor(index / 12) * 7 + WHITE_KEY_OFFSETS[index % 12]
  return (whitePosition - CENTRE_WHITE_INDEX) * WHITE_KEY_PITCH
}

export function keyAt(x: number, z: number): number | null {
  if (z >= BLACK_KEY.backZ && z <= BLACK_KEY.backZ + BLACK_KEY.length) {
    for (const index of BLACK_INDICES) {
      if (Math.abs(x - keyCenterX(index)) <= BLACK_KEY.width / 2 + BLACK_HIT_PADDING) {
        return index
      }
    }
  }

  const halfWidth = CENTRE_WHITE_INDEX * WHITE_KEY_PITCH + WHITE_KEY.width / 2
  if (x < -halfWidth || x > halfWidth || z < WHITE_KEY.backZ || z > WHITE_KEY.backZ + WHITE_KEY.length) {
    return null
  }

  // Rounding fills the interior gaps; the outer bounds remain the physical edges.
  return WHITE_INDICES[Math.round(x / WHITE_KEY_PITCH + CENTRE_WHITE_INDEX)]
}

export function computerKeyIndex(code: string): number | null {
  const index = COMPUTER_KEY_CODES.indexOf(code)
  return index === -1 ? null : index
}
