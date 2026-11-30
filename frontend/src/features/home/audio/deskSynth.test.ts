import { describe, expect, it, vi } from 'vitest'
import { createDeskAudioContext, createDeskSynth } from './deskSynth'
import type { ChipNote, ChipWave, DeskSynth, DeskVoice } from './deskSynth'

type Automation = {
  kind: 'set' | 'linear' | 'exponential' | 'target' | 'hold'
  at: number
  value?: number
  constant?: number
}

class FakeParam {
  readonly events: Automation[] = []

  constructor(public value = 0) {}

  cancelScheduledValues(at: number) { this.events.push({ kind: 'hold', at }) }
  setValueAtTime(value: number, at: number) {
    // Cancelling and then setting the current value at the same time is how the synth holds a param.
    const last = this.events.at(-1)
    if (last?.kind === 'hold' && last.at === at) return
    this.events.push({ kind: 'set', value, at })
  }
  linearRampToValueAtTime(value: number, at: number) { this.events.push({ kind: 'linear', value, at }) }
  exponentialRampToValueAtTime(value: number, at: number) {
    this.events.push({ kind: 'exponential', value, at })
  }
  setTargetAtTime(value: number, at: number, constant: number) {
    this.events.push({ kind: 'target', value, at, constant })
  }
}

class FakeNode {
  readonly connections: Array<FakeNode | FakeParam> = []
  disconnects = 0

  connect<T extends FakeNode | FakeParam>(target: T): T {
    this.connections.push(target)
    return target
  }

  disconnect() { this.disconnects += 1 }
}

class FakeGain extends FakeNode {
  readonly gain = new FakeParam(1)
}

class FakeFilter extends FakeNode {
  readonly frequency = new FakeParam(350)
  readonly Q = new FakeParam(1)
  type: BiquadFilterType = 'lowpass'
}

class FakeSource extends FakeNode {
  readonly starts: number[] = []
  readonly stops: number[] = []
  readonly ended: Array<() => void> = []
  finished = false

  addEventListener(_name: string, listener: () => void) { this.ended.push(listener) }
  start(at: number) { this.starts.push(at) }
  stop(at: number) { this.stops.push(at) }
  finish() {
    this.finished = true
    for (const listener of this.ended) listener()
  }
}

class FakeOscillator extends FakeSource {
  readonly frequency = new FakeParam(440)
  readonly detune = new FakeParam()
  type: OscillatorType = 'sine'
  wave: PeriodicWave | undefined

  setPeriodicWave(wave: PeriodicWave) {
    this.wave = wave
    this.type = 'custom'
  }
}

class FakeBufferSource extends FakeSource {
  buffer: AudioBuffer | null = null
  loop = false
  readonly playbackRate = new FakeParam(1)
}

class FakeConvolver extends FakeNode {
  buffer: AudioBuffer | null = null
  normalize = true
}

class FakeBuffer {
  readonly channels: Float32Array[]

  constructor(channels: number, length: number) {
    this.channels = Array.from({ length: channels }, () => new Float32Array(length))
  }

  getChannelData(channel: number) { return this.channels[channel] }
}

class FakeWave {
  constructor(
    readonly real: Float32Array,
    readonly imaginary: Float32Array,
    readonly options: PeriodicWaveConstraints,
  ) {}
}

class FakeAudioContext {
  currentTime = 1
  readonly sampleRate = 8000
  readonly destination = new FakeNode()
  readonly nodes: FakeNode[] = []
  readonly oscillators: FakeOscillator[] = []
  readonly bufferSources: FakeBufferSource[] = []
  readonly buffers: FakeBuffer[] = []
  readonly gains: FakeGain[] = []
  readonly filters: FakeFilter[] = []
  readonly convolvers: FakeConvolver[] = []

  private node<T extends FakeNode>(node: T) {
    this.nodes.push(node)
    return node
  }

  createGain() {
    const gain = this.node(new FakeGain())
    this.gains.push(gain)
    return gain
  }

  createBiquadFilter() {
    const filter = this.node(new FakeFilter())
    this.filters.push(filter)
    return filter
  }

  createOscillator() {
    const oscillator = this.node(new FakeOscillator())
    this.oscillators.push(oscillator)
    return oscillator
  }

  createBufferSource() {
    const source = this.node(new FakeBufferSource())
    this.bufferSources.push(source)
    return source
  }

  createBuffer(channels: number, length: number) {
    const buffer = new FakeBuffer(channels, length)
    this.buffers.push(buffer)
    return buffer
  }

  createPeriodicWave(real: Float32Array, imaginary: Float32Array, options: PeriodicWaveConstraints) {
    return new FakeWave(real, imaginary, options)
  }
  createChannelMerger() { return this.node(new FakeNode()) }
  createStereoPanner() { return this.node(Object.assign(new FakeNode(), { pan: new FakeParam() })) }
  createConvolver() {
    const convolver = this.node(new FakeConvolver())
    this.convolvers.push(convolver)
    return convolver
  }
  createWaveShaper() {
    return this.node(Object.assign(new FakeNode(), { curve: null, oversample: 'none' }))
  }

  advanceTo(at: number) {
    this.currentTime = at
    for (const source of [...this.oscillators, ...this.bufferSources]) {
      if (!source.finished && (source.stops.at(-1) ?? Infinity) <= at) source.finish()
    }
  }

  get master() {
    const master = this.gains.find((gain) => gain.connections.includes(this.destination))
    if (!master) throw new Error('No master bus')
    return master
  }
}

function createSynth(maxVoices?: number) {
  const context = new FakeAudioContext()
  const synth = createDeskSynth(context as unknown as BaseAudioContext, { maxVoices })
  return { context, synth }
}

function play(context: FakeAudioContext, synth: DeskSynth, midi: number, velocity = 1) {
  const first = context.oscillators.length
  synth.noteOn(midi, velocity)
  return context.oscillators.slice(first).filter((oscillator) => oscillator.frequency.events.length > 0)
}

function envelopeFor(tone: FakeOscillator): FakeGain {
  const next = tone.connections[0]
  if (next instanceof FakeGain) return next
  if (next instanceof FakeFilter && next.connections[0] instanceof FakeGain) return next.connections[0]
  throw new Error('No voice envelope')
}

function expectStop(tones: FakeOscillator[], at: number) {
  for (const tone of tones) expect(tone.stops.at(-1)).toBeCloseTo(at, 8)
}

describe('createDeskSynth', () => {
  it('builds no nodes or buffers until a sound is requested', () => {
    const { context, synth } = createSynth()

    synth.setVoice('chip')
    synth.setPitchBend(2)
    synth.setReverb(0)
    synth.setMuted(true)
    synth.setSustain(true)
    synth.noteOff(60)
    synth.allNotesOff()

    expect(context.nodes).toHaveLength(0)
    expect(context.buffers).toHaveLength(0)
    const [tone] = play(context, synth, 60)
    expect(tone.detune.events).toContainEqual({ kind: 'set', value: 200, at: 1 })
    expect(context.master.gain.value).toBe(0)
  })

  it('allocates sixteen voices by default, then fades the oldest held voice', () => {
    const { context, synth } = createSynth()
    const tones = Array.from({ length: 16 }, (_, index) => play(context, synth, 48 + index))

    expect(tones.every((voice) => voice.every((tone) => tone.stops.length === 1))).toBe(true)
    context.currentTime = 1.1
    play(context, synth, 64)

    expectStop(tones[0], 1.108)
    expect(tones.slice(1).every((voice) => voice.every((tone) => tone.stops.length === 1))).toBe(true)
    expect(envelopeFor(tones[0][0]).gain.events.slice(-2)).toEqual([
      { kind: 'hold', at: 1.1 },
      { kind: 'linear', value: 0, at: 1.108 },
    ])
  })

  it('prepares lazy buffers before the attack and aligns all layers of the first note', () => {
    const { context, synth } = createSynth()
    const createBuffer = context.createBuffer.bind(context)
    vi.spyOn(context, 'createBuffer').mockImplementation((channels, length) => {
      context.currentTime += 0.025
      return createBuffer(channels, length)
    })

    const tones = play(context, synth, 60)

    const { currentTime } = context
    expect(currentTime).toBeGreaterThan(1)
    expect(envelopeFor(tones[0]).gain.events[0]).toEqual({ kind: 'set', value: 0, at: currentTime })
    for (const source of [...tones, ...context.bufferSources]) {
      expect(source.starts).toEqual([currentTime])
    }
  })

  it('steals in release order before stealing held voices at the configured limit', () => {
    const { context, synth } = createSynth(3)
    const first = play(context, synth, 60)
    const second = play(context, synth, 62)
    const third = play(context, synth, 64)
    context.currentTime = 1.05
    synth.noteOff(64)
    context.currentTime = 1.06
    synth.noteOff(62)
    context.currentTime = 1.07
    play(context, synth, 65)

    expectStop(third, 1.078)
    expectStop(second, 1.28)
    expect(first[0].stops).toHaveLength(1)

    context.currentTime = 1.08
    play(context, synth, 67)
    expectStop(second, 1.088)
    context.currentTime = 1.09
    play(context, synth, 69)
    expectStop(first, 1.098)
  })

  it.each<[DeskVoice, number]>([
    ['piano', 0.22],
    ['electricPiano', 0.36],
    ['chip', 0.045],
  ])('damps %s from the current envelope on note-off', (kind, release) => {
    const { context, synth } = createSynth()
    synth.setVoice(kind)
    const tones = play(context, synth, 60)
    context.currentTime = 1.1

    synth.noteOff(60)

    expect(tones[0].stops.at(-1)).toBeCloseTo(1.1 + release, 8)
    expect(envelopeFor(tones[0]).gain.events.slice(-2)).toEqual([
      { kind: 'hold', at: 1.1 },
      { kind: 'linear', value: 0, at: 1.1 + release },
    ])
    const stops = [...tones[0].stops]
    synth.noteOff(60)
    synth.noteOff(99)
    expect(tones[0].stops).toEqual(stops)
  })

  it('holds released keys under sustain and damps only those keys when the pedal lifts', () => {
    const { context, synth } = createSynth()
    const released = play(context, synth, 60)
    const held = play(context, synth, 64)
    synth.setSustain(true)
    context.currentTime = 1.1
    synth.noteOff(60)

    expect(released[0].stops).toHaveLength(1)
    context.currentTime = 1.3
    synth.setSustain(false)

    expectStop(released, 1.52)
    expect(held[0].stops).toHaveLength(1)
    context.currentTime = 1.4
    synth.setSustain(false)
    expectStop(released, 1.52)
  })

  it('steals a pedal-held released key before a physically held key', () => {
    const { context, synth } = createSynth(2)
    const held = play(context, synth, 60)
    const pedalHeld = play(context, synth, 64)
    synth.setSustain(true)
    synth.noteOff(64)
    context.currentTime = 1.1

    play(context, synth, 67)

    expectStop(pedalHeld, 1.108)
    expect(held[0].stops).toHaveLength(1)
  })

  it('does not extend a release when sustain is pressed after note-off', () => {
    const { context, synth } = createSynth()
    const tones = play(context, synth, 60)
    context.currentTime = 1.1
    synth.noteOff(60)
    synth.setSustain(true)
    context.currentTime = 1.2
    synth.setSustain(false)

    expectStop(tones, 1.32)
    expect(tones[0].stops).toHaveLength(2)
  })

  it('allNotesOff damps held and pedal-held notes and clears the pedal', () => {
    const { context, synth } = createSynth()
    const first = play(context, synth, 60)
    const second = play(context, synth, 64)
    synth.setSustain(true)
    synth.noteOff(60)
    context.currentTime = 1.1

    synth.allNotesOff()

    expectStop([...first, ...second], 1.32)
    const next = play(context, synth, 67)
    synth.noteOff(67)
    expectStop(next, 1.32)
  })

  it.each<DeskVoice>(['piano', 'electricPiano', 'chip'])('glides bend on sounding and future %s notes', (kind) => {
    const { context, synth } = createSynth()
    synth.setVoice(kind)
    const current = play(context, synth, 60)
    const offsets = current.map((tone) => tone.detune.events[0].value ?? 0)
    context.currentTime = 1.02
    synth.noteOff(60)

    synth.setPitchBend(-2)

    current.forEach((tone, index) => {
      expect(tone.detune.events.slice(-2)).toEqual([
        { kind: 'hold', at: 1.02 },
        { kind: 'linear', value: -200 + offsets[index], at: 1.03 },
      ])
    })
    const next = play(context, synth, 64)
    next.forEach((tone, index) => {
      expect(tone.detune.events).toEqual([{ kind: 'set', value: -200 + offsets[index], at: 1.02 }])
    })
    context.currentTime = 1.025
    synth.setPitchBend(2)
    expect(current[0].detune.events.at(-1)?.value).toBe(200 + offsets[0])
    expect(next[0].detune.events.at(-1)?.value).toBe(200 + offsets[0])
  })

  it('changes voice only for new notes, keeping the old timbre and release', () => {
    const { context, synth } = createSynth()
    const piano = play(context, synth, 60)
    const wave = piano[0].wave
    synth.setVoice('electricPiano')
    const electric = play(context, synth, 64)
    synth.setVoice('chip')
    const chip = play(context, synth, 67)

    expect(piano).toHaveLength(2)
    expect(piano[0].wave).toBe(wave)
    expect(electric).toHaveLength(3)
    expect(electric.every((tone) => tone.type === 'sine')).toBe(true)
    expect(chip).toHaveLength(1)
    expect(chip[0].wave).not.toBe(wave)
    context.currentTime = 1.2
    synth.allNotesOff()
    expectStop(piano, 1.42)
    expectStop(electric.slice(0, 2), 1.56)
    expectStop(chip, 1.245)
  })

  it('ramps mute in both directions and continues accepting notes and foley', () => {
    const { context, synth } = createSynth()
    play(context, synth, 60)
    const { gain } = context.master
    context.currentTime = 1.1
    synth.setMuted(true)

    expect(gain.events).toEqual([
      { kind: 'hold', at: 1.1 },
      { kind: 'linear', value: 0, at: 1.12 },
    ])
    const next = play(context, synth, 64)
    synth.keyClick()
    synth.pageTurn(0.5, 0.7)
    expect(next).toHaveLength(2)
    expect(context.bufferSources).toHaveLength(5)
    context.currentTime = 1.11
    synth.setMuted(false)
    expect(gain.events.slice(-2)).toEqual([
      { kind: 'hold', at: 1.11 },
      { kind: 'linear', value: 1, at: 1.11 + 0.02 },
    ])
  })

  it('smooths the room control from completely dry to a restrained wet mix', () => {
    const { context, synth } = createSynth()
    synth.setReverb(0)
    play(context, synth, 60)
    const room = context.convolvers[0]
    const input = context.gains.find((gain) => gain.connections.includes(room))
    const dry = input?.connections[0]
    const wet = room.connections[0]
    if (!(dry instanceof FakeGain) || !(wet instanceof FakeGain)) throw new Error('No room mix')

    expect(dry.gain.value).toBe(1)
    expect(wet.gain.value).toBe(0)
    context.currentTime = 1.1
    synth.setReverb(1)
    expect(wet.gain.events.slice(-2)).toEqual([
      { kind: 'hold', at: 1.1 },
      { kind: 'linear', value: 0.32, at: 1.12 },
    ])
    expect(dry.gain.events.at(-1)?.value).toBe(0.88)
    context.currentTime = 1.2
    synth.setReverb(0)
    expect(wet.gain.events.at(-1)).toEqual({ kind: 'linear', value: 0, at: 1.22 })
    expect(dry.gain.events.at(-1)?.value).toBe(1)
  })

  it.each(['held', 'released', 'sustained'])('replaces a %s note with a short fade and retains the replacement after cleanup', (state) => {
    const { context, synth } = createSynth(2)
    const first = play(context, synth, 60)
    if (state === 'sustained') synth.setSustain(true)
    if (state !== 'held') synth.noteOff(60)
    context.currentTime = 1.1

    const replacement = play(context, synth, 60)

    expectStop(first, 1.108)
    expect(replacement[0].stops).toHaveLength(1)
    context.advanceTo(1.12)
    expect(first.every((tone) => tone.disconnects === 1)).toBe(true)
    expect(replacement.every((tone) => tone.disconnects === 0)).toBe(true)
    synth.setSustain(false)
    synth.noteOff(60)
    expectStop(replacement, 1.34)
  })

  it('treats zero velocity as note-off without allocating another voice', () => {
    const { context, synth } = createSynth()
    const tones = play(context, synth, 60)
    context.currentTime = 1.1

    synth.noteOn(60, 0)

    expect(context.oscillators).toHaveLength(2)
    expectStop(tones, 1.32)
  })

  it('disconnects completed voices and removes them from bend and stealing', () => {
    const { context, synth } = createSynth(1)
    synth.keyClick()
    context.advanceTo(1.02)
    const firstVoiceNode = context.nodes.length
    const first = play(context, synth, 60)
    const oldNodes = context.nodes.slice(firstVoiceNode)
    synth.noteOff(60)
    context.advanceTo(1.3)
    const stops = [...first[0].stops]

    play(context, synth, 64)
    synth.setPitchBend(2)

    expect(oldNodes.every((node) => node.disconnects === 1)).toBe(true)
    expect(first[0].stops).toEqual(stops)
    expect(first[0].detune.events).toHaveLength(1)
  })

  it.each<DeskVoice>(['piano', 'electricPiano'])('cleans up an exhausted %s tail even while the pedal is down', (kind) => {
    const { context, synth } = createSynth()
    synth.setVoice(kind)
    const tones = play(context, synth, 60)
    synth.setSustain(true)
    synth.noteOff(60)

    context.advanceTo(20)
    synth.setPitchBend(2)

    expect(tones.every((tone) => tone.disconnects === 1)).toBe(true)
    expect(tones.every((tone) => tone.detune.events.length === 1)).toBe(true)
  })

  it('releases attack layers at their original time even when the note is released immediately', () => {
    const { context, synth } = createSynth()
    play(context, synth, 60)
    const felt = context.bufferSources[0]
    synth.noteOff(60)
    expect(felt.stops).toEqual([1.045])

    synth.setVoice('electricPiano')
    const electric = play(context, synth, 64)
    synth.noteOff(64)
    expect(electric[2].stops).toEqual([1.06])
  })

  it('runs foley outside note polyphony and frees it at the requested end', () => {
    const { context, synth } = createSynth(1)
    const note = play(context, synth, 60)
    const firstFoleyNode = context.nodes.length
    synth.keyClick()
    synth.pageTurn(0.7, 0.8)
    const [click, swish, flap] = context.bufferSources.slice(1)

    expect(click.stops).toEqual([1.014])
    expect(swish.stops).toEqual([1.7])
    expect(flap.stops).toEqual([1.7])
    expect(note[0].stops).toHaveLength(1)
    context.advanceTo(1.8)
    expect(context.nodes.slice(firstFoleyNode).every((node) => node.disconnects === 1)).toBe(true)
    expect(note[0].disconnects).toBe(0)
  })

  it.each(['switch', 'blinds', 'sip', 'refill', 'rustle', 'whoosh', 'land', 'peel', 'stick', 'puff', 'chime'] as const)(
    'plays the %s foley briefly through the room bus and frees it',
    (kind) => {
      const { context, synth } = createSynth()
      synth.keyClick()
      context.advanceTo(1.1)
      const roomInput = context.gains[0]
      const before = context.nodes.length
      synth.foley(kind)
      const created = context.nodes.slice(before)
      const sources = created.filter((node): node is FakeSource => node instanceof FakeSource)

      expect(sources.length).toBeGreaterThan(0)
      expect(sources.every((source) => source.stops.length === 1 && source.stops[0] <= 1.1 + 1.2)).toBe(true)
      // Only into the room's input, never straight to the speakers.
      expect(created.some((node) => node.connections.includes(roomInput))).toBe(true)
      expect(created.some((node) => node.connections.includes(context.destination))).toBe(false)
      context.advanceTo(2.5)
      expect(created.every((node) => node.disconnects === 1)).toBe(true)
    },
  )

  it('stops and disconnects notes, fading replacements, foley and bus modulation on dispose', () => {
    const { context, synth } = createSynth()
    play(context, synth, 60)
    play(context, synth, 60)
    synth.setVoice('electricPiano')
    play(context, synth, 64)
    synth.setVoice('chip')
    play(context, synth, 67)
    synth.keyClick()
    synth.pageTurn(0.8, 1)

    synth.dispose()
    synth.dispose()

    expect(context.nodes.every((node) => node.disconnects === 1)).toBe(true)
    expect([...context.oscillators, ...context.bufferSources].every((source) => source.stops.at(-1) === 1)).toBe(true)
    const count = context.nodes.length
    synth.noteOn(72, 1)
    synth.noteOff(60)
    synth.setSustain(false)
    synth.setVoice('piano')
    synth.setPitchBend(2)
    synth.setReverb(1)
    synth.setMuted(false)
    synth.keyClick()
    synth.pageTurn(0.4, 0)
    synth.allNotesOff()
    context.advanceTo(2)
    expect(context.nodes).toHaveLength(count)
    expect(context.nodes.every((node) => node.disconnects === 1)).toBe(true)
  })

  it('can be disposed before the first sound without creating resources', () => {
    const { context, synth } = createSynth()
    synth.dispose()
    synth.noteOn(60, 1)
    synth.keyClick()
    expect(context.nodes).toHaveLength(0)
  })
})

describe('createDeskAudioContext', () => {
  it('requests interactive latency and leaves resuming to the caller', () => {
    const resume = vi.fn()
    const constructor = vi.fn(class {
      resume = resume
    })
    vi.stubGlobal('AudioContext', constructor)

    try {
      const context = createDeskAudioContext()
      expect(constructor).toHaveBeenCalledWith({ latencyHint: 'interactive' })
      expect(context).toBeInstanceOf(constructor)
      expect(resume).not.toHaveBeenCalled()
    } finally {
      vi.unstubAllGlobals()
    }
  })
})

const chipNote: ChipNote = {
  at: 1,
  wave: 'pulse25',
  frequency: 440,
  duration: 0.2,
  volume: 0.8,
}

describe('desk chip voice', () => {
  it('reads the audio clock without allocating the lazy bus', () => {
    const { context, synth } = createSynth()
    context.currentTime = 8.25

    expect(synth.now()).toBe(8.25)
    synth.chip([], 'music')
    synth.silenceChip('effects')
    expect(context.nodes).toHaveLength(0)
  })

  it.each<[ChipWave, number]>([
    ['pulse12', 0.125], ['pulse25', 0.25], ['pulse50', 0.5],
  ])('schedules a DC-free %s pulse and reuses its Fourier table', (wave, duty) => {
    const { context, synth } = createSynth()
    synth.chip([{ ...chipNote, wave, at: 2 }], 'effects')
    synth.chip([{ ...chipNote, wave, at: 3 }], 'music')
    const [first, second] = context.oscillators

    expect(first.starts).toEqual([2])
    expect(first.stops).toEqual([2.2])
    expect(second.starts).toEqual([3])
    expect(second.wave).toBe(first.wave)
    expect(first.frequency.events).toEqual([{ kind: 'set', value: 440, at: 2 }])
    expect(first.type).toBe('custom')
    const table = first.wave
    if (!(table instanceof FakeWave)) throw new Error('No pulse wave')
    expect(table.real).toHaveLength(65)
    expect(table.real[0]).toBe(0)
    expect(table.imaginary.every((value) => value === 0)).toBe(true)
    expect(table.options.disableNormalization).toBe(true)
    for (let harmonic = 1; harmonic < 65; harmonic += 1) {
      expect(table.real[harmonic]).toBeCloseTo(4 * Math.sin(Math.PI * harmonic * duty) / (Math.PI * harmonic), 6)
    }
  })

  it('shares the keyboard pulse without changing its level or adding game modulation', () => {
    const { context, synth } = createSynth()
    synth.setVoice('chip')
    const [keyboard] = play(context, synth, 60)
    synth.chip([chipNote], 'effects')
    const game = context.oscillators.at(-1)

    expect(game?.wave).toBe(keyboard.wave)
    expect(envelopeFor(keyboard).gain.events).toContainEqual({ kind: 'linear', value: 0.085, at: 1.002 })
    expect(game?.detune.events).toHaveLength(0)
  })

  it('uses a triangle oscillator and exponential pitch glides over the whole note', () => {
    const { context, synth } = createSynth()
    synth.chip([{ ...chipNote, wave: 'triangle', at: 2, glideTo: 880 }], 'effects')
    const tone = context.oscillators[0]

    expect(tone.type).toBe('triangle')
    expect(tone.frequency.events).toEqual([
      { kind: 'set', value: 440, at: 2 },
      { kind: 'exponential', value: 880, at: 2.2 },
    ])
    const peak = 0.8 * 0.22
    expect(envelopeFor(tone).gain.events).toEqual([
      { kind: 'set', value: 0, at: 2 },
      { kind: 'linear', value: peak, at: 2.0015 },
      { kind: 'set', value: peak, at: 2.2 - 0.012 },
      { kind: 'linear', value: 0, at: 2.2 },
    ])
  })

  it('loops a deterministic maximal LFSR buffer at the requested noise clock, including glides', () => {
    const { context, synth } = createSynth()
    const note: ChipNote = { ...chipNote, wave: 'noise', frequency: 500, glideTo: 2000, at: 2 }
    synth.chip([note, { ...note, at: 3 }], 'effects')
    const [first, second] = context.bufferSources
    expect(context.oscillators).toHaveLength(0)
    expect(first.loop).toBe(true)
    expect(first.buffer).toBe(second.buffer)
    expect(first.starts).toEqual([2])
    expect(first.stops).toEqual([2.2])
    expect(first.playbackRate.events).toEqual([
      { kind: 'set', value: 0.5, at: 2 },
      { kind: 'exponential', value: 2, at: 2.2 },
    ])
    const samples = first.buffer?.getChannelData(0)
    if (!samples) throw new Error('No chip noise')
    expect(samples).toHaveLength(32767 * 8)
    let positive = 0
    for (let index = 0; index < samples.length; index += 8) {
      expect(Math.abs(samples[index])).toBe(1)
      expect(samples.slice(index, index + 8).every((value) => value === samples[index])).toBe(true)
      if (samples[index] === 1) positive += 1
    }
    expect(positive).toBe(16384)
    const other = createSynth()
    other.synth.chip([note], 'effects')
    expect(other.context.bufferSources[0].buffer?.getChannelData(0)).toEqual(samples)
  })

  it('bypasses the room and dry mix while sharing headroom, limiter and mute', () => {
    const { context, synth } = createSynth()
    synth.setMuted(true)
    synth.chip([chipNote], 'effects')
    synth.chip([chipNote], 'music')
    const effect = envelopeFor(context.oscillators[0])
    const music = envelopeFor(context.oscillators[1])
    const gate = effect.connections[0]
    if (!(gate instanceof FakeGain)) throw new Error('No chip gate')
    const headroom = gate.connections[0]
    if (!(headroom instanceof FakeGain)) throw new Error('No chip output')
    const room = context.convolvers[0]
    const wet = room.connections[0]
    if (!(wet instanceof FakeGain)) throw new Error('No room output')
    expect(wet.connections).toEqual([headroom])
    expect(headroom.gain.value).toBe(0.35)
    const limiter = headroom.connections[0]
    if (!(limiter instanceof FakeNode)) throw new Error('No limiter')
    expect(limiter.connections).toEqual([context.master])
    expect(context.master.gain.value).toBe(0)
    const originalEnvelope = [...effect.gain.events]
    synth.setReverb(1)
    expect(effect.gain.events).toEqual(originalEnvelope)
    expect(gate.gain.events).toHaveLength(0)
    expect(headroom.gain.events).toHaveLength(0)
    // Music voices sit 10 dB under effects.
    expect(music.gain.events[1].value).toBeCloseTo((effect.gain.events[1].value ?? 0) * 0.07 / 0.22)
    synth.setMuted(false)
    expect(context.master.gain.events.at(-1)).toEqual({ kind: 'linear', value: 1, at: 1.02 })
  })

  it('fades only the chosen channel and cancels even far-future notes', () => {
    const { context, synth } = createSynth()
    synth.chip([{ ...chipNote, duration: 1 }, { ...chipNote, at: 9 }], 'music')
    synth.chip([{ ...chipNote, at: 4 }], 'effects')
    const [music, queued, effect] = context.oscillators
    const keyboard = play(context, synth, 60)
    const envelope = [...envelopeFor(music).gain.events]
    context.currentTime = 1.0005
    synth.silenceChip('music')
    synth.silenceChip('music')

    expect(music.stops).toEqual([2, 1.0085])
    expect(envelopeFor(music).gain.events).toEqual(envelope)
    const gate = envelopeFor(music).connections[0]
    if (!(gate instanceof FakeGain)) throw new Error('No chip gate')
    expect(gate.gain.events).toEqual([
      { kind: 'set', value: 1, at: 1.0005 },
      { kind: 'linear', value: 0, at: 1.0085 },
    ])
    expect(queued.stops).toEqual([9.2, 1.0005])
    expect(queued.disconnects).toBe(1)
    expect(effect.stops).toEqual([4.2])
    expect(keyboard.every((tone) => tone.stops.length === 1)).toBe(true)
    context.advanceTo(1.02)
    expect(music.disconnects).toBe(1)
    synth.silenceChip('effects')
    expect(effect.stops.at(-1)).toBe(1.02)
  })

  it('does not lengthen a note already in its release and removes ended notes from its channel', () => {
    const { context, synth } = createSynth()
    synth.chip([chipNote], 'effects')
    const tone = context.oscillators[0]
    context.currentTime = 1.198
    synth.silenceChip('effects')
    expect(tone.stops).toEqual([1.2])
    context.advanceTo(1.21)
    const gate = envelopeFor(tone).connections[0]
    if (!(gate instanceof FakeGain)) throw new Error('No chip gate')
    const events = [...gate.gain.events]
    synth.silenceChip('effects')
    expect(gate.gain.events).toEqual(events)
    expect(tone.disconnects).toBe(1)
    expect(gate.disconnects).toBe(1)
  })

  it('cleans up naturally ended chip notes without leaving channel entries', () => {
    const { context, synth } = createSynth()
    synth.chip([chipNote, { ...chipNote, wave: 'noise' }], 'music')
    context.advanceTo(1.3)
    const sources = [...context.oscillators, ...context.bufferSources]
    expect(sources.every((source) => source.disconnects === 1)).toBe(true)
    const stops = sources.map((source) => [...source.stops])
    synth.silenceChip('music')
    expect(sources.map((source) => source.stops)).toEqual(stops)
  })

  it('clamps immediate notes after lazy setup and keeps a tiny note envelope ordered', () => {
    const { context, synth } = createSynth()
    const createBuffer = context.createBuffer.bind(context)
    vi.spyOn(context, 'createBuffer').mockImplementation((channels, length) => {
      context.currentTime += 0.025
      return createBuffer(channels, length)
    })
    synth.chip([{ ...chipNote, duration: 0.001 }], 'effects')
    const tone = context.oscillators[0]
    expect(tone.starts).toEqual([context.currentTime])
    const times = envelopeFor(tone).gain.events.map((event) => event.at)
    expect(times).toEqual([...times].sort((a, b) => a - b))
    expect(tone.stops[0]).toBeCloseTo(context.currentTime + 0.001)
  })

  it('disposes sounding, fading and queued chip notes in both channels', () => {
    const { context, synth } = createSynth()
    synth.chip([chipNote], 'music')
    context.currentTime = 1.01
    synth.silenceChip('music')
    synth.chip([{ ...chipNote, at: 2, wave: 'noise' }], 'music')
    synth.chip([{ ...chipNote, at: 9 }], 'effects')
    synth.dispose()
    synth.dispose()

    expect(context.nodes.every((node) => node.disconnects === 1)).toBe(true)
    expect([...context.oscillators, ...context.bufferSources].every((source) => source.stops.at(-1) === 1.01)).toBe(true)
    const count = context.nodes.length
    synth.chip([chipNote], 'music')
    synth.chip([chipNote], 'effects')
    synth.silenceChip('music')
    context.advanceTo(10)
    expect(context.nodes).toHaveLength(count)
    expect(context.nodes.every((node) => node.disconnects === 1)).toBe(true)
  })
})
