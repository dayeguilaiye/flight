import { useI18n } from '../../../shared/i18n/I18nProvider'
import { weekday } from '../domain/format'
import { splitMinutes, type NextFixed } from '../domain/schedule'

type NextFixedCardProps = {
  next: NextFixed
  isToday: boolean
  onOpen: () => void
}

export function NextFixedCard({ next, isToday, onOpen }: NextFixedCardProps) {
  const { locale, t } = useI18n()
  const { day, stop, minutesAway } = next
  const away = splitMinutes(minutesAway)
  const countdown = away.days > 0
    ? t(away.hours > 0 ? 'trips.countdown.days' : 'trips.countdown.wholeDays', away)
    : away.hours > 0
      ? t('trips.countdown.hours', away)
      : t('trips.countdown.minutes', away)

  return (
    <button className="trips-next" onClick={onOpen} type="button">
      <span className="trips-next-top">
        <span className="trips-next-label"><span aria-hidden="true" className="trips-diamond" />{t('trips.next')}</span>
        <span className="trips-next-countdown">{countdown}</span>
      </span>
      <span className="trips-next-title">{isToday ? t('trips.today') : weekday(day.date, locale)} {stop.time} {stop.title}</span>
      {stop.lead && <span className="trips-next-lead">{stop.lead}</span>}
    </button>
  )
}
