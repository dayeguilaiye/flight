import { useEffect, useMemo, useRef, useState } from 'react'
import { useI18n } from '../../../shared/i18n/I18nProvider'
import { rooms } from '../data/catalog'
import { availabilityIn, bundleProgress } from '../domain/bundles'
import { buildSearchIndex, isStillNeeded, searchBundles, type SearchEntry } from '../domain/search'
import type { Season } from '../types'
import { IconClose, IconSearch } from './icons'
import { ItemRow } from './ItemRow'

const index = buildSearchIndex(rooms)

type BundleSearchProps = {
  season: Season
  collected: ReadonlySet<string>
  canEdit: boolean
  onToggle: (key: string, collected: boolean) => void
  onClose: () => void
  /** Closes the search and shows the item in its bundle. */
  onReveal: (entry: SearchEntry) => void
}

/** Full-screen on phones so the keyboard never covers the field; a top-anchored panel on wider screens. */
export function BundleSearch({ season, collected, canEdit, onToggle, onClose, onReveal }: BundleSearchProps) {
  const { t } = useI18n()
  const root = useRef<HTMLDivElement>(null)
  const input = useRef<HTMLInputElement>(null)
  const close = useRef(onClose)
  close.current = onClose
  // Revealing an item moves focus to it instead of back to the opener.
  const restoreFocus = useRef(true)
  const [raw, setRaw] = useState('')
  const [open, setOpen] = useState<string | null>(null)
  // Results are ordered by what was collected when the query was typed, so ticking a row
  // does not move it out from under the finger.
  const [basis, setBasis] = useState(collected)
  const result = useMemo(() => searchBundles(index, raw, basis), [raw, basis])

  useEffect(() => {
    const opener = document.activeElement
    input.current?.focus()
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') close.current()
    }
    document.addEventListener('keydown', onKeyDown)
    const overflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => {
      document.removeEventListener('keydown', onKeyDown)
      document.body.style.overflow = overflow
      if (restoreFocus.current && opener instanceof HTMLElement) opener.focus()
    }
  }, [])

  // iOS keeps the layout viewport when the keyboard opens, so a fixed layer would run under it.
  // Sizing to the visual viewport keeps the last results reachable above the keyboard.
  useEffect(() => {
    const viewport = window.visualViewport
    const element = root.current
    if (!viewport || !element) return
    const update = () => {
      element.style.setProperty('--sdv-search-top', `${viewport.offsetTop}px`)
      element.style.setProperty('--sdv-search-height', `${viewport.height}px`)
    }
    update()
    viewport.addEventListener('resize', update)
    viewport.addEventListener('scroll', update)
    return () => {
      viewport.removeEventListener('resize', update)
      viewport.removeEventListener('scroll', update)
    }
  }, [])

  function clear() {
    setRaw('')
    setOpen(null)
    input.current?.focus()
  }

  function reveal(entry: SearchEntry) {
    restoreFocus.current = false
    onReveal(entry)
  }

  const shown = raw.trim()
  const needed = result.matches.filter((hit) => isStillNeeded(hit.entry, collected)).length

  const rows = (entries: readonly { entry: SearchEntry; highlight?: readonly number[] }[]) => (
    <ul className="sdv-items sdv-search__list">
      {entries.map(({ entry, highlight }) => {
        const isCollected = collected.has(entry.key)
        return (
          <ItemRow
            availability={availabilityIn(entry.item, season)}
            canEdit={canEdit}
            collected={isCollected}
            context={t('stardew.search.context', { room: entry.room.name, bundle: entry.bundle.name })}
            highlight={highlight}
            item={entry.item}
            key={entry.key}
            onOpen={() => setOpen(open === entry.key ? null : entry.key)}
            onReveal={() => reveal(entry)}
            onToggle={(next) => onToggle(entry.key, next)}
            open={open === entry.key}
            season={season}
            spare={bundleProgress(entry.room, entry.bundle, collected).complete && !isCollected}
          />
        )
      })}
    </ul>
  )

  const related =
    result.related.length > 0 ? (
      <section className="sdv-search__group">
        <h3 className="sdv-search__heading">{t('stardew.search.related', { query: shown })}</h3>
        {rows(result.related.map((entry) => ({ entry })))}
      </section>
    ) : null

  return (
    <div className="sdv-search" ref={root}>
      <div aria-hidden="true" className="sdv-search__backdrop" onClick={onClose} />
      <div aria-label={t('stardew.search.title')} aria-modal="true" className="sdv-search__panel" role="dialog">
        <div className="sdv-search__bar">
          <div className="sdv-search__field">
            <IconSearch className="sdv-search__icon" size={18} />
            <input
              aria-label={t('stardew.search.label')}
              autoCapitalize="off"
              autoComplete="off"
              autoCorrect="off"
              className="sdv-search__input"
              enterKeyHint="search"
              inputMode="search"
              onChange={(event) => {
                setRaw(event.target.value)
                setBasis(collected)
                setOpen(null)
              }}
              placeholder={t('stardew.search.placeholder')}
              ref={input}
              spellCheck={false}
              type="search"
              value={raw}
            />
            {raw ? (
              <button aria-label={t('stardew.search.clear')} className="sdv-search__clear" onClick={clear} type="button">
                <IconClose size={16} />
              </button>
            ) : null}
          </div>
          <button className="sdv-search__cancel" onClick={onClose} type="button">
            {t('stardew.cancel')}
          </button>
        </div>

        <div className="sdv-search__results">
          {!result.query ? (
            <p className="sdv-search__hint">{t('stardew.search.hint')}</p>
          ) : result.matches.length > 0 ? (
            <>
              <p aria-live="polite" className="sdv-search__summary">
                {needed > 0 ? t('stardew.search.summary', { found: result.matches.length, needed }) : t('stardew.search.summaryNone', { found: result.matches.length })}
              </p>
              {rows(result.matches)}
              {related}
            </>
          ) : (
            <>
              <div aria-live="polite" className="sdv-search__none">
                {result.latin ? (
                  <p className="sdv-search__none-title">{t('stardew.search.noPinyin', { query: result.query })}</p>
                ) : result.related.length > 0 ? (
                  // Something below mentions the word, so a flat "not needed" would mislead.
                  <p className="sdv-search__none-title">{t('stardew.search.noItemNamed', { query: shown })}</p>
                ) : (
                  <>
                    <p className="sdv-search__none-title">{t('stardew.search.notNeeded', { query: shown })}</p>
                    <p className="sdv-search__none-body">{t('stardew.search.noName')}</p>
                  </>
                )}
              </div>
              {result.suggestions.length > 0 ? (
                <section className="sdv-search__group">
                  <h3 className="sdv-search__heading">{t('stardew.search.similar')}</h3>
                  {rows(result.suggestions.map((entry) => ({ entry })))}
                </section>
              ) : null}
              {related}
            </>
          )}
        </div>
      </div>
    </div>
  )
}
