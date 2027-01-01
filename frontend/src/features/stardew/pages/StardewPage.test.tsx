// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { I18nProvider } from '../../../shared/i18n/I18nProvider'
import type { StardewState } from '../types'
import { StardewPage } from './StardewPage'

// A small, fixed set of reference data, so the wiki's answers for spring 12 (a Friday) are known.
vi.mock('../data/wiki', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../data/wiki')>()
  const base = { caveats: [], offers: [], unlock: null, closedDates: [], openWeekdays: null, seasons: null, closedWeekdays: [], keeper: null, hours: '9:00–17:00', place: '鹈鹕镇' }
  const person = { role: '村民', marriageable: false, likes: [], avoid: [], whereabouts: ['平时在家'], perks: [] }
  return {
    ...actual,
    services: [
      { ...base, id: 'pierre', name: '皮埃尔的杂货店', needs: ['买种子', '买背包'], keeper: 'pierre', closedWeekdays: [2], wiki: '皮埃尔的杂货店' },
      { ...base, id: 'ranch', name: '玛妮的牧场', needs: ['买动物', '买干草', '买牛奶桶'], keeper: 'marnie', closedWeekdays: [4], wiki: '玛妮的牧场' },
      { ...base, id: 'cart', name: '旅行货车', needs: ['买稀有种子'], openWeekdays: [4, 6], place: '煤矿森林', hours: '6:00–20:00', wiki: '旅行货车' },
      { ...base, id: 'night-market', name: '夜市', needs: ['看潜水艇'], seasons: ['winter'], place: '海滩', wiki: '夜市' },
    ],
    festivals: [
      { id: 'egg', name: '复活节', season: 'spring', day: 13, lastDay: 13, place: '鹈鹕镇广场', hours: '9:00–14:00', closesShops: true, summary: '找彩蛋，能买草莓种子。', tips: [], wiki: '复活节' },
    ],
    villagers: [
      { ...person, id: 'pierre', name: '皮埃尔', birthday: { season: 'spring', day: 26 }, role: '杂货店老板', loves: ['炸鱿鱼'], wiki: '皮埃尔' },
      { ...person, id: 'haley', name: '海莉', birthday: { season: 'spring', day: 14 }, role: '爱拍照的姑娘', marriageable: true, loves: ['椰子', '向日葵', '水果沙拉', '粉红蛋糕'], perks: [{ hearts: 0, text: '偶尔寄来礼物' }, { hearts: 2, text: '寄来菜谱' }], wiki: '海莉' },
      { ...person, id: 'marnie', name: '玛妮', birthday: { season: 'fall', day: 18 }, role: '牧场老板', loves: ['钻石'], whereabouts: ['平时在牧场柜台后'], wiki: '玛妮' },
    ],
    universalGifts: { loves: ['五彩碎片'], likes: [], hates: [] },
    items: [{ name: '椰子', kind: 'forage', verdict: 'keep', summary: '献祭要一个，海莉也最爱。', uses: ['异国情调采集收集包'], sellPrice: 100, processing: [], wiki: '椰子' }],
    cautions: [],
    routes: [
      {
        id: 'starfruit',
        title: '种杨桃',
        kind: 'money',
        stage: 'mid',
        summary: '沙漠买种子，酿成酒最赚。',
        income: '每株约 750g',
        requires: ['修好巴士'],
        caveats: [],
        steps: [{ title: '修好巴士', steps: [{ title: '完成金库收集包' }] }, { title: '买杨桃种子' }],
        related: ['杨桃'],
        wiki: '杨桃',
      },
    ],
  }
})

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
      if (url === '/api/v1/stardew/tasks/tree' && method === 'POST') {
        type Node = { title: string; children: Node[] }
        const add = (node: Node, parentId: number | null) => {
          nextId += 1
          const id = nextId
          state = { ...state, tasks: [...state.tasks, { id, parentId, title: node.title, done: false, assignee: 0 }] }
          for (const child of node.children) add(child, id)
        }
        add(body, null)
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
  return {
    calls,
    /** A change made elsewhere, for example by an AI agent. */
    changeElsewhere: (patch: Partial<StardewState>) => {
      state = { ...state, ...patch }
    },
    /** Number of times the whole state was fetched. */
    stateFetches: () => calls.filter((call) => call.url === '/api/v1/stardew/state').length,
  }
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
  it('answers what today means on the wiki tab', async () => {
    const user = userEvent.setup()
    stubBackend({ authenticated: true })
    renderPage('/stardew?tab=wiki')

    expect(await screen.findByText('春 12 日 · 周五 · 离夏季还有 16 天')).toBeTruthy()
    const card = (title: string) => {
      const section = screen.getByRole('heading', { name: title }).closest('section')
      if (!section) throw new Error(`card ${title} is missing`)
      return section
    }
    // The ranch takes Fridays off; tomorrow is a festival.
    expect(within(card('今天不开门')).getByRole('button', { name: /玛妮的牧场.*买动物、买干草/ })).toBeTruthy()
    expect(within(card('明天不开门')).getByText('明天是复活节，镇上店铺不营业')).toBeTruthy()
    expect(within(card('只有今天在')).getByText('煤矿森林 · 6:00–20:00')).toBeTruthy()
    expect(within(card('节日')).getByText('明天 · 复活节 · 9:00–14:00 · 鹈鹕镇广场')).toBeTruthy()
    expect(within(card('生日')).getByText('还有 2 天')).toBeTruthy()
    expect(within(card('生日')).getByText('最爱：椰子、向日葵、水果沙拉')).toBeTruthy()
    const missing = screen.getByRole('heading', { name: /^本季还差 \d+ 样$/ }).closest('section')
    if (!missing) throw new Error('season card is missing')
    expect(within(missing).getByRole('button', { name: '野山葵' })).toBeTruthy()

    // A birthday opens the villager, whose loved gifts open the item, and back returns.
    await user.click(within(card('生日')).getByRole('button', { name: /海莉/ }))
    const sheet = screen.getByRole('dialog', { name: '海莉' })
    expect(within(sheet).getByText('平时在家')).toBeTruthy()
    expect(within(sheet).getByText('平时 — 偶尔寄来礼物')).toBeTruthy()
    expect(within(sheet).getByText('2 心 — 寄来菜谱')).toBeTruthy()
    // A gift nothing here knows more about links straight to the wiki instead of an empty sheet.
    expect(within(sheet).getByRole('link', { name: /水果沙拉/ }).getAttribute('href')).toBe('https://zh.stardewvalleywiki.com/%E6%B0%B4%E6%9E%9C%E6%B2%99%E6%8B%89')
    expect(within(sheet).getByRole('button', { name: '向日葵' })).toBeTruthy()
    await user.click(within(sheet).getByRole('button', { name: '椰子' }))
    const item = screen.getByRole('dialog', { name: '椰子' })
    expect(within(item).getByText('献祭要一个，海莉也最爱。')).toBeTruthy()
    expect(within(item).getByText(/工艺室 · 异国情调采集收集包/)).toBeTruthy()
    expect(within(item).getByText('100g')).toBeTruthy()
    await user.click(screen.getByRole('button', { name: '返回海莉' }))
    expect(screen.getByRole('dialog', { name: '海莉' })).toBeTruthy()
    await user.keyboard('{Escape}')
    expect(screen.queryByRole('dialog')).toBeNull()

    await user.click(within(missing).getByRole('button', { name: '去献祭页' }))
    expect(await screen.findByRole('checkbox', { name: '已收集野山葵' })).toBeTruthy()
  })

  it('shows each service with what it is for and whether it is open today', async () => {
    const user = userEvent.setup()
    stubBackend({ authenticated: false })
    renderPage('/stardew?tab=wiki')
    await user.click(await screen.findByRole('button', { name: '跳过，只查看' }))
    await user.click(screen.getByRole('tab', { name: '办事' }))

    // Shut today: the strong tag, and the weekly rule moves to the start of line 2.
    const ranch = screen.getByRole('button', { name: /^玛妮的牧场/ })
    expect(within(ranch).getByText('9:00–17:00')).toBeTruthy()
    expect(within(ranch).getByText('今天休息')).toBeTruthy()
    expect(within(ranch).getByText('周五休息 · 玛妮 · 买动物、买干草、买牛奶桶')).toBeTruthy()
    const night = screen.getByRole('button', { name: /^夜市/ })
    expect(within(night).getByText('今天不在')).toBeTruthy()
    expect(within(night).getByText('仅冬季 · 看潜水艇')).toBeTruthy()
    // Open today: the weekly rule is a quiet tag.
    const shop = screen.getByRole('button', { name: /^皮埃尔的杂货店/ })
    expect(within(shop).getByText('周三休息')).toBeTruthy()
    expect(within(shop).getByText('皮埃尔 · 买种子、买背包')).toBeTruthy()
    expect(within(shop).queryByText(/今天/)).toBeNull()

    // The keeper's whereabouts are one tap away.
    await user.click(ranch)
    await user.click(screen.getByRole('button', { name: '玛妮' }))
    expect(within(screen.getByRole('dialog', { name: '玛妮' })).getByText('平时在牧场柜台后')).toBeTruthy()
    await user.keyboard('{Escape}')

    await user.click(screen.getByRole('button', { name: '只看今天开的' }))
    expect(screen.queryByRole('button', { name: /^玛妮的牧场/ })).toBeNull()
    expect(screen.getByRole('button', { name: /^皮埃尔的杂货店/ })).toBeTruthy()

    // Visitors read routes but cannot add them to the tasks.
    await user.click(screen.getByRole('tab', { name: '赚钱' }))
    await user.click(screen.getByRole('button', { name: '种杨桃' }))
    expect(screen.getByText('完成金库收集包')).toBeTruthy()
    expect(screen.queryByRole('button', { name: '加到任务' })).toBeNull()
  })

  it('finds any item in the wiki search and says which bundles want it', async () => {
    const user = userEvent.setup()
    stubBackend({ authenticated: true, state: { collected: ['pantry/spring-crops/parsnip'] } })
    renderPage('/stardew?tab=wiki')

    await user.click(await screen.findByRole('button', { name: '搜物品、村民、店铺…' }))
    const dialog = screen.getByRole('dialog', { name: '搜索百科' })
    await user.type(within(dialog).getByRole('searchbox'), 'ffc')
    expect(within(dialog).getByRole('heading', { name: '物品' })).toBeTruthy()
    await user.click(within(dialog).getByRole('button', { name: /^防风草/ }))
    const spring = within(dialog).getByText(/春季作物收集包/).closest('li')
    const quality = within(dialog).getByText(/高品质作物收集包/).closest('li')
    expect(spring && within(spring).getByText('已收集')).toBeTruthy()
    expect(quality && within(quality).getByText('还缺')).toBeTruthy()
    expect(quality && within(quality).getByText('金星')).toBeTruthy()

    await user.clear(within(dialog).getByRole('searchbox'))
    await user.type(within(dialog).getByRole('searchbox'), '猪肉')
    expect(within(dialog).getByText('没有找到「猪肉」')).toBeTruthy()
    expect(within(dialog).getByRole('link', { name: /去 wiki 搜/ }).getAttribute('href')).toBe('https://zh.stardewvalleywiki.com/index.php?search=%E7%8C%AA%E8%82%89')
  })

  it('adds a route to the tasks as a tree', async () => {
    const user = userEvent.setup()
    const { calls } = stubBackend({ authenticated: true })
    renderPage('/stardew?tab=wiki')

    await user.click(await screen.findByRole('tab', { name: '赚钱' }))
    expect(screen.getByText('每株约 750g')).toBeTruthy()
    await user.click(screen.getByRole('button', { name: '种杨桃' }))
    // The button sits right under the steps, before the related items.
    const add = screen.getByRole('button', { name: '加到任务' })
    const related = screen.getByRole('heading', { name: '相关物品' })
    expect(add.compareDocumentPosition(related) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    expect(screen.getByText('完成金库收集包').compareDocumentPosition(add) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    await user.click(add)

    expect(await screen.findByText('已加到任务')).toBeTruthy()
    expect(calls).toContainEqual({
      method: 'POST',
      url: '/api/v1/stardew/tasks/tree',
      body: { title: '种杨桃', children: [{ title: '修好巴士', children: [{ title: '完成金库收集包', children: [] }] }, { title: '买杨桃种子', children: [] }] },
    })
    // Once added, the button says so instead of adding it twice.
    expect(screen.getByRole('button', { name: '已在任务里' })).toBeTruthy()

    await user.click(screen.getByRole('button', { name: '去看看' }))
    expect(await screen.findByRole('checkbox', { name: '完成“完成金库收集包”' })).toBeTruthy()
    expect(screen.queryByText('已加到任务')).toBeNull()
  })

  it('marks festivals and birthdays on the calendar and in the reminders', async () => {
    const user = userEvent.setup()
    stubBackend({ authenticated: true })
    renderPage('/stardew?tab=clips')

    const calendar = await screen.findByRole('group', { name: '春季日历' })
    const egg = within(calendar).getByRole('button', { name: /春季 13 日/ })
    expect(egg.getAttribute('aria-label')).toContain('节日：复活节')
    expect(egg.dataset.festival).toBe('true')
    const birthday = within(calendar).getByRole('button', { name: /春季 14 日/ })
    expect(birthday.getAttribute('aria-label')).toContain('生日：海莉')
    expect(birthday.dataset.birthday).toBe('true')

    // Tomorrow's festival joins the reminders and the pinned bar.
    const reminders = screen.getByRole('list', { name: '今明两天的事项' })
    await user.click(within(reminders).getByRole('button', { name: /复活节/ }))
    const day = screen.getByRole('dialog', { name: /春季 13 日/ })
    await user.click(within(day).getByRole('button', { name: /复活节 · 9:00–14:00/ }))
    expect(within(screen.getByRole('dialog', { name: '复活节' })).getByText('找彩蛋，能买草莓种子。')).toBeTruthy()
  })

  describe('quiet refresh on return', () => {
    const task = (id: number, title: string) => ({ id, parentId: null, title, done: false, assignee: 0 })

    it.each([
      ['window focus', () => fireEvent.focus(window)],
      ['the page becoming visible', () => fireEvent(document, new Event('visibilitychange'))],
    ])('picks up changes made elsewhere on %s', async (_name, comeBack) => {
      const { changeElsewhere, stateFetches } = stubBackend({ authenticated: true, state: { tasks: [task(1, '旧任务')] } })
      renderPage('/stardew?tab=tasks')
      expect(await screen.findByRole('checkbox', { name: '完成“旧任务”' })).toBeTruthy()

      changeElsewhere({ tasks: [task(1, '旧任务'), task(2, '别处加的任务')] })
      comeBack()

      expect(await screen.findByRole('checkbox', { name: '完成“别处加的任务”' })).toBeTruthy()
      expect(stateFetches()).toBe(2)
    })

    it('ignores the page being hidden', async () => {
      const { stateFetches } = stubBackend({ authenticated: true, state: { tasks: [task(1, '旧任务')] } })
      renderPage('/stardew?tab=tasks')
      await screen.findByRole('checkbox', { name: '完成“旧任务”' })

      const visibility = vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('hidden')
      fireEvent(document, new Event('visibilitychange'))
      visibility.mockRestore()

      expect(stateFetches()).toBe(1)
    })

    it('keeps the page as it was when the refresh fails', async () => {
      stubBackend({ authenticated: true, state: { tasks: [task(1, '旧任务')] } })
      renderPage('/stardew?tab=tasks')
      await screen.findByRole('checkbox', { name: '完成“旧任务”' })

      const failing = vi.fn(async () => json({ error: { code: 'internal_error', message: 'x' } }, 500))
      vi.stubGlobal('fetch', failing)
      await act(async () => {
        fireEvent.focus(window)
        await new Promise((resolve) => setTimeout(resolve, 0))
      })

      expect(failing).toHaveBeenCalledTimes(1)
      expect(screen.getByRole('checkbox', { name: '完成“旧任务”' })).toBeTruthy()
      expect(screen.queryByRole('alert')).toBeNull()
    })

    it('fetches once when focus and visibility arrive together or shortly after each other', async () => {
      const { changeElsewhere, stateFetches } = stubBackend({ authenticated: true, state: { tasks: [task(1, '旧任务')] } })
      renderPage('/stardew?tab=tasks')
      await screen.findByRole('checkbox', { name: '完成“旧任务”' })

      changeElsewhere({ tasks: [task(2, '别处加的任务')] })
      fireEvent(document, new Event('visibilitychange'))
      fireEvent.focus(window)
      await screen.findByRole('checkbox', { name: '完成“别处加的任务”' })
      fireEvent.focus(window)

      expect(stateFetches()).toBe(2)
    })

    it('does not refresh while loading or at the password gate', async () => {
      const { stateFetches } = stubBackend({ authenticated: false })
      renderPage()
      fireEvent.focus(window)
      await screen.findByRole('heading', { name: '输入密码' })
      fireEvent.focus(window)
      fireEvent(document, new Event('visibilitychange'))

      expect(stateFetches()).toBe(1)
    })

    it('drops a refresh that a change overtook, and starts none while a change is in flight', async () => {
      const user = userEvent.setup()
      stubBackend({ authenticated: true, state: { tasks: [task(1, '旧任务')] } })
      renderPage('/stardew?tab=tasks')
      const checkbox = await screen.findByRole('checkbox', { name: '完成“旧任务”' })

      const answers: Record<string, (response: Response) => void> = {}
      const held = vi.fn((_url: RequestInfo, init?: RequestInit) => new Promise<Response>((resolve) => (answers[init?.method ?? 'GET'] = resolve)))
      vi.stubGlobal('fetch', held)
      const answer = (method: string, state: Partial<StardewState>) =>
        act(async () => {
          answers[method]?.(json(baseState({ canEdit: true, ...state })))
          await new Promise((resolve) => setTimeout(resolve, 0))
        })

      fireEvent.focus(window)
      await user.click(checkbox)
      expect(held.mock.calls.map(([, init]) => init?.method)).toEqual(['GET', 'PATCH'])

      await answer('GET', { tasks: [task(1, '过时的任务')] })
      expect(screen.queryByText('过时的任务')).toBeNull()

      // Past the gap, so only the change in flight holds the refresh back.
      const now = vi.spyOn(Date, 'now').mockReturnValue(Date.now() + 60_000)
      fireEvent.focus(window)
      expect(held).toHaveBeenCalledTimes(2)

      await answer('PATCH', { tasks: [task(1, '改完的任务')] })
      expect(screen.getByText('改完的任务')).toBeTruthy()

      // With the change settled, coming back refreshes again.
      fireEvent.focus(window)
      expect(held).toHaveBeenCalledTimes(3)
      now.mockRestore()
    })
  })
})

it('opens the farm read-only, changes stage and locates a sprinkler without writing to the save', async () => {
  const { calls } = stubBackend({ authenticated: false })
  window.sessionStorage.setItem('flight.stardew.viewOnly', '1')
  renderPage('/stardew?tab=map')
  const map = within(await screen.findByRole('region', { name: '标准农场规划' }))
  expect(map.getByText('480')).toBeTruthy()
  const stations = within(map.getByRole('region', { name: '加工与收纳' }))
  fireEvent.click(stations.getByRole('button', { name: /工作台/ }))
  expect(map.getByRole('status').textContent).toContain('X 52 · Y 15')
  fireEvent.click(stations.getByRole('button', { name: /矿石与煤/ }))
  expect(map.getByRole('status').textContent).toContain('储物箱 · 矿石与煤')
  const barn = within(stations.getByRole('article', { name: '畜棚内摆法' }))
  const coop = within(stations.getByRole('article', { name: '鸡舍内摆法' }))
  expect(barn.getByText('压酪机 × 4')).toBeTruthy()
  expect(barn.getByText('预留产油机位 × 2')).toBeTruthy()
  expect(coop.getByText('蛋黄酱机 × 4')).toBeTruthy()
  fireEvent.click(barn.getByRole('button', { name: /在地图上看/ }))
  expect(map.getByRole('status').textContent).toContain('X 11 · Y 24')
  expect(map.getByRole('button', { name: /畜棚内摆法/ })).toBeTruthy()
  fireEvent.click(map.getByRole('button', { name: /明夏/ }))
  expect(map.getByText('720')).toBeTruthy()
  expect(barn.getByText('产油机 × 2')).toBeTruthy()
  fireEvent.click(map.getByText('洒水器坐标表'))
  fireEvent.click(map.getByRole('button', { name: /28, 40/ }))
  expect(map.getByRole('status').textContent).toContain('11 号田')
  expect(map.getByRole('button', { name: '全图' }).textContent).toBe('350%')
  fireEvent.keyDown(map.getByRole('application'), { key: 'ArrowRight' })
  expect(map.getByRole('status').textContent).toContain('X 29 · Y 40')
  fireEvent.click(map.getByRole('button', { name: '全图' }))
  expect(map.queryByRole('status')).toBeNull()
  fireEvent.click(map.getByText('小屋里的小桶摆法'))
  fireEvent.change(map.getByRole('spinbutton'), { target: { value: '158' } })
  expect(map.getByText('2 号小屋 · 17 × 12 · 30 桶')).toBeTruthy()
  fireEvent.click(screen.getByRole('button', { name: '种植' }))
  fireEvent.click(screen.getByRole('button', { name: '地图' }))
  expect(map.getByRole('spinbutton')).toHaveProperty('value', '158')
  expect(calls.every((call) => call.method === 'GET')).toBe(true)
})
