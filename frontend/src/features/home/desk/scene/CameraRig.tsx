import { useMemo, useRef } from 'react'
import { useFrame, useThree } from '@react-three/fiber'
import { PerspectiveCamera } from '@react-three/drei'
import { MathUtils, Vector3, type PerspectiveCamera as Camera } from 'three'
import { cameraPosition, diveShot, type CameraShot } from '../../domain/framing'
import { useDesk, useDeskLayout } from '../DeskContext'

/** Lower is slower. Leaving uses a slower, more deliberate push. */
const EASE = 4.2
const EASE_LEAVING = 2.8

/**
 * Flies the camera between shots by easing the shot itself (target, angles,
 * frame, field of view), so moves arc around the subject instead of cutting
 * straight lines through the scene.
 */
export function CameraRig({ focusPoint }: { focusPoint: Vector3 }) {
  const { look, leaving, reducedMotion, keyboardPan } = useDesk()
  const layout = useDeskLayout()
  const aspect = useThree((state) => state.size.width / state.size.height)
  const camera = useRef<Camera>(null)
  const finePointer = useMemo(() => window.matchMedia('(pointer: fine)').matches, [])

  let goal: CameraShot = leaving ? diveShot(layout.closeUps[leaving.object]) : look ? layout.closeUps[look] : layout.overview
  if (look === 'keyboard' && !leaving && layout.keyboardPan) {
    const [x, y, z] = goal.target
    goal = { ...goal, target: [x + keyboardPan - layout.keyboardPan.initial, y, z] }
  }
  const current = useRef<{ target: Vector3; azimuth: number; elevation: number; width: number; height: number; fov: number } | null>(null)
  const goalTarget = useMemo(() => new Vector3(), [])
  const parallax = finePointer && !reducedMotion && !look && !leaving

  useFrame(({ pointer }, delta) => {
    const cam = camera.current
    if (!cam) return
    const target = goalTarget.set(...goal.target)

    if (!current.current || reducedMotion) {
      current.current = { target: target.clone(), azimuth: goal.azimuth, elevation: goal.elevation, width: goal.frame[0], height: goal.frame[1], fov: goal.fov }
    } else {
      const ease = leaving ? EASE_LEAVING : EASE
      const shot = current.current
      shot.target.lerp(target, 1 - Math.exp(-ease * delta))
      shot.azimuth = MathUtils.damp(shot.azimuth, goal.azimuth, ease, delta)
      shot.elevation = MathUtils.damp(shot.elevation, goal.elevation, ease, delta)
      shot.width = MathUtils.damp(shot.width, goal.frame[0], ease, delta)
      shot.height = MathUtils.damp(shot.height, goal.frame[1], ease, delta)
      shot.fov = MathUtils.damp(shot.fov, goal.fov, ease, delta)
    }

    const shot = current.current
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

  return <PerspectiveCamera far={30} fov={goal.fov} makeDefault near={0.02} ref={camera} />
}
