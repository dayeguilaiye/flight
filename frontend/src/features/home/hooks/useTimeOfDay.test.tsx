// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, useLocation, useNavigate } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { useTimeOfDay } from './useTimeOfDay'

const STORAGE_KEY = 'flight.time'

function TimeProbe() {
  const { time, choice, choose } = useTimeOfDay()
  const location = useLocation()
  const navigate = useNavigate()

  return (
    <>
      <output aria-label="Time">{time}</output>
      <output aria-label="Choice">{choice}</output>
      <output aria-label="Search">{location.search}</output>
      <output aria-label="State">{JSON.stringify(location.state)}</output>
      <button onClick={() => choose('night')} type="button">Choose night</button>
      <button onClick={() => choose('auto')} type="button">Choose auto</button>
      <button onClick={() => navigate(-1)} type="button">Back</button>
    </>
  )
}

type Entries = NonNullable<Parameters<typeof MemoryRouter>[0]['initialEntries']>

function renderTime(initialEntries: Entries = ['/']) {
  render(
    <MemoryRouter initialEntries={initialEntries}>
      <TimeProbe />
    </MemoryRouter>,
  )
}

const shown = (label: string) => screen.getByLabelText(label).textContent
const press = (name: string) => userEvent.click(screen.getByRole('button', { name }))

beforeEach(() => {
  // Only the date: the user-event helpers need real timers.
  vi.useFakeTimers({ now: new Date(2026, 10, 27, 12, 0), toFake: ['Date'] })
})

afterEach(() => {
  cleanup()
  window.localStorage.clear()
  vi.useRealTimers()
})

describe('useTimeOfDay', () => {
  it('follows the clock by default', () => {
    renderTime()

    expect(shown('Time')).toBe('day')
    expect(shown('Choice')).toBe('auto')
  })

  it('shows and stores a chosen time', async () => {
    renderTime()
    await press('Choose night')

    expect(shown('Time')).toBe('night')
    expect(shown('Choice')).toBe('night')
    expect(window.localStorage.getItem(STORAGE_KEY)).toBe('night')
  })

  it('restores a stored choice, and forgets it on auto', async () => {
    window.localStorage.setItem(STORAGE_KEY, 'dusk')
    renderTime()
    expect(shown('Time')).toBe('dusk')
    expect(shown('Choice')).toBe('dusk')

    await press('Choose auto')
    expect(shown('Time')).toBe('day')
    expect(shown('Choice')).toBe('auto')
    expect(window.localStorage.getItem(STORAGE_KEY)).toBeNull()
  })

  it('lets the URL win until a choice removes it, keeping the other parameters and the state', async () => {
    window.localStorage.setItem(STORAGE_KEY, 'day')
    renderTime([{ pathname: '/', search: '?time=dusk&look=globe', state: { deskFocus: true } }])
    expect(shown('Time')).toBe('dusk')
    expect(shown('Choice')).toBe('dusk')

    await press('Choose night')
    expect(shown('Time')).toBe('night')
    expect(shown('Search')).toBe('?look=globe')
    expect(shown('State')).toBe('{"deskFocus":true}')
  })

  it('keeps the choice on going back to an entry that still carries the parameter', async () => {
    renderTime(['/?time=dusk', '/?time=dusk&look=globe'])
    await press('Choose night')
    await press('Back')

    expect(shown('Time')).toBe('night')
    expect(shown('Search')).toBe('')
  })
})
