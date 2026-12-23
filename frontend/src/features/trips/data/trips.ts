import type { Trip } from '../types'
import { xiamen2026 } from './xiamen2026'

/** Every trip, newest first. A new trip is one more data file and one more entry here. */
export const trips: Trip[] = [xiamen2026]

export function findTrip(id: string | undefined): Trip | undefined {
  return trips.find((trip) => trip.id === id)
}
