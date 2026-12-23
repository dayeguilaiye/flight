import { useI18n } from '../../../shared/i18n/I18nProvider'
import { textWidth } from '../domain/dayMap'
import { toScreen, type Fit, type LegCurve, type Point } from '../domain/mapProjection'
import type { MapLeg, MapPoint } from '../types'
import { MapFlag, MapMarker, MapMarkerLabel, placeAt } from './MapMarker'

export type PlacedPoint = { point: MapPoint; world: Point }
export type PlacedLeg = { key: string; leg: MapLeg; curve: LegCurve }

type MapViewLayerProps = {
  points: PlacedPoint[]
  legs: PlacedLeg[]
  active: boolean
  /** The transform on screen now, which may be the other view's. */
  fit: Fit
  /** This view's own transform. */
  restingFit: Fit
  mapWidth: number
  currentIds: ReadonlySet<string>
  selectedId?: string
  onPress: (point: MapPoint) => void
}

/** Everything of one view that keeps its pixel size while the land under it is scaled. */
export function MapViewLayer({ points, legs, active, fit, restingFit, mapWidth, currentIds, selectedId, onPress }: MapViewLayerProps) {
  // Gates are the smallest markers, so they give way where markers touch.
  const drawn = [...points].sort((a, b) => Number(b.point.kind === 'gate') - Number(a.point.kind === 'gate'))

  return (
    <g aria-hidden={!active} className={`trips-map-layer${active ? '' : ' trips-map-layer--off'}`}>
      {legs.map(({ key, leg, curve }) => <LegMarks curve={curve} fit={fit} key={key} leg={leg} />)}
      {drawn.map(({ point, world }) => (
        <MapMarker
          active={active}
          current={point.entry !== undefined && currentIds.has(point.entry)}
          key={point.id}
          onPress={() => onPress(point)}
          point={point}
          position={toScreen(world, fit)}
          selected={point.id === selectedId}
        />
      ))}
      {points.map(({ point, world }) => (
        <MapMarkerLabel key={point.id} onPress={() => onPress(point)} point={point} position={toScreen(world, fit)} />
      ))}
      {points.map(({ point, world }) => point.fixed && (
        <MapFlag
          key={point.id}
          mapWidth={mapWidth}
          point={point}
          position={toScreen(world, fit)}
          restingX={toScreen(world, restingFit)[0]}
          text={point.fixed}
        />
      ))}
    </g>
  )
}

function LegMarks({ leg, curve, fit }: { leg: MapLeg; curve: LegCurve; fit: Fit }) {
  const { t } = useI18n()
  // Midway along a labelled leg the chip would cover the chevron.
  const chevron = curve.at(leg.mode === 'walk' && !leg.label ? 0.5 : 0.7)
  const middle = curve.at(0.45)
  const [dx, dy] = leg.labelNudge ?? [0, 0]
  const text = leg.label && `${t(`trips.map.${leg.mode}`)} ${leg.label}`
  const width = text ? textWidth(text, 10) + 12 : 0
  return (
    <>
      <g className={`trips-map-placed trips-map-leg--${leg.mode}`} style={placeAt(toScreen([chevron.x, chevron.y], fit))}>
        <path className="trips-map-chevron" d="M-1.5-3L1.5 0-1.5 3" transform={`rotate(${chevron.angle})`} />
      </g>
      {text && (
        <g className="trips-map-placed trips-map-chip" style={placeAt(toScreen([middle.x, middle.y], fit))}>
          <rect height="17" rx="8" width={width} x={dx - width / 2} y={dy - 8.5} />
          <text x={dx} y={dy}>{text}</text>
        </g>
      )}
    </>
  )
}
