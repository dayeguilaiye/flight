import { useEffect, useRef, useState } from 'react'
import { useI18n } from '../../../shared/i18n/I18nProvider'
import { IconSearch } from './icons'
import { WikiSearch } from './WikiSearch'
import { WikiItems, WikiRoutes, WikiServices, WikiVillagers } from './WikiSections'
import { WikiToday } from './WikiToday'

export const wikiSections = ['today', 'services', 'villagers', 'items', 'routes'] as const
export type WikiSection = (typeof wikiSections)[number]

/**
 * A quick reference for the questions that come up mid-game, read against the
 * save's date and progress. Every section stays mounted, so its filters and
 * open rows survive switching back and forth.
 */
export function WikiTab({ active }: { active: boolean }) {
  const { t } = useI18n()
  const [section, setSection] = useState<WikiSection>('today')
  const [searching, setSearching] = useState(false)
  const panel = useRef<HTMLElement>(null)
  const sectionsRow = useRef<HTMLDivElement>(null)

  // Leaving the tab from inside the search (a route's "go to tasks") closes it, or it would keep the page from scrolling.
  useEffect(() => {
    if (!active) setSearching(false)
  }, [active])

  function select(next: WikiSection) {
    setSection(next)
    // The row may be pinned over a long list; a new section starts from its top.
    const row = sectionsRow.current
    const list = panel.current?.querySelector<HTMLElement>('.sdv-wiki-sections')
    if (!row || !list || !window.scrollBy) return
    const under = row.getBoundingClientRect().bottom
    const top = list.getBoundingClientRect().top
    if (top < under) window.scrollBy({ top: top - under - 8 })
  }

  return (
    <section aria-label={t('stardew.tab.wiki')} className="sdv-panel" ref={panel}>
      <button className="sdv-search-entry" onClick={() => setSearching(true)} type="button">
        <IconSearch size={18} />
        <span>{t('stardew.wiki.search.placeholder')}</span>
      </button>
      {searching ? <WikiSearch onClose={() => setSearching(false)} /> : null}

      <div aria-label={t('stardew.wiki.sectionsLabel')} className="sdv-rooms" ref={sectionsRow} role="tablist">
        {wikiSections.map((entry) => (
          <button aria-selected={entry === section} className="sdv-rooms__btn" key={entry} onClick={() => select(entry)} role="tab" type="button">
            {t(`stardew.wiki.section.${entry}`)}
          </button>
        ))}
      </div>

      <div className="sdv-wiki-sections">
        <div className="sdv-panel" hidden={section !== 'today'}>
          <WikiToday />
        </div>
        <div className="sdv-panel" hidden={section !== 'services'}>
          <WikiServices />
        </div>
        <div className="sdv-panel" hidden={section !== 'villagers'}>
          <WikiVillagers />
        </div>
        <div className="sdv-panel" hidden={section !== 'items'}>
          <WikiItems />
        </div>
        <div className="sdv-panel" hidden={section !== 'routes'}>
          <WikiRoutes />
        </div>
      </div>
    </section>
  )
}
