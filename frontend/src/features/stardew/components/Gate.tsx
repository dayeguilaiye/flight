import { useId, useState, type FormEvent } from 'react'
import type { DisplayError } from '../../../shared/api/errors'
import { useI18n } from '../../../shared/i18n/I18nProvider'
import { translateDisplayError } from '../../../shared/i18n/errors'

type GateProps = {
  pending: boolean
  error: DisplayError | null
  onSubmit: (password: string) => void
  /** Continue without the password. */
  onSkip: () => void
  skipLabel: string
}

/** The password form: the password unlocks editing, skipping keeps the page read-only. */
export function Gate({ pending, error, onSubmit, onSkip, skipLabel }: GateProps) {
  const { t } = useI18n()
  const id = useId()
  const [password, setPassword] = useState('')

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (password) onSubmit(password)
  }

  return (
    <form className="sdv-form" onSubmit={submit}>
      <p className="sdv-hint">{t('stardew.gate.body')}</p>
      <div className="sdv-field">
        <label className="sdv-label" htmlFor={`${id}-password`}>
          {t('stardew.gate.password')}
        </label>
        <input
          aria-describedby={error ? `${id}-error` : undefined}
          aria-invalid={error ? true : undefined}
          autoComplete="current-password"
          className="sdv-input"
          data-autofocus
          id={`${id}-password`}
          onChange={(event) => setPassword(event.target.value)}
          type="password"
          value={password}
        />
        {error ? (
          <p className="sdv-error" id={`${id}-error`} role="alert">
            {translateDisplayError(error, t)}
          </p>
        ) : null}
      </div>
      <button className="sdv-btn sdv-btn--primary" disabled={pending || !password} type="submit">
        {pending ? t('stardew.gate.submitting') : t('stardew.gate.submit')}
      </button>
      <button className="sdv-btn sdv-btn--quiet" onClick={onSkip} type="button">
        {skipLabel}
      </button>
    </form>
  )
}
