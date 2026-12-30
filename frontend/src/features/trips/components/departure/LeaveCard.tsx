import { useI18n } from '../../../../shared/i18n/I18nProvider'
import { durationText, type Schedule } from '../../domain/departure'
import { MomentTime } from './MomentTime'

type LeaveCardProps = { schedule: Schedule; hasTime: boolean }

export function LeaveCard({ schedule, hasTime }: LeaveCardProps) {
  const { t } = useI18n()
  return (
    <div className="trips-leave">
      <div className="trips-leave-top">
        <p className="trips-leave-label">{t('trips.departure.leave')}</p>
        {schedule.total !== null && (
          <p className="trips-leave-total">{t('trips.departure.total', { duration: durationText(schedule.total, t) })}</p>
        )}
      </div>
      <p className="trips-leave-line"><MomentTime className="trips-leave-time" moment={schedule.leave} /></p>
      {hasTime && schedule.incomplete && <p className="trips-leave-prompt">{t('trips.departure.fillFirst')}</p>}
    </div>
  )
}
