import type { ChipNote, ChipWave, DeskSynth } from '../audio/deskSynth'

export type GameSound =
  | 'boot'
  | 'start'
  | 'jump'
  | 'coin'
  | 'treatAppear'
  | 'iceCream'
  | 'sausage'
  | 'hit'
  | 'smash'
  | 'bloom'
  | 'pause'
  | 'resume'
  | 'down'
  | 'over'
  | 'record'

const frequency = (midi: number) => 440 * 2 ** ((midi - 69) / 12)

function tone(
  at: number,
  wave: Exclude<ChipWave, 'noise'>,
  midi: number,
  duration: number,
  volume: number,
  glideTo?: number,
): ChipNote {
  return {
    at, wave, frequency: frequency(midi), duration, volume,
    glideTo: glideTo === undefined ? undefined : frequency(glideTo),
  }
}

function noise(at: number, frequency: number, duration: number, volume: number, glideTo?: number): ChipNote {
  return { at, wave: 'noise', frequency, duration, volume, glideTo }
}

// Small original phrases share the tune's D-major colour. Pickups end quickly
// enough to articulate a row of coins; the boot's low, uneven three-note arc
// gives the console a warmer identity than a high two-note ping.
const effects: Record<GameSound, ReadonlyArray<ChipNote>> = {
  boot: [
    tone(0, 'triangle', 62, 0.2, 0.65),
    tone(0.14, 'triangle', 69, 0.23, 0.58),
    tone(0.31, 'triangle', 66, 0.32, 0.52),
  ],
  start: [
    tone(0, 'pulse25', 74, 0.075, 0.75),
    tone(0.085, 'pulse25', 81, 0.075, 0.75),
    tone(0.17, 'pulse25', 78, 0.075, 0.72),
    tone(0.255, 'pulse50', 86, 0.16, 0.8),
  ],
  jump: [tone(0, 'pulse25', 57, 0.11, 0.85, 81)],
  coin: [
    tone(0, 'pulse12', 81, 0.035, 0.82),
    tone(0.035, 'pulse12', 85, 0.04, 0.76),
    tone(0.075, 'pulse25', 90, 0.065, 0.7),
  ],
  treatAppear: [
    tone(0, 'pulse12', 78, 0.06, 0.65),
    tone(0.065, 'pulse12', 85, 0.06, 0.6),
    tone(0.13, 'pulse12', 81, 0.06, 0.55),
    tone(0.195, 'triangle', 90, 0.12, 0.65),
  ],
  iceCream: [
    tone(0, 'pulse25', 74, 0.065, 0.76),
    tone(0.065, 'pulse25', 78, 0.065, 0.76),
    tone(0.13, 'pulse25', 81, 0.065, 0.78),
    tone(0.195, 'pulse25', 85, 0.065, 0.78),
    tone(0.26, 'pulse50', 90, 0.19, 0.8),
  ],
  sausage: [
    tone(0, 'pulse50', 66, 0.1, 0.72),
    tone(0.11, 'pulse50', 69, 0.1, 0.72),
    tone(0.22, 'pulse50', 74, 0.16, 0.78),
    tone(0.39, 'pulse50', 73, 0.08, 0.68),
    tone(0.48, 'pulse50', 78, 0.2, 0.75),
  ],
  hit: [
    noise(0, 1800, 0.075, 0.75, 180),
    tone(0, 'pulse25', 63, 0.18, 0.7, 39),
  ],
  smash: [
    noise(0, 6000, 0.045, 0.65, 900),
    // An inharmonic pair gives the clank a little metal without a long ring.
    tone(0, 'pulse12', 83, 0.09, 0.42, 72),
    tone(0, 'pulse50', 89.3, 0.07, 0.32, 78.3),
  ],
  bloom: [
    tone(0, 'triangle', 78, 0.085, 0.42),
    tone(0.07, 'triangle', 83, 0.14, 0.38),
  ],
  pause: [
    tone(0, 'triangle', 78, 0.065, 0.55),
    tone(0.075, 'triangle', 73, 0.09, 0.48),
  ],
  resume: [
    tone(0, 'triangle', 73, 0.065, 0.5),
    tone(0.075, 'pulse50', 78, 0.09, 0.6),
  ],
  down: [
    tone(0, 'pulse25', 74, 0.095, 0.65, 70),
    tone(0.1, 'pulse25', 66, 0.095, 0.6, 62),
    tone(0.2, 'pulse50', 59, 0.13, 0.55, 50),
    noise(0.31, 220, 0.09, 0.35, 55),
  ],
  over: [
    tone(0, 'pulse50', 69, 0.12, 0.65),
    tone(0.14, 'pulse50', 66, 0.12, 0.6),
    tone(0.32, 'pulse50', 67, 0.09, 0.62),
    tone(0.43, 'pulse50', 69, 0.12, 0.65),
    tone(0.59, 'triangle', 74, 0.25, 0.72),
  ],
  record: [
    tone(0, 'pulse25', 74, 0.09, 0.78),
    tone(0.11, 'pulse25', 81, 0.09, 0.75),
    tone(0.22, 'pulse25', 78, 0.16, 0.75),
    tone(0.4, 'pulse25', 83, 0.09, 0.78),
    tone(0.51, 'pulse25', 85, 0.09, 0.78),
    tone(0.64, 'pulse50', 86, 0.24, 0.8),
    tone(0.64, 'triangle', 62, 0.24, 0.38),
  ],
}

export function playSound(synth: DeskSynth, sound: GameSound): void {
  const now = synth.now()
  synth.chip(effects[sound].map((note) => ({ ...note, at: now + note.at })), 'effects')
}

export const MUSIC_BPM = 140

const sixteenth = 60 / MUSIC_BPM / 4
const lookAhead = 0.15
const loopSteps = 8 * 16

type LeadNote = readonly [step: number, midi: number, length: number]

// D6 / Bm7 / Gmaj7 / A6, then D/F# / Em7 / G6 / A7. Syncopated
// answers in bars 5–8 open the motif up; the last C# turns back toward D.
const lead: ReadonlyArray<ReadonlyArray<LeadNote>> = [
  [[0, 74, 2], [3, 78, 1], [4, 81, 2], [7, 78, 1], [8, 76, 3], [12, 78, 2], [14, 73, 2]],
  [[0, 74, 3], [4, 78, 2], [6, 81, 1], [8, 83, 2], [11, 81, 1], [12, 78, 3]],
  [[0, 79, 2], [3, 78, 1], [4, 74, 3], [8, 78, 2], [10, 79, 1], [12, 83, 2], [15, 81, 1]],
  [[0, 76, 3], [4, 78, 2], [7, 81, 1], [8, 78, 2], [11, 76, 1], [12, 73, 3]],
  [[0, 78, 2], [2, 81, 1], [4, 86, 3], [8, 85, 2], [11, 81, 1], [12, 78, 2], [15, 76, 1]],
  [[0, 79, 3], [4, 83, 2], [7, 81, 1], [8, 78, 2], [10, 76, 1], [12, 74, 3]],
  [[0, 79, 2], [3, 83, 1], [4, 86, 2], [6, 83, 1], [8, 81, 3], [12, 79, 2], [14, 78, 1]],
  [[0, 76, 2], [3, 78, 1], [4, 81, 3], [8, 79, 2], [10, 76, 1], [12, 73, 2], [15, 73, 1]],
]

const chords = [
  [62, 66, 69, 71], [59, 62, 66, 69], [55, 59, 62, 66], [57, 61, 64, 66],
  [62, 66, 69, 74], [64, 67, 71, 74], [55, 59, 62, 64], [57, 61, 64, 67],
] as const
const bass = [38, 35, 31, 33, 42, 40, 31, 33] as const

function musicStep(step: number, at: number, bright: boolean): ChipNote[] {
  const bar = Math.floor(step / 16)
  const beat = step % 16
  const notes: ChipNote[] = []
  const melody = lead[bar].find(([start]) => start === beat)
  // While invincible the lead jumps an octave and the hats double.
  if (melody) notes.push(tone(at, 'pulse25', melody[1] + (bright ? 12 : 0), sixteenth * melody[2] * 0.88, 0.6))
  if (beat % 2 === 1) {
    const degree = [0, 2, 1, 3][Math.floor(beat / 2) % 4]
    notes.push(tone(at, 'pulse12', chords[bar][degree], sixteenth * 0.65, 0.24))
  }
  if (beat === 0 || beat === 6 || beat === 8 || beat === 12) {
    notes.push(tone(at, 'triangle', bass[bar] + (beat === 6 || beat === 12 ? 7 : 0), sixteenth * 1.6, 0.58))
  }
  if (beat === 0 || beat === 8 || (bar >= 4 && beat === 10)) notes.push(noise(at, 150, 0.085, 0.4, 45))
  if (beat === 4 || beat === 12) notes.push(noise(at, 2800, 0.07, 0.3, 700))
  if (bright || beat % 2 === 0) notes.push(noise(at, 7500, 0.025, beat % 4 === 0 ? 0.14 : 0.1))
  return notes
}

/** Steps count from a fixed origin, so frame jitter never drifts the tempo. */
export class MusicLoop {
  private origin: number | null = null
  private nextStep = 0

  /** Queues the starts in [now, now + 150 ms); call every frame while the music should play. */
  pump(synth: DeskSynth, bright: boolean): void {
    const now = synth.now()
    this.origin ??= now
    if (this.origin + this.nextStep * sixteenth < now) {
      // Nothing was queued while the sound was off or the page slept: carry on
      // from the next sixteenth instead of a burst of stale notes.
      this.nextStep = Math.floor((now - this.origin) / sixteenth) + 1
      // Division can round a timestamp just below its own grid index.
      if (this.origin + this.nextStep * sixteenth <= now) this.nextStep += 1
    }
    const notes: ChipNote[] = []
    while (this.origin + this.nextStep * sixteenth < now + lookAhead) {
      notes.push(...musicStep(this.nextStep % loopSteps, this.origin + this.nextStep * sixteenth, bright))
      this.nextStep += 1
    }
    if (notes.length > 0) synth.chip(notes, 'music')
  }

  /** Starts over: the next pump begins again at bar one. Silencing what is queued is the caller's (`silenceChip('music')`), which also works while the sound is off. */
  stop(): void {
    this.origin = null
    this.nextStep = 0
  }
}
