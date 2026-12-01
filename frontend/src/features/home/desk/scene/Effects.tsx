import { useEffect, useMemo, useRef, type ReactElement } from 'react'
import { useFrame, useThree } from '@react-three/fiber'
import { Bloom, EffectComposer } from '@react-three/postprocessing'
import { EffectPass, SMAAEffect } from 'postprocessing'
import { MathUtils, type DirectionalLight, type PerspectiveCamera, type Vector3 } from 'three'
import type { TimeOfDay } from '../../domain/timeOfDay'
import type { QualityTier } from '../support'
import { useDesk } from '../DeskContext'
import { AmbientOcclusionEffect } from './ambientOcclusion'
import { FocusBlurEffect } from './focusBlur'
import { GradeEffect, grades } from './grade'
import { LightShaftsEffect } from './lightShafts'
import { SUN_NAME } from './Lighting'
import { GLASS_Z } from './roomLayout'

/** Matches the lighting's pace between times of day. */
const GRADE_RATE = 1.1

/** Depth of field: how far behind the focus stays sharp, how quickly it blurs beyond, and how much. */
const FOCUS = {
  closeUp: { range: 0.06, falloff: 0.16, strength: 1 },
  // From afar only the window and the wall soften.
  overview: { range: 0.5, falloff: 1.0, strength: 0.7 },
}

/** Keeps depth of field focused on whatever the camera is looking at. */
function FocusBlur({ focusPoint, closeUp }: { focusPoint: Vector3; closeUp: boolean }) {
  const camera = useThree((state) => state.camera) as PerspectiveCamera
  const effect = useMemo(() => new FocusBlurEffect(camera), [camera])
  useEffect(() => () => effect.dispose(), [effect])
  const focus = useRef({ ...(closeUp ? FOCUS.closeUp : FOCUS.overview) })
  useFrame((_, delta) => {
    const goal = closeUp ? FOCUS.closeUp : FOCUS.overview
    const current = focus.current
    current.range = MathUtils.damp(current.range, goal.range, 4, delta)
    current.falloff = MathUtils.damp(current.falloff, goal.falloff, 4, delta)
    current.strength = MathUtils.damp(current.strength, goal.strength, 4, delta)
    // The camera looks straight at the focus point, so its distance is its depth.
    effect.setFocus(camera.position.distanceTo(focusPoint), current.range, current.falloff, current.strength)
  })
  return <primitive dispose={null} object={effect} />
}

/** Six centimeters of reach: the shading where objects meet the desk and each other. */
const AMBIENT_OCCLUSION = { radius: 0.06, intensity: 1.5 }

/** Contact shading in corners and under objects. */
function AmbientOcclusion() {
  const camera = useThree((state) => state.camera) as PerspectiveCamera
  const effect = useMemo(() => new AmbientOcclusionEffect(camera, AMBIENT_OCCLUSION), [camera])
  useEffect(() => () => effect.dispose(), [effect])
  return <primitive dispose={null} object={effect} />
}

/** How strongly the window's beam shows in the air; none at night. */
const SHAFTS: Record<TimeOfDay, number> = { day: 0.09, dusk: 0.07, night: 0 }

/** The window's beam in the air, by day and at dusk. */
function LightShafts() {
  const { time, reducedMotion } = useDesk()
  const camera = useThree((state) => state.camera) as PerspectiveCamera
  const scene = useThree((state) => state.scene)
  const effect = useMemo(() => new LightShaftsEffect(camera, GLASS_Z), [camera])
  useEffect(() => () => effect.dispose(), [effect])
  const amount = useRef(SHAFTS[time])
  const sun = useRef<DirectionalLight | null>(null)
  useFrame((_, delta) => {
    amount.current = reducedMotion ? SHAFTS[time] : MathUtils.damp(amount.current, SHAFTS[time], GRADE_RATE, delta)
    if (!sun.current?.parent) sun.current = (scene.getObjectByName(SUN_NAME) as DirectionalLight | undefined) ?? null
    effect.setSun(sun.current, amount.current)
  })
  return <primitive dispose={null} object={effect} />
}

/**
 * SMAA gets a pass of its own: inside a merged pass it would blend the pass's
 * input, undoing the effects before it.
 */
function AntiAliasing() {
  const camera = useThree((state) => state.camera)
  const pass = useMemo(() => new EffectPass(camera, new SMAAEffect()), [camera])
  useEffect(() => () => pass.dispose(), [pass])
  return <primitive dispose={null} object={pass} />
}

/** Tone mapping, grade, vignette and dither, easing to each time of day with the light. */
function Grade() {
  const { time, reducedMotion } = useDesk()
  // Starts at the first time of day, then follows it.
  const effect = useMemo(() => new GradeEffect(grades[time]), [])
  useEffect(() => () => effect.dispose(), [effect])
  useFrame((_, delta) => effect.approach(grades[time], reducedMotion ? 1 : 1 - Math.exp(-GRADE_RATE * delta)))
  return <primitive dispose={null} object={effect} />
}

export function Effects({ tier, focusPoint }: { tier: QualityTier; focusPoint: Vector3 }) {
  const { look, leaving } = useDesk()
  const closeUp = look !== null || leaving !== null
  const dpr = useThree((state) => state.viewport.dpr)
  // Sparse screens need MSAA for clean edges. On dense ones SMAA is enough, and MSAA doubles
  // the cost of every pass: 34 fps instead of 60 on an M3 Pro at 1440 × 900, twice the density.
  const multisample = tier === 'high' && dpr < 1.5

  const effects: ReactElement[] = []
  if (tier === 'high') effects.push(<AmbientOcclusion key="ao" />)
  if (tier === 'high' || (tier === 'medium' && closeUp)) effects.push(<FocusBlur closeUp={closeUp} focusPoint={focusPoint} key="dof" />)
  // After the blur: the beam is soft anyway, and before bloom and the grade, like any light.
  if (tier === 'high') effects.push(<LightShafts key="shafts" />)
  // Only real light sources glow (the bulb, the OLED, lit pads); lamp-lit paper stays crisp.
  if (tier !== 'low') effects.push(<Bloom intensity={0.45} key="bloom" luminanceSmoothing={0.15} luminanceThreshold={1.15} mipmapBlur />)
  // No film grain: at full density it read as noise all over the picture. The grade dithers instead.
  effects.push(<Grade key="grade" />)
  if (tier === 'high' && !multisample) effects.push(<AntiAliasing key="smaa" />)

  return <EffectComposer multisampling={multisample ? 4 : 0}>{effects}</EffectComposer>
}
