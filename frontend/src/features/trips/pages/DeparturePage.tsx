import '@fontsource/noto-serif-sc/chinese-simplified-600.css'
import { useEffect, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { useI18n } from '../../../shared/i18n/I18nProvider'
import { translateDisplayError } from '../../../shared/i18n/errors'
import { Calculator } from '../components/departure/Calculator'
import { PasswordForm } from '../components/departure/PasswordForm'
import { IconBack } from '../components/icons'
import { departurePlaces } from '../data/departurePlans'
import { parseTime, type Choices } from '../domain/departure'
import { useDeparture } from '../hooks/useDeparture'
import './trips.css'
import './departure.css'

export function DeparturePage() {
  const { locale, t } = useI18n()
  const [searchParams, setSearchParams] = useSearchParams()
  const departure = useDeparture()
  // Not read back from the URL on every change: the router updates in a transition, and a controlled
  // time field that is briefly handed its old value drops the digits being typed.
  const [time, setTime] = useState(() => {
    const at = searchParams.get('at')
    return parseTime(at) === null ? '' : at ?? ''
  })
  // Lives here, like the edits in the hook, so signing in again after the session ends keeps it.
  const [choices, setChoices] = useState<Choices>({})

  const planId = searchParams.get('plan')
  const place = departurePlaces.find(({ plans }) => plans.some(({ id }) => id === planId)) ?? departurePlaces[0]
  const plan = place.plans.find(({ id }) => id === planId) ?? place.plans[0]

  useEffect(() => {
    document.title = t('trips.documentTitle', { city: t('trips.tools.departure') })
  }, [locale, t])

  function setParam(name: 'plan' | 'at', value: string) {
    setSearchParams((previous) => {
      const params = new URLSearchParams(previous)
      if (value) params.set(name, value)
      else params.delete(name)
      return params
    }, { replace: true })
  }

  return (
    <main className="trips">
      <div className="trips-column">
        <Link aria-label={t('trips.departure.back')} className="trips-back" to="/trips"><IconBack size={24} /></Link>
        <h1 className="trips-list-title trips-departure-title">{t('trips.tools.departure')}</h1>

        {departure.phase === 'loading' && <p className="trips-hint" role="status">{t('trips.departure.loading')}</p>}

        {departure.phase === 'login' && (
          <PasswordForm error={departure.error} onSubmit={(password) => void departure.signIn(password)} pending={departure.pending === 'login'} />
        )}

        {departure.phase === 'unavailable' && (
          <div className="trips-unavailable" role="alert">
            <p className="trips-unavailable-title">{t('trips.departure.unavailable')}</p>
            {departure.error && <p className="trips-hint">{translateDisplayError(departure.error, t)}</p>}
            <button className="trips-primary-button" onClick={() => void departure.reload()} type="button">{t('trips.departure.retry')}</button>
          </div>
        )}

        {departure.phase === 'ready' && (
          <Calculator
            choices={choices}
            departure={departure}
            onChoose={(legKey, optionId) => setChoices((current) => ({ ...current, [legKey]: optionId }))}
            onSelectPlan={(id) => {
              departure.clearError()
              setParam('plan', id)
            }}
            onTimeChange={(next) => {
              setTime(next)
              setParam('at', next)
            }}
            place={place}
            plan={plan}
            time={time}
          />
        )}
      </div>
    </main>
  )
}
