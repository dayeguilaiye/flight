import { gearColors } from './FarmStations'
import { memo } from 'react'
import { useI18n } from '../../../shared/i18n/I18nProvider'
import { buildingUse, farmHeight, farmWidth, grounds, type Area, type Item, type Plan, type Structure, type Tile } from '../domain/farmMap'

/** All artwork is in tile units. Repeated crops and terrain are SVG patterns. */
function Textures() {
  return (
    <defs>
      <pattern id="fm-woods" patternUnits="userSpaceOnUse" width="5" height="4">
        <rect width="5" height="4" fill="#416650" />
        <path d="M0 3l1.25-2.8L2.5 3zm2 1l1.5-3 1.5 3z" fill="#547b59" />
        <path d="M.4 2L1.25.2l.8 1.8zm2.2.8l.9-1.8.9 1.8z" fill="#75905a" />
      </pattern>
      <pattern id="fm-land" patternUnits="userSpaceOnUse" width="6" height="5">
        <rect width="6" height="5" fill="#e8e2a8" />
        <path d="M1 1l.2.35.14-.46m3 2.8l.18.4.25-.35" stroke="#b6b671" strokeWidth=".13" fill="none" />
        <circle cx="3" cy="2.5" r=".09" fill="#d1bf86" />
      </pattern>
      <pattern id="fm-grass" patternUnits="userSpaceOnUse" width="2" height="2">
        <rect width="2" height="2" fill="#a6ca72" />
        <path d="M.2.25l.3.4.12-.54m.66 1.16l.19.4.31-.5" stroke="#709d52" strokeWidth=".14" fill="none" />
      </pattern>
      <pattern id="fm-water" patternUnits="userSpaceOnUse" width="3" height="2">
        <rect width="3" height="2" fill="#65b6bc" />
        <path d="M.2.5h1m.4 1h1.2" stroke="#ace2d8" strokeWidth=".13" strokeLinecap="round" />
      </pattern>
      <pattern id="fm-road" patternUnits="userSpaceOnUse" width="2" height="1">
        <rect width="2" height="1" fill="#f8d69c" />
        <path d="M0 0H2M0 .5H2M.35 0V.5m1 0V1" fill="none" stroke="#be895d" strokeWidth=".07" />
      </pattern>
      <pattern id="fm-starfruit" width="1" height="1" patternUnits="userSpaceOnUse">
        <rect width="1" height="1" fill="#d89c45" />
        <path fill="#657f3b" d="M.52.75Q.06.86.08.39q.31-.03.44.36M.5.6Q.43.12.9.1.91.53.5.6" />
        <path d="M.5.08.62.37.94.4.69.61.77.93.5.77.22.93.3.61.06.4.38.37Z" fill="#ffdf62" stroke="#aa6824" strokeWidth=".05" />
      </pattern>
      <pattern id="fm-pumpkin" width="1" height="1" patternUnits="userSpaceOnUse">
        <rect width="1" height="1" fill="#d68f49" />
        <path d="M.54.44Q.53.06.16.15Q.2.41.54.44" fill="#537338" />
        <ellipse cx=".5" cy=".58" rx=".42" ry=".33" fill="#ffab38" stroke="#b05424" strokeWidth=".07" />
        <ellipse cx=".5" cy=".58" rx=".17" ry=".33" stroke="#d87222" strokeWidth=".06" fill="none" />
      </pattern>
      <pattern id="fm-cranberry" width="1" height="1" patternUnits="userSpaceOnUse">
        <rect width="1" height="1" fill="#9d6461" />
        <path d="M.11.1L.92.51.19.88Z" fill="#85a54c" />
        <g fill="#ff9c93" stroke="#9a393e" strokeWidth=".06">
          <circle cx=".49" cy=".31" r=".2" /><circle cx=".3" cy=".62" r=".19" /><circle cx=".69" cy=".62" r=".23" />
        </g>
      </pattern>
      <pattern id="fm-reserve" width="1" height="1" patternUnits="userSpaceOnUse">
        <path d="M0 1L1 0" stroke="#8c9e95" strokeWidth=".11" />
      </pattern>
      <pattern id="fm-fallow" width="1" height="1" patternUnits="userSpaceOnUse">
        <rect width="1" height="1" fill="#c4dadc" />
        <path d="M.19.48H.78" stroke="#7ba6ae" strokeWidth=".11" />
      </pattern>
    </defs>
  )
}

function BuildingGlyph({ structure }: { structure: Structure }) {
  const { x, y, w, h, kind } = structure
  const roof = {
    house: '#ad4a32', greenhouse: '#428f86', cabin: '#c16e38', barn: '#a94533', coop: '#ce8541',
    stable: '#886146', shed: '#685278', silo: '#984d39', bin: '#805336', fishPond: '#257485',
  }[kind]
  const door = kind === 'house' ? 5 : Math.floor((w - 1) / 2)
  return (
    <g transform={`translate(${x} ${y})`} stroke="#5f4432" strokeWidth=".12" strokeLinejoin="round">
      <rect x=".04" y=".04" width={w - .08} height={h - .08} rx=".17" fill={kind === 'fishPond' ? 'url(#fm-water)' : '#ffe4ab'} />
      {kind === 'fishPond' ? <path d="M1 2.5Q2 1.3 3 2.5L4 1.8V3.2L3 2.5Q2 3.7 1 2.5Z" fill="#d5f6e4" /> : kind === 'bin' ? (
        <path d="M0 .35H2V.85H0Z" fill={roof} />
      ) : (
        <>
          <path fill={roof} d={`M.05 ${h * .56}L.48 .05H${w - .48}L${w - .05} ${h * .56}Z`} />
          <path d={`M.49 .35H${w - .49}`} stroke="#fff" opacity=".46" />
          {Array.from({ length: w - 1 }, (_, i) => <path key={i} d={`M${i + 1} .12v${h * .56 - .15}`} opacity=".26" />)}
          <rect x={door + .04} y={h * .61} width=".92" height={h * .39 - .02} fill="#75442a" />
          {w >= 5 && [0.58, w - 1.43].map((left) => <rect key={left} x={left} y={h * .67} width=".85" height={h * .21} fill="#8ed8d9" />)}
          {kind === 'greenhouse' && <path d="M1 1H6V2.6H1ZM2.7 1V2.6M4.3 1V2.6" fill="#acf3e1" />}
        </>
      )}
    </g>
  )
}

function ItemGlyph({ item: { x, y, kind } }: { item: Item }) {
  if (kind === 'fence') return <rect x={x + .05} y={y + .05} width=".9" height=".9" rx=".18" fill="#99744a" />
  if (kind === 'gate') return <path d={`M${x} ${y + .5}h1`} stroke="#f9f1c8" strokeWidth=".92" />
  if (kind === 'scarecrow') return (
    <g transform={`translate(${x} ${y})`}>
      <path d="M.5 1V.21M0 .5H1" stroke="#633926" strokeWidth=".19" />
      <path d="M.21.41V.06H.79V.41L.97.47H.03Z" fill="#be4d28" />
      <path d="M.28.56H.72V.82H.28Z" fill="#385a78" />
    </g>
  )
  if (kind === 'sprinkler') return (
    <g transform={`translate(${x} ${y})`}>
      <rect width="1" height="1" fill="#264c76" rx=".15" stroke="white" strokeWidth=".1" />
      <path d="M.5.14V.86M.14.5H.86" stroke="#a7faff" strokeWidth=".17" />
    </g>
  )
  if (kind === 'oak' || kind === 'apple' || kind === 'pomegranate') return (
    <g transform={`translate(${x + .5} ${y + .5})`}>
      <path d="M0 0v-.87" stroke="#66452c" strokeWidth=".34" />
      <circle cy="-.9" r={kind === 'oak' ? 1 : 1.31} fill={kind === 'oak' ? '#447b50' : '#629246'} stroke="#365b39" strokeWidth=".1" />
      <circle cx="-.27" cy="-1.23" r=".53" fill="#a7c862" opacity=".55" />
      {kind === 'oak' ? <rect x="-.31" y="-.35" width=".62" height=".7" rx=".1" fill="#a16e42" stroke="#533c23" strokeWidth=".1" /> :
        <path d="M-.6-.75h.01M.5-1.4h.01M.4-.43h.01" stroke={kind === 'apple' ? '#ffb04c' : '#fc735a'} strokeLinecap="round" strokeWidth=".5" />}
    </g>
  )
  if (kind === 'mail') return <rect x={x + .06} y={y + .06} width=".88" height=".88" rx=".14" fill="#b3652f" />
  return <g transform={`translate(${x} ${y})`}>
    <rect x=".025" y=".025" width=".95" height=".95" rx=".12" fill={gearColors[kind]} stroke="#fff3cc" strokeWidth=".055" />
    {kind === 'chest' ? <path d="M.13.32H.87M.5.32V.51" fill="none" stroke="#fadd94" strokeWidth=".09" /> : null}
  </g>
}

function Areas({ areas, pattern }: { areas: Area[]; pattern: string }) {
  return <g fill={`url(#fm-${pattern})`} shapeRendering="crispEdges">{areas.map(({ x, y, w, h }) =>
    <rect key={x + '-' + y} x={x} y={y} width={w} height={h} />)}</g>
}

export const FarmDrawing = memo(function FarmDrawing({ plan }: { plan: Plan }) {
  return (
    <g>
      <Textures />
      <Areas areas={[grounds.edge]} pattern="woods" />
      <Areas areas={grounds.land} pattern="land" />
      <Areas areas={[grounds.pasture, grounds.hay]} pattern="grass" />
      <Areas areas={[grounds.soil]} pattern="land" />
      <Areas areas={grounds.ponds} pattern="water" />
      <Areas areas={grounds.roads} pattern="road" />
      <rect x="33" y="4" width="2" height="2" fill="#453d34" rx=".7" />
      <rect x="63" y="16" width="3" height="1" fill="#bc905b" />
      {plan.fields.map(({ x, y, crop, id }) => (
        <rect key={id} x={x} y={y} width="7" height="7" fill={`url(#fm-${crop})`} stroke="#795f38" strokeWidth=".13" strokeDasharray={crop === 'reserve' ? '.6 .45' : undefined} />
      ))}
      {plan.structures.map((structure) => <BuildingGlyph key={structure.x + '-' + structure.y} structure={structure} />)}
      {plan.items.map((item) => <ItemGlyph key={item.x + '-' + item.y} item={item} />)}
    </g>
  )
})

function lines(step: number) {
  let path = ''
  for (let x = step; x < farmWidth; x += step) path += `M${x} 0V${farmHeight}`
  for (let y = step; y < farmHeight; y += step) path += `M0 ${y}H${farmWidth}`
  return path
}
const minor = lines(1)
const major = lines(5)

export function Grid({ scale }: { scale: number }) {
  return <g fill="none" stroke="#443621">
    <path d={minor} opacity={scale < 8 ? .13 : .28} strokeWidth={.75 / scale} />
    <path d={major} opacity=".32" strokeWidth={1 / scale} />
  </g>
}

type Label = Tile & { name: string; dark?: boolean }
export function FarmLabels({ plan, scale }: { plan: Plan; scale: number }) {
  const { t, locale } = useI18n()
  const detail = scale > 16
  const labels: Label[] = [
    { x: 14.8, y: 15.1, name: t('stardew.map.orchard') },
    { x: 14.9, y: 33.7, name: t('stardew.map.pasture') },
    { x: 17.5, y: 54, name: t('stardew.map.hay') },
    { x: 60, y: plan.stage === 'summer' ? 52.4 : 55.5, name: t('stardew.map.resin') },
    { x: 43.5, y: 3.6, name: t('stardew.map.north'), dark: true },
    { x: 73.2, y: 19.8, name: t('stardew.map.east'), dark: true },
    { x: 41, y: 63.1, name: t('stardew.map.south'), dark: true },
  ]
  if (!detail) {
    labels.push({ x: 53, y: 8.5, name: t('stardew.map.workArea') })
    if (scale >= 6) labels.push({ x: 55.5, y: 18.5, name: t('stardew.map.group.harvest') })
  }
  for (const building of plan.structures) {
    const { x, y, w, h, kind } = building
    if (!detail && !['house', 'greenhouse', 'shed', 'fishPond', 'coop', 'barn'].includes(kind)) continue
    if (detail && kind === 'bin') continue
    const onRoof = detail || kind === 'shed' || kind === 'coop' || kind === 'barn'
    labels.push({ x: x + w / 2, y: onRoof ? y + h * .42 : y + h + 1.1, name: t(`stardew.map.${buildingUse(building, plan.stage)}`) })
  }
  if (detail) {
    for (const field of plan.fields) labels.push({ x: field.x + 1, y: field.y + .82, name: String(field.id), dark: true })
  } else {
    for (const x of [32, 52.5]) {
      const field = plan.fields.find((f) => x >= f.x && x < f.x + f.w)
      if (field) labels.push({ x, y: 28.5, name: t(`stardew.map.${field.crop}`), dark: true })
    }
    if (plan.stage === 'winter') labels.push({ x: 52, y: 40.5, name: t('stardew.map.reserve') })
  }
  const size = Math.min(locale === 'en' ? 2 : 2.25, Math.max(10.5, Math.min(14, scale * 1.56)) / scale)
  return (
    <g fontWeight="700" fontSize={size} textAnchor="middle">
      {detail ? plan.equipment.map((item) =>
        <text key={'gear' + item.x + '-' + item.y} x={item.x + .5} y={item.y + (item.kind === 'chest' ? .82 : .7)}
          fill="#fffae9" fontSize={Math.min(item.kind === 'chest' ? .47 : .6, 17 / scale)}>
          {item.kind === 'chest' ? t(`stardew.map.stock.${item.contents}`).slice(0, 1) : t(`stardew.map.mark.${item.kind}`)}
        </text>) : null}
      {labels.map(({ x, y, name, dark }) => {
        const width = (name.length * (locale === 'en' || /^\d/.test(name) ? .6 : 1) + 1) * size
        return <g key={x + '-' + y} transform={`translate(${x} ${y})`}>
          <rect x={-width / 2} y={-.74 * size} width={width} height={size * 1.48} rx={size * .39} fill={dark ? '#344b39' : '#fffae9'} stroke={dark ? '#fff4c6' : '#98764f'} strokeWidth={.75 / scale} />
          <text y={size * .35} fill={dark ? '#fffbe9' : '#392d20'}>{name}</text>
        </g>
      })}
    </g>
  )
}
