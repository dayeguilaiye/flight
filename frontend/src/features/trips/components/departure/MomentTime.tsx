import { useI18n } from '../../../../shared/i18n/I18nProvider'
import { formatTime, type Moment } from '../../domain/departure'

type MomentTimeProps = { moment: Moment | null; className: string }

export function MomentTime({ moment, className }: MomentTimeProps) {
  const { t } = useI18n()
  if (!moment) return <span className={`${className} trips-time--unknown`}>--:--</span>
  return (
    <>
      <span className={className}>{formatTime(moment.minutes)}</span>
      {moment.dayOffset !== 0 && (
        <span className="trips-pill trips-day-tag">{t(moment.dayOffset < 0 ? 'trips.departure.dayBefore' : 'trips.departure.dayAfter')}</span>
      )}
    </>
  )
}
