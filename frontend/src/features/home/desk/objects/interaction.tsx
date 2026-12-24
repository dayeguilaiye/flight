import { useEffect, useRef, useState, type ReactNode } from 'react'
import { useFrame, type ThreeEvent } from '@react-three/fiber'
import { Html } from '@react-three/drei'
import { MathUtils, type Group } from 'three'
import { useI18n } from '../../../../shared/i18n/I18nProvider'
import type { TranslationKey } from '../../../../shared/i18n/resources'
import type { Vec3 } from '../../domain/framing'
import type { DeskObjectId, Placement } from '../../domain/layout'
import type { FocusableId } from '../../domain/look'
import { useDesk } from '../DeskContext'

const HOVER_LIFT = 0.008

/**
 * R3F sends a click to everything that was under the pointer when it went down,
 * so the end of a drag (aiming the lamp, flicking the plane, carrying the note,
 * turning a page) lands as a click on whatever it ends over. Past this many
 * pixels of travel it is not a tap.
 */
export const isTap = (event: ThreeEvent<MouseEvent>) => event.delta <= 6

/** Desk objects name their group, so things stuck to them (the sticky note) can find them again after the desk is rebuilt. */
export const DESK_OBJECT = 'desk:'
export const deskObjectName = (id: DeskObjectId | 'room' | 'console:held') => `${DESK_OBJECT}${id}`

let hoveredCount = 0

/**
 * Shows the pointer cursor while anything interactive is hovered. A sticker and
 * the object it sits on are hovered at the same time, so this counts instead of
 * letting whichever hover ends first reset the cursor.
 */
export function useHoverCursor(active: boolean) {
  useEffect(() => {
    if (!active) return
    hoveredCount += 1
    document.body.style.cursor = 'pointer'
    return () => {
      hoveredCount -= 1
      if (hoveredCount === 0) document.body.style.cursor = ''
    }
  }, [active])
}

/**
 * Keeps a group at its placement. The first frame snaps; later layout changes
 * (rotating a phone) glide, and `lift` raises the object while it is hovered.
 */
function usePlacement(placement: Placement, lift: number) {
  const group = useRef<Group>(null)
  const placed = useRef(false)

  useFrame((_, delta) => {
    const current = group.current
    if (!current) return
    const [x, y, z] = placement.position
    const yaw = MathUtils.degToRad(placement.yaw)
    if (!placed.current) {
      current.position.set(x, y + lift, z)
      current.rotation.y = yaw
      placed.current = true
      return
    }
    current.position.x = MathUtils.damp(current.position.x, x, 8, delta)
    current.position.z = MathUtils.damp(current.position.z, z, 8, delta)
    current.position.y = MathUtils.damp(current.position.y, y + lift, 14, delta)
    current.rotation.y = MathUtils.damp(current.rotation.y, yaw, 8, delta)
  })

  return group
}

type A11yProxyProps = {
  label: string
  tabbable: boolean
  onActivate: () => void
  position?: Vec3
}

/**
 * An invisible button that follows a 3D object on screen. Pointer input passes
 * through to the canvas; keyboard and screen-reader users reach the object here.
 */
export function A11yProxy({ label, tabbable, onActivate, position = [0, 0.03, 0] }: A11yProxyProps) {
  return (
    // Both wrapper layers must ignore the pointer: drei's `pointerEvents` prop only
    // applies in transform mode, and a hit on the wrapper would give R3F the wrong offsets.
    <Html center position={position} style={{ pointerEvents: 'none' }} wrapperClass="desk-proxy-anchor" zIndexRange={[15, 11]}>
      <button aria-label={label} className="desk-proxy" disabled={!tabbable} onClick={onActivate} type="button" />
    </Html>
  )
}

const objectNames: Record<FocusableId, TranslationKey> = {
  notebook: 'home.desk.object.notebook',
  keyboard: 'home.desk.object.keyboard',
  console: 'home.desk.object.console',
  crate: 'home.desk.object.crate',
  globe: 'home.desk.object.globe',
}

type FocusableObjectProps = {
  id: FocusableId
  placement: Placement
  /** Where the keyboard proxy sits, relative to the object. */
  proxyAt?: Vec3
  children: ReactNode
}

/** An object with a close-up: tap to look closer; while another object is in close-up, a tap leaves it. */
export function FocusableObject({ id, placement, proxyAt, children }: FocusableObjectProps) {
  const { t } = useI18n()
  const { look, leaving, onFocus, onExit } = useDesk()
  const [hovered, setHovered] = useState(false)
  const overview = look === null && leaving === null
  const group = usePlacement(placement, hovered && overview ? HOVER_LIFT : 0)
  useHoverCursor(hovered && look !== id)

  const handleClick = (event: ThreeEvent<MouseEvent>) => {
    event.stopPropagation()
    if (!isTap(event)) return
    if (look === null) onFocus(id)
    else if (look !== id) onExit()
  }

  return (
    <group
      onClick={handleClick}
      name={deskObjectName(id)}
      onPointerOut={() => setHovered(false)}
      onPointerOver={(event) => {
        event.stopPropagation()
        setHovered(true)
      }}
      ref={group}
    >
      {/* Before the children, so Tab reaches the object before the sticker on it. */}
      <A11yProxy label={t('home.desk.lookAt', { name: t(objectNames[id]) })} onActivate={() => onFocus(id)} position={proxyAt} tabbable={overview} />
      {children}
    </group>
  )
}

type ToyProps = {
  id: DeskObjectId
  placement: Placement
  children: ReactNode
  /** A labelled action for the pointer and the keyboard alike. */
  action?: { label: string; onActivate: () => void }
  /** Otherwise, what a tap does on the desk overview. */
  onTap?: (event: ThreeEvent<MouseEvent>) => void
}

/** Places a desk object; in a close-up, tapping it goes back to the desk. */
export function Toy({ id, placement, children, action, onTap }: ToyProps) {
  const { look, leaving, onExit } = useDesk()
  const [hovered, setHovered] = useState(false)
  const group = usePlacement(placement, 0)
  useHoverCursor(hovered && action !== undefined && look === null)

  return (
    <group
      onClick={(event) => {
        event.stopPropagation()
        if (!isTap(event)) return
        if (look) onExit()
        else if (action) action.onActivate()
        else onTap?.(event)
      }}
      name={deskObjectName(id)}
      onPointerOut={() => setHovered(false)}
      onPointerOver={(event) => {
        event.stopPropagation()
        setHovered(true)
      }}
      ref={group}
    >
      {children}
      {action ? <A11yProxy label={action.label} onActivate={action.onActivate} tabbable={look === null && leaving === null} /> : null}
    </group>
  )
}
