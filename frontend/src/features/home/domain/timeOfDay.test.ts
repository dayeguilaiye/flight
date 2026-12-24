import { describe, expect, it } from 'vitest'
import { parseStoredTime, parseTimeOverride, timeOfDay } from './timeOfDay'

describe('timeOfDay', () => {
  it.each([
    { time: '05:59', hour: 5, minute: 59, expected: 'night' },
    { time: '06:00', hour: 6, minute: 0, expected: 'day' },
    { time: '16:29', hour: 16, minute: 29, expected: 'day' },
    { time: '16:30', hour: 16, minute: 30, expected: 'dusk' },
    { time: '18:59', hour: 18, minute: 59, expected: 'dusk' },
    { time: '19:00', hour: 19, minute: 0, expected: 'night' },
    { time: '23:30', hour: 23, minute: 30, expected: 'night' },
  ])('uses $expected at $time local time', ({ hour, minute, expected }) => {
    expect(timeOfDay(new Date(2026, 10, 27, hour, minute))).toBe(expected)
  })
})

describe('parseTimeOverride', () => {
  it.each(['day', 'dusk', 'night'])('accepts %s', (value) => {
    expect(parseTimeOverride(value)).toBe(value)
  })

  it.each([null, '', 'morning', 'Night', ' night '])('ignores %s', (value) => {
    expect(parseTimeOverride(value)).toBeNull()
  })
})

describe('parseStoredTime', () => {
  it.each(['day', 'dusk', 'night'])('restores %s', (value) => {
    expect(parseStoredTime(value)).toBe(value)
  })

  it.each([null, '', 'noon', 'auto'])('follows the clock for %s', (value) => {
    expect(parseStoredTime(value)).toBe('auto')
  })
})
