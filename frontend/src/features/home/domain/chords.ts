export type IntervalId =
  | 'minorSecond'
  | 'majorSecond'
  | 'minorThird'
  | 'majorThird'
  | 'perfectFourth'
  | 'tritone'
  | 'perfectFifth'
  | 'minorSixth'
  | 'majorSixth'
  | 'minorSeventh'
  | 'majorSeventh'
  | 'octave'

export type Reading =
  | { kind: 'note'; name: string; frequency: number }
  | { kind: 'interval'; interval: IntervalId; names: [string, string] }
  | { kind: 'chord'; symbol: string }
  | { kind: 'unknown' }

const NOTE_NAMES = ['C', 'C♯', 'D', 'E♭', 'E', 'F', 'F♯', 'G', 'A♭', 'A', 'B♭', 'B']
const MAJOR_ROOTS = ['C', 'D♭', 'D', 'E♭', 'E', 'F', 'F♯', 'G', 'A♭', 'A', 'B♭', 'B']
const MINOR_ROOTS = ['C', 'C♯', 'D', 'E♭', 'E', 'F', 'F♯', 'G', 'G♯', 'A', 'B♭', 'B']
const SHARP_NAMES = ['C', 'C♯', 'D', 'D♯', 'E', 'F', 'F♯', 'G', 'G♯', 'A', 'A♯', 'B']
const FLAT_NAMES = ['C', 'D♭', 'D', 'E♭', 'E', 'F', 'G♭', 'G', 'A♭', 'A', 'B♭', 'B']

const INTERVALS: readonly IntervalId[] = [
  'octave',
  'minorSecond',
  'majorSecond',
  'minorThird',
  'majorThird',
  'perfectFourth',
  'tritone',
  'perfectFifth',
  'minorSixth',
  'majorSixth',
  'minorSeventh',
  'majorSeventh',
]

type ChordQuality = {
  intervals: readonly number[]
  suffix: string
  minor?: boolean
}

// Bass-root matches win. Otherwise prefer ninths, sevenths, sixths, added tones,
// then triads: 9, maj9, m9, 7, maj7, m7, m(maj7), m7♭5, dim7, 7sus4, 7♯5,
// 6/9, 6, m6, add9, m(add9), major, minor, dim, aug, sus2, sus4.
// This preserves the seventh reading in inversions such as Am7/E versus C6/E.
const CHORD_QUALITIES: readonly ChordQuality[] = [
  { intervals: [0, 2, 4, 7, 10], suffix: '9' },
  { intervals: [0, 2, 4, 10], suffix: '9' },
  { intervals: [0, 2, 4, 7, 11], suffix: 'maj9' },
  { intervals: [0, 2, 4, 11], suffix: 'maj9' },
  { intervals: [0, 2, 3, 7, 10], suffix: 'm9', minor: true },
  { intervals: [0, 2, 3, 10], suffix: 'm9', minor: true },
  { intervals: [0, 4, 7, 10], suffix: '7' },
  { intervals: [0, 4, 10], suffix: '7' },
  { intervals: [0, 4, 7, 11], suffix: 'maj7' },
  { intervals: [0, 4, 11], suffix: 'maj7' },
  { intervals: [0, 3, 7, 10], suffix: 'm7', minor: true },
  { intervals: [0, 3, 10], suffix: 'm7', minor: true },
  { intervals: [0, 3, 7, 11], suffix: 'm(maj7)', minor: true },
  { intervals: [0, 3, 6, 10], suffix: 'm7♭5', minor: true },
  { intervals: [0, 3, 6, 9], suffix: 'dim7', minor: true },
  { intervals: [0, 5, 7, 10], suffix: '7sus4' },
  { intervals: [0, 4, 8, 10], suffix: '7♯5' },
  { intervals: [0, 2, 4, 7, 9], suffix: '6/9' },
  { intervals: [0, 4, 7, 9], suffix: '6' },
  { intervals: [0, 3, 7, 9], suffix: 'm6', minor: true },
  { intervals: [0, 2, 4, 7], suffix: 'add9' },
  { intervals: [0, 2, 3, 7], suffix: 'm(add9)', minor: true },
  { intervals: [0, 4, 7], suffix: '' },
  { intervals: [0, 3, 7], suffix: 'm', minor: true },
  { intervals: [0, 3, 6], suffix: 'dim', minor: true },
  { intervals: [0, 4, 8], suffix: 'aug' },
  { intervals: [0, 2, 7], suffix: 'sus2' },
  { intervals: [0, 5, 7], suffix: 'sus4' },
]

/** Scientific pitch: 60 → C4. MIDI notes use the mixed black-key spelling above. */
export function noteName(midi: number): string {
  return `${NOTE_NAMES[midi % 12]}${Math.floor(midi / 12) - 1}`
}

/** Null when nothing is held. Repeated notes and octave doublings do not add chord tones. */
export function readNotes(midi: ReadonlyArray<number>): Reading | null {
  const notes = [...new Set(midi)].sort((a, b) => a - b)
  if (notes.length === 0) return null

  const lowest = notes[0]
  if (notes.length === 1) {
    return { kind: 'note', name: noteName(lowest), frequency: 440 * 2 ** ((lowest - 69) / 12) }
  }

  const bass = lowest % 12
  const pitchClasses = new Set(notes.map((note) => note % 12))
  if (pitchClasses.size < 3) {
    const upper = notes.find((note) => note % 12 !== bass) ?? notes[1]
    return {
      kind: 'interval',
      interval: INTERVALS[(upper - lowest) % 12],
      names: [noteName(lowest), noteName(upper)],
    }
  }

  let fallback: Reading | undefined
  for (const quality of CHORD_QUALITIES) {
    if (quality.intervals.length !== pitchClasses.size) continue

    for (const root of pitchClasses) {
      if (!quality.intervals.every((interval) => pitchClasses.has((root + interval) % 12))) continue

      const rootName = (quality.minor ? MINOR_ROOTS : MAJOR_ROOTS)[root]
      const symbol = `${rootName}${quality.suffix}`
      if (root === bass) return { kind: 'chord', symbol }

      const bassName = (rootName.includes('♭') ? FLAT_NAMES : SHARP_NAMES)[bass]
      fallback ??= { kind: 'chord', symbol: `${symbol}/${bassName}` }
    }
  }

  return fallback ?? { kind: 'unknown' }
}
