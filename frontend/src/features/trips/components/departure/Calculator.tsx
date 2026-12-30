import { useEffect, useId, useState } from 'react'
import { useI18n } from '../../../../shared/i18n/I18nProvider'
import { departurePlaces } from '../../data/departurePlans'
import {
  afterKey, effectiveMinutes, isEdited, parseTime, planEdits, scheduleFor, type Choices, type DeparturePlace, type Plan,
} from '../../domain/departure'
import type { useDeparture } from '../../hooks/useDeparture'
import { IconLogOut } from '../icons'
import { EditActions } from './EditActions'
import { LeaveCard } from './LeaveCard'
import { MinutesStepper } from './MinutesStepper'
import { PlanIcon } from './PlanIcon'
import { RouteRail } from './RouteRail'
import { SegmentedSwitch } from './SegmentedSwitch'

const SAVED_NOTICE_MS = 2000

type CalculatorProps = {
  departure: ReturnType<typeof useDeparture>
  place: DeparturePlace
  plan: Plan
  /** As the time field holds it: `HH:MM`, or empty. */
  time: string
  choices: Choices
  onSelectPlan: (id: string) => void
  onTimeChange: (time: string) => void
  onChoose: (legKey: string, optionId: string) => void
}

export function Calculator({ departure, place, plan, time, choices, onSelectPlan, onTimeChange, onChoose }: CalculatorProps) {
  const { t } = useI18n()
  const timeId = useId()
  const [savedPlanId, setSavedPlanId] = useState<string | null>(null)

  useEffect(() => {
    if (!savedPlanId) return
    const timer = window.setTimeout(() => setSavedPlanId(null), SAVED_NOTICE_MS)
    return () => window.clearTimeout(timer)
  }, [savedPlanId])

  const { after } = plan
  const at = parseTime(time)
  const schedule = scheduleFor(plan, at, choices, departure)
  const edits = planEdits(plan, departure)
  const hasEdits = Object.keys(edits).length > 0

  function selectPlace(next: DeparturePlace) {
    if (next.id === place.id) return
    // Going from one airport to the other keeps "pick someone up" selected.
    onSelectPlan((next.plans[place.plans.indexOf(plan)] ?? next.plans[0]).id)
  }

  async function save() {
    setSavedPlanId(null)
    if (await departure.save(edits)) setSavedPlanId(plan.id)
  }

  return (
    <>
      <ul className="trips-places">
        {departurePlaces.map((candidate) => (
          <li key={candidate.id}>
            <button aria-pressed={candidate.id === place.id} className="trips-place-chip" onClick={() => selectPlace(candidate)} type="button">
              <PlanIcon kind={candidate.icon} size={18} />{candidate.label}
            </button>
          </li>
        ))}
      </ul>

      {place.plans.length > 1 && (
        <SegmentedSwitch
          label={place.label}
          onSelect={onSelectPlan}
          segments={place.plans.map(({ id, purpose }) => ({ id, label: purpose ?? '' }))}
          selectedId={plan.id}
          wide
        />
      )}

      <div className="trips-time-entry">
        <label className="trips-time-label" htmlFor={timeId}>{plan.input}</label>
        <input className={time ? 'trips-time-field' : 'trips-time-field trips-time-field--empty'} id={timeId} onChange={(event) => onTimeChange(event.target.value)} type="time" value={time} />
      </div>

      {after && (
        <div className="trips-minutes-row">
          <span className="trips-minutes-label">{after.label}</span>
          <MinutesStepper
            edited={isEdited(afterKey(plan), after.minutes, departure)}
            key={plan.id}
            label={after.label}
            onChange={(value) => departure.edit(afterKey(plan), value, after.minutes)}
            value={effectiveMinutes(afterKey(plan), after.minutes, departure)}
          />
        </div>
      )}

      <div aria-live="polite" className="trips-result">
        <LeaveCard hasTime={at !== null} schedule={schedule} />
        <RouteRail choices={choices} key={plan.id} onChoose={onChoose} onEdit={departure.edit} plan={plan} schedule={schedule} sources={departure} />
      </div>

      {hasEdits && (
        <EditActions error={departure.error} onDiscard={() => departure.discard(edits)} onSave={() => void save()} pending={departure.pending === 'save'} />
      )}
      <p className="trips-saved" role="status">{!hasEdits && savedPlanId === plan.id ? t('trips.departure.saved') : ''}</p>
      {schedule.incomplete && <p className="trips-hint">{t('trips.departure.fillHint')}</p>}

      <button className="trips-text-button trips-sign-out" disabled={departure.pending !== null} onClick={() => void departure.signOut()} type="button">
        <IconLogOut size={18} />{t('trips.departure.signOut')}
      </button>
    </>
  )
}
