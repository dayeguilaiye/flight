import type { Trip } from '../types'

// Trip dates are plain calendar dates, so they are read and written as UTC to keep the viewer's zone out of it.
function utcDate(date: string): Date {
  return new Date(`${date}T00:00:00Z`)
}

export function monthDay(date: string, locale: string): string {
  return new Intl.DateTimeFormat(locale, { month: 'long', day: 'numeric', timeZone: 'UTC' }).format(utcDate(date))
}

export function weekday(date: string, locale: string): string {
  return new Intl.DateTimeFormat(locale, { weekday: 'short', timeZone: 'UTC' }).format(utcDate(date))
}

/** "12月25日 – 27日": the month is said once when the trip stays inside it. */
export function dateRange(trip: Trip, locale: string): string {
  const first = trip.days[0].date
  const last = trip.days[trip.days.length - 1].date
  const sameMonth = first.slice(0, 7) === last.slice(0, 7)
  const end = sameMonth ? new Intl.DateTimeFormat(locale, { day: 'numeric', timeZone: 'UTC' }).format(utcDate(last)) : monthDay(last, locale)
  return `${monthDay(first, locale)} – ${end}`
}

/** Sets off the area code of a landline (`05922985935` → `0592-2985935`). */
export function displayPhone(number: string): string {
  return /^0\d{10}$/.test(number) ? `${number.slice(0, 4)}-${number.slice(4)}` : number
}
