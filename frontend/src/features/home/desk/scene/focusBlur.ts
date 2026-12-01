import { BlendFunction, Effect, EffectAttribute, ShaderPass } from 'postprocessing'
import {
  HalfFloatType,
  LinearFilter,
  ShaderMaterial,
  Uniform,
  Vector2,
  WebGLRenderTarget,
  type PerspectiveCamera,
  type Texture,
  type WebGLRenderer,
} from 'three'

/**
 * Depth of field for the desk, far field only: whatever lies beyond the focus
 * band blurs, growing with distance. The camera always looks down at its
 * subject, so nothing stands between them to blur.
 *
 * The color is scaled down to half resolution, keeping only pixels behind the
 * focus band (weighted by how far behind), then blurred at a quarter and an
 * eighth of the resolution. The image composites the blurred background by
 * depth. Because the in-focus pixels are left out before blurring, the subject
 * never smears into the background behind it.
 *
 * Much cheaper than a bokeh gather: one full-resolution read, a few small
 * passes, and two lookups in the composite.
 */

const vertexShader = /* glsl */ `
varying vec2 vUv;
void main() {
  vUv = position.xy * 0.5 + 0.5;
  gl_Position = vec4(position.xy, 1.0, 1.0);
}`

/** Shared by the prepare pass and the composite: how blurred a pixel at this view depth is, 0…1. */
const cocGlsl = /* glsl */ `
uniform float focusDistance;
uniform float focusRange;
uniform float falloff;
float farBlur(float viewDistance) {
  return smoothstep(focusDistance + focusRange, focusDistance + focusRange + falloff, viewDistance);
}`

/** Half resolution: background color premultiplied by its blur, the blur in alpha. */
const prepareShader = /* glsl */ `
#include <packing>
uniform sampler2D inputBuffer;
uniform sampler2D depthBuffer;
uniform vec2 texel;
uniform float cameraNear;
uniform float cameraFar;
varying vec2 vUv;
${cocGlsl}
vec4 tap(vec2 uv) {
  float depth = texture2D(depthBuffer, uv).r;
  float weight = farBlur(-perspectiveDepthToViewZ(depth, cameraNear, cameraFar));
  return vec4(texture2D(inputBuffer, uv).rgb * weight, weight);
}
void main() {
  vec2 o = texel * 0.5;
  gl_FragColor = 0.25 * (tap(vUv + vec2(-o.x, -o.y)) + tap(vUv + vec2(o.x, -o.y)) + tap(vUv + vec2(-o.x, o.y)) + tap(vUv + vec2(o.x, o.y)));
}`

/** A 9-tap Gaussian along one direction, as five bilinear taps. */
const blurShader = /* glsl */ `
uniform sampler2D inputBuffer;
uniform vec2 direction;
varying vec2 vUv;
void main() {
  vec2 a = direction * 1.3846153846;
  vec2 b = direction * 3.2307692308;
  gl_FragColor = texture2D(inputBuffer, vUv) * 0.2270270270
    + (texture2D(inputBuffer, vUv + a) + texture2D(inputBuffer, vUv - a)) * 0.3162162162
    + (texture2D(inputBuffer, vUv + b) + texture2D(inputBuffer, vUv - b)) * 0.0702702703;
}`

const compositeShader = /* glsl */ `
uniform sampler2D nearBlur;
uniform sampler2D wideBlur;
uniform float strength;
${cocGlsl}
void mainImage(const in vec4 inputColor, const in vec2 uv, const in float depth, out vec4 outputColor) {
  float blur = farBlur(-getViewZ(depth)) * strength;
  vec4 near = texture2D(nearBlur, uv);
  vec4 wide = texture2D(wideBlur, uv);
  vec3 background = mix(near.rgb / max(near.a, 1e-4), wide.rgb / max(wide.a, 1e-4), smoothstep(0.35, 1.0, blur));
  // Where nothing nearby is background, there is nothing to blur toward.
  float coverage = smoothstep(0.0, 0.08, max(near.a, wide.a));
  outputColor = vec4(mix(inputColor.rgb, background, smoothstep(0.0, 0.6, blur) * coverage), inputColor.a);
}`

function target(type = HalfFloatType) {
  return new WebGLRenderTarget(1, 1, { type, depthBuffer: false, minFilter: LinearFilter, magFilter: LinearFilter })
}

function fullscreen(fragmentShader: string, uniforms: Record<string, Uniform>) {
  const material = new ShaderMaterial({ uniforms, vertexShader, fragmentShader, depthTest: false, depthWrite: false })
  return { material, pass: new ShaderPass(material) }
}

export class FocusBlurEffect extends Effect {
  private readonly half = target()
  private readonly quarter = target()
  private readonly quarterSwap = target()
  private readonly eighth = target()
  private readonly eighthSwap = target()
  private readonly focus = {
    focusDistance: new Uniform(1),
    focusRange: new Uniform(0.1),
    falloff: new Uniform(0.3),
  }
  private readonly prepare = fullscreen(prepareShader, {
    inputBuffer: new Uniform(null),
    depthBuffer: new Uniform(null),
    texel: new Uniform(new Vector2()),
    cameraNear: new Uniform(0.1),
    cameraFar: new Uniform(30),
    ...this.focus,
  })
  private readonly blur = fullscreen(blurShader, { inputBuffer: new Uniform(null), direction: new Uniform(new Vector2()) })

  constructor(private readonly camera: PerspectiveCamera) {
    super('FocusBlurEffect', compositeShader, {
      attributes: EffectAttribute.DEPTH,
      blendFunction: BlendFunction.SRC,
      uniforms: new Map<string, Uniform>([['nearBlur', new Uniform(null)], ['wideBlur', new Uniform(null)], ['strength', new Uniform(1)]]),
    })
    // The composite reads the same focus uniforms as the prepare pass.
    for (const [name, uniform] of Object.entries(this.focus)) this.uniforms.set(name, uniform)
    this.uniforms.get('nearBlur')!.value = this.quarter.texture
    this.uniforms.get('wideBlur')!.value = this.eighth.texture
  }

  /** Focus at this view distance, sharp for `range` behind it, fully blurred `falloff` beyond that. */
  setFocus(distance: number, range: number, falloff: number, strength: number) {
    this.focus.focusDistance.value = distance
    this.focus.focusRange.value = range
    this.focus.falloff.value = falloff
    this.uniforms.get('strength')!.value = strength
  }

  override setDepthTexture(depthTexture: Texture) {
    this.prepare.material.uniforms.depthBuffer.value = depthTexture
  }

  override update(renderer: WebGLRenderer, inputBuffer: WebGLRenderTarget) {
    const uniforms = this.prepare.material.uniforms
    uniforms.cameraNear.value = this.camera.near
    uniforms.cameraFar.value = this.camera.far
    this.prepare.pass.render(renderer, inputBuffer, this.half)
    const direction = this.blur.material.uniforms.direction.value as Vector2
    // Quarter resolution: down from half and across, then up.
    direction.set(1 / this.quarter.width, 0)
    this.blur.pass.render(renderer, this.half, this.quarterSwap)
    direction.set(0, 1 / this.quarter.height)
    this.blur.pass.render(renderer, this.quarterSwap, this.quarter)
    // Eighth resolution, from the blurred quarter.
    direction.set(1 / this.eighth.width, 0)
    this.blur.pass.render(renderer, this.quarter, this.eighthSwap)
    direction.set(0, 1 / this.eighth.height)
    this.blur.pass.render(renderer, this.eighthSwap, this.eighth)
  }

  override setSize(width: number, height: number) {
    const size = (divisor: number) => [Math.max(1, Math.round(width / divisor)), Math.max(1, Math.round(height / divisor))] as const
    this.half.setSize(...size(2))
    this.quarter.setSize(...size(4))
    this.quarterSwap.setSize(...size(4))
    this.eighth.setSize(...size(8))
    this.eighthSwap.setSize(...size(8))
    ;(this.prepare.material.uniforms.texel.value as Vector2).set(1 / width, 1 / height)
  }

  override dispose() {
    super.dispose()
    for (const renderTarget of [this.half, this.quarter, this.quarterSwap, this.eighth, this.eighthSwap]) renderTarget.dispose()
    this.prepare.pass.dispose()
    this.blur.pass.dispose()
  }
}
