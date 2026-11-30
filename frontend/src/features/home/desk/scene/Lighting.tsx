import { useMemo, useRef } from 'react'
import { useFrame, useThree } from '@react-three/fiber'
import { Environment, Lightformer } from '@react-three/drei'
import { Color, MathUtils, Vector3, type DirectionalLight, type HemisphereLight } from 'three'
import type { TimeOfDay } from '../../domain/timeOfDay'
import { useDesk } from '../DeskContext'
import { useDeskStage } from '../stage'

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
    environment: 0.75,
  },
  dusk: {
    sun: { position: [-2.4, 1.15, -1.9], color: '#ffa766', intensity: 3.4 },
    sky: '#f3d2b2',
    ground: '#8a6447',
    hemisphere: 0.7,
    environment: 0.5,
  },
  night: {
    sun: { position: [-1.0, 1.9, -2.4], color: '#7f9de0', intensity: 0.8 },
    sky: '#30447a',
    ground: '#120f0c',
    hemisphere: 0.42,
    environment: 0.1,
  },
}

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
        position={current.position}
        ref={sun}
        shadow-bias={-0.0004}
        shadow-mapSize={[shadowMapSize, shadowMapSize]}
        shadow-normalBias={0.02}
      >
        <orthographicCamera args={[-1.3, 1.3, 1.3, -1.3, 0.1, 8]} attach="shadow-camera" />
      </directionalLight>
      {/* Reflections: the bright window behind the desk, a soft ceiling, a dim wall behind the viewer. */}
      <Environment environmentIntensity={current.environment} frames={1} resolution={64}>
        <Lightformer color="#fff4e4" form="rect" intensity={3} position={[-0.4, 1.4, -3]} scale={[3, 2, 1]} />
        <Lightformer color="#f3ece2" form="rect" intensity={1} position={[0, 3, 0]} rotation={[Math.PI / 2, 0, 0]} scale={[4, 4, 1]} />
        <Lightformer color="#d9cdbb" form="rect" intensity={0.6} position={[1.5, 1, 2.5]} rotation={[0, Math.PI, 0]} scale={[3, 2, 1]} />
      </Environment>
    </>
  )
}
