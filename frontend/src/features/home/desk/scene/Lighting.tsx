import { Environment, Lightformer } from '@react-three/drei'
import type { TimeOfDay } from '../../domain/timeOfDay'
import { useDesk } from '../DeskContext'

type LightPreset = {
  sun: { position: [number, number, number]; color: string; intensity: number }
  sky: string
  ground: string
  hemisphere: number
  environment: number
}

/**
 * Day: crisp light through the left window. Dusk: low, warm and long. Night: the
 * window only gives a cool glow and the desk lamp takes over.
 */
const presets: Record<TimeOfDay, LightPreset> = {
  day: {
    sun: { position: [-2.6, 2.3, -0.9], color: '#ffe6c2', intensity: 3.6 },
    sky: '#f4e8d8',
    ground: '#b4946f',
    hemisphere: 1.05,
    environment: 0.75,
  },
  dusk: {
    sun: { position: [-2.7, 1.12, -0.25], color: '#ffa766', intensity: 3.4 },
    sky: '#f3d2b2',
    ground: '#8a6447',
    hemisphere: 0.7,
    environment: 0.5,
  },
  night: {
    sun: { position: [-2.6, 1.7, -0.6], color: '#7f9de0', intensity: 0.8 },
    sky: '#30447a',
    ground: '#120f0c',
    hemisphere: 0.42,
    environment: 0.1,
  },
}

export function Lighting({ shadowMapSize }: { shadowMapSize: number }) {
  const { time } = useDesk()
  const preset = presets[time]

  return (
    <>
      <hemisphereLight args={[preset.sky, preset.ground, preset.hemisphere]} />
      <directionalLight
        castShadow
        color={preset.sun.color}
        intensity={preset.sun.intensity}
        // Remount when the map size changes: three only allocates shadow maps once.
        key={shadowMapSize}
        position={preset.sun.position}
        shadow-bias={-0.0004}
        shadow-mapSize={[shadowMapSize, shadowMapSize]}
        shadow-normalBias={0.02}
      >
        <orthographicCamera args={[-1.3, 1.3, 1.3, -1.3, 0.1, 8]} attach="shadow-camera" />
      </directionalLight>
      <Environment environmentIntensity={preset.environment} frames={1} resolution={64}>
        <Lightformer color="#fff4e4" form="rect" intensity={3} position={[-3, 1.6, 0]} rotation={[0, Math.PI / 2, 0]} scale={[3, 2, 1]} />
        <Lightformer color="#f3ece2" form="rect" intensity={1} position={[0, 3, 0]} rotation={[Math.PI / 2, 0, 0]} scale={[4, 4, 1]} />
        <Lightformer color="#d9cdbb" form="rect" intensity={0.6} position={[2.5, 1, 2]} scale={[3, 2, 1]} />
      </Environment>
    </>
  )
}
