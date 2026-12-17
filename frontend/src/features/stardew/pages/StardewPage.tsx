import { useEffect, useMemo, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { useI18n } from '../../../shared/i18n/I18nProvider'
import { translateDisplayError } from '../../../shared/i18n/errors'
import { LanguageSwitcher } from '../../../shared/ui/LanguageSwitcher'
import { BundlesTab } from '../components/BundlesTab'
import { ClipsTab } from '../components/ClipsTab'
import { SeasonPicker } from '../components/controls'
import { DateSheet, DaySheet } from '../components/DaySheet'
import { Gate } from '../components/Gate'
import { IconBack, IconBundle, IconClips, IconClose, IconLock, IconMoon, IconSprout, IconTasks, IconUnlock } from '../components/icons'
import { PlannerTab } from '../components/PlannerTab'
import { SeasonCalendar } from '../components/SeasonCalendar'
import { Sheet } from '../components/Sheet'
import { TasksTab } from '../components/TasksTab'
import { nextDay } from '../domain/calendar'
import { countOpen } from '../domain/tasks'
import { useStardew } from '../hooks/useStardew'
import { tabs, type Season, type Tab } from '../types'
import './stardew.css'

const tabIcons = { bundles: IconBundle, tasks: IconTasks, clips: IconClips, planner: IconSprout }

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

  useEffect(() => {
    document.title = t('stardew.documentTitle')
  }, [locale, t])

  const collected = useMemo(() => new Set(state?.collected ?? []), [state?.collected])
  const today = state?.date
  const season = pickedSeason ?? today?.season ?? 'spring'
  const canEdit = state?.canEdit ?? false
  const busy = pending !== null

  const reminders = useMemo(() => {
    if (!state) return []
    const tomorrow = nextDay(state.date)
    return [
      ...state.events.filter((event) => event.season === state.date.season && event.day === state.date.day).map((event) => ({ event, when: 'today' as const })),
      ...state.events.filter((event) => event.season === tomorrow.season && event.day === tomorrow.day).map((event) => ({ event, when: 'tomorrow' as const })),
    ]
  }, [state])

  function selectSeason(next: Season) {
    setPickedSeason(next === today?.season ? null : next)
  }

  function selectTab(next: Tab) {
    setSearchParams(next === 'bundles' ? {} : { tab: next }, { replace: true })
    window.scrollTo({ top: 0 })
  }

  function openReminder(event: { season: Season; day: number }) {
    selectSeason(event.season)
    setOpenDay(event.day)
  }

  return (
    <main className="sdv" data-season={season} lang={locale}>
      <header className="sdv-top">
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
            <div className="sdv-when">
              <SeasonPicker label={t('stardew.seasonLabel')} onChange={selectSeason} today={today.season} value={season} />
              <button
                aria-label={t(canEdit ? 'stardew.date.change' : 'stardew.date.show', { date: t('stardew.date.full', { year: today.year, season: t(`stardew.seasonLong.${today.season}`), day: today.day }) })}
                className="sdv-today"
                onClick={() => {
                  setPickedSeason(null)
                  if (canEdit) setEditingDate(true)
                }}
                type="button"
              >
                <span>{t('stardew.date.yearShort', { year: today.year })}</span>
                <strong>{t('stardew.date.short', { season: t(`stardew.season.${today.season}`), day: today.day })}</strong>
              </button>
              {canEdit ? (
                <button aria-label={t('stardew.date.sleepLabel')} className="sdv-sleep" disabled={busy} onClick={() => void actions.setDate(nextDay(today))} type="button">
                  <IconMoon size={16} />
                  {t('stardew.date.sleep')}
                </button>
              ) : null}
            </div>
            <SeasonCalendar events={state.events} onSelect={setOpenDay} season={season} today={today} />
            {reminders.length > 0 ? (
              <ul aria-label={t('stardew.reminders')} className="sdv-reminders">
                {reminders.map(({ event, when }) => (
                  <li key={event.id}>
                    <button onClick={() => openReminder(event)} type="button">
                      <span className="sdv-reminders__when" data-when={when}>
                        {t(`stardew.calendar.${when}`)}
                      </span>
                      {event.title}
                    </button>
                  </li>
                ))}
              </ul>
            ) : null}
            <nav aria-label={t('stardew.tabsLabel')} className="sdv-tabs">
              {tabs.map((entry) => {
                const TabIcon = tabIcons[entry]
                const open = entry === 'tasks' ? countOpen(state.tasks) : 0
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

        {phase === 'ready' && state && today ? (
          <>
            {tab === 'bundles' ? <BundlesTab canEdit={canEdit} collected={collected} onToggle={(key, next) => void actions.setCollected(key, next)} season={season} /> : null}
            {tab === 'tasks' ? <TasksTab actions={actions} busy={busy} canEdit={canEdit} tasks={state.tasks} /> : null}
            {tab === 'clips' ? <ClipsTab actions={actions} busy={busy} canEdit={canEdit} clips={state.clips} /> : null}
            {tab === 'planner' ? <PlannerTab season={season} today={today} /> : null}
            <footer className="sdv-foot">
              <LanguageSwitcher />
              {canEdit ? (
                <button className="sdv-btn sdv-btn--small" onClick={() => void stardew.signOut()} type="button">
                  {t('stardew.mode.signOut')}
                </button>
              ) : null}
              <p>{t('stardew.footnote')}</p>
            </footer>
          </>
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

      {phase === 'ready' && state && today && openDay !== null ? (
        <DaySheet actions={actions} busy={busy} canEdit={canEdit} day={openDay} events={state.events} onClose={() => setOpenDay(null)} season={season} today={today} />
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
