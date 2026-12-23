import { useI18n } from '../../../shared/i18n/I18nProvider'
import { describeEntry } from '../domain/dayMap'
import type { Day, MapPoint } from '../types'
import { IconChevron } from './icons'

type MapCalloutProps = { day: Day; point: MapPoint; onTop: boolean; onOpenEntry: (id: string) => void }

export function MapCallout({ day, point, onTop, onOpenEntry }: MapCalloutProps) {
  const { t } = useI18n()
  const className = onTop ? 'trips-map-callout trips-map-callout--top' : 'trips-map-callout'
  const { entry } = point
  const brief = entry === undefined ? undefined : describeEntry(day, entry)
  if (entry === undefined || !brief) {
    return <div className={className}><span className="trips-map-callout-title">{point.label}</span></div>
  }
  return (
    <button aria-label={t('trips.map.open', { title: brief.title })} className={className} onClick={() => onOpenEntry(entry)} type="button">
      <span className="trips-map-callout-text">
        <span className="trips-map-callout-title">{brief.title}</span>
        {brief.detail && <span className="trips-map-callout-detail">{brief.detail}</span>}
      </span>
      <IconChevron className="trips-map-callout-chevron" size={16} />
    </button>
  )
}
