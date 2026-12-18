import type { ReactNode } from 'react'
import { useI18n } from '../../../shared/i18n/I18nProvider'
import { wiki } from '../data/wikiIndex'
import type { Service } from '../data/wiki'
import { nextDay, weekdayOf } from '../domain/calendar'
import { birthdaysWithin, closureException, daysLeftInSeason, nextFestival, nextSeason, onlyOn, seasonOnlyMissing, shutOn, type ShutDay } from '../domain/wiki'
import { festivalDate, ItemChip, relativeDay, useWiki, WikiLink } from './WikiDetail'
import { weekdayLongKeys } from './SeasonCalendar'

/** A festival shows up this many days ahead; birthdays this many. */
const festivalHorizon = 7
const birthdayHorizon = 3
/** From this many days left, the season's last chances are said with some urgency. */
const urgentDays = 3

function TodayCard({ title, note, urgent, children }: { title: string; note?: string; urgent?: boolean; children: ReactNode }) {
  return (
    <section className="sdv-card sdv-wiki-today" data-urgent={urgent || undefined}>
      <header className="sdv-wiki-today__head">
        <h3>{title}</h3>
        {note ? <p>{note}</p> : null}
      </header>
      {children}
    </section>
  )
}

type ServiceLinesProps = {
  services: readonly Service[]
  extra?: (service: Service) => string
  /** Lists of shut services also say when the closure has an exception ("下雨的周六照常开"). */
  exceptions?: boolean
}

function ServiceLines({ services, extra, exceptions = false }: ServiceLinesProps) {
  const { t } = useI18n()
  return (
    <ul className="sdv-wiki-lines">
      {services.map((service) => {
        const exception = exceptions ? closureException(service) : null
        return (
          <li key={service.id}>
            <WikiLink className="sdv-wiki-line" target={{ kind: 'service', id: service.id }}>
              <strong>{service.name}</strong>
              <span>{extra ? extra(service) : service.needs.slice(0, 2).join(t('stardew.listSeparator'))}</span>
              {exception ? <span className="sdv-wiki-line__note">{exception}</span> : null}
            </WikiLink>
          </li>
        )
      })}
    </ul>
  )
}

function ShutLines({ shut, tomorrow = false }: { shut: ShutDay; tomorrow?: boolean }) {
  const { t } = useI18n()
  if (shut.festival) {
    return (
      <WikiLink className="sdv-wiki-line sdv-wiki-line--strong" target={{ kind: 'festival', id: shut.festival.id }}>
        <strong>{t(tomorrow ? 'stardew.wiki.today.festivalShutTomorrow' : 'stardew.wiki.today.festivalShut', { name: shut.festival.name })}</strong>
      </WikiLink>
    )
  }
  return <ServiceLines exceptions services={shut.services} />
}

/** What today's date means for the player: what is shut, what is on, whose birthday, what the season is about to take away. */
export function WikiToday() {
  const { t } = useI18n()
  const { today, collected, goToTab } = useWiki()
  const tomorrow = nextDay(today)
  const seasonName = t(`stardew.seasonLong.${today.season}`)
  const daysLeft = daysLeftInSeason(today)

  const shutToday = shutOn(wiki, today)
  const shutTomorrow = shutOn(wiki, tomorrow)
  const onlyToday = onlyOn(wiki.services, today)
  const festival = nextFestival(wiki.festivals, today, festivalHorizon)
  const birthdays = birthdaysWithin(wiki.villagers, today, birthdayHorizon)
  const missing = seasonOnlyMissing(wiki.rooms, collected, today.season)

  const headline = [
    t('stardew.date.short', { season: t(`stardew.season.${today.season}`), day: today.day }),
    t(weekdayLongKeys[weekdayOf(today.day)]),
    daysLeft === 0 ? t('stardew.wiki.today.lastDay', { season: seasonName }) : t('stardew.wiki.today.untilSeason', { season: t(`stardew.seasonLong.${nextSeason(today.season)}`), count: daysLeft }),
  ].join(' · ')

  const shutTodayHas = shutToday.festival !== null || shutToday.services.length > 0
  const shutTomorrowHas = shutTomorrow.festival !== null || shutTomorrow.services.length > 0

  return (
    <div className="sdv-wiki-today-list">
      <p className="sdv-wiki-headline">{headline}</p>

      {shutTodayHas ? (
        <TodayCard title={t('stardew.wiki.today.shut')}>
          <ShutLines shut={shutToday} />
        </TodayCard>
      ) : wiki.services.length > 0 ? (
        <p className="sdv-wiki-quiet">{t('stardew.wiki.today.allOpen')}</p>
      ) : null}

      {shutTomorrowHas ? (
        <TodayCard note={t('stardew.wiki.today.shutTomorrowNote')} title={t('stardew.wiki.today.shutTomorrow')}>
          <ShutLines shut={shutTomorrow} tomorrow />
        </TodayCard>
      ) : null}

      {onlyToday.length > 0 ? (
        <TodayCard title={t('stardew.wiki.today.onlyToday')}>
          <ServiceLines extra={(service) => [service.place, service.hours].filter(Boolean).join(' · ')} services={onlyToday} />
        </TodayCard>
      ) : null}

      {festival ? (
        <TodayCard title={t('stardew.wiki.today.festival')}>
          <WikiLink className="sdv-wiki-line" target={{ kind: 'festival', id: festival.entry.id }}>
            <strong>{[relativeDay(t, festival.inDays), festival.entry.name, festival.entry.hours, festival.entry.place].join(' · ')}</strong>
            <span>{festival.inDays > 1 ? `${festivalDate(t, festival.entry)} · ${festival.entry.summary}` : festival.entry.summary}</span>
          </WikiLink>
        </TodayCard>
      ) : null}

      {birthdays.length > 0 ? (
        <TodayCard title={t('stardew.wiki.today.birthdays')}>
          <ul className="sdv-wiki-lines">
            {birthdays.map(({ entry, inDays }) => (
              <li key={entry.id}>
                <WikiLink className="sdv-wiki-line" target={{ kind: 'villager', id: entry.id }}>
                  <strong>
                    {entry.name}
                    <span className="sdv-wiki-when" data-today={inDays === 0 || undefined}>
                      {relativeDay(t, inDays)}
                    </span>
                  </strong>
                  <span>{t('stardew.wiki.today.loves', { items: entry.loves.slice(0, 3).join(t('stardew.listSeparator')) })}</span>
                </WikiLink>
              </li>
            ))}
          </ul>
        </TodayCard>
      ) : null}

      {missing.length > 0 ? (
        <TodayCard
          note={
            daysLeft === 0
              ? t('stardew.wiki.today.missingLastDay', { season: seasonName })
              : daysLeft <= urgentDays
                ? t('stardew.wiki.today.missingUrgent', { season: seasonName, count: daysLeft })
                : t('stardew.wiki.today.missingNote', { season: seasonName })
          }
          title={t('stardew.wiki.today.missing', { count: missing.length })}
          urgent={daysLeft <= urgentDays}
        >
          <ul className="sdv-wiki-chips">
            {missing.slice(0, 5).map((name) => (
              <li key={name}>
                <ItemChip name={name} />
              </li>
            ))}
            {missing.length > 5 ? <li className="sdv-wiki-chips__more">{t('stardew.wiki.more', { count: missing.length - 5 })}</li> : null}
          </ul>
          <button className="sdv-btn sdv-btn--small" onClick={() => goToTab('bundles')} type="button">
            {t('stardew.wiki.today.toBundles')}
          </button>
        </TodayCard>
      ) : null}
    </div>
  )
}
