import { useEffect, useMemo, useRef, useState } from 'react'
import { useFrame, useThree } from '@react-three/fiber'
import { PerspectiveCamera } from '@react-three/drei'
import { MathUtils, Quaternion, Vector3, type PerspectiveCamera as Camera } from 'three'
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
/**
 * The opening move: the desk is first seen from a little further back and higher,
 * and the camera settles in while the loading veil lifts.
 */
const OPENING = { frame: 1.16, elevation: 5, ease: 1.5, seconds: 2.6 }

/**
 * Tilting a phone swings the camera around what it looks at, as if the screen were a window
 * onto the desk: up to `swing` degrees for `degrees` of tilt, so tall things lean against
 * the desk under them.
 */
const TILT = { degrees: 12, swing: 6, ease: 6, settle: 0.012 }

/**
 * How a phone is tilted away from the way it has been held lately: −1…1 across the screen
 * (right edge away from the viewer is positive) and along it (top edge toward the viewer
 * is positive). The desk never asks for the sensor: where a browser wants a prompt first
 * (iOS), no readings arrive and the camera stays put.
 */
function useTilt(active: boolean) {
  const tilt = useRef({ across: 0, along: 0 })
  useEffect(() => {
    if (!active) return
    const state = tilt.current
    let level: { beta: number; gamma: number } | null = null
    const onOrientation = ({ beta, gamma }: DeviceOrientationEvent) => {
      if (beta === null || gamma === null) return
      level ??= { beta, gamma }
      // However the phone is held becomes level again within a few seconds.
      level.beta += (beta - level.beta) * TILT.settle
      level.gamma += (gamma - level.gamma) * TILT.settle
      const front = MathUtils.clamp((beta - level.beta) / TILT.degrees, -1, 1)
      const side = MathUtils.clamp((gamma - level.gamma) / TILT.degrees, -1, 1)
      // The sensor's axes belong to the device; the picture turns with the screen.
      const turned = window.screen.orientation?.angle ?? 0
      if (turned === 90) [state.across, state.along] = [front, -side]
      else if (turned === 270) [state.across, state.along] = [-front, side]
      else if (turned === 180) [state.across, state.along] = [-side, -front]
      else [state.across, state.along] = [side, front]
    }
    window.addEventListener('deviceorientation', onOrientation)
    return () => {
      window.removeEventListener('deviceorientation', onOrientation)
      state.across = 0
      state.along = 0
    }
  }, [active])
  return tilt
}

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
  const tilt = useTilt(!finePointer && !reducedMotion)
  const lean = useRef({ across: 0, along: 0 })
  const swing = useMemo(() => ({ axis: new Vector3(), turn: new Quaternion(), arm: new Vector3() }), [])
  /** The shot the dive started from, and when. */
  const departure = useRef<{ from: CameraShot; start: number } | null>(null)
  /** The work the visitor came back from: the camera pulls out of it once it is on the desk. */
  const [returning] = useState(() => (reducedMotion ? null : returnTrip.peek()))
  const arrival = useRef<{ start: number | null } | null>(returning ? { start: null } : null)
  /** Waiting for the veil, then the clock time the opening move began; null once it is over or does not apply. */
  const opening = useRef<'waiting' | number | null>(look || returning || reducedMotion ? null : 'waiting')
  useEffect(() => returnTrip.clear(), [])

  useFrame(({ pointer, clock, scene }, delta) => {
    const cam = camera.current
    if (!cam) return
    const target = goalTarget.set(...goal.target)

    if (!current.current || reducedMotion) {
      const wide = opening.current === 'waiting' && !reducedMotion
      current.current = {
        target: target.clone(),
        azimuth: goal.azimuth,
        elevation: goal.elevation + (wide ? OPENING.elevation : 0),
        width: goal.frame[0] * (wide ? OPENING.frame : 1),
        height: goal.frame[1] * (wide ? OPENING.frame : 1),
        fov: goal.fov,
      }
    }
    const shot = current.current
    // The opening move holds until the desk is ready, then eases in slowly; going anywhere ends it.
    let ease = EASE
    if (opening.current !== null) {
      if (look || leaving) opening.current = null
      else if (opening.current === 'waiting') {
        if (ready) opening.current = clock.elapsedTime
        ease = 0
      } else if (clock.elapsedTime - opening.current < OPENING.seconds) ease = OPENING.ease
      else opening.current = null
    }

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
      shot.target.lerp(target, 1 - Math.exp(-ease * delta))
      shot.azimuth = MathUtils.damp(shot.azimuth, goal.azimuth, ease, delta)
      shot.elevation = MathUtils.damp(shot.elevation, goal.elevation, ease, delta)
      shot.width = MathUtils.damp(shot.width, goal.frame[0], ease, delta)
      shot.height = MathUtils.damp(shot.height, goal.frame[1], ease, delta)
      shot.fov = MathUtils.damp(shot.fov, goal.fov, ease, delta)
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
    // On the desk overview only: up close the camera has to stay where the object is played from.
    const leaning = !look && !leaving
    lean.current.across = MathUtils.damp(lean.current.across, leaning ? tilt.current.across : 0, TILT.ease, delta)
    lean.current.along = MathUtils.damp(lean.current.along, leaning ? tilt.current.along : 0, TILT.ease, delta)
    if (Math.abs(lean.current.across) > 1e-4 || Math.abs(lean.current.along) > 1e-4) {
      // A window's far edge shows more of what lies on that side: the eye goes the other way.
      // Swung on the camera's own axes, because looking at the target again from nearly
      // overhead would roll the whole picture.
      const reach = MathUtils.degToRad(TILT.swing)
      const { axis, turn, arm } = swing
      arm.copy(cam.position).sub(shot.target)
      for (const [x, y, amount] of [[0, 1, lean.current.across], [1, 0, lean.current.along]] as const) {
        turn.setFromAxisAngle(axis.set(x, y, 0).applyQuaternion(cam.quaternion), -amount * reach)
        arm.applyQuaternion(turn)
        cam.quaternion.premultiply(turn)
      }
      cam.position.copy(shot.target).add(arm)
    }
    focusPoint.copy(shot.target)
  })

  return <PerspectiveCamera far={30} fov={goal.fov} makeDefault near={NEAR} ref={camera} />
}
