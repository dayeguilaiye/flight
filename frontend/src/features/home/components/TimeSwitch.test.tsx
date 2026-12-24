// @vitest-environment jsdom
import { cleanup, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { I18nProvider } from '../../../shared/i18n/I18nProvider'
import { TimeSwitch } from './TimeSwitch'

function renderSwitch() {
  const onChoose = vi.fn()
  render(
    <I18nProvider>
      <TimeSwitch choice="auto" onChoose={onChoose} time="day" />
    </I18nProvider>,
  )
  return { onChoose, chip: screen.getByRole('button', { name: '时间：自动' }) }
}

afterEach(cleanup)

describe('TimeSwitch', () => {
  it('opens on the four options with the current one pressed and focused', async () => {
    const { chip } = renderSwitch()
    expect(screen.queryByRole('group')).toBeNull()
    expect(chip.getAttribute('aria-expanded')).toBe('false')

    await userEvent.click(chip)
    expect(chip.getAttribute('aria-expanded')).toBe('true')
    const options = within(screen.getByRole('group', { name: '时间：自动' })).getAllByRole('button')
    expect(options.map((option) => option.textContent)).toEqual(['自动', '白天', '黄昏', '夜晚'])
    expect(options.map((option) => option.getAttribute('aria-pressed'))).toEqual(['true', 'false', 'false', 'false'])
    expect(document.activeElement).toBe(screen.getByRole('button', { name: '自动，跟随实际时间' }))
  })

  it('applies the picked option, closes and returns the focus', async () => {
    const { chip, onChoose } = renderSwitch()
    await userEvent.click(chip)
    await userEvent.click(screen.getByRole('button', { name: '夜晚' }))

    expect(onChoose.mock.calls).toEqual([['night']])
    expect(screen.queryByRole('group')).toBeNull()
    expect(document.activeElement).toBe(chip)
  })

  it('closes on Escape without choosing, and keeps the key from the page', async () => {
    const onPageKey = vi.fn()
    window.addEventListener('keydown', onPageKey)
    const { chip, onChoose } = renderSwitch()
    await userEvent.click(chip)
    await userEvent.keyboard('{Escape}')
    window.removeEventListener('keydown', onPageKey)

    expect(screen.queryByRole('group')).toBeNull()
    expect(document.activeElement).toBe(chip)
    expect(onChoose).not.toHaveBeenCalled()
    expect(onPageKey).not.toHaveBeenCalled()
  })
})
