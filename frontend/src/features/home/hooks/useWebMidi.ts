import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'

export type MidiHandlers = {
  onNoteOn: (midi: number, velocity: number) => void
  onNoteOff: (midi: number) => void
  onPitchBend: (semitones: number) => void
  onSustain: (down: boolean) => void
}

export type MidiStatus = 'unsupported' | 'idle' | 'pending' | 'ready' | 'denied'

function listenToInput(input: MIDIInput, getHandlers: () => MidiHandlers): () => void {
  // Keep channels separate so releasing one channel cannot hide another held note.
  const notes = new Map<number, number>()
  const sustainChannels = new Set<number>()

  const onMessage = ({ data }: MIDIMessageEvent) => {
    if (!data || data.length < 3) return

    const [status, first, second] = data
    const message = status & 0xf0
    const channel = status & 0x0f
    const noteKey = channel * 128 + first
    const handlers = getHandlers()

    if (message === 0x80 || (message === 0x90 && second === 0)) {
      notes.delete(noteKey)
      handlers.onNoteOff(first)
    } else if (message === 0x90) {
      notes.set(noteKey, first)
      handlers.onNoteOn(first, second / 127)
    } else if (message === 0xb0 && first === 64) {
      const down = second >= 64
      if (down) sustainChannels.add(channel)
      else sustainChannels.delete(channel)
      handlers.onSustain(down)
    } else if (message === 0xe0) {
      const bend = ((second << 7) | first) - 8192
      // The two halves contain 8192 and 8191 steps; both endpoints reach ±2.
      handlers.onPitchBend((bend / (bend < 0 ? 8192 : 8191)) * 2)
    }
  }

  input.addEventListener('midimessage', onMessage)
  return () => {
    input.removeEventListener('midimessage', onMessage)
    const handlers = getHandlers()
    for (const note of new Set(notes.values())) handlers.onNoteOff(note)
    if (sustainChannels.size > 0) handlers.onSustain(false)
  }
}

export function useWebMidi(handlers: MidiHandlers): {
  status: MidiStatus
  /** Names of the connected inputs. */
  inputs: ReadonlyArray<string>
  connect: () => void
} {
  const supported = typeof navigator.requestMIDIAccess === 'function'
  const [status, setStatus] = useState<MidiStatus>(supported ? 'idle' : 'unsupported')
  const [inputs, setInputs] = useState<ReadonlyArray<string>>([])
  const handlersRef = useRef(handlers)
  const connectRef = useRef<(() => void) | null>(null)

  useLayoutEffect(() => {
    handlersRef.current = handlers
  }, [handlers])

  useEffect(() => {
    if (!supported) return

    let disposed = false
    let pending = false
    let requested = false
    let access: MIDIAccess | undefined
    let detachAccess: (() => void) | undefined
    const listeners = new Map<MIDIInput, () => void>()

    const syncInputs = (midiAccess: MIDIAccess) => {
      const connected = new Set(
        [...midiAccess.inputs.values()].filter((input) => input.state === 'connected'),
      )
      for (const [input, detach] of listeners) {
        if (!connected.has(input)) {
          detach()
          listeners.delete(input)
        }
      }
      for (const input of connected) {
        if (!listeners.has(input)) {
          listeners.set(input, listenToInput(input, () => handlersRef.current))
        }
      }
      setInputs([...connected].map((input) => input.name ?? input.id))
    }

    const requestAccess = async () => {
      if (disposed || pending || access) return
      requested = true
      pending = true
      setStatus('pending')
      try {
        const midiAccess = await navigator.requestMIDIAccess({ sysex: false })
        if (disposed) return
        access = midiAccess
        const onStateChange = () => syncInputs(midiAccess)
        midiAccess.addEventListener('statechange', onStateChange)
        detachAccess = () => midiAccess.removeEventListener('statechange', onStateChange)
        syncInputs(midiAccess)
        setStatus('ready')
      } catch {
        if (!disposed) setStatus('denied')
      } finally {
        pending = false
      }
    }

    connectRef.current = () => { void requestAccess() }

    const connectIfGranted = async () => {
      try {
        const permission = await navigator.permissions?.query({ name: 'midi' })
        // A late query must not retry a request the visitor already initiated.
        if (!disposed && !requested && permission?.state === 'granted') {
          void requestAccess()
        }
      } catch {
        // Some browsers support MIDI but cannot query its permission.
      }
    }
    void connectIfGranted()

    return () => {
      disposed = true
      connectRef.current = null
      detachAccess?.()
      for (const detach of listeners.values()) detach()
      listeners.clear()
    }
  }, [supported])

  const connect = useCallback(() => {
    connectRef.current?.()
  }, [])

  return { status, inputs, connect }
}
