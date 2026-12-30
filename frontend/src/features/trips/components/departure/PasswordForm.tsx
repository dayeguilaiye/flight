import { useId, useState, type FormEvent } from 'react'
import type { DisplayError } from '../../../../shared/api/errors'
import { useI18n } from '../../../../shared/i18n/I18nProvider'
import { translateDisplayError } from '../../../../shared/i18n/errors'
import { IconLock } from '../icons'

type PasswordFormProps = {
  pending: boolean
  error: DisplayError | null
  onSubmit: (password: string) => void
}

export function PasswordForm({ pending, error, onSubmit }: PasswordFormProps) {
  const { t } = useI18n()
  const id = useId()
  const [password, setPassword] = useState('')

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (password && !pending) onSubmit(password)
  }

  return (
    <form className="trips-login" onSubmit={submit}>
      <label className="trips-login-label" htmlFor={id}><IconLock size={18} />{t('trips.departure.password')}</label>
      <input
        aria-describedby={error ? `${id}-error` : undefined}
        aria-invalid={error ? true : undefined}
        autoComplete="current-password"
        className="trips-login-field"
        id={id}
        onChange={(event) => setPassword(event.target.value)}
        type="password"
        value={password}
      />
      {error && <p className="trips-form-error" id={`${id}-error`} role="alert">{translateDisplayError(error, t)}</p>}
      <button className="trips-primary-button" disabled={pending || !password} type="submit">
        {t(pending ? 'trips.departure.signingIn' : 'trips.departure.signIn')}
      </button>
    </form>
  )
}
