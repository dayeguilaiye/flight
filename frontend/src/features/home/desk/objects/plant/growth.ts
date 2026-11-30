/** The plant starts with this many leaves and grows one per visit, up to a full rosette. */
export const FIRST_LEAVES = 14
export const MAX_LEAVES = 44

const VISITS_KEY = 'flight.plant.visits'
const COUNTED_KEY = 'flight.plant.counted'

export function leavesForVisits(visits: number): number {
  return Math.min(MAX_LEAVES, FIRST_LEAVES + Math.max(0, visits))
}

/**
 * Counts this visit once per browser session, so reloading the page is not a
 * new visit. Without storage every visit is the first.
 */
export function countVisit(storage: { local: Storage; session: Storage } | null = browserStorage()): { visits: number; isNew: boolean } {
  if (!storage) return { visits: 1, isNew: true }
  const previous = Number.parseInt(storage.local.getItem(VISITS_KEY) ?? '0', 10)
  const visits = Number.isFinite(previous) && previous > 0 ? previous : 0
  if (storage.session.getItem(COUNTED_KEY)) return { visits: Math.max(1, visits), isNew: false }
  try {
    storage.local.setItem(VISITS_KEY, String(visits + 1))
    storage.session.setItem(COUNTED_KEY, '1')
  } catch {
    // A full or read-only store: the leaf still grows for this visit.
  }
  return { visits: visits + 1, isNew: true }
}

function browserStorage() {
  try {
    return { local: window.localStorage, session: window.sessionStorage }
  } catch {
    return null
  }
}
