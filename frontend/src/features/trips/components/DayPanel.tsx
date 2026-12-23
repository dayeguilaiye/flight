import { useState } from 'react'
import { useI18n } from '../../../shared/i18n/I18nProvider'
import { monthDay, weekday } from '../domain/format'
import { dayProgress, fixedStops, type Clock } from '../domain/schedule'
import type { Day, Entry, Trip } from '../types'
import { DayMap } from './DayMap'
import { entryElementId } from './entryElementId'
import { FreeBlock } from './FreeBlock'
import { IconShowers, IconSun, IconWalk } from './icons'
import { StopCard } from './StopCard'

type DayPanelProps = {
  trip: Trip
  day: Day
  clock: Clock
  /** Takes the id of an entry or of an item in a free block. */
  onJump: (id: string) => void
}

export function DayPanel({ trip, day, clock, onJump }: DayPanelProps) {
  const { locale, t } = useI18n()
  const { currentId, pastIds } = dayProgress(day, clock)
  const fixed = fixedStops(day)
  // Lives here so the map can open an item's details on the way to it.
  const [openItemIds, setOpenItemIds] = useState<ReadonlySet<string>>(new Set())
  const { sky, low, high, text } = day.weather
  const WeatherIcon = sky === 'sun' ? IconSun : IconShowers

  function toggleItem(id: string) {
    setOpenItemIds((previous) => {
      const next = new Set(previous)
      if (!next.delete(id)) next.add(id)
      return next
    })
  }

  function openFromMap(id: string) {
    setOpenItemIds((previous) => new Set(previous).add(id))
    onJump(id)
  }

  return (
    <>
      <p className="trips-day-date">{monthDay(day.date, locale)} {weekday(day.date, locale)}</p>
      <h2 className="trips-day-title">{day.title}</h2>
      <div className="trips-meta">
        <p>
          <WeatherIcon size={16} />
          <span>
            {low}–{high}℃ {text}{' '}
            <span className="trips-meta-source">{t('trips.forecast', { date: monthDay(trip.weatherAsOf, locale) })}</span>
          </span>
        </p>
        <p><IconWalk size={16} /><span>{day.walk}</span></p>
      </div>

      {fixed.length > 0 && (
        <div aria-label={t('trips.fixedToday')} className="trips-chips" role="group">
          {fixed.map((stop) => (
            <button className="trips-chip" key={stop.id} onClick={() => onJump(stop.id)} type="button">
              <span className="trips-chip-face">
                <span aria-hidden="true" className="trips-diamond" />
                <strong>{stop.time}</strong>
                {stop.title}
              </span>
            </button>
          ))}
        </div>
      )}

      <DayMap currentId={currentId} day={day} geometry={trip.geometry} onOpenEntry={openFromMap} />

      <ul className="trips-legend">
        <li><span aria-hidden="true" className="trips-diamond" />{t('trips.tier.fixed')}</li>
        <li><span aria-hidden="true" className="trips-dot" />{t('trips.tier.planned')}</li>
        <li><span aria-hidden="true" className="trips-ring" />{t('trips.legend.free')}</li>
      </ul>

      <ol className="trips-timeline">
        {day.entries.map((entry) => (
          <TimelineEntry
            adcode={trip.adcode}
            current={entry.id === currentId}
            entry={entry}
            key={entry.id}
            onToggleItem={toggleItem}
            openItemIds={openItemIds}
            past={pastIds.has(entry.id)}
          />
        ))}
      </ol>
    </>
  )
}

type TimelineEntryProps = {
  entry: Entry
  adcode: string
  current: boolean
  past: boolean
  openItemIds: ReadonlySet<string>
  onToggleItem: (id: string) => void
}

function TimelineEntry({ entry, adcode, current, past, openItemIds, onToggleItem }: TimelineEntryProps) {
  const strength = entry.kind === 'free' ? 'free' : entry.tier
  return (
    <li
      aria-current={current ? 'time' : undefined}
      className={`trips-entry trips-entry--${strength}${past ? ' trips-entry--past' : ''}`}
      id={entryElementId(entry.id)}
    >
      {entry.kind === 'free' ? (
        <FreeBlock adcode={adcode} block={entry} current={current} onToggleItem={onToggleItem} openItemIds={openItemIds} />
      ) : (
        <>
          <span aria-hidden="true" className={`trips-glyph trips-glyph--${entry.tier}`} />
          <StopCard adcode={adcode} current={current} stop={entry} />
        </>
      )}
    </li>
  )
}
