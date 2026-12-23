// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { afterEach, describe, expect, it } from 'vitest'
import { I18nProvider } from '../../../shared/i18n/I18nProvider'
import { TripPage } from './TripPage'
import { TripsPage } from './TripsPage'

function renderAt(path: string) {
  return render(
    <I18nProvider>
      <MemoryRouter initialEntries={[path]}>
        <Routes>
          <Route element={<TripsPage />} path="/trips" />
          <Route element={<TripPage />} path="/trips/:tripId" />
        </Routes>
      </MemoryRouter>
    </I18nProvider>,
  )
}

afterEach(cleanup)

describe('TripPage', () => {
  it('opens on today and shows what is happening and what is next', () => {
    renderAt('/trips/xiamen-2026?now=2026-12-26T10:30')
    expect(screen.getByRole('tab', { name: '周六 26 今天' }).getAttribute('aria-selected')).toBe('true')
    const next = screen.getByRole('button', { name: /下一个准点/ })
    expect(next.textContent).toContain('周日 11:00 钟鼓索道取票')
    expect(next.textContent).toContain('还有 1 天')
    expect(screen.getByText('西海岸').closest('li')?.getAttribute('aria-current')).toBe('time')
  })

  it('opens the day of the next fixed stop', async () => {
    renderAt('/trips/xiamen-2026?now=2026-12-26T10:30')
    await userEvent.click(screen.getByRole('button', { name: /下一个准点/ }))
    expect(screen.getByRole('heading', { name: '植物园、索道、回家' })).toBeTruthy()
  })

  it('shows the bookings, and keeps ticks while switching tabs', async () => {
    renderAt('/trips/xiamen-2026?now=2026-12-23T10:00')
    await userEvent.click(screen.getByRole('tab', { name: '清单' }))
    expect(screen.getByRole('heading', { name: '已订' })).toBeTruthy()
    expect(screen.getByText('川航 3U8301')).toBeTruthy()

    await userEvent.click(screen.getByRole('checkbox', { name: '折叠伞' }))
    await userEvent.click(screen.getByRole('tab', { name: '周五 25' }))
    await userEvent.click(screen.getByRole('tab', { name: '清单' }))
    expect(screen.getByRole('checkbox', { name: '折叠伞' }).getAttribute('aria-checked')).toBe('true')
  })

  it('sends an unknown trip to the list', () => {
    renderAt('/trips/nowhere')
    expect(screen.getByRole('heading', { name: '旅行' })).toBeTruthy()
    expect(screen.getByRole('link', { name: /厦门/ }).getAttribute('href')).toBe('/trips/xiamen-2026')
  })
})
