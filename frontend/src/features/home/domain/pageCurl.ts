export type StackSurface = (u: number) => number

export type Sheet = {
  width: number
  height: number
  right: StackSurface
  left: StackSurface
  maxRadius: number
}

export type Grab = {
  from: readonly [number, number]
  to: readonly [number, number]
}

/** Clamps `to` so the sheet stays attached to the spine. */
export function constrainGrab(sheet: Sheet, grab: Grab): Grab {
  const [u, v] = grab.from
  const [x, z] = grab.to
  // Both horizontal rest positions coincide on the spine, so this grab is stationary.
  if (u === 0) return { from: grab.from, to: grab.from }

  const halfHeight = sheet.height / 2
  const lowerRadius = Math.hypot(u, v + halfHeight)
  const upperRadius = Math.hypot(u, v - halfHeight)
  const lowerDistance = Math.hypot(x, z + halfHeight)
  const upperDistance = Math.hypot(x, z - halfHeight)
  if (lowerDistance <= lowerRadius && upperDistance <= upperRadius) return grab

  // The intersection of the endpoint disks is exactly the set of reflections
  // whose fold line leaves the entire spine on its stationary side.
  if (lowerDistance > lowerRadius) {
    const scale = lowerRadius / lowerDistance
    const projectedX = x * scale
    const projectedZ = -halfHeight + (z + halfHeight) * scale
    if (Math.hypot(projectedX, projectedZ - halfHeight) <= upperRadius) {
      return { from: grab.from, to: [projectedX, projectedZ] }
    }
  }
  if (upperDistance > upperRadius) {
    const scale = upperRadius / upperDistance
    const projectedX = x * scale
    const projectedZ = halfHeight + (z - halfHeight) * scale
    if (Math.hypot(projectedX, projectedZ + halfHeight) <= lowerRadius) {
      return { from: grab.from, to: [projectedX, projectedZ] }
    }
  }

  return { from: grab.from, to: [x >= 0 ? u : -u, v] }
}

function progressOf(grab: Grab): number {
  return grab.from[0] === 0
    ? 0
    : Math.min(1, Math.max(0, (grab.from[0] - grab.to[0]) / (2 * grab.from[0])))
}

/** 0 = lying on the right, 1 = lying on the left. */
export function turnProgress(sheet: Sheet, grab: Grab): number {
  return progressOf(constrainGrab(sheet, grab))
}

/**
 * Writes x, y, z for each (u, v) pair in `points` into `out`.
 * A null grab means unturned. Expects a constrained grab.
 */
export function deformSheet(
  sheet: Sheet,
  grab: Grab | null,
  points: Float32Array,
  out: Float32Array,
): void {
  const progress = grab === null ? 0 : progressOf(grab)
  if (grab === null || progress === 0 || progress === 1) {
    const turned = progress === 1
    const surface = turned ? sheet.left : sheet.right
    for (let i = 0, j = 0; i < points.length; i += 2, j += 3) {
      const u = points[i]
      out[j] = turned ? -u : u
      out[j + 1] = surface(u)
      out[j + 2] = points[i + 1]
    }
    return
  }

  const [u0, v0] = grab.from
  const dx = u0 - grab.to[0]
  const dz = v0 - grab.to[1]
  const distance = Math.hypot(dx, dz)
  const nx = dx / distance
  const nz = dz / distance
  const spineProjection = Math.abs(nz) * sheet.height / 2
  const grabProjection = nx * u0 + nz * v0
  const available = Math.max(0, grabProjection - spineProjection)
  const radius = Math.min(
    sheet.maxRadius * Math.sin(Math.PI * progress),
    Math.max(0, (2 * available - distance) / Math.PI),
  )

  // A partial turn is also flat–cylinder–flat. Opening its final tangent from
  // zero prevents an interior grab from instantly flipping the paper beyond it.
  const beyondGrab = nx * (sheet.width - u0) + Math.abs(nz) * sheet.height / 2 - nz * v0
  const opening = beyondGrab === 0 ? 1 : Math.max(2 * progress, distance / beyondGrab)
  const angle = Math.PI * Math.sqrt(Math.min(1, opening))
  const sinAngle = Math.sin(angle)
  const cosAngle = Math.cos(angle)
  const oneMinusCos = 2 * Math.sin(angle / 2) ** 2
  const arcDisplacement = radius * (angle - sinAngle)
  let bendLength: number
  if (distance < arcDisplacement) {
    let low = 0
    let high = angle
    for (let i = 0; i < 28; i++) {
      const middle = (low + high) / 2
      if (radius * (middle - Math.sin(middle)) < distance) low = middle
      else high = middle
    }
    bendLength = radius * (low + high) / 2
  } else {
    bendLength = (distance + radius * (sinAngle - angle * cosAngle)) / oneMinusCos
  }
  const crease = Math.max(spineProjection, grabProjection - bendLength)
  const rightSpine = sheet.right(0)
  const leftSpine = sheet.left(0)
  // A common, moving gutter datum keeps unequal endpoint heights continuous.
  // Its offset from either stack is bounded by their spine-height difference.
  const spineHeight = rightSpine + (leftSpine - rightSpine) * progress
  const tailSupport = cosAngle * (1 - sinAngle)

  // Integrating (cos(theta), sin(theta)) by arc length is an isometry. Only
  // the supplied stack profiles add height variation to this developable sheet.
  for (let i = 0, j = 0; i < points.length; i += 2, j += 3) {
    const u = points[i]
    const v = points[i + 1]
    const length = Math.max(0, nx * u + nz * v - crease)
    const theta = radius === 0 ? angle : Math.min(angle, length / radius)
    const tail = length - radius * theta
    const sinTheta = theta === angle ? sinAngle : Math.sin(theta)
    const cosTheta = theta === angle ? cosAngle : Math.cos(theta)
    const displacement = length - radius * sinTheta - tail * cosTheta
    const lift = radius * (1 - cosTheta) + tail * sinTheta
    const x = u - nx * displacement
    // The raised part bridges the support heights at the arc's ends. Fading
    // the gutter slope on a steep tail avoids shearing it vertically.
    const supportX = u - nx * length + nx * (
      radius * sinAngle * theta / angle + tail * tailSupport
    )
    const supportHeight = spineHeight + (supportX >= 0
      ? sheet.right(supportX) - rightSpine
      : sheet.left(-supportX) - leftSpine)
    const floor = spineHeight + (x >= 0
      ? sheet.right(x) - rightSpine
      : sheet.left(-x) - leftSpine)
    out[j] = x
    out[j + 1] = Math.max(floor, supportHeight + lift)
    out[j + 2] = v - nz * displacement
  }
}
