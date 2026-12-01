import {
  LinearFilter,
  LinearMipmapLinearFilter,
  Mesh,
  OrthographicCamera,
  PlaneGeometry,
  ShaderMaterial,
  WebGLRenderTarget,
  type Texture,
  type WebGLRenderer,
} from 'three'

/** A normal map and a roughness map for the oak top, derived from its scan. */
export type WoodMaps = { normal: WebGLRenderTarget; roughness: WebGLRenderTarget; dispose: () => void }

function target(width: number, height: number) {
  return new WebGLRenderTarget(width, height, {
    depthBuffer: false,
    generateMipmaps: true,
    minFilter: LinearMipmapLinearFilter,
    magFilter: LinearFilter,
  })
}

export function createWoodMaps(width: number, height: number): WoodMaps {
  const normal = target(width, height)
  const roughness = target(width, height)
  return {
    normal,
    roughness,
    dispose: () => {
      normal.dispose()
      roughness.dispose()
    },
  }
}

const vertexShader = /* glsl */ `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = vec4(position.xy, 0.0, 1.0);
}`

const common = /* glsl */ `
uniform sampler2D scan;
uniform vec2 texel;
varying vec2 vUv;
float tone(vec2 uv) { return dot(texture2D(scan, uv).rgb, vec3(0.2126, 0.7152, 0.0722)); }
/** Lightly blurred, so single noisy pixels of the scan don't become bumps. */
float height(vec2 uv) {
  float sum = 4.0 * tone(uv);
  sum += tone(uv + vec2(texel.x, 0.0)) + tone(uv - vec2(texel.x, 0.0)) + tone(uv + vec2(0.0, texel.y)) + tone(uv - vec2(0.0, texel.y));
  return sum / 8.0;
}
`

/** Dark latewood and pores sit a little lower than the light wood. */
const normalShader = /* glsl */ `
${common}
void main() {
  float dx = height(vUv + vec2(texel.x, 0.0)) - height(vUv - vec2(texel.x, 0.0));
  float dy = height(vUv + vec2(0.0, texel.y)) - height(vUv - vec2(0.0, texel.y));
  vec3 normal = normalize(vec3(-dx * 3.0, -dy * 3.0, 1.0));
  gl_FragColor = vec4(normal * 0.5 + 0.5, 1.0);
}`

/**
 * Roughness in green, as three reads it: pores are duller than the waxed wood
 * around them, and the front edge, where arms rest, is a little polished.
 */
const roughnessShader = /* glsl */ `
${common}
void main() {
  float wood = height(vUv);
  float rough = 0.5 + 0.55 * (0.42 - wood);
  float wear = (1.0 - smoothstep(0.0, 0.32, vUv.y)) * (1.0 - smoothstep(0.12, 0.42, abs(vUv.x - 0.5)));
  rough -= 0.1 * wear;
  gl_FragColor = vec4(1.0, clamp(rough, 0.28, 0.85), 1.0, 1.0);
}`

/** Draws both maps from the scan. */
export function drawWoodMaps(gl: WebGLRenderer, scan: Texture, maps: WoodMaps) {
  const camera = new OrthographicCamera(-1, 1, 1, -1, 0, 1)
  const geometry = new PlaneGeometry(2, 2)
  const quad = new Mesh(geometry)
  const previous = gl.getRenderTarget()
  const anisotropy = Math.min(16, gl.capabilities.getMaxAnisotropy())
  for (const [renderTarget, fragmentShader] of [
    [maps.normal, normalShader],
    [maps.roughness, roughnessShader],
  ] as const) {
    const material = new ShaderMaterial({
      uniforms: { scan: { value: scan }, texel: { value: [1 / renderTarget.width, 1 / renderTarget.height] } },
      vertexShader,
      fragmentShader,
      depthTest: false,
      depthWrite: false,
    })
    renderTarget.texture.anisotropy = anisotropy
    quad.material = material
    gl.setRenderTarget(renderTarget)
    gl.render(quad, camera)
    material.dispose()
  }
  gl.setRenderTarget(previous)
  geometry.dispose()
}
