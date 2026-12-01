import { useEffect, useMemo, useRef, useState } from 'react'
import { useFrame, useThree, type ThreeEvent } from '@react-three/fiber'
import { BackSide, LatheGeometry, MathUtils, Object3D, Plane, Raycaster, Vector2, Vector3, type Group, type MeshStandardMaterial, type SpotLight } from 'three'
import { useI18n } from '../../../../../shared/i18n/I18nProvider'
import type { Vec3 } from '../../../domain/framing'
import { useDesk } from '../../DeskContext'
import { palette } from '../../palette'
import { useDeskSound } from '../../sound'
import { useDeskStage } from '../../stage'
import { spotPenumbra } from '../../scene/softShadows'
import { A11yProxy, isTap, useHoverCursor } from '../interaction'
import { DeskMaterial } from '../../materials/DeskMaterial'

/**
 * An architect's lamp. The arm works in its own vertical plane, reaching along
 * local +x; the whole arm swivels on the base and the shade tilts at the wrist.
 */
const SHOULDER: Vec3 = [0, 0.036, 0]
const ELBOW: Vec3 = [-0.044, 0.292, 0]
const WRIST: Vec3 = [0.2, 0.342, 0]
const ROD_GAP = 0.0062

const SWIVEL_LIMIT = 1.0
const TILT = { initial: 0.42, min: 0.05, max: 1.15 }
/** The shade's opening sits this far below the wrist, along its axis. */
const SHADE_DROP = 0.034
/** Next to daylight a desk lamp is only a warm pool; at night it carries the room. */
const LIGHT = { intensity: { day: 0.28, dusk: 0.45, night: 0.75 }, angle: 0.74 }

/** The shadow camera starts 10 cm from the bulb and ends at the light's reach. */
const SHADOW = { near: 0.1, far: 2.4 }
/** Soft shadows from a bulb this wide. */
const SHADOW_PENUMBRA = spotPenumbra(0.034, SHADOW.near, SHADOW.far, LIGHT.angle)

/** Where the visitor left the lamp pointing, for the rest of the visit. */
const aim = { swivel: 0, tilt: TILT.initial }

function createBaseGeometry() {
  const profile = [
    [0, 0],
    [0.07, 0],
    [0.0712, 0.004],
    [0.0706, 0.014],
    [0.066, 0.0198],
    [0.052, 0.0232],
    [0.02, 0.025],
    [0, 0.025],
  ].map(([x, y]) => new Vector2(x, y))
  return new LatheGeometry(profile, 56)
}

function createShadeGeometry() {
  // Around the shade's axis (local +y up), the opening at the bottom. Listed bottom to top, so the faces point outward.
  const profile = [
    [0.0586, -0.045],
    [0.0578, -0.038],
    [0.0535, -0.02],
    [0.045, 0.002],
    [0.033, 0.019],
    [0.02, 0.0285],
    [0.011, 0.03],
  ].map(([x, y]) => new Vector2(x, y))
  return new LatheGeometry(profile, 48)
}

function Rods({ from, to }: { from: Vec3; to: Vec3 }) {
  const { position, angle, length } = useMemo(() => {
    const dx = to[0] - from[0]
    const dy = to[1] - from[1]
    return { position: [(from[0] + to[0]) / 2, (from[1] + to[1]) / 2, 0] as Vec3, angle: Math.atan2(dy, dx) - Math.PI / 2, length: Math.hypot(dx, dy) }
  }, [from, to])
  return (
    <group position={position} rotation={[0, 0, angle]}>
      {[-ROD_GAP, ROD_GAP].map((z) => (
        <mesh castShadow key={z} position={[0, 0, z]}>
          <cylinderGeometry args={[0.0034, 0.0034, length, 12]} />
          <DeskMaterial surface="paint" color={palette.charcoal} metalness={0.3} roughness={0.38} />
        </mesh>
      ))}
    </group>
  )
}

function Joint({ at, radius = 0.0105 }: { at: Vec3; radius?: number }) {
  return (
    <mesh castShadow position={at} rotation={[Math.PI / 2, 0, 0]}>
      <cylinderGeometry args={[radius, radius, ROD_GAP * 2 + 0.008, 24]} />
      <DeskMaterial surface="plastic" color={palette.terracotta} roughness={0.5} />
    </mesh>
  )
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
  const base = useMemo(createBaseGeometry, [])
  const shade = useMemo(createShadeGeometry, [])
  useEffect(
    () => () => {
      base.dispose()
      shade.dispose()
    },
    [base, shade],
  )

  const root = useRef<Group>(null)
  const arm = useRef<Group>(null)
  const head = useRef<Group>(null)
  const spot = useRef<SpotLight>(null)
  const bulb = useRef<MeshStandardMaterial>(null)
  const lining = useRef<MeshStandardMaterial>(null)
  const target = useMemo(() => new Object3D(), [])
  const level = useRef(lampOn ? 1 : 0)
  /** The lamp's strength for the time of day, eased like the room's light. */
  const power = useRef(LIGHT.intensity[time])
  const wasOn = useRef(lampOn)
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
    if (lampOn && !wasOn.current) switchedAt.current = now
    wasOn.current = lampOn
    // A warm filament takes a moment and flickers once; switching off is quicker.
    const goal = lampOn ? 1 : 0
    level.current = reducedMotion ? goal : MathUtils.damp(level.current, goal, lampOn ? 9 : 16, delta)
    const sinceOn = now - switchedAt.current
    const flicker = !reducedMotion && sinceOn > 0.06 && sinceOn < 0.13 ? 0.45 : 1
    const brightness = level.current * flicker

    if (arm.current) arm.current.rotation.y = MathUtils.damp(arm.current.rotation.y, aim.swivel, dragging ? 18 : 10, delta)
    if (head.current) head.current.rotation.z = MathUtils.damp(head.current.rotation.z, aim.tilt, dragging ? 18 : 10, delta)
    power.current = MathUtils.damp(power.current, LIGHT.intensity[time], 1.1, delta)
    if (spot.current) {
      spot.current.intensity = power.current * brightness
      // Dark, its shadow map needn't be drawn every frame, nor looked up.
      spot.current.shadow.autoUpdate = brightness > 0.001
      spot.current.shadow.intensity = brightness > 0.001 ? 1 : 0
    }
    if (bulb.current) bulb.current.emissiveIntensity = 7 * brightness
    if (lining.current) lining.current.emissiveIntensity = 0.5 * brightness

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
      <mesh castShadow geometry={base} receiveShadow>
        <DeskMaterial surface="paint" color={palette.charcoal} metalness={0.25} roughness={0.36} />
      </mesh>
      {/* The push switch at the front of the base. */}
      <mesh castShadow position={[0.012, 0.026, 0.043]}>
        <cylinderGeometry args={[0.0085, 0.0085, 0.006, 24]} />
        <DeskMaterial surface="plastic" color={palette.terracotta} roughness={0.45} />
      </mesh>
      <group ref={arm}>
        <mesh castShadow position={[0, 0.03, 0]}>
          <cylinderGeometry args={[0.012, 0.016, 0.014, 24]} />
          <DeskMaterial surface="paint" color={palette.charcoal} metalness={0.3} roughness={0.4} />
        </mesh>
        <Rods from={SHOULDER} to={ELBOW} />
        <Rods from={ELBOW} to={WRIST} />
        <Joint at={SHOULDER} />
        <Joint at={ELBOW} />
        <Joint at={WRIST} radius={0.0095} />
        <group position={WRIST} ref={head} rotation={[0, 0, TILT.initial]}>
          <group
            onPointerDown={onShadeDown}
            onPointerOut={() => setOverShade(false)}
            onPointerOver={() => setOverShade(true)}
            position={[0, -SHADE_DROP + 0.004, 0]}
          >
            <mesh castShadow position={[0, 0.034, 0]}>
              <cylinderGeometry args={[0.006, 0.008, 0.012, 16]} />
              <DeskMaterial surface="paint" color={palette.charcoal} metalness={0.3} roughness={0.4} />
            </mesh>
            <mesh castShadow geometry={shade}>
              <DeskMaterial surface="paint" color={palette.charcoal} metalness={0.25} roughness={0.34} />
            </mesh>
            <mesh geometry={shade}>
              <DeskMaterial surface="paint" color="#efe4d1" emissive="#ffcf94" emissiveIntensity={0} ref={lining} roughness={0.7} side={BackSide} />
            </mesh>
            <mesh position={[0, -0.006, 0]}>
              <sphereGeometry args={[0.017, 24, 16]} />
              <meshStandardMaterial color="#fff6e6" emissive="#ffd9a6" emissiveIntensity={0} ref={bulb} toneMapped={false} />
            </mesh>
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
