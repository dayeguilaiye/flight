import type { TranslationKey } from '../../../shared/i18n/resources'
import type { FocusableId } from '../domain/look'

export type WorkId = 'gorm-vs-sqlc' | 'music-theory' | 'fitness' | 'stardew' | 'trips'

export type Work = {
  id: WorkId
  path: string
  /** The desk object that carries this work's sticker. */
  object: FocusableId
  titleKey: TranslationKey
  descriptionKey: TranslationKey
  /** Visitors who are not the owner only see a sign-in page there. */
  ownerOnly: boolean
  /** First published, as YYYY-MM-DD. */
  launchedOn: string
  /** The color of the screen or page the camera dives into on the way there; the veil over the cut. */
  surface: string
}

/** Every work on the desk, in the order the sticker book lists them. */
export const works: ReadonlyArray<Work> = [
  {
    id: 'music-theory',
    path: '/music-theory',
    object: 'keyboard',
    titleKey: 'home.music.title',
    descriptionKey: 'home.music.description',
    ownerOnly: false,
    launchedOn: '2026-08-28',
    // The keyboard's OLED.
    surface: '#0f1210',
  },
  {
    id: 'gorm-vs-sqlc',
    path: '/gorm-vs-sqlc',
    object: 'notebook',
    titleKey: 'home.database.title',
    descriptionKey: 'home.database.description',
    ownerOnly: false,
    launchedOn: '2026-10-30',
    // The notebook's paper.
    surface: '#f4f1ea',
  },
  {
    id: 'fitness',
    path: '/fitness',
    object: 'console',
    titleKey: 'home.fitness.title',
    descriptionKey: 'home.fitness.description',
    ownerOnly: true,
    launchedOn: '2026-11-18',
    // The console's sky.
    surface: '#a9ddff',
  },
  {
    id: 'stardew',
    path: '/stardew',
    object: 'crate',
    titleKey: 'home.stardew.title',
    descriptionKey: 'home.stardew.description',
    // Anyone can read it; the owner password only unlocks editing.
    ownerOnly: false,
    launchedOn: '2026-12-17',
    // The packing slip on the crate's lid.
    surface: '#fffaf0',
  },
  {
    id: 'trips',
    path: '/trips',
    object: 'globe',
    titleKey: 'home.trips.title',
    descriptionKey: 'home.trips.description',
    ownerOnly: false,
    launchedOn: '2026-12-23',
    // The boarding pass under the globe.
    surface: '#f6f1e7',
  },
]

const worksByObject = new Map(works.map((work) => [work.object, work]))

/** The work whose sticker sits on the given object. Registry tests guarantee one per object. */
export function workOnObject(object: FocusableId): Work {
  const work = worksByObject.get(object)
  if (!work) throw new Error(`No work is placed on the ${object}`)
  return work
}
