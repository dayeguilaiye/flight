// @vitest-environment jsdom
import { cleanup, render, screen, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, describe, expect, it } from 'vitest'
import { I18nProvider } from '../../../shared/i18n/I18nProvider'
import { translate } from '../../../shared/i18n/resources'
import { HomePage } from './HomePage'

const previousTitle = document.title

afterEach(() => {
  cleanup()
  document.title = previousTitle
})

describe('HomePage', () => {
  it('shows the sticker book without WebGL and sets the home document title', () => {
    document.title = 'Previous page'

    render(
      <I18nProvider>
        <MemoryRouter>
          <HomePage />
        </MemoryRouter>
      </I18nProvider>,
    )

    const navigation = within(screen.getByRole('navigation', { name: translate('zh-CN', 'home.stickers.label') }))
    expect(navigation.getAllByRole('link')).toHaveLength(5)
    expect(navigation.getByRole('link', { name: '进入GORM 与 sqlc' }).getAttribute('href')).toBe('/gorm-vs-sqlc')
    expect(navigation.getByRole('link', { name: '进入听见乐理' }).getAttribute('href')).toBe('/music-theory')
    expect(navigation.getByRole('link', { name: '进入像素健身房' }).getAttribute('href')).toBe('/fitness')
    expect(navigation.getByRole('link', { name: '进入星露谷助手' }).getAttribute('href')).toBe('/stardew')
    expect(navigation.getByRole('link', { name: '进入旅行' }).getAttribute('href')).toBe('/trips')
    expect(screen.getAllByRole('link').map((link) => link.getAttribute('href'))).not.toContain('/llm-api-tester')
    expect(document.body.textContent).not.toContain('即将')
    expect(document.title).toBe(translate('zh-CN', 'home.documentTitle'))
  })
})
