import { describe, expect, it } from 'vitest'
import { parseLook } from './look'

describe('parseLook', () => {
  it.each(['notebook', 'keyboard', 'console', 'crate', 'globe'])('accepts %s as a close-up', (id) => {
    expect(parseLook(id)).toBe(id)
  })

  it.each([null, 'mug', 'Keyboard'])('uses the overview for %s', (value) => {
    expect(parseLook(value)).toBeNull()
  })
})
