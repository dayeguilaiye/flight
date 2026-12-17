import { useMemo, useState } from 'react'
import { useI18n } from '../../../shared/i18n/I18nProvider'
import { itemKey, rooms, type Bundle, type BundleItem, type Room } from '../data/catalog'
import { availabilityIn, bundleProgress, overallProgress, roomProgress, type Availability } from '../domain/bundles'
import type { Season } from '../types'
import { SeasonMarks, ToggleChip, formatGold } from './controls'
import { IconCheck, IconChevron, IconStar } from './icons'

type BundlesTabProps = {
  season: Season
  collected: ReadonlySet<string>
  canEdit: boolean
  onToggle: (key: string, collected: boolean) => void
}

/** Community Center bundles by room, coloured by what the viewed season offers. */
export function BundlesTab({ season, collected, canEdit, onToggle }: BundlesTabProps) {
  const { t } = useI18n()
  const [roomId, setRoomId] = useState(() => (rooms.find((room) => roomProgress(room, collected).complete < room.bundles.length) ?? rooms[0]).id)
  const [hideDone, setHideDone] = useState(false)
  const [onlyNow, setOnlyNow] = useState(false)
  const [open, setOpen] = useState<string | null>(null)
  const room = rooms.find((candidate) => candidate.id === roomId) ?? rooms[0]
  const overall = useMemo(() => overallProgress(rooms, collected), [collected])
  const seasonName = t(`stardew.seasonLong.${season}`)

  const bundles = room.bundles.filter((bundle) => !hideDone || !bundleProgress(room, bundle, collected).complete)

  return (
    <section aria-label={t('stardew.tab.bundles')} className="sdv-panel">
      <div className="sdv-overall">
        <p>
          <strong>{t('stardew.bundles.overall', { complete: overall.complete, total: overall.total })}</strong>
          <span>{t('stardew.bundles.roomReward', { reward: room.reward })}</span>
        </p>
        <progress aria-label={t('stardew.bundles.overallLabel')} max={overall.total} value={overall.complete} />
      </div>

      <div aria-label={t('stardew.bundles.rooms')} className="sdv-rooms" role="tablist">
        {rooms.map((candidate) => {
          const progress = roomProgress(candidate, collected)
          return (
            <button
              aria-selected={candidate.id === room.id}
              className="sdv-rooms__btn"
              data-done={progress.complete === progress.total || undefined}
              key={candidate.id}
              onClick={() => setRoomId(candidate.id)}
              role="tab"
              type="button"
            >
              {candidate.name}
              <span>
                {progress.complete}/{progress.total}
              </span>
            </button>
          )
        })}
      </div>

      <div className="sdv-filters">
        <ToggleChip onChange={setHideDone} pressed={hideDone}>
          {t('stardew.bundles.hideDone')}
        </ToggleChip>
        <ToggleChip onChange={setOnlyNow} pressed={onlyNow}>
          {t('stardew.bundles.onlyNow', { season: seasonName })}
        </ToggleChip>
      </div>
      <p className="sdv-legend">
        <span>
          <span className="sdv-legend__only">{t('stardew.bundles.only', { season: seasonName })}</span>
          {t('stardew.bundles.legendOnly')}
        </span>
        <span>
          <span className="sdv-legend__off">{t('stardew.bundles.unavailable')}</span>
          {t('stardew.bundles.legendOff')}
        </span>
      </p>

      {bundles.length === 0 ? <p className="sdv-empty">{t('stardew.bundles.roomDone')}</p> : null}
      <div className="sdv-bundles">
        {bundles.map((bundle) => (
          <BundleCard
            bundle={bundle}
            canEdit={canEdit}
            collected={collected}
            key={bundle.id}
            onOpen={setOpen}
            onToggle={onToggle}
            onlyNow={onlyNow}
            open={open}
            room={room}
            season={season}
          />
        ))}
      </div>
    </section>
  )
}

type BundleCardProps = {
  room: Room
  bundle: Bundle
  season: Season
  collected: ReadonlySet<string>
  canEdit: boolean
  onlyNow: boolean
  open: string | null
  onOpen: (key: string | null) => void
  onToggle: (key: string, collected: boolean) => void
}

function BundleCard({ room, bundle, season, collected, canEdit, onlyNow, open, onOpen, onToggle }: BundleCardProps) {
  const { t } = useI18n()
  const progress = bundleProgress(room, bundle, collected)
  const items = bundle.items.filter((item) => !onlyNow || availabilityIn(item, season) !== 'unavailable')

  return (
    <article className="sdv-bundle" data-complete={progress.complete || undefined}>
      <header className="sdv-bundle__head">
        <div>
          <h3>{bundle.name}</h3>
          <p>{t('stardew.bundles.reward', { reward: bundle.reward })}</p>
        </div>
        <p aria-label={t('stardew.bundles.progressLabel', { collected: progress.collected, slots: progress.slots })} className="sdv-bundle__count">
          {progress.complete ? <IconCheck size={16} /> : null}
          {progress.collected}/{progress.slots}
        </p>
      </header>
      {bundle.slots < bundle.items.length ? <p className="sdv-bundle__pick">{t('stardew.bundles.pick', { slots: bundle.slots, options: bundle.items.length })}</p> : null}
      {items.length === 0 ? <p className="sdv-empty">{t('stardew.bundles.noneNow')}</p> : null}
      <ul className="sdv-items">
        {items.map((item) => {
          const key = itemKey(room, bundle, item)
          return (
            <ItemRow
              availability={availabilityIn(item, season)}
              canEdit={canEdit}
              collected={collected.has(key)}
              item={item}
              key={key}
              onOpen={() => onOpen(open === key ? null : key)}
              onToggle={(next) => onToggle(key, next)}
              open={open === key}
              season={season}
              spare={progress.complete && !collected.has(key)}
            />
          )
        })}
      </ul>
    </article>
  )
}

type ItemRowProps = {
  item: BundleItem
  season: Season
  availability: Availability
  collected: boolean
  /** The bundle is already complete without this item. */
  spare: boolean
  canEdit: boolean
  open: boolean
  onOpen: () => void
  onToggle: (collected: boolean) => void
}

function ItemRow({ item, season, availability, collected, spare, canEdit, open, onOpen, onToggle }: ItemRowProps) {
  const { t } = useI18n()
  const isGold = item.id.startsWith('gold-')
  const amount = isGold ? formatGold(item.quantity) : item.quantity > 1 ? `×${item.quantity}` : ''
  const seasonName = t(`stardew.seasonLong.${season}`)
  const name = isGold ? amount : item.name

  return (
    <li className="sdv-item" data-availability={availability} data-collected={collected || undefined} data-spare={spare || undefined}>
      <div className="sdv-item__row">
        <button
          aria-checked={collected}
          aria-label={t('stardew.bundles.collectedLabel', { name })}
          className="sdv-check"
          disabled={!canEdit}
          onClick={() => onToggle(!collected)}
          role="checkbox"
          type="button"
        >
          {collected ? <IconCheck size={18} /> : null}
        </button>
        <button aria-expanded={open} className="sdv-item__main" onClick={onOpen} type="button">
          <span className="sdv-item__name">
            {name}
            {!isGold && amount ? <span className="sdv-item__qty">{amount}</span> : null}
            {item.quality ? (
              <span className="sdv-item__quality" data-quality={item.quality}>
                <IconStar size={12} />
                {t(`stardew.quality.${item.quality}`)}
              </span>
            ) : null}
          </span>
          <span className="sdv-item__source">{item.source}</span>
          <span className="sdv-item__tags">
            {availability === 'only' ? <span className="sdv-badge sdv-badge--accent">{t('stardew.bundles.only', { season: seasonName })}</span> : null}
            {availability === 'unavailable' ? <span className="sdv-badge sdv-badge--off">{t('stardew.bundles.unavailable')}</span> : null}
            {spare ? <span className="sdv-badge">{t('stardew.bundles.spare')}</span> : null}
            {availability === 'limited' || availability === 'unavailable' ? <SeasonMarks available={item.seasons} /> : null}
          </span>
          <IconChevron className="sdv-item__chevron" size={18} />
        </button>
      </div>
      {open ? (
        <div className="sdv-item__detail">
          <p className="sdv-item__how">{t('stardew.bundles.howTo')}</p>
          <ul>
            {item.tips.map((tip) => (
              <li key={tip}>{tip}</li>
            ))}
          </ul>
          <p className="sdv-item__when">
            {item.seasons.length >= 4
              ? t('stardew.bundles.anySeason')
              : t('stardew.bundles.availableIn', { seasons: item.seasons.map((entry) => t(`stardew.seasonLong.${entry}`)).join(t('stardew.listSeparator')) })}
          </p>
        </div>
      ) : null}
    </li>
  )
}
