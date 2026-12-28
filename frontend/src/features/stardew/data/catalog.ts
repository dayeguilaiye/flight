import { z } from 'zod'
import { seasonSchema } from '../types'
import bundlesJson from './bundles.json'
import cropsJson from './crops.json'

/*
 * Game reference data for Stardew Valley 1.6 (standard bundles), with the
 * official zh-CN names. Checked against the game's Data/Bundles, Data/Crops
 * and Strings/Objects.zh-CN; `source` and `tips` are our own wording.
 *
 * bundles.json is mirrored byte for byte at internal/features/stardew/bundles.json
 * for the backend's MCP tools, and a Go test fails when the two differ. After
 * editing it, run from the repository root:
 *   cp frontend/src/features/stardew/data/bundles.json internal/features/stardew/bundles.json
 */

const bundleItemSchema = z.object({
  id: z.string(),
  name: z.string(),
  quantity: z.number().int().positive(),
  quality: z.enum(['silver', 'gold']).nullable(),
  /** Seasons in which the item can normally be obtained; all four means any time. */
  seasons: z.array(seasonSchema).min(1),
  source: z.string(),
  tips: z.array(z.string()),
})
export type BundleItem = z.infer<typeof bundleItemSchema>

const bundleSchema = z.object({
  id: z.string(),
  name: z.string(),
  /** How many of the listed items the bundle needs. */
  slots: z.number().int().positive(),
  reward: z.string(),
  items: z.array(bundleItemSchema).min(1),
})
export type Bundle = z.infer<typeof bundleSchema>

const roomSchema = z.object({
  id: z.string(),
  name: z.string(),
  reward: z.string(),
  bundles: z.array(bundleSchema).min(1),
})
export type Room = z.infer<typeof roomSchema>

export const seedShops = ['pierre', 'oasis', 'festival', 'cart', 'none'] as const
export type SeedShop = (typeof seedShops)[number]

const cropSchema = z.object({
  id: z.string(),
  name: z.string(),
  seedName: z.string(),
  /** Seasons the crop grows in, in calendar order and contiguous. */
  seasons: z.array(seasonSchema).min(1),
  growDays: z.number().int().positive(),
  regrowDays: z.number().int().positive().nullable(),
  /** 0 when no shop sells the seed. */
  seedPrice: z.number().int().min(0),
  seedSource: z.string(),
  /** Seeds are sold only on this day of the season (the Egg Festival). */
  availableFromDay: z.number().int().nullable(),
  sellPrice: z.number().int().positive(),
  /** Average produce per harvest. */
  harvestYield: z.number().positive(),
  notes: z.array(z.string()),
  shop: z.enum(seedShops),
  /** First year the shop sells the seed. */
  minYear: z.number().int().min(1),
})
export type Crop = z.infer<typeof cropSchema>

export const rooms: Room[] = z.object({ rooms: z.array(roomSchema) }).parse(bundlesJson).rooms
export const crops: Crop[] = z.object({ crops: z.array(cropSchema) }).parse(cropsJson).crops

/** The key under which one bundle item's collected state is stored. */
export function itemKey(room: Room, bundle: Bundle, item: BundleItem): string {
  return `${room.id}/${bundle.id}/${item.id}`
}
