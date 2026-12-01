import { BlendFunction, Effect } from 'postprocessing'
import { Color, MathUtils, Uniform, Vector3 } from 'three'
import type { TimeOfDay } from '../../domain/timeOfDay'

/**
 * The look of each time of day, applied after bloom. Tints multiply the
 * display-referred image: shadows and highlights are blended by brightness.
 */
export type Grade = {
  exposure: number
  /** How much of the tone curve is AgX instead of ACES. */
  agx: number
  shadows: readonly [number, number, number]
  highlights: readonly [number, number, number]
  /** Strength of the S-curve, 0…1. */
  contrast: number
  saturation: number
  /** Lifted blacks, per channel, in display values. */
  lift: readonly [number, number, number]
  vignette: number
}

export const grades: Record<TimeOfDay, Grade> = {
  day: {
    exposure: 0.78,
    agx: 0.2,
    shadows: [0.94, 0.99, 1.06],
    highlights: [1.03, 1.0, 0.96],
    contrast: 0.22,
    saturation: 1.1,
    lift: [0.004, 0.005, 0.007],
    vignette: 0.3,
  },
  dusk: {
    exposure: 0.8,
    agx: 0.22,
    shadows: [0.88, 0.97, 1.1],
    highlights: [1.07, 1.0, 0.9],
    contrast: 0.22,
    saturation: 1.12,
    lift: [0.005, 0.005, 0.008],
    vignette: 0.34,
  },
  night: {
    exposure: 0.9,
    agx: 0.25,
    shadows: [0.93, 0.97, 1.06],
    highlights: [1.05, 0.99, 0.92],
    contrast: 0.16,
    saturation: 0.96,
    lift: [0.004, 0.005, 0.008],
    vignette: 0.36,
  },
}

const fragmentShader = /* glsl */ `
uniform float exposure;
uniform float agxMix;
uniform vec3 shadowTint;
uniform vec3 highlightTint;
uniform float contrast;
uniform float saturation;
uniform vec3 lift;
uniform float vignette;

// ACES: Stephen Hill's fit of the RRT and ODT, for linear sRGB in and out.
const mat3 ACES_IN = mat3(0.59719, 0.07600, 0.02840, 0.35458, 0.90834, 0.13383, 0.04823, 0.01566, 0.83777);
const mat3 ACES_OUT = mat3(1.60475, -0.10208, -0.00327, -0.53108, 1.10813, -0.07276, -0.07367, -0.00605, 1.07602);

vec3 gradeAces(vec3 color) {
  vec3 v = ACES_IN * color;
  vec3 a = v * (v + 0.0245786) - 0.000090537;
  vec3 b = v * (0.983729 * v + 0.4329510) + 0.238081;
  return clamp(ACES_OUT * (a / b), 0.0, 1.0);
}

// AgX: log encoding between two exposure limits, a polynomial fit of its sigmoid, back to linear.
const mat3 AGX_IN = mat3(0.842479062253094, 0.0423282422610123, 0.0423756549057051, 0.0784335999999992, 0.878468636469772, 0.0784336, 0.0792237451477643, 0.0791661274605434, 0.879142973793104);
const mat3 AGX_OUT = mat3(1.19687900512017, -0.0528968517574562, -0.0529716355144438, -0.0980208811401368, 1.15190312990417, -0.0980434501171241, -0.0990297440797205, -0.0989611768448433, 1.15107367264116);

vec3 gradeAgx(vec3 color) {
  const float minEv = -12.47393;
  const float maxEv = 4.026069;
  vec3 x = clamp(log2(max(AGX_IN * color, vec3(1e-10))), minEv, maxEv);
  x = (x - minEv) / (maxEv - minEv);
  vec3 x2 = x * x;
  vec3 x4 = x2 * x2;
  vec3 curve = 15.5 * x4 * x2 - 40.14 * x4 * x + 31.96 * x4 - 6.868 * x2 * x + 0.4298 * x2 + 0.1191 * x - 0.00232;
  return pow(max(AGX_OUT * curve, vec3(0.0)), vec3(2.2));
}

vec3 gradeEncode(vec3 linear) {
  return mix(pow(linear, vec3(0.41666)) * 1.055 - vec3(0.055), linear * 12.92, vec3(lessThanEqual(linear, vec3(0.0031308))));
}

vec3 gradeDecode(vec3 encoded) {
  return mix(pow(encoded * 0.9478672986 + vec3(0.0521327014), vec3(2.4)), encoded * 0.0773993808, vec3(lessThanEqual(encoded, vec3(0.04045))));
}

float gradeHash(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * 0.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}

void mainImage(const in vec4 inputColor, const in vec2 uv, out vec4 outputColor) {
  vec3 hdr = max(inputColor.rgb, vec3(0.0)) * exposure;
  // Hill's fit expects the exposure of three's filmic curve, which scales by 1 / 0.6.
  vec3 color = mix(gradeAces(hdr / 0.6), gradeAgx(hdr), agxMix);

  // Grading happens on display values.
  vec3 g = gradeEncode(clamp(color, 0.0, 1.0));
  float luma = dot(g, vec3(0.2126, 0.7152, 0.0722));
  g *= mix(shadowTint, highlightTint, smoothstep(0.05, 0.62, luma));
  g = mix(g, g * g * (3.0 - 2.0 * g), contrast);
  luma = dot(g, vec3(0.2126, 0.7152, 0.0722));
  g = mix(vec3(luma), g, saturation);
  g = lift + g * (1.0 - lift);

  vec2 centered = (uv - 0.5) * vec2(1.0, 0.82);
  g *= mix(1.0 - vignette, 1.0, smoothstep(0.82, 0.22, length(centered)));

  // Triangular dither of one code value, so smooth gradients never band.
  g += (gradeHash(gl_FragCoord.xy) + gradeHash(gl_FragCoord.xy + 19.19) - 1.0) / 255.0;
  outputColor = vec4(gradeDecode(clamp(g, 0.0, 1.0)), inputColor.a);
}
`

/** Tone mapping, color grade, vignette and dither in one pass. Replaces three's tone mapping (the canvas is `flat`). */
export class GradeEffect extends Effect {
  private readonly goal = { shadows: new Color(), highlights: new Color(), lift: new Vector3() }

  constructor(initial: Grade) {
    super('GradeEffect', fragmentShader, {
      blendFunction: BlendFunction.SRC,
      uniforms: new Map<string, Uniform>([
        ['exposure', new Uniform(initial.exposure)],
        ['agxMix', new Uniform(initial.agx)],
        ['shadowTint', new Uniform(new Color(...initial.shadows))],
        ['highlightTint', new Uniform(new Color(...initial.highlights))],
        ['contrast', new Uniform(initial.contrast)],
        ['saturation', new Uniform(initial.saturation)],
        ['lift', new Uniform(new Vector3(...initial.lift))],
        ['vignette', new Uniform(initial.vignette)],
      ]),
    })
  }

  /** Moves every parameter toward `grade` by `k` (0…1), like the lighting eases between times of day. */
  approach(grade: Grade, k: number) {
    const uniforms = this.uniforms
    const ease = (name: string, value: number) => {
      const uniform = uniforms.get(name)
      if (uniform) uniform.value = MathUtils.lerp(uniform.value as number, value, k)
    }
    ease('exposure', grade.exposure)
    ease('agxMix', grade.agx)
    ease('contrast', grade.contrast)
    ease('saturation', grade.saturation)
    ease('vignette', grade.vignette)
    ;(uniforms.get('shadowTint')?.value as Color).lerp(this.goal.shadows.setRGB(...grade.shadows), k)
    ;(uniforms.get('highlightTint')?.value as Color).lerp(this.goal.highlights.setRGB(...grade.highlights), k)
    ;(uniforms.get('lift')?.value as Vector3).lerp(this.goal.lift.set(...grade.lift), k)
  }
}
