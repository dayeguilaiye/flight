// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { hasTraveled, rememberTravel, returnTrip } from './departureMemory'

afterEach(() => {
  window.localStorage.clear()
  vi.restoreAllMocks()
  returnTrip.clear()
})

describe('travel memory', () => {
  it('knows a visitor has taken the trip once it has happened', () => {
    expect(hasTraveled()).toBe(false)
    rememberTravel()
    expect(hasTraveled()).toBe(true)
  })

  it('treats every trip as the first without storage', () => {
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('blocked')
    })
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('blocked')
    })
    expect(() => rememberTravel()).not.toThrow()
    expect(hasTraveled()).toBe(false)
  })
})

describe('returnTrip', () => {
  it('holds the work the visitor left for until the desk has used it', () => {
    expect(returnTrip.peek()).toBeNull()
    returnTrip.set('music-theory')
    expect(returnTrip.peek()).toBe('music-theory')
    expect(returnTrip.peek()).toBe('music-theory')
    returnTrip.clear()
    expect(returnTrip.peek()).toBeNull()
  })
})
