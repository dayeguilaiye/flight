import { describe, expect, it } from 'vitest'
import { daysBetween, entryStart, minutesOf } from '../domain/schedule'
import { trips } from './trips'

const clockTime = /^([01]\d|2[0-3]):[0-5]\d$/

describe.each(trips)('trip data: $id', (trip) => {
  const entries = trip.days.flatMap((day) => day.entries)

  it('has unique ids', () => {
    const ids = [
      ...entries.flatMap((entry) => (entry.kind === 'free' ? [entry.id, ...entry.items.map((item) => item.id)] : [entry.id])),
      ...[trip.bookings, trip.onSite, trip.confirm, trip.packing].flat().map((item) => item.id),
    ]
    expect(ids.filter((id, index) => ids.indexOf(id) !== index)).toEqual([])
  })

  it('writes every time as HH:MM', () => {
    const times = entries.flatMap((entry) =>
      entry.kind === 'free' ? [entry.start, entry.end] : [entry.time, ...(entry.until ? [entry.until] : []), ...(entry.alternatives ?? [])])
    expect(times.filter((time) => !clockTime.test(time))).toEqual([])
  })

  it('runs forward in time', () => {
    trip.days.slice(1).forEach((day, index) => expect(daysBetween(trip.days[index].date, day.date)).toBeGreaterThan(0))
    for (const day of trip.days) {
      const starts = day.entries.map(entryStart)
      expect(starts).toEqual([...starts].sort((a, b) => a - b))
    }
    for (const entry of entries) {
      if (entry.kind === 'free') expect(minutesOf(entry.end)).toBeGreaterThan(minutesOf(entry.start))
    }
  })

  describe.each(trip.days.flatMap((day) => (day.map ? [{ date: day.date, day, map: day.map }] : [])))('map of $date', ({ day, map }) => {
    const views = [map.whole, ...(map.close ? [map.close] : [])]

    it('points only at entries of its day', () => {
      const ids = day.entries.flatMap((entry) => (entry.kind === 'free' ? [entry.id, ...entry.items.map((item) => item.id)] : [entry.id]))
      const linked = views.flatMap((view) => view.points.flatMap((point) => point.entry ?? []))
      expect(linked.filter((id) => !ids.includes(id))).toEqual([])
    })

    it('has unique point ids in a view, and legs only between them', () => {
      for (const view of views) {
        const ids = view.points.map((point) => point.id)
        expect(ids.filter((id, index) => ids.indexOf(id) !== index)).toEqual([])
        expect(view.legs.flatMap((leg) => [leg.from, leg.to]).filter((id) => !ids.includes(id))).toEqual([])
      }
    })

    it('keeps every point inside its bounds', () => {
      for (const { bounds: [west, south, east, north], points } of views) {
        const outside = points.filter(({ at: [lon, lat] }) => lon < west || lon > east || lat < south || lat > north)
        expect(outside.map((point) => point.id)).toEqual([])
      }
    })

    it('opens the close-up from an area point', () => {
      if (map.close) expect(map.whole.points.find((point) => point.id === map.close?.area)?.kind).toBe('area')
    })
  })
})
