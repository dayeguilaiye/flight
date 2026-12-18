import { useEffect, useMemo, useRef, useState } from 'react'
import { useI18n } from '../../../shared/i18n/I18nProvider'
import { itemKey, rooms, type Bundle, type Room } from '../data/catalog'
import { availabilityIn, bundleProgress, overallProgress, roomProgress } from '../domain/bundles'
import type { SearchEntry } from '../domain/search'
import type { Season } from '../types'
import { ToggleChip } from './controls'
import { BundleSearch } from './BundleSearch'
import { IconCheck, IconSearch } from './icons'
import { ItemRow } from './ItemRow'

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
  const [searching, setSearching] = useState(false)
  const section = useRef<HTMLElement>(null)
  const roomsRow = useRef<HTMLDivElement>(null)
  // An item revealed from the search, to scroll to once its room has rendered.
  const pendingReveal = useRef<string | null>(null)
  const room = rooms.find((candidate) => candidate.id === roomId) ?? rooms[0]
  const overall = useMemo(() => overallProgress(rooms, collected), [collected])
  const seasonName = t(`stardew.seasonLong.${season}`)

  useEffect(() => {
    const key = pendingReveal.current
    if (!key) return
    pendingReveal.current = null
    const row = section.current?.querySelector<HTMLElement>(`[data-item-key="${key}"]`)
    if (!row) return
    // Centre the row in the part of the screen the sticky header leaves visible.
    const header = document.querySelector<HTMLElement>('.sdv-top')
    const pinned = header && getComputedStyle(header).position === 'sticky'
    row.style.scrollMarginTop = pinned ? `${header.getBoundingClientRect().height}px` : ''
    row.querySelector<HTMLElement>('.sdv-item__main')?.focus({ preventScroll: true })
    row.scrollIntoView?.({ block: 'center' })
  })

  function selectRoom(id: string) {
    setRoomId(id)
    // The rooms row may be pinned over a long list; a new room starts from its first bundle.
    const row = roomsRow.current
    const list = section.current?.querySelector<HTMLElement>('.sdv-room-reward')
    if (!row || !list || !window.scrollBy) return
    const under = row.getBoundingClientRect().bottom
    const top = list.getBoundingClientRect().top
    if (top < under) window.scrollBy({ top: top - under - 8 })
  }

  function reveal(entry: SearchEntry) {
    setSearching(false)
    setRoomId(entry.room.id)
    if (hideDone && bundleProgress(entry.room, entry.bundle, collected).complete) setHideDone(false)
    if (onlyNow && availabilityIn(entry.item, season) === 'unavailable') setOnlyNow(false)
    setOpen(entry.key)
    pendingReveal.current = entry.key
  }

  const bundles = room.bundles.filter((bundle) => !hideDone || !bundleProgress(room, bundle, collected).complete)

  return (
    <section aria-label={t('stardew.tab.bundles')} className="sdv-panel" ref={section}>
      <div className="sdv-overall">
        <strong>{t('stardew.bundles.overall', { complete: overall.complete, total: overall.total })}</strong>
        <progress aria-label={t('stardew.bundles.overallLabel')} max={overall.total} value={overall.complete} />
      </div>

      <button className="sdv-search-entry" onClick={() => setSearching(true)} type="button">
        <IconSearch size={18} />
        <span>{t('stardew.search.placeholder')}</span>
      </button>
      {searching ? (
        <BundleSearch canEdit={canEdit} collected={collected} onClose={() => setSearching(false)} onReveal={reveal} onToggle={onToggle} season={season} />
      ) : null}

      <div aria-label={t('stardew.bundles.rooms')} className="sdv-rooms" ref={roomsRow} role="tablist">
        {rooms.map((candidate) => {
          const progress = roomProgress(candidate, collected)
          return (
            <button
              aria-selected={candidate.id === room.id}
              className="sdv-rooms__btn"
              data-done={progress.complete === progress.total || undefined}
              key={candidate.id}
              onClick={() => selectRoom(candidate.id)}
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
      <p className="sdv-hint sdv-room-reward">{t('stardew.bundles.roomReward', { reward: room.reward })}</p>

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
              itemKey={key}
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
