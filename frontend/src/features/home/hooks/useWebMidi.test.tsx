// @vitest-environment jsdom
import { act, cleanup, renderHook } from '@testing-library/react'
import { StrictMode } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { useWebMidi } from './useWebMidi'
import type { MidiHandlers } from './useWebMidi'

class FakeMidiInput extends EventTarget implements MIDIInput {
  readonly type = 'input'
  readonly manufacturer = 'Test'
  readonly version = '1'
  connection: MIDIPortConnectionState = 'open'
  state: MIDIPortDeviceState = 'connected'
  onmidimessage: MIDIInput['onmidimessage'] = null
  onstatechange: MIDIInput['onstatechange'] = null
  addEventListener = vi.fn<MIDIInput['addEventListener']>(
    (...args: Parameters<MIDIInput['addEventListener']>) => super.addEventListener(...args),
  )
  removeEventListener = vi.fn<MIDIInput['removeEventListener']>(
    (...args: Parameters<MIDIInput['removeEventListener']>) => super.removeEventListener(...args),
  )

  constructor(readonly id: string, readonly name: string | null) {
    super()
  }

  async open() { return this }
  async close() { return this }

  send(...bytes: number[]) {
    this.dispatchEvent(Object.assign(new Event('midimessage'), {
      data: new Uint8Array(bytes),
    }))
  }
}

class FakeMidiAccess extends EventTarget implements MIDIAccess {
  readonly inputs = new Map<string, FakeMidiInput>()
  readonly outputs = new Map<string, MIDIOutput>()
  readonly sysexEnabled = false
  onstatechange: MIDIAccess['onstatechange'] = null
  addEventListener = vi.fn<MIDIAccess['addEventListener']>(
    (...args: Parameters<MIDIAccess['addEventListener']>) => super.addEventListener(...args),
  )
  removeEventListener = vi.fn<MIDIAccess['removeEventListener']>(
    (...args: Parameters<MIDIAccess['removeEventListener']>) => super.removeEventListener(...args),
  )

  constructor(...inputs: FakeMidiInput[]) {
    super()
    for (const input of inputs) this.inputs.set(input.id, input)
  }

  plugIn(input: FakeMidiInput) {
    input.state = 'connected'
    this.inputs.set(input.id, input)
    this.notify(input)
  }

  unplug(input: FakeMidiInput) {
    input.state = 'disconnected'
    this.inputs.delete(input.id)
    this.notify(input)
  }

  notify(input: FakeMidiInput) {
    this.dispatchEvent(Object.assign(new Event('statechange'), { port: input }))
  }
}

function createHandlers() {
  return {
    onNoteOn: vi.fn<MidiHandlers['onNoteOn']>(),
    onNoteOff: vi.fn<MidiHandlers['onNoteOff']>(),
    onPitchBend: vi.fn<MidiHandlers['onPitchBend']>(),
    onSustain: vi.fn<MidiHandlers['onSustain']>(),
  }
}

function deferred<T>() {
  let resolve: (value: T) => void = () => {}
  let reject: (reason: unknown) => void = () => {}
  const promise = new Promise<T>((resolvePromise, rejectPromise) => {
    resolve = resolvePromise
    reject = rejectPromise
  })
  return { promise, resolve, reject }
}

let input: FakeMidiInput
let access: FakeMidiAccess
let handlers: ReturnType<typeof createHandlers>
let requestAccess: ReturnType<typeof vi.fn<Navigator['requestMIDIAccess']>>
let queryPermission: ReturnType<typeof vi.fn<() => Promise<{ state: PermissionState }>>>

beforeEach(() => {
  input = new FakeMidiInput('keyboard', 'Desk keyboard')
  access = new FakeMidiAccess(input)
  handlers = createHandlers()
  requestAccess = vi.fn<Navigator['requestMIDIAccess']>().mockResolvedValue(access)
  queryPermission = vi.fn<() => Promise<{ state: PermissionState }>>()
    .mockResolvedValue({ state: 'prompt' })
  vi.stubGlobal('navigator', {
    requestMIDIAccess: requestAccess,
    permissions: { query: queryPermission },
  })
})

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

async function renderConnected() {
  const hook = renderHook((callbacks: MidiHandlers) => useWebMidi(callbacks), {
    initialProps: handlers,
  })
  await act(async () => { hook.result.current.connect() })
  expect(hook.result.current.status).toBe('ready')
  return hook
}

describe('useWebMidi access', () => {
  it('reports unsupported without querying permission or requesting access', async () => {
    vi.stubGlobal('navigator', { permissions: { query: queryPermission } })
    const { result } = renderHook(() => useWebMidi(handlers))

    await act(async () => { result.current.connect() })

    expect(result.current.status).toBe('unsupported')
    expect(result.current.inputs).toEqual([])
    expect(queryPermission).not.toHaveBeenCalled()
    expect(requestAccess).not.toHaveBeenCalled()
  })

  it.each(['prompt', 'denied'] as const)('stays idle for %s permission until connect', async (state) => {
    queryPermission.mockResolvedValue({ state })
    const { result } = renderHook(() => useWebMidi(handlers))
    await act(async () => {})

    expect(result.current.status).toBe('idle')
    expect(result.current.inputs).toEqual([])
    expect(requestAccess).not.toHaveBeenCalled()

    await act(async () => { result.current.connect() })

    expect(requestAccess).toHaveBeenCalledExactlyOnceWith({ sysex: false })
    expect(result.current.status).toBe('ready')
    expect(result.current.inputs).toEqual(['Desk keyboard'])
  })

  it('connects silently when permission is already granted', async () => {
    queryPermission.mockResolvedValue({ state: 'granted' })
    const { result } = renderHook(() => useWebMidi(handlers))
    await act(async () => {})

    expect(queryPermission).toHaveBeenCalledExactlyOnceWith({ name: 'midi' })
    expect(requestAccess).toHaveBeenCalledExactlyOnceWith({ sysex: false })
    expect(result.current.status).toBe('ready')
    expect(result.current.inputs).toEqual(['Desk keyboard'])
  })

  it('treats a rejected permissions query as unknown and still allows connect', async () => {
    queryPermission.mockRejectedValue(new TypeError('Unknown permission name'))
    const { result } = renderHook(() => useWebMidi(handlers))
    await act(async () => {})

    expect(result.current.status).toBe('idle')
    expect(requestAccess).not.toHaveBeenCalled()

    await act(async () => { result.current.connect() })
    expect(result.current.status).toBe('ready')
  })

  it('allows explicit connect when the Permissions API is unavailable', async () => {
    vi.stubGlobal('navigator', { requestMIDIAccess: requestAccess })
    const { result } = renderHook(() => useWebMidi(handlers))
    await act(async () => {})

    expect(result.current.status).toBe('idle')
    expect(requestAccess).not.toHaveBeenCalled()

    await act(async () => { result.current.connect() })
    expect(result.current.status).toBe('ready')
  })

  it('reports pending and deduplicates connect while pending and ready', async () => {
    const pending = deferred<MIDIAccess>()
    requestAccess.mockReturnValue(pending.promise)
    const { result } = renderHook(() => useWebMidi(handlers))

    act(() => {
      result.current.connect()
      result.current.connect()
    })
    expect(result.current.status).toBe('pending')
    expect(requestAccess).toHaveBeenCalledTimes(1)

    await act(async () => { pending.resolve(access) })
    act(() => { result.current.connect() })

    expect(result.current.status).toBe('ready')
    expect(requestAccess).toHaveBeenCalledTimes(1)
    expect(input.addEventListener).toHaveBeenCalledTimes(1)
  })

  it('reports access denied and allows a later explicit retry', async () => {
    requestAccess.mockRejectedValueOnce(new DOMException('Denied', 'NotAllowedError'))
    const { result } = renderHook(() => useWebMidi(handlers))

    await act(async () => { result.current.connect() })
    expect(result.current.status).toBe('denied')
    expect(result.current.inputs).toEqual([])
    expect(access.addEventListener).not.toHaveBeenCalled()

    await act(async () => { result.current.connect() })
    expect(result.current.status).toBe('ready')
    expect(requestAccess).toHaveBeenCalledTimes(2)
  })

  it('does not let a late permission query retry a denied manual connection', async () => {
    const permission = deferred<{ state: PermissionState }>()
    queryPermission.mockReturnValue(permission.promise)
    requestAccess.mockRejectedValue(new DOMException('Denied', 'NotAllowedError'))
    const { result } = renderHook(() => useWebMidi(handlers))

    await act(async () => { result.current.connect() })
    await act(async () => { permission.resolve({ state: 'granted' }) })

    expect(result.current.status).toBe('denied')
    expect(requestAccess).toHaveBeenCalledTimes(1)
  })

  it('is ready with no devices and uses the port id when its name is unavailable', async () => {
    access.inputs.clear()
    const { result } = await renderConnected()

    expect(result.current.inputs).toEqual([])
    act(() => { access.plugIn(new FakeMidiInput('unnamed', null)) })
    expect(result.current.inputs).toEqual(['unnamed'])
  })
})

describe('useWebMidi messages', () => {
  it('normalizes velocity and handles both forms of note off', async () => {
    await renderConnected()

    input.send(0x90, 60, 127)
    input.send(0x90, 64, 1)
    input.send(0x90, 67, 64)
    input.send(0x80, 60, 100)
    input.send(0x90, 64, 0)

    expect(handlers.onNoteOn.mock.calls).toEqual([[60, 1], [64, 1 / 127], [67, 64 / 127]])
    expect(handlers.onNoteOff.mock.calls).toEqual([[60], [64]])
  })

  it('maps CC64 to sustain with a threshold of 64', async () => {
    await renderConnected()

    for (const value of [0, 63, 64, 127, 0]) input.send(0xb0, 64, value)

    expect(handlers.onSustain.mock.calls).toEqual([[false], [false], [true], [true], [false]])
    expect(handlers.onNoteOn).not.toHaveBeenCalled()
    expect(handlers.onNoteOff).not.toHaveBeenCalled()
    expect(handlers.onPitchBend).not.toHaveBeenCalled()
  })

  it('maps both pitch bend extremes and the centre exactly, using both bytes', async () => {
    await renderConnected()

    input.send(0xe0, 0, 0)
    input.send(0xe0, 0, 64)
    input.send(0xe0, 127, 127)
    input.send(0xe0, 0, 32)
    input.send(0xe0, 1, 64)

    expect(handlers.onPitchBend.mock.calls.slice(0, 4)).toEqual([[-2], [0], [2], [-1]])
    expect(handlers.onPitchBend.mock.calls[4][0]).toBeCloseTo(0.00024417, 8)
  })

  it.each(Array.from({ length: 16 }, (_, channel) => channel))('listens on channel %i', async (channel) => {
    await renderConnected()

    input.send(0x90 | channel, 60, 127)
    input.send(0x80 | channel, 60, 0)
    input.send(0x90 | channel, 62, 0)
    input.send(0xb0 | channel, 64, 127)
    input.send(0xe0 | channel, 0, 0)

    expect(handlers.onNoteOn).toHaveBeenCalledExactlyOnceWith(60, 1)
    expect(handlers.onNoteOff.mock.calls).toEqual([[60], [62]])
    expect(handlers.onSustain).toHaveBeenCalledExactlyOnceWith(true)
    expect(handlers.onPitchBend).toHaveBeenCalledExactlyOnceWith(-2)
  })

  it('ignores clock, active sensing, sysex and other unhandled messages', async () => {
    await renderConnected()

    input.send(0xf8)
    input.send(0xfe)
    input.send(0xff)
    input.send(0xf0, 0x7d, 1, 0xf7)
    input.send(0xf2, 0, 64)
    input.send(0xa0, 60, 127)
    input.send(0xb0, 1, 127)
    input.send(0xb0, 123, 0)
    input.send(0xc0, 1)
    input.send(0xd0, 127)

    for (const handler of Object.values(handlers)) expect(handler).not.toHaveBeenCalled()
  })

  it('uses the latest handlers without resubscribing, including disconnect cleanup', async () => {
    const { result, rerender } = await renderConnected()
    const connect = result.current.connect
    input.send(0x90, 60, 127)
    input.send(0xb0, 64, 127)
    const nextHandlers = createHandlers()

    rerender(nextHandlers)
    input.send(0x90, 64, 64)
    input.send(0x80, 64, 0)
    input.send(0xe0, 127, 127)
    act(() => { access.unplug(input) })

    expect(result.current.connect).toBe(connect)
    expect(requestAccess).toHaveBeenCalledTimes(1)
    expect(input.addEventListener).toHaveBeenCalledTimes(1)
    expect(access.addEventListener).toHaveBeenCalledTimes(1)
    expect(nextHandlers.onNoteOn).toHaveBeenCalledExactlyOnceWith(64, 64 / 127)
    expect(nextHandlers.onNoteOff.mock.calls).toEqual([[64], [60]])
    expect(nextHandlers.onPitchBend).toHaveBeenCalledExactlyOnceWith(2)
    expect(nextHandlers.onSustain).toHaveBeenCalledExactlyOnceWith(false)
    expect(handlers.onNoteOn).toHaveBeenCalledExactlyOnceWith(60, 1)
    expect(handlers.onNoteOff).not.toHaveBeenCalled()
    expect(handlers.onPitchBend).not.toHaveBeenCalled()
    expect(handlers.onSustain).toHaveBeenCalledExactlyOnceWith(true)
  })
})

describe('useWebMidi input lifecycle', () => {
  it('listens to every initial input and tracks hot-plugging without duplicate listeners', async () => {
    const second = new FakeMidiInput('second', 'Second keyboard')
    access.inputs.set(second.id, second)
    const { result } = await renderConnected()
    expect(result.current.inputs).toEqual(['Desk keyboard', 'Second keyboard'])

    input.send(0x90, 60, 127)
    second.send(0x90, 64, 127)
    const third = new FakeMidiInput('third', 'Third keyboard')
    act(() => { access.plugIn(third) })
    act(() => { access.notify(third) })
    third.send(0x90, 67, 127)

    expect(result.current.inputs).toEqual(['Desk keyboard', 'Second keyboard', 'Third keyboard'])
    expect(handlers.onNoteOn.mock.calls).toEqual([[60, 1], [64, 1], [67, 1]])
    for (const port of [input, second, third]) {
      expect(port.addEventListener).toHaveBeenCalledTimes(1)
    }

    act(() => { access.unplug(third) })
    third.send(0x90, 72, 127)
    expect(result.current.inputs).toEqual(['Desk keyboard', 'Second keyboard'])
    expect(handlers.onNoteOff).toHaveBeenCalledExactlyOnceWith(67)
    expect(handlers.onNoteOn).toHaveBeenCalledTimes(3)
    expect(handlers.onSustain).not.toHaveBeenCalled()
  })

  it('releases only the disconnected input\'s held notes and lifts its sustain', async () => {
    const second = new FakeMidiInput('second', 'Second keyboard')
    access.inputs.set(second.id, second)
    const { result } = await renderConnected()
    input.send(0x90, 60, 127)
    input.send(0x90, 60, 127)
    input.send(0x90, 64, 127)
    input.send(0x90, 67, 127)
    input.send(0x80, 64, 0)
    input.send(0x90, 67, 0)
    input.send(0xb0, 64, 127)
    second.send(0x90, 72, 127)
    handlers.onNoteOff.mockClear()
    handlers.onSustain.mockClear()

    act(() => { access.unplug(input) })
    act(() => { access.notify(input) })

    expect(result.current.inputs).toEqual(['Second keyboard'])
    expect(result.current.status).toBe('ready')
    expect(handlers.onNoteOff).toHaveBeenCalledExactlyOnceWith(60)
    expect(handlers.onSustain).toHaveBeenCalledExactlyOnceWith(false)
    expect(input.removeEventListener).toHaveBeenCalledTimes(1)

    act(() => { access.plugIn(input) })
    input.send(0x90, 65, 127)
    expect(handlers.onNoteOn).toHaveBeenLastCalledWith(65, 1)
    handlers.onNoteOff.mockClear()
    handlers.onSustain.mockClear()
    act(() => { access.unplug(input) })
    expect(handlers.onNoteOff).toHaveBeenCalledExactlyOnceWith(65)
    expect(handlers.onSustain).not.toHaveBeenCalled()
  })

  it('keeps held notes and sustain distinct across channels on disconnect', async () => {
    await renderConnected()
    input.send(0x90, 60, 127)
    input.send(0x91, 60, 127)
    input.send(0x80, 60, 0)
    input.send(0x92, 64, 127)
    input.send(0x93, 64, 127)
    input.send(0xb0, 64, 127)
    input.send(0xb1, 64, 127)
    input.send(0xb0, 64, 0)
    handlers.onNoteOff.mockClear()
    handlers.onSustain.mockClear()

    act(() => { access.unplug(input) })

    expect(handlers.onNoteOff.mock.calls).toEqual([[60], [64]])
    expect(handlers.onSustain).toHaveBeenCalledExactlyOnceWith(false)
  })

  it('filters disconnected ports even when they remain in the access map', async () => {
    const disconnected = new FakeMidiInput('disconnected', 'Disconnected keyboard')
    disconnected.state = 'disconnected'
    access.inputs.set(disconnected.id, disconnected)
    const { result } = await renderConnected()
    expect(result.current.inputs).toEqual(['Desk keyboard'])
    expect(disconnected.addEventListener).not.toHaveBeenCalled()
    input.send(0x90, 60, 127)

    act(() => {
      input.state = 'disconnected'
      access.notify(input)
    })

    expect(result.current.inputs).toEqual([])
    expect(handlers.onNoteOff).toHaveBeenCalledExactlyOnceWith(60)
  })

  it('detaches all listeners and releases held notes and sustain on unmount', async () => {
    const second = new FakeMidiInput('second', 'Second keyboard')
    access.inputs.set(second.id, second)
    const { result, unmount } = await renderConnected()
    input.send(0x90, 60, 127)
    second.send(0x90, 64, 127)
    second.send(0xb0, 64, 127)

    unmount()

    expect(handlers.onNoteOff.mock.calls).toEqual([[60], [64]])
    expect(handlers.onSustain.mock.calls).toEqual([[true], [false]])
    expect(access.removeEventListener.mock.calls).toEqual(access.addEventListener.mock.calls)
    for (const port of [input, second]) {
      expect(port.removeEventListener.mock.calls).toEqual(port.addEventListener.mock.calls)
    }
    for (const handler of Object.values(handlers)) handler.mockClear()
    input.send(0x90, 72, 127)
    second.send(0x80, 64, 0)
    second.send(0xb0, 64, 0)
    second.send(0xe0, 0, 0)
    const third = new FakeMidiInput('third', 'Third keyboard')
    access.plugIn(third)
    result.current.connect()

    for (const handler of Object.values(handlers)) expect(handler).not.toHaveBeenCalled()
    expect(third.addEventListener).not.toHaveBeenCalled()
    expect(requestAccess).toHaveBeenCalledTimes(1)
  })

  it('ignores access granted after unmount', async () => {
    const pending = deferred<MIDIAccess>()
    requestAccess.mockReturnValue(pending.promise)
    const { result, unmount } = renderHook(() => useWebMidi(handlers))
    act(() => { result.current.connect() })

    unmount()
    await act(async () => { pending.resolve(access) })

    expect(access.addEventListener).not.toHaveBeenCalled()
    expect(input.addEventListener).not.toHaveBeenCalled()
  })

  it('handles access denied after unmount', async () => {
    const pending = deferred<MIDIAccess>()
    requestAccess.mockReturnValue(pending.promise)
    const { result, unmount } = renderHook(() => useWebMidi(handlers))
    act(() => { result.current.connect() })

    unmount()
    await act(async () => { pending.reject(new DOMException('Denied', 'NotAllowedError')) })

    expect(access.addEventListener).not.toHaveBeenCalled()
    expect(input.addEventListener).not.toHaveBeenCalled()
  })

  it('does not auto-connect when permission resolves after unmount', async () => {
    const permission = deferred<{ state: PermissionState }>()
    queryPermission.mockReturnValue(permission.promise)
    const { unmount } = renderHook(() => useWebMidi(handlers))

    unmount()
    await act(async () => { permission.resolve({ state: 'granted' }) })

    expect(requestAccess).not.toHaveBeenCalled()
  })

  it('auto-connects once and cleans up under StrictMode', async () => {
    queryPermission.mockResolvedValue({ state: 'granted' })
    const { result, unmount } = renderHook(() => useWebMidi(handlers), { wrapper: StrictMode })
    await act(async () => {})

    expect(result.current.status).toBe('ready')
    expect(requestAccess).toHaveBeenCalledTimes(1)
    expect(input.addEventListener).toHaveBeenCalledTimes(1)
    input.send(0x90, 60, 127)
    expect(handlers.onNoteOn).toHaveBeenCalledExactlyOnceWith(60, 1)

    unmount()
    expect(input.removeEventListener.mock.calls).toEqual(input.addEventListener.mock.calls)
    expect(access.removeEventListener.mock.calls).toEqual(access.addEventListener.mock.calls)
  })
})
