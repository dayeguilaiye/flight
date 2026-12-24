import { lazy, Suspense, useCallback, useEffect, useState } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import { useI18n } from '../../../shared/i18n/I18nProvider'
import { DeskOverlay } from '../components/DeskOverlay'
import { StickerBookDialog, StickerBookPage } from '../components/StickerBook'
import type { Work } from '../content/works'
import { departureTiming, type DepartureTiming } from '../domain/departure'
import { canUseWebGL } from '../desk/support'
import { hasTraveled, rememberTravel, returnTrip } from '../hooks/departureMemory'
import { useDeskNavigation } from '../hooks/useDeskNavigation'
import { useReducedMotion } from '../hooks/useReducedMotion'
import { useSoundPreference } from '../hooks/useSoundPreference'
import { useTimeOfDay } from '../hooks/useTimeOfDay'
import '../home.css'

const DeskCanvas = lazy(() => import('../desk/DeskCanvas'))

export function HomePage() {
  const { locale, t } = useI18n()
  const [webgl] = useState(canUseWebGL)

  useEffect(() => {
    document.title = t('home.documentTitle')
  }, [locale, t])

  return webgl ? <DeskHome /> : <StickerBookPage />
}

function DeskHome() {
  const { locale, t } = useI18n()
  const navigate = useNavigate()
  const { look, focus, exit } = useDeskNavigation()
  const reducedMotion = useReducedMotion()
  const { soundOn, toggleSound } = useSoundPreference()
  const { time, choice, choose } = useTimeOfDay()
  const [stickersOpen, setStickersOpen] = useState(false)
  const [ready, setReady] = useState(false)
  const location = useLocation()
  // A departure belongs to the history entry it started from: going back or
  // leaving the close-up during the animation cancels it.
  const [departure, setDeparture] = useState<{ work: Work; from: string; timing: DepartureTiming } | null>(null)
  const leaving = departure?.from === location.key ? departure.work : null
  const timing = departure?.timing ?? departureTiming(false, reducedMotion)
  const leave = useCallback(
    (work: Work) => setDeparture({ work, from: location.key, timing: departureTiming(!hasTraveled(), reducedMotion) }),
    [location.key, reducedMotion],
  )

  useEffect(() => {
    if (!look || stickersOpen || leaving) return
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') exit()
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [exit, leaving, look, stickersOpen])

  // A departure cancelled by going back stays cancelled: coming forward to that entry again must not resume it.
  useEffect(() => {
    setDeparture((current) => (current && current.from !== location.key ? null : current))
  }, [location.key])

  useEffect(() => {
    if (!leaving) return
    const timer = window.setTimeout(() => {
      rememberTravel()
      returnTrip.set(leaving.id)
      navigate(leaving.path, { viewTransition: true })
    }, timing.duration * 1000)
    return () => window.clearTimeout(timer)
  }, [leaving, navigate, timing.duration])

  const handleReady = useCallback(() => setReady(true), [])
  const openStickers = useCallback(() => setStickersOpen(true), [])

  return (
    <main className="fixed inset-0 overflow-hidden overscroll-none bg-[#cfc3b1] text-ink" lang={locale}>
      <Suspense fallback={null}>
        <DeskCanvas
          leaveDuration={timing.duration}
          leaving={leaving}
          look={look}
          onExit={exit}
          onFocus={focus}
          onLeave={leave}
          onOpenStickers={openStickers}
          onReady={handleReady}
          onToggleSound={toggleSound}
          reducedMotion={reducedMotion}
          soundOn={soundOn}
          time={time}
        />
      </Suspense>

      <div
        aria-hidden={ready}
        className={`desk-veil z-10 flex flex-col items-center justify-center gap-3 ${ready ? 'desk-veil-hidden' : ''}`}
        role="status"
      >
        <span className="font-display text-5xl tracking-[-0.03em] sm:text-6xl">{t('home.title')}</span>
        <span className="desk-loading text-sm text-ink/60">{t('home.desk.loading')}</span>
      </div>

      <DeskOverlay
        look={look}
        onBack={exit}
        onChooseTime={choose}
        onOpenStickers={openStickers}
        onToggleSound={toggleSound}
        soundOn={soundOn}
        time={time}
        timeChoice={choice}
      />

      {/* The cut to the work: the color of the screen or page the camera dives into. */}
      <div
        aria-hidden="true"
        className={`desk-veil z-30 ${leaving ? '' : 'desk-veil-hidden'}`}
        style={
          leaving
            ? { backgroundColor: leaving.surface, transitionDelay: `${timing.veilDelay}s`, transitionDuration: `${timing.veilDuration}s` }
            : { backgroundColor: departure?.work.surface, transitionDuration: '200ms' }
        }
      />

      {/* With reduced motion the camera cuts instead of flying; a short paper flash hides the cut. */}
      {reducedMotion ? <div aria-hidden="true" className="desk-flash z-30" key={look ?? 'overview'} /> : null}

      <StickerBookDialog onClose={() => setStickersOpen(false)} open={stickersOpen} />
    </main>
  )
}
