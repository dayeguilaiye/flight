import { Suspense, useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react'
import { Canvas } from '@react-three/fiber'
import { PerformanceMonitor } from '@react-three/drei'
import { Vector3 } from 'three'
import { useI18n } from '../../../shared/i18n/I18nProvider'
import { KeyboardControls } from '../components/KeyboardControls'
import { layoutForAspect, layouts } from '../domain/layout'
import { useTimeOfDay } from '../hooks/useTimeOfDay'
import { useWebMidi } from '../hooks/useWebMidi'
import { DeskContext, useDesk, useDeskLayout, type DeskState } from './DeskContext'
import { HandheldConsole } from './objects/console/HandheldConsole'
import { CuttingMat, DeskCalendar, Headphones, Lamp, Mug, PaperPlane, Plant, StickerSheet, StickyNote } from './objects/greybox'
import { FocusableObject, Toy } from './objects/interaction'
import { Instrument } from './objects/keyboard/instrument'
import { MidiKeyboard } from './objects/keyboard/MidiKeyboard'
import { Notebook } from './objects/notebook/Notebook'
import { CameraRig } from './scene/CameraRig'
import { Effects } from './scene/Effects'
import { Lighting } from './scene/Lighting'
import { Room } from './scene/Room'
import { DeskSoundContext, useDeskSoundEngine } from './sound'
import { initialQualityTier, lowerTier, type QualityTier } from './support'

const qualitySettings: Record<QualityTier, { dpr: number | [number, number]; shadowMapSize: number }> = {
  high: { dpr: [1, 2], shadowMapSize: 2048 },
  medium: { dpr: [1, 1.75], shadowMapSize: 1024 },
  low: { dpr: 1, shadowMapSize: 512 },
}

const MONITOR_AFTER_MS = 4000

export type DeskCanvasProps = Omit<DeskState, 'time' | 'quality' | 'keyboardPan'> & {
  soundOn: boolean
  /** Called once the scene, including its textures and fonts, is on screen. */
  onReady: () => void
}

function DeskObjects({ instrument }: { instrument: Instrument }) {
  const { t } = useI18n()
  const { onOpenStickers } = useDesk()
  const { placements } = useDeskLayout()

  return (
    <>
      <Toy placement={placements.mat}>
        <CuttingMat />
      </Toy>
      <FocusableObject id="notebook" placement={placements.notebook} proxyAt={[-0.07, 0.03, 0]}>
        <Notebook />
      </FocusableObject>
      <FocusableObject id="keyboard" placement={placements.keyboard} proxyAt={[-0.06, 0.05, 0.03]}>
        <MidiKeyboard instrument={instrument} />
      </FocusableObject>
      <FocusableObject id="console" placement={placements.console} proxyAt={[0, 0.03, 0.01]}>
        <HandheldConsole />
      </FocusableObject>
      <Toy placement={placements.lamp}>
        <Lamp />
      </Toy>
      <Toy placement={placements.mug}>
        <Mug />
      </Toy>
      <Toy placement={placements.plant}>
        <Plant />
      </Toy>
      <Toy placement={placements.calendar}>
        <DeskCalendar />
      </Toy>
      <Toy placement={placements.plane}>
        <PaperPlane />
      </Toy>
      <Toy placement={placements.headphones}>
        <Headphones />
      </Toy>
      <Toy placement={placements.note}>
        <StickyNote />
      </Toy>
      <Toy action={{ label: t('home.desk.stickers'), onActivate: onOpenStickers }} placement={placements.stickerSheet}>
        <StickerSheet />
      </Toy>
    </>
  )
}

function SceneReady({ onReady }: { onReady: () => void }) {
  useEffect(() => onReady(), [onReady])
  return null
}

const subscribeResize = (onChange: () => void) => {
  window.addEventListener('resize', onChange)
  return () => window.removeEventListener('resize', onChange)
}
/** The same choice the scene makes from its canvas, for the DOM controls beside it. */
const useLayoutId = () => useSyncExternalStore(subscribeResize, () => layoutForAspect(window.innerWidth / window.innerHeight))

export default function DeskCanvas({ onReady, soundOn, ...handlers }: DeskCanvasProps) {
  const { t } = useI18n()
  const time = useTimeOfDay()
  const [tier, setTier] = useState(initialQualityTier)
  const [monitoring, setMonitoring] = useState(false)
  const focusPoint = useMemo(() => new Vector3(), [])
  const settings = qualitySettings[tier]

  const coarse = useMemo(() => window.matchMedia('(pointer: coarse)').matches, [])
  const sound = useDeskSoundEngine(soundOn, coarse ? 10 : 16)
  const instrument = useMemo(() => new Instrument(sound), [sound])
  const midi = useWebMidi(instrument.midi)
  const octave = useSyncExternalStore(instrument.subscribe, () => instrument.octave)

  const layoutId = useLayoutId()
  const panRange = layouts[layoutId].keyboardPan
  const [keyboardPan, setKeyboardPan] = useState(layouts.portrait.keyboardPan?.initial ?? 0)
  const desk: DeskState = { ...handlers, time, quality: tier, keyboardPan }

  // A newly connected MIDI keyboard says hello on the OLED.
  const announced = useRef(0)
  useEffect(() => {
    if (midi.inputs.length > announced.current) instrument.announceMidi(midi.inputs[midi.inputs.length - 1])
    announced.current = midi.inputs.length
  }, [instrument, midi.inputs])

  const [ready, setReady] = useState(false)
  const handleReady = useCallback(() => {
    onReady()
    setReady(true)
  }, [onReady])

  // Shader compilation makes the first seconds slow everywhere; judge the device after that.
  useEffect(() => {
    if (!ready) return
    const timer = window.setTimeout(() => setMonitoring(true), MONITOR_AFTER_MS)
    return () => window.clearTimeout(timer)
  }, [ready])

  return (
    <>
      <Canvas
        aria-label={t('home.desk.sceneLabel')}
        className="!absolute inset-0"
        dpr={settings.dpr}
        flat
        gl={{ antialias: false, powerPreference: 'high-performance', stencil: false }}
        onPointerMissed={() => {
          if (handlers.look) handlers.onExit()
        }}
        shadows
        style={{ touchAction: 'none' }}
      >
        <DeskContext.Provider value={desk}>
          <DeskSoundContext.Provider value={sound}>
            {/* Quality only ever steps down: stepping back up makes struggling devices oscillate. */}
            {monitoring ? <PerformanceMonitor onDecline={() => setTier((current) => lowerTier(current))} /> : null}
            <CameraRig focusPoint={focusPoint} />
            <Lighting shadowMapSize={settings.shadowMapSize} />
            <Suspense fallback={null}>
              <Room />
              <DeskObjects instrument={instrument} />
              <SceneReady onReady={handleReady} />
            </Suspense>
            <Effects focusPoint={focusPoint} tier={tier} />
          </DeskSoundContext.Provider>
        </DeskContext.Provider>
      </Canvas>
      {handlers.look === 'keyboard' && !handlers.leaving ? (
        <KeyboardControls
          midi={midi}
          range={panRange ? { pan: keyboardPan, min: panRange.min, max: panRange.max, octave, onPan: setKeyboardPan } : null}
        />
      ) : null}
    </>
  )
}
