// @vitest-environment jsdom
import { cleanup, render, screen, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, describe, expect, it } from 'vitest'
import { I18nProvider } from '../../../shared/i18n/I18nProvider'
import { localeStorageKey } from '../../../shared/i18n/locale'
import { translate } from '../../../shared/i18n/resources'
import { works } from '../content/works'
import { StickerBookPage } from './StickerBook'

function renderStickerBook() {
  render(
    <I18nProvider>
      <MemoryRouter>
        <StickerBookPage />
      </MemoryRouter>
    </I18nProvider>,
  )
}

afterEach(() => {
  cleanup()
  window.localStorage.clear()
})

describe('StickerBookPage', () => {
  it.each(['zh-CN', 'en'] as const)('links each work with a translated accessible name in %s', (locale) => {
    window.localStorage.setItem(localeStorageKey, locale)
    renderStickerBook()

    const navigation = within(screen.getByRole('navigation', { name: translate(locale, 'home.stickers.label') }))
    expect(navigation.getAllByRole('link')).toHaveLength(works.length)
    for (const work of works) {
      const name = translate(locale, 'home.desk.enter', { name: translate(locale, work.titleKey) })
      expect(navigation.getByRole('link', { name }).getAttribute('href')).toBe(work.path)
    }
  })

  it('shows exactly one owner-only badge on Pixel Gym', () => {
    renderStickerBook()

    const badge = translate('zh-CN', 'home.stickers.ownerOnly')
    const gym = screen.getByRole('link', {
      name: translate('zh-CN', 'home.desk.enter', { name: translate('zh-CN', 'home.fitness.title') }),
    })
    expect(screen.getAllByText(badge)).toHaveLength(1)
    expect(within(gym).getByText(badge)).toBeTruthy()
    expect(gym.getAttribute('href')).toBe('/fitness')
  })

  it('links the ICP registration to the official registration site', () => {
    renderStickerBook()

    expect(screen.getByRole('link', { name: '蜀ICP备20006375号-1' }).getAttribute('href')).toBe('https://beian.miit.gov.cn/')
  })
})
