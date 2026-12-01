import { useEffect, useMemo, useRef, useState } from 'react'
import { useFrame, type ThreeEvent } from '@react-three/fiber'
import { useTexture } from '@react-three/drei'
import { BoxGeometry, Color, InstancedMesh, MathUtils, Object3D, ShaderMaterial, Shape, ShapeGeometry, SRGBColorSpace, type Group, type MeshBasicMaterial, type Texture } from 'three'
import { useI18n } from '../../../../../shared/i18n/I18nProvider'
import { layouts } from '../../../domain/layout'
import type { TimeOfDay } from '../../../domain/timeOfDay'
import { useDesk, useDeskLayout } from '../../DeskContext'
import { A11yProxy, isTap, useHoverCursor } from '../../objects/interaction'
import { palette } from '../../palette'
import { useDeskSound } from '../../sound'
import { useDeskStage } from '../../stage'
import { BLIND_RAIL, BLINDS, GLASS_Z, SCENERY, SLAT_PITCH, TRANSOM_Y, WALL_THICKNESS, WALL_Z, WINDOW, WINDOW_COLUMNS } from '../roomLayout'
import dayView from './views/day.jpg'
import duskView from './views/dusk.jpg'
import nightView from './views/night.jpg'
import { DeskMaterial } from '../../materials/DeskMaterial'

const views: Record<TimeOfDay, string> = { day: dayView, dusk: duskView, night: nightView }
/** The painted view is a little brighter than the room by day, like a window should be. */
const exposure: Record<TimeOfDay, number> = { day: 1.12, dusk: 1.02, night: 0.95 }
/** Matches the lighting's pace, so the view and the room change together. */
const FADE_RATE = 1.1

const WIDTH = WINDOW.right - WINDOW.left
const HEIGHT = WINDOW.top - WINDOW.bottom
const MID_X = (WINDOW.left + WINDOW.right) / 2
const MID_Y = (WINDOW.top + WINDOW.bottom) / 2

type Board = { position: [number, number, number]; size: [number, number, number] }

const CASING = 0.05
/** Painted casing around the opening on the room side, and a sill the light can rest on. */
const trim: ReadonlyArray<Board> = [
  { position: [WINDOW.left - CASING / 2, MID_Y + CASING / 2, WALL_Z + 0.006], size: [CASING, HEIGHT + CASING, 0.012] },
  { position: [WINDOW.right + CASING / 2, MID_Y + CASING / 2, WALL_Z + 0.006], size: [CASING, HEIGHT + CASING, 0.012] },
  { position: [MID_X, WINDOW.top + CASING / 2, WALL_Z + 0.006], size: [WIDTH + 2 * CASING, CASING, 0.012] },
  { position: [MID_X, WINDOW.bottom - 0.008, WALL_Z - WALL_THICKNESS / 2 + 0.012], size: [WIDTH + 2 * CASING + 0.03, 0.016, WALL_THICKNESS + 0.024] },
]

const BAR = 0.024
const BAR_DEPTH = 0.04
/** The sash: a frame inside the opening, glazing bars between four columns, and a transom. */
const sash: ReadonlyArray<Board> = [
  { position: [WINDOW.left + BAR / 2, MID_Y, GLASS_Z], size: [BAR, HEIGHT, BAR_DEPTH] },
  { position: [WINDOW.right - BAR / 2, MID_Y, GLASS_Z], size: [BAR, HEIGHT, BAR_DEPTH] },
  { position: [MID_X, WINDOW.top - BAR / 2, GLASS_Z], size: [WIDTH, BAR, BAR_DEPTH] },
  { position: [MID_X, WINDOW.bottom + BAR / 2, GLASS_Z], size: [WIDTH, BAR, BAR_DEPTH] },
  { position: [MID_X, TRANSOM_Y, GLASS_Z], size: [WIDTH, BAR * 0.8, BAR_DEPTH] },
  ...Array.from({ length: WINDOW_COLUMNS - 1 }, (_, index): Board => ({
    position: [WINDOW.left + (WIDTH * (index + 1)) / WINDOW_COLUMNS, MID_Y, GLASS_Z],
    size: [BAR * 0.8, HEIGHT, BAR_DEPTH],
  })),
]

function Boards({ boards }: { boards: ReadonlyArray<Board> }) {
  return boards.map((board) => (
    <mesh castShadow key={board.position.join()} position={board.position} receiveShadow>
      <boxGeometry args={board.size} />
      <DeskMaterial surface="paint" color={palette.windowFrame} roughness={0.62} />
    </mesh>
  ))
}

/** The painted view, cross-fading to the next time of day. */
function Scenery() {
  const { time, reducedMotion } = useDesk()
  const textures = useTexture(views, (loaded) => {
    for (const texture of Array.isArray(loaded) ? loaded : [loaded]) texture.colorSpace = SRGBColorSpace
  }) as Record<TimeOfDay, Texture>
  const material = useMemo(
    () =>
      new ShaderMaterial({
        uniforms: { from: { value: textures[time] }, to: { value: textures[time] }, progress: { value: 1 }, exposure: { value: exposure[time] } },
        vertexShader: /* glsl */ `
          varying vec2 vUv;
          void main() {
            vUv = uv;
            gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
          }`,
        fragmentShader: /* glsl */ `
          uniform sampler2D from;
          uniform sampler2D to;
          uniform float progress;
          uniform float exposure;
          varying vec2 vUv;
          void main() {
            vec3 color = mix(texture2D(from, vUv).rgb, texture2D(to, vUv).rgb, progress);
            gl_FragColor = vec4(color * exposure, 1.0);
            #include <colorspace_fragment>
          }`,
      }),
    // Built once; the uniforms follow the time below.
    [textures],
  )
  useEffect(() => () => material.dispose(), [material])

  const shown = useRef(time)
  useEffect(() => {
    if (shown.current === time) return
    const uniforms = material.uniforms
    // Start from whatever is on screen right now, even mid-fade.
    uniforms.from.value = uniforms.progress.value < 0.5 ? uniforms.from.value : uniforms.to.value
    uniforms.to.value = textures[time]
    uniforms.progress.value = 0
    shown.current = time
  }, [material, textures, time])

  useFrame((_, delta) => {
    const uniforms = material.uniforms
    uniforms.progress.value = reducedMotion ? 1 : MathUtils.damp(uniforms.progress.value, 1, FADE_RATE * 2, delta)
    uniforms.exposure.value = reducedMotion ? exposure[time] : MathUtils.damp(uniforms.exposure.value, exposure[time], FADE_RATE, delta)
  })

  const height = (SCENERY.width * 941) / 1672
  return (
    <mesh material={material} position={[SCENERY.center[0], SCENERY.center[1], SCENERY.z]}>
      <planeGeometry args={[SCENERY.width, height]} />
    </mesh>
  )
}

function createAirlinerGeometry() {
  // Side view, nose toward +x, in centimeters; scaled down below.
  const body = new Shape()
  body.moveTo(2.1, 0.02)
  body.quadraticCurveTo(2.02, 0.21, 1.6, 0.23)
  body.lineTo(-1.55, 0.23)
  body.lineTo(-2.05, 0.82)
  body.lineTo(-2.32, 0.82)
  body.lineTo(-2.12, 0.08)
  body.lineTo(-1.7, -0.12)
  body.lineTo(1.65, -0.12)
  body.quadraticCurveTo(2.05, -0.1, 2.1, 0.02)
  const wing = new Shape()
  wing.moveTo(0.45, -0.04)
  wing.lineTo(-0.35, -0.04)
  wing.lineTo(-0.95, -0.36)
  wing.lineTo(-0.62, -0.36)
  const geometry = new ShapeGeometry([body, wing])
  geometry.scale(0.011, 0.011, 1)
  return geometry
}

const FLIGHT_SECONDS = 18
const FIRST_FLIGHT = 5
/** The band of sky that shows through the window, just under the top of the landscape view, on the backdrop. */
const SKY = { from: WINDOW.left - 1.5, to: WINDOW.right + 0.6, low: -0.335, high: -0.3 }

/** Now and then a small airliner crosses the sky; at night only its lights show. */
function PassingPlane() {
  const { time, reducedMotion } = useDesk()
  const group = useRef<Group>(null)
  const beacon = useRef<MeshBasicMaterial>(null)
  const geometry = useMemo(createAirlinerGeometry, [])
  useEffect(() => () => geometry.dispose(), [geometry])
  const flight = useRef({ start: FIRST_FLIGHT, altitude: (SKY.low + SKY.high) / 2, climb: 0.012 })

  useFrame(({ clock }) => {
    const plane = group.current
    if (!plane) return
    const now = clock.elapsedTime
    const progress = (now - flight.current.start) / FLIGHT_SECONDS
    if (progress > 1) {
      flight.current = { start: now + 30 + Math.random() * 45, altitude: MathUtils.lerp(SKY.low, SKY.high, Math.random()), climb: (Math.random() - 0.4) * 0.025 }
    }
    plane.visible = !reducedMotion && progress >= 0 && progress <= 1
    plane.position.set(MathUtils.lerp(SKY.from, SKY.to, progress), flight.current.altitude + flight.current.climb * progress, SCENERY.z + 0.02)
    if (beacon.current) beacon.current.opacity = Math.sin(now * 7) > 0.6 ? 1 : 0.12
  })

  const night = time === 'night'
  return (
    <group ref={group} visible={false}>
      <mesh geometry={geometry}>
        <meshBasicMaterial color={night ? '#1d2233' : '#6f7682'} toneMapped={false} />
      </mesh>
      {/* A contrail by day, fading behind the plane. */}
      {night ? null : (
        <mesh position={[-0.33, 0.002, -0.001]}>
          <planeGeometry args={[0.6, 0.004]} />
          <meshBasicMaterial color="#ffffff" opacity={0.35} transparent />
        </mesh>
      )}
      <mesh position={[-0.018, -0.003, 0.001]}>
        <circleGeometry args={[night ? 0.0035 : 0.0018, 10]} />
        <meshBasicMaterial color={night ? new Color(4, 0.6, 0.5) : '#d94b3a'} ref={beacon} toneMapped={false} transparent />
      </mesh>
    </group>
  )
}

const SLAT_LENGTH = WIDTH - 0.012
const BLINDS_RATE = 2.6

/** Venetian blinds: lowered, the slats tilt open and the sun comes through in stripes. */
function Blinds() {
  const { blindsDown, reducedMotion } = useDesk()
  const stage = useDeskStage()
  const slats = useRef<InstancedMesh>(null)
  const rail = useRef<Group>(null)
  const slatGeometry = useMemo(() => new BoxGeometry(SLAT_LENGTH, 0.0011, BLINDS.depth), [])
  useEffect(() => () => slatGeometry.dispose(), [slatGeometry])
  const dummy = useMemo(() => new Object3D(), [])
  const eased = useRef(blindsDown ? 1 : 0)

  useFrame((_, delta) => {
    const goal = blindsDown ? 1 : 0
    eased.current = reducedMotion ? goal : MathUtils.damp(eased.current, goal, BLINDS_RATE, delta)
    if (Math.abs(eased.current - goal) < 0.0005) eased.current = goal
    const lowered = eased.current
    stage.blinds = lowered
    const railY = MathUtils.lerp(BLIND_RAIL.up, BLIND_RAIL.down, lowered)
    // The wand turns the slats once the blind is nearly down.
    const tilt = BLINDS.open * MathUtils.smoothstep(lowered, 0.7, 1)
    const mesh = slats.current
    if (!mesh) return
    for (let index = 0; index < BLINDS.slats; index += 1) {
      const hanging = WINDOW.top - BLINDS.headrail - (index + 1) * SLAT_PITCH
      const stacked = railY + (BLINDS.slats - index) * BLINDS.stacked
      const deployed = hanging > stacked
      dummy.position.set(MID_X, Math.max(hanging, stacked), BLINDS.z)
      dummy.rotation.set(deployed ? tilt : 0, 0, 0)
      dummy.updateMatrix()
      mesh.setMatrixAt(index, dummy.matrix)
    }
    mesh.instanceMatrix.needsUpdate = true
    rail.current?.position.set(MID_X, railY, BLINDS.z)
  })

  return (
    <group>
      <mesh castShadow position={[MID_X, WINDOW.top - BLINDS.headrail / 2, BLINDS.z]} receiveShadow>
        <boxGeometry args={[WIDTH - 0.004, BLINDS.headrail, BLINDS.depth + 0.006]} />
        <DeskMaterial surface="paint" color={palette.windowFrame} roughness={0.55} />
      </mesh>
      <instancedMesh args={[slatGeometry, undefined, BLINDS.slats]} castShadow receiveShadow ref={slats}>
        <DeskMaterial surface="paint" color="#f3eee4" roughness={0.5} />
      </instancedMesh>
      <group ref={rail}>
        <mesh castShadow receiveShadow>
          <boxGeometry args={[SLAT_LENGTH, 0.006, BLINDS.depth + 0.002]} />
          <DeskMaterial surface="paint" color={palette.windowFrame} roughness={0.5} />
        </mesh>
      </group>
    </group>
  )
}

/** The window behind the desk: the view, the passing plane, and blinds to pull. */
export function Window() {
  const { t } = useI18n()
  const { look, leaving, blindsDown, onToggleBlinds, onExit } = useDesk()
  const layout = useDeskLayout()
  const sound = useDeskSound()
  const [hovered, setHovered] = useState(false)
  useHoverCursor(hovered && look === null)

  const pull = () => {
    onToggleBlinds()
    sound.play((synth) => synth.foley('blinds'))
  }
  const handleClick = (event: ThreeEvent<MouseEvent>) => {
    event.stopPropagation()
    if (!isTap(event)) return
    if (look) onExit()
    else pull()
  }

  // Clicks anywhere on the window, the view included, pull the blinds.
  return (
    <group
      onClick={handleClick}
      onPointerOut={() => setHovered(false)}
      onPointerOver={(event) => {
        event.stopPropagation()
        setHovered(true)
      }}
    >
      <Scenery />
      <PassingPlane />
      <Boards boards={trim} />
      <Boards boards={sash} />
      <mesh position={[MID_X, MID_Y, GLASS_Z - 0.004]}>
        <planeGeometry args={[WIDTH, HEIGHT]} />
        <meshStandardMaterial color="#e4edf0" depthWrite={false} opacity={0.07} roughness={0.04} transparent />
      </mesh>
      <Blinds />
      <A11yProxy
        label={t(blindsDown ? 'home.desk.window.raise' : 'home.desk.window.lower')}
        onActivate={pull}
        // Just above the sill: the landscape overview shows only the bottom of the window.
        position={[MID_X, WINDOW.bottom + 0.08, WALL_Z]}
        tabbable={look === null && leaving === null && layout === layouts.landscape}
      />
    </group>
  )
}
