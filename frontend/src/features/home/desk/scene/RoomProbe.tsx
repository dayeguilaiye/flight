import { useEffect, useLayoutEffect, useMemo, useRef } from 'react'
import { useFrame, useThree } from '@react-three/fiber'
import {
  BackSide,
  BoxGeometry,
  Color,
  CubeCamera,
  HalfFloatType,
  LinearMipmapLinearFilter,
  LinearSRGBColorSpace,
  MathUtils,
  Mesh,
  MeshBasicMaterial,
  PMREMGenerator,
  ShaderChunk,
  ShaderMaterial,
  WebGLCubeRenderTarget,
  type Camera,
  type Scene,
  type WebGLRenderer,
} from 'three'
import { palette } from '../palette'
import { useDesk } from '../DeskContext'
import { useDeskStage, type DeskStage } from '../stage'
import { WALL_Z } from './roomLayout'

/** Only the probe sees this layer: the rest of the room, which the camera never shows. */
export const PROBE_LAYER = 1

/** Above the middle of the desk, clear of everything on it. */
export const PROBE_POSITION = [-0.08, 0.44, 0.06] as const
const PROBE_SIZE = 128
/** While the light changes, the room is captured again at most this often (seconds). */
const MIN_INTERVAL = 0.15
/** How far the light may drift from the last capture before it is captured again. */
const TOLERANCE = 0.02
/** A new capture fades in for as long as the last one took to arrive, within these bounds (seconds). */
const FADE = { min: 0.1, max: 0.5, first: 0.3 }
/** Captures further apart than this belong to different changes of the light. */
const SAME_CHANGE = 1

/** Draws one face of the cube camera, as `CubeCamera.update` does for all six. */
function renderFace(gl: WebGLRenderer, scene: Scene, cube: CubeCamera, face: number) {
  const target = gl.getRenderTarget()
  const activeFace = gl.getActiveCubeFace()
  const activeLevel = gl.getActiveMipmapLevel()
  gl.setRenderTarget(cube.renderTarget, face, 0)
  gl.render(scene, cube.children[face] as Camera)
  gl.setRenderTarget(target, activeFace, activeLevel)
}

/** What the reflections depend on: the sun, the ambient light, the lamp and the blinds. */
function lightState(stage: DeskStage): number[] {
  const { sun, ambient, lamp, blinds } = stage
  return [sun.intensity / 4, sun.color.r, sun.color.g, sun.color.b, ambient.intensity, ambient.sky.r, ambient.sky.b, lamp.level, blinds]
}

/**
 * The walls the camera never shows: left, right, the ceiling and the wall behind
 * the viewer (the back wall and the floor are real). Unlit: the hemisphere's light
 * on the wall color, a little of the sun's bounce, and the lamp's glow at night.
 */
function createShell() {
  const material = new ShaderMaterial({
    side: BackSide,
    uniforms: {
      albedo: { value: new Color(palette.wall) },
      sky: { value: new Color() },
      ground: { value: new Color() },
      bounce: { value: new Color() },
    },
    vertexShader: /* glsl */ `
      varying vec3 vInward;
      void main() {
        vInward = -normalize(mat3(modelMatrix) * normal);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }`,
    fragmentShader: /* glsl */ `
      uniform vec3 albedo;
      uniform vec3 sky;
      uniform vec3 ground;
      uniform vec3 bounce;
      varying vec3 vInward;
      void main() {
        // Mostly the sky's light, which comes in through the window; a little of the warm ground.
        vec3 ambient = mix(ground, sky, 0.75 + 0.1 * normalize(vInward).y);
        gl_FragColor = vec4(albedo * (ambient + bounce), 1.0);
      }`,
  })
  const hidden = new MeshBasicMaterial({ visible: false })
  const left = -3.02
  const right = 3.02
  const bottom = -0.78
  const top = 2.4
  const back = WALL_Z - 0.02
  const front = 3.0
  const geometry = new BoxGeometry(right - left, top - bottom, front - back)
  geometry.translate((left + right) / 2, (bottom + top) / 2, (back + front) / 2)
  // Box faces: +x, −x, +y, −y, +z, −z. The back (−z) is the real wall with the window.
  return { geometry, material, materials: [material, material, material, material, material, hidden], hidden }
}

/**
 * Fades prefiltered captures into one environment that lives as long as the scene:
 * swapping textures would show as a step in brightness, and would make three look up
 * every material's program again. Prefiltering is linear, so a mix of two prefiltered
 * rooms is the prefiltered mix of the rooms.
 *
 * three's prefiltered environment is a cube with a mip level per roughness; each face
 * of each level is drawn over what it holds, so no copy of the previous mix is needed.
 */
function createEnvironment(source: WebGLCubeRenderTarget) {
  const target = new WebGLCubeRenderTarget(source.width, {
    type: HalfFloatType,
    minFilter: LinearMipmapLinearFilter,
    generateMipmaps: false,
    colorSpace: LinearSRGBColorSpace,
    depthBuffer: false,
  })
  const levels = source.texture.mipmaps.length
  // Like the generator's own target: levels filled by hand, and marked as already prefiltered.
  target.texture.mipmaps = source.texture.mipmaps
  target.texture.isPMREMTexture = true

  const uniforms = { source: { value: source.texture }, level: { value: 0 }, opacity: { value: 1 } }
  const material = new ShaderMaterial({
    side: BackSide,
    transparent: true,
    depthTest: false,
    depthWrite: false,
    uniforms,
    vertexShader: ShaderChunk.cube_vert,
    fragmentShader: /* glsl */ `
      uniform samplerCube source;
      uniform float level;
      uniform float opacity;
      varying vec3 vWorldDirection;
      void main() {
        gl_FragColor = vec4(textureLod(source, vWorldDirection, level).rgb, opacity);
      }`,
  })
  const geometry = new BoxGeometry(5, 5, 5)
  const box = new Mesh(geometry, material)
  const camera = new CubeCamera(1, 10, target)

  return {
    texture: target.texture,
    /** Moves the environment toward the source: 1 replaces it. */
    draw(gl: WebGLRenderer, opacity: number) {
      const autoClear = gl.autoClear
      gl.autoClear = false
      uniforms.opacity.value = opacity
      for (let level = 0; level < levels; level += 1) {
        const size = source.width >> level
        uniforms.level.value = level
        camera.activeMipmapLevel = level
        // The renderer does not scale a target's viewport to the level drawn.
        target.viewport.set(0, 0, size, size)
        camera.update(gl, box)
      }
      target.viewport.set(0, 0, target.width, target.height)
      gl.autoClear = autoClear
    },
    dispose() {
      target.dispose()
      material.dispose()
      geometry.dispose()
    },
  }
}

/**
 * Reflections and ambient light from the room itself: a cube camera above the desk
 * renders the scene (and the walls only it can see), and PMREM turns it into
 * `scene.environment`. Captured again whenever the light changes, each capture fading into the last.
 */
export function RoomProbe() {
  const { gl, scene } = useThree()
  const stage = useDeskStage()
  const { reducedMotion } = useDesk()
  const shell = useMemo(createShell, [])
  const probe = useMemo(() => {
    const target = new WebGLCubeRenderTarget(PROBE_SIZE, { type: HalfFloatType })
    const camera = new CubeCamera(0.02, 20, target)
    camera.position.set(...PROBE_POSITION)
    camera.layers.enable(PROBE_LAYER)
    const pmrem = new PMREMGenerator(gl)
    pmrem.compileCubemapShader()
    return { target, camera, pmrem, prefiltered: null as WebGLCubeRenderTarget | null, environment: null as ReturnType<typeof createEnvironment> | null }
  }, [gl])
  const captured = useRef<{ state: number[]; at: number } | null>(null)
  /** A capture in progress: the next cube face to draw, and the light it captures. */
  const pending = useRef<{ face: number; state: number[] } | null>(null)
  /** How far the latest capture has faded in, and how long that takes. */
  const fade = useRef({ progress: 1, duration: FADE.first })
  const frames = useRef(0)

  // An environment of the final size from the start (black until the first capture):
  // materials compile with an environment map once, before the first frame.
  useLayoutEffect(() => {
    const previous = gl.getRenderTarget()
    for (let face = 0; face < 6; face += 1) {
      gl.setRenderTarget(probe.target, face)
      gl.clear()
    }
    gl.setRenderTarget(previous)
    probe.prefiltered = probe.pmrem.fromCubemap(probe.target.texture, probe.prefiltered)
    probe.environment ??= createEnvironment(probe.prefiltered)
    probe.environment.draw(gl, 1)
    scene.environment = probe.environment.texture
  }, [gl, probe, scene])

  useEffect(
    () => () => {
      if (scene.environment === probe.environment?.texture) scene.environment = null
      probe.environment?.dispose()
      probe.prefiltered?.dispose()
      probe.target.dispose()
      probe.pmrem.dispose()
      shell.geometry.dispose()
      shell.material.dispose()
      shell.hidden.dispose()
    },
    [probe, scene, shell],
  )

  useFrame(({ clock }, delta) => {
    const { sky, ground, bounce } = shell.material.uniforms
    sky.value.copy(stage.ambient.sky).multiplyScalar(stage.ambient.intensity)
    ground.value.copy(stage.ambient.ground).multiplyScalar(stage.ambient.intensity)
    bounce.value.copy(stage.sun.color).multiplyScalar(stage.sun.intensity * 0.05)

    // The first frames have no shadow maps yet.
    frames.current += 1
    if (frames.current < 3) return

    // Shadow maps are already drawn for this frame; the probe's renders must not draw them again.
    // The effect composer turns automatic clearing off, but each face must start empty: what
    // moved away (the blinds, the lamp, the console) would otherwise stay in the depth buffer.
    const shadows = gl.shadowMap.autoUpdate
    const autoClear = gl.autoClear
    gl.shadowMap.autoUpdate = false
    gl.autoClear = true
    try {
      advanceFade(delta)
      const capture = pending.current
      if (capture) {
        // One face per frame keeps a re-capture from stalling a frame; the faces are blurred together anyway.
        if (capture.face < 6) {
          renderFace(gl, scene, probe.camera, capture.face)
          capture.face += 1
        } else {
          publish(capture.state, clock.elapsedTime, reducedMotion)
          pending.current = null
        }
        return
      }
      const state = lightState(stage)
      const last = captured.current
      if (!last) {
        // The first capture happens behind the loading veil, all at once. Twice: the room
        // reflects its own reflections, and the second pass brings it to its usual brightness.
        for (let pass = 0; pass < 2; pass += 1) {
          probe.camera.update(gl, scene)
          publish(state, clock.elapsedTime, true)
        }
        return
      }
      if (clock.elapsedTime - last.at < MIN_INTERVAL) return
      if (state.every((value, index) => Math.abs(value - last.state[index]) < TOLERANCE)) return
      pending.current = { face: 0, state }
    } finally {
      gl.shadowMap.autoUpdate = shadows
      gl.autoClear = autoClear
    }
  })

  /** Drawn over the running mix, this share of the capture brings the whole fade to a linear `progress`. */
  function advanceFade(delta: number) {
    const { progress, duration } = fade.current
    if (progress >= 1) return
    const next = Math.min(1, progress + delta / duration)
    probe.environment?.draw(gl, (next - progress) / (1 - progress))
    fade.current.progress = next
  }

  function publish(state: number[], at: number, immediately: boolean) {
    const sinceLast = captured.current ? at - captured.current.at : Infinity
    probe.prefiltered = probe.pmrem.fromCubemap(probe.target.texture, probe.prefiltered)
    captured.current = { state, at }
    fade.current.progress = immediately ? 1 : 0
    fade.current.duration = sinceLast > SAME_CHANGE ? FADE.first : MathUtils.clamp(sinceLast, FADE.min, FADE.max)
    if (immediately) probe.environment?.draw(gl, 1)
  }

  return <mesh geometry={shell.geometry} layers={PROBE_LAYER} material={shell.materials} />
}
