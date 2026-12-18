import { buildWiki } from '../domain/wiki'
import { crops, rooms } from './catalog'
import { cautions, festivals, items, routes, services, universalGifts, villagers } from './wiki'

/** The reference data with its lookups, built once. */
export const wiki = buildWiki({ services, festivals, villagers, universalGifts, items, cautions, routes, rooms, crops })
