import { itemKey, type Bundle, type BundleItem, type Room } from '../data/catalog'
import type { Season } from '../types'

/**
 * How an item relates to the viewed season:
 * - `only`: this is the one season it can be obtained in
 * - `limited`: obtainable now, and in some but not all other seasons
 * - `any`: obtainable all year
 * - `unavailable`: cannot be obtained this season
 */
export type Availability = 'only' | 'limited' | 'any' | 'unavailable'

export function availabilityIn(item: Pick<BundleItem, 'seasons'>, season: Season): Availability {
  if (!item.seasons.includes(season)) return 'unavailable'
  if (item.seasons.length === 1) return 'only'
  return item.seasons.length >= 4 ? 'any' : 'limited'
}

/** A vault payment in gold, as opposed to an item such as the gold bar (`gold-bar`). */
export function isGoldPayment(item: Pick<BundleItem, 'id'>): boolean {
  return /^gold-\d+$/.test(item.id)
}

export type BundleProgress = { collected: number; slots: number; complete: boolean }

export function bundleProgress(room: Room, bundle: Bundle, collected: ReadonlySet<string>): BundleProgress {
  const count = bundle.items.filter((item) => collected.has(itemKey(room, bundle, item))).length
  return { collected: Math.min(count, bundle.slots), slots: bundle.slots, complete: count >= bundle.slots }
}

export type RoomProgress = { complete: number; total: number }

export function roomProgress(room: Room, collected: ReadonlySet<string>): RoomProgress {
  return {
    complete: room.bundles.filter((bundle) => bundleProgress(room, bundle, collected).complete).length,
    total: room.bundles.length,
  }
}

export function overallProgress(rooms: readonly Room[], collected: ReadonlySet<string>): RoomProgress {
  return rooms.reduce<RoomProgress>(
    (sum, room) => {
      const progress = roomProgress(room, collected)
      return { complete: sum.complete + progress.complete, total: sum.total + progress.total }
    },
    { complete: 0, total: 0 },
  )
}
