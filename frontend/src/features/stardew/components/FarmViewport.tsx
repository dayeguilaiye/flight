import { useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react'
import { useI18n } from '../../../shared/i18n/I18nProvider'
import { farmHeight, farmWidth, grounds, inside, inspect, porch, type AnimalRoom, type Plan, type Tile } from '../domain/farmMap'
import { camera, maxZoom, move, overview, pick, type Camera, type View } from '../domain/farmView'
import { FarmDrawing, FarmLabels, Grid } from './FarmDrawing'
import { IconClose, IconPlus } from './icons'

type Props = {
  plan: Plan
  view: View
  onView: (next: View) => void
  selected: Tile | null
  onSelect: (tile: Tile | null) => void
  full: boolean
  toggleFull: () => void
  grid: boolean
  labels: boolean
  toggleGrid: () => void
  toggleLabels: () => void
  onShowRoom: (room: AnimalRoom) => void
}

function relative(node: HTMLElement, client: { clientX: number; clientY: number }) {
  const rect = node.getBoundingClientRect()
  return { x: client.clientX - rect.left - rect.width / 2, y: client.clientY - rect.top - rect.height / 2 }
}

function gesture(points: Map<number, Tile>) {
  const [a, b] = points.values()
  if (!a || !b) return { center: a, distance: 1 }
  return { center: { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }, distance: Math.max(1, Math.hypot(a.x - b.x, a.y - b.y)) }
}

function Rulers({ view }: { view: Camera }) {
  const { scale, left, top } = view
  const step = scale >= 28 ? 1 : 5
  const size = 11 / scale
  const ticks = (length: number) => Array.from({ length: Math.ceil(length / step) }, (_, i) => i * step)
  return <g fontSize={size} fontWeight="600" textAnchor="middle" fill="#fff9ea" stroke="#374536" strokeWidth={size * .3} paintOrder="stroke">
    {ticks(farmWidth).map((x) => <text key={x} x={x + .5} y={Math.max(top, 0) + size * 1.1}>{x}</text>)}
    {ticks(farmHeight).slice(1).map((y) => <text key={y} x={Math.max(left, 0) + size * .9} y={y + .5 + size * .33}>{y}</text>)}
  </g>
}

function Selection({ tile, plan }: { tile: Tile | null; plan: Plan }) {
  const { t } = useI18n()
  if (!tile) return <div className="sdv-map__readout">{t('stardew.map.how')}</div>
  const { area, field, kind, contents } = inspect(plan, tile)
  const dx = tile.x - porch.x
  const dy = tile.y - porch.y
  const delta = [dx ? (dx < 0 ? '← ' : '→ ') + Math.abs(dx) : '', dy ? (dy < 0 ? '↑ ' : '↓ ') + Math.abs(dy) : ''].filter(Boolean).join('  ')
  return (
    <div className="sdv-map__readout" role="status">
      <span><b>X {tile.x} · Y {tile.y}</b>　{t(`stardew.map.${kind}`)}
        {contents ? ' · ' + t(`stardew.map.stock.${contents}`) : null}
        {area && !field ? ` · ${area.w}×${area.h} · (${area.x}, ${area.y}) – (${area.x + area.w - 1}, ${area.y + area.h - 1})` : null}
        {field ? t('stardew.map.fieldInfo', { id: field.id, x: field.center.x, y: field.center.y }) : null}
      </span>
      <span>{t('stardew.map.origin')} {delta || '◎'}</span>
    </div>
  )
}

export function FarmViewport({ plan, view, onView, selected, onSelect, grid, labels, toggleGrid, toggleLabels, full, toggleFull, onShowRoom }: Props) {
  const { t } = useI18n()
  const frame = useRef<HTMLDivElement>(null)
  const [size, setSize] = useState({ width: 640, height: 520 })
  const current = camera(view, size)
  const pointers = useRef(new Map<number, Tile>())
  const start = useRef<Tile | null>(null)
  const live = useRef(current)
  live.current = current

  useLayoutEffect(() => {
    const node = frame.current
    if (!node || typeof ResizeObserver === 'undefined') return
    const measure = () => {
      const { width, height } = node.getBoundingClientRect()
      if (width && height) setSize({ width, height })
    }
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(node)
    return () => observer.disconnect()
  }, [])

  useEffect(() => {
    const node = frame.current
    if (!node) return
    const wheel = (event: WheelEvent) => {
      if (live.current.zoom === 1 && event.deltaY > 0 && !event.ctrlKey) return
      event.preventDefault()
      const point = relative(node, event)
      const delta = event.deltaY * (event.deltaMode === 1 ? 16 : 1)
      const next = move(live.current, point, point, Math.exp(-delta * (event.ctrlKey ? .01 : .003)))
      live.current = camera(next, { width: node.clientWidth, height: node.clientHeight })
      onView(next)
    }
    node.addEventListener('wheel', wheel, { passive: false })
    return () => node.removeEventListener('wheel', wheel)
  }, [onView])

  function zoom(ratio: number) {
    const anchor = selected && inside(selected, { x: current.left, y: current.top, w: current.w, h: current.h })
      ? { x: selected.x + .5, y: selected.y + .5 }
      : { x: current.x, y: current.y }
    onView({ ...anchor, zoom: Math.max(1, Math.min(current.zoom * ratio, maxZoom)) })
  }

  function press(e: PointerEvent<HTMLDivElement>) {
    if (e.button !== 0) return
    e.currentTarget.setPointerCapture(e.pointerId)
    const point = relative(e.currentTarget, e)
    pointers.current.set(e.pointerId, point)
    start.current = pointers.current.size === 1 ? point : null
  }

  function drag(e: PointerEvent<HTMLDivElement>) {
    const points = pointers.current
    if (!points.has(e.pointerId)) return
    const point = relative(e.currentTarget, e)
    if (start.current && Math.hypot(point.x - start.current.x, point.y - start.current.y) < 5) return
    start.current = null
    const before = gesture(points)
    points.set(e.pointerId, point)
    const after = gesture(points)
    // Both fingers can report moves before React commits the next render.
    const next = move(live.current, before.center, after.center, after.distance / before.distance)
    live.current = camera(next, size)
    onView(next)
  }

  function release(e: PointerEvent<HTMLDivElement>) {
    if (!pointers.current.delete(e.pointerId)) return
    if (start.current && e.type === 'pointerup') {
      const tile = pick(current, relative(e.currentTarget, e))
      if (inside(tile, grounds.edge)) onSelect(tile)
    }
    start.current = null
  }

  function keyDown(e: KeyboardEvent) {
    const next = { ...(selected ?? porch) }
    switch (e.key) {
      case 'ArrowLeft': next.x--; break
      case 'ArrowRight': next.x++; break
      case 'ArrowUp': next.y--; break
      case 'ArrowDown': next.y++; break
      case '+': case '=': e.preventDefault(); zoom(1.5); return
      case '-': e.preventDefault(); zoom(1 / 1.5); return
      case 'Home': e.preventDefault(); reset(); return
      case 'Enter': break
      default: return
    }
    e.preventDefault()
    if (!inside(next, grounds.edge)) return
    onSelect(next)
    if (current.zoom > 1) onView({ x: next.x + .5, y: next.y + .5, zoom: current.zoom })
  }

  function reset() {
    onView(overview)
    onSelect(null)
  }

  const { left, top, w, h, scale } = current
  const focus = selected && inspect(plan, selected)
  const room = focus?.kind
  const area = focus?.field ?? focus?.area
  return (
    <div className="sdv-map__board">
      <div className="sdv-map__tools">
        <button type="button" aria-pressed={grid} onClick={toggleGrid}>{t('stardew.map.grid')}</button>
        <button type="button" aria-pressed={labels} onClick={toggleLabels}>{t('stardew.map.labels')}</button>
        <span className="sdv-map__space" />
        <button type="button" aria-label={t('stardew.map.less')} disabled={current.zoom <= 1} onClick={() => zoom(1 / 1.5)}>−</button>
        <button type="button" title={t('stardew.map.fit')} aria-label={t('stardew.map.fit')} onClick={reset}>{current.zoom === 1 ? t('stardew.map.fit') : Math.round(current.zoom * 100) + '%'}</button>
        <button type="button" aria-label={t('stardew.map.more')} disabled={current.zoom >= maxZoom} onClick={() => zoom(1.5)}><IconPlus size={16} /></button>
        <button type="button" aria-label={t(full ? 'stardew.map.shrink' : 'stardew.map.expand')} onClick={toggleFull}>
          {full ? <IconClose size={19} /> : <svg width="17" height="17" viewBox="0 0 18 18" stroke="currentColor" strokeWidth="1.8" fill="none" aria-hidden="true"><path d="M2 7V2H7M11 2H16V7M16 11V16H11M7 16H2V11" /></svg>}
        </button>
      </div>
      <div className="sdv-map__frame" ref={frame} role="application" tabIndex={0} aria-label={t('stardew.map.interact')}
        onKeyDown={keyDown} onPointerDown={press} onPointerMove={drag} onPointerUp={release} onPointerCancel={release} onLostPointerCapture={release}
        onDoubleClick={(e) => {
          const point = relative(e.currentTarget, e)
          onView(move(current, point, point, 2))
        }}>
        <svg aria-hidden="true" viewBox={`${left} ${top} ${w} ${h}`} preserveAspectRatio="none">
          <FarmDrawing plan={plan} />
          {grid ? <Grid scale={scale} /> : null}
          {labels ? <FarmLabels plan={plan} scale={scale} /> : null}
          {grid && current.zoom > 1.1 ? <Rulers view={current} /> : null}
          {area ? <rect x={area.x} y={area.y} width={area.w} height={area.h} fill="none" stroke="#183d74" strokeWidth={2 / scale} /> : null}
          {selected ? <g fill="none" stroke="#143d82">
            <path d={`M0 ${selected.y + .5}H80M${selected.x + .5} 0V65`} strokeDasharray={`${4 / scale} ${3 / scale}`} strokeWidth={1.5 / scale} />
            <rect x={selected.x} y={selected.y} width="1" height="1" stroke="white" strokeWidth={5 / scale} />
            <rect x={selected.x} y={selected.y} width="1" height="1" strokeWidth={2.5 / scale} />
          </g> : null}
        </svg>
      </div>
      <Selection plan={plan} tile={selected} />
      {room === 'barn' || room === 'coop' ? (
        <button type="button" className="sdv-map__room-link" onClick={() => onShowRoom(room)}>
          {t(`stardew.map.inside.${room}`)} ↓
        </button>
      ) : null}
    </div>
  )
}
