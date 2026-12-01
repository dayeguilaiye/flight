import { Suspense, useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react'
import { Canvas } from '@react-three/fiber'
import { PerformanceMonitor } from '@react-three/drei'
import { Vector3 } from 'three'
import { useI18n } from '../../../shared/i18n/I18nProvider'
import { KeyboardControls } from '../components/KeyboardControls'
import { layoutForAspect, layouts } from '../domain/layout'
import type { TimeOfDay } from '../domain/timeOfDay'
import { useTimeOfDay } from '../hooks/useTimeOfDay'
import { useWebMidi } from '../hooks/useWebMidi'
import { DeskContext, useDesk, useDeskLayout, type DeskState } from './DeskContext'
import { HandheldConsole } from './objects/console/HandheldConsole'
import { DeskCalendar } from './objects/calendar/DeskCalendar'
import { Headphones } from './objects/headphones/Headphones'
import { Mug } from './objects/mug/Mug'
import { StickyNote } from './objects/note/StickyNote'
import { Plant } from './objects/plant/Plant'
import { CuttingMat, StickerSheet } from './objects/stationery'
import { PaperPlane } from './objects/plane/PaperPlane'
import { Lamp } from './objects/lamp/Lamp'
import { FocusableObject, Toy } from './objects/interaction'
import { Instrument } from './objects/keyboard/instrument'
import { MidiKeyboard } from './objects/keyboard/MidiKeyboard'
import { Notebook } from './objects/notebook/Notebook'
import { CameraRig } from './scene/CameraRig'
import { Dust, useRaiseDust } from './scene/Dust'
import { Effects } from './scene/Effects'
import { Lighting } from './scene/Lighting'
import { Room } from './scene/Room'
import { DeskSoundContext, useDeskSoundEngine } from './sound'
import { createDeskStage, DeskStageContext } from './stage'
import { canvasPixelRatio, initialQualityTier, lowerTier, type QualityTier } from './support'

const qualitySettings: Record<QualityTier, { maxDpr: number; shadowMapSize: number }> = {
  high: { maxDpr: 2, shadowMapSize: 2048 },
  medium: { maxDpr: 1.75, shadowMapSize: 1024 },
  low: { maxDpr: 1, shadowMapSize: 512 },
}

const MONITOR_AFTER_MS = 4000
/**
 * Step down only below 40 fps, whatever the screen's refresh rate. drei's default holds a
 * 120 Hz screen to 60 fps, which dropped an M3 Pro to the medium tier a few seconds in.
 */
const monitorBounds = (): [number, number] => [40, Infinity]

export type DeskCanvasProps = Omit<DeskState, 'time' | 'quality' | 'keyboardPan' | 'lampOn' | 'blindsDown' | 'onToggleLamp' | 'onToggleBlinds'> & {
  /** Called once the scene, including its textures and fonts, is on screen. */
  onReady: () => void
}

/** The lamp and the blinds stay as the visitor left them while they look at a work and come back. */
const remembered: { lamp: { time: TimeOfDay; on: boolean } | null; blindsDown: boolean } = { lamp: null, blindsDown: false }

function DeskObjects({ instrument }: { instrument: Instrument }) {
  const { t } = useI18n()
  const { onOpenStickers } = useDesk()
  const { placements } = useDeskLayout()
  const raiseDust = useRaiseDust()

  return (
    <>
      <Toy id="mat" onTap={(event) => raiseDust(event.point)} placement={placements.mat}>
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
      <Toy id="lamp" placement={placements.lamp}>
        <Lamp />
      </Toy>
      <Toy id="mug" placement={placements.mug}>
        <Mug />
      </Toy>
      <Toy id="plant" placement={placements.plant}>
        <Plant />
      </Toy>
      <Toy id="calendar" placement={placements.calendar}>
        <DeskCalendar />
      </Toy>
      <PaperPlane />
      <Toy id="headphones" placement={placements.headphones}>
        <Headphones />
      </Toy>
      <StickyNote />
      <Toy action={{ label: t('home.desk.stickers'), onActivate: onOpenStickers }} id="stickerSheet" placement={placements.stickerSheet}>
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
/** The canvas fills the window. Browser zoom changes the device ratio and fires `resize` too. */
const usePixelRatio = (limit: number) =>
  useSyncExternalStore(subscribeResize, () => canvasPixelRatio(limit, window.devicePixelRatio, window.innerWidth * window.innerHeight))

export default function DeskCanvas({ onReady, ...handlers }: DeskCanvasProps) {
  const { t } = useI18n()
  const time = useTimeOfDay()
  const { soundOn } = handlers
  const stage = useMemo(createDeskStage, [])
  const [lampChoice, setLampChoice] = useState(remembered.lamp)
  const [blindsDown, setBlindsDown] = useState(remembered.blindsDown)
  // A choice only holds for the time of day it was made in: when night falls, the lamp comes on.
  const lampOn = lampChoice?.time === time ? lampChoice.on : time === 'night'
  const toggleLamp = useCallback(() => {
    const choice = { time, on: !lampOn }
    remembered.lamp = choice
    setLampChoice(choice)
  }, [lampOn, time])
  const toggleBlinds = useCallback(() => {
    remembered.blindsDown = !remembered.blindsDown
    setBlindsDown(remembered.blindsDown)
  }, [])
  const [tier, setTier] = useState(initialQualityTier)
  const [monitoring, setMonitoring] = useState(false)
  const focusPoint = useMemo(() => new Vector3(), [])
  const settings = qualitySettings[tier]
  const dpr = usePixelRatio(settings.maxDpr)

  const coarse = useMemo(() => window.matchMedia('(pointer: coarse)').matches, [])
  const sound = useDeskSoundEngine(soundOn, coarse ? 10 : 16)
  const instrument = useMemo(() => new Instrument(sound), [sound])
  const midi = useWebMidi(instrument.midi)
  const octave = useSyncExternalStore(instrument.subscribe, () => instrument.octave)

  const layoutId = useLayoutId()
  const panRange = layouts[layoutId].keyboardPan
  const [keyboardPan, setKeyboardPan] = useState(layouts.portrait.keyboardPan?.initial ?? 0)
  const desk: DeskState = { ...handlers, time, quality: tier, keyboardPan, lampOn, blindsDown, onToggleLamp: toggleLamp, onToggleBlinds: toggleBlinds }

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
        dpr={dpr}
        flat
        gl={{ antialias: false, powerPreference: 'high-performance', stencil: false }}
        onPointerMissed={() => {
          if (handlers.look) handlers.onExit()
        }}
        shadows
        style={{ touchAction: 'none' }}
      >
        <DeskContext.Provider value={desk}>
          <DeskStageContext.Provider value={stage}>
          <DeskSoundContext.Provider value={sound}>
            {/* Quality only ever steps down: stepping back up makes struggling devices oscillate. */}
            {monitoring ? <PerformanceMonitor bounds={monitorBounds} onDecline={() => setTier((current) => lowerTier(current))} /> : null}
            <CameraRig focusPoint={focusPoint} />
            <Lighting shadowMapSize={settings.shadowMapSize} />
            <Suspense fallback={null}>
              <Room />
              <Dust />
              <DeskObjects instrument={instrument} />
              <SceneReady onReady={handleReady} />
            </Suspense>
            <Effects focusPoint={focusPoint} tier={tier} />
          </DeskSoundContext.Provider>
          </DeskStageContext.Provider>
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
