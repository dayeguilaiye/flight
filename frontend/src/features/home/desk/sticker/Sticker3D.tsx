import { useEffect, useMemo, useRef, useState } from 'react'
import { useFrame } from '@react-three/fiber'
import { useTexture } from '@react-three/drei'
import { MathUtils, Mesh, Quaternion, SRGBColorSpace, Vector3, type Group, type Texture } from 'three'
import { useI18n } from '../../../../shared/i18n/I18nProvider'
import type { Work } from '../../content/works'
import { DEPARTURE_PHASES, easeInOut, easeOut, phase } from '../../domain/departure'
import type { Vec3 } from '../../domain/framing'
import { useDesk } from '../DeskContext'
import { useDeskStage } from '../stage'
import { A11yProxy, isTap, useHoverCursor } from '../objects/interaction'
import { stickerDataUrl, stickerUrlFor } from './stickerArt'
import { createStickerGeometry, createStickerMaterial } from './stickerMaterial'

/** Every Flight sticker has the same size, 3.8 cm across. */
export const STICKER_SIZE = 0.038

/** A sheen sweeps across each sticker every few seconds; stickers are out of step. */
const SHEEN_PERIOD = 6.5
const SHEEN_SWEEP = 1.1
/** Two quick sweeps when something points at the sticker. */
const SHIMMER_SECONDS = 1.4

function sheenOffset(id: string): number {
  let hash = 0
  for (const char of id) hash = (hash * 31 + char.charCodeAt(0)) % 997
  return (hash / 997) * SHEEN_PERIOD
}

export function useStickerTexture(url = stickerDataUrl): Texture {
  return useTexture(url, (texture) => {
    texture.colorSpace = SRGBColorSpace
    texture.anisotropy = 8
  })
}

type Sticker3DProps = {
  work: Work
  /** Position on the object's surface; the sticker lies flat, facing up. */
  position: Vec3
  /** Rotation within the surface plane, in radians. */
  spin?: number
  /**
   * Hides the sticker without unmounting it: its proxy is a drei `Html` root, and
   * unmounting one mid-render makes React warn. A hidden sticker cannot be clicked.
   */
  hidden?: boolean
}

const noRaycast = () => {}

/**
 * Where the flight ends, in the camera's space: past the top right of the frame,
 * a hand's width in front of the lens. As a share of the half-frame at that depth.
 */
const FLIGHT_END = { right: 1.35, up: 0.9, depth: 0.16 }
/** A quarter turn while it flies, so it tumbles a little. */
const FLIGHT_SPIN = 0.7

/** The one control that leaves the desk: hover lifts its edge, a press peels it off. */
export function Sticker3D({ work, position, spin = 0, hidden = false }: Sticker3DProps) {
  const { t } = useI18n()
  const { look, leaving, leaveDuration, reducedMotion, onLeave } = useDesk()
  const stage = useDeskStage()
  const texture = useStickerTexture(stickerUrlFor(work))
  const geometry = useMemo(createStickerGeometry, [])
  const { material, uniforms } = useMemo(() => createStickerMaterial(texture), [texture])
  const [hovered, setHovered] = useState(false)
  const offset = useMemo(() => sheenOffset(work.id), [work.id])
  const peeling = leaving?.id === work.id
  useHoverCursor(hovered)

  useEffect(() => {
    // The front-right edge lifts first, toward the viewer.
    uniforms.peelDirection.value.set(0.72, -0.69).normalize()
  }, [uniforms])

  useEffect(
    () => () => {
      geometry.dispose()
      material.dispose()
    },
    [geometry, material],
  )

  const holder = useRef<Group>(null)
  const flyer = useRef<Group>(null)
  /** When this sticker was peeled off to leave, in clock seconds. */
  const flight = useRef<number | null>(null)
  const scratch = useMemo(() => ({ goal: new Vector3(), holder: new Quaternion(), face: new Quaternion(), turn: new Quaternion(), axis: new Vector3(0, 0, 1) }), [])

  useFrame(({ clock, camera }, delta) => {
    const sticker = flyer.current
    if (peeling && !reducedMotion && sticker && holder.current) {
      // Peeled off, it flies at the viewer and out past the top right of the frame.
      flight.current ??= clock.elapsedTime
      const progress = (clock.elapsedTime - flight.current) / leaveDuration
      const peel = easeOut(phase(progress, DEPARTURE_PHASES.peel))
      const fly = easeInOut(phase(progress, DEPARTURE_PHASES.flight))
      uniforms.peel.value = 0.92 * peel - 0.4 * fly
      const halfHeight = FLIGHT_END.depth * Math.tan(MathUtils.degToRad((camera as { fov?: number }).fov ?? 30) / 2)
      const halfWidth = halfHeight * (camera as { aspect?: number }).aspect!
      const goal = camera.localToWorld(scratch.goal.set(FLIGHT_END.right * halfWidth, FLIGHT_END.up * halfHeight, -FLIGHT_END.depth))
      sticker.position.copy(holder.current.worldToLocal(goal)).multiplyScalar(fly)
      // Turning to face the viewer: the camera's own orientation, seen from the sticker's holder.
      holder.current.getWorldQuaternion(scratch.holder)
      scratch.face.copy(scratch.holder).invert().multiply(camera.quaternion).multiply(scratch.turn.setFromAxisAngle(scratch.axis, FLIGHT_SPIN * fly))
      sticker.quaternion.identity().slerp(scratch.face, fly)
      sticker.visible = progress < DEPARTURE_PHASES.flight[1]
      return
    }
    if (flight.current !== null && sticker) {
      // A cancelled departure: back on its object.
      flight.current = null
      sticker.position.set(0, 0, 0)
      sticker.quaternion.identity()
      sticker.visible = true
    }

    // Something pointed here (the paper plane landing): the edge waves and two bright sweeps cross it.
    const shimmer = clock.elapsedTime - (stage.shimmer[work.id] ?? -Infinity)
    const shimmering = shimmer >= 0 && shimmer < SHIMMER_SECONDS
    const wave = shimmering && !reducedMotion ? 0.14 * Math.sin((shimmer / SHIMMER_SECONDS) * Math.PI) : 0
    const goal = peeling ? 0.92 : Math.max(hovered ? 0.16 : 0, wave)
    uniforms.peel.value = MathUtils.damp(uniforms.peel.value, goal, peeling ? 4.5 : 12, delta)
    uniforms.sheenPhase.value = shimmering
      ? ((shimmer % (SHIMMER_SECONDS / 2)) / (SHIMMER_SECONDS / 2)) * 1.1
      : ((clock.elapsedTime + offset) % SHEEN_PERIOD) / SHEEN_SWEEP
    uniforms.sheenStrength.value = reducedMotion ? 0 : shimmering ? 1.6 : hovered ? 1 : 0.85
  })

  const leave = () => onLeave(work)

  return (
    <group position={position} ref={holder} rotation={[-Math.PI / 2, 0, spin]} visible={!hidden}>
      <group ref={flyer}>
      <mesh
        geometry={geometry}
        material={material}
        onClick={(event) => {
          event.stopPropagation()
          if (isTap(event)) leave()
        }}
        onPointerOut={() => setHovered(false)}
        onPointerOver={() => setHovered(true)}
        raycast={hidden ? noRaycast : Mesh.prototype.raycast}
        scale={STICKER_SIZE}
      />
      </group>
      <A11yProxy
        label={t('home.desk.enter', { name: t(work.titleKey) })}
        onActivate={leave}
        position={[0, 0, 0.004]}
        tabbable={!hidden && leaving === null && (look === null || look === work.object)}
      />
    </group>
  )
}
