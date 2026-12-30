import { PlanIcon, type PlanIconKind } from './PlanIcon'

type Segment = { id: string; label: string; icon?: PlanIconKind }

type SegmentedSwitchProps = {
  /** Accessible name of the group. */
  label: string
  segments: Segment[]
  selectedId: string
  wide?: boolean
  onSelect: (id: string) => void
}

export function SegmentedSwitch({ label, segments, selectedId, wide = false, onSelect }: SegmentedSwitchProps) {
  return (
    <div aria-label={label} className={wide ? 'trips-switch trips-switch--wide' : 'trips-switch'} role="group">
      {segments.map((segment) => (
        <button aria-pressed={segment.id === selectedId} className="trips-switch-segment" key={segment.id} onClick={() => onSelect(segment.id)} type="button">
          {segment.icon && <PlanIcon kind={segment.icon} size={16} />}
          {segment.label}
        </button>
      ))}
    </div>
  )
}
