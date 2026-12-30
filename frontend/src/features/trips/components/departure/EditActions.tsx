import type { DisplayError } from '../../../../shared/api/errors'
import { useI18n } from '../../../../shared/i18n/I18nProvider'
import { translateDisplayError } from '../../../../shared/i18n/errors'
import { IconSave, IconUndo } from '../icons'

type EditActionsProps = {
  pending: boolean
  error: DisplayError | null
  onDiscard: () => void
  onSave: () => void
}

export function EditActions({ pending, error, onDiscard, onSave }: EditActionsProps) {
  const { t } = useI18n()
  return (
    <div className="trips-edit-actions">
      <div className="trips-edit-buttons">
        <button className="trips-text-button" disabled={pending} onClick={onDiscard} type="button">
          <IconUndo size={18} />{t('trips.departure.restore')}
        </button>
        <button className="trips-primary-button" disabled={pending} onClick={onSave} type="button">
          <IconSave size={18} />{t('trips.departure.save')}
        </button>
      </div>
      {error && <p className="trips-form-error" role="alert">{translateDisplayError(error, t)}</p>}
    </div>
  )
}
