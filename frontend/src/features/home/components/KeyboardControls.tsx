import { useRef, type KeyboardEvent, type PointerEvent } from 'react'
import { useI18n } from '../../../shared/i18n/I18nProvider'
import { noteName } from '../domain/chords'
import { isBlackKey, KEY_COUNT, keyCenterX, LOWEST_MIDI, WHITE_KEY_PITCH } from '../domain/keyboardLayout'
import type { MidiStatus } from '../hooks/useWebMidi'

const chip =
  'pointer-events-auto inline-flex h-9 items-center gap-2 rounded-full bg-paper/90 px-3.5 text-xs font-medium text-ink shadow-[0_10px_24px_-14px_rgb(32_32_29/0.55)] ring-1 ring-ink/10 backdrop-blur transition focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus'

/** The portrait close-up shows this much of the keyboard: about one octave. */
const VISIBLE_WIDTH = 0.2
const SPAN = 15 * WHITE_KEY_PITCH
const WHITE_KEYS = Array.from({ length: KEY_COUNT }, (_, key) => key).filter((key) => !isBlackKey(key))
const BLACK_KEYS = Array.from({ length: KEY_COUNT }, (_, key) => key).filter(isBlackKey)

type RangeProps = { pan: number; min: number; max: number; octave: number; onPan: (pan: number) => void }

/** A miniature of all 25 keys with the visible window on it, like a phone piano app's range strip. */
function KeyboardRange({ pan, min, max, octave, onPan }: RangeProps) {
  const { t } = useI18n()
  const strip = useRef<HTMLDivElement>(null)
  const clamp = (value: number) => Math.max(min, Math.min(max, value))
  const toX = (x: number) => ((x + SPAN / 2) / SPAN) * 100
  const fromClient = (clientX: number) => {
    const rect = strip.current?.getBoundingClientRect()
    return rect ? clamp(((clientX - rect.left) / rect.width) * SPAN - SPAN / 2) : pan
  }
  const visible = WHITE_KEYS.filter((key) => Math.abs(keyCenterX(key) - pan) < VISIBLE_WIDTH / 2)
  const first = noteName(LOWEST_MIDI + octave * 12 + (visible[0] ?? 0))
  const last = noteName(LOWEST_MIDI + octave * 12 + (visible[visible.length - 1] ?? 0))

  const onPointerDown = (event: PointerEvent<HTMLDivElement>) => {
    event.currentTarget.setPointerCapture(event.pointerId)
    onPan(fromClient(event.clientX))
  }
  const onPointerMove = (event: PointerEvent<HTMLDivElement>) => {
    if (event.currentTarget.hasPointerCapture(event.pointerId)) onPan(fromClient(event.clientX))
  }
  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const step = { ArrowLeft: -WHITE_KEY_PITCH, ArrowRight: WHITE_KEY_PITCH, Home: -SPAN, End: SPAN }[event.key]
    if (step === undefined) return
    event.preventDefault()
    onPan(clamp(pan + step))
  }

  return (
    <div
      aria-label={t('home.desk.keyboard.range')}
      aria-valuemax={max}
      aria-valuemin={min}
      aria-valuenow={pan}
      aria-valuetext={t('home.desk.keyboard.rangeValue', { from: first, to: last })}
      className="pointer-events-auto relative h-11 w-[min(17rem,calc(100vw-2rem))] touch-none rounded-xl bg-ink/85 p-1.5 shadow-[0_12px_28px_-16px_rgb(32_32_29/0.7)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus"
      onKeyDown={onKeyDown}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      ref={strip}
      role="slider"
      tabIndex={0}
    >
      <svg aria-hidden="true" className="h-full w-full" preserveAspectRatio="none" viewBox="0 0 100 30">
        {WHITE_KEYS.map((key, index) => (
          <rect fill="#f8f4eb" height="30" key={key} rx="0.8" width={100 / 15 - 0.7} x={(index * 100) / 15 + 0.35} y="0" />
        ))}
        {BLACK_KEYS.map((key) => (
          <rect fill="#2d2c29" height="18" key={key} rx="0.6" width="3.6" x={toX(keyCenterX(key)) - 1.8} y="0" />
        ))}
      </svg>
      <div
        aria-hidden="true"
        className="absolute inset-y-0.5 rounded-lg border-2 border-signal bg-signal/15"
        style={{ left: `${toX(pan - VISIBLE_WIDTH / 2)}%`, width: `${(VISIBLE_WIDTH / SPAN) * 100}%` }}
      />
    </div>
  )
}

type KeyboardControlsProps = {
  midi: { status: MidiStatus; inputs: ReadonlyArray<string>; connect: () => void }
  /** The portrait range strip; null in landscape, where every key is in view. */
  range: RangeProps | null
}

/** Controls that only make sense in the keyboard close-up: the portrait range strip and MIDI. */
export function KeyboardControls({ midi, range }: KeyboardControlsProps) {
  const { t } = useI18n()
  const status =
    midi.status === 'ready'
      ? midi.inputs.length > 0
        ? t('home.desk.keyboard.midiReady', { name: midi.inputs[0] })
        : t('home.desk.keyboard.midiWaiting')
      : midi.status === 'denied'
        ? t('home.desk.keyboard.midiDenied')
        : null

  return (
    <div className="pointer-events-none absolute inset-x-0 bottom-[calc(6.4rem+env(safe-area-inset-bottom))] z-20 flex flex-col items-center gap-2 px-4">
      {range ? <KeyboardRange {...range} /> : null}
      {midi.status === 'idle' || midi.status === 'pending' ? (
        <button className={chip} disabled={midi.status === 'pending'} onClick={midi.connect} type="button">
          <svg aria-hidden="true" className="h-4 w-4" fill="none" viewBox="0 0 24 24">
            <circle cx="12" cy="12" r="8.5" stroke="currentColor" strokeWidth="1.6" />
            {[
              [8, 11],
              [12, 8.5],
              [16, 11],
              [9.5, 14.5],
              [14.5, 14.5],
            ].map(([cx, cy]) => (
              <circle cx={cx} cy={cy} fill="currentColor" key={`${cx}-${cy}`} r="1.1" />
            ))}
          </svg>
          {t('home.desk.keyboard.connectMidi')}
        </button>
      ) : status ? (
        <p aria-live="polite" className={chip}>
          {status}
        </p>
      ) : null}
    </div>
  )
}
