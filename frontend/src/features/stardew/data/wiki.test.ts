import { describe, expect, it } from 'vitest'
import { searchableNames, stepCount, stepDepth } from '../domain/wiki'
import { hasPinyin, toMatchable } from '../domain/search'
import { cautions, festivals, items, routes, services, villagers } from './wiki'
import { wiki } from './wikiIndex'

/* Checks on the real reference files; they hold for empty files and for full ones. */

function duplicates(values: readonly string[]): string[] {
  return values.filter((value, index) => values.indexOf(value) !== index)
}

describe('wiki reference data', () => {
  it('has unique ids and names', () => {
    expect(duplicates(services.map((service) => service.id))).toEqual([])
    expect(duplicates(festivals.map((festival) => festival.id))).toEqual([])
    expect(duplicates(villagers.map((villager) => villager.id))).toEqual([])
    expect(duplicates(villagers.map((villager) => villager.name))).toEqual([])
    expect(duplicates(items.map((item) => item.name))).toEqual([])
    expect(duplicates(cautions.map((caution) => caution.id))).toEqual([])
    expect(duplicates(routes.map((route) => route.id))).toEqual([])
    expect(duplicates(routes.map((route) => route.title))).toEqual([])
  })

  it('names keepers that are villagers', () => {
    if (villagers.length === 0) return
    const ids = new Set(villagers.map((villager) => villager.id))
    for (const service of services) {
      if (service.keeper !== null) expect(ids.has(service.keeper), `${service.id} keeper ${service.keeper}`).toBe(true)
    }
  })

  it('keeps weekdays and festival days consistent', () => {
    for (const service of services) {
      expect(duplicates(service.closedWeekdays.map(String)), service.id).toEqual([])
      if (service.openWeekdays) {
        expect(service.openWeekdays.length, service.id).toBeGreaterThan(0)
        expect(duplicates(service.openWeekdays.map(String)), service.id).toEqual([])
        expect(service.openWeekdays.filter((day) => service.closedWeekdays.includes(day)), service.id).toEqual([])
      }
    }
    for (const festival of festivals) expect(festival.lastDay, festival.id).toBeGreaterThanOrEqual(festival.day)
  })

  it('keeps routes small enough to become task trees', () => {
    for (const route of routes) {
      expect(stepDepth(route.steps), route.id).toBeLessThanOrEqual(3)
      expect(stepCount(route.steps), route.id).toBeLessThanOrEqual(20)
    }
  })

  it('has pinyin for every searchable name (run `pnpm stardew:pinyin` after changing the data)', () => {
    const missing = searchableNames(wiki).filter((name) => !hasPinyin(name))
    expect(missing).toEqual([])
    for (const name of searchableNames(wiki)) expect(toMatchable(name).pinyin, name).toHaveLength(Array.from(name).length)
  })
})
