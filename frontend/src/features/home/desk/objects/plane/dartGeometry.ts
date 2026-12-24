import { BufferAttribute, BufferGeometry, Vector3 } from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'

/**
 * A classic dart, folded for real: every panel is a piece of the flat sheet put
 * through the same folds, so its texture coordinates are its place on the sheet.
 *
 * On the sheet, `s` runs from the nose to the tail and `w` from the center line to
 * the long edge, in meters. The corners fold to the center line (a 45° crease from
 * the nose), the new edges fold to it again (22.5°), the sheet closes along the
 * center line, and each wing folds down along a shallow crease from the nose.
 */
export const SHEET = { length: 0.16, halfWidth: 0.0565 } as const

const { length: L, halfWidth: H } = SHEET
/** The second fold: the wing's leading edge. */
const LEADING = Math.PI / 8
/** Where the leading edge meets the long edge of the sheet. */
const SHOULDER = H / Math.tan(LEADING)
/** Where the folded flap's free edge meets the center line. */
export const FLAP_END = H * Math.SQRT2
/** The wing crease leaves the center line at this angle, so the keel deepens toward the tail. */
const CREASE = 0.09
/** The keel's two layers spring open this far from upright. */
const KEEL_OPEN = 0.2
/** How far each wing rises from level; folded by hand, the two never quite match. */
const RISE = { left: 0.15, right: 0.1 } as const
/** The nose sits this far along +x; the tail is a sheet's length behind it. */
const NOSE_X = 0.08
/** The flap is two layers over the wing, and its free edge springs up. */
const FLAP_GAP = 0.00025
const FLAP_SPRING = 0.0011

type Side = 'left' | 'right'
type SheetPoint = readonly [s: number, w: number]

const smoothstep = (x: number) => {
  const t = Math.min(1, Math.max(0, x))
  return t * t * (3 - 2 * t)
}

/** The folds of one half of the plane: a point of the folded half-sheet to its place in space, `lift` above the paper. */
function createFold(side: Side) {
  const sign = side === 'right' ? 1 : -1
  const up = new Vector3(0, Math.cos(KEEL_OPEN), sign * Math.sin(KEEL_OPEN))
  const crease = new Vector3(-Math.cos(CREASE), 0, 0).addScaledVector(up, Math.sin(CREASE))
  // Across the wing: square to the crease, or the paper would stretch.
  const across = new Vector3(0, Math.sin(RISE[side]), sign * Math.cos(RISE[side]))
  across.addScaledVector(crease, -across.dot(crease)).normalize()
  const wingUp = new Vector3().crossVectors(crease, across).multiplyScalar(sign).normalize()
  const inward = new Vector3(0, Math.sin(KEEL_OPEN), -sign * Math.cos(KEEL_OPEN))

  return (s: number, w: number, lift: number): Vector3 => {
    const along = s * Math.cos(CREASE) + w * Math.sin(CREASE)
    const out = w * Math.cos(CREASE) - s * Math.sin(CREASE)
    const point = new Vector3(NOSE_X, 0, 0)
    if (out <= 0) {
      // The keel, below the crease.
      return point.add(new Vector3(-s, 0, 0)).addScaledVector(up, w).addScaledVector(inward, lift)
    }
    // The wing relaxes: a shallow bow across it, and the trailing edge and tip curl up.
    const reach = out / H
    const tail = Math.max(0, (s - (L - 0.045)) / 0.045)
    const curl = (0.0034 * tail * tail + 0.0016 * reach) * reach
    return point.addScaledVector(crease, along).addScaledVector(across, out).addScaledVector(wingUp, curl + lift)
  }
}

/** A grid of `columns` × `rows` cells over a panel, with its own normals so it stays crisp against its neighbours. */
function panel(columns: number, rows: number, flip: boolean, at: (u: number, v: number) => { position: Vector3; sheet: SheetPoint }) {
  const positions: number[] = []
  const uvs: number[] = []
  const index: number[] = []
  for (let i = 0; i <= columns; i += 1) {
    for (let j = 0; j <= rows; j += 1) {
      const { position, sheet } = at(i / columns, j / rows)
      positions.push(position.x, position.y, position.z)
      uvs.push(0.5 + sheet[1] / (2 * H), 1 - sheet[0] / L)
      if (i === columns || j === rows) continue
      const a = i * (rows + 1) + j
      const b = a + rows + 1
      if (flip) index.push(a, a + 1, b, b, a + 1, b + 1)
      else index.push(a, b, a + 1, b, b + 1, a + 1)
    }
  }
  const geometry = new BufferGeometry()
  geometry.setAttribute('position', new BufferAttribute(new Float32Array(positions), 3))
  geometry.setAttribute('uv', new BufferAttribute(new Float32Array(uvs), 2))
  geometry.setIndex(index)
  geometry.computeVertexNormals()
  return geometry
}

/** Undoes the second fold: where a point of the flap lies on the flat sheet. */
const unfoldFlap = ([s, w]: SheetPoint): SheetPoint => [
  s * Math.cos(2 * LEADING) + w * Math.sin(2 * LEADING),
  s * Math.sin(2 * LEADING) - w * Math.cos(2 * LEADING),
]

function half(side: Side): BufferGeometry[] {
  const fold = createFold(side)
  const sign = side === 'right' ? 1 : -1
  const flip = side === 'left'
  const creaseAt = (s: number) => s * Math.tan(CREASE)
  const onSheet = ([s, w]: SheetPoint): SheetPoint => [s, sign * w]

  const base = (columns: number, rows: number, from: number, to: number, inner: (s: number) => number, outer: (s: number) => number) =>
    panel(columns, rows, flip, (u, v) => {
      const s = from + (to - from) * u
      const w = inner(s) + (outer(s) - inner(s)) * v
      return { position: fold(s, w, 0), sheet: onSheet([s, w]) }
    })

  // The flap is swept from the nose: `r` runs out to the free edge, `t` along that edge
  // from the center line (0) to the wing's shoulder (1).
  const edge = (t: number): SheetPoint => [FLAP_END + (SHOULDER - FLAP_END) * t, H * t]
  /** Where the free edge crosses the wing crease. */
  const crossing = (FLAP_END * Math.tan(CREASE)) / (H - (SHOULDER - FLAP_END) * Math.tan(CREASE))
  const lift = (r: number, t: number) => (FLAP_GAP + FLAP_SPRING * r ** 4) * Math.sqrt(Math.max(0, 1 - t ** 4)) * smoothstep(r * 6)
  const flapPoint = (r: number, t: number): SheetPoint => {
    const [s, w] = edge(t)
    return [s * r, w * r]
  }
  const flap = (columns: number, rows: number, from: number, to: number, keel: boolean) =>
    panel(columns, rows, flip, (r, v) => {
      const t = from + (to - from) * v
      const [s, w] = flapPoint(r, t)
      const raised = keel ? FLAP_GAP * smoothstep(r * 6) : lift(r, t)
      return { position: fold(s, keel ? Math.min(w, creaseAt(s)) : Math.max(w, creaseAt(s) + 1e-7), raised), sheet: onSheet(unfoldFlap([s, w])) }
    })
  /** The free edge seen from the side: the thickness of the folded layers. */
  const lip = panel(20, 1, !flip, (u, v) => {
    const t = crossing + (1 - crossing) * u
    const [s, w] = edge(t)
    const layers = Math.min(lift(1, t), 0.0004)
    return { position: fold(s, Math.max(w, creaseAt(s) + 1e-7), lift(1, t) - layers * v), sheet: onSheet(unfoldFlap([s, w])) }
  })

  return [
    // The keel, the wing up to its shoulder, and the square end behind it.
    base(8, 2, 0, L, () => 0, creaseAt),
    base(24, 10, 0, SHOULDER, creaseAt, (s) => s * Math.tan(LEADING)),
    base(8, 10, SHOULDER, L, creaseAt, () => H),
    flap(8, 2, 0, crossing, true),
    flap(20, 12, crossing, 1, false),
    lip,
  ]
}

/** The folded dart, nose along +x, lying on its keel at y = 0. */
export function createDartGeometry(): BufferGeometry {
  const parts = [...half('left'), ...half('right')]
  const merged = mergeGeometries(parts)
  for (const part of parts) part.dispose()
  return merged
}
