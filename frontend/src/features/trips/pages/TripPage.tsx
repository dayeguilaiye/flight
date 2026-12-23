import '@fontsource/noto-serif-sc/chinese-simplified-600.css'
import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { Link, Navigate, useParams, useSearchParams } from 'react-router-dom'
import { useI18n } from '../../../shared/i18n/I18nProvider'
import { ChecklistPanel } from '../components/ChecklistPanel'
import { DayPanel } from '../components/DayPanel'
import { entryElementId } from '../components/entryElementId'
import { IconBack } from '../components/icons'
import { NextFixedCard } from '../components/NextFixedCard'
import { SeaMark } from '../components/SeaMark'
import { TabBar, tabElementId, type TripTab } from '../components/TabBar'
import { findTrip } from '../data/trips'
import { dateRange } from '../domain/format'
import { dayProgress, nextFixed, tripPhase, type Clock } from '../domain/schedule'
import { useTripClock } from '../hooks/useTripClock'
import type { Trip } from '../types'
import './trips.css'

const PANEL_ID = 'trips-panel'

/** Where to scroll once the newly selected tab has rendered. */
type PendingScroll = { to: 'panel' } | { to: 'entry'; id: string }

export function TripPage() {
  const { tripId } = useParams()
  const trip = findTrip(tripId)
  return trip ? <TripView key={trip.id} trip={trip} /> : <Navigate replace to="/trips" />
}

function selectedTab(param: string | null, trip: Trip, clock: Clock): TripTab {
  if (param === 'list') return 'list'
  const day = trip.days.findIndex((_, index) => String(index + 1) === param) + 1
  if (day > 0) return day
  const phase = tripPhase(trip, clock)
  return phase.kind === 'ongoing' ? phase.day : 1
}

function scrollToEntry(id: string, behavior: ScrollBehavior) {
  const element = document.getElementById(entryElementId(id))
  if (!element) return
  // Centring something taller than the screen would push its heading out of view.
  const block = element.offsetHeight > window.innerHeight * 0.8 ? 'start' : 'center'
  element.scrollIntoView?.({ behavior, block })
}

function jumpBehavior(): ScrollBehavior {
  return window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth'
}

function TripView({ trip }: { trip: Trip }) {
  const { locale, t } = useI18n()
  const [searchParams, setSearchParams] = useSearchParams()
  const clock = useTripClock(trip.timeZone)
  const tab = selectedTab(searchParams.get('day'), trip, clock)
  const day = tab === 'list' ? undefined : trip.days[tab - 1]
  // Lives here so ticks survive switching tabs; a reload clears them.
  const [ticked, setTicked] = useState<ReadonlySet<string>>(new Set())
  const tabBar = useRef<HTMLDivElement>(null)
  const panel = useRef<HTMLDivElement>(null)
  const pendingScroll = useRef<PendingScroll | null>(null)

  useEffect(() => {
    document.title = t('trips.documentTitle', { city: trip.city })
  }, [locale, t, trip.city])

  // Opening the page during the trip lands on what is happening now. Only on arrival: later clock ticks must not move the page.
  useEffect(() => {
    const currentId = day && dayProgress(day, clock).currentId
    if (currentId) scrollToEntry(currentId, 'auto')
  }, [])

  useLayoutEffect(() => {
    const target = pendingScroll.current
    pendingScroll.current = null
    if (target?.to === 'entry') scrollToEntry(target.id, jumpBehavior())
    if (target?.to === 'panel' && panel.current && tabBar.current) {
      window.scrollTo({ top: window.scrollY + panel.current.getBoundingClientRect().top - tabBar.current.offsetHeight })
    }
  }, [tab])

  function showTab(next: TripTab, scroll: PendingScroll | null) {
    pendingScroll.current = scroll
    setSearchParams((previous) => {
      const params = new URLSearchParams(previous)
      params.set('day', String(next))
      return params
    }, { replace: true })
  }

  function selectTab(next: TripTab) {
    if (next === tab) return
    const stuck = panel.current && tabBar.current
      && panel.current.getBoundingClientRect().top < tabBar.current.getBoundingClientRect().bottom - 1
    showTab(next, stuck ? { to: 'panel' } : null)
  }

  function openEntry(entryTab: TripTab, id: string) {
    if (entryTab === tab) scrollToEntry(id, jumpBehavior())
    else showTab(entryTab, { to: 'entry', id })
  }

  function toggle(id: string) {
    setTicked((previous) => {
      const next = new Set(previous)
      if (!next.delete(id)) next.add(id)
      return next
    })
  }

  const next = nextFixed(trip, clock)

  return (
    <main className="trips">
      <div className="trips-column">
        <Link aria-label={t('trips.back')} className="trips-back" to="/trips"><IconBack size={24} /></Link>

        <header className="trips-hero">
          <div className="trips-hero-top">
            <h1 className="trips-city">{trip.city}</h1>
            <SeaMark />
          </div>
          <p className="trips-hero-line">{dateRange(trip, locale)} · {trip.summary}</p>
        </header>

        {next && (
          <NextFixedCard
            isToday={next.day.date === clock.date}
            next={next}
            onOpen={() => openEntry(trip.days.indexOf(next.day) + 1, next.stop.id)}
          />
        )}

        <TabBar onSelect={selectTab} panelId={PANEL_ID} ref={tabBar} selected={tab} today={clock.date} trip={trip} />

        <div aria-labelledby={tabElementId(tab)} className="trips-panel" id={PANEL_ID} ref={panel} role="tabpanel">
          {day ? (
            <DayPanel clock={clock} day={day} key={day.date} onJump={(id) => openEntry(tab, id)} trip={trip} />
          ) : (
            <ChecklistPanel onToggle={toggle} ticked={ticked} trip={trip} />
          )}
        </div>
      </div>
    </main>
  )
}
