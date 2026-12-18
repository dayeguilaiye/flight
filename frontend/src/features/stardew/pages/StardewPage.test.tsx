// @vitest-environment jsdom
import { cleanup, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { I18nProvider } from '../../../shared/i18n/I18nProvider'
import type { StardewState } from '../types'
import { StardewPage } from './StardewPage'

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })
}

function baseState(overrides: Partial<StardewState> = {}): StardewState {
  return { canEdit: false, date: { year: 1, season: 'spring', day: 12 }, collected: [], tasks: [], clips: [], events: [], ...overrides }
}

/** A small in-memory stand-in for the stardew API: anyone reads, only a signed-in owner writes. */
function stubBackend(options: { authenticated: boolean; state?: Partial<StardewState> }) {
  let authenticated = options.authenticated
  let state = baseState(options.state)
  let nextId = 100
  const calls: Array<{ method: string; url: string; body?: unknown }> = []
  const view = () => json({ ...state, canEdit: authenticated })
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: RequestInfo, init?: RequestInit) => {
      const url = String(input)
      const method = init?.method ?? 'GET'
      const body = typeof init?.body === 'string' ? JSON.parse(init.body) : undefined
      calls.push({ method, url, body })
      if (url === '/api/v1/auth/login') {
        if (body.password !== 'secret') return json({ error: { code: 'invalid_credentials', message: 'x' } }, 401)
        authenticated = true
        return json({ authenticated: true })
      }
      if (url === '/api/v1/auth/logout') {
        authenticated = false
        return json({ authenticated: false })
      }
      if (url === '/api/v1/stardew/state') return view()
      if (!authenticated) return json({ error: { code: 'owner_required', message: 'x' } }, 401)
      if (url === '/api/v1/stardew/collected') {
        state = { ...state, collected: body.collected ? [...state.collected, body.key] : state.collected.filter((key) => key !== body.key) }
        return view()
      }
      if (url === '/api/v1/stardew/date') {
        state = { ...state, date: body }
        return view()
      }
      if (url === '/api/v1/stardew/tasks' && method === 'POST') {
        nextId += 1
        state = { ...state, tasks: [...state.tasks, { id: nextId, parentId: body.parentId, title: body.title, done: false, assignee: 0 }] }
        return json({ ...state, canEdit: true }, 201)
      }
      const taskMatch = /^\/api\/v1\/stardew\/tasks\/(\d+)$/.exec(url)
      if (taskMatch && method === 'PATCH') {
        const id = Number(taskMatch[1])
        // Mirrors the server rule: finishing a task finishes its direct subtasks too.
        if (body.assignee !== undefined) state = { ...state, tasks: state.tasks.map((task) => (task.id === id ? { ...task, assignee: body.assignee } : task)) }
        else state = { ...state, tasks: state.tasks.map((task) => (task.id === id || (body.done && task.parentId === id) ? { ...task, done: body.done } : task)) }
        return view()
      }
      if (url === '/api/v1/stardew/events' && method === 'POST') {
        nextId += 1
        state = { ...state, events: [...state.events, { id: nextId, ...body }] }
        return json({ ...state, canEdit: true }, 201)
      }
      return json({ error: { code: 'not_found', message: 'x' } }, 404)
    }),
  )
  return { calls }
}

function renderPage(path = '/stardew') {
  return render(
    <I18nProvider>
      <MemoryRouter initialEntries={[path]}>
        <StardewPage />
      </MemoryRouter>
    </I18nProvider>,
  )
}

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
  window.sessionStorage.clear()
  window.localStorage.clear()
})

describe('StardewPage', () => {
  it('asks for the password first and lets a visitor skip into a read-only view', async () => {
    const user = userEvent.setup()
    const { calls } = stubBackend({ authenticated: false })
    renderPage()

    expect(await screen.findByRole('heading', { name: '输入密码' })).toBeTruthy()
    await user.click(screen.getByRole('button', { name: '跳过，只查看' }))

    const horseradish = await screen.findByRole('checkbox', { name: '已收集野山葵' })
    expect(horseradish).toHaveProperty('disabled', true)
    expect(screen.getByRole('button', { name: /只读/ })).toBeTruthy()
    expect(screen.queryByRole('button', { name: /睡觉/ })).toBeNull()
    expect(calls.every((call) => call.method === 'GET')).toBe(true)

    // Tapping the name still shows how to get the item.
    await user.click(screen.getByRole('button', { name: /^野山葵/ }))
    expect(screen.getByText('获取方式')).toBeTruthy()
  })

  it('rejects a wrong password, then unlocks editing with the right one', async () => {
    const user = userEvent.setup()
    const { calls } = stubBackend({ authenticated: false })
    renderPage()

    const password = await screen.findByLabelText('密码')
    await user.type(password, 'nope')
    await user.click(screen.getByRole('button', { name: '进入并编辑' }))
    expect((await screen.findByRole('alert')).textContent).toBe('密码不正确。')

    await user.clear(password)
    await user.type(password, 'secret')
    await user.click(screen.getByRole('button', { name: '进入并编辑' }))

    const horseradish = await screen.findByRole('checkbox', { name: '已收集野山葵' })
    expect(horseradish.getAttribute('aria-checked')).toBe('false')
    await user.click(horseradish)
    await waitFor(() => expect(screen.getByRole('checkbox', { name: '已收集野山葵' }).getAttribute('aria-checked')).toBe('true'))
    expect(calls).toContainEqual({ method: 'PUT', url: '/api/v1/stardew/collected', body: { key: 'crafts-room/spring-foraging/wild-horseradish', collected: true } })

    // A wrong tap is undone the same way.
    await user.click(screen.getByRole('checkbox', { name: '已收集野山葵' }))
    await waitFor(() => expect(screen.getByRole('checkbox', { name: '已收集野山葵' }).getAttribute('aria-checked')).toBe('false'))
  })

  it('marks items by what the viewed season offers', async () => {
    const user = userEvent.setup()
    stubBackend({ authenticated: true })
    renderPage()

    // The construction bundle asks for wood twice, so a name can match more than one row.
    const row = (name: string) => screen.getAllByRole('checkbox', { name: `已收集${name}` })[0].closest('li')
    await screen.findByRole('checkbox', { name: '已收集野山葵' })
    expect(row('野山葵')?.dataset.availability).toBe('only')
    expect(row('葡萄')?.dataset.availability).toBe('unavailable')
    expect(row('木材')?.dataset.availability).toBe('any')

    await user.click(screen.getByRole('radio', { name: '夏季' }))
    expect(row('野山葵')?.dataset.availability).toBe('unavailable')
    expect(row('葡萄')?.dataset.availability).toBe('limited')
    expect(row('香味浆果')?.dataset.availability).toBe('only')

    await user.click(screen.getByRole('button', { name: '只看夏季能拿的' }))
    expect(screen.queryByRole('checkbox', { name: '已收集野山葵' })).toBeNull()
    expect(screen.getByRole('checkbox', { name: '已收集香味浆果' })).toBeTruthy()
  })

  it('searches bundle items by name or pinyin and says plainly when nothing needs it', async () => {
    const user = userEvent.setup()
    const { calls } = stubBackend({ authenticated: true })
    renderPage()

    const opener = await screen.findByRole('button', { name: '搜物品：名字、拼音或首字母' })
    await user.click(opener)
    const dialog = screen.getByRole('dialog', { name: '搜索献祭物品' })
    const field = within(dialog).getByRole('searchbox', { name: '物品名字、拼音或首字母' })
    expect(document.activeElement).toBe(field)
    expect(within(dialog).getByText(/输入名字、全拼或首字母/)).toBeTruthy()

    await user.type(field, '南瓜')
    expect(within(dialog).getByText('找到 2 个，还缺 2 个')).toBeTruthy()
    expect(within(dialog).getByText('茶水间 · 秋季作物收集包')).toBeTruthy()
    expect(within(dialog).getByText('茶水间 · 高品质作物收集包')).toBeTruthy()

    // Ticking a result saves it and leaves the row where it is, under the finger.
    await user.click(within(dialog).getAllByRole('checkbox', { name: '已收集南瓜' })[0])
    await waitFor(() => expect(within(dialog).getAllByRole('checkbox', { name: '已收集南瓜' }).map((box) => box.getAttribute('aria-checked'))).toEqual(['true', 'false']))
    expect(calls).toContainEqual({ method: 'PUT', url: '/api/v1/stardew/collected', body: { key: 'pantry/fall-crops/pumpkin', collected: true } })
    expect(within(dialog).getByText('找到 2 个，还缺 1 个')).toBeTruthy()

    await user.click(within(dialog).getByRole('button', { name: '清空搜索' }))
    await user.type(field, 'ng')
    expect(within(dialog).getAllByRole('checkbox', { name: '已收集南瓜' })).toHaveLength(2)

    await user.clear(field)
    await user.type(field, '猪肉')
    expect(within(dialog).getByText('献祭不需要「猪肉」')).toBeTruthy()
    expect(within(dialog).getByText('没有找到这个名字的物品。')).toBeTruthy()

    await user.keyboard('{Escape}')
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(document.activeElement).toBe(opener)
  })

  it('jumps from a search result to the item in its bundle', async () => {
    const user = userEvent.setup()
    stubBackend({ authenticated: true })
    renderPage()

    // Pumpkins grow in fall, so this filter would hide them in spring.
    await user.click(await screen.findByRole('button', { name: '只看春季能拿的' }))
    await user.click(screen.getByRole('button', { name: '搜物品：名字、拼音或首字母' }))
    const dialog = screen.getByRole('dialog', { name: '搜索献祭物品' })
    await user.type(within(dialog).getByRole('searchbox'), 'nangua')
    const row = within(dialog).getByText('茶水间 · 高品质作物收集包').closest('li')
    if (!row) throw new Error('result row is missing')
    await user.click(within(row).getByRole('button', { expanded: false }))
    await user.click(within(row).getByRole('button', { name: '在收集包里查看' }))

    expect(screen.queryByRole('dialog')).toBeNull()
    expect(screen.getByRole('tab', { name: /茶水间/ }).getAttribute('aria-selected')).toBe('true')
    expect(screen.getByRole('button', { name: '只看春季能拿的' }).getAttribute('aria-pressed')).toBe('false')
    const revealed = document.querySelector<HTMLElement>('[data-item-key="pantry/quality-crops/pumpkin"]')
    expect(revealed && within(revealed).getByText('获取方式')).toBeTruthy()
  })

  it('keeps the calendar on top, opens a day and advances the date', async () => {
    const user = userEvent.setup()
    const { calls } = stubBackend({
      authenticated: true,
      state: { events: [{ id: 1, season: 'spring', day: 13, title: '买草莓种子', note: '复活节摊位' }] },
    })
    renderPage('/stardew?tab=clips')

    const calendar = await screen.findByRole('group', { name: '春季日历' })
    expect(within(calendar).getAllByRole('button')).toHaveLength(28)
    expect(within(calendar).getByRole('button', { name: /春季 12 日/ }).getAttribute('aria-current')).toBe('date')
    // Tomorrow's note is surfaced without opening the calendar.
    expect(within(screen.getByRole('list', { name: '今明两天的事项' })).getByText('买草莓种子')).toBeTruthy()

    await user.click(within(calendar).getByRole('button', { name: /春季 13 日/ }))
    const sheet = screen.getByRole('dialog', { name: /春季 13 日 · 周六/ })
    expect(within(sheet).getByText('复活节摊位')).toBeTruthy()
    await user.type(within(sheet).getByLabelText('要做的事'), '种草莓')
    await user.click(within(sheet).getByRole('button', { name: '添加' }))
    await waitFor(() => expect(within(sheet).getByText('种草莓')).toBeTruthy())
    expect(calls).toContainEqual({ method: 'POST', url: '/api/v1/stardew/events', body: { season: 'spring', day: 13, title: '种草莓', note: '' } })
    await user.keyboard('{Escape}')
    expect(screen.queryByRole('dialog')).toBeNull()

    await user.click(screen.getByRole('button', { name: '睡觉，进入下一天' }))
    await waitFor(() => expect(within(calendar).getByRole('button', { name: /春季 13 日/ }).getAttribute('aria-current')).toBe('date'))
    expect(calls).toContainEqual({ method: 'PUT', url: '/api/v1/stardew/date', body: { year: 1, season: 'spring', day: 13 } })

    // A stray tap on "sleep" can be taken back.
    expect(await screen.findByText('睡了一觉，现在是春 13 日')).toBeTruthy()
    await user.click(screen.getByRole('button', { name: '撤销' }))
    await waitFor(() => expect(within(calendar).getByRole('button', { name: /春季 12 日/ }).getAttribute('aria-current')).toBe('date'))
    expect(screen.queryByRole('button', { name: '撤销' })).toBeNull()
  })

  it('assigns tasks to players and filters by the player this browser remembers', async () => {
    const user = userEvent.setup()
    stubBackend({
      authenticated: true,
      state: {
        tasks: [
          { id: 1, parentId: null, title: '酿酒', done: false, assignee: 0 },
          { id: 2, parentId: 1, title: '做酒桶', done: false, assignee: 0 },
          { id: 3, parentId: null, title: '修桥', done: false, assignee: 0 },
        ],
      },
    })
    renderPage('/stardew?tab=tasks')

    // Giving the parent to a player gives the subtask to that player too.
    await user.click(await screen.findByRole('button', { name: '酿酒' }))
    await user.click(screen.getByRole('button', { name: '把“酿酒”指派给' }))
    await user.click(within(screen.getByRole('radiogroup', { name: '把“酿酒”指派给' })).getByRole('radio', { name: '红色玩家' }))
    await waitFor(() => expect(screen.getAllByRole('img', { name: '归红色玩家' })).toHaveLength(2))

    // The subtask can still go to someone else.
    await user.click(screen.getByRole('button', { name: '做酒桶' }))
    await user.click(screen.getByRole('button', { name: '把“做酒桶”指派给' }))
    await user.click(within(screen.getByRole('radiogroup', { name: '把“做酒桶”指派给' })).getByRole('radio', { name: '蓝色玩家' }))
    expect(await screen.findByRole('img', { name: '归蓝色玩家' })).toBeTruthy()
    expect(screen.getAllByRole('img', { name: '归红色玩家' })).toHaveLength(1)

    // Choosing the current player keeps that player's tasks and what leads to them.
    await user.click(within(screen.getByRole('radiogroup', { name: '当前玩家' })).getByRole('radio', { name: '蓝色玩家' }))
    expect(screen.queryByRole('checkbox', { name: '完成“修桥”' })).toBeNull()
    expect(screen.getByRole('checkbox', { name: '完成“酿酒”' })).toBeTruthy()
    expect(screen.getByRole('checkbox', { name: '完成“做酒桶”' })).toBeTruthy()
    expect(window.localStorage.getItem('flight.stardew.player')).toBe('1')

    await user.click(within(screen.getByRole('radiogroup', { name: '当前玩家' })).getByRole('radio', { name: '黄色玩家' }))
    expect(screen.getByText('没有指派给黄色玩家的任务。')).toBeTruthy()
    window.localStorage.clear()
  })

  it('builds a task tree and shows what the server decided about completion', async () => {
    const user = userEvent.setup()
    stubBackend({
      authenticated: true,
      state: {
        tasks: [
          { id: 1, parentId: null, title: '酿酒', done: false, assignee: 0 },
          { id: 2, parentId: 1, title: '做酒桶', done: false, assignee: 0 },
        ],
      },
    })
    renderPage('/stardew?tab=tasks')

    await user.click(await screen.findByRole('button', { name: '酿酒' }))
    await user.click(screen.getByRole('button', { name: '子任务' }))
    await user.type(screen.getByLabelText('“酿酒”的子任务'), '种啤酒花{Enter}')
    expect(await screen.findByRole('checkbox', { name: '完成“种啤酒花”' })).toBeTruthy()

    // Finishing a subtask leaves the parent open.
    await user.click(screen.getByRole('checkbox', { name: '完成“做酒桶”' }))
    await waitFor(() => expect(screen.getByRole('checkbox', { name: '完成“做酒桶”' }).getAttribute('aria-checked')).toBe('true'))
    expect(screen.getByRole('checkbox', { name: '完成“酿酒”' }).getAttribute('aria-checked')).toBe('false')

    // Finishing the parent finishes every subtask.
    await user.click(screen.getByRole('checkbox', { name: '完成“酿酒”' }))
    await waitFor(() => expect(screen.getByRole('checkbox', { name: '完成“种啤酒花”' }).getAttribute('aria-checked')).toBe('true'))
  })

  it('copies a snippet and plans seeds for the day', async () => {
    const user = userEvent.setup()
    stubBackend({ authenticated: true, state: { clips: [{ id: 1, label: '主机 IP', content: '192.168.1.20:24642' }] } })
    renderPage('/stardew?tab=clips')
    const writeText = vi.spyOn(navigator.clipboard, 'writeText')

    await user.click(await screen.findByRole('button', { name: '复制' }))
    expect(writeText).toHaveBeenCalledWith('192.168.1.20:24642')
    expect(await screen.findByText('已复制')).toBeTruthy()

    await user.click(screen.getByRole('button', { name: '种植' }))
    // Planted on spring 12, a potato tile is harvested twice before the season ends.
    expect(screen.getByRole('heading', { name: '春季 12 日种下，每格能赚多少' })).toBeTruthy()
    await user.type(screen.getByLabelText('现在的钱（g）'), '3000')
    await user.type(screen.getByLabelText('能种的格子数'), '60')
    expect(screen.getByText('到季末净赚约 6,000g')).toBeTruthy()
    expect(screen.getByText('共花 3,000g，剩 0g；用地 60 / 60 格。')).toBeTruthy()

    // Leaving a tab and coming back finds it as it was left.
    await user.click(screen.getByRole('button', { name: '献祭' }))
    await user.click(screen.getByRole('tab', { name: /茶水间/ }))
    await user.click(screen.getByRole('button', { name: '种植' }))
    expect(screen.getByText('到季末净赚约 6,000g')).toBeTruthy()
    await user.click(screen.getByRole('button', { name: '献祭' }))
    expect(screen.getByRole('tab', { name: /茶水间/ }).getAttribute('aria-selected')).toBe('true')
  })
})
