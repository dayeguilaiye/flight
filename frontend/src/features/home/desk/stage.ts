import { createContext, useContext } from 'react'
import { Color, Vector3 } from 'three'
import type { WorkId } from '../content/works'

/**
 * What the light and the toys are doing right now, for the things that follow
 * them every frame (dust in the beams, steam, stickers). Owners write it in
 * `useFrame`; readers never re-render for it.
 */
export type DeskStage = {
  /** Written by the lighting: direction toward the sun, eased color and intensity. */
  sun: { direction: Vector3; color: Color; intensity: number }
  /** Written by the lighting: the hemisphere's sky and ground colors and its intensity. */
  ambient: { sky: Color; ground: Color; intensity: number }
  /** Written by the window: 0 with the blinds up, 1 lowered and open. */
  blinds: number
  /** Written by the lamp: the bulb and its aim in world space, and its brightness 0…1. */
  lamp: { position: Vector3; direction: Vector3; level: number; angle: number }
  /** Set when something points at a work (the paper plane landing): clock time of the shimmer. */
  shimmer: Partial<Record<WorkId, number>>
  /** Dust raised by taps on the desk, oldest first, at most a few. */
  puffs: Array<{ origin: Vector3; at: number }>
}

export function createDeskStage(): DeskStage {
  return {
    sun: { direction: new Vector3(0, 1, 0), color: new Color(), intensity: 0 },
    ambient: { sky: new Color(), ground: new Color(), intensity: 0 },
    blinds: 0,
    lamp: { position: new Vector3(), direction: new Vector3(0, -1, 0), level: 0, angle: 0.78 },
    shimmer: {},
    puffs: [],
  }
}

export const DeskStageContext = createContext<DeskStage | null>(null)

export function useDeskStage(): DeskStage {
  const stage = useContext(DeskStageContext)
  if (!stage) throw new Error('useDeskStage must be used inside the desk canvas')
  return stage
}
