import { BlendFunction, Effect, EffectAttribute, ShaderPass } from 'postprocessing'
import {
  HalfFloatType,
  LinearFilter,
  Matrix4,
  NearestFilter,
  ShaderMaterial,
  Uniform,
  Vector2,
  WebGLRenderTarget,
  type MagnificationTextureFilter,
  type PerspectiveCamera,
  type Texture,
  type WebGLRenderer,
} from 'three'

/**
 * Ambient occlusion in the corners and crevices of the desk, at half resolution.
 *
 * Each half-resolution pixel rebuilds its position and normal from the depth
 * buffer and gathers a spiral of nearby points (the scalable ambient obscurance
 * estimator: points above the surface's plane and within the radius occlude it).
 * The spiral turns per pixel, and a depth-aware blur removes the pattern. The
 * image is darkened in the main effect pass, upsampled by depth so the shading
 * never bleeds across an object's edge.
 */

const vertexShader = /* glsl */ `
varying vec2 vUv;
void main() {
  vUv = position.xy * 0.5 + 0.5;
  gl_Position = vec4(position.xy, 1.0, 1.0);
}`

const SAMPLES = 12

const occlusionShader = /* glsl */ `
uniform sampler2D depthBuffer;
uniform mat4 projectionInverse;
uniform vec2 texel;
uniform vec2 size;
uniform float radius;
uniform float projection;
varying vec2 vUv;

vec3 viewPosition(vec2 uv) {
  float depth = texture2D(depthBuffer, uv).r;
  vec4 view = projectionInverse * vec4(uv * 2.0 - 1.0, depth * 2.0 - 1.0, 1.0);
  return view.xyz / view.w;
}

float noise(vec2 position) {
  return fract(52.9829189 * fract(dot(position, vec2(0.06711056, 0.00583715))));
}

void main() {
  vec3 center = viewPosition(vUv);
  if (-center.z > 25.0) {
    gl_FragColor = vec4(1.0, -center.z, 0.0, 1.0);
    return;
  }
  // The normal from the flatter side in each direction, so edges don't bend it.
  vec3 left = center - viewPosition(vUv - vec2(texel.x, 0.0));
  vec3 right = viewPosition(vUv + vec2(texel.x, 0.0)) - center;
  vec3 down = center - viewPosition(vUv - vec2(0.0, texel.y));
  vec3 up = viewPosition(vUv + vec2(0.0, texel.y)) - center;
  vec3 dx = abs(left.z) < abs(right.z) ? left : right;
  vec3 dy = abs(down.z) < abs(up.z) ? down : up;
  vec3 normal = normalize(cross(dx, dy));

  // The radius in this pass's pixels, at this depth.
  float spread = radius * projection / -center.z;
  float phi = noise(vUv * size) * 6.2831853;
  float radius2 = radius * radius;
  float sum = 0.0;
  for (int i = 0; i < ${SAMPLES}; i++) {
    float alpha = (float(i) + 0.5) / float(${SAMPLES});
    float angle = alpha * 43.98229715 + phi; // seven turns of the spiral
    vec2 offset = vec2(cos(angle), sin(angle)) * max(alpha * spread, 1.0);
    vec3 v = viewPosition(vUv + offset / size) - center;
    float vv = dot(v, v);
    float f = max(radius2 - vv, 0.0);
    sum += f * f * f * max((dot(v, normal) - 0.003) / (vv + 0.04 * radius2), 0.0);
  }
  // Normalized by the radius, so the shading doesn't depend on the scene's scale.
  float r3 = radius2 * radius;
  float occlusion = max(0.0, 1.0 - sum * radius * (2.0 / float(${SAMPLES})) / (r3 * r3));
  gl_FragColor = vec4(occlusion, -center.z, 0.0, 1.0);
}`

/** Depth-aware blur along one direction; g holds the view depth in meters. */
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
      vec2 tap = texture2D(inputBuffer, vUv + direction * float(i * side)).rg;
      float weight = exp(-0.12 * float(i * i)) * max(0.0, 1.0 - abs(tap.g - center.g) / (0.02 * center.g));
      sum += tap.r * weight;
      weights += weight;
    }
  }
  gl_FragColor = vec4(sum / weights, center.g, 0.0, 1.0);
}`

/** Joint bilateral upsample: of the four nearest half-resolution texels, those at this pixel's depth count. */
const compositeShader = /* glsl */ `
uniform sampler2D occlusion;
uniform vec2 occlusionSize;
uniform float intensity;
void mainImage(const in vec4 inputColor, const in vec2 uv, const in float depth, out vec4 outputColor) {
  float z = -getViewZ(depth);
  vec2 st = uv * occlusionSize - 0.5;
  vec2 base = floor(st);
  vec2 f = st - base;
  float sum = 0.0;
  float weights = 0.0;
  for (int y = 0; y <= 1; y++) {
    for (int x = 0; x <= 1; x++) {
      vec2 tap = texture2D(occlusion, (base + vec2(x, y) + 0.5) / occlusionSize).rg;
      float bilinear = (x == 0 ? 1.0 - f.x : f.x) * (y == 0 ? 1.0 - f.y : f.y);
      float weight = bilinear * (1.0 / (1e-3 + abs(tap.g - z) / z)) + 1e-5;
      sum += tap.r * weight;
      weights += weight;
    }
  }
  float ao = sum / weights;
  outputColor = vec4(inputColor.rgb * mix(1.0, ao, intensity), inputColor.a);
}`

function target(filter: MagnificationTextureFilter = LinearFilter) {
  return new WebGLRenderTarget(1, 1, { type: HalfFloatType, depthBuffer: false, minFilter: filter, magFilter: filter })
}

function fullscreen(fragmentShader: string, uniforms: Record<string, Uniform>) {
  const material = new ShaderMaterial({ uniforms, vertexShader, fragmentShader, depthTest: false, depthWrite: false })
  return { material, pass: new ShaderPass(material) }
}

export class AmbientOcclusionEffect extends Effect {
  private readonly occlusion = fullscreen(occlusionShader, {
    depthBuffer: new Uniform(null),
    projectionInverse: new Uniform(new Matrix4()),
    texel: new Uniform(new Vector2()),
    size: new Uniform(new Vector2(1, 1)),
    radius: new Uniform(0.05),
    projection: new Uniform(1),
  })
  private readonly blur = fullscreen(blurShader, { inputBuffer: new Uniform(null), direction: new Uniform(new Vector2()) })
  private readonly raw = target(NearestFilter)
  private readonly swap = target(NearestFilter)
  private readonly result = target(NearestFilter)

  constructor(
    private readonly camera: PerspectiveCamera,
    { radius, intensity }: { radius: number; intensity: number },
  ) {
    super('AmbientOcclusionEffect', compositeShader, {
      attributes: EffectAttribute.DEPTH,
      blendFunction: BlendFunction.SRC,
      uniforms: new Map<string, Uniform>([
        ['occlusion', new Uniform(null)],
        ['occlusionSize', new Uniform(new Vector2(1, 1))],
        ['intensity', new Uniform(intensity)],
      ]),
    })
    this.occlusion.material.uniforms.radius.value = radius
    this.uniforms.get('occlusion')!.value = this.result.texture
  }

  override setDepthTexture(depthTexture: Texture) {
    this.occlusion.material.uniforms.depthBuffer.value = depthTexture
  }

  override update(renderer: WebGLRenderer) {
    const uniforms = this.occlusion.material.uniforms
    ;(uniforms.projectionInverse.value as Matrix4).copy(this.camera.projectionMatrixInverse)
    // Pixels per meter at one meter's depth, in this pass's resolution.
    uniforms.projection.value = this.raw.height / (2 * Math.tan((this.camera.fov * Math.PI) / 360))
    this.occlusion.pass.render(renderer, null, this.raw)
    const direction = this.blur.material.uniforms.direction.value as Vector2
    direction.set(1 / this.raw.width, 0)
    this.blur.pass.render(renderer, this.raw, this.swap)
    direction.set(0, 1 / this.raw.height)
    this.blur.pass.render(renderer, this.swap, this.result)
  }

  override setSize(width: number, height: number) {
    const w = Math.max(1, Math.round(width / 2))
    const h = Math.max(1, Math.round(height / 2))
    for (const renderTarget of [this.raw, this.swap, this.result]) renderTarget.setSize(w, h)
    ;(this.occlusion.material.uniforms.size.value as Vector2).set(w, h)
    ;(this.occlusion.material.uniforms.texel.value as Vector2).set(1 / width, 1 / height)
    ;(this.uniforms.get('occlusionSize')!.value as Vector2).set(w, h)
  }

  override dispose() {
    super.dispose()
    for (const renderTarget of [this.raw, this.swap, this.result]) renderTarget.dispose()
    this.occlusion.pass.dispose()
    this.blur.pass.dispose()
  }
}
