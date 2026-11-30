import { ExtrudeGeometry, LatheGeometry, Shape, Vector2 } from 'three'

/**
 * The handheld lying screen-up: +y comes out of the face, −z points to the
 * cartridge end. Meters; the body's bottom face is y = 0.
 */
export const BODY = { width: 0.084, length: 0.142, thickness: 0.018, corner: 0.012, round: 0.005 } as const
export const FACE_Y = BODY.thickness

export const GLASS = { width: 0.072, length: 0.062, corner: 0.0055, z: -0.035 } as const
/** 4:3, one game pixel is about 0.48 mm. */
export const LCD = { width: 0.062, length: 0.0465, z: -0.03775 } as const

export const BUTTONS = {
  b: { x: -0.0205, z: 0.0215, radius: 0.0075 },
  a: { x: 0.0205, z: 0.0215, radius: 0.0085 },
} as const
export const START = { x: 0, z: 0.0405, width: 0.011, length: 0.0042 } as const
export const SPEAKER = { z: 0.0555, rows: 3, columns: 6, pitch: 0.0034, hole: 0.00075 } as const

/** A chunky game pack plugged into the top edge; most of it sticks out. */
export const CARTRIDGE = { width: 0.068, thickness: 0.01, out: 0.046, inside: 0.006 } as const
export const CARTRIDGE_TOP = -BODY.length / 2 - CARTRIDGE.out
export const CARTRIDGE_FACE_Y = BODY.thickness / 2 + CARTRIDGE.thickness / 2

/**
 * The point held on the camera's target: a little below halfway between the cartridge's top and the
 * body's bottom, so the console sits slightly high, clear of the hint at the bottom of the screen.
 */
export const HOLD_CENTER = { y: BODY.thickness / 2, z: (CARTRIDGE_TOP + BODY.length / 2) / 2 + 0.006 } as const

function roundedRect(width: number, length: number, radius: number): Shape {
  const x = width / 2
  const y = length / 2
  const shape = new Shape()
  shape.moveTo(-x + radius, -y)
  shape.lineTo(x - radius, -y)
  shape.quadraticCurveTo(x, -y, x, -y + radius)
  shape.lineTo(x, y - radius)
  shape.quadraticCurveTo(x, y, x - radius, y)
  shape.lineTo(-x + radius, y)
  shape.quadraticCurveTo(-x, y, -x, y - radius)
  shape.lineTo(-x, -y + radius)
  shape.quadraticCurveTo(-x, -y, -x + radius, -y)
  return shape
}

/**
 * A rounded slab: `corner` rounds the outline seen from above, `round` the edges
 * all around, so it reads as soft moulded plastic. Bottom at y = 0.
 */
export function createSlabGeometry(width: number, length: number, thickness: number, corner: number, round: number, curveSegments = 12) {
  const shape = roundedRect(width - 2 * round, length - 2 * round, corner - round)
  const geometry = new ExtrudeGeometry(shape, {
    depth: thickness - 2 * round,
    bevelEnabled: true,
    bevelSize: round,
    bevelThickness: round,
    bevelSegments: 5,
    curveSegments,
  })
  // Extruded along +z; stand it up so the extrusion becomes the thickness and the shape's +y points to −z.
  geometry.rotateX(-Math.PI / 2)
  geometry.translate(0, round, 0)
  return geometry
}

/** A domed button cap of the given radius, 3.4 mm tall, bottom at y = 0. */
export function createCapGeometry(radius: number) {
  const height = 0.0034
  const profile = [
    new Vector2(radius, 0),
    new Vector2(radius, height - 0.0012),
    new Vector2(radius * 0.96, height - 0.00055),
    new Vector2(radius * 0.86, height - 0.00022),
    new Vector2(radius * 0.6, height - 0.00005),
    new Vector2(0, height),
  ]
  return new LatheGeometry(profile, 40)
}
