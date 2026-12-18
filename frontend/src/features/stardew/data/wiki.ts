import { z } from 'zod'
import { seasonSchema } from '../types'
import itemsJson from './items.json'
import routesJson from './routes.json'
import servicesJson from './services.json'
import villagersJson from './villagers.json'

/*
 * Quick-reference data for Stardew Valley 1.6, compiled from the Chinese wiki
 * (zh.stardewvalleywiki.com) with the official zh-CN names. It answers the
 * questions that come up while playing and leaves the long tail to the wiki:
 * every entry names its wiki page. Advice and estimates are our own wording
 * and are meant as rules of thumb, not exact figures.
 */

/** 0 = Monday … 6 = Sunday, as in domain/calendar. */
const weekdaySchema = z.number().int().min(0).max(6)
const dayOfSeasonSchema = z.object({ season: seasonSchema, day: z.number().int().min(1).max(28) })
/** The title of a page on the Chinese wiki, e.g. "皮埃尔的杂货店". */
const wikiSchema = z.string().min(1)

/** A place to get something done: a shop, a counter, a travelling merchant. */
const serviceSchema = z.object({
  id: z.string(),
  /** What a player comes here for, most common first, in their own words: "买种子", "升级工具". */
  needs: z.array(z.string()).min(1),
  name: z.string(),
  /** The id of the villager who runs it, when one does. */
  keeper: z.string().nullable(),
  place: z.string(),
  /** Opening hours as the game states them, "9:00–17:00"; null when there are none. */
  hours: z.string().nullable(),
  /** Weekdays it is shut all day. */
  closedWeekdays: z.array(weekdaySchema),
  /** Set when it is there only on these weekdays (the travelling cart). */
  openWeekdays: z.array(weekdaySchema).nullable(),
  /** Set when it is there only in these seasons. */
  seasons: z.array(seasonSchema).nullable(),
  /** Single days it is shut besides the weekly ones; festivals are not listed here. */
  closedDates: z.array(dayOfSeasonSchema),
  /** Short sentences on when it is shut or unattended despite the hours, and how that changes later. */
  caveats: z.array(z.string()),
  /** The few things worth knowing it sells or does. */
  offers: z.array(z.string()),
  /** What has to happen before it exists, or null when it is there from day one. */
  unlock: z.string().nullable(),
  wiki: wikiSchema,
})
export type Service = z.infer<typeof serviceSchema>

const festivalSchema = z.object({
  id: z.string(),
  name: z.string(),
  season: seasonSchema,
  day: z.number().int().min(1).max(28),
  /** The last day of a festival that runs over several days, else the same as `day`. */
  lastDay: z.number().int().min(1).max(28),
  place: z.string(),
  hours: z.string(),
  /** The town's shops are shut on the day (true for the classic festivals). */
  closesShops: z.boolean(),
  /** One sentence: what it is and what is worth doing or buying there. */
  summary: z.string(),
  tips: z.array(z.string()),
  wiki: wikiSchema,
})
export type Festival = z.infer<typeof festivalSchema>

const villagerSchema = z.object({
  /** The English name in lower case: "caroline". */
  id: z.string(),
  name: z.string(),
  birthday: dayOfSeasonSchema,
  /** Who they are to the player, in one line: "杂货店老板皮埃尔的妻子". */
  role: z.string(),
  marriageable: z.boolean(),
  /** Loved gifts by item name, besides the universal loves; easiest to get first. */
  loves: z.array(z.string()).min(1),
  /** A few liked gifts that are easy to come by. */
  likes: z.array(z.string()),
  /** Gifts most people take gladly but this villager does not. */
  avoid: z.array(z.string()),
  /** Rules of thumb for finding them: "平时在…", "下雨天在…", "周二去…". Not a timetable. */
  whereabouts: z.array(z.string()).min(1),
  /** What friendship brings: recipes in the mail, gifts, things unlocked. */
  perks: z.array(z.object({ hearts: z.number().int().min(0).max(14), text: z.string() })),
  wiki: wikiSchema,
})
export type Villager = z.infer<typeof villagerSchema>

export const verdicts = ['keep', 'sell', 'process', 'use', 'mixed'] as const
export type Verdict = (typeof verdicts)[number]

export const itemKinds = ['resource', 'mineral', 'forage', 'crop', 'animal', 'artisan', 'fish', 'monster', 'artifact', 'food', 'special'] as const
export type ItemKind = (typeof itemKinds)[number]

const itemSchema = z.object({
  name: z.string(),
  kind: z.enum(itemKinds),
  /** keep: hold on to it; sell: fine to sell; process: worth more made into something; use: eat, plant or place it; mixed: depends, see the summary. */
  verdict: z.enum(verdicts),
  /** The answer in one sentence, with how many to keep when that matters. */
  summary: z.string(),
  /** What it is needed for later, concrete and most important first. */
  uses: z.array(z.string()),
  /** Base sell price, when it has one. */
  sellPrice: z.number().int().positive().nullable(),
  /** What it can be made into and what that sells for; estimates. */
  processing: z.array(z.object({ machine: z.string(), product: z.string(), price: z.number().int().positive().nullable(), time: z.string() })),
  wiki: wikiSchema,
})
export type Item = z.infer<typeof itemSchema>

/** A choice or an item that is easy to get wrong and hard to take back. */
const cautionSchema = z.object({
  id: z.string(),
  title: z.string(),
  /** What to do instead, in one or two sentences. */
  text: z.string(),
  /** The item it is about, by name, when it is about one. */
  item: z.string().nullable(),
  wiki: wikiSchema.nullable(),
})
export type Caution = z.infer<typeof cautionSchema>

export type RouteStep = { title: string; steps?: RouteStep[] }
const routeStepSchema: z.ZodType<RouteStep> = z.lazy(() => z.object({ title: z.string().min(1).max(120), steps: z.array(routeStepSchema).optional() }))

export const routeStages = ['early', 'mid', 'late'] as const
export type RouteStage = (typeof routeStages)[number]

/** A plan with prerequisites that can be turned into a task tree: a way to make money, or a goal worth working towards. */
const routeSchema = z.object({
  id: z.string(),
  /** Also the title of the root task. */
  title: z.string().min(1).max(120),
  kind: z.enum(['money', 'goal']),
  stage: z.enum(routeStages),
  /** One sentence: what you do and why it pays off. */
  summary: z.string(),
  /** A rough figure in plain words, "每株约 500g，材料几乎白捡"; null for goals. */
  income: z.string().nullable(),
  /** What has to be true first, as short phrases. */
  requires: z.array(z.string()),
  caveats: z.array(z.string()),
  /** The subtasks created under the root task, at most three levels deep. */
  steps: z.array(routeStepSchema).min(1),
  /** Item names worth a look alongside. */
  related: z.array(z.string()),
  wiki: wikiSchema.nullable(),
})
export type Route = z.infer<typeof routeSchema>

const servicesFile = z.object({ services: z.array(serviceSchema), festivals: z.array(festivalSchema) }).parse(servicesJson)
const villagersFile = z
  .object({
    /** Gifts nearly everyone loves, likes or hates; a villager's `avoid` lists the exceptions. */
    universalLoves: z.array(z.string()),
    universalLikes: z.array(z.string()),
    universalHates: z.array(z.string()),
    villagers: z.array(villagerSchema),
  })
  .parse(villagersJson)
const itemsFile = z.object({ cautions: z.array(cautionSchema), items: z.array(itemSchema) }).parse(itemsJson)

export const services: Service[] = servicesFile.services
export const festivals: Festival[] = servicesFile.festivals
export const villagers: Villager[] = villagersFile.villagers
export const universalGifts = { loves: villagersFile.universalLoves, likes: villagersFile.universalLikes, hates: villagersFile.universalHates }
export const items: Item[] = itemsFile.items
export const cautions: Caution[] = itemsFile.cautions
export const routes: Route[] = z.object({ routes: z.array(routeSchema) }).parse(routesJson).routes

export function wikiUrl(title: string): string {
  return `https://zh.stardewvalleywiki.com/${encodeURIComponent(title.replaceAll(' ', '_'))}`
}
