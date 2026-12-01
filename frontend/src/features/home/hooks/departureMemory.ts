import type { WorkId } from '../content/works'

const TRAVELED_KEY = 'flight.home.traveled'

/** Whether this browser has taken the trip into a work before; later trips are quicker. */
export function hasTraveled(): boolean {
  try {
    return window.localStorage.getItem(TRAVELED_KEY) === '1'
  } catch {
    return false
  }
}

export function rememberTravel() {
  try {
    window.localStorage.setItem(TRAVELED_KEY, '1')
  } catch {
    // Without storage every trip is a first trip.
  }
}

/** The work the visitor just left for, so the desk can pull back out of it when they come back. */
let returningFrom: WorkId | null = null

export const returnTrip = {
  set: (work: WorkId) => {
    returningFrom = work
  },
  peek: () => returningFrom,
  clear: () => {
    returningFrom = null
  },
}
