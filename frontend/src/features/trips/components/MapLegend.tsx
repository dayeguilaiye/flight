import { useI18n } from '../../../shared/i18n/I18nProvider'
import { legModes } from '../domain/dayMap'
import type { DayMap } from '../types'
import { MarkerShape } from './MapMarker'

export function MapLegend({ map }: { map: DayMap }) {
  const { t } = useI18n()
  const modes = legModes(map)
  return (
    <ul className="trips-map-legend">
      {(['eat', 'see'] as const).map((kind) => (
        <li key={kind}>
          <svg aria-hidden="true" height="14" viewBox="-10 -10 20 20" width="14"><MarkerShape kind={kind} /></svg>
          {t(`trips.map.${kind}`)}
        </li>
      ))}
      {(['taxi', 'ferry'] as const).filter((mode) => modes.has(mode)).map((mode) => (
        <li key={mode}>
          <svg aria-hidden="true" height="6" viewBox="0 0 24 6" width="24">
            <path className={`trips-map-leg trips-map-leg--${mode}`} d="M1 3H23" />
          </svg>
          {t(`trips.map.${mode}`)}
        </li>
      ))}
    </ul>
  )
}
