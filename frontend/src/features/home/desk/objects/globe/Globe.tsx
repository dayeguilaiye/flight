import { useEffect, useLayoutEffect, useMemo, useRef, useState, type RefObject } from 'react'
import { useFrame, useThree, type ThreeEvent } from '@react-three/fiber'
import {
  DoubleSide,
  ExtrudeGeometry,
  LatheGeometry,
  MathUtils,
  Object3D,
  Quaternion,
  Shape,
  TubeGeometry,
  Vector2,
  Vector3,
  type Group,
  type InstancedMesh,
  type MeshStandardMaterial,
  type PerspectiveCamera,
  type PointLight,
} from 'three'
import { useI18n } from '../../../../../shared/i18n/I18nProvider'
import { journeys, type Journey } from '../../../content/journeys'
import { cameraPosition } from '../../../domain/framing'
import { coast, placeOnGlobe, radiusOnScreen, spinForDrag, spinToFace, turnToward, type Spin } from '../../../domain/globeSpin'
import { MAT_THICKNESS } from '../../../domain/layout'
import type { TimeOfDay } from '../../../domain/timeOfDay'
import { useDesk, useDeskLayout } from '../../DeskContext'
import { DeskMaterial } from '../../materials/DeskMaterial'
import { palette } from '../../palette'
import { useDeskSound } from '../../sound'
import { A11yProxy, isTap } from '../interaction'
import { rememberSwitch, switchedWithRoom } from '../roomSwitch'
import { BoardingPass } from './BoardingPass'
import { drawGlobeMap } from './mapArt'
import { createDartGeometry, RouteCurve } from './route'

/** A 13 cm globe. */
const RADIUS = 0.065
/** The brass half ring, just clear of the sphere. */
const RING = { inner: 0.0675, outer: 0.0732, thickness: 0.0024 } as const
/** The middle of the sphere, above the desk. */
const CENTER = 0.1035
const BASE_HEIGHT = 0.018

/** The axis leans as the Earth's does, away from the viewer and a little to the left. */
const LEAN = { tilt: MathUtils.degToRad(23.5), left: MathUtils.degToRad(52) } as const
const POLE = new Vector3(-Math.sin(LEAN.tilt) * Math.sin(LEAN.left), Math.cos(LEAN.tilt), -Math.sin(LEAN.tilt) * Math.cos(LEAN.left))
const AXIS = new Quaternion().setFromUnitVectors(new Vector3(0, 1, 0), POLE)
/** Turns the half ring, modeled on the +x side, to the side the axis leans to, so it passes under the sphere and over the base. */
const RING_YAW = Math.atan2(Math.cos(LEAN.left), -Math.sin(LEAN.left))

const brass = { color: '#c79a55', dark: '#5f4522' } as const
/** The crate's walnut. */
const WALNUT = '#6a4a34'

/** Lit from inside: how brightly the print glows, and the light it sheds. */
const GLOW = { color: '#ffdcaa', print: 3.3, pins: 0.5, light: 0.045, reach: 0.7 } as const

/** How far a route rises off the surface, and how high a pin's head stands. */
const ROUTE_RISE = 0.0034
const PIN = { height: 0.0092, head: 0.0024, lean: 0.38 } as const
/** Seconds: a tiny plane crosses, then waits at the destination. */
const HOP = { crossing: 3.2, rest: 2.6 } as const
const DART = 0.0042

/** The push it gets when the pointer comes over it, in radians per second. */
const NUDGE = 0.55
/** A pointer that paused this long before letting go does not throw the globe. */
const HELD_MS = 80
const MAX_SPEED = 14

/** The visitor's choice of light, kept for the visit; like the lamp's, it holds for the time of day it was made in. */
let lightChoice: { time: TimeOfDay; on: boolean } | null = null

const lathe = (profile: ReadonlyArray<readonly [number, number]>, segments: number) => new LatheGeometry(profile.map(([x, y]) => new Vector2(x, y)), segments)

/** Listed bottom to top, so the faces point outward: a foot with a rounded bead, a cove, a small collar. */
const createBaseGeometry = () =>
  lathe(
    [
      [0, 0],
      [0.0448, 0],
      [0.0457, 0.0005],
      [0.0462, 0.0016],
      [0.0463, 0.0032],
      [0.0459, 0.0046],
      [0.045, 0.0055],
      [0.0436, 0.006],
      [0.0434, 0.0068],
      [0.0396, 0.0075],
      [0.0358, 0.009],
      [0.0326, 0.0112],
      [0.0306, 0.0136],
      [0.0304, 0.0144],
      [0.0312, 0.015],
      [0.0314, 0.0161],
      [0.0308, 0.0171],
      [0.0294, 0.0178],
      [0.0275, BASE_HEIGHT],
      [0, BASE_HEIGHT],
    ],
    72,
  )

/** The brass stem, from a flange on the base up to the ring. */
const createStemGeometry = () =>
  lathe(
    [
      [0.0125, 0],
      [0.0128, 0.0008],
      [0.0122, 0.0016],
      [0.0085, 0.0022],
      [0.0056, 0.0038],
      [0.0044, 0.0062],
      [0.0044, 0.0085],
      [0.0058, 0.0098],
      [0.006, 0.0112],
      [0.0052, 0.0124],
      [0, 0.0128],
    ],
    40,
  )

/** A turned knob at each pole, along +y from the ring. */
const createFinialGeometry = () =>
  lathe(
    [
      [0.0042, 0],
      [0.0043, 0.001],
      [0.0034, 0.0016],
      [0.0018, 0.0022],
      [0.0017, 0.003],
      [0.0027, 0.0038],
      [0.0031, 0.005],
      [0.0027, 0.0062],
      [0.0014, 0.007],
      [0, 0.0072],
    ],
    28,
  )

/** The flat half ring from pole to pole, in its own xy plane on the +x side, its edges chamfered. */
function createRingGeometry() {
  const bevel = 0.0004
  const over = 0.06
  const [from, to] = [-Math.PI / 2 - over, Math.PI / 2 + over]
  const shape = new Shape()
  shape.absarc(0, 0, RING.outer - bevel, from, to, false)
  shape.absarc(0, 0, RING.inner + bevel, to, from, true)
  shape.closePath()
  const depth = RING.thickness - 2 * bevel
  const geometry = new ExtrudeGeometry(shape, { depth, bevelEnabled: true, bevelSize: bevel, bevelThickness: bevel, bevelSegments: 2, curveSegments: 96 })
  geometry.translate(0, 0, -depth / 2)
  return geometry
}

const TICK_DEGREES = Array.from({ length: 33 }, (_, index) => index * 5 - 80)

/** Degree marks cut into both faces of the ring: every 5°, longer every 10°. */
function RingTicks() {
  const mesh = useRef<InstancedMesh>(null)
  useLayoutEffect(() => {
    const instanced = mesh.current
    if (!instanced) return
    const dummy = new Object3D()
    TICK_DEGREES.forEach((degrees, index) => {
      const length = degrees % 10 === 0 ? 0.0024 : 0.0014
      const angle = MathUtils.degToRad(degrees)
      const radius = RING.inner + 0.0006 + length / 2
      dummy.position.set(Math.cos(angle) * radius, Math.sin(angle) * radius, 0)
      dummy.rotation.z = angle
      // Through the ring, so one box shows on both faces.
      dummy.scale.set(length, 0.00022, RING.thickness + 0.00006)
      dummy.updateMatrix()
      instanced.setMatrixAt(index, dummy.matrix)
    })
    instanced.instanceMatrix.needsUpdate = true
    instanced.computeBoundingSphere()
  }, [])
  return (
    <instancedMesh args={[undefined, undefined, TICK_DEGREES.length]} ref={mesh}>
      <boxGeometry args={[1, 1, 1]} />
      <DeskMaterial surface="metal" color={brass.dark} metalness={0.6} roughness={0.6} />
    </instancedMesh>
  )
}

const dartScratch = { ahead: new Vector3(), up: new Vector3() }

/** A pin at the destination, a stud at the origin, and between them the route with a tiny plane on it. */
function Route({ journey, flying, glow }: { journey: Journey; flying: boolean; glow: RefObject<number> }) {
  const { reducedMotion } = useDesk()
  const curve = useMemo(() => new RouteCurve(journey, RADIUS + 0.0002, ROUTE_RISE), [journey])
  const line = useMemo(() => new TubeGeometry(curve, 48, 0.00034, 8), [curve])
  const dart = useMemo(() => createDartGeometry(DART), [])
  useEffect(
    () => () => {
      line.dispose()
      dart.dispose()
    },
    [dart, line],
  )
  const { stud, studTurn, pin, pinTurn } = useMemo(() => {
    const up = new Vector3(0, 1, 0)
    const from = new Vector3(...placeOnGlobe(journey.from.at))
    const to = new Vector3(...placeOnGlobe(journey.to.at))
    // Pushed in at a slant, leaning north, so its needle shows and its head does not hide where it points.
    const north = up.clone().projectOnPlane(to).normalize()
    const pinAxis = to.clone().multiplyScalar(Math.cos(PIN.lean)).addScaledVector(north, Math.sin(PIN.lean))
    return {
      stud: from.clone().multiplyScalar(RADIUS),
      studTurn: new Quaternion().setFromUnitVectors(up, from),
      pin: to.clone().multiplyScalar(RADIUS),
      pinTurn: new Quaternion().setFromUnitVectors(up, pinAxis),
    }
  }, [journey])

  const plane = useRef<Group>(null)
  const started = useRef<number | null>(null)
  /** What stands on the surface catches the glow of the paper around it, which no light in the scene stands for. */
  const lit = useRef<Array<MeshStandardMaterial | null>>([])
  useFrame(({ clock }) => {
    for (const material of lit.current) if (material) material.emissiveIntensity = GLOW.pins * glow.current
    const group = plane.current
    if (!group) return
    group.visible = flying
    if (!flying) {
      started.current = null
      return
    }
    started.current ??= clock.elapsedTime
    const time = (clock.elapsedTime - started.current) % (HOP.crossing + HOP.rest)
    const progress = reducedMotion ? 1 : Math.min(1, time / HOP.crossing)
    const along = MathUtils.lerp(0.06, 0.9, MathUtils.smootherstep(progress, 0, 1))
    curve.getPoint(along, group.position)
    curve.getPoint(along + 0.02, dartScratch.ahead)
    // Clear of the line it follows.
    dartScratch.up.copy(group.position).normalize()
    group.position.addScaledVector(dartScratch.up, 0.0012)
    dartScratch.ahead.addScaledVector(dartScratch.up, 0.0012)
    group.up.copy(dartScratch.up)
    // `lookAt` works in world space, and the parent turns.
    group.parent?.localToWorld(dartScratch.ahead)
    group.parent?.getWorldQuaternion(worldTurn)
    group.up.applyQuaternion(worldTurn)
    group.lookAt(dartScratch.ahead)
    // It grows as it takes off, and fades the same way before the next one leaves.
    const leaving = reducedMotion ? 1 : 1 - MathUtils.smoothstep(time, HOP.crossing + HOP.rest - 0.4, HOP.crossing + HOP.rest)
    group.scale.setScalar(Math.max(0.001, Math.min(1, progress / 0.12) * leaving))
  })

  return (
    <>
      <mesh castShadow position={stud} quaternion={studTurn} scale={[1, 0.55, 1]}>
        <sphereGeometry args={[0.0013, 20, 12]} />
        <DeskMaterial surface="metal" color={brass.color} emissive={brass.color} emissiveIntensity={0} metalness={1} ref={(material) => void (lit.current[3] = material)} roughness={0.3} />
      </mesh>
      <mesh castShadow geometry={line}>
        <DeskMaterial surface="paint" color={palette.terracottaDeep} emissive={palette.terracottaDeep} emissiveIntensity={0} ref={(material) => void (lit.current[0] = material)} roughness={0.5} />
      </mesh>
      <group position={pin} quaternion={pinTurn}>
        <mesh castShadow position={[0, PIN.height / 2, 0]}>
          <cylinderGeometry args={[0.00035, 0.00022, PIN.height, 10]} />
          <DeskMaterial surface="metal" color={brass.color} emissive={brass.color} emissiveIntensity={0} metalness={1} ref={(material) => void (lit.current[4] = material)} roughness={0.3} />
        </mesh>
        <mesh castShadow position={[0, PIN.height, 0]}>
          <sphereGeometry args={[PIN.head, 28, 20]} />
          <DeskMaterial surface="gloss" color={palette.terracotta} emissive={palette.terracotta} emissiveIntensity={0} ref={(material) => void (lit.current[1] = material)} roughness={0.28} />
        </mesh>
      </group>
      <group ref={plane} visible={false}>
        <mesh castShadow geometry={dart}>
          <DeskMaterial surface="paper" color="#ffffff" emissive="#fff1dc" emissiveIntensity={0} ref={(material) => void (lit.current[2] = material)} roughness={0.8} side={DoubleSide} />
        </mesh>
      </group>
    </>
  )
}

const worldTurn = new Quaternion()

/**
 * An illuminated globe on a walnut base, a boarding pass tucked under it. On the
 * desk a passing pointer sets it turning; up close it turns to the newest trip,
 * spins under a drag, and a tap switches the light inside. The sticker on the pass
 * opens the trips.
 */
export function Globe() {
  const { t } = useI18n()
  const { look, leaving, quality, reducedMotion, time } = useDesk()
  const { closeUps, overview, pass, placements } = useDeskLayout()
  const sound = useDeskSound()
  const { camera, gl, size } = useThree()
  const focused = look === 'globe' && leaving === null

  const map = useMemo(() => drawGlobeMap(quality === 'high' ? 2048 : 1024), [quality])
  useEffect(
    () => () => {
      map.print.dispose()
      map.glow.dispose()
    },
    [map],
  )
  const parts = useMemo(() => ({ base: createBaseGeometry(), stem: createStemGeometry(), ring: createRingGeometry(), finial: createFinialGeometry() }), [])
  useEffect(() => () => Object.values(parts).forEach((geometry) => geometry.dispose()), [parts])

  /** The spin that turns the newest destination toward the camera of a shot. */
  const aspect = size.width / size.height
  const facing = (shot: typeof overview, near: number) => {
    const [x, y, z] = cameraPosition(shot, aspect)
    const [gx, , gz] = placements.globe.position
    const toCamera = new Vector3(x - gx, y - MAT_THICKNESS - CENTER, z - gz)
      .applyAxisAngle(new Vector3(0, 1, 0), -MathUtils.degToRad(placements.globe.yaw))
      .applyQuaternion(AXIS.clone().invert())
    return spinToFace(journeys[0].to.at[0], toCamera.x, toCamera.z, near)
  }
  const [spin] = useState<Spin>(() => ({ angle: facing(look === 'globe' ? closeUps.globe : overview, 0), speed: 0 }))
  /** Where it is turning on its own, or null while it is free. */
  const goal = useRef<number | null>(null)
  useEffect(() => {
    goal.current = look === 'globe' ? facing(closeUps.globe, spin.angle) : null
    // Only on the way in, and again if the screen is turned.
  }, [look, closeUps])

  const [choice, setChoice] = useState(lightChoice)
  const lit = choice?.time === time ? choice.on : time === 'night'
  const toggleLight = () => {
    lightChoice = { time, on: !lit }
    setChoice(lightChoice)
    sound.play((synth) => synth.foley('switch'))
  }
  const level = useRef(lit ? 1 : 0)
  const lastSwitch = useMemo(() => rememberSwitch(lit, time), [])
  const print = useRef<MeshStandardMaterial>(null)
  const bulb = useRef<PointLight>(null)

  const [hovered, setHovered] = useState(false)
  const [dragging, setDragging] = useState(false)
  const holding = useRef(false)
  useEffect(() => {
    if (!dragging && !(hovered && focused)) return
    const cursor = dragging ? 'desk-grabbing' : 'desk-grab'
    document.body.classList.add(cursor)
    return () => document.body.classList.remove(cursor)
  }, [dragging, focused, hovered])

  const sphere = useRef<Group>(null)
  const onDown = (event: ThreeEvent<PointerEvent>) => {
    if (!focused || !sphere.current) return
    event.stopPropagation()
    const pointerId = event.pointerId
    const startX = event.clientX
    const lens = camera as PerspectiveCamera
    const distance = lens.position.distanceTo(sphere.current.getWorldPosition(new Vector3()))
    const radius = radiusOnScreen(RADIUS, distance, lens.fov, gl.domElement.clientHeight)
    let last = { x: startX, at: event.nativeEvent.timeStamp }
    let speed = 0
    let moved = false
    // A hand on it stops it.
    holding.current = true
    goal.current = null
    spin.speed = 0
    const move = (next: PointerEvent) => {
      if (next.pointerId !== pointerId) return
      if (!moved && Math.abs(next.clientX - startX) < 6) return
      if (!moved) setDragging(true)
      moved = true
      const turned = spinForDrag(next.clientX - last.x, radius)
      const seconds = (next.timeStamp - last.at) / 1000
      spin.angle += turned
      // Smoothed over the last few moves: a single one is too jittery to throw by.
      if (seconds > 0) speed = MathUtils.lerp(speed, turned / seconds, 0.45)
      last = { x: next.clientX, at: next.timeStamp }
    }
    const end = (next: PointerEvent) => {
      if (next.pointerId !== pointerId) return
      window.removeEventListener('pointermove', move)
      window.removeEventListener('pointerup', end)
      window.removeEventListener('pointercancel', end)
      holding.current = false
      setDragging(false)
      if (moved && !reducedMotion && next.timeStamp - last.at < HELD_MS) spin.speed = MathUtils.clamp(speed, -MAX_SPEED, MAX_SPEED)
    }
    window.addEventListener('pointermove', move)
    window.addEventListener('pointerup', end)
    window.addEventListener('pointercancel', end)
  }

  const turnByHand = () => {
    goal.current = (goal.current ?? spin.angle) + (Math.PI * 2) / 3
  }

  useFrame((_, delta) => {
    if (!holding.current) {
      if (goal.current === null) coast(spin, delta)
      else if (reducedMotion) {
        spin.angle = goal.current
        spin.speed = 0
      } else turnToward(spin, goal.current, delta)
    }
    if (sphere.current) sphere.current.rotation.y = spin.angle

    // Lit by nightfall it comes up with the room's light; by hand, at once.
    const withRoom = switchedWithRoom(lastSwitch, lit, time)
    level.current = reducedMotion ? Number(lit) : MathUtils.damp(level.current, Number(lit), withRoom ? 1.1 : lit ? 6 : 10, delta)
    if (print.current) print.current.emissiveIntensity = GLOW.print * level.current
    if (bulb.current) bulb.current.intensity = GLOW.light * level.current
  })

  return (
    <group>
      <mesh castShadow geometry={parts.base} receiveShadow>
        <DeskMaterial surface="wood" color={WALNUT} roughness={0.42} />
      </mesh>
      <mesh castShadow geometry={parts.stem} position={[0, BASE_HEIGHT, 0]} receiveShadow>
        <DeskMaterial surface="metal" color={brass.color} metalness={1} roughness={0.3} />
      </mesh>

      <group position={[0, CENTER, 0]} quaternion={AXIS}>
        <group rotation={[0, RING_YAW, 0]}>
          <mesh castShadow geometry={parts.ring} receiveShadow>
            <DeskMaterial surface="metal" color={brass.color} metalness={1} roughness={0.3} />
          </mesh>
          <RingTicks />
        </group>
        {[1, -1].map((pole) => (
          <group key={pole} scale={[1, pole, 1]}>
            {/* The pivot through the ring, and the knob that holds it. */}
            <mesh castShadow position={[0, (RADIUS + RING.outer) / 2, 0]}>
              <cylinderGeometry args={[0.0011, 0.0011, RING.outer - RADIUS + 0.001, 20]} />
              <DeskMaterial surface="metal" color={brass.color} metalness={1} roughness={0.3} />
            </mesh>
            <mesh castShadow geometry={parts.finial} position={[0, RING.outer - 0.0002, 0]}>
              <DeskMaterial surface="metal" color={brass.color} metalness={1} roughness={0.3} side={DoubleSide} />
            </mesh>
          </group>
        ))}

        <group
          onClick={(event) => {
            // On the desk a tap anywhere on the globe looks closer; only up close does it reach the switch.
            if (!focused) return
            event.stopPropagation()
            if (isTap(event)) toggleLight()
          }}
          onPointerDown={onDown}
          onPointerOut={() => setHovered(false)}
          onPointerOver={(event) => {
            setHovered(true)
            // Brushing past it sets it turning; a pointer busy dragging something else does not.
            if (look === null && leaving === null && !reducedMotion && event.pointerType === 'mouse' && event.buttons === 0) spin.speed += NUDGE
          }}
          ref={sphere}
        >
          <mesh castShadow receiveShadow>
            <sphereGeometry args={[RADIUS, 96, 64]} />
            <DeskMaterial surface="gloss" emissive={GLOW.color} emissiveIntensity={0} emissiveMap={map.glow} map={map.print} ref={print} roughness={0.3} />
          </mesh>
          {journeys.map((journey) => (
            <Route flying={focused} glow={level} journey={journey} key={`${journey.departsOn}:${journey.to.code}`} />
          ))}
        </group>
        {/* Always mounted: adding a light would recompile every material. */}
        <pointLight color={GLOW.color} decay={2} distance={GLOW.reach} intensity={0} ref={bulb} />
      </group>

      <group position={pass.position} rotation={[0, MathUtils.degToRad(pass.yaw), 0]}>
        <BoardingPass />
      </group>

      <A11yProxy label={t('home.desk.globe.turn')} onActivate={turnByHand} position={[-0.03, CENTER, 0.05]} tabbable={focused} />
      <A11yProxy label={t(lit ? 'home.desk.globe.light.off' : 'home.desk.globe.light.on')} onActivate={toggleLight} position={[0.03, CENTER, 0.05]} tabbable={focused} />
    </group>
  )
}
