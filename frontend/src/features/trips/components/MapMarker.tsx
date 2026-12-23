import type { KeyboardEvent, MouseEvent } from 'react'
import { useI18n } from '../../../shared/i18n/I18nProvider'
import { textWidth } from '../domain/dayMap'
import type { Point } from '../domain/mapProjection'
import type { MapPoint } from '../types'
import { MapGlyph } from './icons'

const RADIUS: Record<MapPoint['kind'], number> = {
  eat: 10, see: 10, hotel: 10, airport: 10, pier: 10, gate: 4.5, area: 17,
}
const SQUARE: ReadonlySet<MapPoint['kind']> = new Set(['hotel', 'airport', 'pier'])

const FLAG_HEIGHT = 18
const FLAG_FONT = 10.5
const FLAG_PADDING = 8
/** The diamond and the gap after it. */
const FLAG_DIAMOND = 11
const FLAG_EDGE = 4

/** Shares its transition with the map's zoom, so what it places stays glued to the land. */
export function placeAt([x, y]: Point) {
  return { transform: `translate(${x}px, ${y}px)` }
}

export function MarkerShape({ kind }: { kind: MapPoint['kind'] }) {
  return (
    <g className={`trips-map-shape trips-map-shape--${kind}`}>
      {SQUARE.has(kind)
        ? <rect height="20" rx="6" width="20" x="-10" y="-10" />
        : <circle r={RADIUS[kind]} />}
      {kind !== 'gate' && <MapGlyph kind={kind} />}
    </g>
  )
}

type MapMarkerProps = {
  point: MapPoint
  position: Point
  active: boolean
  current: boolean
  selected: boolean
  onPress: () => void
}

export function MapMarker({ point, position, active, current, selected, onPress }: MapMarkerProps) {
  const { t } = useI18n()
  const radius = RADIUS[point.kind]
  const isArea = point.kind === 'area'
  const name = point.fixed ? `${point.label} ${point.fixed}` : point.label

  function press(event: MouseEvent | KeyboardEvent) {
    // A click that reaches the map itself clears the selection.
    event.stopPropagation()
    onPress()
  }

  return (
    <g
      aria-label={isArea ? t('trips.map.zoomTo', { name: point.label }) : name}
      aria-pressed={isArea ? undefined : selected}
      className="trips-map-placed trips-map-marker"
      onClick={press}
      onKeyDown={(event) => {
        if (event.key !== 'Enter' && event.key !== ' ') return
        event.preventDefault()
        press(event)
      }}
      role="button"
      style={placeAt(position)}
      tabIndex={active ? 0 : -1}
    >
      <circle className="trips-map-hit" r="18" />
      {current && <circle className="trips-map-halo" r={radius + 7} />}
      <MarkerShape kind={point.kind} />
      {point.fixed && <circle className="trips-map-ring trips-map-ring--fixed" r={radius + 3} />}
      {selected && <circle className="trips-map-ring" r={radius + (point.fixed ? 6 : 3)} />}
      <circle className="trips-map-ring trips-map-ring--focus" r={radius + (point.fixed ? 9 : 6)} />
    </g>
  )
}

/** The marker already carries the name for assistive technology; this is the same name for the eye. */
export function MapMarkerLabel({ point, position, onPress }: { point: MapPoint; position: Point; onPress: () => void }) {
  const radius = RADIUS[point.kind]
  const [dx, dy] = point.nudge ?? [0, 0]
  const side = point.labelAt ?? 'right'
  const [x, y] = {
    right: [radius + 5, 0],
    left: [-(radius + 5), 0],
    above: [0, -(radius + 7)],
    below: [0, radius + 13],
  }[side]
  return (
    <g
      aria-hidden="true"
      className="trips-map-placed"
      onClick={(event) => {
        event.stopPropagation()
        onPress()
      }}
      style={placeAt(position)}
    >
      <text className={`trips-map-text trips-map-text--${side}${point.kind === 'area' ? ' trips-map-text--area' : ''}`} x={x + dx} y={y + dy}>
        {point.label}
      </text>
    </g>
  )
}

type MapFlagProps = {
  point: MapPoint
  text: string
  position: Point
  /** Where the marker rests in its own view, which is what decides whether the flag would run off the card. */
  restingX: number
  mapWidth: number
}

export function MapFlag({ point, text, position, restingX, mapWidth }: MapFlagProps) {
  const width = FLAG_PADDING * 2 + FLAG_DIAMOND + textWidth(text, FLAG_FONT)
  const reach = width / 2 + FLAG_EDGE
  const shift = Math.min(Math.max(restingX, reach), mapWidth - reach) - restingX
  const distance = RADIUS[point.kind] + 3 + 6 + FLAG_HEIGHT / 2
  const [dx, dy] = point.flagNudge ?? [0, 0]
  const y = (point.labelAt === 'above' ? distance : -distance) + dy
  const left = shift - width / 2 + dx
  return (
    <g aria-hidden="true" className="trips-map-placed trips-map-flag" style={placeAt(position)}>
      <rect height={FLAG_HEIGHT} rx={FLAG_HEIGHT / 2} width={width} x={left} y={y - FLAG_HEIGHT / 2} />
      <path d={`M${left + FLAG_PADDING} ${y}l3.5-3.5 3.5 3.5-3.5 3.5z`} />
      <text x={left + FLAG_PADDING + FLAG_DIAMOND} y={y}>{text}</text>
    </g>
  )
}
