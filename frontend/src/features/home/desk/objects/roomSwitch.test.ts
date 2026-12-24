import { describe, expect, it } from 'vitest'
import { rememberSwitch, switchedWithRoom } from './roomSwitch'

describe('switchedWithRoom', () => {
  it('is quick for a light that has not changed', () => {
    const memory = rememberSwitch(false, 'day')
    expect(switchedWithRoom(memory, false, 'day')).toBe(false)
  })

  it('follows the room when the time of day turns the light on', () => {
    const memory = rememberSwitch(false, 'day')
    expect(switchedWithRoom(memory, true, 'night')).toBe(true)
    // It keeps the room's pace on the frames that follow, until the next change.
    expect(switchedWithRoom(memory, true, 'night')).toBe(true)
  })

  it('answers the visitor at once, also in the middle of a change with the room', () => {
    const memory = rememberSwitch(true, 'night')
    expect(switchedWithRoom(memory, false, 'day')).toBe(true)
    expect(switchedWithRoom(memory, true, 'day')).toBe(false)
  })

  it('stays quick when the time changes and the light does not', () => {
    const memory = rememberSwitch(false, 'day')
    expect(switchedWithRoom(memory, false, 'dusk')).toBe(false)
    expect(switchedWithRoom(memory, true, 'dusk')).toBe(false)
  })
})
