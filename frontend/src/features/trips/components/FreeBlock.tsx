import { useId } from 'react'
import { useI18n } from '../../../shared/i18n/I18nProvider'
import { splitMinutes } from '../domain/schedule'
import type { FreeBlock as FreeBlockData, FreeItem } from '../types'
import { entryElementId } from './entryElementId'
import { IconChevron } from './icons'
import { Notes } from './Notes'
import { PlaceRow } from './PlaceRow'

type FreeBlockProps = {
  block: FreeBlockData
  adcode: string
  current: boolean
  openItemIds: ReadonlySet<string>
  onToggleItem: (id: string) => void
}

export function FreeBlock({ block, adcode, current, openItemIds, onToggleItem }: FreeBlockProps) {
  const { t } = useI18n()
  return (
    <div className="trips-free">
      <div className="trips-free-head">
        <span className="trips-pill trips-pill--free">{t('trips.tier.free')}</span>
        <p className="trips-free-title">{block.title}</p>
        {current && <span className="trips-pill trips-pill--now">{t('trips.now')}</span>}
        <span className="trips-free-span">{block.start}–{block.end}</span>
      </div>
      {block.summary && <p className="trips-free-summary">{block.summary}</p>}
      <ul className="trips-free-items">
        {block.items.map((item) => (
          <FreeItemRow adcode={adcode} item={item} key={item.id} onToggle={() => onToggleItem(item.id)} open={openItemIds.has(item.id)} />
        ))}
      </ul>
    </div>
  )
}

type FreeItemRowProps = { item: FreeItem; adcode: string; open: boolean; onToggle: () => void }

function FreeItemRow({ item, adcode, open, onToggle }: FreeItemRowProps) {
  const { t } = useI18n()
  const detailsId = useId()
  const expandable = Boolean(item.notes || item.place)

  const row = (
    <>
      <span className="trips-item-line">
        <span className="trips-item-title">{item.title}</span>
        {item.mark && <span className={`trips-pill trips-pill--${item.mark}`}>{t(`trips.mark.${item.mark}`)}</span>}
        {item.minutes !== undefined && <Duration minutes={item.minutes} />}
        {/* Kept even when empty, so durations line up down the list. */}
        <span className="trips-item-chevron">{expandable && <IconChevron className="trips-chevron" size={16} />}</span>
      </span>
      {item.summary && <span className="trips-item-summary">{item.summary}</span>}
    </>
  )

  return (
    <li className="trips-item" id={entryElementId(item.id)}>
      <span aria-hidden="true" className="trips-glyph trips-glyph--free" />
      {expandable ? (
        <>
          <button aria-controls={detailsId} aria-expanded={open} className="trips-item-row" onClick={onToggle} type="button">{row}</button>
          <div className="trips-item-details" hidden={!open} id={detailsId}>
            {item.notes && <Notes notes={item.notes} />}
            {item.place && <PlaceRow adcode={adcode} place={item.place} />}
          </div>
        </>
      ) : (
        <div className="trips-item-row">{row}</div>
      )}
    </li>
  )
}

function Duration({ minutes: total }: { minutes: number }) {
  const { t } = useI18n()
  const { minutes } = splitMinutes(total)
  const hours = Math.floor(total / 60)
  const text = hours === 0
    ? t('trips.duration.minutes', { minutes })
    : minutes === 0
      ? t('trips.duration.hours', { hours })
      : t('trips.duration.hoursMinutes', { hours, minutes })
  return <span className="trips-item-duration">{text}</span>
}
