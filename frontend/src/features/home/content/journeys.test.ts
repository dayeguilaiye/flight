import { describe, expect, it } from 'vitest'
import { journeys } from './journeys'

describe('journeys', () => {
  it('lists the newest first', () => {
    const dates = journeys.map((journey) => journey.departsOn)

    expect(dates).toEqual([...dates].sort().reverse())
  })

  it.each(journeys)('gives the journey of $departsOn real places and a date', ({ from, to, departsOn }) => {
    for (const { code, at } of [from, to]) {
      expect(code).toMatch(/^[A-Z]{3}$/)
      expect(Math.abs(at[0])).toBeLessThanOrEqual(180)
      expect(Math.abs(at[1])).toBeLessThanOrEqual(90)
    }
    expect(departsOn).toMatch(/^\d{4}-\d{2}-\d{2}$/)
    expect(Number.isNaN(Date.parse(departsOn))).toBe(false)
  })
})
