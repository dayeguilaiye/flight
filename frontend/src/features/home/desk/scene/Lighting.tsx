import { useMemo, useRef } from 'react'
import { useFrame, useThree } from '@react-three/fiber'
import { Color, MathUtils, Vector3, type DirectionalLight, type HemisphereLight } from 'three'
import type { TimeOfDay } from '../../domain/timeOfDay'
import { useDesk } from '../DeskContext'
import { useDeskStage } from '../stage'
import { sunPenumbra } from './softShadows'

type LightPreset = {
  sun: { position: [number, number, number]; color: string; intensity: number }
  sky: string
  ground: string
  hemisphere: number
  environment: number
}

/**
 * The sun comes through the window behind the desk, from the back left, so
 * shadows fall toward the viewer. Day: crisp and fairly high. Dusk: low, warm,
 * raking. Night: the window only gives a cool glow and the desk lamp takes over.
 */
const presets: Record<TimeOfDay, LightPreset> = {
  day: {
    sun: { position: [-1.3, 2.3, -2.4], color: '#ffe6c2', intensity: 3.6 },
    sky: '#f4e8d8',
    ground: '#b4946f',
    hemisphere: 1.05,
    environment: 0.7,
  },
  dusk: {
    sun: { position: [-2.4, 1.15, -1.9], color: '#ffa766', intensity: 3.4 },
    sky: '#f3d2b2',
    ground: '#8a6447',
    hemisphere: 0.7,
    environment: 0.6,
  },
  night: {
    sun: { position: [-1.0, 1.9, -2.4], color: '#7f9de0', intensity: 0.8 },
    sky: '#3d4b70',
    ground: '#18130f',
    hemisphere: 0.68,
    environment: 0.6,
  },
}

/** The light shafts find the sun by this name. */
export const SUN_NAME = 'desk-sun'

/** The sun's shadow camera: a box around the desk, along the light. */
const SUN_SHADOW = { half: 1.3, near: 0.1, far: 8 }
/**
 * Shadows soften as if the sun were about 0.9° across, a little wider than the
 * real one: the window bars' shadows blur with distance, objects stay sharp where
 * they touch the desk.
 */
const SUN_PENUMBRA = sunPenumbra(0.016, SUN_SHADOW.near, SUN_SHADOW.far, 2 * SUN_SHADOW.half)

/** About three seconds from one time of day to the next. */
const TRANSITION_RATE = 1.1

function eased(time: TimeOfDay) {
  const preset = presets[time]
  return {
    position: new Vector3(...preset.sun.position),
    color: new Color(preset.sun.color),
    intensity: preset.sun.intensity,
    sky: new Color(preset.sky),
    ground: new Color(preset.ground),
    hemisphere: preset.hemisphere,
    environment: preset.environment,
  }
}

export function Lighting({ shadowMapSize }: { shadowMapSize: number }) {
  const { time, reducedMotion } = useDesk()
  const stage = useDeskStage()
  const scene = useThree((state) => state.scene)
  const sun = useRef<DirectionalLight>(null)
  const hemisphere = useRef<HemisphereLight>(null)
  // Starts at the first time of day, then follows the presets every frame.
  const current = useMemo(() => eased(time), [])
  const goal = useMemo(() => ({ position: new Vector3(), color: new Color() }), [])

  useFrame((_, delta) => {
    const preset = presets[time]
    const k = reducedMotion ? 1 : 1 - Math.exp(-TRANSITION_RATE * delta)
    current.position.lerp(goal.position.set(...preset.sun.position), k)
    current.color.lerp(goal.color.set(preset.sun.color), k)
    current.sky.lerp(goal.color.set(preset.sky), k)
    current.ground.lerp(goal.color.set(preset.ground), k)
    current.intensity = MathUtils.lerp(current.intensity, preset.sun.intensity, k)
    current.hemisphere = MathUtils.lerp(current.hemisphere, preset.hemisphere, k)
    current.environment = MathUtils.lerp(current.environment, preset.environment, k)

    if (sun.current) {
      sun.current.position.copy(current.position)
      sun.current.color.copy(current.color)
      sun.current.intensity = current.intensity
    }
    if (hemisphere.current) {
      hemisphere.current.color.copy(current.sky)
      hemisphere.current.groundColor.copy(current.ground)
      hemisphere.current.intensity = current.hemisphere
    }
    scene.environmentIntensity = current.environment
    stage.sun.direction.copy(current.position).normalize()
    stage.sun.color.copy(current.color)
    stage.sun.intensity = current.intensity
    stage.ambient.sky.copy(current.sky)
    stage.ambient.ground.copy(current.ground)
    stage.ambient.intensity = current.hemisphere
  })

  return (
    <>
      <hemisphereLight args={[current.sky, current.ground, current.hemisphere]} ref={hemisphere} />
      <directionalLight
        castShadow
        color={current.color}
        intensity={current.intensity}
        // Remount when the map size changes: three only allocates shadow maps once.
        key={shadowMapSize}
        name={SUN_NAME}
        position={current.position}
        ref={sun}
        shadow-bias={-0.0004}
        shadow-mapSize={[shadowMapSize, shadowMapSize]}
        // Shadows are looked up this far off the surface, in meters. Less, and the soft filter
        // speckles where a key shades its neighbour at dusk; more, and whatever lies lower than
        // this (a pencil, a folded wing, a card) casts no shadow and seems to float.
        shadow-normalBias={0.004}
        shadow-radius={SUN_PENUMBRA}
      >
        <orthographicCamera
          args={[-SUN_SHADOW.half, SUN_SHADOW.half, SUN_SHADOW.half, -SUN_SHADOW.half, SUN_SHADOW.near, SUN_SHADOW.far]}
          attach="shadow-camera"
        />
      </directionalLight>
    </>
  )
}
