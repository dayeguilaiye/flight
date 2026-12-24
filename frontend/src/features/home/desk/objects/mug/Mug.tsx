import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { useFrame, type ThreeEvent } from '@react-three/fiber'
import { DoubleSide, MathUtils, PlaneGeometry, ShaderMaterial, type Group, type InstancedMesh, type Mesh } from 'three'
import { useI18n } from '../../../../../shared/i18n/I18nProvider'
import { useDesk } from '../../DeskContext'
import { palette } from '../../palette'
import { useDeskSound } from '../../sound'
import { useDeskStage } from '../../stage'
import { createNoiseTexture } from '../../textures'
import { A11yProxy, isTap, useHoverCursor } from '../interaction'
import { DeskMaterial } from '../../materials/DeskMaterial'
import { createCoffeeGeometry, createCoffeeMaterial } from './coffee'
import {
  BOTTOM,
  COASTER_HEIGHT,
  createBodyGeometry,
  createCoasterGeometry,
  createFootGeometry,
  createHandleGeometry,
  createStitchGeometry,
  HEIGHT,
  INNER_RADIUS,
  layStitches,
  STITCHES,
} from './geometry'

const SIPS = 4
/** The coffee's surface when full and when one sip is left, above the mug's floor. */
const LEVEL = { full: HEIGHT - 0.012, empty: BOTTOM + 0.002 }

/** Bare stoneware, where the glaze stops. */
const CLAY = '#cbb497'
/** Waxed thread, a shade paler than the leather. */
const STITCH = '#e3a585'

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
        float smoke = smoothstep(0.38, 0.92, texture2D(noise, uv).r);
        smoke *= smoothstep(0.0, 0.15, vUv.x) * smoothstep(1.0, 0.85, vUv.x);
        smoke *= smoothstep(0.0, 0.12, vUv.y) * smoothstep(1.0, 0.45, vUv.y);
        gl_FragColor = vec4(color, smoke * strength);
      }`,
  })
}

/** How much light the steam catches: daylight from the window, or the lamp at night. */
const STEAM_LIGHT = { day: 1.2, dusk: 0.9, night: 0.32 } as const

/** Where the coffee stands, kept for the visit. */
let sipsLeft = SIPS

export function Mug() {
  const { t } = useI18n()
  const { look, leaving, reducedMotion, time } = useDesk()
  const sound = useDeskSound()
  const stage = useDeskStage()
  const parts = useMemo(
    () => ({
      body: createBodyGeometry(),
      foot: createFootGeometry(),
      handle: createHandleGeometry(),
      coaster: createCoasterGeometry(),
      stitch: createStitchGeometry(),
      coffee: createCoffeeGeometry(),
    }),
    [],
  )
  const brew = useMemo(createCoffeeMaterial, [])
  const steamGeometry = useMemo(() => {
    const geometry = new PlaneGeometry(0.056, 0.15, 16, 64)
    geometry.translate(0, 0.075, 0)
    return geometry
  }, [])
  const steam = useMemo(createSteamMaterial, [])
  useEffect(
    () => () => {
      for (const geometry of Object.values(parts)) geometry.dispose()
      brew.map.dispose()
      brew.material.dispose()
      steamGeometry.dispose()
      steam.uniforms.noise.value.dispose()
      steam.dispose()
    },
    [brew, parts, steam, steamGeometry],
  )
  const stitches = useRef<InstancedMesh>(null)
  useLayoutEffect(() => {
    if (stitches.current) layStitches(stitches.current)
  }, [])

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
      // The surface hangs back as the mug tips, and stretches to reach the wall all around.
      const lag = -0.6 * 0.32 * sipping
      coffee.current.rotation.x = lag
      coffee.current.scale.set(INNER_RADIUS, 1, INNER_RADIUS / Math.cos(lag))
      const { cup, ripple } = brew.uniforms
      coffee.current.parent?.getWorldPosition(cup.value)
      cup.value.y += HEIGHT
      ripple.value.x = MathUtils.damp(ripple.value.x, current && !reducedMotion ? 0.09 : 0, current ? 6 : 2.2, delta)
      ripple.value.y = clock.elapsedTime * 13
    }

    puff.current = Math.max(0, puff.current - delta / 2.4)
    const hot = left > 0 || current?.kind === 'refill' ? 1 : 0
    const uniforms = steam.uniforms
    uniforms.time.value = clock.elapsedTime
    // The room's light eases between times of day, and so does the steam's.
    daylight.current = MathUtils.damp(daylight.current, STEAM_LIGHT[time], 1.1, delta)
    const light = daylight.current + stage.lamp.level * 0.35
    uniforms.strength.value = MathUtils.damp(uniforms.strength.value, reducedMotion ? 0 : hot * (0.5 + 0.35 * puff.current) * Math.min(1, light * 1.4), 3, delta)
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
      <mesh castShadow geometry={parts.coaster} receiveShadow>
        <DeskMaterial surface="rubber" color={palette.terracotta} roughness={0.62} vertexColors />
      </mesh>
      <instancedMesh args={[parts.stitch, undefined, STITCHES]} raycast={() => {}} receiveShadow ref={stitches}>
        <DeskMaterial surface="foam" color={STITCH} roughness={0.9} />
      </instancedMesh>
      <group position={[0, COASTER_HEIGHT, 0]} ref={mug}>
        <mesh castShadow geometry={parts.body} receiveShadow>
          <DeskMaterial surface="glaze" color={palette.cream} roughness={0.32} vertexColors />
        </mesh>
        <mesh castShadow geometry={parts.foot} receiveShadow>
          <DeskMaterial surface="terracotta" color={CLAY} roughness={0.95} />
        </mesh>
        <mesh castShadow geometry={parts.handle} receiveShadow>
          <DeskMaterial surface="glaze" color={palette.cream} roughness={0.32} />
        </mesh>
        <mesh geometry={parts.coffee} material={brew.material} ref={coffee} />
        <mesh geometry={steamGeometry} material={steam} position={[0, HEIGHT - 0.004, 0]} raycast={() => {}} renderOrder={2} />
      </group>
      <A11yProxy label={t(left === 0 ? 'home.desk.mug.refill' : 'home.desk.mug.sip')} onActivate={drink} position={[0, 0.05, 0]} tabbable={look === null && leaving === null} />
    </group>
  )
}
