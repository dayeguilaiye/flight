import { itemKey, type Bundle, type BundleItem, type Crop, type Room } from '../data/catalog'
import type { Caution, Festival, Item, Route, RouteStep, Service, Verdict, Villager } from '../data/wiki'
import { seasons, type GameDate, type Season, type Task } from '../types'
import { availabilityIn, bundleProgress, isGoldPayment } from './bundles'
import { daysPerSeason, nextDay, weekdayOf } from './calendar'
import { matchName, normalizeQuery, readQuery, sharedCharacters, suggestionOverlap, toMatchable, type Matchable } from './search'

/*
 * The quick-reference tab's rules: what is open, who has a birthday, what an
 * item is good for, and how a route becomes a task tree. Everything here is a
 * pure function of the reference data and the save's date and progress.
 */

export type DayOfSeason = { season: Season; day: number }

const daysPerYear = daysPerSeason * seasons.length

/** Everything the tab reads, gathered so tests can pass their own. */
export type WikiSource = {
  services: readonly Service[]
  festivals: readonly Festival[]
  villagers: readonly Villager[]
  universalGifts: { loves: readonly string[]; likes: readonly string[]; hates: readonly string[] }
  items: readonly Item[]
  cautions: readonly Caution[]
  routes: readonly Route[]
  rooms: readonly Room[]
  crops: readonly Crop[]
}

/** The source with lookups by id and name. */
export type Wiki = WikiSource & {
  service: (id: string) => Service | undefined
  festival: (id: string) => Festival | undefined
  villager: (id: string) => Villager | undefined
  route: (id: string) => Route | undefined
  /** The curated entry for an item name. */
  item: (name: string) => Item | undefined
  crop: (name: string) => Crop | undefined
  /** Every item name the tab knows: curated, bundle items, crops, then loved gifts, without repeats. */
  itemNames: readonly string[]
}

export function buildWiki(source: WikiSource): Wiki {
  const byId = <T extends { id: string }>(list: readonly T[]) => {
    const map = new Map(list.map((entry) => [entry.id, entry]))
    return (id: string) => map.get(id)
  }
  const items = new Map(source.items.map((item) => [item.name, item]))
  const crops = new Map(source.crops.map((crop) => [crop.name, crop]))
  const itemNames = [
    ...new Set([
      ...source.items.map((item) => item.name),
      ...bundleItems(source.rooms).map((entry) => entry.item.name),
      ...source.crops.map((crop) => crop.name),
      ...source.universalGifts.loves,
      ...source.villagers.flatMap((villager) => villager.loves),
    ]),
  ]
  return {
    ...source,
    service: byId(source.services),
    festival: byId(source.festivals),
    villager: byId(source.villagers),
    route: byId(source.routes),
    item: (name) => items.get(name),
    crop: (name) => crops.get(name),
    itemNames,
  }
}

// ---------- Dates ----------

function dayOfYear(date: DayOfSeason): number {
  return seasons.indexOf(date.season) * daysPerSeason + date.day - 1
}

/** Days from one day to the next time another comes round; 0 when they are the same day. */
export function daysUntil(from: DayOfSeason, to: DayOfSeason): number {
  return (dayOfYear(to) - dayOfYear(from) + daysPerYear) % daysPerYear
}

export function addDays(date: GameDate, days: number): GameDate {
  let result = date
  for (let step = 0; step < days; step += 1) result = nextDay(result)
  return result
}

/** Days after today before the season ends: 0 on its last day. */
export function daysLeftInSeason(date: DayOfSeason): number {
  return daysPerSeason - date.day
}

export function nextSeason(season: Season): Season {
  return seasons[(seasons.indexOf(season) + 1) % seasons.length]
}

// ---------- Services and festivals ----------

/**
 * - `open`: there today, at its usual hours
 * - `closed`: its day off, weekly or a single date
 * - `away`: not there today at all (the travelling cart on other days, a summer-only stall in fall)
 */
export type ServiceStatus = 'open' | 'closed' | 'away'

export function serviceStatus(service: Service, on: DayOfSeason): ServiceStatus {
  const weekday = weekdayOf(on.day)
  if (service.seasons && !service.seasons.includes(on.season)) return 'away'
  if (service.openWeekdays && !service.openWeekdays.includes(weekday)) return 'away'
  if (service.closedWeekdays.includes(weekday)) return 'closed'
  if (service.closedDates.some((date) => date.season === on.season && date.day === on.day)) return 'closed'
  return 'open'
}

/** The festival held on a day; a festival of several days is held on each of them. */
export function festivalOn(festivals: readonly Festival[], on: DayOfSeason): Festival | undefined {
  return festivals.find((festival) => festival.season === on.season && festival.day <= on.day && on.day <= festival.lastDay)
}

export type ShutDay = {
  /** A festival that shuts the town's shops; when set, the services list is beside the point. */
  festival: Festival | null
  /** Services having their day off, in catalog order. */
  services: Service[]
}

export function shutOn(source: Pick<WikiSource, 'services' | 'festivals'>, on: DayOfSeason): ShutDay {
  const festival = festivalOn(source.festivals, on)
  return {
    festival: festival?.closesShops ? festival : null,
    services: source.services.filter((service) => serviceStatus(service, on) === 'closed'),
  }
}

/** Services that come only on some weekdays and are here today. */
export function onlyOn(services: readonly Service[], on: DayOfSeason): Service[] {
  return services.filter((service) => service.openWeekdays !== null && serviceStatus(service, on) === 'open')
}

export type Upcoming<T> = { entry: T; inDays: number }

/** The first festival held within `within` days from today (0 = today). */
export function nextFestival(festivals: readonly Festival[], today: GameDate, within: number): Upcoming<Festival> | null {
  let date = today
  for (let inDays = 0; inDays <= within; inDays += 1) {
    const festival = festivalOn(festivals, date)
    if (festival) return { entry: festival, inDays }
    date = nextDay(date)
  }
  return null
}

/** Villagers in the order their birthdays come round, today's first. */
export function byNextBirthday(villagers: readonly Villager[], today: DayOfSeason): Upcoming<Villager>[] {
  return villagers
    .map((villager) => ({ entry: villager, inDays: daysUntil(today, villager.birthday) }))
    .sort((a, b) => a.inDays - b.inDays)
}

export function birthdaysWithin(villagers: readonly Villager[], today: DayOfSeason, within: number): Upcoming<Villager>[] {
  return byNextBirthday(villagers, today).filter((entry) => entry.inDays <= within)
}

export function birthdaysOn(villagers: readonly Villager[], on: DayOfSeason): Villager[] {
  return villagers.filter((villager) => villager.birthday.season === on.season && villager.birthday.day === on.day)
}

/**
 * The service's first caveat when it is an exception to its closure ("下雨的周六照常开"),
 * worth saying next to "shut today"; otherwise null.
 */
export function closureException(service: Service): string | null {
  const [first] = service.caveats
  return first !== undefined && /照常|下雨/.test(first) ? first : null
}

export function servicesKeptBy(services: readonly Service[], villagerId: string): Service[] {
  return services.filter((service) => service.keeper === villagerId)
}

// ---------- Bundles ----------

type BundleItemRef = { room: Room; bundle: Bundle; item: BundleItem; key: string }

function bundleItems(rooms: readonly Room[]): BundleItemRef[] {
  return rooms.flatMap((room) => room.bundles.flatMap((bundle) => bundle.items.filter((item) => !isGoldPayment(item)).map((item) => ({ room, bundle, item, key: itemKey(room, bundle, item) }))))
}

/**
 * Names of bundle items that can be had only in this season and are still
 * wanted: not handed in, and their bundle not complete. Catalog order, no repeats.
 */
export function seasonOnlyMissing(rooms: readonly Room[], collected: ReadonlySet<string>, season: Season): string[] {
  const names = bundleItems(rooms)
    .filter(({ room, bundle, item, key }) => availabilityIn(item, season) === 'only' && !collected.has(key) && !bundleProgress(room, bundle, collected).complete)
    .map(({ item }) => item.name)
  return [...new Set(names)]
}

/** - `needed`: still to hand in; `collected`: handed in; `spare`: its bundle is complete without it. */
export type BundleNeedState = 'needed' | 'collected' | 'spare'
export type BundleNeed = BundleItemRef & { state: BundleNeedState }

/** Every bundle slot that takes an item with exactly this name. */
export function bundleNeeds(rooms: readonly Room[], name: string, collected: ReadonlySet<string>): BundleNeed[] {
  return bundleItems(rooms)
    .filter((entry) => entry.item.name === name)
    .map((entry) => ({
      ...entry,
      state: collected.has(entry.key) ? 'collected' : bundleProgress(entry.room, entry.bundle, collected).complete ? 'spare' : 'needed',
    }))
}

// ---------- Villagers and items ----------

export function lovedBy(villagers: readonly Villager[], name: string): Villager[] {
  return villagers.filter((villager) => villager.loves.includes(name))
}

/**
 * Whether an item's detail would say anything beyond the wiki link: it is curated, a bundle
 * takes it, it is a crop, or someone (other than `exceptVillager`) loves it.
 */
export function itemHasFacts(wiki: Wiki, name: string, exceptVillager?: string): boolean {
  return (
    wiki.item(name) !== undefined ||
    wiki.crop(name) !== undefined ||
    wiki.universalGifts.loves.includes(name) ||
    bundleItems(wiki.rooms).some((entry) => entry.item.name === name) ||
    wiki.villagers.some((villager) => villager.id !== exceptVillager && villager.loves.includes(name))
  )
}

export function verdictCounts(items: readonly Item[]): Record<Verdict, number> {
  const counts: Record<Verdict, number> = { keep: 0, sell: 0, process: 0, use: 0, mixed: 0 }
  for (const item of items) counts[item.verdict] += 1
  return counts
}

// ---------- Routes ----------

/** The task tree `POST /tasks/tree` takes. */
export type TaskTree = { title: string; children: TaskTree[] }

export function routeTree(route: Route): TaskTree {
  const convert = (step: RouteStep): TaskTree => ({ title: step.title, children: (step.steps ?? []).map(convert) })
  return { title: route.title, children: route.steps.map(convert) }
}

/** Levels of steps below the route's own task. */
export function stepDepth(steps: readonly RouteStep[]): number {
  return steps.reduce((deepest, step) => Math.max(deepest, 1 + stepDepth(step.steps ?? [])), 0)
}

export function stepCount(steps: readonly RouteStep[]): number {
  return steps.reduce((sum, step) => sum + 1 + stepCount(step.steps ?? []), 0)
}

/** The unfinished root task already made from this route, if there is one. */
export function routeTask(route: Route, tasks: readonly Task[]): Task | undefined {
  const title = route.title.trim()
  return tasks.find((task) => task.parentId === null && !task.done && task.title.trim() === title)
}

// ---------- Search ----------

export const wikiKinds = ['item', 'villager', 'service', 'festival', 'route'] as const
export type WikiKind = (typeof wikiKinds)[number]

/** An entry to open: items by name, everything else by id. */
export type WikiTarget = { kind: WikiKind; id: string }

/** One name to match, belonging to an entry. An entry may be found by several (a service by its needs). */
type WikiSearchName = Matchable & { name: string; primary: boolean }

/** A sentence or phrase describing an entry, searched as plain text in the second pass. */
type WikiSearchText = { text: string; folded: string }

export type WikiSearchEntry = WikiTarget & {
  name: string
  order: number
  names: WikiSearchName[]
  /** Descriptive text: an item's summary and uses, a villager's role, a route's summary and prerequisites. */
  texts: WikiSearchText[]
  /** A service's needs and offers, also searched with an errand verb taken off the query. */
  errands: WikiSearchText[]
}

export type WikiSearchHit = {
  entry: WikiSearchEntry
  rank: number
  /** Indexes into the entry's name; empty when it was found by another of its names or by its text. */
  highlight: number[]
  /** The descriptive phrase that matched, when the entry was found by its text rather than a name. */
  phrase?: string
}

export type WikiSearchResult = {
  query: string
  latin: boolean
  groups: { kind: WikiKind; hits: WikiSearchHit[] }[]
  /** Near names when nothing matched. */
  suggestions: WikiSearchEntry[]
}

/** Every name the searches look at, for the pinyin data. Mirrors scripts/stardew-pinyin.mjs. */
export function searchableNames(wiki: Wiki): string[] {
  return [
    ...new Set([
      ...wiki.itemNames,
      ...wiki.villagers.map((villager) => villager.name),
      ...wiki.services.flatMap((service) => [service.name, ...service.needs]),
      ...wiki.festivals.map((festival) => festival.name),
      ...wiki.routes.map((route) => route.title),
    ]),
  ]
}

export function buildWikiIndex(wiki: Wiki): WikiSearchEntry[] {
  const entries: WikiSearchEntry[] = []
  const prose = (texts: readonly string[]) => texts.map((text) => ({ text, folded: normalizeQuery(text) }))
  const add = (kind: WikiKind, id: string, name: string, extra: { others?: readonly string[]; texts?: readonly string[]; errands?: readonly string[] } = {}) => {
    const names = [{ name, primary: true }, ...(extra.others ?? []).map((other) => ({ name: other, primary: false }))].map((entry) => ({ ...entry, ...toMatchable(entry.name) }))
    entries.push({ kind, id, name, order: entries.length, names, texts: prose(extra.texts ?? []), errands: prose(extra.errands ?? []) })
  }
  for (const name of wiki.itemNames) {
    const item = wiki.item(name)
    add('item', name, name, { texts: item ? [item.summary, ...item.uses] : [] })
  }
  for (const villager of wiki.villagers) add('villager', villager.id, villager.name, { texts: [villager.role] })
  for (const service of wiki.services) {
    const keeper = service.keeper ? wiki.villager(service.keeper)?.name : undefined
    add('service', service.id, service.name, { others: [...service.needs, ...(keeper ? [keeper] : [])], errands: [...service.needs, ...service.offers] })
  }
  for (const festival of wiki.festivals) add('festival', festival.id, festival.name)
  for (const route of wiki.routes) add('route', route.id, route.title, { texts: [route.summary, ...route.requires] })
  return entries
}

/** Errand verbs people put before what they want; longest first so "哪里买" goes before "买". */
const errandVerbs = ['哪里买', '在哪买', '买', '卖', '换', '去', '找']

/** The query without a leading errand verb ("买鸡" → "鸡"), or null when it has none or nothing is left. */
export function stripErrandVerb(query: string): string | null {
  const verb = errandVerbs.find((candidate) => query.startsWith(candidate))
  const rest = verb ? query.slice(verb.length) : ''
  return rest ? rest : null
}

/** A rank behind every name match, for entries found by their descriptive text. */
const textRank = 100

/**
 * The same matching as the bundle search, over every kind of entry, grouped by kind.
 * A query of two or more characters with Chinese in it also finds entries whose
 * descriptive text contains it ("稻草人" finds 纤维); a service is also tried with a
 * leading errand verb taken off ("买鸡" finds the ranch that sells chickens). Those
 * come after the name matches of their kind.
 */
export function searchWiki(index: readonly WikiSearchEntry[], raw: string): WikiSearchResult {
  const query = readQuery(raw)
  const empty = { query: query.text, latin: query.latin, groups: [], suggestions: [] }
  if (!query.text) return empty

  const hits: WikiSearchHit[] = []
  for (const entry of index) {
    let best: WikiSearchHit | null = null
    for (const name of entry.names) {
      const found = matchName(name, query)
      // A match on another name (a service's needs) ranks just behind the same match on the name itself.
      const rank = found ? found.rank + (name.primary ? 0 : 0.5) : Infinity
      if (found && (!best || rank < best.rank)) best = { entry, rank, highlight: name.primary ? found.highlight : [] }
    }
    if (best) hits.push(best)
  }
  if (query.chars.length >= 2 && query.hasChinese) {
    const named = new Set(hits.map((hit) => hit.entry))
    const errand = stripErrandVerb(query.text)
    for (const entry of index) {
      if (named.has(entry)) continue
      const found =
        [...entry.texts, ...entry.errands].find((text) => text.folded.includes(query.text)) ?? (errand ? entry.errands.find((text) => text.folded.includes(errand)) : undefined)
      if (found) hits.push({ entry, rank: textRank, highlight: [], phrase: found.text })
    }
  }
  hits.sort((a, b) => a.rank - b.rank || a.entry.order - b.entry.order)
  const groups = wikiKinds.map((kind) => ({ kind, hits: hits.filter((hit) => hit.entry.kind === kind) })).filter((group) => group.hits.length > 0)

  let suggestions: WikiSearchEntry[] = []
  if (hits.length === 0 && query.hasChinese) {
    const overlap = (entry: WikiSearchEntry) => Math.max(...entry.names.map((name) => sharedCharacters(name, query)))
    suggestions = index
      .filter((entry) => overlap(entry) >= suggestionOverlap)
      .sort((a, b) => overlap(b) - overlap(a) || a.order - b.order)
      .slice(0, 5)
  }
  return { ...empty, groups, suggestions }
}
