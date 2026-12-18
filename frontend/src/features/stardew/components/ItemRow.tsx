import type { ReactNode } from 'react'
import { useI18n } from '../../../shared/i18n/I18nProvider'
import type { BundleItem } from '../data/catalog'
import { isGoldPayment, type Availability } from '../domain/bundles'
import type { Season } from '../types'
import { SeasonMarks, formatGold, buzz } from './controls'
import { IconCheck, IconChevron, IconStar } from './icons'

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
  /** Stored item key, so the bundles view can find the row to scroll to. */
  itemKey?: string
  /** Character indexes of the name to mark, for search results. */
  highlight?: readonly number[]
  /** "Room · bundle", for rows shown outside their bundle. */
  context?: string
  /** Shows a button in the details that jumps to the item in its bundle. */
  onReveal?: () => void
}

function markName(name: string, highlight: readonly number[]): ReactNode[] {
  const marked = new Set(highlight)
  const parts: ReactNode[] = []
  let run = ''
  let runMarked = false
  const flush = () => {
    if (!run) return
    parts.push(runMarked ? <mark className="sdv-mark" key={parts.length}>{run}</mark> : run)
    run = ''
  }
  Array.from(name).forEach((char, index) => {
    if (marked.has(index) !== runMarked) {
      flush()
      runMarked = marked.has(index)
    }
    run += char
  })
  flush()
  return parts
}

export function ItemRow({ item, season, availability, collected, spare, canEdit, open, onOpen, onToggle, itemKey, highlight, context, onReveal }: ItemRowProps) {
  const { t } = useI18n()
  const isGold = isGoldPayment(item)
  const amount = isGold ? formatGold(item.quantity) : item.quantity > 1 ? `×${item.quantity}` : ''
  const seasonName = t(`stardew.seasonLong.${season}`)
  const name = isGold ? amount : item.name

  return (
    <li className="sdv-item" data-availability={availability} data-collected={collected || undefined} data-item-key={itemKey} data-spare={spare || undefined}>
      <div className="sdv-item__row">
        <button
          aria-checked={collected}
          aria-label={t('stardew.bundles.collectedLabel', { name })}
          className="sdv-check"
          disabled={!canEdit}
          onClick={() => {
            buzz()
            onToggle(!collected)
          }}
          role="checkbox"
          type="button"
        >
          {collected ? <IconCheck size={18} /> : null}
        </button>
        <button aria-expanded={open} className="sdv-item__main" onClick={onOpen} type="button">
          <span className="sdv-item__name">
            {highlight && !isGold ? <span>{markName(name, highlight)}</span> : name}
            {!isGold && amount ? <span className="sdv-item__qty">{amount}</span> : null}
            {item.quality ? (
              <span className="sdv-item__quality" data-quality={item.quality}>
                <IconStar size={12} />
                {t(`stardew.quality.${item.quality}`)}
              </span>
            ) : null}
          </span>
          {context ? <span className="sdv-item__context">{context}</span> : null}
          <span className="sdv-item__meta">
            <span className="sdv-item__source">{item.source}</span>
            {/* A greyed row with the season marks already says "not this season"; the words are for screen readers. */}
            <span className="sdv-item__tags">
              {availability === 'only' ? <span className="sdv-badge sdv-badge--accent">{t('stardew.bundles.only', { season: seasonName })}</span> : null}
              {availability === 'unavailable' ? <span className="sdv-sr">{t('stardew.bundles.unavailable')}</span> : null}
              {spare ? <span className="sdv-badge">{t('stardew.bundles.spare')}</span> : null}
              {availability === 'limited' || availability === 'unavailable' ? <SeasonMarks available={item.seasons} /> : null}
            </span>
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
          {onReveal ? (
            <button className="sdv-btn sdv-btn--small sdv-item__reveal" onClick={onReveal} type="button">
              {t('stardew.search.reveal')}
            </button>
          ) : null}
        </div>
      ) : null}
    </li>
  )
}
