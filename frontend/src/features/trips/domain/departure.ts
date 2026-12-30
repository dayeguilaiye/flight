import type { TranslationKey, TranslationParams } from '../../../shared/i18n/resources'
import { minutesOf } from './schedule'

/** A step's length; `null` means only the owner can fill it in, from the page. */
export type Minutes = number | null

export type LegOption = {
  id: string
  label: string
  icon?: 'taxi' | 'metro' | 'car'
  minutes: Minutes
}

export type Leg = {
  id: string
  /** Names the moment this leg ends. The last leg has none: it ends at the plan's anchor. */
  arrive?: string
  /** Alternatives; the first is the default. */
  options: LegOption[]
}

export type Plan = {
  id: string
  /** Tells the plans of one place apart. */
  purpose?: string
  /** Labels the time to enter. */
  input: string
  /** Labels the moment everything counts back from. */
  anchor: string
  /** Happens after the entered time, so it is added to it. */
  after?: { label: string; minutes: Minutes }
  /** In travel order, starting at home. */
  legs: Leg[]
}

export type DeparturePlace = {
  id: string
  label: string
  icon: 'plane' | 'train' | 'car'
  plans: Plan[]
}

/** Minutes by key: `<plan>/<leg>/<option>`, or `<plan>/after`. */
export type MinutesMap = Readonly<Record<string, number>>

/** Chosen option id by `<plan>/<leg>`. */
export type Choices = Readonly<Record<string, string>>

/** Where the numbers come from, strongest first: this session's edits, the owner's saved values, then the plan's own. */
export type MinutesSources = { edits: MinutesMap; saved: MinutesMap }

/** A wall-clock time, and how many days it falls after (or before) the day of the entered time. */
export type Moment = { minutes: number; dayOffset: number }

export type Schedule = {
  leave: Moment | null
  /** When each leg ends, in the order of the plan's legs. */
  arrivals: (Moment | null)[]
  /** The legs only, without `after`. */
  total: number | null
  /** Some step in use has no length yet. */
  incomplete: boolean
}

export const MAX_MINUTES = 600

const MINUTES_PER_DAY = 24 * 60

export function legKey(plan: Plan, leg: Leg): string {
  return `${plan.id}/${leg.id}`
}

export function optionKey(plan: Plan, leg: Leg, option: LegOption): string {
  return `${legKey(plan, leg)}/${option.id}`
}

export function afterKey(plan: Plan): string {
  return `${plan.id}/after`
}

export function chosenOption(plan: Plan, leg: Leg, choices: Choices): LegOption {
  return leg.options.find((option) => option.id === choices[legKey(plan, leg)]) ?? leg.options[0]
}

/** Every length the plan can hold, with its default. */
export function planDefaults(plan: Plan): { key: string; minutes: Minutes }[] {
  return [
    ...(plan.after ? [{ key: afterKey(plan), minutes: plan.after.minutes }] : []),
    ...plan.legs.flatMap((leg) => leg.options.map((option) => ({ key: optionKey(plan, leg, option), minutes: option.minutes }))),
  ]
}

export function effectiveMinutes(key: string, fallback: Minutes, { edits, saved }: MinutesSources): Minutes {
  return edits[key] ?? saved[key] ?? fallback
}

export function isEdited(key: string, fallback: Minutes, { edits, saved }: MinutesSources): boolean {
  return edits[key] !== undefined && edits[key] !== (saved[key] ?? fallback)
}

/** Records an edit, or drops it when the value is back to what it was without one. */
export function withEdit(key: string, value: number, fallback: Minutes, { edits, saved }: MinutesSources): MinutesMap {
  const { [key]: _previous, ...rest } = edits
  return value === (saved[key] ?? fallback) ? rest : { ...rest, [key]: value }
}

export function planEdits(plan: Plan, sources: MinutesSources): MinutesMap {
  return Object.fromEntries(
    planDefaults(plan)
      .filter(({ key, minutes }) => isEdited(key, minutes, sources))
      .map(({ key }) => [key, sources.edits[key]]),
  )
}

/** Drops the given edits, except those changed again since. */
export function withoutEdits(edits: MinutesMap, dropped: MinutesMap): MinutesMap {
  return Object.fromEntries(Object.entries(edits).filter(([key, value]) => dropped[key] !== value))
}

function momentAt(minutes: number): Moment {
  const dayOffset = Math.floor(minutes / MINUTES_PER_DAY)
  return { minutes: minutes - dayOffset * MINUTES_PER_DAY, dayOffset }
}

function add(a: Minutes, b: Minutes): Minutes {
  return a === null || b === null ? null : a + b
}

/** Walks back from the entered time (minutes since midnight). A missing length hides only the moments before it. */
export function scheduleFor(plan: Plan, at: number | null, choices: Choices, sources: MinutesSources): Schedule {
  const after = plan.after ? effectiveMinutes(afterKey(plan), plan.after.minutes, sources) : 0
  const lengths = plan.legs.map((leg) => {
    const option = chosenOption(plan, leg, choices)
    return effectiveMinutes(optionKey(plan, leg, option), option.minutes, sources)
  })

  const arrivals: (Moment | null)[] = []
  let cursor = add(at, after)
  for (const length of [...lengths].reverse()) {
    arrivals.unshift(cursor === null ? null : momentAt(cursor))
    cursor = add(cursor, length === null ? null : -length)
  }

  return {
    leave: cursor === null ? null : momentAt(cursor),
    arrivals,
    total: lengths.reduce(add, 0),
    incomplete: after === null || lengths.includes(null),
  }
}

/** Reads a 24-hour `HH:MM`. */
export function parseTime(text: string | null): number | null {
  return text !== null && /^([01]\d|2[0-3]):[0-5]\d$/.test(text) ? minutesOf(text) : null
}

export function formatTime(minutes: number): string {
  const pad = (value: number) => String(value).padStart(2, '0')
  return `${pad(Math.floor(minutes / 60))}:${pad(minutes % 60)}`
}

export function durationText(total: number, t: (key: TranslationKey, params?: TranslationParams) => string): string {
  const hours = Math.floor(total / 60)
  const minutes = total % 60
  if (hours === 0) return t('trips.departure.duration.minutes', { minutes })
  if (minutes === 0) return t('trips.departure.duration.hours', { hours })
  return t('trips.departure.duration.hoursMinutes', { hours, minutes })
}
