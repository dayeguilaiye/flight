import { seasons, type GameDate, type Season } from '../types'

export const daysPerSeason = 28

/** 0 = Monday … 6 = Sunday. Every season starts on a Monday. */
export function weekdayOf(day: number): number {
  return (day - 1) % 7
}

export function nextDay(date: GameDate): GameDate {
  if (date.day < daysPerSeason) return { ...date, day: date.day + 1 }
  const index = seasons.indexOf(date.season)
  if (index < seasons.length - 1) return { year: date.year, season: seasons[index + 1], day: 1 }
  return { year: date.year + 1, season: seasons[0], day: 1 }
}

export function previousDay(date: GameDate): GameDate {
  if (date.day > 1) return { ...date, day: date.day - 1 }
  const index = seasons.indexOf(date.season)
  if (index > 0) return { year: date.year, season: seasons[index - 1], day: daysPerSeason }
  if (date.year > 1) return { year: date.year - 1, season: seasons[seasons.length - 1], day: daysPerSeason }
  return date
}

export function isSameDay(date: GameDate, season: Season, day: number): boolean {
  return date.season === season && date.day === day
}
