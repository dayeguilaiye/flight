import { describe, expect, it } from 'vitest'
import { countVisit, FIRST_LEAVES, leavesForVisits, MAX_LEAVES } from './growth'

class MemoryStorage {
  private readonly values = new Map<string, string>()
  getItem(key: string) {
    return this.values.get(key) ?? null
  }
  setItem(key: string, value: string) {
    this.values.set(key, value)
  }
}

const stores = () => ({ local: new MemoryStorage() as unknown as Storage, session: new MemoryStorage() as unknown as Storage })

describe('the plant', () => {
  it('grows one leaf per visit, up to a full rosette', () => {
    expect(leavesForVisits(1)).toBe(FIRST_LEAVES + 1)
    expect(leavesForVisits(5)).toBe(FIRST_LEAVES + 5)
    expect(leavesForVisits(500)).toBe(MAX_LEAVES)
  })

  it('counts a visit once per browser session', () => {
    const storage = stores()

    expect(countVisit(storage)).toEqual({ visits: 1, isNew: true })
    expect(countVisit(storage)).toEqual({ visits: 1, isNew: false })

    // A new session on another day.
    const nextDay = { local: storage.local, session: stores().session }
    expect(countVisit(nextDay)).toEqual({ visits: 2, isNew: true })
  })

  it('treats a missing or unreadable count as the first visit', () => {
    const storage = stores()
    storage.local.setItem('flight.plant.visits', 'lots')

    expect(countVisit(storage)).toEqual({ visits: 1, isNew: true })
    expect(countVisit(null)).toEqual({ visits: 1, isNew: true })
  })
})
