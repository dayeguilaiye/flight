import { useCallback, useEffect, useMemo } from 'react'
import { useFrame, useThree } from '@react-three/fiber'
import { AdditiveBlending, BufferAttribute, BufferGeometry, ShaderMaterial, Vector3 } from 'three'
import { useDesk } from '../DeskContext'
import { useDeskSound } from '../sound'
import { useDeskStage } from '../stage'
import { BLINDS, TRANSOM_Y, WALL_Z, WINDOW, WINDOW_COLUMNS } from './roomLayout'

const MOTES = 320
/** The air over the desk the motes drift through. */
const VOLUME = { min: [-0.95, 0.02, -0.41], size: [1.85, 0.72, 0.86] } as const
const PUFF_PARTICLES = 56
const PUFFS = 4
const PUFF_SECONDS = 2.6

/**
 * Shared GLSL: how much sun reaches a point through the window (mullions and
 * blinds included) and how much of the lamp's cone.
 */
const light = /* glsl */ `
  uniform vec3 sunDirection;
  uniform float sunIntensity;
  uniform float blinds;
  uniform vec3 lampPosition;
  uniform vec3 lampDirection;
  uniform float lampLevel;
  uniform float lampCos;
  float band(float x, float from, float to, float soft) {
    return smoothstep(from - soft, from + soft, x) * (1.0 - smoothstep(to - soft, to + soft, x));
  }
  float sunlight(vec3 point) {
    // Follow the ray back toward the sun to the window's plane.
    float travel = (${WALL_Z.toFixed(3)} - point.z) / sunDirection.z;
    vec2 pane = point.xy + sunDirection.xy * travel;
    float open = band(pane.x, ${WINDOW.left.toFixed(3)}, ${WINDOW.right.toFixed(3)}, 0.01) * band(pane.y, ${WINDOW.bottom.toFixed(3)}, ${WINDOW.top.toFixed(3)}, 0.01);
    float column = (pane.x - ${WINDOW.left.toFixed(3)}) / ${((WINDOW.right - WINDOW.left) / WINDOW_COLUMNS).toFixed(4)};
    open *= smoothstep(0.02, 0.05, abs(fract(column + 0.5) - 0.5));
    open *= smoothstep(0.012, 0.02, abs(pane.y - ${TRANSOM_Y.toFixed(3)}));
    // Lowered blinds let the light through in stripes.
    float slats = smoothstep(0.35, 0.55, fract((${WINDOW.top.toFixed(3)} - pane.y) / ${((WINDOW.top - WINDOW.bottom) / (BLINDS.slats + 1)).toFixed(4)}));
    open *= mix(1.0, slats * 0.8, blinds);
    return open * sunIntensity;
  }
  float lamplight(vec3 point) {
    vec3 toPoint = point - lampPosition;
    float distance = length(toPoint);
    float cone = smoothstep(lampCos, lampCos + 0.12, dot(toPoint / distance, lampDirection));
    return cone * lampLevel / (0.6 + 8.0 * distance * distance);
  }
`

function createMotes() {
  const geometry = new BufferGeometry()
  const positions = new Float32Array(MOTES * 3)
  const seeds = new Float32Array(MOTES)
  let seed = 3
  const random = () => {
    seed = (seed * 16807) % 2147483647
    return seed / 2147483647
  }
  for (let index = 0; index < MOTES; index += 1) {
    for (let axis = 0; axis < 3; axis += 1) positions[index * 3 + axis] = VOLUME.min[axis] + random() * VOLUME.size[axis]
    seeds[index] = random()
  }
  geometry.setAttribute('position', new BufferAttribute(positions, 3))
  geometry.setAttribute('seed', new BufferAttribute(seeds, 1))
  return geometry
}

function createPuffGeometry() {
  const geometry = new BufferGeometry()
  const directions = new Float32Array(PUFF_PARTICLES * 3)
  const seeds = new Float32Array(PUFF_PARTICLES)
  let seed = 7
  const random = () => {
    seed = (seed * 16807) % 2147483647
    return seed / 2147483647
  }
  for (let index = 0; index < PUFF_PARTICLES; index += 1) {
    // Mostly outward along the desk, a little upward.
    const angle = random() * Math.PI * 2
    const rise = 0.15 + random() * 0.6
    const speed = 0.04 + random() * 0.09
    directions.set([Math.cos(angle) * speed, rise * speed, Math.sin(angle) * speed], index * 3)
    seeds[index] = random()
  }
  // Positions are computed in the shader; three needs one to count vertices and bound them.
  geometry.setAttribute('position', new BufferAttribute(new Float32Array(PUFF_PARTICLES * 3), 3))
  geometry.setAttribute('direction', new BufferAttribute(directions, 3))
  geometry.setAttribute('seed', new BufferAttribute(seeds, 1))
  geometry.boundingSphere = null
  return geometry
}

function lightUniforms() {
  return {
    sunDirection: { value: new Vector3(0, 1, -1) },
    sunIntensity: { value: 0 },
    blinds: { value: 0 },
    lampPosition: { value: new Vector3() },
    lampDirection: { value: new Vector3(0, -1, 0) },
    lampLevel: { value: 0 },
    lampCos: { value: 0.75 },
    time: { value: 0 },
    pixelScale: { value: 500 },
  }
}

function createMoteMaterial() {
  return new ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: AdditiveBlending,
    uniforms: lightUniforms(),
    vertexShader: /* glsl */ `
      ${light}
      uniform float time;
      uniform float pixelScale;
      attribute float seed;
      varying float vBrightness;
      void main() {
        // Slow, wandering drift, wrapped inside the volume.
        vec3 drift = vec3(
          sin(time * 0.11 + seed * 40.0) * 0.035 + time * 0.0035,
          sin(time * 0.07 + seed * 17.0) * 0.025 - time * 0.0016,
          cos(time * 0.09 + seed * 29.0) * 0.03
        );
        vec3 low = vec3(${VOLUME.min.map((v) => v.toFixed(3)).join(', ')});
        vec3 size = vec3(${VOLUME.size.map((v) => v.toFixed(3)).join(', ')});
        vec3 point = low + mod(position - low + drift, size);
        float twinkle = 0.65 + 0.35 * sin(time * (0.8 + seed * 1.6) + seed * 50.0);
        vBrightness = (sunlight(point) * 0.05 + lamplight(point) * 0.4) * twinkle;
        vec4 view = modelViewMatrix * vec4(point, 1.0);
        gl_Position = projectionMatrix * view;
        gl_PointSize = clamp(pixelScale * (0.0016 + seed * 0.0018) / -view.z, 1.5, 9.0);
      }`,
    fragmentShader: /* glsl */ `
      varying float vBrightness;
      void main() {
        // A soft speck rather than a hard dot.
        float disc = 1.0 - smoothstep(0.0, 0.5, length(gl_PointCoord - 0.5));
        gl_FragColor = vec4(vec3(1.0, 0.95, 0.86) * vBrightness * disc * disc, 1.0);
      }`,
  })
}

function createPuffMaterial() {
  const uniforms = { ...lightUniforms(), origin: { value: new Vector3() }, age: { value: PUFF_SECONDS } }
  return new ShaderMaterial({
    transparent: true,
    depthWrite: false,
    uniforms,
    vertexShader: /* glsl */ `
      ${light}
      uniform float time;
      uniform float pixelScale;
      uniform vec3 origin;
      uniform float age;
      attribute vec3 direction;
      attribute float seed;
      varying float vAlpha;
      varying float vLit;
      void main() {
        // Thrown out, slowed by the air, drifting up a little and then sinking.
        float slowed = (1.0 - exp(-age * 2.2)) / 2.2;
        vec3 point = origin + direction * slowed + vec3(0.0, 0.012 * sin(age * 1.3 + seed * 6.0) - 0.004 * age * age, 0.0);
        float life = clamp(age / ${PUFF_SECONDS.toFixed(2)}, 0.0, 1.0);
        vAlpha = smoothstep(0.0, 0.06, life) * (1.0 - smoothstep(0.45, 1.0, life));
        vLit = 0.55 + sunlight(point) * 0.18 + lamplight(point);
        vec4 view = modelViewMatrix * vec4(point, 1.0);
        gl_Position = projectionMatrix * view;
        gl_PointSize = clamp(pixelScale * (0.002 + seed * 0.0024) / -view.z, 1.5, 11.0);
      }`,
    fragmentShader: /* glsl */ `
      varying float vAlpha;
      varying float vLit;
      void main() {
        float disc = 1.0 - smoothstep(0.0, 0.5, length(gl_PointCoord - 0.5));
        gl_FragColor = vec4(vec3(0.92, 0.88, 0.8) * min(vLit, 1.4), disc * vAlpha * 0.6);
      }`,
  })
}

/** Dust drifting in the window's light and the lamp's cone, and the little cloud a tap on the desk raises. */
export function Dust() {
  const { reducedMotion } = useDesk()
  const stage = useDeskStage()
  const size = useThree((state) => state.size)
  const dpr = useThree((state) => state.viewport.dpr)
  const camera = useThree((state) => state.camera)
  const motes = useMemo(createMotes, [])
  const moteMaterial = useMemo(createMoteMaterial, [])
  const puffGeometry = useMemo(createPuffGeometry, [])
  const puffMaterials = useMemo(() => Array.from({ length: PUFFS }, createPuffMaterial), [])
  useEffect(
    () => () => {
      motes.dispose()
      moteMaterial.dispose()
      puffGeometry.dispose()
      puffMaterials.forEach((material) => material.dispose())
    },
    [moteMaterial, motes, puffGeometry, puffMaterials],
  )

  useFrame(({ clock }) => {
    const fov = 'fov' in camera ? (camera.fov as number) : 30
    const pixelScale = (size.height * dpr) / (2 * Math.tan((fov * Math.PI) / 360))
    for (const material of [moteMaterial, ...puffMaterials]) {
      const uniforms = material.uniforms
      uniforms.sunDirection.value.copy(stage.sun.direction)
      uniforms.sunIntensity.value = stage.sun.intensity
      uniforms.blinds.value = stage.blinds
      uniforms.lampPosition.value.copy(stage.lamp.position)
      uniforms.lampDirection.value.copy(stage.lamp.direction)
      uniforms.lampLevel.value = stage.lamp.level
      uniforms.lampCos.value = Math.cos(stage.lamp.angle)
      uniforms.pixelScale.value = pixelScale
    }
    // Still air with reduced motion: the motes hang where they are.
    if (!reducedMotion) moteMaterial.uniforms.time.value = clock.elapsedTime
    puffMaterials.forEach((material, index) => {
      const puff = stage.puffs[index]
      if (puff) material.uniforms.origin.value.copy(puff.origin)
      material.uniforms.age.value = puff ? clock.elapsedTime - puff.at : PUFF_SECONDS
    })
  })

  return (
    <>
      <points frustumCulled={false} geometry={motes} material={moteMaterial} raycast={() => {}} renderOrder={3} />
      {puffMaterials.map((material, index) => (
        <points frustumCulled={false} geometry={puffGeometry} key={index} material={material} raycast={() => {}} renderOrder={3} />
      ))}
    </>
  )
}

/** Raises a little dust where the desk was tapped. */
export function useRaiseDust() {
  const stage = useDeskStage()
  const sound = useDeskSound()
  const clock = useThree((state) => state.clock)
  const { reducedMotion } = useDesk()
  return useCallback(
    (point: Vector3) => {
      if (reducedMotion) return
      stage.puffs.push({ origin: point.clone(), at: clock.elapsedTime })
      if (stage.puffs.length > PUFFS) stage.puffs.shift()
      sound.play((synth) => synth.foley('puff'))
    },
    [clock, reducedMotion, sound, stage],
  )
}
