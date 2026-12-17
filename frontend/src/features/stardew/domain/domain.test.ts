import { describe, expect, it } from 'vitest'
import { crops, itemKey, rooms, type Crop } from '../data/catalog'
import { availabilityIn, bundleProgress, overallProgress } from './bundles'
import { nextDay, previousDay, weekdayOf } from './calendar'
import { bestPurchase, cropOutlook, seasonOutlooks, type PlannerOptions } from './planner'
import { buildTaskTree, childProgress, involves } from './tasks'

function crop(id: string): Crop {
  const found = crops.find((candidate) => candidate.id === id)
  if (!found) throw new Error(`crop ${id} is missing`)
  return found
}

const spring1: PlannerOptions = { season: 'spring', day: 1, year: 1, oasis: false, cart: false }

describe('catalog', () => {
  it('holds the standard community center bundles', () => {
    expect(rooms.map((room) => room.id)).toEqual(['crafts-room', 'pantry', 'fish-tank', 'boiler-room', 'bulletin-board', 'vault', 'abandoned-jojamart'])
    expect(rooms.flatMap((room) => room.bundles)).toHaveLength(31)
    const keys = rooms.flatMap((room) => room.bundles.flatMap((bundle) => bundle.items.map((item) => itemKey(room, bundle, item))))
    expect(keys).toHaveLength(135)
    expect(new Set(keys).size).toBe(keys.length)
    for (const key of keys) expect(key).toMatch(/^[a-z0-9]+(?:-[a-z0-9]+)*(?:\/[a-z0-9]+(?:-[a-z0-9]+)*){2}$/)
    for (const bundle of rooms.flatMap((room) => room.bundles)) expect(bundle.slots).toBeLessThanOrEqual(bundle.items.length)
  })

  it('keeps crop seasons contiguous and in calendar order', () => {
    const order = ['spring', 'summer', 'fall', 'winter']
    for (const entry of crops) {
      const indexes = entry.seasons.map((season) => order.indexOf(season))
      indexes.forEach((value, position) => expect(value).toBe(indexes[0] + position))
    }
  })
})

describe('calendar', () => {
  it('rolls days over seasons and years', () => {
    expect(nextDay({ year: 1, season: 'spring', day: 13 })).toEqual({ year: 1, season: 'spring', day: 14 })
    expect(nextDay({ year: 1, season: 'spring', day: 28 })).toEqual({ year: 1, season: 'summer', day: 1 })
    expect(nextDay({ year: 1, season: 'winter', day: 28 })).toEqual({ year: 2, season: 'spring', day: 1 })
    expect(previousDay({ year: 2, season: 'spring', day: 1 })).toEqual({ year: 1, season: 'winter', day: 28 })
    expect(previousDay({ year: 1, season: 'spring', day: 1 })).toEqual({ year: 1, season: 'spring', day: 1 })
  })

  it('starts every season on a Monday', () => {
    expect([1, 7, 8, 28].map(weekdayOf)).toEqual([0, 6, 0, 6])
  })
})

describe('bundle availability', () => {
  it('classifies an item against the viewed season', () => {
    expect(availabilityIn({ seasons: ['spring'] }, 'spring')).toBe('only')
    expect(availabilityIn({ seasons: ['spring', 'fall'] }, 'spring')).toBe('limited')
    expect(availabilityIn({ seasons: ['spring', 'summer', 'fall', 'winter'] }, 'spring')).toBe('any')
    expect(availabilityIn({ seasons: ['spring', 'fall'] }, 'summer')).toBe('unavailable')
  })

  it('completes a bundle once enough of its options are collected', () => {
    const room = rooms[0]
    const exotic = room.bundles.find((bundle) => bundle.id === 'exotic-foraging')
    if (!exotic) throw new Error('exotic foraging bundle is missing')
    const five = new Set(exotic.items.slice(0, 5).map((item) => itemKey(room, exotic, item)))
    const four = new Set([...five].slice(0, 4))
    expect(bundleProgress(room, exotic, four)).toEqual({ collected: 4, slots: 5, complete: false })
    expect(bundleProgress(room, exotic, five)).toEqual({ collected: 5, slots: 5, complete: true })
    const all = new Set(exotic.items.map((item) => itemKey(room, exotic, item)))
    expect(bundleProgress(room, exotic, all).collected).toBe(5)
    expect(overallProgress(rooms, five)).toEqual({ complete: 1, total: 31 })
  })
})

describe('task tree', () => {
  it('nests subtasks under their parents in creation order', () => {
    const tree = buildTaskTree([
      { id: 1, parentId: null, title: '酿酒', done: false, assignee: 0 },
      { id: 2, parentId: 1, title: '做酒桶', done: true, assignee: 0 },
      { id: 3, parentId: 2, title: '砍树', done: true, assignee: 0 },
      { id: 4, parentId: 1, title: '种啤酒花', done: false, assignee: 0 },
      { id: 5, parentId: 99, title: '孤儿', done: false, assignee: 0 },
    ])
    expect(tree.map((node) => node.title)).toEqual(['酿酒', '孤儿'])
    expect(tree[0].children.map((node) => node.title)).toEqual(['做酒桶', '种啤酒花'])
    expect(tree[0].children[0].children[0].title).toBe('砍树')
    expect(childProgress(tree[0])).toEqual({ done: 1, total: 2 })
  })
})

describe('task owners', () => {
  const tree = buildTaskTree([
    { id: 1, parentId: null, title: '酿酒', done: false, assignee: 2 },
    { id: 2, parentId: 1, title: '做酒桶', done: false, assignee: 0 },
    { id: 3, parentId: 2, title: '砍树', done: false, assignee: 4 },
    { id: 4, parentId: 2, title: '炼铜锭', done: false, assignee: 0 },
    { id: 5, parentId: null, title: '修桥', done: false, assignee: 0 },
  ])
  const [wine, bridge] = tree
  const keg = wine.children[0]

  it('gives an unassigned subtask to whoever the task above belongs to', () => {
    expect([wine.owner, keg.owner, keg.children[0].owner, keg.children[1].owner, bridge.owner]).toEqual([2, 2, 4, 2, 0])
  })

  it('finds the tasks a player has a part in', () => {
    // Player 4 only has a subtask, but the tasks above it lead there.
    expect([involves(wine, 4), involves(keg, 4), involves(keg.children[1], 4)]).toEqual([true, true, false])
    expect([involves(wine, 2), involves(bridge, 2), involves(wine, 1)]).toEqual([true, false, false])
  })
})

describe('crop planner', () => {
  it('replants single-harvest crops until the season ends', () => {
    // Parsnip: 4 days, 20g seed, 35g crop. Planted on day 1 it is harvested on days 5, 9 … 25.
    expect(cropOutlook(crop('parsnip'), spring1)).toMatchObject({ harvests: 6, plantings: 6, revenue: 210, seedCost: 120, net: 90 })
    expect(cropOutlook(crop('parsnip'), { ...spring1, day: 24 })).toMatchObject({ harvests: 1, net: 15 })
    expect(cropOutlook(crop('parsnip'), { ...spring1, day: 25 })).toMatchObject({ harvests: 0, net: 0 })
    // Cauliflower takes 12 days: day 16 is the last chance.
    expect(cropOutlook(crop('cauliflower'), { ...spring1, day: 16 })?.harvests).toBe(1)
    expect(cropOutlook(crop('cauliflower'), { ...spring1, day: 17 })?.harvests).toBe(0)
  })

  it('keeps regrowing crops and buys their seed once', () => {
    // Green bean: 10 days then every 3; planted day 1 → days 11, 14 … 26.
    expect(cropOutlook(crop('green-bean'), spring1)).toMatchObject({ harvests: 6, plantings: 1, seedCost: 60, net: 180 })
  })

  it('lets multi-season crops run into the next season', () => {
    // Corn: 14 days then every 4, summer and fall. Summer 1 → day 15, then 19 … 55.
    expect(cropOutlook(crop('corn'), { ...spring1, season: 'summer' })).toMatchObject({ harvests: 11, lastSeason: 'fall' })
    expect(cropOutlook(crop('corn'), { ...spring1, season: 'fall' })).toMatchObject({ harvests: 4, lastSeason: 'fall' })
    expect(cropOutlook(crop('corn'), spring1)).toBeNull()
  })

  it('knows when a seed can be bought', () => {
    const strawberry = crop('strawberry')
    // Sold on day 13 only: 8 days then every 4 → days 21 and 25.
    expect(cropOutlook(strawberry, { ...spring1, day: 5 })).toMatchObject({ status: 'later', plantDay: 13, harvests: 2 })
    expect(cropOutlook(strawberry, { ...spring1, day: 13 })).toMatchObject({ status: 'buyable', harvests: 2 })
    expect(cropOutlook(strawberry, { ...spring1, day: 14 })).toMatchObject({ status: 'missed', plantDay: 14 })
    expect(cropOutlook(crop('garlic'), spring1)?.status).toBe('nextYear')
    expect(cropOutlook(crop('garlic'), { ...spring1, year: 2 })?.status).toBe('buyable')
    expect(cropOutlook(crop('rhubarb'), spring1)?.status).toBe('shopOff')
    expect(cropOutlook(crop('rhubarb'), { ...spring1, oasis: true })?.status).toBe('buyable')
    expect(cropOutlook(crop('carrot'), spring1)?.status).toBe('noShop')
  })

  it('sorts a season by profit per tile', () => {
    const outlooks = seasonOutlooks(crops, spring1)
    expect(outlooks.every((outlook) => outlook.crop.seasons.includes('spring'))).toBe(true)
    for (let index = 1; index < outlooks.length; index += 1) expect(outlooks[index - 1].net).toBeGreaterThanOrEqual(outlooks[index].net)
  })

  it('finds the most profitable purchase within gold and tiles', () => {
    const make = (id: string, seedPrice: number, net: number) => ({
      crop: { ...crop('parsnip'), id, seedPrice },
      status: 'buyable' as const,
      plantDay: 1,
      lastSeason: 'spring' as const,
      harvests: 1,
      plantings: 1,
      revenue: net + seedPrice,
      seedCost: seedPrice,
      net,
    })
    const pricey = make('pricey', 100, 300)
    const cheap = make('cheap', 20, 100)

    // Gold is the only limit: the better return per gold wins.
    expect(bestPurchase([pricey, cheap], 1000, 100)).toMatchObject({ net: 5000, cost: 1000, tiles: 50 })
    // Tiles are the only limit: the better return per tile wins.
    expect(bestPurchase([pricey, cheap], 100000, 20)).toMatchObject({ net: 6000, tiles: 20 })
    // Both limits bind: mixing beats either crop alone (2000 and 3000).
    const mixed = bestPurchase([pricey, cheap], 1000, 20)
    expect(mixed).toMatchObject({ net: 3400, tiles: 20 })
    expect(mixed.cost).toBeLessThanOrEqual(1000)
    expect(mixed.lines.map((line) => line.crop.id).sort()).toEqual(['cheap', 'pricey'])
    // Nothing affordable, nothing bought.
    expect(bestPurchase([pricey, cheap], 10, 20)).toEqual({ lines: [], cost: 0, net: 0, tiles: 0 })
    expect(bestPurchase([{ ...pricey, status: 'nextYear' }], 1000, 20).lines).toEqual([])
  })
})
