import { BlendFunction, Effect, EffectAttribute, ShaderPass } from 'postprocessing'
import {
  Color,
  HalfFloatType,
  LinearFilter,
  Matrix4,
  ShaderMaterial,
  Uniform,
  Vector2,
  Vector3,
  WebGLRenderTarget,
  type DirectionalLight,
  type PerspectiveCamera,
  type Texture,
  type WebGLRenderer,
} from 'three'

/**
 * Sunlight scattered by the air in the room: the beam through the window, with
 * the window bars and the blinds' slats in it.
 *
 * At half resolution, each pixel walks from the camera to the surface it sees
 * and asks the sun's shadow map, at every step, whether the sun reaches that
 * point. Only the window lets the sun in, so only its beam lights the air. A
 * Henyey–Greenstein phase brightens the beam when looking toward the sun. Air
 * within arm's length of the camera is left out, so close-ups stay clear. The
 * steps start at an offset that varies per pixel, and a depth-aware blur turns
 * that pattern into a smooth beam before it is added to the image.
 */

const vertexShader = /* glsl */ `
varying vec2 vUv;
void main() {
  vUv = position.xy * 0.5 + 0.5;
  gl_Position = vec4(position.xy, 1.0, 1.0);
}`

const STEPS = 28

const marchShader = /* glsl */ `
uniform sampler2D depthBuffer;
uniform sampler2D shadowMap;
uniform mat4 shadowMatrix;
uniform mat4 projectionInverse;
uniform mat4 cameraWorld;
uniform vec3 sunDirection;
uniform float wallZ;
uniform float maxDistance;
uniform float anisotropy;
uniform vec2 halfSize;
varying vec2 vUv;

float noise(vec2 position) {
  return fract(52.9829189 * fract(dot(position, vec2(0.06711056, 0.00583715))));
}

void main() {
  float depth = texture2D(depthBuffer, vUv).r;
  vec4 view = projectionInverse * vec4(vUv * 2.0 - 1.0, depth * 2.0 - 1.0, 1.0);
  view /= view.w;
  vec3 surface = (cameraWorld * vec4(view.xyz, 1.0)).xyz;
  vec3 origin = cameraWorld[3].xyz;
  vec3 ray = surface - origin;
  float distance = sqrt(dot(ray, ray));
  vec3 direction = ray / distance;
  float stepLength = min(distance, maxDistance) / float(${STEPS});
  float offset = noise(vUv * halfSize);

  float lit = 0.0;
  for (int i = 0; i < ${STEPS}; i++) {
    float along = stepLength * (float(i) + offset);
    vec3 point = origin + direction * along;
    // Only the air inside the room; outdoors, the sun lights everything.
    if (point.z < wallZ) break;
    vec4 coord = shadowMatrix * vec4(point, 1.0);
    coord.xyz /= coord.w;
    if (coord.x < 0.0 || coord.x > 1.0 || coord.y < 0.0 || coord.y > 1.0 || coord.z > 1.0) continue;
    // The air right in front of the camera is left out, so a close-up never looks through a veil.
    lit += step(coord.z, texture2D(shadowMap, coord.xy).r + 0.0005) * smoothstep(0.25, 0.9, along);
  }

  // Henyey–Greenstein: most light scatters forward, toward a viewer facing the sun.
  float cosine = dot(direction, sunDirection);
  float g = anisotropy;
  float phase = (1.0 - g * g) / pow(1.0 + g * g - 2.0 * g * cosine, 1.5);
  gl_FragColor = vec4(lit * stepLength * phase, distance, 0.0, 1.0);
}`

/** Depth-aware blur along one direction: samples across an edge in depth count less. */
const blurShader = /* glsl */ `
uniform sampler2D inputBuffer;
uniform vec2 direction;
varying vec2 vUv;
void main() {
  vec2 center = texture2D(inputBuffer, vUv).rg;
  float sum = center.r;
  float weights = 1.0;
  for (int i = 1; i <= 4; i++) {
    for (int side = -1; side <= 1; side += 2) {
      vec2 tap = texture2D(inputBuffer, vUv + direction * float(i * side) * 1.5).rg;
      // g is the distance to the surface, in meters.
      float weight = exp(-0.18 * float(i * i)) * (1.0 - smoothstep(0.03, 0.2, abs(tap.g - center.g)));
      sum += tap.r * weight;
      weights += weight;
    }
  }
  gl_FragColor = vec4(sum / weights, center.g, 0.0, 1.0);
}`

const compositeShader = /* glsl */ `
uniform sampler2D shafts;
uniform vec3 light;
void mainImage(const in vec4 inputColor, const in vec2 uv, out vec4 outputColor) {
  outputColor = vec4(inputColor.rgb + light * texture2D(shafts, uv).r, inputColor.a);
}`

function target() {
  return new WebGLRenderTarget(1, 1, { type: HalfFloatType, depthBuffer: false, minFilter: LinearFilter, magFilter: LinearFilter })
}

function fullscreen(fragmentShader: string, uniforms: Record<string, Uniform>) {
  const material = new ShaderMaterial({ uniforms, vertexShader, fragmentShader, depthTest: false, depthWrite: false })
  return { material, pass: new ShaderPass(material) }
}

export class LightShaftsEffect extends Effect {
  private readonly march = fullscreen(marchShader, {
    depthBuffer: new Uniform(null),
    shadowMap: new Uniform(null),
    shadowMatrix: new Uniform(new Matrix4()),
    projectionInverse: new Uniform(new Matrix4()),
    cameraWorld: new Uniform(new Matrix4()),
    sunDirection: new Uniform(new Vector3(0, 1, 0)),
    wallZ: new Uniform(-1),
    maxDistance: new Uniform(4),
    anisotropy: new Uniform(0.55),
    halfSize: new Uniform(new Vector2(1, 1)),
  })
  private readonly blur = fullscreen(blurShader, { inputBuffer: new Uniform(null), direction: new Uniform(new Vector2()) })
  private readonly marched = target()
  private readonly swap = target()
  private readonly blurred = target()
  private sun: DirectionalLight | null = null

  constructor(
    private readonly camera: PerspectiveCamera,
    wallZ: number,
  ) {
    super('LightShaftsEffect', compositeShader, {
      attributes: EffectAttribute.DEPTH,
      blendFunction: BlendFunction.SRC,
      uniforms: new Map<string, Uniform>([
        ['shafts', new Uniform(null)],
        ['light', new Uniform(new Color(0, 0, 0))],
      ]),
    })
    this.march.material.uniforms.wallZ.value = wallZ
    this.uniforms.get('shafts')!.value = this.blurred.texture
  }

  /** The light to follow and how strongly its beam shows: the sun's color times its intensity times `amount`. */
  setSun(sun: DirectionalLight | null, amount: number) {
    this.sun = sun
    const light = this.uniforms.get('light')!.value as Color
    if (sun) light.copy(sun.color).multiplyScalar(sun.intensity * amount)
    else light.setRGB(0, 0, 0)
  }

  override setDepthTexture(depthTexture: Texture) {
    this.march.material.uniforms.depthBuffer.value = depthTexture
  }

  override update(renderer: WebGLRenderer) {
    const sun = this.sun
    const shadowMap = sun?.shadow.map?.depthTexture
    const light = this.uniforms.get('light')!.value as Color
    if (!sun || !shadowMap || light.r + light.g + light.b <= 0) {
      renderer.setRenderTarget(this.blurred)
      renderer.clear(true, false, false)
      return
    }
    const uniforms = this.march.material.uniforms
    uniforms.shadowMap.value = shadowMap
    ;(uniforms.shadowMatrix.value as Matrix4).copy(sun.shadow.matrix)
    ;(uniforms.projectionInverse.value as Matrix4).copy(this.camera.projectionMatrixInverse)
    ;(uniforms.cameraWorld.value as Matrix4).copy(this.camera.matrixWorld)
    ;(uniforms.sunDirection.value as Vector3).copy(sun.position).sub(sun.target.position).normalize()
    this.march.pass.render(renderer, null, this.marched)
    const direction = this.blur.material.uniforms.direction.value as Vector2
    direction.set(1 / this.marched.width, 0)
    this.blur.pass.render(renderer, this.marched, this.swap)
    direction.set(0, 1 / this.marched.height)
    this.blur.pass.render(renderer, this.swap, this.blurred)
  }

  override setSize(width: number, height: number) {
    const w = Math.max(1, Math.round(width / 2))
    const h = Math.max(1, Math.round(height / 2))
    for (const renderTarget of [this.marched, this.swap, this.blurred]) renderTarget.setSize(w, h)
    ;(this.march.material.uniforms.halfSize.value as Vector2).set(w, h)
  }

  override dispose() {
    super.dispose()
    for (const renderTarget of [this.marched, this.swap, this.blurred]) renderTarget.dispose()
    this.march.pass.dispose()
    this.blur.pass.dispose()
  }
}
