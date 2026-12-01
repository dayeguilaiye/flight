import { useEffect, useMemo, useRef, useState } from 'react'
import { useFrame, type ThreeEvent } from '@react-three/fiber'
import { DoubleSide, LatheGeometry, MathUtils, PlaneGeometry, ShaderMaterial, Vector2, type Group, type Mesh } from 'three'
import { useI18n } from '../../../../../shared/i18n/I18nProvider'
import { useDesk } from '../../DeskContext'
import { palette } from '../../palette'
import { useDeskSound } from '../../sound'
import { useDeskStage } from '../../stage'
import { createNoiseTexture } from '../../textures'
import { A11yProxy, isTap, useHoverCursor } from '../interaction'
import { DeskMaterial } from '../../materials/DeskMaterial'

const HEIGHT = 0.095
const RADIUS = 0.04
const WALL = 0.0045
const BOTTOM = 0.008
const SIPS = 4
/** The coffee's surface when full and when one sip is left, above the mug's floor. */
const LEVEL = { full: HEIGHT - 0.012, empty: BOTTOM + 0.002 }

function createMugGeometry() {
  // Outside up to the rim, over it, and down the inside to the floor: one closed profile.
  const profile = [
    [0, 0],
    [RADIUS - 0.004, 0],
    [RADIUS - 0.0005, 0.002],
    [RADIUS, 0.008],
    [RADIUS + 0.0006, HEIGHT * 0.55],
    [RADIUS + 0.0012, HEIGHT - 0.002],
    [RADIUS - WALL / 2, HEIGHT],
    [RADIUS - WALL, HEIGHT - 0.002],
    [RADIUS - WALL - 0.0004, BOTTOM + 0.004],
    [RADIUS - WALL - 0.004, BOTTOM],
    [0, BOTTOM],
  ].map(([x, y]) => new Vector2(x, y))
  return new LatheGeometry(profile, 56)
}

/** Steam: a twisting, rising wisp drawn from scrolling noise (after Bruno Simon's coffee smoke). */
function createSteamMaterial() {
  return new ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: DoubleSide,
    uniforms: {
      noise: { value: createNoiseTexture() },
      time: { value: 0 },
      strength: { value: 0 },
      color: { value: [1, 1, 1] },
    },
    vertexShader: /* glsl */ `
      uniform sampler2D noise;
      uniform float time;
      varying vec2 vUv;
      vec2 rotate(vec2 point, float angle) {
        float s = sin(angle);
        float c = cos(angle);
        return mat2(c, s, -s, c) * point;
      }
      void main() {
        vUv = uv;
        vec3 moved = position;
        float twist = texture2D(noise, vec2(0.5, uv.y * 0.2 - time * 0.005)).r * 10.0;
        moved.xz = rotate(moved.xz, twist);
        vec2 drift = vec2(
          texture2D(noise, vec2(0.25, time * 0.01)).r - 0.5,
          texture2D(noise, vec2(0.75, time * 0.01)).r - 0.5
        ) * pow(uv.y, 2.0) * 0.05;
        moved.xz += drift;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(moved, 1.0);
      }`,
    fragmentShader: /* glsl */ `
      uniform sampler2D noise;
      uniform float time;
      uniform float strength;
      uniform vec3 color;
      varying vec2 vUv;
      void main() {
        vec2 uv = vec2(vUv.x * 0.5, vUv.y * 0.3 - time * 0.03);
        float smoke = smoothstep(0.42, 1.0, texture2D(noise, uv).r);
        smoke *= smoothstep(0.0, 0.15, vUv.x) * smoothstep(1.0, 0.85, vUv.x);
        smoke *= smoothstep(0.0, 0.12, vUv.y) * smoothstep(1.0, 0.45, vUv.y);
        gl_FragColor = vec4(color, smoke * strength);
      }`,
  })
}

/** How much light the steam catches: daylight from the window, or the lamp at night. */
const STEAM_LIGHT = { day: 0.85, dusk: 0.7, night: 0.22 } as const

/** Where the coffee stands, kept for the visit. */
let sipsLeft = SIPS

export function Mug() {
  const { t } = useI18n()
  const { look, leaving, reducedMotion, time } = useDesk()
  const sound = useDeskSound()
  const stage = useDeskStage()
  const body = useMemo(createMugGeometry, [])
  const steamGeometry = useMemo(() => {
    const geometry = new PlaneGeometry(0.05, 0.15, 16, 64)
    geometry.translate(0, 0.075, 0)
    return geometry
  }, [])
  const steam = useMemo(createSteamMaterial, [])
  useEffect(
    () => () => {
      body.dispose()
      steamGeometry.dispose()
      steam.uniforms.noise.value.dispose()
      steam.dispose()
    },
    [body, steam, steamGeometry],
  )

  const [left, setLeft] = useState(sipsLeft)
  const [hovered, setHovered] = useState(false)
  useHoverCursor(hovered && look === null)
  const mug = useRef<Group>(null)
  const coffee = useRef<Mesh>(null)
  const level = useRef(left)
  const gesture = useRef<{ kind: 'sip' | 'refill'; start: number } | null>(null)
  const daylight = useRef<number>(STEAM_LIGHT[time])
  const puff = useRef(0)
  const clockTime = useRef(0)

  const drink = () => {
    if (gesture.current) return
    const next = left === 0 ? SIPS : left - 1
    gesture.current = { kind: left === 0 ? 'refill' : 'sip', start: clockTime.current }
    sound.play((synth) => synth.foley(left === 0 ? 'refill' : 'sip'))
    sipsLeft = next
    setLeft(next)
  }
  const onClick = (event: ThreeEvent<MouseEvent>) => {
    if (look) return
    event.stopPropagation()
    if (isTap(event)) drink()
  }

  useFrame(({ clock }, delta) => {
    clockTime.current = clock.elapsedTime
    // A sip lifts and tips the mug toward the viewer; a refill just fills it.
    const current = gesture.current
    const since = current ? clock.elapsedTime - current.start : 0
    const sipping = current?.kind === 'sip' && !reducedMotion ? Math.sin(Math.min(1, since / 0.9) * Math.PI) : 0
    if (current && since > (current.kind === 'sip' ? 0.9 : 1.1)) {
      gesture.current = null
      puff.current = 1
    }
    if (mug.current) {
      mug.current.position.y = 0.022 * sipping
      mug.current.rotation.x = 0.32 * sipping
    }
    // The level follows the coffee: down during a sip, up while pouring.
    level.current = MathUtils.damp(level.current, left, current?.kind === 'refill' ? 2.6 : 4, delta)
    if (coffee.current) {
      const full = level.current / SIPS
      coffee.current.visible = level.current > 0.04
      coffee.current.position.y = LEVEL.empty + (LEVEL.full - LEVEL.empty) * full
      const radius = RADIUS - WALL - 0.0004 - (1 - full) * 0.003
      coffee.current.scale.set(radius, radius, 1)
    }

    puff.current = Math.max(0, puff.current - delta / 2.4)
    const hot = left > 0 || current?.kind === 'refill' ? 1 : 0
    const uniforms = steam.uniforms
    uniforms.time.value = clock.elapsedTime
    // The room's light eases between times of day, and so does the steam's.
    daylight.current = MathUtils.damp(daylight.current, STEAM_LIGHT[time], 1.1, delta)
    const light = daylight.current + stage.lamp.level * 0.35
    uniforms.strength.value = MathUtils.damp(uniforms.strength.value, reducedMotion ? 0 : hot * (0.32 + 0.45 * puff.current) * Math.min(1, light * 1.4), 3, delta)
    const warm = stage.sun.color
    uniforms.color.value = [MathUtils.lerp(1, warm.r, 0.35) * light, MathUtils.lerp(1, warm.g, 0.35) * light, MathUtils.lerp(1, warm.b, 0.35) * light]
  })

  return (
    <group
      onClick={onClick}
      onPointerOut={() => setHovered(false)}
      onPointerOver={(event) => {
        event.stopPropagation()
        setHovered(true)
      }}
    >
      <mesh position={[0, 0.003, 0]} receiveShadow>
        <cylinderGeometry args={[0.055, 0.056, 0.006, 48]} />
        <DeskMaterial surface="terracotta" color={palette.terracotta} roughness={0.75} />
      </mesh>
      <group position={[0, 0.006, 0]} ref={mug}>
        <mesh castShadow geometry={body} receiveShadow>
          <DeskMaterial surface="glaze" color={palette.cream} roughness={0.32} side={DoubleSide} />
        </mesh>
        <mesh castShadow position={[RADIUS + 0.0015, 0.05, 0]} rotation={[0, 0, -Math.PI / 2]}>
          <torusGeometry args={[0.021, 0.0062, 16, 32, Math.PI]} />
          <DeskMaterial surface="glaze" color={palette.cream} roughness={0.32} />
        </mesh>
        <mesh ref={coffee} rotation={[-Math.PI / 2, 0, 0]}>
          <circleGeometry args={[1, 40]} />
          <meshStandardMaterial color={palette.coffee} roughness={0.12} />
        </mesh>
        <mesh geometry={steamGeometry} material={steam} position={[0, HEIGHT - 0.004, 0]} raycast={() => {}} renderOrder={2} />
      </group>
      <A11yProxy label={t(left === 0 ? 'home.desk.mug.refill' : 'home.desk.mug.sip')} onActivate={drink} position={[0, 0.05, 0]} tabbable={look === null && leaving === null} />
    </group>
  )
}
