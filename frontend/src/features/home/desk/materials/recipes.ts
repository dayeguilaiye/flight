/**
 * Recipes for the surface detail textures, generated on the GPU (see `surfaces.ts`).
 * Each kind is a tileable 512 px texture: R is albedo variation, G roughness
 * variation, B and A the normal's x and y from a height field.
 */
export type SurfaceKind =
  | 'paper'
  | 'plastic'
  | 'gloss'
  | 'glaze'
  | 'terracotta'
  | 'paint'
  | 'metal'
  | 'leather'
  | 'rubber'
  | 'plaster'
  | 'wood'
  | 'foam'

export type SurfaceRecipe = {
  /** Size of one tile on the object, in meters. */
  tile: number
  /** Slope of the generated normals for one unit of height per tile. */
  bump: number
  /** Albedo multiplier at R = 0 and R = 1. */
  albedo: readonly [number, number]
  /** Roughness multiplier at G = 0 and G = 1. */
  roughness: readonly [number, number]
  /** Low-frequency variation on large surfaces, so the tiling never shows (0 for none). */
  macro: number
  /** `surfaceHeight`, `surfaceAlbedo` and `surfaceRoughness` of `vec2 uv` in [0, 1), tileable. */
  glsl: string
}

/** Tileable noise: integer hashing, gradient noise and Worley cells, periodic in the tile. */
export const noiseGlsl = /* glsl */ `
uvec2 pcg2d(uvec2 v) {
  v = v * 1664525u + 1013904223u;
  v.x += v.y * 1664525u;
  v.y += v.x * 1664525u;
  v ^= v >> 16u;
  v.x += v.y * 1664525u;
  v.y += v.x * 1664525u;
  v ^= v >> 16u;
  return v;
}

vec2 rand2(vec2 cell, float seed) {
  uvec2 h = pcg2d(uvec2(cell) + uvec2(uint(seed) * 1013u, uint(seed) * 7919u));
  return vec2(h) * (1.0 / 4294967295.0);
}

float gradientDot(vec2 cell, vec2 f, vec2 corner, vec2 period, float seed) {
  float angle = rand2(mod(cell + corner, period), seed).x * 6.2831853;
  return dot(vec2(cos(angle), sin(angle)), f - corner);
}

/** Gradient noise, about −0.7…0.7, repeating every \`period\` cells. */
float gnoise(vec2 p, vec2 period, float seed) {
  vec2 i = floor(p);
  vec2 f = p - i;
  vec2 u = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
  float a = gradientDot(i, f, vec2(0.0, 0.0), period, seed);
  float b = gradientDot(i, f, vec2(1.0, 0.0), period, seed);
  float c = gradientDot(i, f, vec2(0.0, 1.0), period, seed);
  float d = gradientDot(i, f, vec2(1.0, 1.0), period, seed);
  return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
}

/** Octaves of gradient noise starting at \`cells\` per tile (integers, so it tiles). */
float fbm(vec2 uv, vec2 cells, int octaves, float seed) {
  float sum = 0.0;
  float amplitude = 1.0;
  float norm = 0.0;
  for (int octave = 0; octave < 8; octave++) {
    if (octave >= octaves) break;
    sum += amplitude * gnoise(uv * cells, cells, seed + float(octave) * 17.0);
    norm += amplitude;
    amplitude *= 0.5;
    cells *= 2.0;
  }
  return sum / norm;
}

/** Distances to the nearest and second nearest cell points, \`cells\` per tile. */
vec2 worley(vec2 uv, vec2 cells, float seed) {
  vec2 p = uv * cells;
  vec2 i = floor(p);
  vec2 f = p - i;
  float f1 = 8.0;
  float f2 = 8.0;
  for (int y = -1; y <= 1; y++) {
    for (int x = -1; x <= 1; x++) {
      vec2 o = vec2(float(x), float(y));
      vec2 r = o + rand2(mod(i + o, cells), seed) - f;
      float d = dot(r, r);
      if (d < f1) {
        f2 = f1;
        f1 = d;
      } else if (d < f2) {
        f2 = d;
      }
    }
  }
  return sqrt(vec2(f1, f2));
}
`

export const recipes: Record<SurfaceKind, SurfaceRecipe> = {
  /** Fibres along both directions and a fine tooth; faint clouding. */
  paper: {
    tile: 0.05,
    bump: 0.004,
    albedo: [0.94, 1.03],
    roughness: [0.92, 1.06],
    macro: 0,
    glsl: /* glsl */ `
      float surfaceHeight(vec2 uv) {
        return 0.5 * fbm(uv, vec2(48.0, 12.0), 4, 1.0) + 0.5 * fbm(uv, vec2(12.0, 48.0), 4, 2.0) + 0.6 * fbm(uv, vec2(64.0), 3, 3.0);
      }
      float surfaceAlbedo(vec2 uv) { return 0.5 + 0.9 * fbm(uv, vec2(5.0), 4, 4.0) + 0.3 * fbm(uv, vec2(48.0, 12.0), 2, 1.0); }
      float surfaceRoughness(vec2 uv) { return 0.5 + 0.6 * fbm(uv, vec2(8.0), 3, 5.0); }`,
  },
  /** Bead-blasted plastic: tiny dimples; oily patches are a little glossier. */
  plastic: {
    tile: 0.04,
    bump: 0.0022,
    albedo: [0.97, 1.02],
    roughness: [0.78, 1.12],
    macro: 0,
    glsl: /* glsl */ `
      float surfaceHeight(vec2 uv) {
        return -0.5 * (1.0 - smoothstep(0.0, 0.55, worley(uv, vec2(72.0), 1.0).x)) + 0.3 * fbm(uv, vec2(96.0), 2, 2.0);
      }
      float surfaceAlbedo(vec2 uv) { return 0.5 + 0.6 * fbm(uv, vec2(4.0), 3, 3.0); }
      float surfaceRoughness(vec2 uv) {
        float oily = smoothstep(0.05, 0.4, fbm(uv, vec2(5.0), 4, 4.0));
        return 0.62 + 0.35 * fbm(uv, vec2(24.0), 2, 5.0) - 0.45 * oily;
      }`,
  },
  /** Glossy plastic (keys, buttons): flat, with a few faint smudges in the shine. */
  gloss: {
    tile: 0.08,
    bump: 0,
    albedo: [1, 1],
    roughness: [0.96, 1.12],
    macro: 0,
    glsl: /* glsl */ `
      // Waves this shallow are less than one 8-bit step of the normal: they would show as contour patches.
      float surfaceHeight(vec2 uv) { return 0.0; }
      float surfaceAlbedo(vec2 uv) { return 0.5; }
      float surfaceRoughness(vec2 uv) {
        // Where fingers have been: broad, soft-edged and sparse. Octaves would give them edges that read as camouflage.
        float smudge = smoothstep(0.05, 0.65, gnoise(uv * 4.0, vec2(4.0), 2.0));
        return 0.25 + 0.03 * fbm(uv, vec2(48.0), 2, 3.0) + 0.6 * smudge;
      }`,
  },
  /** Speckled stoneware glaze: gentle waves, pinholes, iron specks, pooled gloss. */
  glaze: {
    tile: 0.1,
    bump: 0.0018,
    albedo: [0.5, 1.03],
    roughness: [0.75, 1.5],
    macro: 0,
    glsl: /* glsl */ `
      float surfaceHeight(vec2 uv) {
        float pinhole = 1.0 - smoothstep(0.0, 0.07, worley(uv, vec2(30.0), 2.0).x);
        return fbm(uv, vec2(4.0), 3, 1.0) - 0.7 * pinhole;
      }
      float surfaceAlbedo(vec2 uv) {
        float speck = 1.0 - smoothstep(0.035, 0.075, worley(uv, vec2(40.0), 3.0).x);
        float fine = 1.0 - smoothstep(0.02, 0.05, worley(uv, vec2(76.0), 4.0).x);
        return clamp(0.9 + 0.25 * fbm(uv, vec2(6.0), 3, 5.0) - 0.75 * speck - 0.4 * fine, 0.0, 1.0);
      }
      float surfaceRoughness(vec2 uv) { return 0.5 + 0.6 * fbm(uv, vec2(5.0), 3, 6.0); }`,
  },
  /** Unglazed clay: mottled, porous. */
  terracotta: {
    tile: 0.08,
    bump: 0.0035,
    albedo: [0.8, 1.1],
    roughness: [0.85, 1.12],
    macro: 0,
    glsl: /* glsl */ `
      float surfaceHeight(vec2 uv) {
        float pore = 1.0 - smoothstep(0.0, 0.12, worley(uv, vec2(40.0), 1.0).x);
        return 0.8 * fbm(uv, vec2(12.0), 5, 2.0) - 0.5 * pore;
      }
      float surfaceAlbedo(vec2 uv) { return 0.5 + 0.9 * fbm(uv, vec2(5.0), 5, 3.0); }
      float surfaceRoughness(vec2 uv) { return 0.55 + 0.6 * fbm(uv, vec2(9.0), 3, 4.0); }`,
  },
  /** Painted metal: orange peel. */
  paint: {
    tile: 0.06,
    bump: 0.0005,
    albedo: [1, 1],
    roughness: [0.9, 1.15],
    macro: 0,
    glsl: /* glsl */ `
      float surfaceHeight(vec2 uv) { return fbm(uv, vec2(28.0), 3, 1.0); }
      float surfaceAlbedo(vec2 uv) { return 0.5; }
      float surfaceRoughness(vec2 uv) { return 0.5 + 0.6 * fbm(uv, vec2(6.0), 4, 2.0); }`,
  },
  /** Brushed metal: fine lines along one direction. */
  metal: {
    tile: 0.05,
    bump: 0.0008,
    albedo: [0.96, 1.03],
    roughness: [0.75, 1.3],
    macro: 0,
    glsl: /* glsl */ `
      float surfaceHeight(vec2 uv) { return fbm(uv, vec2(2.0, 160.0), 3, 1.0); }
      float surfaceAlbedo(vec2 uv) { return 0.5 + 0.5 * fbm(uv, vec2(2.0, 90.0), 2, 3.0); }
      float surfaceRoughness(vec2 uv) { return 0.5 + 0.7 * fbm(uv, vec2(2.0, 120.0), 2, 2.0); }`,
  },
  /** Pebbled leather: raised cells, darker and duller creases. */
  leather: {
    tile: 0.05,
    bump: 0.0028,
    albedo: [0.78, 1.05],
    roughness: [0.85, 1.2],
    macro: 0,
    glsl: /* glsl */ `
      float leatherCrease(vec2 uv) { vec2 w = worley(uv, vec2(26.0), 1.0); return 1.0 - smoothstep(0.0, 0.2, w.y - w.x); }
      float surfaceHeight(vec2 uv) {
        vec2 w = worley(uv, vec2(26.0), 1.0);
        return 0.6 * smoothstep(0.0, 0.7, w.y - w.x) - 0.6 * leatherCrease(uv) + 0.2 * fbm(uv, vec2(64.0), 2, 2.0);
      }
      float surfaceAlbedo(vec2 uv) { return 0.85 - 0.6 * leatherCrease(uv) + 0.25 * fbm(uv, vec2(5.0), 3, 3.0); }
      float surfaceRoughness(vec2 uv) { return 0.35 + 0.6 * leatherCrease(uv); }`,
  },
  /** Self-healing mat: fine pebbling and broad mottling. */
  rubber: {
    tile: 0.12,
    bump: 0.0016,
    albedo: [0.93, 1.05],
    roughness: [0.9, 1.08],
    macro: 0.5,
    glsl: /* glsl */ `
      float surfaceHeight(vec2 uv) {
        return 0.5 * smoothstep(0.0, 0.6, worley(uv, vec2(110.0), 1.0).x) + 0.4 * fbm(uv, vec2(40.0), 3, 2.0);
      }
      float surfaceAlbedo(vec2 uv) { return 0.5 + 0.7 * fbm(uv, vec2(3.0), 4, 3.0); }
      float surfaceRoughness(vec2 uv) { return 0.5 + 0.5 * fbm(uv, vec2(7.0), 3, 4.0); }`,
  },
  /** Painted plaster: soft trowel waves and fine sand. */
  plaster: {
    tile: 0.6,
    bump: 0.012,
    albedo: [0.94, 1.05],
    roughness: [0.95, 1.05],
    macro: 0.4,
    glsl: /* glsl */ `
      float surfaceHeight(vec2 uv) { return 0.7 * fbm(uv, vec2(5.0), 5, 1.0) + 0.25 * fbm(uv, vec2(96.0), 2, 2.0); }
      float surfaceAlbedo(vec2 uv) { return 0.5 + 0.7 * fbm(uv, vec2(3.0), 4, 3.0); }
      float surfaceRoughness(vec2 uv) { return 0.5 + 0.3 * fbm(uv, vec2(6.0), 3, 4.0); }`,
  },
  /** Plain wood: grain along one direction. */
  wood: {
    tile: 0.3,
    bump: 0.003,
    albedo: [0.86, 1.08],
    roughness: [0.85, 1.15],
    macro: 0.3,
    glsl: /* glsl */ `
      float surfaceHeight(vec2 uv) { return 0.6 * fbm(uv, vec2(2.0, 40.0), 4, 1.0) + 0.4 * fbm(uv, vec2(3.0, 90.0), 2, 2.0); }
      float surfaceAlbedo(vec2 uv) { return 0.5 + 0.9 * fbm(uv, vec2(2.0, 24.0), 4, 3.0); }
      float surfaceRoughness(vec2 uv) { return 0.5 + 0.6 * fbm(uv, vec2(2.0, 30.0), 3, 4.0); }`,
  },
  /** Foam and fabric covers: a soft, fine cell texture. */
  foam: {
    tile: 0.04,
    bump: 0.002,
    albedo: [0.9, 1.04],
    roughness: [0.95, 1.05],
    macro: 0,
    glsl: /* glsl */ `
      float surfaceHeight(vec2 uv) { return smoothstep(0.0, 0.5, worley(uv, vec2(90.0), 1.0).x) + 0.3 * fbm(uv, vec2(128.0), 2, 2.0); }
      float surfaceAlbedo(vec2 uv) { return 0.5 + 0.5 * fbm(uv, vec2(48.0), 2, 3.0); }
      float surfaceRoughness(vec2 uv) { return 0.5 + 0.3 * fbm(uv, vec2(10.0), 2, 4.0); }`,
  },
}
