import { useEffect, useMemo, useRef, useState } from 'react'
import { useFrame, useThree } from '@react-three/fiber'
import { PerspectiveCamera } from '@react-three/drei'
import { MathUtils, Vector3, type PerspectiveCamera as Camera } from 'three'
import { ARRIVAL, blendShots, diveShotInto, easeInOut, easeOut } from '../../domain/departure'
import { cameraPosition, diveShot, type CameraShot } from '../../domain/framing'
import { returnTrip } from '../../hooks/departureMemory'
import { findDiveSurface } from '../departure/diveTarget'
import { useDesk, useDeskLayout } from '../DeskContext'

/** Lower is slower. */
const EASE = 4.2
/**
 * Close enough for the deepest dive (into the OLED, about 2 cm away). Fixed: the
 * effects linearize depth with the near plane the composer was given.
 */
const NEAR = 0.005

type Shot = { target: Vector3; azimuth: number; elevation: number; width: number; height: number; fov: number }

const toShot = (shot: Shot): CameraShot => ({
  target: [shot.target.x, shot.target.y, shot.target.z],
  azimuth: shot.azimuth,
  elevation: shot.elevation,
  frame: [shot.width, shot.height],
  fov: shot.fov,
})

function setShot(shot: Shot, from: CameraShot) {
  shot.target.set(...from.target)
  shot.azimuth = from.azimuth
  shot.elevation = from.elevation
  shot.width = from.frame[0]
  shot.height = from.frame[1]
  shot.fov = from.fov
}

/**
 * Flies the camera between shots by easing the shot itself (target, angles,
 * frame, field of view), so moves arc around the subject instead of cutting
 * straight lines through the scene.
 *
 * Leaving for a work, the camera dives into the object's screen or page on a
 * fixed schedule (it accelerates in, and the veil covers the end). Coming back
 * from one, it starts inside that surface and pulls back out.
 */
export function CameraRig({ focusPoint }: { focusPoint: Vector3 }) {
  const { look, leaving, leaveDuration, reducedMotion, keyboardPan, ready } = useDesk()
  const layout = useDeskLayout()
  const aspect = useThree((state) => state.size.width / state.size.height)
  const camera = useRef<Camera>(null)
  const finePointer = useMemo(() => window.matchMedia('(pointer: fine)').matches, [])

  let goal: CameraShot = look ? layout.closeUps[look] : layout.overview
  if (look === 'keyboard' && !leaving && layout.keyboardPan) {
    const [x, y, z] = goal.target
    goal = { ...goal, target: [x + keyboardPan - layout.keyboardPan.initial, y, z] }
  }
  const current = useRef<Shot | null>(null)
  const goalTarget = useMemo(() => new Vector3(), [])
  const parallax = finePointer && !reducedMotion && !look && !leaving
  /** The shot the dive started from, and when. */
  const departure = useRef<{ from: CameraShot; start: number } | null>(null)
  /** The work the visitor came back from: the camera pulls out of it once it is on the desk. */
  const [returning] = useState(() => (reducedMotion ? null : returnTrip.peek()))
  const arrival = useRef<{ start: number | null } | null>(returning ? { start: null } : null)
  useEffect(() => returnTrip.clear(), [])

  useFrame(({ pointer, clock, scene }, delta) => {
    const cam = camera.current
    if (!cam) return
    const target = goalTarget.set(...goal.target)

    if (!current.current || reducedMotion) {
      current.current = { target: target.clone(), azimuth: goal.azimuth, elevation: goal.elevation, width: goal.frame[0], height: goal.frame[1], fov: goal.fov }
    }
    const shot = current.current

    if (leaving && !reducedMotion) {
      departure.current ??= { from: toShot(shot), start: clock.elapsedTime }
      const { from, start } = departure.current
      const surface = findDiveSurface(scene, leaving.id)
      const dive = surface ? diveShotInto(surface, from) : diveShot(from)
      setShot(shot, blendShots(from, dive, easeInOut(Math.min(1, (clock.elapsedTime - start) / leaveDuration))))
    } else if (arrival.current && returning) {
      // Wait inside the surface until the loading veil starts to lift.
      const surface = findDiveSurface(scene, returning)
      if (surface) {
        if (ready) arrival.current.start ??= clock.elapsedTime + ARRIVAL.delay
        const start = arrival.current.start ?? Infinity
        const progress = Math.min(1, Math.max(0, (clock.elapsedTime - start) / ARRIVAL.duration))
        setShot(shot, blendShots(diveShotInto(surface, goal), goal, easeOut(progress)))
        if (progress >= 1) arrival.current = null
      } else setShot(shot, goal)
    } else {
      // A cancelled departure eases back from wherever the dive got to.
      departure.current = null
      shot.target.lerp(target, 1 - Math.exp(-EASE * delta))
      shot.azimuth = MathUtils.damp(shot.azimuth, goal.azimuth, EASE, delta)
      shot.elevation = MathUtils.damp(shot.elevation, goal.elevation, EASE, delta)
      shot.width = MathUtils.damp(shot.width, goal.frame[0], EASE, delta)
      shot.height = MathUtils.damp(shot.height, goal.frame[1], EASE, delta)
      shot.fov = MathUtils.damp(shot.fov, goal.fov, EASE, delta)
    }

    const position = cameraPosition(
      {
        target: [shot.target.x, shot.target.y, shot.target.z],
        azimuth: shot.azimuth + (parallax ? pointer.x * 1.4 : 0),
        elevation: shot.elevation + (parallax ? pointer.y * 0.9 : 0),
        frame: [shot.width, shot.height],
        fov: shot.fov,
      },
      aspect,
    )
    cam.position.set(...position)
    cam.fov = shot.fov
    cam.updateProjectionMatrix()
    cam.lookAt(shot.target)
    focusPoint.copy(shot.target)
  })

  return <PerspectiveCamera far={30} fov={goal.fov} makeDefault near={NEAR} ref={camera} />
}
