import {
  LinearFilter,
  LinearMipmapLinearFilter,
  Mesh,
  OrthographicCamera,
  PlaneGeometry,
  RepeatWrapping,
  ShaderMaterial,
  Vector4,
  WebGLRenderTarget,
  type Material,
  type WebGLProgramParametersWithUniforms,
  type WebGLRenderer,
} from 'three'
import { noiseGlsl, recipes, type SurfaceKind } from './recipes'

export type { SurfaceKind } from './recipes'

const SIZE = 512

type SurfaceUniforms = {
  surfaceDetail: { value: WebGLRenderTarget['texture'] }
  /** x: tiles per meter, y: normal strength, z: macro variation, w: unused. */
  surfaceShape: { value: Vector4 }
  /** Albedo multiplier range, then roughness multiplier range. */
  surfaceRanges: { value: Vector4 }
}

type Surface = { target: WebGLRenderTarget; uniforms: SurfaceUniforms }

/** One detail texture per kind for the whole page; filled on the GPU by `generateSurfaces`. */
const surfaces = new Map<SurfaceKind, Surface>()

function surface(kind: SurfaceKind): Surface {
  let entry = surfaces.get(kind)
  if (!entry) {
    const recipe = recipes[kind]
    const target = new WebGLRenderTarget(SIZE, SIZE, {
      depthBuffer: false,
      generateMipmaps: true,
      minFilter: LinearMipmapLinearFilter,
      magFilter: LinearFilter,
      wrapS: RepeatWrapping,
      wrapT: RepeatWrapping,
    })
    target.texture.name = `surface-${kind}`
    entry = {
      target,
      uniforms: {
        surfaceDetail: { value: target.texture },
        surfaceShape: { value: new Vector4(1 / recipe.tile, 1, recipe.macro, 0) },
        surfaceRanges: { value: new Vector4(recipe.albedo[0], recipe.albedo[1], recipe.roughness[0], recipe.roughness[1]) },
      },
    }
    surfaces.set(kind, entry)
  }
  return entry
}

const generatorVertex = /* glsl */ `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = vec4(position.xy, 0.0, 1.0);
}`

function generatorFragment(kind: SurfaceKind) {
  return /* glsl */ `
precision highp float;
precision highp int;
uniform float texel;
uniform float bump;
varying vec2 vUv;
${noiseGlsl}
${recipes[kind].glsl}
void main() {
  vec2 uv = vUv;
  float left = surfaceHeight(uv - vec2(texel, 0.0));
  float right = surfaceHeight(uv + vec2(texel, 0.0));
  float down = surfaceHeight(uv - vec2(0.0, texel));
  float up = surfaceHeight(uv + vec2(0.0, texel));
  vec2 slope = vec2(right - left, up - down) * 0.5 / texel;
  vec3 normal = normalize(vec3(-slope * bump, 1.0));
  gl_FragColor = vec4(clamp(surfaceAlbedo(uv), 0.0, 1.0), clamp(surfaceRoughness(uv), 0.0, 1.0), normal.xy * 0.5 + 0.5);
}`
}

/**
 * Draws every kind's detail texture with this renderer, before the first frame;
 * mipmaps are built as each target is rendered. Pair with `releaseSurfaces` when
 * the canvas goes away, so the textures don't hold on to its renderer.
 */
export function generateSurfaces(gl: WebGLRenderer) {
  const camera = new OrthographicCamera(-1, 1, 1, -1, 0, 1)
  const geometry = new PlaneGeometry(2, 2)
  const quad = new Mesh(geometry)
  const anisotropy = Math.min(16, gl.capabilities.getMaxAnisotropy())
  const previous = gl.getRenderTarget()
  for (const kind of Object.keys(recipes) as SurfaceKind[]) {
    const { target } = surface(kind)
    target.texture.anisotropy = anisotropy
    const material = new ShaderMaterial({
      uniforms: { texel: { value: 1 / SIZE }, bump: { value: recipes[kind].bump } },
      vertexShader: generatorVertex,
      fragmentShader: generatorFragment(kind),
      depthTest: false,
      depthWrite: false,
    })
    quad.material = material
    gl.setRenderTarget(target)
    gl.render(quad, camera)
    material.dispose()
  }
  gl.setRenderTarget(previous)
  geometry.dispose()
}

/** Frees the detail textures; the next `generateSurfaces` draws them again. */
export function releaseSurfaces() {
  for (const { target } of surfaces.values()) target.dispose()
}

const vertexDeclarations = /* glsl */ `
varying vec3 vSurfacePosition;
varying vec3 vSurfaceNormal;
varying mat3 vSurfaceToView;
`

/**
 * Object-space position in meters (the object's scale applied), its normal, and
 * the object's rotation into view space. The detail is measured in meters, so its
 * tilt is only rotated: three's normal matrix would scale it by one over the
 * object's scale (a few-millimeter pebble would get hundreds of times the relief).
 */
const vertexMain = /* glsl */ `
mat3 surfaceBasis = mat3(modelViewMatrix);
#ifdef USE_INSTANCING
  surfaceBasis = surfaceBasis * mat3(instanceMatrix);
#endif
// Guarded: a growing leaf starts out flat along one axis.
vec3 surfaceScale = max(vec3(length(surfaceBasis[0]), length(surfaceBasis[1]), length(surfaceBasis[2])), vec3(1e-6));
vSurfacePosition = position * surfaceScale;
vSurfaceNormal = normal;
vSurfaceToView = mat3(surfaceBasis[0] / surfaceScale.x, surfaceBasis[1] / surfaceScale.y, surfaceBasis[2] / surfaceScale.z);
`

const fragmentDeclarations = /* glsl */ `
uniform sampler2D surfaceDetail;
uniform vec4 surfaceShape;
uniform vec4 surfaceRanges;
varying vec3 vSurfacePosition;
varying vec3 vSurfaceNormal;
varying mat3 vSurfaceToView;
`

/** Triplanar samples of the detail texture, projected along the object's own axes. */
const fragmentSample = /* glsl */ `
vec3 surfaceAxis = normalize(vSurfaceNormal);
vec3 surfaceWeight = pow(abs(surfaceAxis), vec3(4.0));
surfaceWeight /= surfaceWeight.x + surfaceWeight.y + surfaceWeight.z;
vec3 surfacePoint = vSurfacePosition * surfaceShape.x;
vec4 surfaceX = texture2D(surfaceDetail, surfacePoint.zy);
vec4 surfaceY = texture2D(surfaceDetail, surfacePoint.xz);
vec4 surfaceZ = texture2D(surfaceDetail, surfacePoint.xy);
vec2 surfaceTone = surfaceX.rg * surfaceWeight.x + surfaceY.rg * surfaceWeight.y + surfaceZ.rg * surfaceWeight.z;
if (surfaceShape.z > 0.0) {
  // Large surfaces: the same texture, much larger, along the dominant axis.
  vec3 surfaceBroad = surfacePoint * 0.09 + 0.37;
  vec2 surfaceBroadUv = surfaceWeight.x > max(surfaceWeight.y, surfaceWeight.z) ? surfaceBroad.zy : (surfaceWeight.y > surfaceWeight.z ? surfaceBroad.xz : surfaceBroad.xy);
  vec2 surfaceMacro = texture2D(surfaceDetail, surfaceBroadUv).rg;
  surfaceTone = clamp(surfaceTone + (surfaceMacro - 0.5) * surfaceShape.z, 0.0, 1.0);
}
`

const fragmentAlbedo = /* glsl */ `
diffuseColor.rgb *= mix(surfaceRanges.x, surfaceRanges.y, surfaceTone.x);
`

const fragmentRoughness = /* glsl */ `
roughnessFactor = clamp(roughnessFactor * mix(surfaceRanges.z, surfaceRanges.w, surfaceTone.y), 0.02, 1.0);
`

const fragmentNormal = /* glsl */ `
{
  vec2 surfaceNX = (surfaceX.ba * 2.0 - 1.0) * surfaceShape.y;
  vec2 surfaceNY = (surfaceY.ba * 2.0 - 1.0) * surfaceShape.y;
  vec2 surfaceNZ = (surfaceZ.ba * 2.0 - 1.0) * surfaceShape.y;
  // Each projection's tangent slope, in object space, blended like the samples.
  vec3 surfaceTilt = vec3(0.0, surfaceNX.y, surfaceNX.x) * surfaceWeight.x
    + vec3(surfaceNY.x, 0.0, surfaceNY.y) * surfaceWeight.y
    + vec3(surfaceNZ.x, surfaceNZ.y, 0.0) * surfaceWeight.z;
  normal = normalize(normal + faceDirection * (vSurfaceToView * surfaceTilt));
}
// Specular anti-aliasing: where the normal turns quickly within a pixel, widen the highlight instead of letting it sparkle.
{
  vec3 surfaceDx = dFdx(normal);
  vec3 surfaceDy = dFdy(normal);
  float surfaceVariance = 0.25 * (dot(surfaceDx, surfaceDx) + dot(surfaceDy, surfaceDy));
  roughnessFactor = sqrt(clamp(roughnessFactor * roughnessFactor + min(2.0 * surfaceVariance, 0.18), 0.0, 1.0));
}
`

/** Adds a kind's surface detail to a standard material's shaders, in `onBeforeCompile`. */
export function patchSurface(shader: WebGLProgramParametersWithUniforms, kind: SurfaceKind) {
  Object.assign(shader.uniforms, surface(kind).uniforms)
  shader.vertexShader = shader.vertexShader
    .replace('#include <common>', `#include <common>\n${vertexDeclarations}`)
    .replace('#include <project_vertex>', `#include <project_vertex>\n${vertexMain}`)
  shader.fragmentShader = shader.fragmentShader
    .replace('#include <common>', `#include <common>\n${fragmentDeclarations}`)
    .replace('#include <map_fragment>', `${fragmentSample}\n#include <map_fragment>\n${fragmentAlbedo}`)
    .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>\n${fragmentRoughness}`)
    .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>\n${fragmentNormal}`)
}

type SurfaceHooks = {
  onBeforeCompile: (shader: WebGLProgramParametersWithUniforms) => void
  customProgramCacheKey: () => string
}

const hooks = new Map<SurfaceKind, SurfaceHooks>()

/** Stable `onBeforeCompile` and cache key for a kind, so materials of one kind share programs. */
export function surfaceHooks(kind: SurfaceKind): SurfaceHooks {
  let entry = hooks.get(kind)
  if (!entry) {
    entry = { onBeforeCompile: (shader) => patchSurface(shader, kind), customProgramCacheKey: () => `desk-surface-${kind}` }
    hooks.set(kind, entry)
  }
  return entry
}

/** Adds surface detail to a material that already has its own shader patch. */
export function withSurface<T extends Material>(material: T, kind: SurfaceKind): T {
  const before = material.onBeforeCompile.bind(material)
  const key = material.customProgramCacheKey.bind(material)
  material.onBeforeCompile = (shader, renderer) => {
    before(shader, renderer)
    patchSurface(shader, kind)
  }
  material.customProgramCacheKey = () => `${key()}|desk-surface-${kind}`
  return material
}
