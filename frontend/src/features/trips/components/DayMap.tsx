import { useMemo, useRef, useState } from 'react'
import { useI18n } from '../../../shared/i18n/I18nProvider'
import { currentIds } from '../domain/dayMap'
import { boundsCentre, fitView, heightFor, legCurve, linePath, ringPath, toScreen, toWorld, toWorldBounds } from '../domain/mapProjection'
import type { Day, DayMap as DayMapData, LonLat, MapGeometry, MapPoint, MapView } from '../types'
import { MapCallout } from './MapCallout'
import { MapLegend } from './MapLegend'
import { MapViewLayer, type PlacedLeg, type PlacedPoint } from './MapViewLayer'

const WIDTH = 343
const HEIGHTS = { min: 300, max: 440 }
/** The top leaves room for the switch. */
const PADDING = { top: 44, right: 28, bottom: 30, left: 28 }

type ViewName = 'whole' | 'close'

type DayMapProps = {
  day: Day
  geometry?: MapGeometry
  currentId?: string
  onOpenEntry: (id: string) => void
}

export function DayMap({ day, geometry, currentId, onOpenEntry }: DayMapProps) {
  if (!day.map || !geometry) return null
  return <MapFigure currentId={currentId} day={day} geometry={geometry} map={day.map} onOpenEntry={onOpenEntry} />
}

function placeView(name: ViewName, view: MapView, origin: LonLat) {
  const points: PlacedPoint[] = view.points.map((point) => ({ point, world: toWorld(point.at, origin) }))
  const worldById = new Map(points.map(({ point, world }) => [point.id, world]))
  const legs = view.legs.flatMap((leg, index): PlacedLeg[] => {
    const from = worldById.get(leg.from)
    const to = worldById.get(leg.to)
    return from && to ? [{ key: `${index}-${leg.from}-${leg.to}`, leg, curve: legCurve(from, to, leg.bend) }] : []
  })
  const bounds = toWorldBounds(view.bounds, origin)
  const height = heightFor(bounds, WIDTH, PADDING, HEIGHTS)
  return { name, points, legs, height, fit: fitView(bounds, { width: WIDTH, height }, PADDING) }
}

function drawMap(map: DayMapData, geometry: MapGeometry) {
  const origin = boundsCentre(map.whole.bounds)
  const rings = (list: LonLat[][]) => list.map((ring) => ringPath(ring, origin)).join('')
  const lines = (list: LonLat[][]) => list.map((line) => linePath(line, origin)).join('')
  return {
    land: rings(geometry.land),
    water: rings(geometry.water),
    parks: rings(geometry.parks),
    roads: lines(geometry.roads.map((road) => road.line)),
    lifts: lines(geometry.lifts),
    whole: placeView('whole', map.whole, origin),
    close: map.close && placeView('close', map.close, origin),
  }
}

type MapFigureProps = {
  day: Day
  map: DayMapData
  geometry: MapGeometry
  currentId?: string
  onOpenEntry: (id: string) => void
}

function MapFigure({ day, map, geometry, currentId, onOpenEntry }: MapFigureProps) {
  const { t } = useI18n()
  const drawing = useMemo(() => drawMap(map, geometry), [map, geometry])
  const current = useMemo(() => currentIds(day, currentId), [day, currentId])
  const [viewName, setViewName] = useState<ViewName>(() =>
    map.close?.points.some((point) => point.entry !== undefined && current.has(point.entry)) ? 'close' : 'whole')
  const [selectedId, setSelectedId] = useState<string>()
  const closeButton = useRef<HTMLButtonElement>(null)

  const views = drawing.close ? [drawing.whole, drawing.close] : [drawing.whole]
  const active = (viewName === 'close' && drawing.close) || drawing.whole
  const { scale, tx, ty } = active.fit
  // The canvas is as tall as the tallest view; the card shows as much of it as the view on screen needs.
  const canvasHeight = Math.max(...views.map((view) => view.height))
  const selected = active.points.find(({ point }) => point.id === selectedId)
  // The callout sits at the bottom unless that is where the selected point is.
  const calloutOnTop = selected !== undefined && toScreen(selected.world, active.fit)[1] > active.height - 84
  const area = map.whole.points.find((point) => point.id === map.close?.area)

  function show(next: ViewName) {
    if (next === viewName) return
    setViewName(next)
    setSelectedId(undefined)
  }

  function press(point: MapPoint) {
    if (point.kind !== 'area') {
      setSelectedId(point.id)
    } else if (map.close) {
      show('close')
      // The area marker is about to be hidden and must not keep the keyboard focus.
      closeButton.current?.focus({ preventScroll: true })
    }
  }

  const hiddenUnless = (visible: boolean) => `trips-map-layer${visible ? '' : ' trips-map-layer--off'}`

  return (
    <figure aria-label={t('trips.map.label', { title: day.title })} className="trips-map">
      <div className="trips-map-card" style={{ aspectRatio: `${WIDTH} / ${active.height}` }}>
        <svg className="trips-map-canvas" onClick={() => setSelectedId(undefined)} viewBox={`0 0 ${WIDTH} ${canvasHeight}`}>
          <g aria-hidden="true" className="trips-map-world" style={{ transform: `translate(${tx}px, ${ty}px) scale(${scale})` }}>
            <path className="trips-map-land" d={drawing.land} />
            <g className={hiddenUnless(active.name === 'close')}>
              <path className="trips-map-park" d={drawing.parks} />
              <path className="trips-map-lake" d={drawing.water} />
              <path className="trips-map-road" d={drawing.roads} />
              <path className="trips-map-lift" d={drawing.lifts} />
            </g>
            {views.map((view) => (
              <g className={hiddenUnless(view === active)} key={view.name}>
                {view.legs.map(({ key, leg, curve }) => <path className={`trips-map-leg trips-map-leg--${leg.mode}`} d={curve.d} key={key} />)}
              </g>
            ))}
          </g>
          {views.map((view) => (
            <MapViewLayer
              active={view === active}
              currentIds={current}
              fit={active.fit}
              key={view.name}
              legs={view.legs}
              mapWidth={WIDTH}
              onPress={press}
              points={view.points}
              restingFit={view.fit}
              selectedId={view === active ? selectedId : undefined}
            />
          ))}
        </svg>

        {map.close && (
          <div className="trips-map-switch">
            <button aria-pressed={active.name === 'whole'} onClick={() => show('whole')} type="button">{t('trips.map.whole')}</button>
            <button aria-pressed={active.name === 'close'} onClick={() => show('close')} ref={closeButton} type="button">{area?.label ?? day.title}</button>
          </div>
        )}
        <a className="trips-map-attribution" href="https://www.openstreetmap.org/copyright" rel="noopener noreferrer" target="_blank">{t('trips.map.attribution')}</a>
        {selected && <MapCallout day={day} onOpenEntry={onOpenEntry} onTop={calloutOnTop} point={selected.point} />}
      </div>
      <MapLegend map={map} />
    </figure>
  )
}
