import { BufferGeometry, Curve, Float32BufferAttribute, Vector3 } from 'three'
import type { Journey } from '../../../content/journeys'
import { placeOnGlobe } from '../../../domain/globeSpin'

/**
 * A journey's path over a globe of the given radius: the great circle between its
 * two cities, rising off the surface to `rise` at its middle.
 */
export class RouteCurve extends Curve<Vector3> {
  private readonly from: Vector3
  private readonly to: Vector3
  private readonly angle: number

  constructor(
    journey: Journey,
    private readonly radius: number,
    private readonly rise: number,
  ) {
    super()
    this.from = new Vector3(...placeOnGlobe(journey.from.at))
    this.to = new Vector3(...placeOnGlobe(journey.to.at))
    this.angle = this.from.angleTo(this.to)
  }

  override getPoint(t: number, target = new Vector3()): Vector3 {
    const height = this.radius + this.rise * Math.sin(Math.PI * t)
    return target
      .copy(this.from)
      .multiplyScalar(Math.sin((1 - t) * this.angle))
      .addScaledVector(this.to, Math.sin(t * this.angle))
      .multiplyScalar(height / Math.sin(this.angle))
  }
}

/** A folded paper dart, `length` long: its nose toward +z and its wings spread across x, as `Object3D.lookAt` points things. */
export function createDartGeometry(length: number): BufferGeometry {
  const nose = [0, 0, 0.5]
  const [left, right] = [
    [-0.42, 0.06, -0.5],
    [0.42, 0.06, -0.5],
  ]
  const [foldLeft, foldRight, keel] = [
    [-0.07, 0.03, -0.42],
    [0.07, 0.03, -0.42],
    [0, -0.2, -0.42],
  ]
  const geometry = new BufferGeometry()
  const corners = [nose, foldLeft, left, nose, right, foldRight, nose, keel, foldLeft, nose, foldRight, keel]
  geometry.setAttribute('position', new Float32BufferAttribute(corners.flat().map((value) => value * length), 3))
  geometry.computeVertexNormals()
  return geometry
}
