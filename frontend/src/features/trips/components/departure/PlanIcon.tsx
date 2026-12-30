import type { DeparturePlace, LegOption } from '../../domain/departure'
import { IconCar, IconMetro, IconPlane, IconTaxi, IconTrain } from '../icons'

export type PlanIconKind = DeparturePlace['icon'] | NonNullable<LegOption['icon']>

const icons = { plane: IconPlane, train: IconTrain, car: IconCar, taxi: IconTaxi, metro: IconMetro } satisfies Record<PlanIconKind, unknown>

export function PlanIcon({ kind, size }: { kind: PlanIconKind; size: number }) {
  const Glyph = icons[kind]
  return <Glyph size={size} />
}
