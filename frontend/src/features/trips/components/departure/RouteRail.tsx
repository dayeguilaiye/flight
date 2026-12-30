import { Fragment } from 'react'
import { chosenOption, effectiveMinutes, isEdited, legKey, optionKey, type Choices, type Minutes, type MinutesSources, type Plan, type Schedule } from '../../domain/departure'
import { MinutesStepper } from './MinutesStepper'
import { MomentTime } from './MomentTime'
import { SegmentedSwitch } from './SegmentedSwitch'

type RouteRailProps = {
  plan: Plan
  schedule: Schedule
  choices: Choices
  sources: MinutesSources
  onChoose: (legKey: string, optionId: string) => void
  onEdit: (key: string, value: number, fallback: Minutes) => void
}

/** The way from home to the anchor: each leg's length, and the moment it ends. */
export function RouteRail({ plan, schedule, choices, sources, onChoose, onEdit }: RouteRailProps) {
  return (
    <ol className="trips-route">
      {plan.legs.map((leg, index) => {
        const option = chosenOption(plan, leg, choices)
        const key = optionKey(plan, leg, option)
        const last = index === plan.legs.length - 1
        const end = last ? plan.anchor : leg.arrive ?? ''
        return (
          <Fragment key={leg.id}>
            <li className="trips-route-leg">
              <div className="trips-minutes-row">
                {leg.options.length > 1 ? (
                  <SegmentedSwitch label={end} onSelect={(id) => onChoose(legKey(plan, leg), id)} segments={leg.options} selectedId={option.id} />
                ) : (
                  <span className="trips-minutes-label">{option.label}</span>
                )}
                <MinutesStepper
                  edited={isEdited(key, option.minutes, sources)}
                  key={key}
                  label={option.label}
                  onChange={(value) => onEdit(key, value, option.minutes)}
                  value={effectiveMinutes(key, option.minutes, sources)}
                />
              </div>
            </li>
            <li className="trips-route-node">
              <span aria-hidden="true" className={last ? 'trips-diamond trips-route-mark' : 'trips-ring trips-route-mark'} />
              <MomentTime className="trips-route-time" moment={schedule.arrivals[index]} />
              <span className="trips-route-label">{end}</span>
            </li>
          </Fragment>
        )
      })}
    </ol>
  )
}
