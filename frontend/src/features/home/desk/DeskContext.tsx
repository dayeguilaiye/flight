import { createContext, useContext } from 'react'
import { useThree } from '@react-three/fiber'
import type { Work } from '../content/works'
import { layoutForAspect, layouts, type DeskLayout } from '../domain/layout'
import type { FocusableId } from '../domain/look'
import type { TimeOfDay } from '../domain/timeOfDay'
import type { QualityTier } from './support'

export type DeskState = {
  look: FocusableId | null
  leaving: Work | null
  /** Seconds the departure takes, from the tap on the sticker to the work page. */
  leaveDuration: number
  /** The desk is compiled and the loading veil is lifting. */
  ready: boolean
  reducedMotion: boolean
  time: TimeOfDay
  /** The current rendering tier; textures size themselves by it. */
  quality: QualityTier
  /** The portrait keyboard close-up's position along the keyboard (see `DeskLayout.keyboardPan`). */
  keyboardPan: number
  /** On by default at night; a click on the lamp overrides it until the time of day changes. */
  lampOn: boolean
  blindsDown: boolean
  soundOn: boolean
  onToggleLamp: () => void
  onToggleBlinds: () => void
  onToggleSound: () => void
  onFocus: (id: FocusableId) => void
  onExit: () => void
  onLeave: (work: Work) => void
  onOpenStickers: () => void
}

export const DeskContext = createContext<DeskState | null>(null)

export function useDesk(): DeskState {
  const desk = useContext(DeskContext)
  if (!desk) throw new Error('useDesk must be used inside the desk canvas')
  return desk
}

/** The arrangement that fits the canvas: a 3/4 view when wide, a flat lay when tall. */
export function useDeskLayout(): DeskLayout {
  const aspect = useThree((state) => state.size.width / state.size.height)
  return layouts[layoutForAspect(aspect)]
}
