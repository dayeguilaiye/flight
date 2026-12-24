import type { TranslationKey } from '../../../shared/i18n/resources'

export type Airport = {
  /** The airport's three-letter code. */
  code: string
  cityKey: TranslationKey
  /** The city, as degrees of longitude and latitude. */
  at: readonly [number, number]
}

export type Journey = {
  from: Airport
  to: Airport
  /** YYYY-MM-DD */
  departsOn: string
}

/**
 * The trips the desk globe shows, newest first: each gets a pin and a route, and
 * the newest is on the boarding pass. Kept by the home page itself, because
 * features do not import each other: a new trip is added here by hand.
 */
export const journeys: readonly [Journey, ...Journey[]] = [
  {
    from: { code: 'CTU', cityKey: 'home.desk.globe.city.chengdu', at: [104.07, 30.57] },
    to: { code: 'XMN', cityKey: 'home.desk.globe.city.xiamen', at: [118.09, 24.48] },
    departsOn: '2026-12-25',
  },
]
