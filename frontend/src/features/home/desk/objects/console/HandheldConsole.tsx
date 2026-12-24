import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { useFrame, type ThreeEvent } from '@react-three/fiber'
import { Html, RoundedBox } from '@react-three/drei'
import {
  CanvasTexture,
  Euler,
  LinearMipmapLinearFilter,
  MathUtils,
  Matrix4,
  NearestFilter,
  Quaternion,
  SRGBColorSpace,
  Vector3,
  type Group,
  type MeshStandardMaterial,
  type PointLight,
} from 'three'
import { useI18n } from '../../../../../shared/i18n/I18nProvider'
import { workOnObject } from '../../../content/works'
import type { CameraShot } from '../../../domain/framing'
import { Handheld, type Button, type HandheldEvent } from '../../../game/handheld'
import { drawScreen } from '../../../game/screen'
import { MusicLoop, playSound, type GameSound } from '../../../game/sounds'
import { useDesk, useDeskLayout } from '../../DeskContext'
import { palette } from '../../palette'
import { useDeskSound } from '../../sound'
import { Sticker3D } from '../../sticker/Sticker3D'
import { deskObjectName } from '../interaction'
import { createCapLetters, createCartridgeLabel, createFacePrint, LABEL, PRINT } from './consoleArt'
import {
  BODY,
  BUTTONS,
  CARTRIDGE,
  CARTRIDGE_FACE_Y,
  CARTRIDGE_TOP,
  createCapGeometry,
  createSlabGeometry,
  FACE_Y,
  GLASS,
  HOLD_CENTER,
  LCD,
  START,
} from './consoleGeometry'
import { createLcdMaterial } from './lcdMaterial'
import { DeskMaterial } from '../../materials/DeskMaterial'
import { DiveTarget } from '../../departure/diveTarget'

const SCREEN = [128, 96] as const
/** On the desk the screen idles at a lower frame rate and a dimmer backlight. */
const IDLE_FPS = 20
const PRESS_DEPTH = 0.0012
/** Up: a little overshoot, so it settles in the hands with some weight. Down: none, so it never sinks into the mat. */
const LIFT = { frequency: 10, damping: { up: 0.72, down: 1 } }
const TILT = { frequency: 22, damping: 0.42 }
/** A held console catches some of the room's light; after dark that is what keeps its buttons readable. */
const FILL = { day: 0, dusk: 0.02, night: 0.05 } as const

/**
 * The screen's own light on what is around it: lost in daylight, a faint glow on the mat at night.
 * Set back, so its reflection falls on the screen, which has none, and not on the glass below it.
 */
const GLOW = { color: '#8cc4f0', intensity: 0.0042, range: 0.35, height: 0.085, back: -0.02 }

/** Computer keys, while the console is held. */
const KEYS: Readonly<Record<string, Button>> = { Space: 'a', ArrowUp: 'a', KeyW: 'a', ArrowDown: 'b', KeyS: 'b', Enter: 'start', KeyP: 'start' }

const SOUNDS: Partial<Record<HandheldEvent['kind'], GameSound>> = {
  boot: 'boot',
  start: 'start',
  pause: 'pause',
  resume: 'resume',
  jump: 'jump',
  coin: 'coin',
  treatAppear: 'treatAppear',
  hit: 'hit',
  smash: 'smash',
  bloom: 'bloom',
  down: 'down',
}

function soundFor(event: HandheldEvent): GameSound | undefined {
  if (event.kind === 'treat') return event.treat
  if (event.kind === 'result') return event.record ? 'record' : 'over'
  return SOUNDS[event.kind]
}

function localStorageOrNull() {
  try {
    return window.localStorage
  } catch {
    // Blocked site data: the best distance only lasts this visit.
    return null
  }
}

/**
 * One console for the whole visit: a run put down mid-game is still there after a trip to a work page,
 * and the boot plays once. Its events go to whichever console component is mounted.
 */
const listener: { current: (event: HandheldEvent) => void } = { current: () => {} }
let shared: Handheld | null = null
function sharedHandheld() {
  shared ??= new Handheld({ storage: localStorageOrNull(), onEvent: (event) => listener.current(event) })
  return shared
}

const noRaycast = () => {}
const ONE = new Vector3(1, 1, 1)
const UP = new Vector3(0, 1, 0)

/** The pose that holds the console upright in front of the shot's camera, its hold centre on the shot's target (world space). */
function heldPose(shot: CameraShot, position: Vector3, quaternion: Quaternion, basis: Matrix4) {
  const azimuth = MathUtils.degToRad(shot.azimuth)
  const elevation = MathUtils.degToRad(shot.elevation)
  const toCamera = new Vector3(Math.cos(elevation) * Math.sin(azimuth), Math.sin(elevation), Math.cos(elevation) * Math.cos(azimuth))
  const top = UP.clone().addScaledVector(toCamera, -toCamera.dot(UP)).normalize()
  // Local +y (the face) looks at the camera and local −z (the cartridge) points up the screen.
  basis.makeBasis(top.clone().cross(toCamera), toCamera, top.negate())
  quaternion.setFromRotationMatrix(basis)
  position.set(...shot.target).sub(new Vector3(0, HOLD_CENTER.y, HOLD_CENTER.z).applyQuaternion(quaternion))
}

type Spring = { value: number; velocity: number }

function stepSpring(spring: Spring, goal: number, frequency: number, damping: number, delta: number) {
  // Two half steps keep the stiff springs stable on slow frames.
  const step = Math.min(delta, 1 / 30) / 2
  for (let index = 0; index < 2; index += 1) {
    spring.velocity += (frequency * frequency * (goal - spring.value) - 2 * damping * frequency * spring.velocity) * step
    spring.value += spring.velocity * step
  }
}

function useScreen() {
  return useMemo(() => {
    const canvas = document.createElement('canvas')
    canvas.width = SCREEN[0]
    canvas.height = SCREEN[1]
    const context = canvas.getContext('2d')
    if (!context) throw new Error('2D canvas is unavailable')
    context.imageSmoothingEnabled = false
    const texture = new CanvasTexture(canvas)
    texture.colorSpace = SRGBColorSpace
    texture.magFilter = NearestFilter
    // Mipmaps keep the small idle screen from shimmering across the room.
    texture.minFilter = LinearMipmapLinearFilter
    return { context, texture, material: createLcdMaterial(texture, SCREEN) }
  }, [])
}

/** Pixel Gym's handheld: picked up to play, put back down when you leave. */
export function HandheldConsole() {
  const { t, locale } = useI18n()
  const { look, reducedMotion, time: timeOfDay } = useDesk()
  const layout = useDeskLayout()
  const sound = useDeskSound()
  const focused = look === 'console'
  const [announcement, setAnnouncement] = useState('')

  // Events arrive synchronously, inside the press that caused them: the start sound then unlocks audio on iOS.
  useLayoutEffect(() => {
    listener.current = (event) => {
      const effect = soundFor(event)
      if (effect) sound.play((synth) => playSound(synth, effect))
      if (event.kind === 'hit') navigator.vibrate?.(40)
      switch (event.kind) {
        case 'start':
          setAnnouncement(t('home.desk.console.start'))
          break
        case 'hit':
          if (event.lives > 0) setAnnouncement(t('home.desk.console.hit', { lives: event.lives }))
          break
        case 'treat':
          setAnnouncement(t(event.treat === 'iceCream' ? 'home.desk.console.iceCream' : 'home.desk.console.sausage'))
          break
        case 'pause':
          setAnnouncement(t('home.desk.console.paused'))
          break
        case 'result':
          setAnnouncement(t(event.record ? 'home.desk.console.record' : 'home.desk.console.result', { meters: event.meters, best: event.best }))
          break
      }
    }
  })
  useEffect(
    () => () => {
      listener.current = () => {}
    },
    [],
  )
  const handheld = sharedHandheld()
  const music = useMemo(() => new MusicLoop(), [])
  const musicPlaying = useRef(false)
  const gamepad = useRef(new Map<string, boolean>())

  const holder = useRef<Group>(null)
  const caps = useRef<Partial<Record<Button, Group | null>>>({})
  const led = useRef<MeshStandardMaterial>(null)
  const fill = useRef<PointLight>(null)
  const fillLevel = useRef<number>(FILL[timeOfDay])
  const lift = useRef<Spring>({ value: 0, velocity: 0 })
  const tilt = useRef({ x: { value: 0, velocity: 0 }, z: { value: 0, velocity: 0 } })
  /** Every source holding a button: pointer ids, key codes, gamepad buttons. `cap` is false for taps on the screen. */
  const pressed = useRef(new Map<string, { button: Button; cap: boolean }>())
  const idleClock = useRef(0)

  const screen = useScreen()
  const body = useMemo(() => createSlabGeometry(BODY.width, BODY.length, BODY.thickness, BODY.corner, BODY.round, 16), [])
  const glass = useMemo(() => createSlabGeometry(GLASS.width, GLASS.length, 0.0012, GLASS.corner, 0.0004, 8), [])
  const capGeometry = useMemo(() => ({ a: createCapGeometry(BUTTONS.a.radius), b: createCapGeometry(BUTTONS.b.radius) }), [])
  const print = useMemo(createFacePrint, [])
  const label = useMemo(createCartridgeLabel, [])
  const letters = useMemo(() => {
    const base = createCapLetters()
    const a = base.clone()
    a.repeat.set(0.5, 1)
    const b = base.clone()
    b.repeat.set(0.5, 1)
    b.offset.set(0.5, 0)
    return { base, a, b }
  }, [])

  useEffect(
    () => () => {
      for (const geometry of [body, glass, capGeometry.a, capGeometry.b]) geometry.dispose()
      for (const texture of [screen.texture, print, label, letters.base, letters.a, letters.b]) texture.dispose()
      screen.material.dispose()
    },
    [body, glass, capGeometry, print, label, letters, screen],
  )

  const pose = useMemo(
    () => ({ basis: new Matrix4(), world: new Matrix4(), inverse: new Matrix4(), held: new Vector3(), heldRotation: new Quaternion(), position: new Vector3(), rotation: new Quaternion(), euler: new Euler(), sway: new Quaternion(), scale: new Vector3() }),
    [],
  )

  const press = (source: string, button: Button, cap: boolean) => {
    pressed.current.set(source, { button, cap })
    handheld.press(source, button)
    if (!cap) return
    sound.play((synth) => synth.keyClick())
    // A thumb pushes that side of the console away a little.
    tilt.current.x.velocity += 0.22
    if (button !== 'start') tilt.current.z.velocity += button === 'a' ? -0.3 : 0.3
  }
  const release = (source: string) => {
    pressed.current.delete(source)
    handheld.release(source)
  }

  useEffect(() => {
    if (!focused) {
      handheld.putDown()
      return
    }
    handheld.pickUp()
    setAnnouncement(t(handheld.mode === 'paused' ? 'home.desk.console.paused' : 'home.desk.console.title'))
    // Only picking up or putting down runs this, not a language change.
  }, [focused, handheld])

  // Computer keys, while held. Held keys repeat; only the first press counts, but every repeat must not scroll the page.
  useEffect(() => {
    if (!focused) return
    const onDown = (event: KeyboardEvent) => {
      const button = KEYS[event.code]
      if (!button || event.metaKey || event.ctrlKey || event.altKey) return
      // Keys aimed at a focused control or an open dialog (the sticker book) belong to them.
      const target = event.target instanceof Element ? event.target : null
      if (target?.closest('button:not(:disabled), a, input, textarea, select, dialog[open]')) return
      event.preventDefault()
      if (!event.repeat) press(`key:${event.code}`, button, true)
    }
    const onUp = (event: KeyboardEvent) => {
      if (KEYS[event.code]) release(`key:${event.code}`)
    }
    window.addEventListener('keydown', onDown)
    window.addEventListener('keyup', onUp)
    return () => {
      window.removeEventListener('keydown', onDown)
      window.removeEventListener('keyup', onUp)
      pressed.current.clear()
      gamepad.current.clear()
    }
  }, [focused, handheld])

  // Leaving the page or the window lets go of everything and pauses a run.
  useEffect(() => {
    const stop = () => {
      pressed.current.clear()
      gamepad.current.clear()
      handheld.releaseAll()
      handheld.pause()
    }
    const onVisibility = () => {
      if (document.hidden) stop()
    }
    // So does opening the sticker book over it.
    const onFocusIn = (event: FocusEvent) => {
      if (event.target instanceof Element && event.target.closest('dialog[open]')) stop()
    }
    window.addEventListener('blur', stop)
    document.addEventListener('visibilitychange', onVisibility)
    document.addEventListener('focusin', onFocusIn)
    return () => {
      window.removeEventListener('blur', stop)
      document.removeEventListener('visibilitychange', onVisibility)
      document.removeEventListener('focusin', onFocusIn)
    }
  }, [handheld])

  /** Standard-mapping gamepads: A or d-pad up jumps, B, d-pad down or the stick ducks, START pauses. */
  const pollGamepads = () => {
    const pads = navigator.getGamepads?.() ?? []
    // A pad that drops out (asleep, flat battery) lets go of whatever it held.
    for (const [source, down] of gamepad.current) {
      if (down && !pads[Number(source.split(':')[1])]) {
        gamepad.current.set(source, false)
        release(source)
      }
    }
    for (const pad of pads) {
      if (!pad) continue
      const states: Array<[Button, boolean]> = [
        ['a', Boolean(pad.buttons[0]?.pressed || pad.buttons[12]?.pressed)],
        ['b', Boolean(pad.buttons[1]?.pressed || pad.buttons[13]?.pressed || (pad.axes[1] ?? 0) > 0.6)],
        ['start', Boolean(pad.buttons[9]?.pressed)],
      ]
      for (const [button, down] of states) {
        const source = `pad:${pad.index}:${button}`
        if (down === (gamepad.current.get(source) ?? false)) continue
        gamepad.current.set(source, down)
        if (down) press(source, button, true)
        else release(source)
      }
    }
  }

  const onPress = (button: Button, cap: boolean) => (event: ThreeEvent<PointerEvent>) => {
    if (!focused) return
    event.stopPropagation()
    const pointerId = event.pointerId
    const source = `pointer:${pointerId}`
    press(source, button, cap)
    if (cap) navigator.vibrate?.(8)
    const end = (next: PointerEvent) => {
      if (next.pointerId !== pointerId) return
      release(source)
      window.removeEventListener('pointerup', end)
      window.removeEventListener('pointercancel', end)
    }
    window.addEventListener('pointerup', end)
    window.addEventListener('pointercancel', end)
  }

  useFrame(({ clock }, delta) => {
    const group = holder.current
    if (!group?.parent) return

    // Lift: 0 lying on the desk, 1 held up in front of the camera.
    const spring = lift.current
    const goal = focused ? 1 : 0
    if (reducedMotion) {
      spring.value = goal
      spring.velocity = 0
    } else {
      const wasMoving = spring.value > 0
      stepSpring(spring, goal, LIFT.frequency, focused ? LIFT.damping.up : LIFT.damping.down, delta)
      // Critically damped, it only creeps toward 0, so settle once it is within a hair of the desk.
      if (!focused && spring.value < 0.002) {
        if (wasMoving) sound.play((synth) => synth.keyClick())
        spring.value = 0
        spring.velocity = 0
      }
    }
    const p = spring.value

    if (p > 0) {
      group.parent.updateWorldMatrix(true, false)
      heldPose(layout.closeUps.console, pose.held, pose.heldRotation, pose.basis)
      pose.world.compose(pose.held, pose.heldRotation, ONE).premultiply(pose.inverse.copy(group.parent.matrixWorld).invert())
      pose.world.decompose(pose.held, pose.heldRotation, pose.scale)

      // Lift first, then swing toward the camera: a quadratic Bézier through a point above the desk.
      const u = 1 - p
      const controlY = pose.held.y * 0.85 + 0.02
      pose.position.set(p * p * pose.held.x + 2 * u * p * 0.2 * pose.held.x, 2 * u * p * controlY + p * p * pose.held.y, p * p * pose.held.z + 2 * u * p * 0.2 * pose.held.z)
      pose.rotation.identity().slerp(pose.heldRotation, MathUtils.smoothstep(p, 0, 0.8))
    } else {
      pose.position.set(0, 0, 0)
      pose.rotation.identity()
    }

    // In the hands: a slow sway and the nudge of each press.
    for (const axis of [tilt.current.x, tilt.current.z]) stepSpring(axis, 0, TILT.frequency, TILT.damping, delta)
    const hold = reducedMotion ? 0 : MathUtils.smoothstep(p, 0.85, 1)
    const time = clock.elapsedTime
    pose.sway.setFromEuler(
      pose.euler.set(
        hold * (0.006 * Math.sin(time * 0.7) + tilt.current.x.value),
        hold * 0.004 * Math.sin(time * 0.53 + 1.3),
        hold * (0.005 * Math.sin(time * 0.61 + 0.4) + tilt.current.z.value),
      ),
    )
    group.position.copy(pose.position)
    group.position.y += hold * 0.0008 * Math.sin(time * 0.9)
    group.quaternion.copy(pose.rotation).multiply(pose.sway)

    for (const button of ['a', 'b', 'start'] as const) {
      const cap = caps.current[button]
      if (!cap) continue
      let down = false
      for (const press of pressed.current.values()) if (press.cap && press.button === button) down = true
      cap.position.y = MathUtils.damp(cap.position.y, down ? -PRESS_DEPTH : 0, down ? 70 : 34, delta)
    }

    screen.material.uniforms.backlight.value = 0.55 + 0.45 * MathUtils.clamp(p, 0, 1)
    if (led.current) led.current.emissiveIntensity = 0.5 + 1.1 * MathUtils.clamp(p, 0, 1)
    // Eased like the room's light, which it makes up for.
    fillLevel.current = reducedMotion ? FILL[timeOfDay] : MathUtils.damp(fillLevel.current, FILL[timeOfDay], 1.1, delta)
    if (fill.current) fill.current.intensity = fillLevel.current * MathUtils.clamp(p, 0, 1)

    if (focused) pollGamepads()
    handheld.update(delta)
    const playing = handheld.music
    if (playing !== 'off') {
      sound.play((synth) => music.pump(synth, playing === 'bright'))
    } else if (musicPlaying.current) {
      music.stop()
      sound.play((synth) => synth.silenceChip('music'))
    }
    musicPlaying.current = playing !== 'off'

    idleClock.current += delta
    if (p > 0 || idleClock.current >= 1 / IDLE_FPS) {
      idleClock.current = 0
      drawScreen(screen.context, handheld, locale, time)
      screen.texture.needsUpdate = true
    }
  })

  const capTop = FACE_Y - 0.0013

  return (
    // Named for the sticky note: stuck on the console, it goes along when the console is picked up.
    <group name={deskObjectName('console:held')} ref={holder}>
      {/* Above and to the left, so the glass does not mirror it. Always present: a changing light count recompiles shaders. */}
      <pointLight color="#ffdcb4" decay={2} distance={0.6} intensity={0} position={[-0.08, 0.17, -0.15]} ref={fill} />
      <pointLight color={GLOW.color} decay={2} distance={GLOW.range} intensity={GLOW.intensity} position={[0, FACE_Y + GLOW.height, LCD.z + GLOW.back]} />
      <mesh castShadow geometry={body} receiveShadow>
        <DeskMaterial surface="plastic" color={palette.cream} roughness={0.46} />
      </mesh>

      <mesh geometry={glass} position={[0, FACE_Y - 0.0004, GLASS.z]} raycast={noRaycast} receiveShadow>
        <DeskMaterial surface="gloss" color="#1c1c1a" roughness={0.14} />
      </mesh>
      <DiveTarget position={[0, FACE_Y + 0.0009, LCD.z]} size={[LCD.width, LCD.length]} work={workOnObject('console').id} />
      <mesh material={screen.material} onPointerDown={onPress('a', false)} position={[0, FACE_Y + 0.0009, LCD.z]} rotation={[-Math.PI / 2, 0, 0]}>
        <planeGeometry args={[LCD.width, LCD.length]} />
      </mesh>
      <mesh position={[-0.0295, FACE_Y + 0.0009, -0.0088]} raycast={noRaycast}>
        <cylinderGeometry args={[0.0011, 0.0011, 0.0004, 16]} />
        <meshStandardMaterial color="#29402c" emissive="#7fe08f" emissiveIntensity={0.5} ref={led} toneMapped={false} />
      </mesh>
      <mesh position={[(PRINT.left + PRINT.right) / 2, FACE_Y + 0.001, (PRINT.back + PRINT.front) / 2]} raycast={noRaycast} rotation={[-Math.PI / 2, 0, 0]}>
        <planeGeometry args={[PRINT.right - PRINT.left, PRINT.front - PRINT.back]} />
        <meshStandardMaterial map={print} polygonOffset polygonOffsetFactor={-2} roughness={0.5} transparent />
      </mesh>

      {(['b', 'a'] as const).map((button) => {
        const { x, z, radius } = BUTTONS[button]
        return (
          <group key={button} position={[x, 0, z]}>
            {/* The gap around the cap. */}
            <mesh position={[0, FACE_Y + 0.0002, 0]} raycast={noRaycast} rotation={[-Math.PI / 2, 0, 0]}>
              <ringGeometry args={[radius + 0.0002, radius + 0.0011, 40]} />
              <DeskMaterial surface="plastic" color="#26231f" roughness={0.9} />
            </mesh>
            <group
              onPointerDown={onPress(button, true)}
              ref={(group) => {
                caps.current[button] = group
              }}
            >
              <mesh castShadow geometry={capGeometry[button]} position={[0, capTop, 0]}>
                <DeskMaterial surface="gloss" color={button === 'a' ? palette.terracotta : palette.charcoal} roughness={button === 'a' ? 0.42 : 0.38} />
              </mesh>
              <mesh position={[0, capTop + 0.00346, 0]} raycast={noRaycast} rotation={[-Math.PI / 2, 0, 0]}>
                <planeGeometry args={[radius * 1.1, radius * 1.1]} />
                <meshStandardMaterial map={letters[button]} polygonOffset polygonOffsetFactor={-2} roughness={0.5} transparent />
              </mesh>
              {/* A thumb-sized target, bigger than the cap. */}
              <mesh position={[0, FACE_Y + 0.002, 0]}>
                <cylinderGeometry args={[radius + 0.0045, radius + 0.0045, 0.004, 24]} />
                <meshBasicMaterial colorWrite={false} depthWrite={false} />
              </mesh>
            </group>
          </group>
        )
      })}

      <group
        onPointerDown={onPress('start', true)}
        position={[START.x, 0, START.z]}
        ref={(group) => {
          caps.current.start = group
        }}
      >
        <RoundedBox args={[START.width, 0.003, START.length]} castShadow position={[0, FACE_Y + 0.0003, 0]} radius={0.0014} smoothness={3}>
          <DeskMaterial surface="plastic" color={palette.creamDeep} roughness={0.55} />
        </RoundedBox>
      </group>

      <group position={[0, CARTRIDGE_FACE_Y - CARTRIDGE.thickness, CARTRIDGE_TOP + (CARTRIDGE.out + CARTRIDGE.inside) / 2]}>
        <RoundedBox args={[CARTRIDGE.width, CARTRIDGE.thickness, CARTRIDGE.out + CARTRIDGE.inside]} castShadow position={[0, CARTRIDGE.thickness / 2, 0]} radius={0.0024} receiveShadow smoothness={3}>
          <DeskMaterial surface="plastic" color={palette.cartridge} roughness={0.58} />
        </RoundedBox>
        {[-0.0045, -0.0015, 0.0015].map((offset) => (
          <mesh key={offset} position={[0, CARTRIDGE.thickness + 0.0002, -(CARTRIDGE.out + CARTRIDGE.inside) / 2 + 0.006 + offset]} raycast={noRaycast}>
            <boxGeometry args={[CARTRIDGE.width - 0.012, 0.0005, 0.0009]} />
            <DeskMaterial surface="plastic" color="#4c4a45" roughness={0.6} />
          </mesh>
        ))}
      </group>
      <mesh position={[0, CARTRIDGE_FACE_Y + 0.0002, CARTRIDGE_TOP + 0.0035 + LABEL.length / 2]} raycast={noRaycast} receiveShadow rotation={[-Math.PI / 2, 0, 0]}>
        <planeGeometry args={[LABEL.width, LABEL.length]} />
        <meshStandardMaterial map={label} polygonOffset polygonOffsetFactor={-2} roughness={0.72} transparent />
      </mesh>
      <Sticker3D position={[0.011, CARTRIDGE_FACE_Y + 0.0004, CARTRIDGE_TOP + 0.0225]} spin={-0.16} work={workOnObject('console')} />

      {/* Always mounted (a drei Html root); it only speaks while the console is held. */}
      <Html position={[0, FACE_Y, LCD.z]} style={{ pointerEvents: 'none' }}>
        <p aria-live="polite" className="sr-only">
          {focused ? announcement : ''}
        </p>
      </Html>
    </group>
  )
}

