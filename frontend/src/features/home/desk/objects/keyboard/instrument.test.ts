import { describe, expect, it, vi } from 'vitest'
import type { DeskSynth } from '../../../audio/deskSynth'
import type { DeskSound } from '../../sound'
import { Instrument } from './instrument'

function fakeSynth() {
  const calls: string[] = []
  const record =
    (name: string) =>
    (...args: unknown[]) => {
      calls.push(`${name}(${args.join(',')})`)
    }
  const synth: DeskSynth = {
    noteOn: record('noteOn'),
    noteOff: record('noteOff'),
    allNotesOff: record('allNotesOff'),
    setPitchBend: record('setPitchBend'),
    setSustain: record('setSustain'),
    setVoice: record('setVoice'),
    setReverb: record('setReverb'),
    setMuted: record('setMuted'),
    keyClick: record('keyClick'),
    pageTurn: record('pageTurn'),
    foley: record('foley'),
    now: () => 0,
    chip: record('chip'),
    silenceChip: record('silenceChip'),
    dispose: record('dispose'),
  }
  return { synth, calls }
}

/** A sound switch that can be flipped; while off, nothing reaches the synth. */
function fakeSound(synth: DeskSynth) {
  const state = { on: true }
  const sound: DeskSound = {
    play: (play) => {
      if (state.on) play(synth)
      return state.on
    },
  }
  return { sound, state }
}

function setup() {
  const { synth, calls } = fakeSynth()
  const { sound } = fakeSound(synth)
  const instrument = new Instrument(sound)
  // The first call syncs the synth's settings; tests look at what follows.
  instrument.keyClick()
  calls.length = 0
  return { instrument, calls }
}

describe('Instrument', () => {
  it('brings a new synth up to date before its first sound', () => {
    const { synth, calls } = fakeSynth()
    const instrument = new Instrument(fakeSound(synth).sound)
    instrument.noteOn('computer', 60, 0.8)
    expect(calls).toEqual(['setVoice(piano)', 'setReverb(0.25)', 'setPitchBend(0)', 'noteOn(60,0.8)'])
  })

  it('catches the synth up on changes made while the sound was off', () => {
    const { synth, calls } = fakeSynth()
    const { sound, state } = fakeSound(synth)
    const instrument = new Instrument(sound)
    instrument.keyClick()
    state.on = false
    instrument.setVoice('chip')
    instrument.setReverb(0.9)
    state.on = true
    calls.length = 0
    instrument.noteOn('computer', 62, 0.8)
    expect(calls).toEqual(['setVoice(chip)', 'setReverb(0.9)', 'setPitchBend(0)', 'noteOn(62,0.8)'])
  })

  it('keeps a note sounding while any source still holds it', () => {
    const { instrument, calls } = setup()
    instrument.noteOn('pointer:1', 60, 0.78)
    instrument.noteOn('midi', 60, 0.5)
    instrument.noteOff('pointer:1', 60)
    expect(calls).not.toContain('noteOff(60)')
    expect(instrument.held).toEqual([60])
    instrument.noteOff('midi', 60)
    expect(calls).toContain('noteOff(60)')
    expect(instrument.held).toEqual([])
  })

  it('ignores releasing a note the source never held', () => {
    const { instrument, calls } = setup()
    const listener = vi.fn()
    instrument.subscribe(listener)
    instrument.noteOff('computer', 64)
    expect(calls).toEqual([])
    expect(listener).not.toHaveBeenCalled()
  })

  it('releases a whole source, and everything local but MIDI', () => {
    const { instrument, calls } = setup()
    for (const midi of [48, 60, 64, 67]) instrument.noteOn('pad', midi, 0.72)
    instrument.noteOn('computer', 72, 0.8)
    instrument.noteOn('midi', 76, 0.6)
    instrument.release('pad')
    expect(instrument.held).toEqual([72, 76])
    instrument.releaseLocal()
    expect(instrument.held).toEqual([76])
    expect(calls.filter((call) => call.startsWith('noteOff'))).toEqual(['noteOff(48)', 'noteOff(60)', 'noteOff(64)', 'noteOff(67)', 'noteOff(72)'])
  })

  it('lists held notes in the order they were struck', () => {
    const { instrument } = setup()
    instrument.noteOn('pointer:2', 67, 0.78)
    instrument.noteOn('pointer:1', 60, 0.78)
    instrument.noteOn('pointer:3', 64, 0.78)
    expect(instrument.held).toEqual([67, 60, 64])
  })

  it('maps physical keys through the octave, clamped to two octaves either way', () => {
    const { instrument } = setup()
    expect(instrument.keyMidi(0)).toBe(48)
    expect(instrument.keyOf(72)).toBe(24)
    instrument.shiftOctave(1)
    expect(instrument.keyMidi(0)).toBe(60)
    expect(instrument.keyOf(60)).toBe(0)
    expect(instrument.keyOf(59)).toBeNull()
    instrument.shiftOctave(1)
    instrument.shiftOctave(1)
    expect(instrument.octave).toBe(2)
    for (let step = 0; step < 6; step += 1) instrument.shiftOctave(-1)
    expect(instrument.octave).toBe(-2)
    expect(instrument.announcement?.value).toEqual({ kind: 'octave', octave: -2 })
  })

  it('announces control changes and passes them to the synth', () => {
    const { instrument, calls } = setup()
    instrument.setVoice('chip')
    instrument.setReverb(1.4)
    expect(instrument.reverb).toBe(1)
    expect(instrument.announcement?.value).toEqual({ kind: 'reverb', amount: 1 })
    expect(calls).toEqual(['setVoice(chip)', 'setReverb(1)'])
  })

  it('notifies subscribers on every change until they unsubscribe', () => {
    const { instrument } = setup()
    const listener = vi.fn()
    const unsubscribe = instrument.subscribe(listener)
    instrument.noteOn('computer', 60, 0.8)
    instrument.noteOff('computer', 60)
    unsubscribe()
    instrument.noteOn('computer', 62, 0.8)
    expect(listener).toHaveBeenCalledTimes(2)
  })
})
