import { ShaderChunk } from 'three'

/**
 * Percentage-closer soft shadows (PCSS) for the desk's basic shadow maps.
 *
 * three r187 samples PCF shadow maps through a hardware comparison sampler, which
 * cannot return the blocker depth a penumbra estimate needs, so the desk renders
 * basic (raw depth) shadow maps and this replaces their `getShadow`:
 *
 * 1. A blocker search over a disk finds the average depth of whatever is between
 *    the light and the receiver.
 * 2. The penumbra is the depth difference times a per-light factor, passed in
 *    `shadow.radius`. In shadow-map depth units the penumbra is proportional to
 *    that difference for orthographic and perspective lights alike (see
 *    `sunPenumbra` and `spotPenumbra`).
 * 3. A disk of bilinear percentage-closer taps filters over the penumbra.
 *
 * Pixels whose whole search disk is clear or covered skip the filter. Taps are
 * rotated per pixel by interleaved gradient noise, and every tap's
 * reference depth follows the receiver's plane, so wide filters on surfaces at
 * grazing angles neither acne nor show stair-steps. A light whose shadow
 * intensity is 0 returns at once.
 */
const pcss = /* glsl */ `
#define DESK_BLOCKER_TAPS 12
#define DESK_FILTER_TAPS 16

float deskNoise(vec2 position) {
  return fract(52.9829189 * fract(dot(position, vec2(0.06711056, 0.00583715))));
}

vec2 deskDisk(int index, int count, float phi) {
  float r = sqrt((float(index) + 0.5) / float(count));
  float theta = float(index) * 2.399963229728653 + phi;
  return vec2(cos(theta), sin(theta)) * r;
}

/** 1 where the receiver is lit, bilinearly weighted over the four nearest texels. */
float deskCompare(sampler2D shadowMap, vec2 uv, float reference, vec2 size, vec2 texel) {
  vec2 st = uv * size - 0.5;
  vec2 base = floor(st);
  vec2 f = st - base;
  vec2 center = (base + 0.5) * texel;
  float a = step(reference, texture2D(shadowMap, center).r);
  float b = step(reference, texture2D(shadowMap, center + vec2(texel.x, 0.0)).r);
  float c = step(reference, texture2D(shadowMap, center + vec2(0.0, texel.y)).r);
  float d = step(reference, texture2D(shadowMap, center + texel).r);
  return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
}

float getShadow( sampler2D shadowMap, vec2 shadowMapSize, float shadowIntensity, float shadowBias, float shadowRadius, vec4 shadowCoord ) {
  // How the receiver's depth changes across the shadow map, taken before any branch.
  vec3 deskCoord = shadowCoord.xyz / shadowCoord.w;
  vec3 deskDx = dFdx(deskCoord);
  vec3 deskDy = dFdy(deskCoord);
  if (shadowIntensity <= 0.0) return 1.0;

  deskCoord.z += shadowBias;
  bool inFrustum = deskCoord.x >= 0.0 && deskCoord.x <= 1.0 && deskCoord.y >= 0.0 && deskCoord.y <= 1.0;
  if (!inFrustum || deskCoord.z > 1.0) return 1.0;

  vec2 texel = 1.0 / shadowMapSize;
  float determinant = deskDx.x * deskDy.y - deskDx.y * deskDy.x;
  vec2 slope = abs(determinant) > 1e-12
    ? vec2(deskDy.y * deskDx.z - deskDx.y * deskDy.z, deskDx.x * deskDy.z - deskDy.x * deskDx.z) / determinant
    : vec2(0.0);
  // Steep slopes come from silhouettes and grazing angles; there the plane is a poor guess.
  slope = clamp(slope, vec2(-0.6), vec2(0.6));

  float receiver = deskCoord.z;
  float phi = deskNoise(gl_FragCoord.xy) * PI2;
  float search = clamp(shadowRadius * receiver, 2.0 * texel.x, 32.0 * texel.x);

  float blockerDepth = 0.0;
  float blockers = 0.0;
  for (int i = 0; i < DESK_BLOCKER_TAPS; i++) {
    vec2 offset = deskDisk(i, DESK_BLOCKER_TAPS, phi) * search;
    float depth = texture2D(shadowMap, deskCoord.xy + offset).r;
    if (depth < receiver + dot(slope, offset)) {
      blockerDepth += depth;
      blockers += 1.0;
    }
  }
  if (blockers == 0.0) return 1.0;
  // Fully covered: the umbra, where most of the room is (the walls shade it from the sun).
  if (blockers == float(DESK_BLOCKER_TAPS)) return 1.0 - shadowIntensity;

  float penumbra = clamp(shadowRadius * (receiver - blockerDepth / blockers), 1.5 * texel.x, search);
  float lit = 0.0;
  for (int i = 0; i < DESK_FILTER_TAPS; i++) {
    vec2 offset = deskDisk(i, DESK_FILTER_TAPS, phi + 1.3) * penumbra;
    lit += deskCompare(shadowMap, deskCoord.xy + offset, receiver + dot(slope, offset), shadowMapSize, texel);
  }
  return mix(1.0, lit / float(DESK_FILTER_TAPS), shadowIntensity);
}
`

/** three's `getShadow` signature for basic and VSM maps; the basic one comes last. */
const SIGNATURE = 'float getShadow( sampler2D shadowMap, vec2 shadowMapSize, float shadowIntensity, float shadowBias, float shadowRadius, vec4 shadowCoord ) {'

/** Marks a chunk that already has the soft shadows (a module reload must not patch it twice). */
const MARK = '// desk-pcss'

/** Swaps three's basic `getShadow` for PCSS. Must run before the first shader compiles. */
export function installSoftShadows() {
  const chunk = ShaderChunk.shadowmap_pars_fragment
  if (chunk.includes(MARK)) return
  const start = chunk.lastIndexOf(SIGNATURE)
  // The function body ends at the brace that balances its opening one.
  let depth = 0
  let end = start + SIGNATURE.length - 1
  for (; start >= 0 && end < chunk.length; end += 1) {
    if (chunk[end] === '{') depth += 1
    else if (chunk[end] === '}' && --depth === 0) break
  }
  // The basic lookup reads a single raw depth; the VSM one reads two moments.
  if (start < 0 || !chunk.slice(start, end).includes('texture2D( shadowMap, shadowCoord.xy ).r;')) {
    throw new Error('installSoftShadows: three changed its basic shadow code')
  }
  const replacement = `${MARK}
#ifdef USE_REVERSED_DEPTH_BUFFER
${chunk.slice(start, end + 1)}
#else
${pcss}
#endif`
  ShaderChunk.shadowmap_pars_fragment = chunk.slice(0, start) + replacement + chunk.slice(end + 1)
}

/**
 * The PCSS factor for a directional light whose orthographic shadow camera spans
 * `near…far` along the light and `width` across: a source of this angular size.
 */
export function sunPenumbra(angularSize: number, near: number, far: number, width: number): number {
  return ((far - near) * Math.tan(angularSize)) / width
}

/**
 * The PCSS factor for a spot light: a bulb of this diameter, with a perspective
 * shadow camera of this near and far plane and half-angle.
 */
export function spotPenumbra(diameter: number, near: number, far: number, halfAngle: number): number {
  return diameter / (2 * near * Math.tan(halfAngle) * (far / (far - near)))
}
