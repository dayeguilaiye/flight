import { useRef, type ReactElement } from 'react'
import { useFrame } from '@react-three/fiber'
import { Bloom, DepthOfField, EffectComposer, N8AO, Noise, ToneMapping, Vignette } from '@react-three/postprocessing'
import { BlendFunction, ToneMappingMode, type DepthOfFieldEffect } from 'postprocessing'
import type { Vector3 } from 'three'
import type { QualityTier } from '../support'
import { useDesk } from '../DeskContext'

/** Keeps depth of field focused on whatever the camera is looking at. */
function FocusedDepthOfField({ focusPoint, closeUp }: { focusPoint: Vector3; closeUp: boolean }) {
  const effect = useRef<DepthOfFieldEffect>(null)
  useFrame(() => {
    effect.current?.target?.copy(focusPoint)
  })
  return <DepthOfField bokehScale={closeUp ? 3.2 : 1.4} ref={effect} target={[0, 0, 0]} worldFocusRange={closeUp ? 0.14 : 0.55} />
}

export function Effects({ tier, focusPoint }: { tier: QualityTier; focusPoint: Vector3 }) {
  const { look, leaving } = useDesk()
  const closeUp = look !== null || leaving !== null

  const effects: ReactElement[] = []
  if (tier === 'high') effects.push(<N8AO aoRadius={0.06} distanceFalloff={0.5} halfRes intensity={1.6} key="ao" />)
  if (tier === 'high' || (tier === 'medium' && closeUp)) effects.push(<FocusedDepthOfField closeUp={closeUp} focusPoint={focusPoint} key="dof" />)
  // Only real light sources glow (the bulb, the OLED, lit pads); lamp-lit paper stays crisp.
  if (tier !== 'low') effects.push(<Bloom intensity={0.45} key="bloom" luminanceSmoothing={0.15} luminanceThreshold={1.15} mipmapBlur />)
  effects.push(<ToneMapping key="tone" mode={ToneMappingMode.NEUTRAL} />)
  // After tone mapping: a soft-light blend over HDR highlights goes negative and speckles them cyan.
  effects.push(<Vignette darkness={0.42} key="vignette" offset={0.28} />)
  if (tier === 'high') effects.push(<Noise blendFunction={BlendFunction.SOFT_LIGHT} key="grain" opacity={0.24} />)

  return <EffectComposer multisampling={tier === 'high' ? 4 : 0}>{effects}</EffectComposer>
}
