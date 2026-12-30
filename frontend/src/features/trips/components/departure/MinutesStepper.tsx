import { useState } from 'react'
import { useI18n } from '../../../../shared/i18n/I18nProvider'
import { MAX_MINUTES, type Minutes } from '../../domain/departure'
import { IconMinus, IconPlus } from '../icons'

const STEP = 5

type MinutesStepperProps = {
  /** What the minutes are for; part of every control's accessible name. */
  label: string
  value: Minutes
  edited: boolean
  onChange: (value: number) => void
}

function clamp(value: number): number {
  return Math.min(MAX_MINUTES, Math.max(0, value))
}

export function MinutesStepper({ label, value, edited, onChange }: MinutesStepperProps) {
  const { t } = useI18n()
  // True while the field has been emptied to type something else; the value itself stays until a number arrives.
  const [emptied, setEmptied] = useState(false)

  function change(next: number) {
    setEmptied(false)
    onChange(clamp(next))
  }

  function type(text: string) {
    const digits = text.replace(/\D/g, '')
    if (digits) change(Number(digits))
    else setEmptied(true)
  }

  const state = value === null ? ' trips-stepper-value--unset' : edited ? ' trips-stepper-value--edited' : ''

  return (
    <div className="trips-stepper">
      <button aria-label={t('trips.departure.decrease', { label })} className="trips-stepper-button" disabled={value === null || value <= 0} onClick={() => change((value ?? 0) - STEP)} type="button">
        <IconMinus size={18} />
      </button>
      <input
        aria-label={t('trips.departure.minutesOf', { label })}
        autoComplete="off"
        className={`trips-stepper-value${state}`}
        inputMode="numeric"
        onBlur={() => setEmptied(false)}
        onChange={(event) => type(event.target.value)}
        onFocus={(event) => event.target.select()}
        placeholder={value === null ? '?' : undefined}
        type="text"
        value={emptied || value === null ? '' : String(value)}
      />
      <span className="trips-stepper-unit">{t('trips.departure.unit')}</span>
      <button aria-label={t('trips.departure.increase', { label })} className="trips-stepper-button" disabled={value !== null && value >= MAX_MINUTES} onClick={() => change((value ?? 0) + STEP)} type="button">
        <IconPlus size={18} />
      </button>
    </div>
  )
}
