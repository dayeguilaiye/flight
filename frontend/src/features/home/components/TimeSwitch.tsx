import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react'
import { useI18n } from '../../../shared/i18n/I18nProvider'
import type { TranslationKey } from '../../../shared/i18n/resources'
import { timesOfDay, type TimeChoice, type TimeOfDay } from '../domain/timeOfDay'
import { chip } from './chip'

const labels: Record<TimeChoice, TranslationKey> = {
  auto: 'home.desk.time.auto',
  day: 'home.desk.time.day',
  dusk: 'home.desk.time.dusk',
  night: 'home.desk.time.night',
}

const drawings: Record<TimeChoice, ReactNode> = {
  auto: (
    <>
      <circle cx="12" cy="12" fill="currentColor" opacity="0.18" r="8.5" />
      <circle cx="12" cy="12" r="8.5" stroke="currentColor" strokeWidth="1.6" />
      <path d="M12 7.4V12l3.1 1.9" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.6" />
    </>
  ),
  day: (
    <>
      <circle cx="12" cy="12" fill="currentColor" opacity="0.18" r="4.2" />
      <circle cx="12" cy="12" r="4.2" stroke="currentColor" strokeWidth="1.6" />
      <path
        d="M12 2.8v2.4M12 18.8v2.4M2.8 12h2.4M18.8 12h2.4M5.5 5.5l1.7 1.7M16.8 16.8l1.7 1.7M18.5 5.5l-1.7 1.7M7.2 16.8l-1.7 1.7"
        stroke="currentColor"
        strokeLinecap="round"
        strokeWidth="1.6"
      />
    </>
  ),
  dusk: (
    <>
      <path d="M7.2 15.5a4.8 4.8 0 0 1 9.6 0Z" fill="currentColor" opacity="0.18" />
      <path d="M7.2 15.5a4.8 4.8 0 0 1 9.6 0" stroke="currentColor" strokeLinecap="round" strokeWidth="1.6" />
      <path d="M3 15.5h18M7.5 19.2h9" stroke="currentColor" strokeLinecap="round" strokeWidth="1.6" />
      <path d="M12 5.6v2.2M5.6 9.2l1.6 1.6M18.4 9.2l-1.6 1.6" stroke="currentColor" strokeLinecap="round" strokeWidth="1.6" />
    </>
  ),
  night: (
    <path
      d="M19.6 14.3A8 8 0 0 1 9.7 4.4a8 8 0 1 0 9.9 9.9Z"
      fill="currentColor"
      fillOpacity="0.18"
      stroke="currentColor"
      strokeLinejoin="round"
      strokeWidth="1.6"
    />
  ),
}

function TimeIcon({ choice, className }: { choice: TimeChoice; className: string }) {
  return (
    <svg aria-hidden="true" className={className} fill="none" viewBox="0 0 24 24">
      {drawings[choice]}
    </svg>
  )
}

type TimeSwitchProps = {
  /** The light on the desk now; the chip shows it even while it follows the clock. */
  time: TimeOfDay
  choice: TimeChoice
  onChoose: (choice: TimeChoice) => void
}

export function TimeSwitch({ time, choice, onChoose }: TimeSwitchProps) {
  const { t } = useI18n()
  const [open, setOpen] = useState(false)
  const chipButton = useRef<HTMLButtonElement>(null)
  const pressedOption = useRef<HTMLButtonElement>(null)
  const name = t('home.desk.time', { choice: t(labels[choice]) })

  const close = useCallback(() => {
    setOpen(false)
    chipButton.current?.focus()
  }, [])

  useEffect(() => {
    if (!open) return
    pressedOption.current?.focus()
    // Captured on the window, ahead of the page's own Escape, which would leave the close-up as well.
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return
      event.stopPropagation()
      close()
    }
    window.addEventListener('keydown', onKeyDown, true)
    return () => window.removeEventListener('keydown', onKeyDown, true)
  }, [close, open])

  const option = (value: TimeChoice) => {
    const spelledOut = value === 'auto' ? t('home.desk.time.autoLong') : undefined
    const pressed = value === choice
    return (
      <button
        aria-label={spelledOut}
        aria-pressed={pressed}
        className={`flex min-h-12 w-14 flex-col items-center justify-center gap-1 rounded-xl py-1.5 text-xs font-medium leading-none transition focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-focus ${pressed ? 'bg-ink text-paper' : 'text-ink/70 hover:bg-ink/5 hover:text-ink'}`}
        key={value}
        onClick={() => {
          onChoose(value)
          close()
        }}
        ref={pressed ? pressedOption : undefined}
        title={spelledOut}
        type="button"
      >
        <TimeIcon choice={value} className="h-5 w-5" />
        {t(labels[value])}
      </button>
    )
  }

  return (
    <div
      // Its own layer, so that the backdrop also covers the neighbouring controls.
      className="relative z-10"
      onBlur={(event) => {
        // Tabbing on to something else leaves the popover too.
        if (event.relatedTarget && !event.currentTarget.contains(event.relatedTarget)) setOpen(false)
      }}
    >
      {/* Swallows the tap outside: on the canvas it would move the camera. It stays out of the blurred boxes, which would trap `fixed`. */}
      {open ? <div aria-hidden="true" className="fixed inset-0 -z-10" onClick={close} /> : null}
      <button
        aria-expanded={open}
        aria-label={name}
        className={chip}
        onClick={() => (open ? close() : setOpen(true))}
        ref={chipButton}
        type="button"
      >
        <TimeIcon choice={time} className="h-4 w-4" />
      </button>
      {open ? (
        <div
          aria-label={name}
          className="desk-popover absolute right-0 top-full mt-2 flex items-center rounded-2xl bg-paper/90 p-1 shadow-[0_10px_24px_-14px_rgb(32_32_29/0.55)] ring-1 ring-ink/10 backdrop-blur"
          role="group"
        >
          {option('auto')}
          <span aria-hidden="true" className="mx-1 h-8 w-px bg-ink/15" />
          {timesOfDay.map(option)}
        </div>
      ) : null}
    </div>
  )
}
