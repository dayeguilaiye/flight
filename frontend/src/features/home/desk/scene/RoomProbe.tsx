import { useEffect, useLayoutEffect, useMemo, useRef } from 'react'
import { useFrame, useThree } from '@react-three/fiber'
import {
  BackSide,
  BoxGeometry,
  Color,
  CubeCamera,
  HalfFloatType,
  MeshBasicMaterial,
  PMREMGenerator,
  ShaderMaterial,
  WebGLCubeRenderTarget,
  type Camera,
  type Scene,
  type WebGLRenderer,

} from 'three'
import { palette } from '../palette'
import { useDeskStage, type DeskStage } from '../stage'
import { WALL_Z } from './roomLayout'

/** Only the probe sees this layer: the rest of the room, which the camera never shows. */
export const PROBE_LAYER = 1

/** Above the middle of the desk, clear of everything on it. */
const PROBE_POSITION = [-0.08, 0.44, 0.06] as const
const PROBE_SIZE = 128
/** While the light changes, the room is captured again at most this often (seconds). */
const MIN_INTERVAL = 0.15
/** How far the light may drift from the last capture before it is captured again. */
const TOLERANCE = 0.02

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
 * Reflections and ambient light from the room itself: a cube camera above the desk
 * renders the scene (and the walls only it can see), and PMREM turns it into
 * `scene.environment`. Captured again whenever the light changes.
 */
export function RoomProbe() {
  const { gl, scene } = useThree()
  const stage = useDeskStage()
  const shell = useMemo(createShell, [])
  const probe = useMemo(() => {
    const target = new WebGLCubeRenderTarget(PROBE_SIZE, { type: HalfFloatType })
    const camera = new CubeCamera(0.02, 20, target)
    camera.position.set(...PROBE_POSITION)
    camera.layers.enable(PROBE_LAYER)
    const pmrem = new PMREMGenerator(gl)
    pmrem.compileCubemapShader()
    return { target, camera, pmrem, environment: null as WebGLCubeRenderTarget | null }
  }, [gl])
  const captured = useRef<{ state: number[]; at: number } | null>(null)
  /** A capture in progress: the next cube face to draw, and the light it captures. */
  const pending = useRef<{ face: number; state: number[] } | null>(null)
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
    probe.environment = probe.pmrem.fromCubemap(probe.target.texture, probe.environment)
    scene.environment = probe.environment.texture
  }, [gl, probe, scene])

  useEffect(
    () => () => {
      if (scene.environment === probe.environment?.texture) scene.environment = null
      probe.environment?.dispose()
      probe.target.dispose()
      probe.pmrem.dispose()
      shell.geometry.dispose()
      shell.material.dispose()
      shell.hidden.dispose()
    },
    [probe, scene, shell],
  )

  useFrame(({ clock }) => {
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
      const capture = pending.current
      if (capture) {
        // One face per frame keeps a re-capture from stalling a frame; the faces are blurred together anyway.
        if (capture.face < 6) {
          renderFace(gl, scene, probe.camera, capture.face)
          capture.face += 1
        } else {
          publish(capture.state, clock.elapsedTime)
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
          publish(state, clock.elapsedTime)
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

  function publish(state: number[], at: number) {
    probe.environment = probe.pmrem.fromCubemap(probe.target.texture, probe.environment)
    scene.environment = probe.environment.texture
    captured.current = { state, at }
  }

  return <mesh geometry={shell.geometry} layers={PROBE_LAYER} material={shell.materials} />
}
