import { describe, expect, it } from 'vitest'
import type { Day, Stop, Tier, Trip } from '../types'
import { clockIn, dayProgress, daysBetween, entryStart, minutesOf, nextFixed, parseClock, splitMinutes, tripPhase, type Clock } from './schedule'

const stop = (id: string, tier: Tier, time: string): Stop => ({ kind: 'stop', id, tier, time, title: id })
const day = (date: string, entries: Day['entries']): Day => ({ date, title: date, walk: '', weather: { sky: 'sun', low: 0, high: 1, text: '' }, entries })

const dayOne = day('2026-12-31', [
  stop('out', 'fixed', '08:45'),
  stop('hotel', 'planned', '12:30'),
  { kind: 'free', id: 'stroll', start: '14:00', end: '18:00', title: 'stroll', items: [] },
])
const dayTwo = day('2027-01-01', [stop('up', 'planned', '07:30'), stop('ferry', 'fixed', '09:45'), stop('home', 'fixed', '16:40')])
const trip: Trip = {
  id: 'test', city: 'Test', summary: '', timeZone: 'Asia/Shanghai', adcode: '0', motif: 'sea', weatherAsOf: '2026-12-30',
  days: [dayOne, dayTwo], bookings: [], onSite: [], confirm: [], packing: [],
}
const at = (date: string, time: string): Clock => ({ date, minutes: minutesOf(time) })

describe('clock', () => {
  it('reads the wall clock of the trip zone, across midnight', () => {
    expect(clockIn('Asia/Shanghai', new Date('2026-12-25T16:05:00Z'))).toEqual({ date: '2026-12-26', minutes: 5 })
    expect(clockIn('America/New_York', new Date('2026-12-25T04:30:00Z'))).toEqual({ date: '2026-12-24', minutes: 23 * 60 + 30 })
  })

  it('parses the preview parameter and refuses anything else', () => {
    expect(parseClock('2026-12-26T10:30')).toEqual({ date: '2026-12-26', minutes: 630 })
    for (const text of [null, '', '2026-12-26', '2026-12-26T24:00', '2026-13-01T10:00', '2026-12-26T10:30:00']) {
      expect(parseClock(text)).toBeUndefined()
    }
  })

  it('measures times and dates', () => {
    expect(minutesOf('09:45')).toBe(585)
    expect(dayOne.entries.map(entryStart)).toEqual([525, 750, 840])
    expect(daysBetween('2026-12-31', '2027-01-01')).toBe(1)
    expect(daysBetween('2027-01-01', '2026-12-25')).toBe(-7)
  })

  it('splits a countdown', () => {
    expect(splitMinutes(2 * 1440 + 3 * 60 + 4)).toEqual({ days: 2, hours: 3, minutes: 4 })
    expect(splitMinutes(59)).toEqual({ days: 0, hours: 0, minutes: 59 })
  })
})

describe('dayProgress', () => {
  it('has nothing current before the first entry', () => {
    expect(dayProgress(dayOne, at('2026-12-31', '08:44'))).toEqual({ when: 'today', currentId: undefined, pastIds: new Set() })
  })

  it('makes an entry current from the minute it starts', () => {
    expect(dayProgress(dayOne, at('2026-12-31', '12:30'))).toEqual({ when: 'today', currentId: 'hotel', pastIds: new Set(['out']) })
  })

  it('treats other days as wholly past or future', () => {
    expect(dayProgress(dayOne, at('2027-01-01', '00:10'))).toEqual({ when: 'past', pastIds: new Set(['out', 'hotel', 'stroll']) })
    expect(dayProgress(dayTwo, at('2026-12-31', '23:00'))).toEqual({ when: 'future', pastIds: new Set() })
  })
})

describe('nextFixed', () => {
  it('looks across days', () => {
    const next = nextFixed(trip, at('2026-12-31', '23:45'))
    expect(next?.stop.id).toBe('ferry')
    expect(next?.day).toBe(dayTwo)
    expect(next?.minutesAway).toBe(600)
  })

  it('moves on once a stop has started, and ends after the last one', () => {
    expect(nextFixed(trip, at('2026-12-31', '08:44'))?.stop.id).toBe('out')
    expect(nextFixed(trip, at('2026-12-31', '08:45'))?.stop.id).toBe('ferry')
    expect(nextFixed(trip, at('2027-01-01', '16:40'))).toBeUndefined()
  })
})

describe('tripPhase', () => {
  it('counts down to the first entry', () => {
    expect(tripPhase(trip, at('2026-12-29', '10:00'))).toEqual({ kind: 'upcoming', days: 2 })
    expect(tripPhase(trip, at('2026-12-31', '06:00'))).toEqual({ kind: 'upcoming', days: 0 })
  })

  it('stays ongoing until the last day ends', () => {
    expect(tripPhase(trip, at('2026-12-31', '08:45'))).toEqual({ kind: 'ongoing', day: 1 })
    expect(tripPhase(trip, at('2027-01-01', '00:00'))).toEqual({ kind: 'ongoing', day: 2 })
    expect(tripPhase(trip, at('2027-01-01', '20:00'))).toEqual({ kind: 'ongoing', day: 2 })
    expect(tripPhase(trip, at('2027-01-02', '00:00'))).toEqual({ kind: 'over' })
  })
})
