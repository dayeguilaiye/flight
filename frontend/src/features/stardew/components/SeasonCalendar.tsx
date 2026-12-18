import { useI18n } from '../../../shared/i18n/I18nProvider'
import { wiki } from '../data/wikiIndex'
import { daysPerSeason, weekdayOf } from '../domain/calendar'
import { birthdaysOn, festivalOn } from '../domain/wiki'
import type { CalendarEvent, GameDate, Season } from '../types'

export const weekdayShortKeys = ['stardew.weekday.mon', 'stardew.weekday.tue', 'stardew.weekday.wed', 'stardew.weekday.thu', 'stardew.weekday.fri', 'stardew.weekday.sat', 'stardew.weekday.sun'] as const
export const weekdayLongKeys = ['stardew.weekdayLong.mon', 'stardew.weekdayLong.tue', 'stardew.weekdayLong.wed', 'stardew.weekdayLong.thu', 'stardew.weekdayLong.fri', 'stardew.weekdayLong.sat', 'stardew.weekdayLong.sun'] as const

const days = Array.from({ length: daysPerSeason }, (_, index) => index + 1)

type SeasonCalendarProps = {
  season: Season
  today: GameDate
  events: readonly CalendarEvent[]
  onSelect: (day: number) => void
}

/**
 * All 28 days of the viewed season in a compact grid: two fortnight rows on
 * phones and tablets, one row on wide screens. Festivals tint their day and
 * birthdays put a dot in its corner. Tapping a day opens its notes.
 */
export function SeasonCalendar({ season, today, events, onSelect }: SeasonCalendarProps) {
  const { t } = useI18n()
  const counts = new Map<number, number>()
  for (const event of events) if (event.season === season) counts.set(event.day, (counts.get(event.day) ?? 0) + 1)
  const seasonName = t(`stardew.seasonLong.${season}`)
  const todayHere = today.season === season

  return (
    <div aria-label={t('stardew.calendar.label', { season: seasonName })} className="sdv-cal" role="group">
      <div aria-hidden="true" className="sdv-cal__head">
        {days.map((day) => (
          <span key={day}>{t(weekdayShortKeys[weekdayOf(day)])}</span>
        ))}
      </div>
      <div className="sdv-cal__grid">
        {days.map((day) => {
          const count = counts.get(day) ?? 0
          const isToday = todayHere && today.day === day
          const festival = festivalOn(wiki.festivals, { season, day })
          const birthdays = birthdaysOn(wiki.villagers, { season, day })
          const label = [
            t('stardew.calendar.day', { season: seasonName, day }),
            t(weekdayLongKeys[weekdayOf(day)]),
            isToday ? t('stardew.calendar.today') : '',
            festival ? t('stardew.calendar.festival', { name: festival.name }) : '',
            birthdays.length > 0 ? t('stardew.calendar.birthday', { names: birthdays.map((villager) => villager.name).join(t('stardew.listSeparator')) }) : '',
            count > 0 ? t('stardew.calendar.noteCount', { count }) : '',
          ].filter(Boolean).join(t('stardew.calendar.labelSeparator'))
          return (
            <button
              aria-current={isToday ? 'date' : undefined}
              aria-label={label}
              className="sdv-cal__day"
              data-birthday={birthdays.length > 0 || undefined}
              data-festival={festival ? true : undefined}
              data-notes={count > 0 || undefined}
              data-past={(todayHere && day < today.day) || undefined}
              key={day}
              onClick={() => onSelect(day)}
              type="button"
            >
              {day}
            </button>
          )
        })}
      </div>
    </div>
  )
}
