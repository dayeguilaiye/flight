import { useEffect, useMemo, useRef, useState } from 'react'
import { useFrame, useThree, type ThreeEvent } from '@react-three/fiber'
import { MathUtils, Object3D, Plane, Raycaster, Vector2, Vector3, type Group, type Mesh, type MeshStandardMaterial, type SpotLight } from 'three'
import { useI18n } from '../../../../../shared/i18n/I18nProvider'
import { useDesk, useDeskLayout } from '../../DeskContext'
import { palette } from '../../palette'
import { useDeskSound } from '../../sound'
import { useDeskStage } from '../../stage'
import { spotPenumbra } from '../../scene/softShadows'
import { A11yProxy, isTap, useHoverCursor } from '../interaction'
import { rememberSwitch, switchedWithRoom } from '../roomSwitch'
import { DeskMaterial } from '../../materials/DeskMaterial'
import { createKnobs, createRods, createSteelwork } from './arm'
import { BASE_TOP, createBase, createBezel, createButton, createFoot } from './base'
import { createBeamGeometry, createBeamMaterial } from './beam'
import { createBraid, createCord } from './cord'
import { SHADE_OFFSET, WRIST } from './dimensions'
import { createBulb, createHanger, createLining, createLiningGlow, createShell, createSocket, createVents } from './shade'

const SWIVEL_LIMIT = 1.0
const TILT = { initial: 0.42, min: 0.05, max: 1.15 }
/** Aiming measures the light's height from this far below the wrist. */
const SHADE_DROP = 0.034
/** Next to daylight a desk lamp is only a warm pool; at night it carries the room. */
const LIGHT = { intensity: { day: 0.28, dusk: 0.45, night: 0.75 }, angle: 0.74 }

/** The shadow camera starts 10 cm from the bulb and ends at the light's reach. */
const SHADOW = { near: 0.1, far: 2.4 }
/** Soft shadows from a bulb this wide. */
const SHADOW_PENUMBRA = spotPenumbra(0.034, SHADOW.near, SHADOW.far, LIGHT.angle)

/** Bright steel: springs, linkage plates and bolts. */
const STEEL = '#b4b6b8'

/** Where the visitor left the lamp pointing, for the rest of the visit. */
const aim = { swivel: 0, tilt: TILT.initial }

/** The room's light takes about three seconds from one time of day to the next, and the lamp keeps its pace. */
const ROOM_RATE = 1.1

/** The beam in the air under the shade: a mood at night, a hint at dusk, lost in daylight. */
const BEAM = { day: 0, dusk: 0.12, night: 0.42 }
/** The switch stands this much lower when it is in. */
const SWITCH_TRAVEL = 0.0022

/** Everything the lamp is built from that does not depend on where it stands. */
function createParts() {
  return {
    foot: createFoot(),
    base: createBase(),
    bezel: createBezel(),
    button: createButton(),
    rods: createRods(),
    steelwork: createSteelwork(),
    knobs: createKnobs(),
    hanger: createHanger(),
    shell: createShell(),
    vents: createVents(),
    lining: createLining(),
    liningGlow: createLiningGlow(),
    socket: createSocket(),
    bulb: createBulb(),
    beam: createBeamGeometry(),
    beamMaterial: createBeamMaterial(),
    ...createBraid(),
  }
}

const deskPlane = new Plane(new Vector3(0, 1, 0), 0)

/** Click to switch it on or off; drag the shade and the light follows the pointer across the desk. */
export function Lamp() {
  const { t } = useI18n()
  const { look, leaving, lampOn, reducedMotion, time, onToggleLamp } = useDesk()
  const sound = useDeskSound()
  const stage = useDeskStage()
  const { camera, gl } = useThree()
  const raycaster = useMemo(() => new Raycaster(), [])
  const { placements } = useDeskLayout()
  const parts = useMemo(createParts, [])
  useEffect(() => () => Object.values(parts).forEach((part) => part.dispose()), [parts])
  const { cord, sleeve } = useMemo(() => createCord(placements.lamp), [placements.lamp])
  useEffect(
    () => () => {
      cord.dispose()
      sleeve.dispose()
    },
    [cord, sleeve],
  )

  const root = useRef<Group>(null)
  const arm = useRef<Group>(null)
  const head = useRef<Group>(null)
  const spot = useRef<SpotLight>(null)
  const bulb = useRef<MeshStandardMaterial>(null)
  const lining = useRef<MeshStandardMaterial>(null)
  const vents = useRef<MeshStandardMaterial>(null)
  const button = useRef<Mesh>(null)
  const beam = useRef<Mesh>(null)
  const target = useMemo(() => new Object3D(), [])
  const level = useRef(lampOn ? 1 : 0)
  /** The lamp's strength for the time of day, eased like the room's light. */
  const power = useRef(LIGHT.intensity[time])
  const haze = useRef(BEAM[time])
  const lastSwitch = useMemo(() => rememberSwitch(lampOn, time), [])
  const switchedAt = useRef(-Infinity)
  const [overLamp, setOverLamp] = useState(false)
  const [overShade, setOverShade] = useState(false)
  const [dragging, setDragging] = useState(false)
  useHoverCursor(overLamp && look === null)
  useEffect(() => {
    if (!dragging && !(overShade && look === null)) return
    const cursor = dragging ? 'desk-grabbing' : 'desk-grab'
    document.body.classList.add(cursor)
    return () => document.body.classList.remove(cursor)
  }, [dragging, look, overShade])

  const toggle = () => {
    onToggleLamp()
    sound.play((synth) => synth.foley('switch'))
  }

  const scratch = useMemo(() => ({ pointer: new Vector2(), hit: new Vector3(), local: new Vector3(), bulb: new Vector3(), axis: new Vector3() }), [])
  /** Points the lamp at the spot on the desk under the pointer. */
  const aimAt = (clientX: number, clientY: number) => {
    const lamp = root.current
    if (!lamp) return
    const rect = gl.domElement.getBoundingClientRect()
    scratch.pointer.set(((clientX - rect.left) / rect.width) * 2 - 1, -((clientY - rect.top) / rect.height) * 2 + 1)
    raycaster.setFromCamera(scratch.pointer, camera)
    if (!raycaster.ray.intersectPlane(deskPlane, scratch.hit)) return
    lamp.updateWorldMatrix(true, false)
    const local = lamp.worldToLocal(scratch.local.copy(scratch.hit))
    aim.swivel = MathUtils.clamp(Math.atan2(-local.z, local.x), -SWIVEL_LIMIT, SWIVEL_LIMIT)
    const reach = Math.hypot(local.x, local.z) - WRIST[0]
    aim.tilt = MathUtils.clamp(Math.atan2(reach, WRIST[1] - SHADE_DROP), TILT.min, TILT.max)
  }

  const onShadeDown = (event: ThreeEvent<PointerEvent>) => {
    if (look) return
    event.stopPropagation()
    const pointerId = event.pointerId
    const start = { x: event.clientX, y: event.clientY }
    let moved = false
    const move = (next: PointerEvent) => {
      if (next.pointerId !== pointerId) return
      if (!moved && Math.hypot(next.clientX - start.x, next.clientY - start.y) < 6) return
      if (!moved) setDragging(true)
      moved = true
      aimAt(next.clientX, next.clientY)
    }
    // A tap without a drag reaches the lamp's click handler instead.
    const end = (next: PointerEvent) => {
      if (next.pointerId !== pointerId) return
      window.removeEventListener('pointermove', move)
      window.removeEventListener('pointerup', end)
      window.removeEventListener('pointercancel', end)
      setDragging(false)
    }
    window.addEventListener('pointermove', move)
    window.addEventListener('pointerup', end)
    window.addEventListener('pointercancel', end)
  }

  const onLampClick = (event: ThreeEvent<MouseEvent>) => {
    // In a close-up the click belongs to "tap outside to go back".
    if (look) return
    event.stopPropagation()
    // The end of a drag on the shade is not a switch.
    if (isTap(event)) toggle()
  }

  useFrame(({ clock }, delta) => {
    const now = clock.elapsedTime
    const justOn = lampOn && !lastSwitch.on
    const withRoom = switchedWithRoom(lastSwitch, lampOn, time)
    if (justOn && !withRoom) switchedAt.current = now
    // Under a hand, a warm filament takes a moment and flickers once; switching off is quicker.
    const goal = lampOn ? 1 : 0
    level.current = reducedMotion ? goal : MathUtils.damp(level.current, goal, withRoom ? ROOM_RATE : lampOn ? 9 : 16, delta)
    const sinceOn = now - switchedAt.current
    const flicker = !reducedMotion && sinceOn > 0.06 && sinceOn < 0.13 ? 0.45 : 1
    const brightness = level.current * flicker

    if (arm.current) arm.current.rotation.y = MathUtils.damp(arm.current.rotation.y, aim.swivel, dragging ? 18 : 10, delta)
    if (head.current) head.current.rotation.z = MathUtils.damp(head.current.rotation.z, aim.tilt, dragging ? 18 : 10, delta)
    power.current = reducedMotion ? LIGHT.intensity[time] : MathUtils.damp(power.current, LIGHT.intensity[time], ROOM_RATE, delta)
    if (spot.current) {
      spot.current.intensity = power.current * brightness
      // Dark, its shadow map needn't be drawn every frame, nor looked up.
      spot.current.shadow.autoUpdate = brightness > 0.001
      spot.current.shadow.intensity = brightness > 0.001 ? 1 : 0
    }
    if (bulb.current) bulb.current.emissiveIntensity = 7 * brightness
    if (lining.current) lining.current.emissiveIntensity = 1.6 * brightness
    if (vents.current) vents.current.emissiveIntensity = 0.32 * brightness
    if (button.current) button.current.position.y = -SWITCH_TRAVEL * level.current
    // In a close-up the camera may be inside the beam, where it would only veil the picture.
    const hazeGoal = look ? 0 : BEAM[time]
    haze.current = reducedMotion ? hazeGoal : MathUtils.damp(haze.current, hazeGoal, look ? 6 : ROOM_RATE, delta)
    parts.beamMaterial.uniforms.strength.value = haze.current * brightness
    if (beam.current) beam.current.visible = haze.current * brightness > 0.002

    const light = spot.current
    if (light) {
      light.getWorldPosition(stage.lamp.position)
      target.getWorldPosition(scratch.bulb)
      stage.lamp.direction.copy(scratch.bulb).sub(stage.lamp.position).normalize()
      stage.lamp.level = brightness
      stage.lamp.angle = LIGHT.angle
    }
  })

  return (
    <group
      onClick={onLampClick}
      onPointerOut={() => setOverLamp(false)}
      onPointerOver={(event) => {
        event.stopPropagation()
        setOverLamp(true)
      }}
      ref={root}
    >
      <mesh castShadow geometry={parts.foot}>
        <DeskMaterial surface="rubber" color="#1b1a18" roughness={0.85} />
      </mesh>
      <mesh castShadow geometry={parts.base} receiveShadow>
        {/* No surface detail: on this large, flat gloss its 8-bit normals show as patches in the window's reflection. */}
        <meshStandardMaterial color={palette.charcoal} metalness={0} roughness={0.11} />
      </mesh>
      {/* The push switch at the front of the base. */}
      <group position={[0.012, BASE_TOP, 0.043]}>
        <mesh geometry={parts.bezel} receiveShadow>
          <DeskMaterial surface="metal" color={STEEL} metalness={1} roughness={0.24} />
        </mesh>
        <mesh castShadow geometry={parts.button} receiveShadow ref={button}>
          <DeskMaterial surface="plastic" color={palette.terracotta} roughness={0.45} />
        </mesh>
      </group>
      <mesh castShadow geometry={sleeve} receiveShadow>
        <DeskMaterial surface="rubber" color="#1b1a18" roughness={0.75} />
      </mesh>
      {/* The desk under the cord keeps its taps. */}
      <mesh castShadow geometry={cord} raycast={() => {}} receiveShadow>
        <DeskMaterial surface="foam" bumpMap={parts.bumpMap} bumpScale={1.2} color={palette.terracottaDeep} map={parts.map} roughness={0.9} />
      </mesh>
      <group ref={arm}>
        <mesh castShadow geometry={parts.rods} receiveShadow>
          <DeskMaterial surface="paint" color={palette.charcoal} metalness={0.2} roughness={0.28} />
        </mesh>
        <mesh castShadow geometry={parts.steelwork} receiveShadow>
          <DeskMaterial surface="metal" color={STEEL} metalness={1} roughness={0.24} />
        </mesh>
        <mesh castShadow geometry={parts.knobs} receiveShadow>
          <DeskMaterial surface="plastic" color={palette.terracotta} roughness={0.45} />
        </mesh>
        <group position={WRIST} ref={head} rotation={[0, 0, TILT.initial]}>
          <group
            onPointerDown={onShadeDown}
            onPointerOut={() => setOverShade(false)}
            onPointerOver={() => setOverShade(true)}
            position={[0, -SHADE_OFFSET, 0]}
          >
            <mesh castShadow geometry={parts.hanger} receiveShadow>
              <DeskMaterial surface="metal" color={STEEL} metalness={1} roughness={0.24} />
            </mesh>
            <mesh castShadow geometry={parts.shell} receiveShadow>
              <DeskMaterial surface="gloss" color={palette.charcoal} metalness={0.1} roughness={0.2} />
            </mesh>
            <mesh geometry={parts.vents}>
              <meshStandardMaterial color="#0b0a09" emissive="#ff8a3c" emissiveIntensity={0} ref={vents} roughness={0.9} />
            </mesh>
            <mesh geometry={parts.lining} receiveShadow>
              <DeskMaterial surface="paint" color="#f3ecdf" emissive="#ffd9a4" emissiveIntensity={0} emissiveMap={parts.liningGlow} ref={lining} roughness={0.4} />
            </mesh>
            <mesh geometry={parts.socket} receiveShadow>
              <DeskMaterial surface="gloss" color="#e9e2d4" roughness={0.35} />
            </mesh>
            <mesh geometry={parts.bulb} receiveShadow>
              <meshStandardMaterial color="#ffffff" emissive="#ffd9a6" emissiveIntensity={0} ref={bulb} roughness={0.14} toneMapped={false} />
            </mesh>
            <mesh geometry={parts.beam} material={parts.beamMaterial} raycast={() => {}} ref={beam} renderOrder={2} />
            <spotLight
              angle={LIGHT.angle}
              castShadow
              color="#ffd6a0"
              decay={2}
              distance={SHADOW.far}
              intensity={0}
              penumbra={0.9}
              position={[0, -0.03, 0]}
              ref={spot}
              shadow-bias={-0.0004}
              // The bulb is only about 30 cm above the desk: three's default near plane (0.5 m) would clip everything it
              // lights out of its shadows. 10 cm still leaves out the lamp's own rods and shade, which would shade its pool.
              shadow-camera-near={SHADOW.near}
              shadow-mapSize={[1024, 1024]}
              shadow-radius={SHADOW_PENUMBRA}
              target={target}
            />
            <primitive object={target} position={[0, -1, 0]} />
          </group>
        </group>
      </group>
      <A11yProxy label={t(lampOn ? 'home.desk.lamp.off' : 'home.desk.lamp.on')} onActivate={toggle} position={[0, 0.04, 0]} tabbable={look === null && leaving === null} />
    </group>
  )
}
