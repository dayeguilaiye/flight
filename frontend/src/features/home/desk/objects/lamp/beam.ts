import { AdditiveBlending, Color, CylinderGeometry, ShaderMaterial } from 'three'
import { OPENING } from './dimensions'

/** The lit air under the shade: as wide as the opening there, spreading like the pool on the desk. */
const LENGTH = 0.5
const TOP_RADIUS = OPENING.radius - 0.005
const SPREAD = 0.8

/** The volume the beam is worked out in; only its near side is drawn. */
export function createBeamGeometry() {
  const geometry = new CylinderGeometry(TOP_RADIUS, TOP_RADIUS + LENGTH * SPREAD, LENGTH, 40, 1)
  geometry.translate(0, OPENING.y - LENGTH / 2, 0)
  return geometry
}

/**
 * Light scattered by the air, summed along the line of sight through the cone
 * down to the desk. The density itself fades to nothing at the cone's edge and
 * with distance from the bulb, so neither the volume nor the steps ever show.
 */
export function createBeamMaterial() {
  return new ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: AdditiveBlending,
    uniforms: { strength: { value: 0 }, color: { value: new Color('#ffd6a0') } },
    vertexShader: /* glsl */ `
      varying vec3 vLocal;
      varying vec3 vWorld;
      varying vec3 vEye;
      void main() {
        vLocal = position;
        vec4 world = modelMatrix * vec4(position, 1.0);
        vWorld = world.xyz;
        vEye = (inverse(modelMatrix) * vec4(cameraPosition, 1.0)).xyz;
        gl_Position = projectionMatrix * viewMatrix * world;
      }`,
    fragmentShader: /* glsl */ `
      #define STEPS 14
      uniform float strength;
      uniform vec3 color;
      varying vec3 vLocal;
      varying vec3 vWorld;
      varying vec3 vEye;
      void main() {
        vec3 direction = normalize(vLocal - vEye);
        float fall = normalize(vWorld - cameraPosition).y;
        // Inside the cone r < a + s·d, with d the distance below the opening: solve for where the ray leaves it.
        float depth = ${OPENING.y.toFixed(4)} - vLocal.y;
        float radius = ${TOP_RADIUS.toFixed(4)} + ${SPREAD.toFixed(3)} * depth;
        float grow = -${SPREAD.toFixed(3)} * direction.y;
        float a = dot(direction.xz, direction.xz) - grow * grow;
        float b = dot(vLocal.xz, direction.xz) - radius * grow;
        float c = dot(vLocal.xz, vLocal.xz) - radius * radius;
        float exit = 1.0;
        float root = b * b - a * c;
        if (root > 0.0 && abs(a) > 1e-5) {
          float far = (-b + sqrt(root)) / a;
          if (far > 0.0) exit = far;
        }
        // The ends of the volume, and the desk.
        if (direction.y > 1e-4) exit = min(exit, depth / direction.y);
        if (direction.y < -1e-4) exit = min(exit, (${LENGTH.toFixed(3)} - depth) / -direction.y);
        if (fall < -1e-4) exit = min(exit, max(0.0, vWorld.y / -fall));

        float stride = exit / float(STEPS);
        float sum = 0.0;
        for (int i = 0; i < STEPS; i++) {
          vec3 point = vLocal + direction * stride * (float(i) + 0.5);
          float below = max(0.0, ${OPENING.y.toFixed(4)} - point.y);
          float edge = ${TOP_RADIUS.toFixed(4)} + ${SPREAD.toFixed(3)} * below;
          float inside = max(0.0, 1.0 - dot(point.xz, point.xz) / (edge * edge));
          float reach = 1.0 - smoothstep(0.15, ${LENGTH.toFixed(3)}, below);
          sum += inside * inside * reach / (1.0 + 130.0 * below * below);
        }
        gl_FragColor = vec4(color * sum * stride * strength, 1.0);
      }`,
  })
}
