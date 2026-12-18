import type { ReactNode } from 'react'
import { useI18n } from '../../../shared/i18n/I18nProvider'
import { players, seasons, type Player, type Season } from '../types'

type StepperProps = {
  label: string
  value: number
  min: number
  max: number
  onChange: (value: number) => void
  format?: (value: number) => string
}

/** A labelled number with large minus and plus buttons, friendlier than typing on a phone. */
export function Stepper({ label, value, min, max, onChange, format }: StepperProps) {
  const { t } = useI18n()
  return (
    <div aria-label={label} className="sdv-stepper" role="group">
      <span className="sdv-stepper__label">{label}</span>
      <button aria-label={t('stardew.decrease', { label })} className="sdv-stepper__btn" disabled={value <= min} onClick={() => onChange(value - 1)} type="button">
        −
      </button>
      <output className="sdv-stepper__value">{format ? format(value) : value}</output>
      <button aria-label={t('stardew.increase', { label })} className="sdv-stepper__btn" disabled={value >= max} onClick={() => onChange(value + 1)} type="button">
        +
      </button>
    </div>
  )
}

type ToggleChipProps = { pressed: boolean; onChange: (pressed: boolean) => void; children: ReactNode }

export function ToggleChip({ pressed, onChange, children }: ToggleChipProps) {
  return (
    <button aria-pressed={pressed} className="sdv-chip" onClick={() => onChange(!pressed)} type="button">
      {children}
    </button>
  )
}

type SeasonPickerProps = { value: Season; onChange: (season: Season) => void; label: string; today?: Season }

/** The four seasons as a single-choice group. `today` marks the save's current season. */
export function SeasonPicker({ value, onChange, label, today }: SeasonPickerProps) {
  const { t } = useI18n()
  return (
    <div aria-label={label} className="sdv-seasons" role="radiogroup">
      {seasons.map((season) => (
        <button
          aria-checked={value === season}
          aria-label={t(`stardew.seasonLong.${season}`)}
          className="sdv-seasons__btn"
          data-season={season}
          data-today={today === season || undefined}
          key={season}
          onClick={() => onChange(season)}
          role="radio"
          type="button"
        >
          {t(`stardew.season.${season}`)}
        </button>
      ))}
    </div>
  )
}

/** Small season marks showing when an item can be obtained. */
export function SeasonMarks({ available }: { available: readonly Season[] }) {
  const { t } = useI18n()
  const label = available.map((season) => t(`stardew.seasonLong.${season}`)).join(t('stardew.listSeparator'))
  return (
    <span aria-label={t('stardew.bundles.availableIn', { seasons: label })} className="sdv-marks" role="img">
      {seasons.map((season) => (
        <span aria-hidden="true" className="sdv-marks__mark" data-on={available.includes(season) || undefined} data-season={season} key={season}>
          {t(`stardew.season.${season}`)}
        </span>
      ))}
    </span>
  )
}

/** A short buzz where the phone offers one (Android); a tick should feel like a tick. */
export function buzz() {
  if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') navigator.vibrate(8)
}

export function formatGold(value: number): string {
  return `${Math.round(value).toLocaleString('en-US')}g`
}

type PlayerPickerProps = {
  label: string
  /** The chosen player, or 0 for nobody. */
  value: number
  onChange: (player: number) => void
  /** What choosing nobody means here. */
  noneLabel: string
  /** A player the value falls back to while it is 0; its dot is ringed, not filled in. */
  fallback?: number
  disabled?: boolean
}

/** Up to four co-op players as colored dots, plus nobody, as a single-choice group. */
export function PlayerPicker({ label, value, onChange, noneLabel, fallback = 0, disabled }: PlayerPickerProps) {
  const { t } = useI18n()
  return (
    <div aria-label={label} className="sdv-players" role="radiogroup">
      {[0, ...players].map((player) => (
        <button
          aria-checked={value === player}
          aria-label={player === 0 ? noneLabel : t(`stardew.players.name.${player as Player}`)}
          className="sdv-players__btn"
          data-fallback={(value === 0 && player !== 0 && fallback === player) || undefined}
          data-player={player}
          disabled={disabled}
          key={player}
          onClick={() => onChange(player)}
          role="radio"
          type="button"
        >
          <span aria-hidden="true" className="sdv-players__dot" />
        </button>
      ))}
    </div>
  )
}
