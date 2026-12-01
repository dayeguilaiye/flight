import { Quaternion, Vector3, type Object3D } from 'three'
import type { WorkId } from '../../content/works'
import type { DiveSurface } from '../../domain/departure'
import type { Vec3 } from '../../domain/framing'

const nameFor = (work: WorkId) => `dive:${work}`

type DiveTargetProps = {
  work: WorkId
  /** The surface's center, in the parent's space. */
  position: Vec3
  rotation?: Vec3
  /** Width (along local x) and height (along local z) in meters; the surface faces local +y. */
  size: readonly [number, number]
}

/** Marks the screen or page the camera dives into on the way to `work`. */
export function DiveTarget({ work, position, rotation = [0, 0, 0], size }: DiveTargetProps) {
  return <group name={nameFor(work)} position={position} rotation={rotation} userData={{ size }} />
}

const scratch = { position: new Vector3(), quaternion: new Quaternion(), scale: new Vector3(), normal: new Vector3() }

/** The work's dive surface in world space, wherever its object is now, or null before it mounts. */
export function findDiveSurface(scene: Object3D, work: WorkId): DiveSurface | null {
  const target = scene.getObjectByName(nameFor(work))
  if (!target) return null
  target.updateWorldMatrix(true, false)
  const { position, quaternion, scale, normal } = scratch
  target.matrixWorld.decompose(position, quaternion, scale)
  normal.set(0, 1, 0).applyQuaternion(quaternion)
  const [width, height] = target.userData.size as [number, number]
  return { center: [position.x, position.y, position.z], normal: [normal.x, normal.y, normal.z], size: [width * scale.x, height * scale.z] }
}
