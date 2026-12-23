import type { Day, Entry, Stop, Trip } from '../types'

/** Wall-clock time in the trip's zone. */
export type Clock = {
  /** `YYYY-MM-DD` */
  date: string
  /** Since midnight. */
  minutes: number
}

export type DayProgress = {
  when: 'past' | 'today' | 'future'
  currentId?: string
  pastIds: ReadonlySet<string>
}

export type NextFixed = { day: Day; stop: Stop; minutesAway: number }

export type TripPhase =
  | { kind: 'upcoming'; days: number }
  | { kind: 'ongoing'; day: number }
  | { kind: 'over' }

const MINUTES_PER_DAY = 24 * 60

export function clockIn(timeZone: string, now: Date): Clock {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone,
    hourCycle: 'h23',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  }).formatToParts(now)
  const part = (type: Intl.DateTimeFormatPartTypes) => parts.find((candidate) => candidate.type === type)?.value ?? ''
  return {
    date: `${part('year')}-${part('month')}-${part('day')}`,
    minutes: Number(part('hour')) * 60 + Number(part('minute')),
  }
}

export function parseClock(text: string | null): Clock | undefined {
  const match = text?.match(/^(\d{4}-(?:0[1-9]|1[0-2])-(?:0[1-9]|[12]\d|3[01]))T((?:[01]\d|2[0-3]):[0-5]\d)$/)
  return match ? { date: match[1], minutes: minutesOf(match[2]) } : undefined
}

export function minutesOf(time: string): number {
  const [hours, minutes] = time.split(':').map(Number)
  return hours * 60 + minutes
}

export function entryStart(entry: Entry): number {
  return minutesOf(entry.kind === 'stop' ? entry.time : entry.start)
}

function utcDay(date: string): number {
  const [year, month, day] = date.split('-').map(Number)
  return Date.UTC(year, month - 1, day)
}

/** Whole calendar days from `a` to `b`; negative when `b` is earlier. */
export function daysBetween(a: string, b: string): number {
  return Math.round((utcDay(b) - utcDay(a)) / (MINUTES_PER_DAY * 60_000))
}

export function dayProgress(day: Day, clock: Clock): DayProgress {
  const offset = daysBetween(clock.date, day.date)
  if (offset > 0) return { when: 'future', pastIds: new Set() }
  if (offset < 0) return { when: 'past', pastIds: new Set(day.entries.map((entry) => entry.id)) }
  const started = day.entries.filter((entry) => entryStart(entry) <= clock.minutes).map((entry) => entry.id)
  return { when: 'today', currentId: started.at(-1), pastIds: new Set(started.slice(0, -1)) }
}

export function fixedStops(day: Day): Stop[] {
  return day.entries.filter((entry): entry is Stop => entry.kind === 'stop' && entry.tier === 'fixed')
}

export function nextFixed(trip: Trip, clock: Clock): NextFixed | undefined {
  for (const day of trip.days) {
    const dayOffset = daysBetween(clock.date, day.date) * MINUTES_PER_DAY
    for (const stop of fixedStops(day)) {
      const minutesAway = dayOffset + minutesOf(stop.time) - clock.minutes
      if (minutesAway > 0) return { day, stop, minutesAway }
    }
  }
  return undefined
}

/**
 * The first day counts as upcoming until its first entry starts. The last day counts as ongoing until
 * midnight, because its last stop is a departure and the journey home follows it.
 */
export function tripPhase(trip: Trip, clock: Clock): TripPhase {
  const first = trip.days[0]
  const last = trip.days[trip.days.length - 1]
  const days = daysBetween(clock.date, first.date)
  if (days > 0 || (days === 0 && first.entries.length > 0 && clock.minutes < entryStart(first.entries[0]))) {
    return { kind: 'upcoming', days }
  }
  if (daysBetween(clock.date, last.date) < 0) return { kind: 'over' }
  return { kind: 'ongoing', day: 1 - days }
}

export function splitMinutes(total: number): { days: number; hours: number; minutes: number } {
  return {
    days: Math.floor(total / MINUTES_PER_DAY),
    hours: Math.floor((total % MINUTES_PER_DAY) / 60),
    minutes: total % 60,
  }
}
