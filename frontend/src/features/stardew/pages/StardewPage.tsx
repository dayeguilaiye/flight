import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { useI18n } from '../../../shared/i18n/I18nProvider'
import { translateDisplayError } from '../../../shared/i18n/errors'
import { LanguageSwitcher } from '../../../shared/ui/LanguageSwitcher'
import { BundlesTab } from '../components/BundlesTab'
import { ClipsTab } from '../components/ClipsTab'
import { SeasonPicker } from '../components/controls'
import { DateSheet, DaySheet } from '../components/DaySheet'
import { FarmMapTab } from '../components/FarmMapTab'
import { Gate } from '../components/Gate'
import { IconBack, IconBook, IconBundle, IconChevron, IconClips, IconClose, IconLock, IconMap, IconMoon, IconSprout, IconTasks, IconUnlock } from '../components/icons'
import { PlannerTab } from '../components/PlannerTab'
import { SeasonCalendar, weekdayLongKeys } from '../components/SeasonCalendar'
import { Sheet } from '../components/Sheet'
import { TasksTab } from '../components/TasksTab'
import { WikiContext, WikiSheet, type WikiContextValue } from '../components/WikiDetail'
import { WikiTab } from '../components/WikiTab'
import type { Route } from '../data/wiki'
import { wiki } from '../data/wikiIndex'
import { nextDay, weekdayOf } from '../domain/calendar'
import { birthdaysOn, festivalOn, routeTree, type WikiTarget } from '../domain/wiki'
import { useStardew } from '../hooks/useStardew'
import { tabs, type GameDate, type Season, type Tab } from '../types'
import './stardew.css'

const tabIcons = { bundles: IconBundle, tasks: IconTasks, wiki: IconBook, clips: IconClips, planner: IconSprout, map: IconMap }

/** Something for today or tomorrow, shown as a chip under the calendar: a note, a festival or a birthday. */
type Reminder = { key: string; title: string; when: 'today' | 'tomorrow'; season: Season; day: number }

function isTab(value: string | null): value is Tab {
  return tabs.some((tab) => tab === value)
}

export function StardewPage() {
  const { locale, t } = useI18n()
  const stardew = useStardew()
  const { phase, state, actions, pending } = stardew
  const [searchParams, setSearchParams] = useSearchParams()
  const tabParam = searchParams.get('tab')
  const tab: Tab = isTab(tabParam) ? tabParam : 'bundles'
  // null follows the save's current season.
  const [pickedSeason, setPickedSeason] = useState<Season | null>(null)
  const [openDay, setOpenDay] = useState<number | null>(null)
  const [editingDate, setEditingDate] = useState(false)
  const root = useRef<HTMLElement>(null)
  const top = useRef<HTMLElement>(null)
  // On phones the header scrolls away and a one-line bar takes its place; `pinned` is that bar showing.
  const [pinned, setPinned] = useState(false)
  const [calendarOpen, setCalendarOpen] = useState(false)
  // The date before the last "sleep", kept briefly so a stray tap can be undone.
  const [slept, setSlept] = useState<GameDate | null>(null)
  const scrolls = useRef<Record<Tab, number>>({ bundles: 0, tasks: 0, wiki: 0, clips: 0, planner: 0, map: 0 })
  // Wiki entries opened in the bottom sheet; links inside it stack up.
  const [entries, setEntries] = useState<WikiTarget[]>([])
  // A route was just added to the tasks.
  const [added, setAdded] = useState(false)

  useEffect(() => {
    document.title = t('stardew.documentTitle')
  }, [locale, t])

  const collected = useMemo(() => new Set(state?.collected ?? []), [state?.collected])
  const today = state?.date
  const season = pickedSeason ?? today?.season ?? 'spring'
  const canEdit = state?.canEdit ?? false
  const busy = pending !== null

  useEffect(() => {
    const header = top.current
    if (!header || typeof IntersectionObserver === 'undefined') return
    // Where the header is sticky (tablets and up) it never leaves the screen, so the bar never shows.
    const observer = new IntersectionObserver(([entry]) => {
      setPinned(!entry.isIntersecting)
      if (entry.isIntersecting) setCalendarOpen(false)
    })
    observer.observe(header)
    return () => observer.disconnect()
  }, [])

  useEffect(() => {
    if (!calendarOpen) return
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setCalendarOpen(false)
    }
    document.addEventListener('keydown', onKeyDown)
    return () => document.removeEventListener('keydown', onKeyDown)
  }, [calendarOpen])

  useEffect(() => {
    if (!added) return
    const timer = window.setTimeout(() => setAdded(false), 6000)
    return () => window.clearTimeout(timer)
  }, [added])

  useEffect(() => {
    if (!slept) return
    const timer = window.setTimeout(() => setSlept(null), 6000)
    return () => window.clearTimeout(timer)
  }, [slept])

  // The browser's own chrome takes the season's colour, so the page runs to the top edge of a phone.
  useEffect(() => {
    const meta = document.querySelector<HTMLMetaElement>('meta[name="theme-color"]')
    if (!meta || !root.current) return
    const previous = meta.content
    const color = getComputedStyle(root.current).getPropertyValue('--sdv-accent-deep').trim()
    if (color) meta.content = color
    return () => {
      meta.content = previous
    }
  }, [season])

  // Each tab keeps its own place, like the tabs of a phone app.
  useLayoutEffect(() => {
    window.scrollTo({ top: scrolls.current[tab] })
  }, [tab])

  // The player's own notes first, then festivals, then birthdays.
  const reminders = useMemo<Reminder[]>(() => {
    if (!state) return []
    const days = [
      { when: 'today' as const, date: state.date },
      { when: 'tomorrow' as const, date: nextDay(state.date) },
    ]
    const notes = days.flatMap(({ when, date }) =>
      state.events.filter((event) => event.season === date.season && event.day === date.day).map((event) => ({ key: `note-${event.id}`, title: event.title, when, season: date.season, day: date.day })),
    )
    const festivals = days.flatMap(({ when, date }) => {
      const festival = festivalOn(wiki.festivals, date)
      return festival ? [{ key: `festival-${festival.id}`, title: festival.name, when, season: date.season, day: date.day }] : []
    })
    const birthdays = days.flatMap(({ when, date }) =>
      birthdaysOn(wiki.villagers, date).map((villager) => ({ key: `birthday-${villager.id}`, title: t('stardew.wiki.birthdayOf', { name: villager.name }), when, season: date.season, day: date.day })),
    )
    // A festival of several days is mentioned once, on its first day here.
    const seen = new Set<string>()
    return [...notes, ...festivals, ...birthdays].filter((reminder) => !seen.has(reminder.key) && Boolean(seen.add(reminder.key)))
  }, [state, t])

  function selectSeason(next: Season) {
    setPickedSeason(next === today?.season ? null : next)
  }

  function selectTab(next: Tab) {
    if (next === tab) {
      // Tapping the tab you are on goes back to its top.
      scrolls.current[tab] = 0
      window.scrollTo({ top: 0, behavior: 'smooth' })
      return
    }
    scrolls.current[tab] = window.scrollY
    setSearchParams(next === 'bundles' ? {} : { tab: next }, { replace: true })
  }

  function sleep() {
    if (!today) return
    const before = today
    void actions.setDate(nextDay(before)).then((saved) => {
      if (saved) setSlept(before)
    })
  }

  function selectDay(day: number) {
    setCalendarOpen(false)
    setOpenDay(day)
  }

  function openReminder(reminder: { season: Season; day: number }) {
    selectSeason(reminder.season)
    selectDay(reminder.day)
  }

  function goToTab(next: Tab) {
    setEntries([])
    setAdded(false)
    if (next !== tab) selectTab(next)
  }

  function addRoute(route: Route) {
    void actions.addTaskTree(routeTree(route)).then((saved) => {
      if (saved) setAdded(true)
    })
  }

  const wikiContext: WikiContextValue | null =
    state && today
      ? {
          open: (target) => setEntries((current) => [...current, target]),
          today,
          collected,
          tasks: state.tasks,
          canEdit,
          adding: pending === 'task:tree',
          addRoute,
          goToTab,
        }
      : null

  const dateShort = today ? t('stardew.date.short', { season: t(`stardew.season.${today.season}`), day: today.day }) : ''
  const dateFull = today ? t('stardew.date.full', { year: today.year, season: t(`stardew.seasonLong.${today.season}`), day: today.day }) : ''

  // Season, date, the 28 days and the notes for today and tomorrow: in the header, and again under the pinned bar.
  const calendar =
    state && today ? (
      <>
        <div className="sdv-when">
          <SeasonPicker label={t('stardew.seasonLabel')} onChange={selectSeason} today={today.season} value={season} />
          <button
            aria-label={t(canEdit ? 'stardew.date.change' : 'stardew.date.show', { date: dateFull })}
            className="sdv-today"
            onClick={() => {
              setPickedSeason(null)
              if (canEdit) {
                setCalendarOpen(false)
                setEditingDate(true)
              }
            }}
            type="button"
          >
            <span>{t('stardew.date.yearShort', { year: today.year })}</span>
            <strong>{dateShort}</strong>
          </button>
          {canEdit ? (
            <button aria-label={t('stardew.date.sleepLabel')} className="sdv-sleep" disabled={busy} onClick={sleep} type="button">
              <IconMoon size={16} />
              {t('stardew.date.sleep')}
            </button>
          ) : null}
        </div>
        <SeasonCalendar events={state.events} onSelect={selectDay} season={season} today={today} />
        {reminders.length > 0 ? (
          <ul aria-label={t('stardew.reminders')} className="sdv-reminders">
            {reminders.map((reminder) => (
              <li key={reminder.key}>
                <button onClick={() => openReminder(reminder)} type="button">
                  <span className="sdv-reminders__when" data-when={reminder.when}>
                    {t(`stardew.calendar.${reminder.when}`)}
                  </span>
                  {reminder.title}
                </button>
              </li>
            ))}
          </ul>
        ) : null}
      </>
    ) : null

  return (
    <main className="sdv" data-season={season} lang={locale} ref={root}>
      <header className="sdv-top" ref={top}>
        <div className="sdv-bar">
          <Link aria-label={t('common.home')} className="sdv-bar__back" to="/">
            <IconBack size={18} />
            Flight
          </Link>
          <h1>{t('stardew.title')}</h1>
          {phase === 'ready' && state ? (
            canEdit ? (
              <span className="sdv-mode">
                <IconUnlock size={16} />
                {t('stardew.mode.editing')}
              </span>
            ) : (
              <button className="sdv-mode sdv-mode--locked" onClick={stardew.openUnlock} type="button">
                <IconLock size={16} />
                {t('stardew.mode.readOnly')}
              </button>
            )
          ) : null}
        </div>

        {phase === 'ready' && state && today ? (
          <>
            {calendar}
            <nav aria-label={t('stardew.tabsLabel')} className="sdv-tabs">
              {tabs.map((entry) => {
                const TabIcon = tabIcons[entry]
                const open = entry === 'tasks' ? state.tasks.filter((task) => !task.done).length : 0
                return (
                  <button aria-current={tab === entry ? 'page' : undefined} className="sdv-tabs__btn" key={entry} onClick={() => selectTab(entry)} type="button">
                    <TabIcon size={22} />
                    <span>{t(`stardew.tab.${entry}`)}</span>
                    {open > 0 ? (
                      <span aria-label={t('stardew.tasks.openCount', { count: open })} className="sdv-tabs__count">
                        {open}
                      </span>
                    ) : null}
                  </button>
                )
              })}
            </nav>
          </>
        ) : null}
      </header>

      {phase === 'ready' && state && today ? (
        <div className="sdv-pin" data-shown={pinned || undefined} inert={!pinned}>
          <button aria-expanded={calendarOpen} aria-label={t('stardew.pin.label', { date: dateFull })} className="sdv-pin__main" onClick={() => setCalendarOpen(!calendarOpen)} type="button">
            <strong>{dateShort}</strong>
            <span className="sdv-pin__weekday">{t(weekdayLongKeys[weekdayOf(today.day)])}</span>
            {reminders.length > 0 ? (
              <span className="sdv-pin__note">
                <span className="sdv-pin__when">{t(`stardew.calendar.${reminders[0].when}`)}</span>
                <span className="sdv-pin__title">{reminders[0].title}</span>
                {reminders.length > 1 ? <span className="sdv-pin__more">+{reminders.length - 1}</span> : null}
              </span>
            ) : null}
            <IconChevron className="sdv-pin__chevron" size={18} />
          </button>
        </div>
      ) : null}
      {calendarOpen && pinned ? (
        <div className="sdv-drop">
          <div aria-hidden="true" className="sdv-drop__backdrop" onClick={() => setCalendarOpen(false)} />
          <div aria-label={t('stardew.pin.calendar')} className="sdv-drop__panel" role="dialog">
            {calendar}
          </div>
        </div>
      ) : null}

      <div className="sdv-body">
        {phase === 'checking' ? (
          <p className="sdv-empty" role="status">
            {t('stardew.loading')}
          </p>
        ) : null}

        {phase === 'unavailable' ? (
          <section className="sdv-card sdv-gate" role="alert">
            <h2>{t('stardew.unavailable')}</h2>
            {stardew.error ? <p className="sdv-hint">{translateDisplayError(stardew.error, t)}</p> : null}
            <button className="sdv-btn sdv-btn--primary" onClick={() => void stardew.reload()} type="button">
              {t('stardew.retry')}
            </button>
          </section>
        ) : null}

        {phase === 'gate' ? (
          <section className="sdv-card sdv-gate">
            <h2>{t('stardew.gate.title')}</h2>
            <Gate error={stardew.loginError} onSkip={stardew.skip} onSubmit={(password) => void stardew.signIn(password)} pending={pending === 'login'} skipLabel={t('stardew.gate.skip')} />
          </section>
        ) : null}

        {phase === 'ready' && state && today && wikiContext ? (
          <WikiContext.Provider value={wikiContext}>
            {/* Every tab stays mounted, so the room, the folded tasks and the planner's numbers survive a tab switch. */}
            <div hidden={tab !== 'bundles'}>
              <BundlesTab canEdit={canEdit} collected={collected} onToggle={(key, next) => void actions.setCollected(key, next)} season={season} />
            </div>
            <div hidden={tab !== 'tasks'}>
              <TasksTab actions={actions} busy={busy} canEdit={canEdit} tasks={state.tasks} />
            </div>
            <div hidden={tab !== 'wiki'}>
              <WikiTab active={tab === 'wiki'} />
            </div>
            <div hidden={tab !== 'clips'}>
              <ClipsTab actions={actions} busy={busy} canEdit={canEdit} clips={state.clips} />
            </div>
            <div hidden={tab !== 'planner'}>
              <PlannerTab season={season} today={today} />
            </div>
            <div hidden={tab !== 'map'}>
              <FarmMapTab active={tab === 'map'} />
            </div>
            <footer className="sdv-foot">
              <LanguageSwitcher />
              {canEdit ? (
                <button className="sdv-btn sdv-btn--small" onClick={() => void stardew.signOut()} type="button">
                  {t('stardew.mode.signOut')}
                </button>
              ) : null}
              <p>{t('stardew.footnote')}</p>
            </footer>
            {entries.length > 0 ? <WikiSheet onBack={() => setEntries((current) => current.slice(0, -1))} onClose={() => setEntries([])} stack={entries} /> : null}
          </WikiContext.Provider>
        ) : null}
      </div>

      {phase === 'ready' && stardew.error ? (
        <div className="sdv-toast" role="alert">
          <p>{translateDisplayError(stardew.error, t)}</p>
          <button aria-label={t('stardew.close')} className="sdv-icon-btn" onClick={stardew.dismissError} type="button">
            <IconClose size={18} />
          </button>
        </div>
      ) : null}

      {phase === 'ready' && added && !stardew.error ? (
        <div className="sdv-toast sdv-toast--note" role="status">
          <p>{t('stardew.wiki.route.added')}</p>
          <button className="sdv-toast__action" onClick={() => goToTab('tasks')} type="button">
            {t('stardew.wiki.route.look')}
          </button>
        </div>
      ) : null}

      {phase === 'ready' && slept && today && !stardew.error && !added ? (
        <div className="sdv-toast sdv-toast--note" role="status">
          <p>{t('stardew.date.slept', { date: dateShort })}</p>
          <button
            className="sdv-toast__action"
            onClick={() => {
              void actions.setDate(slept)
              setSlept(null)
            }}
            type="button"
          >
            {t('stardew.undo')}
          </button>
        </div>
      ) : null}

      {phase === 'ready' && state && today && openDay !== null ? (
        <DaySheet
          actions={actions}
          busy={busy}
          canEdit={canEdit}
          day={openDay}
          events={state.events}
          onClose={() => setOpenDay(null)}
          onOpenEntry={(target) => {
            setOpenDay(null)
            setEntries([target])
          }}
          season={season}
          today={today}
        />
      ) : null}
      {phase === 'ready' && today && editingDate && canEdit ? <DateSheet busy={busy} onClose={() => setEditingDate(false)} onSave={actions.setDate} today={today} /> : null}
      {phase === 'ready' && stardew.unlocking && !canEdit ? (
        <Sheet onClose={stardew.closeUnlock} title={t('stardew.gate.title')}>
          <Gate error={stardew.loginError} onSkip={stardew.closeUnlock} onSubmit={(password) => void stardew.signIn(password)} pending={pending === 'login'} skipLabel={t('stardew.gate.stay')} />
        </Sheet>
      ) : null}
    </main>
  )
}
