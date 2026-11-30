// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, useLocation, useNavigate } from 'react-router-dom'
import { afterEach, describe, expect, it } from 'vitest'
import { useDeskNavigation } from './useDeskNavigation'

function DeskNavigationProbe() {
  const { look, focus, exit } = useDeskNavigation()

  return (
    <>
      <output aria-label="Focused object">{look ?? 'overview'}</output>
      <button onClick={() => focus('keyboard')} type="button">Focus keyboard</button>
      <button onClick={() => focus('notebook')} type="button">Focus notebook</button>
      <button onClick={exit} type="button">Exit close-up</button>
    </>
  )
}

function LocationProbe() {
  const location = useLocation()
  const navigate = useNavigate()

  return (
    <>
      <output aria-label="Pathname">{location.pathname}</output>
      <output aria-label="Search">{location.search}</output>
      <button onClick={() => navigate(-1)} type="button">Back</button>
      <button onClick={() => navigate(1)} type="button">Forward</button>
    </>
  )
}

function renderNavigation(initialEntries: string[]) {
  render(
    <MemoryRouter initialEntries={initialEntries}>
      <DeskNavigationProbe />
      <LocationProbe />
    </MemoryRouter>,
  )
}

afterEach(cleanup)

describe('useDeskNavigation', () => {
  it.each([
    { entry: '/', expected: 'overview' },
    { entry: '/?look=notebook', expected: 'notebook' },
    { entry: '/?look=keyboard', expected: 'keyboard' },
    { entry: '/?look=console', expected: 'console' },
    { entry: '/?look=mug', expected: 'overview' },
    { entry: '/?look=Keyboard', expected: 'overview' },
  ])('reads $expected from $entry', ({ entry, expected }) => {
    renderNavigation([entry])

    expect(screen.getByLabelText('Focused object').textContent).toBe(expected)
  })

  it('pushes a keyboard close-up and exits back to the overview history entry', async () => {
    const user = userEvent.setup()
    renderNavigation(['/'])

    await user.click(screen.getByRole('button', { name: 'Focus keyboard' }))
    expect(screen.getByLabelText('Pathname').textContent).toBe('/')
    expect(screen.getByLabelText('Search').textContent).toBe('?look=keyboard')
    expect(screen.getByLabelText('Focused object').textContent).toBe('keyboard')

    await user.click(screen.getByRole('button', { name: 'Exit close-up' }))
    expect(screen.getByLabelText('Pathname').textContent).toBe('/')
    expect(screen.getByLabelText('Search').textContent).toBe('')
    expect(screen.getByLabelText('Focused object').textContent).toBe('overview')

    // Forward restores the close-up only if exit went back to the earlier entry.
    await user.click(screen.getByRole('button', { name: 'Forward' }))
    expect(screen.getByLabelText('Search').textContent).toBe('?look=keyboard')
    expect(screen.getByLabelText('Focused object').textContent).toBe('keyboard')
  })

  it('replaces a directly opened close-up with the overview', async () => {
    const user = userEvent.setup()
    renderNavigation(['/previous', '/?look=console'])

    await user.click(screen.getByRole('button', { name: 'Exit close-up' }))
    expect(screen.getByLabelText('Pathname').textContent).toBe('/')
    expect(screen.getByLabelText('Search').textContent).toBe('')
    expect(screen.getByLabelText('Focused object').textContent).toBe('overview')

    await user.click(screen.getByRole('button', { name: 'Back' }))
    expect(screen.getByLabelText('Pathname').textContent).toBe('/previous')

    await user.click(screen.getByRole('button', { name: 'Forward' }))
    expect(screen.getByLabelText('Pathname').textContent).toBe('/')
    expect(screen.getByLabelText('Search').textContent).toBe('')
    expect(screen.getByLabelText('Focused object').textContent).toBe('overview')
  })

  it('preserves other search parameters when focusing and exiting', async () => {
    const user = userEvent.setup()
    renderNavigation(['/?time=night'])

    await user.click(screen.getByRole('button', { name: 'Focus notebook' }))
    const focusedSearch = new URLSearchParams(screen.getByLabelText('Search').textContent ?? '')
    expect([...focusedSearch.entries()].sort()).toEqual([['look', 'notebook'], ['time', 'night']])
    expect(screen.getByLabelText('Pathname').textContent).toBe('/')
    expect(screen.getByLabelText('Focused object').textContent).toBe('notebook')

    await user.click(screen.getByRole('button', { name: 'Exit close-up' }))
    expect(screen.getByLabelText('Pathname').textContent).toBe('/')
    expect(screen.getByLabelText('Search').textContent).toBe('?time=night')
    expect(screen.getByLabelText('Focused object').textContent).toBe('overview')
  })
})
