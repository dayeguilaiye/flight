import { useEffect, useMemo, useRef, useState } from 'react'
import { useI18n } from '../../../shared/i18n/I18nProvider'
import { kegLayout, makePlan, stages, type AnimalRoom, type Plan, type Stage, type Tile } from '../domain/farmMap'
import { overview, type View } from '../domain/farmView'
import { FarmStations } from './FarmStations'
import { FarmViewport } from './FarmViewport'
import { IconMap } from './icons'

const landmarks = [
  { key: 'sprinkler', color: '#264c76' },
  { key: 'scarecrow', color: '#be4d28' },
  { key: 'shed', color: '#685278' },
  { key: 'pasture', color: '#86ae55' },
  { key: 'oak', color: '#447b50' },
] as const

function KegGuide({ plan }: { plan: Plan }) {
  const { t } = useI18n()
  const [count, setCount] = useState(String(plan.kegs))
  const big = plan.stage !== 'summer' || Number(count) > kegLayout(false, 0).capacity
  const layout = kegLayout(big, 0)
  const copies = plan.stage === 'expansion' ? 2 : 1
  const max = kegLayout(true, 0).capacity * copies
  const valid = Number.isInteger(Number(count)) && Number(count) > 0 && Number(count) <= max
  return (
    <div className="sdv-map__guide">
      <p>{t('stardew.map.shedHint')}</p>
      <label>{t('stardew.map.count')}
        <input type="number" inputMode="numeric" min={1} max={max} value={count} aria-invalid={!valid} onChange={(event) => setCount(event.target.value)} />
        / {max}
      </label>
      {valid ? <>
        {plan.stage === 'summer' && big ? <p>{t('stardew.map.upgrade')}</p> : null}
        {Array.from({ length: copies }, (_, index) => {
          const { w, h, slots } = kegLayout(big, Math.max(0, Number(count) - index * layout.capacity))
          return <figure key={index}>
            <figcaption>{t('stardew.map.indoor', { index: index + 1, w, h, n: slots.length })}</figcaption>
            <svg viewBox={`0 0 ${w} ${h + 1}`} aria-hidden="true">
              <rect width={w} height={h} fill="#ead3a7" />
              {Array.from({ length: h }, (_, y) => y % 3 === 1 ? <rect key={y} x="0" y={y} width={w} height="1" fill="#fff7de" /> : null)}
              <rect x={Math.floor(w / 2)} width="1" height={h} fill="#fff7de" />
              {slots.map(({ x, y }) => <g key={x + '-' + y} transform={`translate(${x} ${y})`}>
                <rect x=".08" y=".05" width=".84" height=".9" rx=".21" fill="#a76e3e" stroke="#5d3c22" strokeWidth=".08" />
                <path d="M.09.3h.82M.09.7h.82" stroke="#573e35" strokeWidth=".1" />
              </g>)}
              <path d={`M${w / 2} ${h + .08}l-.45 .8h.9Z`} fill="#4a6732" />
            </svg>
          </figure>
        })}
        <p>{t('stardew.map.aisle')}</p>
      </> : <p role="alert">{t('stardew.map.range', { max })}</p>}
    </div>
  )
}

export function FarmMapTab({ active = true }: { active?: boolean }) {
  const { t } = useI18n()
  const [visited, setVisited] = useState(active)
  useEffect(() => {
    if (active) setVisited(true)
  }, [active])
  const [stage, setStage] = useState<Stage>('summer')
  const [selected, select] = useState<Tile | null>(null)
  const [view, setView] = useState<View>(overview)
  const [grid, setGrid] = useState(true)
  const [labels, setLabels] = useState(true)
  const [full, setFull] = useState(false)
  const dialog = useRef<HTMLDialogElement>(null)
  const map = useRef<HTMLDivElement>(null)
  const stations = useRef<HTMLDivElement>(null)
  const plan = useMemo(() => makePlan(stage), [stage])

  useEffect(() => {
    const node = dialog.current
    if (!full || !node) return
    node.showModal()
    return () => node.close()
  }, [full])

  function toggleFull() {
    if (!full && view.zoom === 1 && window.innerHeight > window.innerWidth) {
      // On a tall phone open on the working rows. Fit still shows the entire farm.
      setView({ x: 40, y: 32, zoom: 1.7 })
    }
    setFull(!full)
  }

  function locate({ x, y }: Tile, zoom = 3.5) {
    select({ x, y })
    setView({ x: x + .5, y: y + .5, zoom })
    const rect = map.current?.getBoundingClientRect()
    if (rect && (rect.top < 220 || rect.top > window.innerHeight)) map.current?.scrollIntoView?.({ block: 'start' })
  }

  function showRoom(room: AnimalRoom) {
    if (full) setFull(false)
    requestAnimationFrame(() => {
      const target = document.getElementById(`sdv-room-${room}`)
      target?.focus({ preventScroll: true })
      target?.scrollIntoView({ block: 'start' })
    })
  }

  if (!active && !visited) return null

  const phases = (
    <div role="group" aria-label={t('stardew.map.phases')} className="sdv-map__phases">
      {stages.map((entry, index) => (
        <button type="button" key={entry} aria-pressed={entry === stage} onClick={() => setStage(entry)}>
          <span>0{index + 1}</span>{t(`stardew.map.phase.${entry}`)}
        </button>
      ))}
    </div>
  )

  const board = <FarmViewport onShowRoom={showRoom} plan={plan} view={view} onView={setView} selected={selected} onSelect={select} full={full}
    toggleFull={toggleFull} grid={grid} labels={labels} toggleGrid={() => setGrid(!grid)} toggleLabels={() => setLabels(!labels)} />

  return (
    <section className="sdv-map" aria-label={t('stardew.map.title')}>
      <div className="sdv-map__heading">
        <h2><IconMap size={23} />{t('stardew.map.title')}<small>80 × 65</small></h2>
        {phases}
      </div>
      <div className="sdv-map__layout">
        <div className="sdv-map__drawing" ref={map}>
          {full ? <dialog className="sdv-map__dialog" aria-label={t('stardew.map.title')} ref={dialog} onCancel={() => setFull(false)}>{phases}{board}</dialog> : board}
          <div className="sdv-map__landmarks" role="group" aria-label={t('stardew.map.locate')}>
            {landmarks.map(({ key, color }) => {
              const tile = key === 'pasture' ? { x: 15, y: 28 } : key === 'shed' ? plan.structures.find((b) => b.kind === key) : plan.items.find((i) => i.kind === key)
              return tile ? <button key={key} type="button" onClick={() => locate(tile)}><i style={{ backgroundColor: color }} />{t(`stardew.map.${key}`)}</button> : null
            })}
            <button type="button" className="sdv-map__jump" onClick={() => { stations.current?.focus({ preventScroll: true }); stations.current?.scrollIntoView({ block: 'start' }) }}>{t('stardew.map.stations')} ↓</button>
          </div>
        </div>
        <aside className="sdv-map__notes">
          <h3>{t(`stardew.map.head.${stage}`)}</h3>
          <dl>
            {(['plots', 'capacity', 'oaks', 'kegs'] as const).map((key) => <div key={key}><dt>{t(`stardew.map.stat.${key}`)}</dt><dd>{plan[key]}</dd></div>)}
          </dl>
          <ol>
            {(['one', 'two', 'three'] as const).map((n) => <li key={n}>{t(`stardew.map.${stage}.${n}`)}</li>)}
          </ol>
          <details>
            <summary>{t('stardew.map.centers')}</summary>
            <p>{t('stardew.map.spacing')}</p>
            <div className="sdv-map__centers">
              {plan.fields.map(({ id, center, crop }) => <button type="button" key={id} onClick={() => locate(center)}>
                <b>{id}</b> {center.x}, {center.y} {crop === 'reserve' ? '＋' : ''}
              </button>)}
            </div>
          </details>
          <details>
            <summary>{t('stardew.map.kegGuide')}</summary>
            <KegGuide key={stage} plan={plan} />
          </details>
          <details>
            <summary>{t('stardew.map.key')}</summary>
            <p>{t('stardew.map.coords')}</p>
            <p>{t('stardew.map.machines')}</p>
            <p>{t('stardew.map.sources')} <a href="https://stardewvalleywiki.com/File:Standard_Farm.png">Stardew Valley Wiki</a> · <a href="https://github.com/hpeinar/stardewplanner">Stardew Planner</a></p>
          </details>
          <p className="sdv-map__note">{t('stardew.map.proposal')}</p>
        </aside>
        <div className="sdv-map__stations" tabIndex={-1} ref={stations}>
          <FarmStations plan={plan} onLocate={(tile) => locate(tile, 5)} />
        </div>
      </div>
    </section>
  )
}
