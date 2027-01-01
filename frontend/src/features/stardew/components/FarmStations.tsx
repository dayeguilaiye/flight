import { useI18n } from '../../../shared/i18n/I18nProvider'
import { animalRooms, bench, inspect, stations, type AnimalRoom, type Equipment, type IndoorSlot, type Plan, type Tile } from '../domain/farmMap'

export const gearColors: Record<Equipment['kind'], string> = {
  bench: '#245968', furnace: '#8c3928', jar: '#943c57', dryer: '#674684', seedMaker: '#35683e', chest: '#84512d',
}

type Props = { plan: Plan; onLocate: (tile: Tile) => void }

function RoomRow({ room, slots, onLocate }: { room: AnimalRoom; slots: IndoorSlot[]; onLocate: () => void }) {
  const { t } = useI18n()
  const types = [...new Set(slots)]
  return (
    <article className="sdv-room" id={`sdv-room-${room}`} tabIndex={-1} aria-label={t(`stardew.map.inside.${room}`)}>
      <header>
        <h4>{t(`stardew.map.inside.${room}`)}</h4>
        <button type="button" onClick={onLocate}>{t('stardew.map.findBuilding')} ↑</button>
      </header>
      <div className="sdv-room__walk">{t('stardew.map.aisleClear')} →</div>
      <div className="sdv-room__tiles" aria-hidden="true">
        <span className="sdv-room__door">{t('stardew.map.entry')}</span>
        {slots.map((kind, index) => (
          <span key={index} data-slot={kind}>{t(`stardew.map.mark.${kind}`)}</span>
        ))}
      </div>
      <ul>
        {types.map((kind) => {
          const n = slots.filter((slot) => slot === kind).length
          return <li key={kind}><i data-slot={kind} />{t(`stardew.map.${kind}`)}{n > 1 ? ' × ' + n : ''}</li>
        })}
      </ul>
      <p>{t(`stardew.map.load.${room}`)}</p>
    </article>
  )
}

export function FarmStations({ plan, onLocate }: Props) {
  const { t } = useI18n()
  const slots = Array.from({ length: 9 }, (_, i) => ({ x: bench.x + i % 3 - 1, y: bench.y + Math.floor(i / 3) - 1 }))
  return (
    <section className="sdv-stations" aria-label={t('stardew.map.stations')}>
      <div className="sdv-stations__rooms">
        <h3>{t('stardew.map.indoorTitle')}</h3>
        <p>{t('stardew.map.indoorHint')}</p>
        {animalRooms.map((room) => {
          const building = plan.structures.find((s) => s.kind === room)
          if (!building) return null
          return <RoomRow key={room} room={room} slots={plan.rooms[room]}
            onLocate={() => onLocate({ x: building.x + Math.floor(building.w / 2), y: building.y + building.h - 1 })} />
        })}
      </div>
      <h3>{t('stardew.map.outdoorTitle')}</h3>
      <p>{t('stardew.map.stationHint')}</p>
      <div className="sdv-stations__supply">
        <div className="sdv-stations__bench">
          {slots.map((tile) => {
            const { kind, contents } = inspect(plan, tile)
            const name = contents ? t(`stardew.map.stock.${contents}`) : kind === 'bench' ? t('stardew.map.bench') : t('stardew.map.stand')
            return <button key={tile.x + '-' + tile.y} type="button" data-kind={kind} onClick={() => onLocate(tile)}>
              {name}<small>{tile.x}, {tile.y}</small>
            </button>
          })}
        </div>
        <div>
          <strong>{t('stardew.map.benchTitle')}</strong>
          <p>{t('stardew.map.benchHint')}</p>
        </div>
      </div>
      <div className="sdv-stations__list">
        {stations.map((name) => {
          const row = plan.equipment.filter((item) => item.station === name)
          if (!row.length) return null
          return <div key={name} className="sdv-stations__row">
            <strong>{t(`stardew.map.group.${name}`)}<small>Y {row[0].y}</small></strong>
            <div>
              {row.map((item) => {
                const same = row.filter((other) => item.kind === other.kind)
                if (item.kind !== 'chest' && item !== same[0]) return null
                const count = item.kind === 'chest' ? 1 : same.length
                return <button key={item.x} type="button" onClick={() => onLocate(item)}>
                  <i style={{ background: gearColors[item.kind] }} />
                  {item.kind === 'chest' ? t('stardew.map.box', { name: t(`stardew.map.stock.${item.contents}`) }) : t(`stardew.map.${item.kind}`) + ' × ' + count}
                  <small>X {item.x}{count > 1 ? '–' + (item.x + count - 1) : ''}</small>
                </button>
              })}
            </div>
          </div>
        })}
      </div>
      <p className="sdv-stations__brew">{t('stardew.map.shedHint')}</p>
    </section>
  )
}
