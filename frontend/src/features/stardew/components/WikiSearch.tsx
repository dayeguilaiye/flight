import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { useI18n } from '../../../shared/i18n/I18nProvider'
import { wiki } from '../data/wikiIndex'
import { bundleNeeds, buildWikiIndex, lovedBy, searchWiki, serviceStatus, type WikiKind, type WikiSearchEntry, type WikiSearchHit } from '../domain/wiki'
import { IconChevron, IconClose, IconExternal, IconSearch } from './icons'
import { festivalDate, ServiceRowHead, useWiki, VerdictBadge, WikiDetail } from './WikiDetail'

const index = buildWikiIndex(wiki)
/** Rows per kind before the rest fold behind "N more". */
const groupLimit = 8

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
  Array.from(name).forEach((char, position) => {
    if (marked.has(position) !== runMarked) {
      flush()
      runMarked = marked.has(position)
    }
    run += char
  })
  flush()
  return parts
}

/** The one line under a result's name that says why it matters. */
function Context({ entry }: { entry: WikiSearchEntry }) {
  const { t } = useI18n()
  const { collected } = useWiki()
  const separator = t('stardew.listSeparator')
  switch (entry.kind) {
    case 'item': {
      const curated = wiki.item(entry.id)
      if (curated) {
        return (
          <>
            <VerdictBadge verdict={curated.verdict} />
            <span>{curated.summary}</span>
          </>
        )
      }
      if (bundleNeeds(wiki.rooms, entry.id, collected).length > 0) return <span>{t('stardew.wiki.search.inBundles')}</span>
      const lovers = lovedBy(wiki.villagers, entry.id)
      if (lovers.length > 0) return <span>{t('stardew.wiki.search.lovedBy', { names: lovers.slice(0, 2).map((villager) => villager.name).join(separator) })}</span>
      if (wiki.universalGifts.loves.includes(entry.id)) return <span>{t('stardew.wiki.item.lovedByAll')}</span>
      const crop = wiki.crop(entry.id)
      return crop ? <span>{t('stardew.wiki.search.crop', { seasons: crop.seasons.map((season) => t(`stardew.seasonLong.${season}`)).join(separator) })}</span> : null
    }
    case 'villager':
      return <span>{wiki.villager(entry.id)?.role}</span>
    case 'service':
      return <span>{wiki.service(entry.id)?.needs.join(separator)}</span>
    case 'festival': {
      const festival = wiki.festival(entry.id)
      return festival ? <span>{festivalDate(t, festival)}</span> : null
    }
    case 'route':
      return <span>{wiki.route(entry.id)?.income ?? wiki.route(entry.id)?.summary}</span>
  }
}

type ResultRowProps = { entry: WikiSearchEntry; highlight?: readonly number[]; phrase?: string; open: boolean; onToggle: () => void }

function ResultRow({ entry, highlight, phrase, open, onToggle }: ResultRowProps) {
  const { today } = useWiki()
  const name = highlight && highlight.length > 0 ? markName(entry.name, highlight) : entry.name
  const service = entry.kind === 'service' ? wiki.service(entry.id) : undefined
  return (
    <li className="sdv-wiki-row" data-open={open || undefined}>
      <button aria-expanded={open} className="sdv-wiki-row__main" onClick={onToggle} type="button">
        <span className="sdv-wiki-row__text">
          {service ? (
            <ServiceRowHead detail={phrase} name={name} service={service} status={serviceStatus(service, today)} />
          ) : (
            <>
              <strong className="sdv-wiki-row__title">{name}</strong>
              <span className="sdv-wiki-row__sub sdv-wiki-row__context">{phrase ? <span>{phrase}</span> : <Context entry={entry} />}</span>
            </>
          )}
        </span>
        <IconChevron className="sdv-item__chevron" size={18} />
      </button>
      {open ? (
        <div className="sdv-wiki-row__detail">
          <WikiDetail target={entry} />
        </div>
      ) : null}
    </li>
  )
}

/** Full-screen on phones like the bundle search; finds items, villagers, shops, festivals and routes. */
export function WikiSearch({ onClose }: { onClose: () => void }) {
  const { t } = useI18n()
  const root = useRef<HTMLDivElement>(null)
  const input = useRef<HTMLInputElement>(null)
  const close = useRef(onClose)
  close.current = onClose
  const [raw, setRaw] = useState('')
  const [open, setOpen] = useState<string | null>(null)
  const [expanded, setExpanded] = useState<ReadonlySet<WikiKind>>(new Set())
  const result = useMemo(() => searchWiki(index, raw), [raw])

  useEffect(() => {
    const opener = document.activeElement
    input.current?.focus()
    const onKeyDown = (event: KeyboardEvent) => {
      // A sheet opened from a result closes first.
      if (event.key === 'Escape' && !document.querySelector('.sdv-sheet')) close.current()
    }
    document.addEventListener('keydown', onKeyDown)
    const overflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => {
      document.removeEventListener('keydown', onKeyDown)
      document.body.style.overflow = overflow
      if (opener instanceof HTMLElement) opener.focus()
    }
  }, [])

  // Sized to the visual viewport so the keyboard never covers the last results (see BundleSearch).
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

  const shown = raw.trim()
  const keyOf = (entry: WikiSearchEntry) => `${entry.kind}:${entry.id}`
  const row = (entry: WikiSearchEntry, hit?: WikiSearchHit) => (
    <ResultRow
      entry={entry}
      highlight={hit?.highlight}
      key={keyOf(entry)}
      onToggle={() => setOpen(open === keyOf(entry) ? null : keyOf(entry))}
      open={open === keyOf(entry)}
      phrase={hit?.phrase}
    />
  )

  return (
    <div className="sdv-search" ref={root}>
      <div aria-hidden="true" className="sdv-search__backdrop" onClick={onClose} />
      <div aria-label={t('stardew.wiki.search.title')} aria-modal="true" className="sdv-search__panel" role="dialog">
        <div className="sdv-search__bar">
          <div className="sdv-search__field">
            <IconSearch className="sdv-search__icon" size={18} />
            <input
              aria-label={t('stardew.wiki.search.label')}
              autoCapitalize="off"
              autoComplete="off"
              autoCorrect="off"
              className="sdv-search__input"
              enterKeyHint="search"
              inputMode="search"
              onChange={(event) => {
                setRaw(event.target.value)
                setOpen(null)
                setExpanded(new Set())
              }}
              placeholder={t('stardew.wiki.search.placeholder')}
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
            <p className="sdv-search__hint">{t('stardew.wiki.search.hint')}</p>
          ) : result.groups.length > 0 ? (
            result.groups.map((group) => {
              const all = expanded.has(group.kind)
              const hits = all ? group.hits : group.hits.slice(0, groupLimit)
              return (
                <section className="sdv-search__group" key={group.kind}>
                  <h3 className="sdv-search__heading">{t(`stardew.wiki.search.group.${group.kind}`)}</h3>
                  <ul className="sdv-search__list sdv-wiki-list">{hits.map((hit) => row(hit.entry, hit))}</ul>
                  {group.hits.length > hits.length ? (
                    <button className="sdv-btn sdv-btn--small sdv-btn--quiet" onClick={() => setExpanded(new Set([...expanded, group.kind]))} type="button">
                      {t('stardew.wiki.more', { count: group.hits.length - hits.length })}
                    </button>
                  ) : null}
                </section>
              )
            })
          ) : (
            <>
              <div aria-live="polite" className="sdv-search__none">
                <p className="sdv-search__none-title">{t('stardew.wiki.search.none', { query: shown })}</p>
                <a className="sdv-wiki-out" href={`https://zh.stardewvalleywiki.com/index.php?search=${encodeURIComponent(shown)}`} rel="noreferrer" target="_blank">
                  {t('stardew.wiki.search.onWiki')}
                  <IconExternal size={15} />
                </a>
              </div>
              {result.suggestions.length > 0 ? (
                <section className="sdv-search__group">
                  <h3 className="sdv-search__heading">{t('stardew.search.similar')}</h3>
                  <ul className="sdv-search__list sdv-wiki-list">{result.suggestions.map((entry) => row(entry))}</ul>
                </section>
              ) : null}
            </>
          )}
        </div>
      </div>
    </div>
  )
}
