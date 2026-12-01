import { useRef, type ReactElement } from 'react'
import { useFrame, useThree } from '@react-three/fiber'
import { Bloom, DepthOfField, EffectComposer, N8AO, SMAA, ToneMapping, Vignette } from '@react-three/postprocessing'
import { ToneMappingMode, type DepthOfFieldEffect } from 'postprocessing'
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

/** The fields of n8ao's `N8AOPostPass` used here; n8ao ships no types. */
type AmbientOcclusionPass = { autoDetectTransparency: boolean; configuration: { transparencyAware: boolean } }

/**
 * Once n8ao finds a transparent material (the glass, the steam, the dust, the printed
 * decals), it renders the scene twice more every frame to keep AO off them. They are thin
 * or tiny here, so they take the AO of whatever is behind them instead.
 */
function skipTransparency(pass: AmbientOcclusionPass | null) {
  if (!pass) return
  pass.autoDetectTransparency = false
  pass.configuration.transparencyAware = false
}

export function Effects({ tier, focusPoint }: { tier: QualityTier; focusPoint: Vector3 }) {
  const { look, leaving } = useDesk()
  const closeUp = look !== null || leaving !== null
  const dpr = useThree((state) => state.viewport.dpr)
  // Sparse screens need MSAA for clean edges. On dense ones SMAA is enough, and MSAA with AO
  // halved the frame rate: 34 fps instead of 60 on an M3 Pro at 1440 × 900, twice the density.
  const multisample = tier === 'high' && dpr < 1.5

  const effects: ReactElement[] = []
  if (tier === 'high') effects.push(<N8AO aoRadius={0.06} distanceFalloff={0.5} halfRes intensity={1.6} key="ao" ref={skipTransparency} />)
  if (tier === 'high' || (tier === 'medium' && closeUp)) effects.push(<FocusedDepthOfField closeUp={closeUp} focusPoint={focusPoint} key="dof" />)
  // Only real light sources glow (the bulb, the OLED, lit pads); lamp-lit paper stays crisp.
  if (tier !== 'low') effects.push(<Bloom intensity={0.45} key="bloom" luminanceSmoothing={0.15} luminanceThreshold={1.15} mipmapBlur />)
  effects.push(<ToneMapping key="tone" mode={ToneMappingMode.NEUTRAL} />)
  effects.push(<Vignette darkness={0.42} key="vignette" offset={0.28} />)
  // No film grain: at full density it read as noise all over the picture.
  if (tier === 'high' && !multisample) effects.push(<SMAA key="smaa" />)

  return <EffectComposer multisampling={multisample ? 4 : 0}>{effects}</EffectComposer>
}
