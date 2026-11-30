import type { DeskSynth, DeskVoice } from '../../../audio/deskSynth'
import { KEY_COUNT, LOWEST_MIDI } from '../../../domain/keyboardLayout'
import type { DeskSound } from '../../sound'

export const VOICES: ReadonlyArray<DeskVoice> = ['piano', 'electricPiano', 'chip']
export const OCTAVE_RANGE = 2

/** C G Am F, voiced around middle C so each chord moves as little as possible. */
export const PAD_CHORDS: ReadonlyArray<{ name: string; notes: ReadonlyArray<number> }> = [
  { name: 'C', notes: [48, 60, 64, 67] },
  { name: 'G', notes: [55, 59, 62, 67] },
  { name: 'Am', notes: [57, 60, 64, 69] },
  { name: 'F', notes: [53, 60, 65, 69] },
]

/** What the OLED should briefly show after a control changes. */
export type Announcement =
  | { kind: 'voice'; voice: DeskVoice }
  | { kind: 'reverb'; amount: number }
  | { kind: 'octave'; octave: number }
  | { kind: 'midi'; name: string }

/**
 * The keyboard's musical state, shared by every way of playing it: pointers,
 * computer keys, pads and MIDI each hold notes under their own source name, so
 * releasing one never cuts another. Visuals poll it every frame; the OLED and
 * the page subscribe to changes.
 */
export class Instrument {
  octave = 0
  voice: DeskVoice = 'piano'
  reverb = 0.25
  bend = 0
  /** Notes held per source; a note sounds while any source holds it. */
  private readonly sources = new Map<string, Map<number, number>>()
  private readonly listeners = new Set<() => void>()
  private synced: DeskSynth | null = null
  /** Every held note, in the order it was struck. */
  held: ReadonlyArray<number> = []
  /** The most recent control change, with the time it happened (performance.now). */
  announcement: { value: Announcement; at: number } | null = null

  constructor(private readonly sound: DeskSound) {}

  subscribe = (listener: () => void) => {
    this.listeners.add(listener)
    return () => {
      this.listeners.delete(listener)
    }
  }

  private changed() {
    this.held = [...new Set([...this.sources.values()].flatMap((notes) => [...notes.keys()]))]
    for (const listener of this.listeners) listener()
  }

  private announce(value: Announcement) {
    this.announcement = { value, at: performance.now() }
  }

  private play(play: (synth: DeskSynth) => void) {
    const played = this.sound.play((synth) => {
      if (synth !== this.synced) {
        synth.setVoice(this.voice)
        synth.setReverb(this.reverb)
        synth.setPitchBend(this.bend)
        this.synced = synth
      }
      play(synth)
    })
    // Changes made while muted never reached the synth; bring it up to date next time.
    if (!played) this.synced = null
  }

  private sounding(midi: number) {
    for (const notes of this.sources.values()) if (notes.has(midi)) return true
    return false
  }

  noteOn(source: string, midi: number, velocity: number) {
    let notes = this.sources.get(source)
    if (!notes) {
      notes = new Map()
      this.sources.set(source, notes)
    }
    notes.set(midi, velocity)
    this.play((synth) => synth.noteOn(midi, velocity))
    this.changed()
  }

  noteOff(source: string, midi: number) {
    const notes = this.sources.get(source)
    if (!notes?.delete(midi)) return
    // Every touch has its own pointer id; finished ones must not pile up.
    if (notes.size === 0) this.sources.delete(source)
    if (!this.sounding(midi)) this.play((synth) => synth.noteOff(midi))
    this.changed()
  }

  release(source: string) {
    const notes = this.sources.get(source)
    if (!notes) return
    this.sources.delete(source)
    for (const midi of notes.keys()) if (!this.sounding(midi)) this.play((synth) => synth.noteOff(midi))
    this.changed()
  }

  /** Releases everything played on the desk itself; a MIDI keyboard keeps its notes. */
  releaseLocal() {
    for (const source of [...this.sources.keys()]) if (source !== 'midi') this.release(source)
  }

  /** MIDI note number of physical key `index` at the current octave. */
  keyMidi(index: number) {
    return LOWEST_MIDI + index + this.octave * 12
  }

  /** The physical key that plays `midi` at the current octave, if it is on the keyboard. */
  keyOf(midi: number): number | null {
    const index = midi - LOWEST_MIDI - this.octave * 12
    return index >= 0 && index < KEY_COUNT ? index : null
  }

  isHeldBy(source: string, midi: number) {
    return this.sources.get(source)?.has(midi) ?? false
  }

  shiftOctave(step: -1 | 1) {
    this.octave = Math.max(-OCTAVE_RANGE, Math.min(OCTAVE_RANGE, this.octave + step))
    this.announce({ kind: 'octave', octave: this.octave })
    this.changed()
  }

  setVoice(voice: DeskVoice) {
    this.voice = voice
    this.announce({ kind: 'voice', voice })
    this.play((synth) => synth.setVoice(voice))
    this.changed()
  }

  setReverb(amount: number) {
    this.reverb = Math.max(0, Math.min(1, amount))
    this.announce({ kind: 'reverb', amount: this.reverb })
    this.play((synth) => synth.setReverb(this.reverb))
    this.changed()
  }

  /** Pitch bend in semitones; visuals read `bend`, so this does not notify. */
  setBend(semitones: number) {
    this.bend = semitones
    this.play((synth) => synth.setPitchBend(semitones))
  }

  setSustain(down: boolean) {
    this.play((synth) => synth.setSustain(down))
  }

  keyClick() {
    this.play((synth) => synth.keyClick())
  }

  announceMidi(name: string) {
    this.announce({ kind: 'midi', name })
    this.changed()
  }

  /** For the Web MIDI hook: an external keyboard is one more source. */
  readonly midi = {
    onNoteOn: (midi: number, velocity: number) => this.noteOn('midi', midi, velocity),
    onNoteOff: (midi: number) => this.noteOff('midi', midi),
    onPitchBend: (semitones: number) => this.setBend(semitones),
    onSustain: (down: boolean) => this.setSustain(down),
  }
}
