// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, useLocation } from 'react-router-dom'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { I18nProvider } from '../../../shared/i18n/I18nProvider'
import { DeparturePage } from './DeparturePage'

type Backend = { authenticated: boolean; minutes: Record<string, number>; broken?: boolean }

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })
}

/** A tiny in-memory stand-in for the owner-only minutes API. Its minutes are made up. */
function stubBackend(initial: Partial<Backend> = {}) {
  const backend: Backend = { authenticated: true, minutes: {}, ...initial }
  const saves: unknown[] = []
  vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo, init?: RequestInit) => {
    const url = String(input)
    const body = typeof init?.body === 'string' ? JSON.parse(init.body) : undefined
    if (url === '/api/v1/auth/login') {
      if (body.password !== 'secret') return json({ error: { code: 'invalid_credentials' } }, 401)
      backend.authenticated = true
      return json({ authenticated: true })
    }
    if (url === '/api/v1/auth/logout') {
      backend.authenticated = false
      return json({ authenticated: false })
    }
    if (url !== '/api/v1/trips/departure-minutes') return json({ error: { code: 'not_found' } }, 404)
    if (backend.broken) return new Response('<html>', { status: 502 })
    if (!backend.authenticated) return json({ error: { code: 'owner_required' } }, 401)
    if (init?.method === 'PUT') {
      saves.push(body)
      backend.minutes = { ...backend.minutes, ...body.minutes }
    }
    return json({ minutes: backend.minutes })
  }))
  return { backend, saves }
}

function Search() {
  return <p data-testid="search">{useLocation().search}</p>
}

function renderPage(search = '') {
  return render(
    <I18nProvider>
      <MemoryRouter initialEntries={[`/trips/tools/departure${search}`]}>
        <DeparturePage />
        <Search />
      </MemoryRouter>
    </I18nProvider>,
  )
}

function leaveCard(): string {
  return screen.getByText('出门').closest('.trips-leave')?.textContent ?? ''
}

function nodes(): string[] {
  return [...document.querySelectorAll('.trips-route-node')].map((node) => node.textContent ?? '')
}

const minutesField = (label: string) => screen.findByRole<HTMLInputElement>('textbox', { name: `${label}的分钟数` })

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

describe('DeparturePage', () => {
  it('asks for the password, then loads the calculator', async () => {
    stubBackend({ authenticated: false, minutes: { 'ctu-fly/go/taxi': 11 } })
    const user = userEvent.setup()
    renderPage()

    const password = await screen.findByLabelText('密码')
    expect(screen.queryByText('出门')).toBeNull()
    expect(screen.getByRole('button', { name: '登录' })).toHaveProperty('disabled', true)
    await user.type(password, 'nope')
    await user.click(screen.getByRole('button', { name: '登录' }))
    expect((await screen.findByRole('alert')).textContent).toBe('密码不正确。')

    await user.clear(password)
    await user.type(password, 'secret')
    await user.click(screen.getByRole('button', { name: '登录' }))
    expect((await minutesField('打车')).value).toBe('11')
  })

  it('works back from the entered time and keeps it in the URL', async () => {
    stubBackend({ minutes: { 'ctu-fly/go/taxi': 11 } })
    renderPage()

    fireEvent.change(await screen.findByLabelText('起飞时间'), { target: { value: '14:00' } })
    expect(leaveCard()).toContain('12:19')
    expect(leaveCard()).toContain('共 1 小时 41 分')
    expect(nodes()).toEqual(['12:30到机场', '14:00起飞'])
    await waitFor(() => expect(screen.getByTestId('search').textContent).toBe('?at=14%3A00'))
  })

  it('adds the walk out of the airport, and marks the next day', async () => {
    stubBackend({ minutes: { 'ctu-pickup/go/car': 11 } })
    renderPage('?plan=ctu-pickup&at=23:50')
    expect((await minutesField('下飞机、取行李')).value).toBe('20')
    expect(nodes()).toEqual(['00:00次日到机场', '00:10次日接到人'])
    expect(leaveCard()).toContain('23:49')
  })

  it('switches transport', async () => {
    stubBackend({ minutes: { 'tfu-fly/go/taxi': 11, 'tfu-fly/go/metro': 33 } })
    renderPage('?plan=tfu-fly&at=14:00')
    await minutesField('打车')
    expect(leaveCard()).toContain('12:19')
    await userEvent.click(screen.getByRole('button', { name: '地铁' }))
    expect(screen.getByRole('button', { name: '地铁' }).getAttribute('aria-pressed')).toBe('true')
    expect(leaveCard()).toContain('11:57')
  })

  it('keeps the purpose when changing airport', async () => {
    stubBackend()
    renderPage('?plan=ctu-pickup')
    await userEvent.click(await screen.findByRole('button', { name: '天府机场' }))
    await waitFor(() => expect(screen.getByTestId('search').textContent).toBe('?plan=tfu-pickup'))
    expect(screen.getByRole('button', { name: '接人' }).getAttribute('aria-pressed')).toBe('true')
  })

  it('drops the edits on request, and when stepped back', async () => {
    stubBackend({ minutes: { 'ctu-fly/go/taxi': 11 } })
    const user = userEvent.setup()
    renderPage('?at=14:00')
    const field = await minutesField('打车')
    expect(screen.queryByRole('button', { name: '存为默认' })).toBeNull()

    await user.click(screen.getByRole('button', { name: '打车加 5 分钟' }))
    expect(leaveCard()).toContain('12:14')
    await user.click(screen.getByRole('button', { name: '恢复默认' }))
    expect(field.value).toBe('11')
    expect(screen.queryByRole('button', { name: '恢复默认' })).toBeNull()

    await user.click(screen.getByRole('button', { name: '打车加 5 分钟' }))
    await user.click(screen.getByRole('button', { name: '打车减 5 分钟' }))
    expect(screen.queryByRole('button', { name: '恢复默认' })).toBeNull()
  })

  it('takes typed minutes, within limits, and puts the value back when left empty', async () => {
    stubBackend({ minutes: { 'ctu-fly/go/taxi': 11 } })
    const user = userEvent.setup()
    renderPage()
    const field = await minutesField('打车')
    await user.clear(field)
    expect(field.value).toBe('')
    await user.tab()
    expect(field.value).toBe('11')
    await user.clear(field)
    await user.type(field, '22')
    expect(field.value).toBe('22')
    await user.clear(field)
    await user.type(field, '999')
    expect(field.value).toBe('600')
  })

  it('saves only the edits of the plan on screen', async () => {
    const { saves } = stubBackend({ minutes: { 'ctu-fly/go/taxi': 11 } })
    const user = userEvent.setup()
    renderPage()
    await minutesField('打车')
    await user.click(screen.getByRole('button', { name: '打车加 5 分钟' }))
    await user.click(screen.getByRole('button', { name: '双流高铁' }))
    const field = await screen.findByLabelText('发车时间').then(() => minutesField('打车'))
    await user.type(field, '22')
    await user.click(screen.getByRole('button', { name: '存为默认' }))

    await waitFor(() => expect(screen.getByRole('status').textContent).toBe('已保存'))
    expect(saves).toEqual([{ minutes: { 'shuangliu-rail/go/taxi': 22 } }])
    expect(screen.queryByRole('button', { name: '存为默认' })).toBeNull()
    expect(field.value).toBe('22')

    await user.click(screen.getByRole('button', { name: '双流机场' }))
    expect(await screen.findByRole('button', { name: '存为默认' })).toBeTruthy()
  })

  it('keeps the edits when saving fails or the session has ended', async () => {
    const { backend } = stubBackend({ minutes: { 'ctu-fly/go/taxi': 11 } })
    const user = userEvent.setup()
    renderPage()
    await minutesField('打车')
    await user.click(screen.getByRole('button', { name: '打车加 5 分钟' }))

    backend.broken = true
    await user.click(screen.getByRole('button', { name: '存为默认' }))
    expect((await screen.findByRole('alert')).textContent).toBe('保存失败，请重试。')
    expect((await minutesField('打车')).value).toBe('16')

    backend.broken = false
    backend.authenticated = false
    await user.click(screen.getByRole('button', { name: '存为默认' }))
    await user.type(await screen.findByLabelText('密码'), 'secret')
    await user.click(screen.getByRole('button', { name: '登录' }))
    expect((await minutesField('打车')).value).toBe('16')
  })

  it('shows what it can while a length is missing', async () => {
    stubBackend()
    renderPage('?at=14:00')
    const field = await minutesField('打车')
    expect(field.value).toBe('')
    expect(leaveCard()).toContain('--:--')
    expect(leaveCard()).toContain('先填上空着的时间')
    expect(nodes()).toEqual(['12:30到机场', '14:00起飞'])
    expect(screen.getByText('空着的时间填一次，点“存为默认”就会记住。')).toBeTruthy()
    expect(screen.getByRole('button', { name: '打车减 5 分钟' })).toHaveProperty('disabled', true)

    await userEvent.click(screen.getByRole('button', { name: '打车加 5 分钟' }))
    expect(field.value).toBe('5')
    expect(leaveCard()).toContain('12:25')
    expect(screen.queryByText('先填上空着的时间')).toBeNull()
  })

  it('offers another try when loading fails', async () => {
    const { backend } = stubBackend({ broken: true })
    renderPage()
    expect((await screen.findByRole('alert')).textContent).toContain('暂时打不开')
    backend.broken = false
    await userEvent.click(screen.getByRole('button', { name: '重试' }))
    expect(await minutesField('打车')).toBeTruthy()
  })

  it('forgets everything on sign-out', async () => {
    const { backend } = stubBackend({ minutes: { 'ctu-fly/go/taxi': 11 } })
    renderPage()
    await minutesField('打车')
    await userEvent.click(screen.getByRole('button', { name: '退出登录' }))
    expect(await screen.findByLabelText('密码')).toBeTruthy()
    expect(backend.authenticated).toBe(false)
    expect(screen.queryByText('出门')).toBeNull()
  })
})
