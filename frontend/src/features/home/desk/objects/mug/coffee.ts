import { BufferAttribute, CanvasTexture, MeshStandardMaterial, SRGBColorSpace, Vector3 } from 'three'
import { palette } from '../../palette'
import { PROBE_POSITION } from '../../scene/RoomProbe'
import { WALL_Z, WINDOW } from '../../scene/roomLayout'
import { revolve, type ProfilePoint } from '../revolve'
import { HEIGHT, INNER_RADIUS } from './geometry'

/**
 * The surface, one unit in radius (the mug scales it to the wall): slightly
 * dished, and climbing the wall in the last two millimeters.
 */
export function createCoffeeGeometry() {
  const radii = [0, 0.2, 0.4, 0.55, 0.68, 0.78, 0.85, 0.89, 0.92, 0.94, 0.96, 0.975, 0.99, 1]
  const profile = radii.map((r): ProfilePoint => [r, 0.0014 * r * r + 0.0013 * Math.exp((r - 1) / 0.055)]).reverse()
  const geometry = revolve(profile, 72)
  const position = geometry.getAttribute('position')
  const uv = new Float32Array(position.count * 2)
  for (let index = 0; index < position.count; index += 1) uv.set([position.getX(index) * 0.5 + 0.5, position.getZ(index) * 0.5 + 0.5], index * 2)
  geometry.setAttribute('uv', new BufferAttribute(uv, 2))
  return geometry
}

/** Black coffee seen from above: nearly even, with a broken ring of crema and fine bubbles against the wall. */
function createCoffeeTexture() {
  const size = 512
  const canvas = document.createElement('canvas')
  canvas.width = size
  canvas.height = size
  const context = canvas.getContext('2d')
  if (!context) throw new Error('2D canvas is unavailable')
  let seed = 7
  const random = () => {
    seed = (seed * 16807) % 2147483647
    return seed / 2147483647
  }
  context.translate(size / 2, size / 2)
  const radius = size / 2
  context.fillStyle = palette.coffee
  context.fillRect(-radius, -radius, size, size)
  // Thinner against the wall, so the brew shows amber there.
  const amber = context.createRadialGradient(0, 0, radius * 0.86, 0, 0, radius)
  amber.addColorStop(0, 'rgba(142, 84, 42, 0)')
  amber.addColorStop(0.65, 'rgba(142, 84, 42, 0.5)')
  amber.addColorStop(1, 'rgba(186, 128, 74, 0.95)')
  context.fillStyle = amber
  context.fillRect(-radius, -radius, size, size)
  // Bubbles gather in drifts rather than spreading evenly.
  for (let index = 0; index < 900; index += 1) {
    const angle = random() * Math.PI * 2
    const drift = 0.5 + 0.3 * Math.sin(angle * 2 + 1) + 0.2 * Math.sin(angle * 5)
    if (random() > drift) continue
    const distance = radius * (0.985 - random() ** 2 * 0.07 * (0.4 + drift))
    const bubble = 0.9 + random() ** 4 * 3.2
    const x = Math.cos(angle) * distance
    const y = Math.sin(angle) * distance
    context.fillStyle = 'rgba(176, 120, 70, 0.55)'
    context.beginPath()
    context.arc(x, y, bubble, 0, Math.PI * 2)
    context.fill()
    context.strokeStyle = 'rgba(206, 156, 104, 0.6)'
    context.lineWidth = 0.9
    context.stroke()
  }
  const texture = new CanvasTexture(canvas)
  texture.colorSpace = SRGBColorSpace
  texture.anisotropy = 8
  return texture
}

/** Where the room is captured for reflections. */
const PROBE = `vec3(${PROBE_POSITION.map((value) => value.toFixed(3)).join(', ')})`

/**
 * The environment map is what the room looks like from above the desk, as if it
 * were infinitely far away; on a flat liquid that gives one flat tone. Here the
 * reflected ray is followed to the real wall (or to the inside of the cup), so
 * the window lands where it should and slides as the level or the camera moves.
 */
const reflectionGlsl = /* glsl */ `
uniform vec3 cup;
uniform vec2 ripple;
vec3 coffeeReflection(vec3 viewDir, vec3 surfaceNormal, float surfaceRoughness) {
  vec3 at = cameraPosition - transformDirectionByInverseViewMatrix(viewDir, viewMatrix) * length(vViewPosition);
  vec3 ray = transformDirectionByInverseViewMatrix(reflect(-viewDir, surfaceNormal), viewMatrix);
  // Out through the mouth of the cup, or into its wall?
  vec2 q = at.xz - cup.xz;
  float a = max(dot(ray.xz, ray.xz), 1e-5);
  float b = dot(q, ray.xz);
  float leaves = (sqrt(max(b * b - a * (dot(q, q) - ${(INNER_RADIUS * INNER_RADIUS).toFixed(7)}), 0.0)) - b) / a;
  float open = smoothstep(-0.0015, 0.0015, at.y + ray.y * leaves - cup.y);
  // The room as a box: its back wall, ceiling, front and sides.
  vec3 far = vec3(ray.x > 0.0 ? 3.0 : -3.0, 2.4, ray.z > 0.0 ? 3.0 : ${WALL_Z.toFixed(2)});
  vec3 reach = abs((far - at) / (abs(ray) + 1e-5));
  float distance = min(reach.x, min(reach.y, reach.z));
  vec3 hit = at + ray * distance;
  vec2 inside = smoothstep(vec2(${WINDOW.left.toFixed(2)}, ${WINDOW.bottom.toFixed(2)}), vec2(${WINDOW.left.toFixed(2)}, ${WINDOW.bottom.toFixed(2)}) + 0.012, hit.xy)
    * (1.0 - smoothstep(vec2(${WINDOW.right.toFixed(2)}, ${WINDOW.top.toFixed(2)}) - 0.012, vec2(${WINDOW.right.toFixed(2)}, ${WINDOW.top.toFixed(2)}), hit.xy));
  float window = ray.z < 0.0 && reach.z <= distance ? inside.x * inside.y : 0.0;
  // The coffee looks up at open sky. The probe hangs higher and would see rooftops through the same
  // spot on the glass, or the end of the painted sky higher up, so look at the band in between.
  hit.y = mix(hit.y, mix(0.3, 0.45, smoothstep(0.45, 0.85, ray.y)), window);
  vec3 toRoom = hit - ${PROBE};
  vec3 room = textureLod(envMap, envMapRotation * normalize(toRoom), roughnessToMip(surfaceRoughness)).rgb;
  // A photograph would hold the bright window and let the dim ceiling go.
  // Brightest where the desk's usual view looks; fading toward the skyline and, seen from above, overhead.
  room *= mix(0.7, mix(0.8, 8.0, smoothstep(0.5, 0.76, ray.y) * (1.0 - 0.8 * smoothstep(0.74, 0.9, ray.y))), window);
  // On brown coffee a pure blue sky would look like ink; the brew warms what it mirrors.
  room = mix(room, dot(room, vec3(0.2126, 0.7152, 0.0722)) * vec3(1.16, 1.0, 0.82), window * 0.75);
  vec3 wall = textureLod(envMap, envMapRotation * vec3(0.0, 1.0, 0.0), ENVMAP_MAX_LOD).rgb * vec3(0.62, 0.52, 0.4);
  return mix(wall, room, open) * envMapIntensity;
}
`

export type CoffeeUniforms = {
  /** The middle of the cup's mouth, in world space. */
  cup: { value: Vector3 }
  /** Ripples: height of the disturbance and its phase. */
  ripple: { value: { x: number; y: number } }
}

export function createCoffeeMaterial() {
  const uniforms: CoffeeUniforms = { cup: { value: new Vector3(0, HEIGHT, 0) }, ripple: { value: { x: 0, y: 0 } } }
  const map = createCoffeeTexture()
  const material = new MeshStandardMaterial({ map, roughness: 0.07 })
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms)
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <envmap_physical_pars_fragment>', `#include <envmap_physical_pars_fragment>\n${reflectionGlsl}`)
      .replace(
        '#include <normal_fragment_maps>',
        /* glsl */ `#include <normal_fragment_maps>
        {
          // Two crossing sets of waves, rocking from wall to wall.
          vec2 across = vMapUv * 2.0 - 1.0;
          vec2 slope = vec2(cos(across.x * 5.0 + ripple.y) + 0.4 * cos(across.y * 9.0 - ripple.y * 1.3), 0.7 * cos(across.y * 6.0 + ripple.y * 0.8));
          normal = normalize(normal + mat3(viewMatrix) * vec3(slope.x, 0.0, slope.y) * ripple.x);
        }`,
      )
      .replace(
        '#include <lights_fragment_maps>',
        /* glsl */ `#include <lights_fragment_maps>
        radiance = coffeeReflection(geometryViewDir, geometryNormal, material.roughness);`,
      )
  }
  material.customProgramCacheKey = () => 'desk-coffee'
  return { material, map, uniforms }
}
