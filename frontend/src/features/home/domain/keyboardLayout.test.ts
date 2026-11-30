import { describe, expect, it } from 'vitest'
import {
  BLACK_KEY,
  KEY_COUNT,
  LOWEST_MIDI,
  WHITE_KEY,
  WHITE_KEY_PITCH,
  computerKeyIndex,
  isBlackKey,
  keyAt,
  keyCenterX,
} from './keyboardLayout'

const whiteIndices = [0, 2, 4, 5, 7, 9, 11, 12, 14, 16, 17, 19, 21, 23, 24]
const blackIndices = [1, 3, 6, 8, 10, 13, 15, 18, 20, 22]

describe('keyboard geometry', () => {
  it('uses the agreed 25-key C3–C5 dimensions in metres', () => {
    expect(KEY_COUNT).toBe(25)
    expect(LOWEST_MIDI).toBe(48)
    expect(LOWEST_MIDI + KEY_COUNT - 1).toBe(72)
    expect(WHITE_KEY_PITCH).toBe(0.0285)
    expect(WHITE_KEY).toEqual({ width: 0.0273, length: 0.084, backZ: -0.0065 })
    expect(BLACK_KEY).toEqual({ width: 0.0152, length: 0.05, backZ: -0.006 })
  })

  it.each(whiteIndices)('identifies white key %i', index => {
    expect(isBlackKey(index)).toBe(false)
  })

  it.each(blackIndices)('centres black key %i between its white neighbours', index => {
    expect(isBlackKey(index)).toBe(true)
    expect(keyCenterX(index)).toBeCloseTo((keyCenterX(index - 1) + keyCenterX(index + 1)) / 2, 12)
  })

  it.each(whiteIndices.map((index, position) => ({ index, position })))('spaces white key $index from the keyboard centre', ({ index, position }) => {
    expect(keyCenterX(index)).toBeCloseTo((position - 7) * 0.0285, 12)
  })

  it.each([
    [0, -0.1995],
    [1, -0.18525],
    [12, 0],
    [13, 0.01425],
    [24, 0.1995],
  ])('places key %i at x = %f', (index, x) => {
    expect(keyCenterX(index)).toBeCloseTo(x, 12)
  })
})

describe('keyAt', () => {
  it.each(whiteIndices)('hits white key %i at the front and back', index => {
    expect(keyAt(keyCenterX(index), 0.06)).toBe(index)
    expect(keyAt(keyCenterX(index), 0.02)).toBe(index)
  })

  it.each(blackIndices)('gives black key %i priority above the white keys', index => {
    expect(keyAt(keyCenterX(index), 0.02)).toBe(index)
  })

  it.each(blackIndices)('widens black key %i by 2 mm on each side', index => {
    const x = keyCenterX(index)

    expect(keyAt(x - 0.0095, 0.02)).toBe(index)
    expect(keyAt(x + 0.0095, 0.02)).toBe(index)
    expect(keyAt(x - 0.0097, 0.02)).toBe(index - 1)
    expect(keyAt(x + 0.0097, 0.02)).toBe(index + 1)
  })

  it.each(blackIndices)('limits black key %i to its depth', index => {
    const x = keyCenterX(index) - 0.001

    expect(keyAt(x, BLACK_KEY.backZ)).toBe(index)
    expect(keyAt(x, BLACK_KEY.backZ + BLACK_KEY.length)).toBe(index)
    expect(keyAt(x, BLACK_KEY.backZ - 0.0001)).toBe(index - 1)
    expect(keyAt(x, BLACK_KEY.backZ + BLACK_KEY.length + 0.0001)).toBe(index - 1)
  })

  it.each(whiteIndices.slice(0, -1).map((left, position) => ({ left, right: whiteIndices[position + 1] })))('assigns the gap between $left and $right to the nearer white key', ({ left, right }) => {
    const boundary = (keyCenterX(left) + keyCenterX(right)) / 2

    expect(keyAt(boundary - 0.0001, 0.06)).toBe(left)
    expect(keyAt(boundary + 0.0001, 0.06)).toBe(right)
    expect([left, right]).toContain(keyAt(boundary, 0.06))
  })

  it.each([
    { left: 4, right: 5 },
    { left: 11, right: 12 },
    { left: 16, right: 17 },
    { left: 23, right: 24 },
  ])('fills the rear gap between $left and $right where there is no black key', ({ left, right }) => {
    const boundary = (keyCenterX(left) + keyCenterX(right)) / 2

    expect(keyAt(boundary - 0.0001, 0.02)).toBe(left)
    expect(keyAt(boundary + 0.0001, 0.02)).toBe(right)
  })

  it.each([
    { x: keyCenterX(0) - WHITE_KEY.width / 2, z: 0.02, index: 0 },
    { x: keyCenterX(24) + WHITE_KEY.width / 2, z: 0.02, index: 24 },
    { x: 0, z: WHITE_KEY.backZ, index: 12 },
    { x: 0, z: WHITE_KEY.backZ + WHITE_KEY.length, index: 12 },
    { x: keyCenterX(0) - WHITE_KEY.width / 2, z: WHITE_KEY.backZ, index: 0 },
    { x: keyCenterX(24) + WHITE_KEY.width / 2, z: WHITE_KEY.backZ + WHITE_KEY.length, index: 24 },
  ])('includes the physical edge at ($x, $z)', ({ x, z, index }) => {
    expect(keyAt(x, z)).toBe(index)
  })

  it.each([
    { x: keyCenterX(0) - WHITE_KEY.width / 2 - 0.0001, z: 0.02 },
    { x: keyCenterX(24) + WHITE_KEY.width / 2 + 0.0001, z: 0.02 },
    { x: 0, z: WHITE_KEY.backZ - 0.0001 },
    { x: 0, z: WHITE_KEY.backZ + WHITE_KEY.length + 0.0001 },
    { x: keyCenterX(1), z: WHITE_KEY.backZ - 0.0001 },
    { x: keyCenterX(1), z: WHITE_KEY.backZ + WHITE_KEY.length + 0.0001 },
    { x: -1, z: 0.02 },
    { x: 1, z: 0.02 },
  ])('returns null beyond the physical edge at ($x, $z)', ({ x, z }) => {
    expect(keyAt(x, z)).toBeNull()
  })
})

describe('computerKeyIndex', () => {
  it.each([
    ['KeyA', 0],
    ['KeyW', 1],
    ['KeyS', 2],
    ['KeyE', 3],
    ['KeyD', 4],
    ['KeyF', 5],
    ['KeyT', 6],
    ['KeyG', 7],
    ['KeyY', 8],
    ['KeyH', 9],
    ['KeyU', 10],
    ['KeyJ', 11],
    ['KeyK', 12],
    ['KeyO', 13],
    ['KeyL', 14],
    ['KeyP', 15],
    ['Semicolon', 16],
    ['Quote', 17],
  ])('maps %s to key %i', (code, index) => {
    expect(computerKeyIndex(code)).toBe(index)
  })

  it.each(['', 'KeyQ', 'KeyZ', 'Space', 'Enter', 'ArrowLeft', 'Digit1', 'a', 'keyA', ';', "'"])(
    'leaves unmapped code %s unassigned', code => {
      expect(computerKeyIndex(code)).toBeNull()
    },
  )
})
