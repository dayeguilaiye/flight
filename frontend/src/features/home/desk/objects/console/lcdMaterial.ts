import { ShaderMaterial, Vector2, type Texture } from 'three'

/**
 * A backlit colour LCD: unlit, so it reads the same in any light, with a faint
 * pixel grid that fades out once pixels get too small to show it (no moiré from
 * across the room) and a soft glare from the glass. It stays at or below 1, so
 * bloom leaves it alone.
 */
export function createLcdMaterial(map: Texture, resolution: readonly [number, number]) {
  return new ShaderMaterial({
    uniforms: {
      map: { value: map },
      resolution: { value: new Vector2(...resolution) },
      backlight: { value: 1 },
    },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform sampler2D map;
      uniform vec2 resolution;
      uniform float backlight;
      varying vec2 vUv;

      void main() {
        vec2 cell = vUv * resolution;
        // Screen pixels per LCD pixel; the grid only shows from about two.
        float scale = 1.0 / max(fwidth(cell.x), fwidth(cell.y));
        vec2 edge = abs(fract(cell) - 0.5) * 2.0;
        float grid = smoothstep(0.7, 1.0, max(edge.x, edge.y)) * smoothstep(1.8, 3.4, scale);

        vec3 color = texture2D(map, vUv).rgb * (1.0 - 0.2 * grid);
        // An unlit LCD is a deep green-grey, not black.
        color = mix(vec3(0.01, 0.013, 0.012), color, backlight);
        float glare = smoothstep(0.32, 0.0, abs(vUv.x * 0.75 + vUv.y - 1.3)) * 0.035;
        gl_FragColor = vec4(color + glare, 1.0);
        #include <colorspace_fragment>
      }
    `,
  })
}
