// @vitest-environment jsdom
import { cleanup, render, screen, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, describe, expect, it } from 'vitest'
import { I18nProvider } from '../../../shared/i18n/I18nProvider'
import { TripsPage } from './TripsPage'

afterEach(cleanup)

describe('TripsPage', () => {
  it('lists the guides and the tools apart', () => {
    render(<I18nProvider><MemoryRouter><TripsPage /></MemoryRouter></I18nProvider>)
    const section = (name: string) => {
      const element = screen.getByRole('heading', { level: 2, name }).closest('section')
      if (!element) throw new Error(`no section ${name}`)
      return within(element)
    }
    expect(section('攻略').getByRole('link', { name: /厦门/ }).getAttribute('href')).toBe('/trips/xiamen-2026')
    expect(section('工具').getByRole('link', { name: /出行时间计算器.*需要密码/ }).getAttribute('href')).toBe('/trips/tools/departure')
  })
})
