import { z } from 'zod'

export const seasons = ['spring', 'summer', 'fall', 'winter'] as const
export const seasonSchema = z.enum(seasons)
export type Season = z.infer<typeof seasonSchema>

export const gameDateSchema = z.object({
  year: z.number().int().min(1),
  season: seasonSchema,
  day: z.number().int().min(1).max(28),
})
export type GameDate = z.infer<typeof gameDateSchema>

export const taskSchema = z.object({
  id: z.number().int(),
  parentId: z.number().int().nullable(),
  title: z.string(),
  done: z.boolean(),
  /** The player the task was given to (1–4), or 0 for nobody: it then follows the task above it. */
  assignee: z.number().int().min(0).max(4),
})
export type Task = z.infer<typeof taskSchema>

export const clipSchema = z.object({ id: z.number().int(), label: z.string(), content: z.string() })
export type Clip = z.infer<typeof clipSchema>

export const calendarEventSchema = z.object({
  id: z.number().int(),
  season: seasonSchema,
  day: z.number().int().min(1).max(28),
  title: z.string(),
  note: z.string(),
})
export type CalendarEvent = z.infer<typeof calendarEventSchema>

export const stardewStateSchema = z.object({
  canEdit: z.boolean(),
  date: gameDateSchema,
  collected: z.array(z.string()),
  tasks: z.array(taskSchema),
  clips: z.array(clipSchema),
  events: z.array(calendarEventSchema),
})
export type StardewState = z.infer<typeof stardewStateSchema>

export type ClipDraft = { label: string; content: string }
export type EventDraft = { season: Season; day: number; title: string; note: string }

/** Co-op players, told apart by color. 0 stands for nobody. */
export const players = [1, 2, 3, 4] as const
export type Player = (typeof players)[number]
export type PlayerOrNone = Player | 0

export const tabs = ['bundles', 'tasks', 'wiki', 'clips', 'planner', 'map'] as const
export type Tab = (typeof tabs)[number]
