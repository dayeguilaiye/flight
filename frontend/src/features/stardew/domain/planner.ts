import type { Crop } from '../data/catalog'
import { seasons, type Season } from '../types'
import { daysPerSeason } from './calendar'

export type PlannerOptions = {
  /** The day the seeds go into the ground. */
  season: Season
  day: number
  /** The in-game year, which decides whether year-2 seeds are on sale. */
  year: number
  /** Count seeds from the Oasis, which needs the bus repaired. */
  oasis: boolean
  /** Count seeds from the Traveling Cart, whose stock is random. */
  cart: boolean
}

/**
 * Whether the seed can be bought on the planting day:
 * - `buyable`: on sale today
 * - `later`: sold only on a later day this season, so planting waits until then
 * - `missed`: was sold only on an earlier day this season
 * - `nextYear`: the shop starts selling it in a later year
 * - `shopOff`: its shop is switched off in the planner options
 * - `noShop`: no shop sells it
 */
export type SeedStatus = 'buyable' | 'later' | 'missed' | 'nextYear' | 'shopOff' | 'noShop'

export type CropOutlook = {
  crop: Crop
  status: SeedStatus
  plantDay: number
  /** The season in which the last harvest falls. */
  lastSeason: Season
  harvests: number
  /** Seeds one tile uses until the crop's last season ends. */
  plantings: number
  /** Gold per tile, at base quality with no fertilizer or profession. */
  revenue: number
  seedCost: number
  net: number
}

function seedStatus(crop: Crop, options: PlannerOptions): SeedStatus {
  if (crop.shop === 'none') return 'noShop'
  if (crop.shop === 'oasis' && !options.oasis) return 'shopOff'
  if (crop.shop === 'cart' && !options.cart) return 'shopOff'
  if (options.year < crop.minYear) return 'nextYear'
  if (crop.availableFromDay !== null) {
    if (options.day < crop.availableFromDay) return 'later'
    if (options.day > crop.availableFromDay) return 'missed'
  }
  return 'buyable'
}

/**
 * What one tile of a crop earns if planted on the given day and kept going
 * until the crop's last growing season ends. Returns null when the crop does
 * not grow in that season. A crop planted on day p with g growing days is
 * harvested on day p + g; single-harvest crops are replanted the same day.
 */
export function cropOutlook(crop: Crop, options: PlannerOptions): CropOutlook | null {
  const index = crop.seasons.indexOf(options.season)
  if (index < 0) return null
  const status = seedStatus(crop, options)
  const plantDay = status === 'later' && crop.availableFromDay !== null ? crop.availableFromDay : options.day
  const remainingSeasons = crop.seasons.length - index
  const daysLeft = daysPerSeason * remainingSeasons - plantDay

  let harvests: number
  let plantings: number
  if (crop.regrowDays !== null) {
    harvests = daysLeft >= crop.growDays ? 1 + Math.floor((daysLeft - crop.growDays) / crop.regrowDays) : 0
    plantings = 1
  } else {
    harvests = Math.floor(daysLeft / crop.growDays)
    plantings = harvests
  }
  const revenue = Math.round(harvests * crop.harvestYield * crop.sellPrice)
  const seedCost = Math.max(plantings, harvests > 0 ? 1 : 0) * crop.seedPrice
  return {
    crop,
    status,
    plantDay,
    lastSeason: crop.seasons[crop.seasons.length - 1],
    harvests,
    plantings,
    revenue,
    seedCost,
    net: harvests > 0 ? revenue - seedCost : 0,
  }
}

/** Outlooks for every crop that grows in the season, most profitable first. */
export function seasonOutlooks(crops: readonly Crop[], options: PlannerOptions): CropOutlook[] {
  return crops
    .map((crop) => cropOutlook(crop, options))
    .filter((outlook): outlook is CropOutlook => outlook !== null)
    .sort((a, b) => b.net - a.net || a.crop.seedPrice - b.crop.seedPrice)
}

export type PurchaseLine = { crop: Crop; count: number; cost: number; net: number }
export type PurchasePlan = { lines: PurchaseLine[]; cost: number; net: number; tiles: number }

const maxTiles = 9999

/**
 * Picks how many seeds of which crops to buy today to end the season with the
 * most profit, given gold on hand and free tiles. Only the first planting has
 * to be paid for now; replanting is paid from the harvests. The best mix of
 * two limits (gold, tiles) needs at most two crops, so every pair is tried and
 * whatever gold and tiles remain are filled greedily.
 */
export function bestPurchase(outlooks: readonly CropOutlook[], money: number, tiles: number): PurchasePlan {
  const candidates = outlooks.filter((outlook) => outlook.status === 'buyable' && outlook.net > 0 && outlook.crop.seedPrice > 0)
  const gold = Math.max(0, Math.floor(money))
  const land = Math.min(maxTiles, Math.max(0, Math.floor(tiles)))
  const afford = (budget: number, outlook: CropOutlook, space: number) => Math.min(space, Math.floor(budget / outlook.crop.seedPrice))

  let best: { counts: Map<CropOutlook, number>; net: number; cost: number } = { counts: new Map(), net: 0, cost: 0 }
  for (const first of candidates) {
    const firstMax = afford(gold, first, land)
    for (const second of candidates) {
      if (second === first && candidates.length > 1) continue
      for (let x = second === first ? firstMax : 0; x <= firstMax; x += 1) {
        const counts = new Map<CropOutlook, number>([[first, x]])
        let budget = gold - x * first.crop.seedPrice
        let space = land - x
        const fill = [second, ...candidates.filter((other) => other !== first && other !== second)]
        for (const outlook of second === first ? [] : fill) {
          const count = afford(budget, outlook, space)
          if (count === 0) continue
          counts.set(outlook, count)
          budget -= count * outlook.crop.seedPrice
          space -= count
        }
        let net = 0
        for (const [outlook, count] of counts) net += count * outlook.net
        const cost = gold - budget
        if (net > best.net || (net === best.net && cost < best.cost)) best = { counts, net, cost }
      }
    }
  }

  const lines = [...best.counts]
    .filter(([, count]) => count > 0)
    .map(([outlook, count]) => ({ crop: outlook.crop, count, cost: count * outlook.crop.seedPrice, net: count * outlook.net }))
    .sort((a, b) => b.net - a.net)
  return {
    lines,
    cost: lines.reduce((sum, line) => sum + line.cost, 0),
    net: lines.reduce((sum, line) => sum + line.net, 0),
    tiles: lines.reduce((sum, line) => sum + line.count, 0),
  }
}

export function seasonAfter(season: Season): Season | null {
  const index = seasons.indexOf(season)
  return index < seasons.length - 1 ? seasons[index + 1] : null
}
