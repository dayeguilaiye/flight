import '@fontsource/noto-serif-sc/chinese-simplified-600.css'
import { useEffect } from 'react'
import { Link } from 'react-router-dom'
import { useI18n } from '../../../shared/i18n/I18nProvider'
import { IconBack, IconClock, IconLock } from '../components/icons'
import { SeaMark } from '../components/SeaMark'
import { trips } from '../data/trips'
import { dateRange } from '../domain/format'
import { tripPhase, type TripPhase } from '../domain/schedule'
import { useTripClock } from '../hooks/useTripClock'
import type { Trip } from '../types'
import './trips.css'

export function TripsPage() {
  const { locale, t } = useI18n()

  useEffect(() => {
    document.title = t('trips.documentTitle', { city: t('trips.title') })
  }, [locale, t])

  return (
    <main className="trips">
      <div className="trips-column">
        <Link aria-label={t('common.home')} className="trips-back" to="/"><IconBack size={24} /></Link>
        <h1 className="trips-list-title">{t('trips.title')}</h1>
        <div className="trips-lists">
          <section>
            <h2>{t('trips.guides')}</h2>
            <ul className="trips-list">
              {trips.map((trip) => <li key={trip.id}><TripLink trip={trip} /></li>)}
            </ul>
          </section>
          <section>
            <h2>{t('trips.tools')}</h2>
            <ul className="trips-list">
              <li><DepartureToolLink /></li>
            </ul>
          </section>
        </div>
      </div>
    </main>
  )
}

function TripLink({ trip }: { trip: Trip }) {
  const { locale } = useI18n()
  const phase = tripPhase(trip, useTripClock(trip.timeZone))
  return (
    <Link className="trips-trip" to={`/trips/${trip.id}`}>
      <span className="trips-trip-text">
        <span className="trips-trip-city">{trip.city}</span>
        <span className="trips-trip-line">{dateRange(trip, locale)}</span>
        <span className="trips-trip-line">{trip.summary}</span>
        <TripStatus phase={phase} />
      </span>
      <SeaMark width={96} />
    </Link>
  )
}

function DepartureToolLink() {
  const { t } = useI18n()
  return (
    <Link className="trips-tool" to="/trips/tools/departure">
      <IconClock size={24} />
      <span className="trips-tool-text">
        <span className="trips-tool-name">{t('trips.tools.departure')}</span>
        <span className="trips-tool-line">{t('trips.tools.departure.summary')}</span>
      </span>
      <span aria-label={t('trips.tools.locked')} className="trips-tool-lock" role="img"><IconLock size={16} /></span>
    </Link>
  )
}

function TripStatus({ phase }: { phase: TripPhase }) {
  const { t } = useI18n()
  switch (phase.kind) {
    case 'over':
      return <span className="trips-trip-status trips-trip-status--over">{t('trips.status.over')}</span>
    case 'ongoing':
      return <span className="trips-trip-status">{t('trips.status.ongoing', { day: phase.day })}</span>
    case 'upcoming': {
      const text = phase.days === 0
        ? t('trips.status.today')
        : phase.days === 1
          ? t('trips.status.tomorrow')
          : t('trips.status.days', { days: phase.days })
      return <span className="trips-trip-status">{text}</span>
    }
  }
}
