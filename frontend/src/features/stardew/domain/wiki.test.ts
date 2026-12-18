import { describe, expect, it } from 'vitest'
import type { Bundle, BundleItem, Room } from '../data/catalog'
import type { Festival, Item, Route, Service, Villager } from '../data/wiki'
import type { Task } from '../types'
import {
  addDays,
  birthdaysWithin,
  buildWiki,
  buildWikiIndex,
  bundleNeeds,
  closureException,
  byNextBirthday,
  daysLeftInSeason,
  daysUntil,
  festivalOn,
  itemHasFacts,
  nextFestival,
  onlyOn,
  routeTask,
  routeTree,
  searchWiki,
  seasonOnlyMissing,
  serviceStatus,
  shutOn,
  stepCount,
  stepDepth,
  stripErrandVerb,
  type WikiSource,
} from './wiki'

function service(overrides: Partial<Service> & Pick<Service, 'id' | 'name'>): Service {
  return {
    needs: ['买东西'],
    keeper: null,
    place: '镇上',
    hours: '9:00–17:00',
    closedWeekdays: [],
    openWeekdays: null,
    seasons: null,
    closedDates: [],
    caveats: [],
    offers: [],
    unlock: null,
    wiki: overrides.name,
    ...overrides,
  }
}

function festival(overrides: Partial<Festival> & Pick<Festival, 'id' | 'name' | 'season' | 'day'>): Festival {
  return { lastDay: overrides.day, place: '广场', hours: '9:00–14:00', closesShops: true, summary: '节日', tips: [], wiki: overrides.name, ...overrides }
}

function villager(overrides: Partial<Villager> & Pick<Villager, 'id' | 'name' | 'birthday'>): Villager {
  return { role: '村民', marriageable: false, loves: ['钻石'], likes: [], avoid: [], whereabouts: ['平时在家'], perks: [], wiki: overrides.name, ...overrides }
}

function bundleItem(id: string, name: string, seasons: BundleItem['seasons']): BundleItem {
  return { id, name, quantity: 1, quality: null, seasons, source: '', tips: [] }
}

const springBundle: Bundle = { id: 'spring', name: '春季作物收集包', slots: 2, reward: '', items: [bundleItem('parsnip', '防风草', ['spring']), bundleItem('potato', '土豆', ['spring']), bundleItem('wood', '木材', ['spring', 'summer', 'fall', 'winter'])] }
const fallBundle: Bundle = { id: 'fall', name: '秋季作物收集包', slots: 1, reward: '', items: [bundleItem('parsnip', '防风草', ['spring']), bundleItem('pumpkin', '南瓜', ['fall'])] }
const room: Room = { id: 'pantry', name: '茶水间', reward: '', bundles: [springBundle, fallBundle] }

const pierre = service({ id: 'pierre', name: '皮埃尔的杂货店', needs: ['买种子', '买背包'], keeper: 'pierre', closedWeekdays: [2] })
const cart = service({ id: 'cart', name: '旅行货车', needs: ['买稀有种子'], openWeekdays: [4, 6] })
const night = service({ id: 'night', name: '夜市', needs: ['看潜水艇'], seasons: ['winter'] })
const clinic = service({ id: 'clinic', name: '诊所', needs: ['买能量剂'], closedDates: [{ season: 'summer', day: 1 }] })
const ranch = service({ id: 'ranch', name: '玛妮的牧场', needs: ['买动物', '买干草'], offers: ['鸡、鸭、兔子、牛', '干草，每捆 50g'] })
const egg = festival({ id: 'egg', name: '复活节', season: 'spring', day: 13 })
const market = festival({ id: 'market', name: '夜市节', season: 'winter', day: 15, lastDay: 17, closesShops: false })

const source: WikiSource = {
  services: [pierre, cart, night, clinic, ranch],
  festivals: [egg, market],
  villagers: [
    villager({ id: 'pierre', name: '皮埃尔', birthday: { season: 'spring', day: 26 }, loves: ['炸鱿鱼'] }),
    villager({ id: 'haley', name: '海莉', birthday: { season: 'spring', day: 14 }, loves: ['椰子', '南瓜'], marriageable: true }),
    villager({ id: 'alex', name: '亚历克斯', birthday: { season: 'summer', day: 13 }, loves: ['完美早餐'] }),
  ],
  universalGifts: { loves: ['五彩碎片'], likes: [], hates: [] },
  items: [{ name: '纤维', kind: 'resource', verdict: 'keep', summary: '留着', uses: ['做稻草人', '做草地'], sellPrice: 1, processing: [], wiki: '纤维' } satisfies Item],
  cautions: [],
  routes: [],
  rooms: [room],
  crops: [],
}
const wiki = buildWiki(source)

describe('wiki dates', () => {
  it('counts days to a day of the year, across the year end', () => {
    expect(daysUntil({ season: 'spring', day: 12 }, { season: 'spring', day: 12 })).toBe(0)
    expect(daysUntil({ season: 'spring', day: 12 }, { season: 'summer', day: 13 })).toBe(29)
    expect(daysUntil({ season: 'winter', day: 27 }, { season: 'spring', day: 2 })).toBe(3)
    expect(daysUntil({ season: 'spring', day: 12 }, { season: 'spring', day: 11 })).toBe(111)
    expect(daysLeftInSeason({ season: 'spring', day: 12 })).toBe(16)
    expect(daysLeftInSeason({ season: 'spring', day: 28 })).toBe(0)
    expect(addDays({ year: 1, season: 'winter', day: 27 }, 3)).toEqual({ year: 2, season: 'spring', day: 2 })
  })

  it('knows when a service is closed, away or open', () => {
    // Spring 3 is a Wednesday; every season starts on a Monday.
    expect(serviceStatus(pierre, { season: 'spring', day: 3 })).toBe('closed')
    expect(serviceStatus(pierre, { season: 'spring', day: 4 })).toBe('open')
    expect(serviceStatus(cart, { season: 'spring', day: 5 })).toBe('open')
    expect(serviceStatus(cart, { season: 'spring', day: 6 })).toBe('away')
    expect(serviceStatus(night, { season: 'fall', day: 15 })).toBe('away')
    expect(serviceStatus(night, { season: 'winter', day: 15 })).toBe('open')
    expect(serviceStatus(clinic, { season: 'summer', day: 1 })).toBe('closed')
    expect(serviceStatus(clinic, { season: 'spring', day: 1 })).toBe('open')
  })

  it('lists what is shut today and tomorrow, across the end of a season and a year', () => {
    expect(shutOn(wiki, { season: 'spring', day: 10 })).toEqual({ festival: null, services: [pierre] })
    // Tomorrow from spring 28 is summer 1, the clinic's day off.
    const springEnd = { year: 1, season: 'spring', day: 28 } as const
    expect(shutOn(wiki, addDays(springEnd, 1)).services).toEqual([clinic])
    // Winter 28 rolls into spring 1 of the next year, a Monday.
    expect(shutOn(wiki, addDays({ year: 1, season: 'winter', day: 28 }, 1))).toEqual({ festival: null, services: [] })
    // A festival that shuts the shops is said instead of the list.
    expect(shutOn(wiki, { season: 'spring', day: 13 }).festival).toBe(egg)
    // Away is not closed: the cart on a Monday is not "shut today".
    expect(shutOn(wiki, { season: 'spring', day: 1 }).services).toEqual([])
  })

  it('picks out a first caveat that is an exception to the closure', () => {
    expect(closureException(service({ id: 'fish', name: '鱼店', caveats: ['周六休息，下雨的周六照常开。', '别的'] }))).toBe('周六休息，下雨的周六照常开。')
    expect(closureException(service({ id: 'a', name: 'a', caveats: ['周二健身课，照常营业到中午。'] }))).toBe('周二健身课，照常营业到中午。')
    expect(closureException(service({ id: 'b', name: 'b', caveats: ['每周三休息。', '下雨天照常开。'] }))).toBeNull()
    expect(closureException(pierre)).toBeNull()
  })

  it('finds services that are here only on some weekdays', () => {
    expect(onlyOn(wiki.services, { season: 'spring', day: 5 })).toEqual([cart])
    expect(onlyOn(wiki.services, { season: 'spring', day: 4 })).toEqual([])
  })

  it('counts each day of a multi-day festival as the festival', () => {
    expect(festivalOn(wiki.festivals, { season: 'winter', day: 16 })).toBe(market)
    expect(festivalOn(wiki.festivals, { season: 'winter', day: 18 })).toBeUndefined()
    expect(nextFestival(wiki.festivals, { year: 1, season: 'winter', day: 17 }, 7)).toEqual({ entry: market, inDays: 0 })
    expect(nextFestival(wiki.festivals, { year: 1, season: 'winter', day: 10 }, 7)).toEqual({ entry: market, inDays: 5 })
    expect(nextFestival(wiki.festivals, { year: 1, season: 'spring', day: 12 }, 7)).toEqual({ entry: egg, inDays: 1 })
    expect(nextFestival(wiki.festivals, { year: 1, season: 'spring', day: 14 }, 7)).toBeNull()
  })

  it('orders birthdays by how soon they come, wrapping round the year', () => {
    const today = { season: 'spring', day: 12 } as const
    expect(byNextBirthday(wiki.villagers, today).map(({ entry, inDays }) => [entry.id, inDays])).toEqual([
      ['haley', 2],
      ['pierre', 14],
      ['alex', 29],
    ])
    expect(birthdaysWithin(wiki.villagers, today, 3).map(({ entry }) => entry.id)).toEqual(['haley'])
    expect(byNextBirthday(wiki.villagers, { season: 'summer', day: 14 }).map(({ entry, inDays }) => [entry.id, inDays])).toEqual([
      ['haley', 84],
      ['pierre', 96],
      ['alex', 111],
    ])
  })
})

describe('wiki bundles and items', () => {
  it('lists season-only items still wanted, skipping complete bundles', () => {
    expect(seasonOnlyMissing([room], new Set(), 'spring')).toEqual(['防风草', '土豆'])
    expect(seasonOnlyMissing([room], new Set(['pantry/spring/parsnip']), 'spring')).toEqual(['土豆', '防风草'])
    // Both bundles complete: nothing is wanted any more.
    const done = new Set(['pantry/spring/parsnip', 'pantry/spring/wood', 'pantry/fall/pumpkin'])
    expect(seasonOnlyMissing([room], done, 'spring')).toEqual([])
    expect(seasonOnlyMissing([room], new Set(), 'fall')).toEqual(['南瓜'])
  })

  it('says which bundle slots take an item and whether they still need it', () => {
    const needs = bundleNeeds([room], '防风草', new Set(['pantry/spring/parsnip', 'pantry/spring/potato']))
    expect(needs.map((need) => [need.bundle.name, need.state])).toEqual([
      ['春季作物收集包', 'collected'],
      ['秋季作物收集包', 'needed'],
    ])
    expect(bundleNeeds([room], '防风草', new Set(['pantry/fall/pumpkin']))[1].state).toBe('spare')
    expect(bundleNeeds([room], '防风', new Set())).toEqual([])
  })

  it('knows when an item detail would say more than the wiki link', () => {
    expect(itemHasFacts(wiki, '纤维')).toBe(true)
    expect(itemHasFacts(wiki, '南瓜')).toBe(true)
    expect(itemHasFacts(wiki, '五彩碎片')).toBe(true)
    // Loved by Pierre alone: from Pierre's own list there is nothing more to see.
    expect(itemHasFacts(wiki, '炸鱿鱼')).toBe(true)
    expect(itemHasFacts(wiki, '炸鱿鱼', 'pierre')).toBe(false)
    expect(itemHasFacts(wiki, '不存在的东西')).toBe(false)
  })

  it('knows every item name once: curated, bundles, crops and loved gifts', () => {
    expect(wiki.itemNames).toEqual(['纤维', '防风草', '土豆', '木材', '南瓜', '五彩碎片', '炸鱿鱼', '椰子', '完美早餐'])
  })
})

describe('routes as task trees', () => {
  const route: Route = {
    id: 'starfruit',
    title: '种杨桃',
    kind: 'money',
    stage: 'mid',
    summary: '',
    income: '每株约 750g',
    requires: [],
    caveats: [],
    steps: [{ title: '修好巴士', steps: [{ title: '完成金库收集包' }] }, { title: '买杨桃种子' }],
    related: [],
    wiki: null,
  }

  it('turns the steps into the request body, in order', () => {
    expect(routeTree(route)).toEqual({
      title: '种杨桃',
      children: [
        { title: '修好巴士', children: [{ title: '完成金库收集包', children: [] }] },
        { title: '买杨桃种子', children: [] },
      ],
    })
    expect(stepDepth(route.steps)).toBe(2)
    expect(stepCount(route.steps)).toBe(3)
  })

  it('finds an unfinished root task made from the route', () => {
    const task = (id: number, title: string, parentId: number | null = null, done = false): Task => ({ id, parentId, title, done, assignee: 0 })
    expect(routeTask(route, [task(1, '种杨桃', 5)])).toBeUndefined()
    expect(routeTask(route, [task(1, '种杨桃', null, true)])).toBeUndefined()
    expect(routeTask(route, [task(1, '酿酒'), task(2, ' 种杨桃 ')])?.id).toBe(2)
  })
})

describe('wiki search', () => {
  const index = buildWikiIndex(wiki)

  it('groups hits by kind: items, villagers, shops, festivals', () => {
    const result = searchWiki(index, '皮埃尔')
    expect(result.groups.map((group) => group.kind)).toEqual(['villager', 'service'])
    expect(result.groups[0].hits[0]).toMatchObject({ entry: { id: 'pierre', name: '皮埃尔' }, highlight: [0, 1, 2] })
    expect(searchWiki(index, '复活').groups).toEqual([{ kind: 'festival', hits: [expect.objectContaining({ highlight: [0, 1] })] }])
  })

  it('finds a service by what it is for, without marking its name', () => {
    const result = searchWiki(index, '种子')
    expect(result.groups.map((group) => group.kind)).toEqual(['service'])
    expect(result.groups[0].hits.map((hit) => [hit.entry.id, hit.highlight])).toEqual([
      ['pierre', []],
      ['cart', []],
    ])
  })

  it('matches pinyin and initials where the data has them', () => {
    expect(searchWiki(index, 'ng').groups[0].hits.map((hit) => hit.entry.name)).toContain('南瓜')
    expect(searchWiki(index, 'nangua').groups[0].hits[0].entry.name).toBe('南瓜')
  })

  it('finds entries by their descriptions after the name matches', () => {
    // 稻草人 is no name, but fibre is what scarecrows are made of.
    expect(searchWiki(index, '稻草人').groups).toEqual([{ kind: 'item', hits: [expect.objectContaining({ entry: expect.objectContaining({ name: '纤维' }), highlight: [], phrase: '做稻草人' })] }])
    // "买鸡" is an errand: the verb comes off and the ranch's offers mention chickens.
    expect(searchWiki(index, '买鸡').groups).toEqual([{ kind: 'service', hits: [expect.objectContaining({ entry: expect.objectContaining({ id: 'ranch' }), phrase: '鸡、鸭、兔子、牛' })] }])
    // A name match ranks ahead of a description match of the same kind.
    const hay = searchWiki(index, '干草').groups[0].hits
    expect(hay.map((hit) => [hit.entry.id, hit.phrase])).toEqual([['ranch', undefined]])
    // One character is too little to search descriptions with.
    expect(searchWiki(index, '鸡').groups).toEqual([])
    expect(stripErrandVerb('哪里买鸡')).toBe('鸡')
    expect(stripErrandVerb('买')).toBeNull()
    expect(stripErrandVerb('鸡蛋')).toBeNull()
  })

  it('suggests names sharing two characters when nothing matches', () => {
    const result = searchWiki(index, '杂货铺子')
    expect(result.groups).toEqual([])
    expect(result.suggestions.map((entry) => entry.name)).toEqual(['皮埃尔的杂货店'])
    expect(searchWiki(index, '杂志').suggestions).toEqual([])
    expect(searchWiki(index, '').groups).toEqual([])
  })
})
