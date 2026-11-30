import { describe, expect, it, vi } from 'vitest'
import type { ChipNote, DeskSynth } from '../audio/deskSynth'
import { MUSIC_BPM, MusicLoop, playSound } from './sounds'
import type { GameSound } from './sounds'

function fakeSynth(now = 0) {
  const clock = { now }
  const synth = {
    now: () => clock.now,
    chip: vi.fn<DeskSynth['chip']>(),
    silenceChip: vi.fn<DeskSynth['silenceChip']>(),
    noteOn: vi.fn(),
    noteOff: vi.fn(),
    allNotesOff: vi.fn(),
    setPitchBend: vi.fn(),
    setSustain: vi.fn(),
    setVoice: vi.fn(),
    setReverb: vi.fn(),
    setMuted: vi.fn(),
    keyClick: vi.fn(),
    pageTurn: vi.fn(),
    foley: vi.fn(),
    dispose: vi.fn(),
  } satisfies DeskSynth
  return { clock, synth }
}

function notesOf(synth: ReturnType<typeof fakeSynth>['synth']) {
  return synth.chip.mock.calls.flatMap(([notes]) => notes)
}

const gameSounds: GameSound[] = [
  'boot', 'start', 'jump', 'coin', 'treatAppear', 'iceCream', 'sausage',
  'hit', 'smash', 'bloom', 'pause', 'resume', 'down', 'over', 'record',
]
const step = 60 / 140 / 4
const loopDuration = 128 * step
const pitch = (midi: number) => 440 * 2 ** ((midi - 69) / 12)

describe('playSound', () => {
  it.each(gameSounds)('schedules %s from the current audio clock on effects', (sound) => {
    const { clock, synth } = fakeSynth(12.375)
    playSound(synth, sound)

    expect(synth.chip).toHaveBeenCalledTimes(1)
    expect(synth.chip.mock.calls[0][1]).toBe('effects')
    const first = notesOf(synth)
    expect(Math.min(...first.map((note) => note.at))).toBe(clock.now)
    for (const note of first) {
      expect(note.at).toBeGreaterThanOrEqual(clock.now)
      expect(note.frequency).toBeGreaterThan(0)
      expect(note.duration).toBeGreaterThan(0.0015)
      expect(note.volume).toBeGreaterThan(0)
      expect(note.volume).toBeLessThanOrEqual(1)
      if (note.glideTo !== undefined) expect(note.glideTo).toBeGreaterThan(0)
    }
    expect(synth.silenceChip).not.toHaveBeenCalled()
    clock.now += 100
    playSound(synth, sound)
    const second = synth.chip.mock.calls[1][0]
    second.forEach((note, index) => {
      expect(note.at - 100).toBeCloseTo(first[index].at, 10)
      expect({ ...note, at: 0 }).toEqual({ ...first[index], at: 0 })
    })
  })

  it('gives boot a warm three-note arc under one second and coins a distinct quick rising triplet', () => {
    const { synth } = fakeSynth()
    playSound(synth, 'boot')
    const boot = notesOf(synth)
    expect(boot).toHaveLength(3)
    expect(boot.every((note) => note.wave === 'triangle')).toBe(true)
    expect(Math.max(...boot.map((note) => note.at + note.duration))).toBeLessThan(1)
    expect(boot[1].frequency).toBeGreaterThan(boot[0].frequency)
    expect(boot[2].frequency).toBeLessThan(boot[1].frequency)

    synth.chip.mockClear()
    playSound(synth, 'coin')
    const coin = notesOf(synth)
    expect(coin).toHaveLength(3)
    expect(coin.map((note) => note.frequency)).toEqual([pitch(81), pitch(85), pitch(90)])
    expect(Math.max(...coin.map((note) => note.at + note.duration))).toBeLessThanOrEqual(0.15)
  })

  it('layers hit and smash, lifts the jump, and gives the extra heart five notes', () => {
    const { synth } = fakeSynth()
    playSound(synth, 'jump')
    expect(notesOf(synth)[0].glideTo).toBeGreaterThan(notesOf(synth)[0].frequency)
    synth.chip.mockClear()
    playSound(synth, 'hit')
    const hit = notesOf(synth)
    expect(hit.map((note) => note.wave)).toEqual(['noise', 'pulse25'])
    expect(hit.every((note) => (note.glideTo ?? Infinity) < note.frequency)).toBe(true)
    synth.chip.mockClear()
    playSound(synth, 'smash')
    expect(notesOf(synth).filter((note) => note.wave !== 'noise')).toHaveLength(2)
    synth.chip.mockClear()
    playSound(synth, 'sausage')
    expect(notesOf(synth)).toHaveLength(5)
  })
})

function renderLoop(bright: boolean, iterations = 1) {
  const { clock, synth } = fakeSynth()
  const loop = new MusicLoop()
  for (let tick = 0; tick < 128 * iterations; tick += 1) {
    clock.now = tick * step
    loop.pump(synth, bright)
  }
  return notesOf(synth).filter((note) => note.at < iterations * loopDuration)
}

describe('MusicLoop', () => {
  it('fills exactly the 150 ms start-time window without duplicates or missing steps under frame jitter', () => {
    expect(MUSIC_BPM).toBe(140)
    const { clock, synth } = fakeSynth(2.375)
    const origin = clock.now
    const loop = new MusicLoop()
    const jitter = [0.016, 0.007, 0.038, 0.004, 0.066, 0.023, 0.012]
    const all: ChipNote[] = []
    let frame = 0
    let calls = 0
    let lastNow = clock.now
    while (clock.now < origin + 4 * loopDuration) {
      lastNow = clock.now
      synth.chip.mockClear()
      loop.pump(synth, false)
      const notes = notesOf(synth)
      for (const note of notes) {
        expect(note.at).toBeGreaterThanOrEqual(clock.now)
        expect(note.at).toBeLessThan(clock.now + 0.15)
      }
      calls += synth.chip.mock.calls.length
      all.push(...notes)
      for (const [, channel] of synth.chip.mock.calls) expect(channel).toBe('music')
      clock.now += jitter[frame++ % jitter.length]
    }
    expect(calls).toBeGreaterThan(400)
    expect(synth.silenceChip).not.toHaveBeenCalled()
    const ticks = [...new Set(all.map((note) => Math.round((note.at - origin) / step)))]
    expect(ticks).toEqual(Array.from({ length: Math.ceil((lastNow + 0.15 - origin) / step) }, (_, tick) => tick))
    const reference = renderLoop(false)
    for (const tick of ticks) {
      const actual = all.filter((note) => Math.round((note.at - origin) / step) === tick)
      const expected = reference.filter((note) => Math.round(note.at / step) === tick % 128)
      expect(actual.map(({ at: _at, ...note }) => note)).toEqual(expected.map(({ at: _at, ...note }) => note))
      for (const note of actual) expect(note.at).toBeCloseTo(origin + tick * step, 10)
    }
  })

  it('repeats the complete eight-bar arrangement and varies its second half', () => {
    const notes = renderLoop(false, 2)
    const first = notes.filter((note) => note.at < loopDuration)
    const second = notes.filter((note) => note.at >= loopDuration)
    expect(second).toHaveLength(first.length)
    first.forEach((note, index) => {
      expect(second[index].at - note.at).toBeCloseTo(loopDuration, 10)
      expect({ ...second[index], at: 0 }).toEqual({ ...note, at: 0 })
    })
    const melody = first.filter((note) => note.wave === 'pulse25')
    const firstHalf = melody.filter((note) => note.at < loopDuration / 2).map((note) => note.frequency)
    const secondHalf = melody.filter((note) => note.at >= loopDuration / 2).map((note) => note.frequency)
    expect(secondHalf).not.toEqual(firstHalf)
    expect(melody.at(-1)?.frequency).toBe(pitch(73))
    expect(melody[0].frequency).toBe(pitch(74))
    expect([...new Set(first.map((note) => note.wave))]).toEqual(['pulse25', 'triangle', 'noise', 'pulse12'])
    expect(first.filter((note) => note.wave === 'noise').some((note) => note.frequency < 200)).toBe(true)
    expect(first.filter((note) => note.wave === 'noise').some((note) => note.frequency === 2800)).toBe(true)
  })

  it('does not schedule an onset on the exclusive far edge of the window', () => {
    const { clock, synth } = fakeSynth()
    const loop = new MusicLoop()
    loop.pump(synth, false)
    expect([...new Set(notesOf(synth).map((note) => note.at))]).toEqual([0, step])
    synth.chip.mockClear()
    clock.now = 2 * step - 0.15
    loop.pump(synth, false)
    expect(synth.chip).not.toHaveBeenCalled()
    clock.now += 0.00001
    loop.pump(synth, false)
    expect(notesOf(synth).every((note) => note.at === 2 * step)).toBe(true)
    expect(notesOf(synth).length).toBeGreaterThan(0)
  })

  it('resynchronizes at the next sixteenth after a long gap without a stale burst', () => {
    const { clock, synth } = fakeSynth(4.125)
    const loop = new MusicLoop()
    const origin = clock.now
    loop.pump(synth, false)
    synth.chip.mockClear()
    clock.now += 123.456
    loop.pump(synth, false)

    const notes = notesOf(synth)
    const tick = Math.floor((clock.now - origin) / step) + 1
    expect(notes.length).toBeGreaterThan(0)
    expect(notes.length).toBeLessThan(12)
    expect(Math.min(...notes.map((note) => note.at))).toBeCloseTo(origin + tick * step, 10)
    expect(notes.every((note) => note.at > clock.now && note.at < clock.now + 0.15)).toBe(true)
    expect(synth.silenceChip).not.toHaveBeenCalled()
    const firstTick = notes.filter((note) => note.at === origin + tick * step)
    const expected = renderLoop(false).filter((note) => Math.round(note.at / step) === tick % 128)
    expect(firstTick.map(({ at: _at, ...note }) => note)).toEqual(expected.map(({ at: _at, ...note }) => note))
  })

  it('does not fill beyond the window when the audio clock stands still', () => {
    const { clock, synth } = fakeSynth(19)
    const loop = new MusicLoop()
    for (let frame = 0; frame < 1000; frame += 1) loop.pump(synth, false)
    expect(synth.chip).toHaveBeenCalledTimes(1)
    expect(notesOf(synth).every((note) => note.at >= clock.now && note.at < clock.now + 0.15)).toBe(true)
    clock.now += 0.016
    loop.pump(synth, false)
    expect(synth.chip).toHaveBeenCalledTimes(1)
  })

  it('resynchronizes strictly after now even when division rounds an exact grid time down', () => {
    const { clock, synth } = fakeSynth(4.125)
    const loop = new MusicLoop()
    loop.pump(synth, false)
    synth.chip.mockClear()
    clock.now = 4.125 + 37 * step
    loop.pump(synth, false)
    expect(Math.min(...notesOf(synth).map((note) => note.at))).toBe(4.125 + 38 * step)
    expect(notesOf(synth).every((note) => note.at > clock.now)).toBe(true)
  })

  it('restarts the phrase from the top after a stop', () => {
    const { clock, synth } = fakeSynth()
    const loop = new MusicLoop()
    loop.pump(synth, true)
    const first = notesOf(synth)
    clock.now = 0.3
    loop.pump(synth, true)
    loop.stop()
    synth.chip.mockClear()
    clock.now = 8
    loop.pump(synth, true)
    const restarted = notesOf(synth)
    expect(restarted).toHaveLength(first.length)
    restarted.forEach((note, index) => {
      expect(note.at - 8).toBeCloseTo(first[index].at, 10)
      expect({ ...note, at: 0 }).toEqual({ ...first[index], at: 0 })
    })
  })

  it('raises only the lead an octave and doubles hats in bright mode', () => {
    const normal = renderLoop(false)
    const bright = renderLoop(true)
    const normalLead = normal.filter((note) => note.wave === 'pulse25')
    const brightLead = bright.filter((note) => note.wave === 'pulse25')
    expect(brightLead).toHaveLength(normalLead.length)
    brightLead.forEach((note, index) => {
      expect(note.frequency / normalLead[index].frequency).toBeCloseTo(2, 10)
      expect({ ...note, frequency: 0 }).toEqual({ ...normalLead[index], frequency: 0 })
    })
    const hats = (notes: ChipNote[]) => notes.filter((note) => note.wave === 'noise' && note.frequency === 7500)
    expect(hats(bright)).toHaveLength(hats(normal).length * 2)
    const accompaniment = (notes: ChipNote[]) => notes.filter((note) => note.wave !== 'pulse25' && !hats(notes).includes(note))
    expect(accompaniment(bright)).toEqual(accompaniment(normal))
  })

  it('switches to the bright arrangement from the next queued sixteenth', () => {
    const { clock, synth } = fakeSynth()
    const loop = new MusicLoop()
    loop.pump(synth, false)
    const queuedUntil = Math.max(...notesOf(synth).map((note) => note.at))
    synth.chip.mockClear()
    clock.now = 0.1
    loop.pump(synth, true)
    const notes = notesOf(synth)
    expect(Math.min(...notes.map((note) => note.at))).toBeGreaterThan(queuedUntil)
    const reference = renderLoop(true)
    for (const note of notes) expect(reference).toContainEqual(note)
    expect(synth.silenceChip).not.toHaveBeenCalled()
  })
})
