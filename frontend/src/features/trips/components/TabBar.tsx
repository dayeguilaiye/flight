import type { KeyboardEvent, Ref } from 'react'
import { useI18n } from '../../../shared/i18n/I18nProvider'
import { weekday } from '../domain/format'
import type { Trip } from '../types'
import { IconList } from './icons'

/** A 1-based day number, or the checklist. */
export type TripTab = number | 'list'

type TabBarProps = {
  ref: Ref<HTMLDivElement>
  trip: Trip
  selected: TripTab
  /** `YYYY-MM-DD` in the trip's zone. */
  today: string
  panelId: string
  onSelect: (tab: TripTab) => void
}

export function tabElementId(tab: TripTab): string {
  return `trips-tab-${tab}`
}

export function TabBar({ ref, trip, selected, today, panelId, onSelect }: TabBarProps) {
  const { locale, t } = useI18n()
  const tabs: TripTab[] = [...trip.days.map((_, index) => index + 1), 'list']

  function onKeyDown(event: KeyboardEvent) {
    const step = event.key === 'ArrowRight' ? 1 : event.key === 'ArrowLeft' ? -1 : 0
    if (step === 0) return
    event.preventDefault()
    const next = tabs[(tabs.indexOf(selected) + step + tabs.length) % tabs.length]
    onSelect(next)
    document.getElementById(tabElementId(next))?.focus({ preventScroll: true })
  }

  const tabProps = (tab: TripTab) => ({
    'aria-controls': panelId,
    'aria-selected': tab === selected,
    className: 'trips-tab',
    id: tabElementId(tab),
    onClick: () => onSelect(tab),
    role: 'tab',
    tabIndex: tab === selected ? 0 : -1,
    type: 'button' as const,
  })

  return (
    <div aria-label={trip.city} className="trips-tabs" onKeyDown={onKeyDown} ref={ref} role="tablist">
      {trip.days.map((day, index) => {
        const name = weekday(day.date, locale)
        const dayOfMonth = Number(day.date.slice(-2))
        const isToday = day.date === today
        return (
          <button {...tabProps(index + 1)} aria-label={isToday ? `${name} ${dayOfMonth} ${t('trips.today')}` : `${name} ${dayOfMonth}`} key={day.date}>
            <span className="trips-tab-label">{name}</span>
            <span className="trips-tab-day">{dayOfMonth}</span>
            {isToday && <span aria-hidden="true" className="trips-tab-today" />}
          </button>
        )
      })}
      <button {...tabProps('list')}>
        <IconList size={20} />
        <span className="trips-tab-label">{t('trips.checklist')}</span>
      </button>
    </div>
  )
}
