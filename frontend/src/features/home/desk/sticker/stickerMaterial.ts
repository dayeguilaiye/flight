import { DoubleSide, MeshStandardMaterial, PlaneGeometry, Vector2 } from 'three'
import type { Texture } from 'three'

export type StickerUniforms = {
  /** 0 = flat on the surface, 1 = fully curled off. */
  peel: { value: number }
  /** Unit vector in the sticker's local XY plane. The edge on this side lifts first; the fold travels toward the opposite side. */
  peelDirection: { value: Vector2 }
  /** Position of the sheen band: 0 = just before the top-left edge, 1 = just past the bottom-right edge. */
  sheenPhase: { value: number }
  /** 0..1 */
  sheenStrength: { value: number }
}

/** 1 x 1 plane in local XY (normal +Z), centered at the origin, subdivided finely enough for a smooth curl. */
export function createStickerGeometry(): PlaneGeometry {
  // 48 segments keep each step well below the curl radius (0.07) while staying light.
  return new PlaneGeometry(1, 1, 48, 48)
}

/** Lit standard material with the peel deformation and the sheen. `map` is an sRGB texture with alpha (transparent outside the round sticker). */
export function createStickerMaterial(map: Texture): { material: MeshStandardMaterial; uniforms: StickerUniforms } {
  const uniforms: StickerUniforms = {
    peel: { value: 0 },
    peelDirection: { value: new Vector2(1, 0) },
    sheenPhase: { value: 0 },
    sheenStrength: { value: 0 },
  }

  const material = new MeshStandardMaterial({
    map,
    roughness: 0.38,
    metalness: 0,
    alphaTest: 0.5,
    transparent: false,
    side: DoubleSide,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  })

  material.customProgramCacheKey = () => 'flight-sticker-v1'
  material.onBeforeCompile = (shader) => {
    // Keep the caller's uniform objects live across shader compilations.
    Object.assign(shader.uniforms, uniforms)

    shader.vertexShader = /* glsl */ `
uniform float peel;
uniform vec2 peelDirection;
varying float vStickerFoldDistance;
${shader.vertexShader}
`
      .replace('#include <beginnormal_vertex>', /* glsl */ `
#include <beginnormal_vertex>
vec2 stickerDirection = normalize(peelDirection);
float stickerS = dot(position.xy, stickerDirection);
float stickerFold = 0.5 - peel * 1.2;
float stickerRadius = 0.07;
float stickerArc = max(stickerS - stickerFold, 0.0);
float stickerAngle = min(stickerArc / stickerRadius, PI);
float stickerSin = sin(stickerAngle);
float stickerCos = cos(stickerAngle);
// The tangent is (d * cos(theta), sin(theta)); its normal bends toward -d.
objectNormal = vec3(-stickerDirection * stickerSin, stickerCos);
`)
      .replace('#include <begin_vertex>', /* glsl */ `
#include <begin_vertex>
vStickerFoldDistance = stickerS - stickerFold;
if (stickerS > stickerFold) {
  // After half a turn, the remaining arc length runs straight back at z = 2R.
  float stickerBentS = stickerFold + stickerRadius * stickerSin
    - max(stickerArc - PI * stickerRadius, 0.0);
  transformed.xy += stickerDirection * (stickerBentS - stickerS);
  transformed.z = stickerRadius * (1.0 - stickerCos);
}
`)

    shader.fragmentShader = /* glsl */ `
uniform float sheenPhase;
uniform float sheenStrength;
varying float vStickerFoldDistance;
${shader.fragmentShader}
`
      .replace('#include <map_fragment>', /* glsl */ `
#include <map_fragment>
if (!gl_FrontFacing) {
  float stickerFoldShade = 0.96 + 0.04 * smoothstep(0.0, 0.18, abs(vStickerFoldDistance));
  // Work in linear light; leave the sampled alpha intact for the die-cut edge.
  vec3 stickerBacking = sRGBTransferEOTF(vec4(vec3(243.0, 239.0, 230.0) / 255.0, 1.0)).rgb;
  diffuseColor.rgb = stickerBacking * stickerFoldShade;
}
`)
      .replace('#include <opaque_fragment>', /* glsl */ `
if (gl_FrontFacing) {
  // UV (0, 1) is top-left. Project onto its diagonal to (1, 0), normalized to 0..1.
  float stickerDiagonal = 0.5 * (vMapUv.x + 1.0 - vMapUv.y);
  float stickerBandCenter = mix(-0.08, 1.08, sheenPhase);
  float stickerBand = 1.0 - smoothstep(0.0, 0.065, abs(stickerDiagonal - stickerBandCenter));
  float stickerFresnel = pow(1.0 - clamp(dot(normal, geometryViewDir), 0.0, 1.0), 5.0);
  vec3 stickerSheen = sRGBTransferEOTF(vec4(vec3(255.0, 246.0, 232.0) / 255.0, 1.0)).rgb;
  outgoingLight += stickerSheen * stickerBand * sheenStrength * sampledDiffuseColor.a
    * (1.1 + 0.5 * stickerFresnel);
}
#include <opaque_fragment>
`)
  }

  return { material, uniforms }
}
