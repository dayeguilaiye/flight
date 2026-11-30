import { describe, expect, it } from 'vitest'
import { noteName, readNotes } from './chords'
import type { IntervalId } from './chords'

describe('noteName', () => {
  it.each([
    [0, 'C-1'],
    [48, 'C3'],
    [60, 'C4'],
    [61, 'C♯4'],
    [62, 'D4'],
    [63, 'E♭4'],
    [64, 'E4'],
    [65, 'F4'],
    [66, 'F♯4'],
    [67, 'G4'],
    [68, 'A♭4'],
    [69, 'A4'],
    [70, 'B♭4'],
    [71, 'B4'],
    [72, 'C5'],
    [127, 'G9'],
  ])('names MIDI %i as %s', (midi, name) => {
    expect(noteName(midi)).toBe(name)
  })
})

describe('readNotes', () => {
  it('returns null when no notes are held', () => {
    expect(readNotes([])).toBeNull()
  })

  it.each([
    { midi: [69], name: 'A4', frequency: 440 },
    { midi: [57], name: 'A3', frequency: 220 },
    { midi: [81], name: 'A5', frequency: 880 },
    { midi: [60], name: 'C4', frequency: 261.6255653005986 },
    { midi: [61], name: 'C♯4', frequency: 277.1826309768721 },
    { midi: [69, 69, 69], name: 'A4', frequency: 440 },
  ])('reads $midi as a single $name with its unrounded frequency', ({ midi, name, frequency }) => {
    const reading = readNotes(midi)

    expect(reading?.kind).toBe('note')
    if (reading?.kind !== 'note') return
    expect(reading.name).toBe(name)
    expect(reading.frequency).toBeCloseTo(frequency, 10)
  })

  const intervals: { semitones: number; interval: IntervalId; upper: string }[] = [
    { semitones: 1, interval: 'minorSecond', upper: 'C♯4' },
    { semitones: 2, interval: 'majorSecond', upper: 'D4' },
    { semitones: 3, interval: 'minorThird', upper: 'E♭4' },
    { semitones: 4, interval: 'majorThird', upper: 'E4' },
    { semitones: 5, interval: 'perfectFourth', upper: 'F4' },
    { semitones: 6, interval: 'tritone', upper: 'F♯4' },
    { semitones: 7, interval: 'perfectFifth', upper: 'G4' },
    { semitones: 8, interval: 'minorSixth', upper: 'A♭4' },
    { semitones: 9, interval: 'majorSixth', upper: 'A4' },
    { semitones: 10, interval: 'minorSeventh', upper: 'B♭4' },
    { semitones: 11, interval: 'majorSeventh', upper: 'B4' },
    { semitones: 12, interval: 'octave', upper: 'C5' },
  ]

  it.each(intervals)('reads $semitones semitones as $interval, lowest note first', ({ semitones, interval, upper }) => {
    expect(readNotes([60 + semitones, 60])).toEqual({
      kind: 'interval', interval, names: ['C4', upper],
    })
  })

  it.each([
    { midi: [84, 60, 72, 60], interval: 'octave', names: ['C4', 'C5'] },
    { midi: [84, 60, 84], interval: 'octave', names: ['C4', 'C6'] },
    { midi: [74, 60], interval: 'majorSecond', names: ['C4', 'D5'] },
    { midi: [88, 60], interval: 'majorThird', names: ['C4', 'E6'] },
    { midi: [84, 79, 72, 60, 79], interval: 'perfectFifth', names: ['C4', 'G5'] },
    { midi: [76, 79, 67, 64, 64], interval: 'minorThird', names: ['E4', 'G4'] },
    { midi: [72, 59], interval: 'minorSecond', names: ['B3', 'C5'] },
    { midi: [72, 67, 60, 55], interval: 'perfectFourth', names: ['G3', 'C4'] },
  ])('reduces doubled or compound intervals in $midi', ({ midi, interval, names }) => {
    expect(readNotes(midi)).toEqual({ kind: 'interval', interval, names })
  })

  it.each([
    { intervals: [0, 4, 7], symbol: 'C' },
    { intervals: [0, 3, 7], symbol: 'Cm' },
    { intervals: [0, 3, 6], symbol: 'Cdim' },
    { intervals: [0, 4, 8], symbol: 'Caug' },
    { intervals: [0, 2, 7], symbol: 'Csus2' },
    { intervals: [0, 5, 7], symbol: 'Csus4' },
    { intervals: [0, 4, 7, 9], symbol: 'C6' },
    { intervals: [0, 3, 7, 9], symbol: 'Cm6' },
    { intervals: [0, 4, 7, 10], symbol: 'C7' },
    { intervals: [0, 4, 7, 11], symbol: 'Cmaj7' },
    { intervals: [0, 3, 7, 10], symbol: 'Cm7' },
    { intervals: [0, 3, 7, 11], symbol: 'Cm(maj7)' },
    { intervals: [0, 3, 6, 10], symbol: 'Cm7♭5' },
    { intervals: [0, 3, 6, 9], symbol: 'Cdim7' },
    { intervals: [0, 5, 7, 10], symbol: 'C7sus4' },
    { intervals: [0, 4, 8, 10], symbol: 'C7♯5' },
    { intervals: [0, 2, 4, 7], symbol: 'Cadd9' },
    { intervals: [0, 2, 3, 7], symbol: 'Cm(add9)' },
    { intervals: [0, 2, 4, 7, 10], symbol: 'C9' },
    { intervals: [0, 2, 4, 7, 11], symbol: 'Cmaj9' },
    { intervals: [0, 2, 3, 7, 10], symbol: 'Cm9' },
    { intervals: [0, 2, 4, 7, 9], symbol: 'C6/9' },
  ])('recognizes $symbol in root position', ({ intervals, symbol }) => {
    expect(readNotes(intervals.map(interval => 60 + interval))).toEqual({ kind: 'chord', symbol })
  })

  it.each([
    { midi: [64, 67, 72], symbol: 'C/E' },
    { midi: [67, 72, 76], symbol: 'C/G' },
    { midi: [60, 64, 69], symbol: 'Am/C' },
    { midi: [60, 64, 67, 69], symbol: 'C6' },
    { midi: [69, 72, 76, 79], symbol: 'Am7' },
    { midi: [64, 67, 69, 72], symbol: 'Am7/E' },
    { midi: [67, 69, 72, 76], symbol: 'Am7/G' },
    { midi: [60, 63, 67, 69], symbol: 'Cm6' },
    { midi: [63, 67, 69, 72], symbol: 'Am7♭5/D♯' },
    { midi: [62, 67, 72], symbol: 'Csus2/D' },
    { midi: [55, 60, 62], symbol: 'Gsus4' },
    { midi: [64, 67, 70, 72, 74], symbol: 'C9/E' },
    { midi: [64, 68, 72], symbol: 'Eaug' },
    { midi: [68, 72, 76], symbol: 'A♭aug' },
    { midi: [63, 66, 69, 72], symbol: 'E♭dim7' },
    { midi: [66, 69, 72, 75], symbol: 'F♯dim7' },
    { midi: [69, 72, 75, 78], symbol: 'Adim7' },
  ])('reads the bass and ambiguous voicing $midi as $symbol', ({ midi, symbol }) => {
    expect(readNotes(midi)).toEqual({ kind: 'chord', symbol })
  })

  it.each([
    { midi: [60, 64, 70], symbol: 'C7' },
    { midi: [60, 64, 71], symbol: 'Cmaj7' },
    { midi: [60, 63, 70], symbol: 'Cm7' },
    { midi: [60, 62, 64, 70], symbol: 'C9' },
    { midi: [60, 62, 64, 71], symbol: 'Cmaj9' },
    { midi: [60, 62, 63, 70], symbol: 'Cm9' },
    { midi: [64, 70, 72], symbol: 'C7/E' },
    { midi: [64, 70, 72, 74], symbol: 'C9/E' },
  ])('recognizes $symbol without its fifth', ({ midi, symbol }) => {
    expect(readNotes(midi)).toEqual({ kind: 'chord', symbol })
  })

  it.each([
    { root: 60, major: 'C', minor: 'Cm' },
    { root: 61, major: 'D♭', minor: 'C♯m' },
    { root: 62, major: 'D', minor: 'Dm' },
    { root: 63, major: 'E♭', minor: 'E♭m' },
    { root: 64, major: 'E', minor: 'Em' },
    { root: 65, major: 'F', minor: 'Fm' },
    { root: 66, major: 'F♯', minor: 'F♯m' },
    { root: 67, major: 'G', minor: 'Gm' },
    { root: 68, major: 'A♭', minor: 'G♯m' },
    { root: 69, major: 'A', minor: 'Am' },
    { root: 70, major: 'B♭', minor: 'B♭m' },
    { root: 71, major: 'B', minor: 'Bm' },
  ])('spells major and minor roots at MIDI $root as $major and $minor', ({ root, major, minor }) => {
    expect(readNotes([root, root + 4, root + 7])).toEqual({ kind: 'chord', symbol: major })
    expect(readNotes([root, root + 3, root + 7])).toEqual({ kind: 'chord', symbol: minor })
  })

  it.each([
    { midi: [70, 74, 77, 80], symbol: 'B♭7' },
    { midi: [66, 69, 72, 76], symbol: 'F♯m7♭5' },
    { midi: [61, 64, 67], symbol: 'C♯dim' },
    { midi: [68, 71, 74, 77], symbol: 'G♯dim7' },
    { midi: [61, 65, 69, 71], symbol: 'D♭7♯5' },
    { midi: [68, 70, 72, 75], symbol: 'A♭add9' },
    { midi: [61, 63, 64, 68], symbol: 'C♯m(add9)' },
    { midi: [58, 63, 67, 74], symbol: 'E♭maj7/B♭' },
    { midi: [63, 68, 72], symbol: 'A♭/E♭' },
    { midi: [58, 61, 66], symbol: 'F♯/A♯' },
    { midi: [63, 68, 71], symbol: 'G♯m/D♯' },
    { midi: [66, 70, 75], symbol: 'E♭m/G♭' },
    { midi: [63, 67, 72], symbol: 'Cm/D♯' },
    { midi: [58, 60, 63, 66], symbol: 'Cm7♭5/A♯' },
  ])('uses the root family and root accidental to spell $symbol', ({ midi, symbol }) => {
    expect(readNotes(midi)).toEqual({ kind: 'chord', symbol })
  })

  it.each([
    { midi: [79, 60, 72, 64, 67, 64, 60], symbol: 'C' },
    { midi: [84, 71, 67, 60, 64, 71], symbol: 'Cmaj7' },
    { midi: [69, 72, 64, 76, 67, 79, 64], symbol: 'Am7/E' },
  ])('ignores order, repeated notes and octave doublings in $midi', ({ midi, symbol }) => {
    const notes = Object.freeze(midi)

    expect(readNotes(notes)).toEqual({ kind: 'chord', symbol })
  })

  it.each([
    { midi: [60, 61, 62] },
    { midi: [60, 64, 66] },
    { midi: [60, 61, 64, 67] },
    { midi: [60, 63, 71] },
    { midi: [60, 64, 65, 67, 70, 74] },
    { midi: [60, 61, 62, 63, 64, 65, 66, 67, 68, 69, 70, 71] },
  ])('leaves unsupported clusters unknown: $midi', ({ midi }) => {
    expect(readNotes(midi)).toEqual({ kind: 'unknown' })
  })
})
