import { useEffect, useMemo, useRef, useSyncExternalStore } from 'react'
import { useFrame, useThree, type ThreeEvent } from '@react-three/fiber'
import { RoundedBox } from '@react-three/drei'
import { CanvasTexture, ExtrudeGeometry, LinearFilter, MathUtils, Matrix4, NearestFilter, Ray, Raycaster, Shape, SRGBColorSpace, Vector2, type Group, type Mesh, type MeshStandardMaterial } from 'three'
import { useI18n } from '../../../../../shared/i18n/I18nProvider'
import type { TranslationKey } from '../../../../../shared/i18n/resources'
import { workOnObject } from '../../../content/works'
import { noteName, readNotes, type Reading } from '../../../domain/chords'
import { BLACK_KEY, computerKeyIndex, isBlackKey, KEY_COUNT, keyAt, keyCenterX, WHITE_KEY } from '../../../domain/keyboardLayout'
import { useDesk } from '../../DeskContext'
import { palette } from '../../palette'
import { Sticker3D } from '../../sticker/Sticker3D'
import { A11yProxy } from '../interaction'
import { PAD_CHORDS, VOICES, type Announcement, type Instrument } from './instrument'
import { drawOled, OLED, type OledScreen } from './oledArt'
import { createPanelPrint, PANEL, type PanelLayout } from './panelArt'
import { DeskMaterial } from '../../materials/DeskMaterial'
import { DiveTarget } from '../../departure/diveTarget'

const BODY = { width: 0.47, height: 0.036, depth: 0.16 } as const
const TOP = BODY.height
/** Every control on the panel sits on this line. */
const ROW_Z = -0.046
const WHITE_TOP = 0.044
const BLACK_HEIGHT = 0.0105
const BLACK_TOP = 0.0406 + BLACK_HEIGHT
const KEY_PIVOT_Y = 0.039
const PRESS_ANGLE = 0.06
const POINTER_VELOCITY = 0.78

const layout: PanelLayout = {
  wheel: -0.207,
  pads: PAD_CHORDS.map((chord, index) => ({ x: -0.18 + index * 0.025, label: chord.name })),
  knobs: [
    { x: 0.052, label: 'VOICE' },
    { x: 0.088, label: 'REVERB' },
  ],
  octave: [0.128, 0.15],
  labelZ: -0.0258,
  rowZ: ROW_Z,
}
const OLED_X = -0.052
const OLED_SIZE = [0.056, (0.056 * OLED.height) / OLED.width] as const

const POPUP_MS = 1400

const intervalKeys: Record<Extract<Reading, { kind: 'interval' }>['interval'], TranslationKey> = {
  minorSecond: 'home.desk.oled.interval.minorSecond',
  majorSecond: 'home.desk.oled.interval.majorSecond',
  minorThird: 'home.desk.oled.interval.minorThird',
  majorThird: 'home.desk.oled.interval.majorThird',
  perfectFourth: 'home.desk.oled.interval.perfectFourth',
  tritone: 'home.desk.oled.interval.tritone',
  perfectFifth: 'home.desk.oled.interval.perfectFifth',
  minorSixth: 'home.desk.oled.interval.minorSixth',
  majorSixth: 'home.desk.oled.interval.majorSixth',
  minorSeventh: 'home.desk.oled.interval.minorSeventh',
  majorSeventh: 'home.desk.oled.interval.majorSeventh',
  octave: 'home.desk.oled.interval.octave',
}

const voiceKeys = {
  piano: 'home.desk.oled.voice.piano',
  electricPiano: 'home.desk.oled.voice.electricPiano',
  chip: 'home.desk.oled.voice.chip',
} as const satisfies Record<(typeof VOICES)[number], TranslationKey>

/** A black key: a tapered prism, narrower on top, with softened edges. */
function createBlackKeyGeometry() {
  const bottom = BLACK_KEY.width / 2
  const top = bottom - 0.0017
  const height = BLACK_HEIGHT
  const shape = new Shape()
  shape.moveTo(-bottom, 0)
  shape.lineTo(bottom, 0)
  shape.lineTo(top, height)
  shape.lineTo(-top, height)
  shape.closePath()
  const geometry = new ExtrudeGeometry(shape, { depth: BLACK_KEY.length - 0.0016, bevelEnabled: true, bevelSize: 0.0007, bevelThickness: 0.0008, bevelSegments: 2 })
  geometry.translate(0, 0, 0.0008)
  return geometry
}

/** Runs a vertical pointer drag outside three's event system, so it keeps going off the control. */
function dragVertically(event: ThreeEvent<PointerEvent>, onMove: (pixels: number) => void, onEnd: (moved: boolean) => void) {
  const startY = event.nativeEvent.clientY
  const pointerId = event.pointerId
  let moved = false
  const move = (next: PointerEvent) => {
    if (next.pointerId !== pointerId) return
    const pixels = startY - next.clientY
    moved ||= Math.abs(pixels) > 6
    if (moved) onMove(pixels)
  }
  const end = (next: PointerEvent) => {
    if (next.pointerId !== pointerId) return
    window.removeEventListener('pointermove', move)
    window.removeEventListener('pointerup', end)
    window.removeEventListener('pointercancel', end)
    onEnd(moved)
  }
  window.addEventListener('pointermove', move)
  window.addEventListener('pointerup', end)
  window.addEventListener('pointercancel', end)
}

function useOled(instrument: Instrument) {
  const { t } = useI18n()
  const { context, texture } = useMemo(() => {
    const element = document.createElement('canvas')
    element.width = OLED.width
    element.height = OLED.height
    const context2d = element.getContext('2d', { willReadFrequently: true })
    if (!context2d) throw new Error('2D canvas is unavailable')
    const map = new CanvasTexture(element)
    map.colorSpace = SRGBColorSpace
    map.magFilter = NearestFilter
    map.minFilter = LinearFilter
    map.generateMipmaps = false
    return { context: context2d, texture: map }
  }, [])
  useEffect(() => () => texture.dispose(), [texture])
  const shown = useRef('')
  const last = useRef<{ reading: Reading; notes: string } | null>(null)
  // Read on every change rather than every frame, so a tap shorter than a frame still shows.
  useEffect(
    () =>
      instrument.subscribe(() => {
        const held = [...instrument.held].sort((a, b) => a - b)
        const reading = readNotes(held)
        if (reading) last.current = { reading, notes: held.map(noteName).join(' ') }
      }),
    [instrument],
  )

  const popup = (value: Announcement): OledScreen => {
    switch (value.kind) {
      case 'voice':
        return { kind: 'popup', title: t('home.desk.oled.voice'), value: t(voiceKeys[value.voice]), meter: { value: VOICES.indexOf(value.voice) / 2, steps: 3 } }
      case 'reverb':
        return { kind: 'popup', title: t('home.desk.oled.reverb'), value: `${Math.round(value.amount * 100)}%`, meter: { value: value.amount } }
      case 'octave':
        return { kind: 'popup', title: t('home.desk.oled.octave'), value: value.octave > 0 ? `+${value.octave}` : String(value.octave), meter: { value: (value.octave + 2) / 4, steps: 5 } }
      case 'midi':
        return { kind: 'popup', title: 'MIDI', value: value.name }
    }
  }

  const readingScreen = (reading: Reading, notes: string, dim: boolean): OledScreen => {
    switch (reading.kind) {
      case 'chord':
        return { kind: 'chord', symbol: reading.symbol, notes, dim }
      case 'interval':
        return { kind: 'interval', name: t(intervalKeys[reading.interval]), notes: reading.names.join(' – '), dim }
      case 'note':
        return { kind: 'note', name: reading.name, frequency: `${reading.frequency.toFixed(1)} Hz`, dim }
      case 'unknown':
        return { kind: 'cluster', notes, dim }
    }
  }

  const update = (now: number) => {
    const announcement = instrument.announcement
    // After the last note is released, the reading stays on screen, dimmed.
    let screen: OledScreen
    if (announcement && now - announcement.at < POPUP_MS) screen = popup(announcement.value)
    else if (last.current) screen = readingScreen(last.current.reading, last.current.notes, instrument.held.length === 0)
    else screen = { kind: 'idle', message: t('home.desk.oled.idle'), cursor: Math.floor(now / 600) % 2 === 0 }

    const key = JSON.stringify(screen)
    if (key === shown.current) return
    shown.current = key
    drawOled(context, screen)
    texture.needsUpdate = true
  }

  return { texture, update }
}

type MidiKeyboardProps = { instrument: Instrument }

/** A 25-key controller: lit keys, chord pads, an OLED that names what you play, knobs and a pitch wheel. */
export function MidiKeyboard({ instrument }: MidiKeyboardProps) {
  const { t } = useI18n()
  const { look, reducedMotion } = useDesk()
  const focused = look === 'keyboard'
  const keys = useRef<Array<Group | null>>([])
  const keyMaterials = useRef<Array<MeshStandardMaterial | null>>([])
  const pads = useRef<Array<Mesh | null>>([])
  const padMaterials = useRef<Array<MeshStandardMaterial | null>>([])
  const knobs = useRef<Array<Group | null>>([])
  const wheel = useRef<Mesh>(null)
  const leds = useRef<Array<MeshStandardMaterial | null>>([])
  const keysGroup = useRef<Group>(null)
  /** Pointers that went down on the keys, and the key each one holds now. */
  const pointers = useRef(new Map<number, { key: number; midi: number } | null>())
  const lit = useRef(new Float32Array(KEY_COUNT))
  const get = useThree((state) => state.get)
  /** Set when the on-screen wheel is let go. A MIDI keyboard's own wheel is never sprung back from here. */
  const springBack = useRef(false)
  /** Computer keys held now, by `KeyboardEvent.code`, with the note each one plays. */
  const typedKeys = useRef(new Map<string, number>())
  /** Which pad each press holds. Pointers, digit keys and proxies each own their chord. */
  const padPresses = useRef(new Map<string, number>())
  const glintFrom = useRef<number | null>(null)

  const blackKey = useMemo(createBlackKeyGeometry, [])
  const print = useMemo(() => createPanelPrint(layout), [])
  const oled = useOled(instrument)
  useEffect(
    () => () => {
      blackKey.dispose()
      print.dispose()
    },
    [blackKey, print],
  )
  // Proxy labels name the current voice and reverb; notes alone do not re-render the keyboard.
  useSyncExternalStore(instrument.subscribe, () => `${instrument.voice}:${instrument.reverb}`)

  const pressKey = (source: string, key: number, velocity: number) => {
    instrument.noteOn(source, instrument.keyMidi(key), velocity)
    instrument.keyClick()
  }

  /**
   * Which key a ray points at. Black keys stand taller, so their tops are tested
   * first; everything else is resolved on the white keys' surface.
   */
  const keyAlong = useMemo(() => {
    const inverse = new Matrix4()
    const ray = new Ray()
    const along = (y: number) => {
      const distance = (y - ray.origin.y) / ray.direction.y
      return distance > 0 ? keyAt(ray.origin.x + ray.direction.x * distance, ray.origin.z + ray.direction.z * distance) : null
    }
    return (world: Ray): number | null => {
      const group = keysGroup.current
      if (!group) return null
      ray.copy(world).applyMatrix4(inverse.copy(group.matrixWorld).invert())
      const top = along(BLACK_TOP)
      return top !== null && isBlackKey(top) ? top : along(WHITE_TOP)
    }
  }, [])

  // Each pointer holds one key; sliding it across the keys plays a glissando.
  const movePointer = (pointerId: number, key: number | null) => {
    const held = pointers.current.get(pointerId)
    if (held === undefined || held?.key === key) return
    const source = `pointer:${pointerId}`
    if (held) instrument.noteOff(source, held.midi)
    if (key === null) {
      pointers.current.set(pointerId, null)
      return
    }
    pointers.current.set(pointerId, { key, midi: instrument.keyMidi(key) })
    pressKey(source, key, POINTER_VELOCITY)
  }

  // Moves and releases are followed on the window, so a finger can leave the keys and come back.
  useEffect(() => {
    const raycaster = new Raycaster()
    const ndc = new Vector2()
    const move = (event: PointerEvent) => {
      if (!pointers.current.has(event.pointerId)) return
      const { camera, gl } = get()
      const rect = gl.domElement.getBoundingClientRect()
      ndc.set(((event.clientX - rect.left) / rect.width) * 2 - 1, -((event.clientY - rect.top) / rect.height) * 2 + 1)
      raycaster.setFromCamera(ndc, camera)
      movePointer(event.pointerId, keyAlong(raycaster.ray))
    }
    const release = (event: PointerEvent) => {
      if (!pointers.current.has(event.pointerId)) return
      movePointer(event.pointerId, null)
      pointers.current.delete(event.pointerId)
    }
    // A button released in another window never reaches us.
    const blur = () => {
      for (const pointerId of [...pointers.current.keys()]) {
        movePointer(pointerId, null)
        pointers.current.delete(pointerId)
      }
    }
    window.addEventListener('pointermove', move)
    window.addEventListener('pointerup', release)
    window.addEventListener('pointercancel', release)
    window.addEventListener('blur', blur)
    return () => {
      window.removeEventListener('pointermove', move)
      window.removeEventListener('pointerup', release)
      window.removeEventListener('pointercancel', release)
      window.removeEventListener('blur', blur)
    }
  })

  useEffect(() => {
    if (focused) return
    pointers.current.clear()
    instrument.releaseLocal()
  }, [focused, instrument])

  const playPad = (index: number, source: string) => {
    instrument.release(source)
    for (const midi of PAD_CHORDS[index].notes) instrument.noteOn(source, midi, 0.72)
    padPresses.current.set(source, index)
  }
  const releasePad = (source: string) => {
    padPresses.current.delete(source)
    instrument.release(source)
  }

  // Computer keys: the usual DAW layout, Z / X for octaves, 1–4 for the pads. Each key
  // is its own source, so two keys sounding the same pitch after an octave change stay apart.
  useEffect(() => {
    if (!focused) return
    const typed = typedKeys.current
    const onDown = (event: KeyboardEvent) => {
      if (event.repeat || event.metaKey || event.ctrlKey || event.altKey) return
      const key = computerKeyIndex(event.code)
      const pad = /^Digit([1-4])$/.exec(event.code)
      if (key !== null) {
        const midi = instrument.keyMidi(key)
        typed.set(event.code, midi)
        instrument.noteOn(`key:${event.code}`, midi, 0.8)
        instrument.keyClick()
      } else if (pad) {
        playPad(Number(pad[1]) - 1, `pad:${event.code}`)
      } else if (event.code === 'KeyZ' || event.code === 'KeyX') {
        instrument.shiftOctave(event.code === 'KeyZ' ? -1 : 1)
      } else {
        return
      }
      event.preventDefault()
    }
    const onUp = (event: KeyboardEvent) => {
      if (typed.delete(event.code)) instrument.release(`key:${event.code}`)
      else if (/^Digit[1-4]$/.test(event.code)) releasePad(`pad:${event.code}`)
    }
    const onBlur = () => {
      for (const code of typed.keys()) instrument.release(`key:${code}`)
      typed.clear()
      for (const source of [...padPresses.current.keys()]) if (source.startsWith('pad:Digit')) releasePad(source)
    }
    window.addEventListener('keydown', onDown)
    window.addEventListener('keyup', onUp)
    window.addEventListener('blur', onBlur)
    return () => {
      window.removeEventListener('keydown', onDown)
      window.removeEventListener('keyup', onUp)
      window.removeEventListener('blur', onBlur)
      onBlur()
    }
  }, [focused, instrument])

  const onPadDown = (index: number) => (event: ThreeEvent<PointerEvent>) => {
    if (!focused) return
    event.stopPropagation()
    const pointerId = event.pointerId
    const source = `pad:pointer:${pointerId}`
    playPad(index, source)
    const end = (next: PointerEvent) => {
      if (next.pointerId !== pointerId) return
      releasePad(source)
      window.removeEventListener('pointerup', end)
      window.removeEventListener('pointercancel', end)
    }
    window.addEventListener('pointerup', end)
    window.addEventListener('pointercancel', end)
  }

  const cycleVoice = () => instrument.setVoice(VOICES[(VOICES.indexOf(instrument.voice) + 1) % VOICES.length])
  const cycleReverb = () => instrument.setReverb(instrument.reverb >= 0.99 ? 0 : Math.min(1, Math.round((instrument.reverb + 0.25) * 4) / 4))

  const onKnobDown = (index: number) => (event: ThreeEvent<PointerEvent>) => {
    if (!focused) return
    event.stopPropagation()
    if (index === 0) {
      const start = VOICES.indexOf(instrument.voice)
      dragVertically(
        event,
        (pixels) => {
          const next = Math.max(0, Math.min(VOICES.length - 1, start + Math.round(pixels / 28)))
          if (VOICES[next] !== instrument.voice) instrument.setVoice(VOICES[next])
        },
        (moved) => {
          if (!moved) cycleVoice()
        },
      )
    } else {
      const start = instrument.reverb
      dragVertically(
        event,
        (pixels) => instrument.setReverb(start + pixels / 160),
        (moved) => {
          if (!moved) cycleReverb()
        },
      )
    }
  }

  const onWheelDown = (event: ThreeEvent<PointerEvent>) => {
    if (!focused) return
    event.stopPropagation()
    springBack.current = false
    dragVertically(
      event,
      (pixels) => instrument.setBend(Math.max(-2, Math.min(2, (pixels / 70) * 2))),
      () => {
        springBack.current = true
      },
    )
  }

  const onOctave = (step: -1 | 1) => (event: ThreeEvent<PointerEvent>) => {
    if (!focused) return
    event.stopPropagation()
    instrument.shiftOctave(step)
  }

  useFrame((_, delta) => {
    const now = performance.now()
    oled.update(now)

    // The wheel springs back to centre once let go.
    if (springBack.current) {
      const next = reducedMotion ? 0 : MathUtils.damp(instrument.bend, 0, 14, delta)
      const centred = Math.abs(next) < 0.01
      instrument.setBend(centred ? 0 : next)
      if (centred) springBack.current = false
    }
    if (wheel.current) wheel.current.rotation.x = -instrument.bend * 0.32

    const sounding = new Set(instrument.held)
    const typed = new Set(typedKeys.current.values())
    const touched = new Set<number>()
    for (const held of pointers.current.values()) if (held) touched.add(held.key)
    const glint = glintFrom.current === null ? null : now / 1000 - glintFrom.current
    for (let key = 0; key < KEY_COUNT; key += 1) {
      const midi = instrument.keyMidi(key)
      const down = touched.has(key) || typed.has(midi) || instrument.isHeldBy('midi', midi)
      const group = keys.current[key]
      if (group) group.rotation.x = MathUtils.damp(group.rotation.x, down ? PRESS_ANGLE * (isBlackKey(key) ? 0.75 : 1) : 0, down ? 40 : 22, delta)
      lit.current[key] = MathUtils.damp(lit.current[key], sounding.has(midi) ? (isBlackKey(key) ? 0.32 : 0.55) : 0, 18, delta)
      const material = keyMaterials.current[key]
      // On hover, a glint runs once along the keys.
      const sweep = glint === null ? 0 : Math.exp(-(((glint * 34 - key) / 2.4) ** 2)) * 0.45
      if (material) material.emissiveIntensity = lit.current[key] + sweep
    }
    if (glint !== null && glint > 1.4) glintFrom.current = null

    const pressedPads = new Set(padPresses.current.values())
    PAD_CHORDS.forEach((_, index) => {
      const on = pressedPads.has(index)
      const pad = pads.current[index]
      if (pad) pad.position.y = MathUtils.damp(pad.position.y, TOP + (on ? 0.0018 : 0.003), 30, delta)
      const material = padMaterials.current[index]
      if (material) material.emissiveIntensity = MathUtils.damp(material.emissiveIntensity, on ? 1.4 : 0.06, 16, delta)
    })
    const knobValues = [VOICES.indexOf(instrument.voice) / 2, instrument.reverb]
    knobs.current.forEach((knob, index) => {
      if (knob) knob.rotation.y = MathUtils.damp(knob.rotation.y, (0.5 - knobValues[index]) * Math.PI * 1.5, 18, delta)
    })
    leds.current.forEach((led, index) => {
      if (!led) return
      const lit = index === 0 ? instrument.octave < 0 : instrument.octave > 0
      led.emissiveIntensity = MathUtils.damp(led.emissiveIntensity, lit ? 2.2 + Math.abs(instrument.octave) : 0, 12, delta)
    })
  })

  const whiteKeys = Array.from({ length: KEY_COUNT }, (_, index) => index)
  // Stable keys: a proxy whose label changes (the voice it names) must keep keyboard focus.
  const proxy = (id: string, label: string, x: number, onActivate: () => void) => (
    <A11yProxy key={id} label={label} onActivate={onActivate} position={[x, TOP + 0.01, ROW_Z]} tabbable={focused} />
  )

  return (
    <group>
      <RoundedBox args={[BODY.width, BODY.height, BODY.depth]} castShadow position={[0, BODY.height / 2, 0]} radius={0.012} receiveShadow smoothness={4}>
        <DeskMaterial surface="plastic" color={palette.cream} roughness={0.5} />
      </RoundedBox>
      <mesh position={[0, 0.0352, 0.0355]} receiveShadow>
        <boxGeometry args={[0.436, 0.002, 0.088]} />
        <DeskMaterial surface="plastic" color={palette.charcoal} roughness={0.85} />
      </mesh>
      {/* The felt strip behind the keys. */}
      <mesh position={[0, 0.0375, WHITE_KEY.backZ - 0.0022]}>
        <boxGeometry args={[0.432, 0.0036, 0.0036]} />
        <DeskMaterial surface="foam" color={palette.terracottaDeep} roughness={1} />
      </mesh>

      <group
        onPointerDown={(event) => {
          if (!focused) return
          event.stopPropagation()
          pointers.current.set(event.pointerId, null)
          movePointer(event.pointerId, keyAlong(event.ray))
        }}
        onPointerOver={() => {
          if (look === null && !reducedMotion && glintFrom.current === null) glintFrom.current = performance.now() / 1000
        }}
        ref={keysGroup}
      >
        {whiteKeys.map((key) => {
          const black = isBlackKey(key)
          const length = black ? BLACK_KEY.length : WHITE_KEY.length
          const backZ = black ? BLACK_KEY.backZ : WHITE_KEY.backZ
          return (
            <group
              key={key}
              position={[keyCenterX(key), KEY_PIVOT_Y, backZ]}
              ref={(group) => {
                keys.current[key] = group
              }}
            >
              {black ? (
                <mesh castShadow geometry={blackKey} position={[0, 0.0016, 0]} receiveShadow>
                  <DeskMaterial surface="gloss"
                    color={palette.charcoal}
                    emissive="#ff7a45"
                    emissiveIntensity={0}
                    ref={(material) => {
                      keyMaterials.current[key] = material
                    }}
                    roughness={0.36}
                  />
                </mesh>
              ) : (
                <RoundedBox args={[WHITE_KEY.width, 0.01, length]} castShadow position={[0, 0, length / 2]} radius={0.0016} receiveShadow smoothness={2}>
                  <DeskMaterial surface="gloss"
                    color={palette.keyWhite}
                    emissive="#ff9a6b"
                    emissiveIntensity={0}
                    ref={(material) => {
                      keyMaterials.current[key] = material
                    }}
                    roughness={0.42}
                  />
                </RoundedBox>
              )}
            </group>
          )
        })}
        {/* One invisible surface over the key bed keeps hits steady while keys tilt. */}
        <mesh position={[0, WHITE_TOP + 0.0001, WHITE_KEY.backZ + WHITE_KEY.length / 2]} rotation={[-Math.PI / 2, 0, 0]}>
          <planeGeometry args={[0.43, WHITE_KEY.length]} />
          <meshBasicMaterial colorWrite={false} depthWrite={false} />
        </mesh>
      </group>

      <mesh position={[0, TOP + 0.0001, (PANEL.back + PANEL.front) / 2]} rotation={[-Math.PI / 2, 0, 0]}>
        <planeGeometry args={[PANEL.right - PANEL.left, PANEL.front - PANEL.back]} />
        <meshStandardMaterial map={print} polygonOffset polygonOffsetFactor={-2} roughness={0.6} transparent />
      </mesh>

      {/* Pitch wheel, half sunk into its slot. */}
      <mesh position={[layout.wheel, TOP + 0.0002, ROW_Z]}>
        <boxGeometry args={[0.017, 0.0008, 0.034]} />
        <DeskMaterial surface="plastic" color="#1d1c1a" roughness={0.9} />
      </mesh>
      <group onPointerDown={onWheelDown} position={[layout.wheel, TOP - 0.0072, ROW_Z]}>
        <mesh castShadow ref={wheel} rotation={[0, 0, Math.PI / 2]}>
          <cylinderGeometry args={[0.0142, 0.0142, 0.011, 36]} />
          <DeskMaterial surface="plastic" color={palette.charcoal} flatShading roughness={0.7} />
        </mesh>
      </group>

      {layout.pads.map((pad, index) => (
        <RoundedBox
          args={[0.021, 0.006, 0.021]}
          castShadow
          key={pad.label}
          onPointerDown={onPadDown(index)}
          position={[pad.x, TOP + 0.003, ROW_Z]}
          radius={0.0028}
          ref={(mesh) => {
            pads.current[index] = mesh
          }}
          smoothness={3}
        >
          <DeskMaterial surface="foam"
            color={palette.terracotta}
            emissive="#ff8a55"
            emissiveIntensity={0.06}
            ref={(material) => {
              padMaterials.current[index] = material
            }}
            roughness={0.78}
          />
        </RoundedBox>
      ))}

      <RoundedBox args={[OLED_SIZE[0] + 0.006, 0.0024, OLED_SIZE[1] + 0.006]} position={[OLED_X, TOP + 0.0005, ROW_Z]} radius={0.0011} smoothness={2}>
        <DeskMaterial surface="gloss" color="#121312" roughness={0.3} />
      </RoundedBox>
      <DiveTarget position={[OLED_X, TOP + 0.0018, ROW_Z]} size={OLED_SIZE} work={workOnObject('keyboard').id} />
      <mesh position={[OLED_X, TOP + 0.0018, ROW_Z]} rotation={[-Math.PI / 2, 0, 0]}>
        <planeGeometry args={OLED_SIZE} />
        <meshStandardMaterial color="#000" emissive="#ffffff" emissiveIntensity={2.4} emissiveMap={oled.texture} roughness={0.18} toneMapped={false} />
      </mesh>

      {layout.knobs.map((knob, index) => (
        <group key={knob.label} onPointerDown={onKnobDown(index)} position={[knob.x, TOP, ROW_Z]}>
          <mesh castShadow position={[0, 0.0012, 0]}>
            <cylinderGeometry args={[0.0104, 0.0108, 0.0024, 36]} />
            <DeskMaterial surface="plastic" color={palette.charcoal} roughness={0.6} />
          </mesh>
          <group
            ref={(group) => {
              knobs.current[index] = group
            }}
          >
            <mesh castShadow position={[0, 0.0088, 0]}>
              <cylinderGeometry args={[0.0084, 0.009, 0.0128, 28]} />
              <DeskMaterial surface="plastic" color={palette.terracotta} flatShading roughness={0.55} />
            </mesh>
            <mesh position={[0, 0.01525, 0]}>
              <cylinderGeometry args={[0.0074, 0.0084, 0.0006, 28]} />
              <DeskMaterial surface="plastic" color="#e07a54" roughness={0.45} />
            </mesh>
            <mesh position={[0, 0.0157, -0.0042]}>
              <boxGeometry args={[0.0013, 0.0004, 0.0058]} />
              <DeskMaterial surface="plastic" color={palette.keyWhite} roughness={0.5} />
            </mesh>
          </group>
        </group>
      ))}

      {layout.octave.map((x, index) => (
        <group key={x}>
          <RoundedBox args={[0.0145, 0.0042, 0.0095]} castShadow onPointerDown={onOctave(index === 0 ? -1 : 1)} position={[x, TOP + 0.0018, ROW_Z]} radius={0.0018} smoothness={2}>
            <DeskMaterial surface="plastic" color={palette.creamDeep} roughness={0.62} />
          </RoundedBox>
          <mesh position={[x, TOP + 0.0004, ROW_Z - 0.0105]}>
            <cylinderGeometry args={[0.0013, 0.0013, 0.0008, 16]} />
            <meshStandardMaterial
              color="#4a2a20"
              emissive="#ff6a3a"
              emissiveIntensity={0}
              ref={(material) => {
                leds.current[index] = material
              }}
              toneMapped={false}
            />
          </mesh>
        </group>
      ))}

      <Sticker3D position={[0.003, TOP + 0.0002, -0.044]} spin={-0.18} work={workOnObject('keyboard')} />

      {/* Always mounted (each is a drei Html root); only usable in the close-up. */}
      {proxy('voice', t('home.desk.keyboard.voiceButton', { voice: t(voiceKeys[instrument.voice]) }), layout.knobs[0].x, cycleVoice)}
      {proxy('reverb', t('home.desk.keyboard.reverbButton', { percent: Math.round(instrument.reverb * 100) }), layout.knobs[1].x, cycleReverb)}
      {proxy('octave-down', t('home.desk.keyboard.octaveDown'), layout.octave[0], () => instrument.shiftOctave(-1))}
      {proxy('octave-up', t('home.desk.keyboard.octaveUp'), layout.octave[1], () => instrument.shiftOctave(1))}
      {layout.pads.map((pad, index) =>
        proxy(`pad-${index}`, t('home.desk.keyboard.pad', { chord: pad.label }), pad.x, () => {
          const source = `pad:proxy:${index}`
          playPad(index, source)
          window.setTimeout(() => releasePad(source), 900)
        }),
      )}
    </group>
  )
}
