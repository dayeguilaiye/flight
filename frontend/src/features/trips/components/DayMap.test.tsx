// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { I18nProvider } from '../../../shared/i18n/I18nProvider'
import type { Day, MapGeometry } from '../types'
import { DayMap } from './DayMap'

const geometry: MapGeometry = {
  land: [
    [[118.08, 24.43], [118.2, 24.43], [118.2, 24.55], [118.08, 24.55]],
    [[118.055, 24.44], [118.072, 24.44], [118.072, 24.455], [118.055, 24.455]],
  ],
  water: [],
  parks: [],
  roads: [],
  lifts: [],
}

const day: Day = {
  date: '2026-12-26',
  title: '上岛',
  weather: { sky: 'sun', low: 12, high: 18, text: '晴' },
  walk: '走得多',
  entries: [
    { kind: 'stop', id: 'ferry', tier: 'fixed', time: '09:45', title: '坐船上岛', summary: '第一码头' },
    {
      kind: 'free',
      id: 'west',
      start: '10:15',
      end: '12:00',
      title: '西海岸',
      items: [{ id: 'beach', title: '美华沙滩', summary: '礁石和海浪' }],
    },
  ],
  map: {
    whole: {
      bounds: [118.05, 24.43, 118.19, 24.5],
      points: [
        { id: 'hotel', label: '酒店', at: [118.18, 24.47], kind: 'hotel' },
        { id: 'pier', entry: 'ferry', label: '第一码头', at: [118.075, 24.46], kind: 'pier', fixed: '09:45 开船' },
        { id: 'island', label: '鼓浪屿', at: [118.064, 24.447], kind: 'area' },
      ],
      legs: [
        { from: 'hotel', to: 'pier', mode: 'taxi', label: '约 40 分', bend: 0.1 },
        { from: 'pier', to: 'island', mode: 'ferry' },
      ],
    },
    close: {
      area: 'island',
      bounds: [118.055, 24.44, 118.072, 24.455],
      points: [
        { id: 'dock', label: '内厝澳', at: [118.057, 24.45], kind: 'gate' },
        { id: 'sand', entry: 'beach', label: '沙滩', at: [118.058, 24.445], kind: 'see' },
        { id: 'snack', label: '龙头路', at: [118.068, 24.446], kind: 'eat' },
      ],
      legs: [{ from: 'dock', to: 'sand', mode: 'walk' }],
    },
  },
}

function renderMap(props: { day?: Day; currentId?: string } = {}) {
  const onOpenEntry = vi.fn()
  const { container } = render(
    <I18nProvider>
      <DayMap currentId={props.currentId} day={props.day ?? day} geometry={geometry} onOpenEntry={onOpenEntry} />
    </I18nProvider>,
  )
  return { container, onOpenEntry }
}

const pressed = (name: string) => screen.getByRole('button', { name }).getAttribute('aria-pressed')

afterEach(cleanup)

describe('DayMap', () => {
  it('opens on the whole day, with the long moves timed', () => {
    renderMap()
    expect(screen.getByRole('figure', { name: '上岛的行程地图' })).toBeTruthy()
    expect(screen.getByRole('button', { name: '酒店' })).toBeTruthy()
    expect(screen.getByRole('button', { name: '第一码头 09:45 开船' })).toBeTruthy()
    expect(screen.getByText('打车 约 40 分')).toBeTruthy()
    expect(screen.queryByRole('button', { name: '沙滩' })).toBeNull()
  })

  it('switches to the close-up', async () => {
    renderMap()
    await userEvent.click(screen.getByRole('button', { name: '鼓浪屿' }))
    expect(pressed('鼓浪屿')).toBe('true')
    expect(pressed('全程')).toBe('false')
    expect(screen.getByRole('button', { name: '沙滩' }).getAttribute('tabindex')).toBe('0')
    expect(screen.queryByRole('button', { name: '酒店' })).toBeNull()
  })

  it('zooms in from the area marker by keyboard and keeps the focus on a visible control', async () => {
    renderMap()
    screen.getByRole('button', { name: '放大看鼓浪屿' }).focus()
    await userEvent.keyboard('{Enter}')
    expect(pressed('鼓浪屿')).toBe('true')
    expect(document.activeElement).toBe(screen.getByRole('button', { name: '鼓浪屿' }))
  })

  it('leads from a point to its entry, and clears on an empty tap or a switch', async () => {
    const { container, onOpenEntry } = renderMap()
    await userEvent.click(screen.getByRole('button', { name: '第一码头 09:45 开船' }))
    const callout = screen.getByRole('button', { name: '在行程里看“坐船上岛”' })
    expect(callout.textContent).toContain('09:45 · 第一码头')
    await userEvent.click(callout)
    expect(onOpenEntry).toHaveBeenCalledWith('ferry')

    const canvas = container.querySelector('.trips-map-canvas')
    if (!canvas) throw new Error('no canvas')
    await userEvent.click(canvas)
    expect(screen.queryByRole('button', { name: /在行程里看/ })).toBeNull()

    await userEvent.click(screen.getByRole('button', { name: '第一码头 09:45 开船' }))
    await userEvent.click(screen.getByRole('button', { name: '鼓浪屿' }))
    expect(screen.queryByRole('button', { name: /在行程里看/ })).toBeNull()
  })

  it('opens close when what is happening now is there', async () => {
    const { onOpenEntry } = renderMap({ currentId: 'west' })
    expect(pressed('鼓浪屿')).toBe('true')
    await userEvent.click(screen.getByRole('button', { name: '沙滩' }))
    await userEvent.click(screen.getByRole('button', { name: '在行程里看“美华沙滩”' }))
    expect(onOpenEntry).toHaveBeenCalledWith('beach')
  })

  it('renders nothing without a map', () => {
    const { container } = renderMap({ day: { ...day, map: undefined } })
    expect(container.innerHTML).toBe('')
  })
})
