import { z } from 'zod'

export const timesOfDay = ['day', 'dusk', 'night'] as const
export type TimeOfDay = (typeof timesOfDay)[number]
/** What the visitor asked for: a fixed light, or the one their clock says. */
export type TimeChoice = TimeOfDay | 'auto'

const DAY_STARTS = 6 * 60
const DUSK_STARTS = 16 * 60 + 30
const NIGHT_STARTS = 19 * 60

/** The desk's light follows the visitor's local clock. */
export function timeOfDay(date: Date): TimeOfDay {
  const minutes = date.getHours() * 60 + date.getMinutes()
  if (minutes >= DAY_STARTS && minutes < DUSK_STARTS) return 'day'
  if (minutes >= DUSK_STARTS && minutes < NIGHT_STARTS) return 'dusk'
  return 'night'
}

const timeSchema = z.enum(timesOfDay)

/** `?time=night` previews another light without waiting for the clock. */
export function parseTimeOverride(value: string | null): TimeOfDay | null {
  const parsed = timeSchema.safeParse(value)
  return parsed.success ? parsed.data : null
}

/** Only a fixed time is ever stored; anything else follows the clock. */
export function parseStoredTime(value: string | null): TimeChoice {
  return timeSchema.safeParse(value).data ?? 'auto'
}
